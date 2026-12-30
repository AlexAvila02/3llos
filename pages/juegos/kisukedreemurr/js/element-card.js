/**
 * Tarjeta de poder aprendido - Ruben: En Busca de Angelo (Claude)
 *
 * Cuando Ruben aprende un poder (o lo mejora), apenas se cierra el texto que lo enseñó
 * (la carta de Angelo, el maestro) aparece una tarjeta con lo justo: el nombre, una escena
 * que se repite con Ruben usando el poder (power-demos.js), una frase corta y las teclas,
 * que se iluminan al mismo tiempo que Ruben las "usa" en la escena.
 * Se muestran las teclas de lo último que se usó: teclado (con las reasignadas) o mando.
 * El juego queda en pausa hasta cerrarla (Intro / Espacio / E / Esc, clic, o A / B / Start).
 * Después de la tarjeta se muestra el recuerdo de memories.js.
 *
 * Para sumar un poder: una entrada en CARDS con `learned()`, `title`, `desc` (una sola frase),
 * `keys(pad)`, `touch` (los botones en pantalla), y su escena en power-demos.js con el mismo id.
 * Guardado: Progress 'tarjetas'. "Reiniciar juego" lo borra.
 *
 * API: window.ElementCard.isOpen() · .busy() · .show(id)
 *      .takeOver(g) → muestra ya la tarjeta pendiente aunque haya un texto abierto
 *      .announces() → true si la tarjeta va a avisar del poder nuevo (sobra la notificación)
 * Hooks: onBeforeUpdate · onBeforeTogglePause · onRestartGame (ver MAPA.md).
 */
(function () {
  'use strict';

  const INK = '#3a2416';
  const DEMO_W = 684, DEMO_H = 264;   // la escena (342x132) se ve al doble
  const MIN_OPEN_MS = 700;   // evita cerrarla sin querer con la misma tecla que cerró la carta

  const keyOf = (id, fb) => {
    const cm = window.gameInstance && window.gameInstance.controlsManager;
    try { return cm && cm.getPrimaryDisplayKey ? cm.getPrimaryDisplayKey(id) : fb; } catch (e) { return fb; }
  };

  // ---------------- tarjetas ----------------
  // Una tecla: texto, { icon } (ui-icons.js) o { dir, text } (se ilumina según la dirección).
  // Un control: { keys, verb (Mantener / Soltar), label }. El orden es el de `active` en la escena.
  const icon = (name) => ({ icon: name });
  const dragHint = { keys: [], label: 'Arrastrar: apuntar', aside: true };
  const touching = () => !!(window.TouchControls && window.TouchControls.active());
  const aimKey = (pad) => ({ keys: [pad ? 'Stick der.' : icon('mouse')], label: 'Apuntar', aside: true });

  const CARDS = [
    {
      id: 'wind',
      memory: 'wind',
      title: 'Viento',
      desc: 'Atraé a los enemigos o mandalos lejos.',
      accent: '#5aa7d6',
      learned: () => !!(window.WindPull && window.WindPull.isUnlocked && window.WindPull.isUnlocked()),
      keys: (pad) => {
        const f = pad ? 'L2' : keyOf('windPull', 'F');
        return [
          { keys: [pad ? icon('arrow-down') : keyOf('aimDown', 'S'), f], label: 'Atraer' },
          { keys: [pad ? icon('arrow-up') : keyOf('aimUp', 'W'), f], label: 'Soplar' },
          aimKey(pad)
        ];
      },
      touch: [{ keys: ['ATRAER'], label: 'Mantener' }, { keys: ['SOPLAR'], label: 'Mantener' }, dragHint]
    },
    {
      id: 'water',
      memory: 'water',
      title: 'Agua',
      desc: 'Cerca del agua, juntá una bola y lanzala.',
      accent: '#3f9fc6',
      learned: () => !!(window.WaterControl && window.WaterControl.isLearned && window.WaterControl.isLearned()),
      keys: (pad) => {
        const f = pad ? 'L2' : keyOf('windPull', 'F');
        return [
          { verb: 'Mantener', keys: [f], label: 'Juntar' },
          { verb: 'Soltar', keys: [f], label: 'Lanzar', up: true },
          aimKey(pad)
        ];
      },
      touch: [{ verb: 'Mantener', keys: ['AGUA'], label: 'Juntar' }, { verb: 'Soltar', keys: ['AGUA'], label: 'Lanzar', up: true }, dragHint]
    },
    {
      id: 'water-guide',
      title: 'Esfera guiada',
      desc: 'Cerca del agua, creá una esfera y llevala por el aire.',
      accent: '#2f86b8',
      learned: () => !!(window.WaterControl && window.WaterControl.isUpgraded && window.WaterControl.isUpgraded()),
      keys: (pad) => {
        const k = pad ? 'L3' : keyOf('waterGuide', 'G');
        return [
          { keys: [k], label: 'Crear' },
          { keys: pad ? ['Stick izq.'] : [
            { dir: 'u', text: keyOf('aimUp', 'W') }, { dir: 'l', text: keyOf('moveLeft', 'A') },
            { dir: 'd', text: keyOf('aimDown', 'S') }, { dir: 'r', text: keyOf('moveRight', 'D') }
          ], label: 'Guiar' },
          { keys: [k], label: 'Reventar' }
        ];
      },
      touch: [{ keys: ['ESFERA'], label: 'Crear' }, { keys: ['Stick'], label: 'Guiar' }, { keys: ['ESFERA'], label: 'Reventar' }]
    },
    {
      id: 'earth',
      memory: 'earth',
      title: 'Tierra',
      desc: 'Levantá un pilar de roca: lanza enemigos o te sube.',
      accent: '#a0743e',
      learned: () => !!(window.EarthPower && window.EarthPower.isLearned()),
      keys: (pad) => [
        { keys: [pad ? 'RT' : keyOf('earth', 'Q')], label: 'Levantar' },
        aimKey(pad)
      ],
      touch: [{ keys: ['TIERRA'], label: 'Levantar' }, dragHint]
    },
    {
      id: 'glide',
      memory: 'glide',
      title: 'Planeo',
      desc: 'Ya en el aire, volvé a apretar saltar y no lo sueltes.',
      accent: '#d9a634',
      learned: () => !!(window.WindGlide && window.WindGlide.isLearned()),
      keys: (pad) => [{ verb: 'Mantener', keys: [pad ? 'A' : keyOf('jump', 'Espacio')], label: 'Planear' }],
      touch: [{ verb: 'Mantener', keys: ['SALTAR'], label: 'Planear' }]
    }
  ];

  // ---------------- estado y guardado ----------------
  let seen = window.Progress.read('tarjetas') || {};
  const persist = () => window.Progress.write('tarjetas', seen);

  const st = { cur: null, demo: null, openedAt: 0, steps: 0, raf: 0, booted: false, el: null, canvas: null, chips: [], keyT: -1e9 };

  // Partidas viejas: lo que ya estaba aprendido antes de que existiera la tarjeta no la muestra
  function bootSeen() {
    if (st.booted) return;
    st.booted = true;
    const mem = window.Memories;
    let changed = false;
    for (const c of CARDS) {
      if (seen[c.id] || !c.learned()) continue;
      const old = c.memory ? (mem && mem.seen && mem.seen(c.memory)) : true;
      if (old) { seen[c.id] = true; changed = true; }
    }
    if (changed) persist();
  }

  // ---------------- DOM ----------------
  function injectCss() {
    if (document.getElementById('element-card-css')) return;
    const s = document.createElement('style');
    s.id = 'element-card-css';
    s.textContent = `
#element-card{position:absolute;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;
  background:rgba(20,10,4,.72);opacity:0;transition:opacity .3s ease;pointer-events:auto}
#element-card.ec-on{opacity:1}
#element-card.hidden{display:none}
#element-card .ec-paper{position:relative;box-sizing:border-box;width:752px;padding:14px 30px 16px;text-align:center;color:${INK};
  font-family:'Outfit',sans-serif;background:#f6e7c4;border:5px solid ${INK};border-radius:22px;box-shadow:0 0 0 6px #e2c48f, 0 0 0 11px ${INK};
  transform:translateY(24px);transition:transform .3s ease-out}
#element-card.ec-on .ec-paper{transform:none}
#element-card h2{font-family:'Cinzel',serif;font-weight:800;font-size:36px;line-height:1.1;margin:0 0 10px;letter-spacing:3px;text-transform:uppercase}
#element-card canvas{display:block;width:${DEMO_W}px;height:${DEMO_H}px;margin:0 auto;border:4px solid ${INK};border-radius:10px;box-sizing:content-box}
#element-card .ec-desc{font-size:22px;line-height:1.25;margin:12px 0 12px}
#element-card .ec-keys{display:flex;justify-content:center;gap:14px}
#element-card .ec-key{display:flex;align-items:center;gap:8px;padding:7px 14px;font-size:20px;font-weight:600;background:#ead4a4;
  border:3px solid transparent;border-radius:12px;white-space:nowrap}
#element-card .ec-key.aside{background:transparent}
#element-card .ec-key.on{background:var(--ec-accent);border-color:${INK};color:#fff}
#element-card .ec-verb{font-weight:400;font-size:17px}
#element-card kbd{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:36px;height:38px;padding:0 9px;
  font-family:'Outfit',sans-serif;font-weight:600;font-size:20px;color:${INK};background:#fff;border:3px solid ${INK};border-bottom-width:7px;border-radius:8px}
#element-card kbd.down{border-bottom-width:3px;transform:translateY(4px);height:34px;margin-bottom:4px;background:#ffe9a8}
#element-card kbd svg{width:24px;height:24px}
#element-card .ec-hint{position:absolute;right:0;bottom:-41px;display:flex;align-items:center;gap:8px;color:#fff2d0;font-size:17px;opacity:0;transition:opacity .3s}
#element-card.ec-ready .ec-hint{opacity:1}
#element-card .ec-hint kbd{min-width:0;height:28px;font-size:15px;border-width:2px;border-bottom-width:4px}`;
    document.head.appendChild(s);
  }

  function build() {
    if (st.el) return;
    injectCss();
    const host = document.getElementById('game-container') || document.body;
    const el = document.createElement('div');
    el.id = 'element-card';
    el.className = 'hidden';
    el.setAttribute('role', 'dialog');
    el.innerHTML = '<div class="ec-paper"><h2></h2><canvas aria-hidden="true"></canvas>' +
      '<p class="ec-desc"></p><div class="ec-keys"></div><div class="ec-hint"><kbd></kbd>Continuar</div></div>';
    el.addEventListener('mousedown', (e) => { e.stopPropagation(); close(); });
    host.appendChild(el);
    st.el = el;
    st.canvas = el.querySelector('canvas');
    window.addEventListener('keydown', (e) => {
      if (!st.cur) return;
      if (['Enter', 'NumpadEnter', 'Space', 'KeyE', 'Escape'].includes(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) close();
      }
    }, true);
  }

  // La escena avanza a 60 pasos por segundo sin importar la frecuencia de la pantalla
  function animate() {
    if (!st.cur) return;
    st.raf = requestAnimationFrame(animate);
    const now = performance.now();
    if (now - st.openedAt > MIN_OPEN_MS) st.el.classList.add('ec-ready');
    const due = Math.floor((now - st.openedAt) * 0.06) - st.steps;
    if (due < 1 || !st.demo) return;
    st.steps += due;
    const PA = window.PixelArt, pixel = !!(PA && PA.enabled);
    const cv = st.canvas, k = pixel ? 1 : 3, w = window.PowerDemos.W * k, h = window.PowerDemos.H * k;
    if (cv.width !== w) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    try {
      for (let i = Math.min(due, 5); i > 0; i--) st.demo.step();
      ctx.setTransform(k, 0, 0, k, 0, 0);
      st.demo.draw(ctx);
      if (pixel) PA.pixelate(cv, PA.CELL);
      light();
    } catch (e) { st.demo = null; console.error('[Tarjeta de poder]', e); }
  }

  // Ilumina el control que Ruben está usando en la escena
  function light() {
    st.chips.forEach((chip, i) => {
      const on = st.demo.active === i;
      chip.el.classList.toggle('on', on);
      for (const k of chip.keys) k.el.classList.toggle('down', on && (!k.dir || st.demo.dirs.includes(k.dir)));
    });
  }

  function kbd(key) {
    const el = document.createElement('kbd');
    if (key.icon) el.innerHTML = window.UIIcons ? window.UIIcons.svg(key.icon) : '';
    else el.textContent = key.text || key;
    return el;
  }

  function buildKeys(c, pad) {
    const box = st.el.querySelector('.ec-keys');
    box.textContent = '';
    st.chips = (touching() && c.touch ? c.touch : c.keys(pad)).map((d) => {
      const el = document.createElement('div');
      el.className = 'ec-key' + (d.aside ? ' aside' : '');
      if (d.verb) { const v = document.createElement('span'); v.className = 'ec-verb'; v.textContent = d.verb; el.appendChild(v); }
      const keys = d.keys.map((k) => { const n = kbd(k); el.appendChild(n); return { el: n, dir: k.dir }; });
      el.appendChild(document.createTextNode(d.label));
      box.appendChild(el);
      return { el, keys: d.up ? [] : keys };   // "Soltar": la tecla no se hunde
    });
  }

  // ¿Se está jugando con mando? Manda lo último que se tocó
  function usingPad() {
    const A = window.Aim;
    return !!(A && A.usingPad && A.usingPad() && A.padTime() > st.keyT);
  }

  function fanfare() {
    const sm = window.soundManager, sk = window.SoundKit;
    try { if (sm && sm.playUnlockAbility) sm.playUnlockAbility(); } catch (e) { /* */ }
    if (!sk || !sk.tone) return;
    try {
      sk.tone({ freq: 392, freqTo: 523, sweep: 0.2, gain: 0.06, release: 0.5, stopAt: 0.6 });
      sk.tone({ freq: 659, freqTo: 784, sweep: 0.3, gain: 0.05, release: 0.9, stopAt: 1.1 });
    } catch (e) { /* */ }
  }

  function open(g, c) {
    build();
    st.cur = c;
    seen[c.id] = true;
    persist();
    const el = st.el;
    const pad = usingPad();
    el.style.setProperty('--ec-accent', c.accent);
    el.setAttribute('aria-label', c.title + '. ' + c.desc);
    el.querySelector('h2').textContent = c.title;
    el.querySelector('.ec-desc').textContent = c.desc;
    el.querySelector('.ec-hint kbd').textContent = touching() ? 'Tocá' : pad ? 'A' : 'Intro';
    buildKeys(c, pad);
    st.demo = window.PowerDemos ? window.PowerDemos.create(c.id) : null;
    st.steps = 0;
    // Pausa sin el menú de pausa (igual que el Diario)
    g.isPaused = true;
    g.keys = {};
    const pause = document.getElementById('pause-modal');
    if (pause) pause.classList.add('hidden');
    el.classList.remove('hidden', 'ec-ready');
    void el.offsetWidth;
    el.classList.add('ec-on');
    st.openedAt = performance.now();
    fanfare();
    cancelAnimationFrame(st.raf);
    animate();
  }

  function close(force) {
    if (!st.cur) return;
    if (!force && performance.now() - st.openedAt < MIN_OPEN_MS) return;
    const g = window.gameInstance;
    st.cur = null;
    cancelAnimationFrame(st.raf);
    st.el.classList.remove('ec-on');
    setTimeout(() => { if (!st.cur) st.el.classList.add('hidden'); }, 360);
    if (g) {
      g.keys = {};
      g.isPaused = false;
      const pause = document.getElementById('pause-modal');
      if (pause) pause.classList.add('hidden');
    }
    try { if (window.soundManager && window.soundManager.playPickup) window.soundManager.playPickup(); } catch (e) { /* */ }
  }

  function pendingCard() {
    for (const c of CARDS) if (!seen[c.id] && c.learned()) return c;
    return null;
  }

  function step(g) {
    if (st.cur) return;
    bootSeen();
    if (g.activeNote || !g.player || g.player.dead || g.deathTimer > 0) return;
    // En el multijugador no se pausa la partida de todos: se avisa con la notificación de siempre
    if (window.Multiplayer && window.Multiplayer.isActive && window.Multiplayer.isActive()) return;
    const c = pendingCard();
    if (c) open(g, c);
  }

  window.addEventListener('keydown', () => { st.keyT = performance.now(); }, true);

  window.ElementCard = {
    isOpen: () => !!st.cur,
    announces: () => !(window.Multiplayer && window.Multiplayer.isActive && window.Multiplayer.isActive()),
    // Cierra el texto abierto y muestra la tarjeta pendiente; false si no hay ninguna (npcs.js)
    takeOver: (g) => {
      const c = window.ElementCard.announces() && !st.cur && pendingCard();
      if (!c) return false;
      g.activeNote = null;
      g.hideDialog();
      open(g, c);
      return true;
    },
    // ¿Hay una tarjeta abierta o por abrirse? (memories.js espera a que se cierre)
    busy: () => {
      if (st.cur) return true;
      if (window.Multiplayer && window.Multiplayer.isActive && window.Multiplayer.isActive()) return false;
      bootSeen();
      return !!pendingCard();
    },
    show: (id) => { const c = CARDS.find((k) => k.id === id); const g = window.gameInstance; if (c && g && g.isPlaying) open(g, c); },
    close: () => close(true)
  };

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    try {
      const H = window.GameHooks;
      H.onBeforeUpdate.push((g, running) => {
        if (!running) return;
        try { step(g); } catch (e) { console.error('[Tarjeta de elemento]', e); }
      });
      // Esc / Start / B con la tarjeta abierta la cierran en vez de abrir el menú de pausa
      H.onBeforeTogglePause.push(() => { if (!st.cur) return false; close(); return true; });
      H.onRestartGame.push(() => {
        seen = {};
        if (st.cur) close(true);
      });
    } catch (e) { console.error('[Tarjeta de elemento] no se pudo iniciar:', e); }
  });
})();
