/**
 * Controles táctiles - Ruben: En Busca de Angelo (Claude)
 *
 * Para jugar con los dedos: stick a la izquierda (aparece donde se apoya el pulgar) y botones
 * a la derecha. Los de los poderes aparecen a medida que Ruben los aprende.
 *   - ATRAER / SOPLAR / AGUA: mantener; arrastrando el dedo desde el botón se apunta.
 *   - TIERRA: tocar; o arrastrar para apuntar y soltar.
 *   - USAR: hablar, abrir, entrar y leer las notas de Angelo.
 *
 * Se muestran solos en un celular o tableta, o al primer toque en cualquier pantalla táctil.
 * Al usar teclado, ratón o mando se esconden (vuelven con otro toque).
 *
 * Cómo se conecta: lo que se mantiene apretado va a `game.keys['Touch:<acción>']`
 * (lo lee ControlsManager.isActive), los toques a `game.doAction`, y el arrastre a `Aim.touch`.
 * La capa cuelga de <body>, no de #game-container: mide en píxeles del teléfono y así usa
 * también las franjas libres a los costados del juego.
 *
 * API: window.TouchControls
 *   .active()      ¿se está jugando con los dedos?
 *   .label(acción) nombre del botón ('USAR', 'POCIÓN'...), para los carteles
 *   .text(texto)   el mismo texto con las teclas cambiadas por los botones
 * Clase html.touch-ui mientras están activos (css/touch-controls.css).
 * Un poder nuevo = una entrada en BUTTONS.
 * Hooks: onInit · onBeforeUpdate (ver MAPA.md).
 */
(function () {
  'use strict';

  const has = (api, fn) => !!(window[api] && window[api][fn] && window[api][fn]());

  // kind: 'tap' actúa al tocar · 'hold' mientras se mantiene · 'aim' al soltar (se puede apuntar)
  // pos: derecha, abajo y tamaño, en unidades de --u (css/touch-controls.css)
  const BUTTONS = [
    { id: 'jump', icon: 'jump', text: 'SALTAR', kind: 'tap', pos: [0.35, 0.35, 1.5] },
    { id: 'attack', icon: 'sword', text: 'ATACAR', kind: 'tap', pos: [2.05, 0.25, 1.3] },
    { id: 'grab', icon: 'grab', text: 'AGARRAR', kind: 'tap', pos: [0.4, 2.05, 1.1] },
    { id: 'interact', icon: 'scroll', text: 'USAR', kind: 'tap', pos: [1.75, 1.92, 1.05] },
    { id: 'potion', icon: 'potion', text: 'POCIÓN', kind: 'tap', pos: [0.45, 3.35, 1], show: () => !window.Potions || window.Potions.total > 0 },
    { id: 'push', icon: 'push', text: 'SOPLAR', kind: 'hold', pos: [1.65, 3.12, 1], show: () => has('WindPull', 'isUnlocked') },
    { id: 'pull', icon: 'pull', text: 'ATRAER', kind: 'hold', pos: [2.85, 2.75, 1], show: () => has('WindPull', 'isUnlocked') },
    { id: 'water', icon: 'water', text: 'AGUA', kind: 'hold', pos: [2.95, 1.6, 1], show: () => has('WaterControl', 'isLearned') },
    { id: 'waterGuide', icon: 'orb', text: 'ESFERA', kind: 'tap', pos: [4.1, 1.45, 1], show: () => has('WaterControl', 'isUpgraded') },
    { id: 'earth', icon: 'earth', text: 'TIERRA', kind: 'aim', pos: [3.55, 0.3, 1], show: () => has('EarthPower', 'isLearned') }
  ];
  const LABELS = { windPull: 'AIRE / AGUA' };
  for (const b of BUTTONS) LABELS[b.id] = b.text;

  const stick = { id: null, ox: 0, oy: 0, left: false, right: false, up: false, down: false };
  const held = { jump: false, push: false, pull: false, water: false };

  let game = null, on = false, shown = false, lastTouch = 0, portraitOk = false, frame = 0;
  let root = null, base = null, knob = null, rotate = null;

  const coarse = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const unit = () => (root ? parseFloat(getComputedStyle(root).fontSize) : 0) || 50;   // 1em = --u

  // ---------------- encender / apagar ----------------
  function setOn(v) {
    if (on === v) return;
    on = v;
    document.documentElement.classList.toggle('touch-ui', v);
    if (!v) releaseAll();
    refresh();
  }

  // Con un menú, el Diario o una tarjeta abiertos los botones se esconden (se toca la ventana)
  function canPlay() {
    return on && !!game && game.isPlaying && !game.isPaused &&
      !(game.menuNav && game.menuNav.getActiveMenu()) && !has('ElementCard', 'isOpen');
  }

  function refresh() {
    if (!root) return;
    const play = canPlay();
    if (play !== shown) {
      shown = play;
      root.classList.toggle('playing', play);
      if (!play) releaseAll();
    }
    const turn = on && !portraitOk && window.innerHeight > window.innerWidth;
    rotate.hidden = !turn;
    if (turn && play) game.togglePause(true);
    if (!play) return;
    for (const b of BUTTONS) {
      const vis = !b.show || b.show();
      if (b.vis !== vis) { b.vis = vis; b.el.hidden = !vis; if (!vis) release(b); }
    }
    // USAR se ilumina cuando hay alguien con quien hablar o una nota para leer
    const near = !!((window.NPCs && window.NPCs.getNear()) || (window.Notes && window.Notes.getNear()));
    root.classList.toggle('near', near);
  }

  // ---------------- stick ----------------
  function moveStick(x, y) {
    const R = unit() * 0.95;
    let dx = x - stick.ox, dy = y - stick.oy;
    let d = Math.hypot(dx, dy);
    if (d > R) {   // la base sigue al dedo: volver para el otro lado responde enseguida
      stick.ox += dx * (1 - R / d); stick.oy += dy * (1 - R / d);
      dx *= R / d; dy *= R / d; d = R;
    }
    const live = d > R * 0.28;
    // Horizontal más ancho que vertical: caminar con el pulgar algo torcido no apunta arriba
    stick.left = live && dx / d < -0.42;
    stick.right = live && dx / d > 0.42;
    stick.up = live && dy / d < -0.62;
    stick.down = live && dy / d > 0.62;
    base.style.left = stick.ox + 'px';
    base.style.top = stick.oy + 'px';
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function dropStick() {
    stick.id = null;
    stick.left = stick.right = stick.up = stick.down = false;
    base.classList.remove('on');
    base.style.left = base.style.top = knob.style.transform = '';
  }

  // ---------------- botones ----------------
  function use() {
    const N = window.Notes, note = N && N.getNear();
    if (note && !(window.NPCs && window.NPCs.getNear()) && (!game.activeNote || game.activeNote === note)) N.read(game);
    else game.doAction('interact');
  }

  function press(b, e) {
    b.pid = e.pointerId; b.x = e.clientX; b.y = e.clientY; b.angle = null;
    b.el.classList.add('on');
    if (b.id in held) held[b.id] = true;
    if (b.kind === 'tap') { if (b.id === 'interact') use(); else game.doAction(b.id); }
  }

  function drag(b, e) {
    if (b.kind === 'tap') return;
    const dx = e.clientX - b.x, dy = e.clientY - b.y;
    if (b.angle === null && Math.hypot(dx, dy) < unit() * 0.4) return;
    b.angle = Math.atan2(dy, dx);
    b.el.classList.add('aiming');
    b.el.style.setProperty('--aim', b.angle + 'rad');
    window.Aim.touch(b.angle);
  }

  function release(b, fire) {
    if (b.pid === null || b.pid === undefined) return;
    b.pid = null;
    b.el.classList.remove('on', 'aiming');
    if (b.id in held) held[b.id] = false;
    if (fire && b.kind === 'aim') game.doAction(b.id);
    if (b.angle !== null) window.Aim.touch(null);
  }

  function releaseAll() {
    if (!root) return;
    dropStick();
    for (const b of BUTTONS) release(b);
  }

  // Lo que se mantiene apretado, como teclas del juego
  function writeKeys(g) {
    const k = g.keys, wind = held.push || held.pull, water = held.water;
    k['Touch:moveLeft'] = stick.left;
    k['Touch:moveRight'] = stick.right;
    // SOPLAR y ATRAER ya incluyen arriba / abajo; con AGUA, el stick no lo convierte en viento
    k['Touch:aimUp'] = held.push || (stick.up && !wind && !water);
    k['Touch:aimDown'] = !held.push && (held.pull || (stick.down && !water));
    k['Touch:windPull'] = wind || water;
    k['Touch:jump'] = held.jump;
  }

  // ---------------- pantalla completa y giro ----------------
  function lockLandscape() {
    const o = window.screen && window.screen.orientation;
    if (!on || !o || !o.lock) return;
    try { const p = o.lock('landscape'); if (p && p.catch) p.catch(() => {}); } catch (e) { /* no se puede */ }
  }
  function goFull() {
    const el = document.documentElement;
    const ask = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!ask || (window.GameScreen && window.GameScreen.isFull())) return;
    try { const p = ask.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* no se puede */ }
  }

  // ---------------- armado ----------------
  const icon = (name) => (window.UIIcons ? window.UIIcons.svg(name) : '');

  function make(cls, html, parent) {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html || '';
    (parent || root).appendChild(el);
    return el;
  }

  // Un dedo por control: el que lo tocó es el único que lo mueve y lo suelta
  function bind(el, isMine, down, move, up) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!shown || (e.pointerType === 'mouse' && e.button !== 0)) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* */ }
      down(e);
    });
    el.addEventListener('pointermove', (e) => { if (isMine(e)) move(e); });
    el.addEventListener('pointerup', (e) => { if (isMine(e)) up(true); });
    el.addEventListener('pointercancel', (e) => { if (isMine(e)) up(false); });
    el.addEventListener('lostpointercapture', (e) => { if (isMine(e)) up(false); });
  }

  function build() {
    root = document.createElement('div');
    root.id = 'touch-ui';
    document.body.appendChild(root);

    const zone = make('tc-zone tc-play');
    base = make('tc-stick tc-play', '<div class="tc-knob"></div>');
    knob = base.firstChild;
    bind(zone, (e) => e.pointerId === stick.id, (e) => {
      if (stick.id !== null) return;
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
      base.classList.add('on');
      moveStick(e.clientX, e.clientY);
    }, (e) => moveStick(e.clientX, e.clientY), dropStick);

    for (const b of BUTTONS) {
      b.pid = null; b.angle = null; b.vis = true;
      b.el = make('tc-btn tc-play tc-' + b.id, `${icon(b.icon)}<span>${b.text}</span>`);
      b.el.style.setProperty('--r', b.pos[0]);
      b.el.style.setProperty('--b', b.pos[1]);
      b.el.style.setProperty('--s', b.pos[2]);
      bind(b.el, (e) => e.pointerId === b.pid, (e) => { if (b.pid === null) press(b, e); }, (e) => drag(b, e), (fire) => release(b, fire));
    }

    // Arriba a la derecha: pausa, Diario y mapa
    const top = make('tc-top tc-play');
    const small = (name, title, fn) => {
      const el = make('tc-small', icon(name), top);
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', title);
      const go = () => { if (shown) fn(); };
      el.addEventListener('click', go);
      // El segundo dedo (con el stick apretado) no genera "click"
      el.addEventListener('pointerup', (e) => { if (!e.isPrimary) go(); });
    };
    small('map', 'Mapa', () => game.worldMap && game.worldMap.open());
    small('book', 'Diario de Ruben', () => game.journal && game.journal.open());
    small('pause', 'Pausa', () => game.togglePause(true));

    rotate = make('tc-rotate', `<div class="tc-phone">${icon('phone')}</div><p>Girá el celular para jugar</p>` +
      '<button type="button" class="btn-start tc-turn">PANTALLA COMPLETA</button><button type="button" class="btn-secondary tc-stay">JUGAR ASÍ</button>');
    rotate.hidden = true;
    const o = window.screen && window.screen.orientation;
    const canTurn = !!(o && o.lock && document.documentElement.requestFullscreen);
    rotate.querySelector('.tc-turn').hidden = !canTurn;   // en iPhone hay que girarlo a mano
    rotate.querySelector('.tc-turn').addEventListener('click', goFull);
    rotate.querySelector('.tc-stay').addEventListener('click', () => { portraitOk = true; refresh(); });
  }

  // ---------------- textos ----------------
  const RULES = [
    [/Abajo \+ \S+ \(o L2\)/g, 'ATRAER'],
    [/\(Abajo \+ .+? \/ L2\)/g, '(mantené ATRAER)'],
    [/\([^()]*\/ L2 cerca del agua\)/g, '(mantené AGUA cerca del agua)'],
    [/: [^:]* \/ L3 y guíala con el stick/g, ': tocá ESFERA y guiala con el stick'],
    [/pulsa G \(L3 en el mando\) y guía la esfera con el stick izquierdo o las teclas/g, 'tocá ESFERA y guiala con el stick']
  ];
  function text(s) {
    if (!on || typeof s !== 'string') return s;
    for (const [re, to] of RULES) s = s.replace(re, to);
    return s;
  }

  window.TouchControls = { active: () => on, label: (id) => LABELS[id] || null, text };

  // ---------------- enganche ----------------
  function install(g) {
    game = g;
    build();
    const H = window.GameHooks;
    H.onBeforeUpdate.push((gm) => {
      const A = window.Aim;
      if (on && A && A.usingPad() && A.padTime() > lastTouch) setOn(false);   // se pasó al mando
      if (on || shown) { if (shown !== canPlay() || ++frame % 10 === 0) refresh(); }
      writeKeys(gm);
    });

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      lastTouch = performance.now();
      setOn(true);
    }, true);
    window.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') lastTouch = performance.now(); }, true);
    // iPhone corta el sonido al cambiar de aplicación: vuelve con el siguiente toque
    window.addEventListener('pointerup', () => {
      const c = window.soundManager && window.soundManager.ctx;
      if (on && c && c.state !== 'running' && c.resume) c.resume().catch(() => {});
    }, true);
    // Teclado o ratón de verdad: fuera los botones (escribir en un campo no cuenta)
    const other = () => { if (on && performance.now() - lastTouch > 800) setOn(false); };
    window.addEventListener('keydown', (e) => {
      if (e.isTrusted && !(e.target && e.target.tagName === 'INPUT') && /^(Key|Digit|Arrow|Space|Enter|Tab|Escape|Shift)/.test(e.code)) other();
    }, true);
    window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && e.isTrusted) other(); }, { capture: true, passive: true });

    // Un toque suelto sobre el juego no es un clic: el navegador lo repite como ratón, y eso
    // atacaría y movería el apuntado
    for (const type of ['mousemove', 'mousedown']) {
      window.addEventListener(type, (e) => {
        if (e.target === g.canvas && performance.now() - lastTouch < 1000) e.stopImmediatePropagation();
      }, true);
    }
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    // Tocar el cuadro de texto es lo mismo que USAR
    if (g.dialogBox) g.dialogBox.addEventListener('click', () => { if (shown) use(); });

    window.addEventListener('blur', releaseAll);
    window.addEventListener('resize', () => { releaseAll(); refresh(); });
    document.addEventListener('fullscreenchange', () => { if (window.GameScreen && window.GameScreen.isFull()) lockLandscape(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && canPlay() && !has('Multiplayer', 'isActive')) g.togglePause(true);
    });
    // Empezar a jugar en un celular: pantalla completa, sin las barras del navegador
    for (const id of ['btn-start', 'btn-continue']) {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => { if (on && coarse()) goFull(); }, true);
    }

    setOn(coarse() && navigator.maxTouchPoints > 0 && !window.matchMedia('(hover: hover)').matches);
    refresh();
  }

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((g) => {
    try { install(g); } catch (e) { console.error('[Táctil] no se pudo iniciar:', e); }
  });
})();
