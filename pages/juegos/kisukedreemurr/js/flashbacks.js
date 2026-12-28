/**
 * Flashbacks de las cartas de Angelo - Ruben: En Busca de Angelo (Claude)
 *
 * La primera vez que Ruben lee una carta (`letter: 'id'` en room.tablets) empieza a leerse y, a
 * las pocas palabras, la pantalla se oscurece y entra un recuerdo de cuando era chico con
 * Angelo. Al terminar vuelve la carta, ahora completa. Con la primera ('viento') Ruben recuerda
 * cómo se usa el viento: recién al volver queda leída, y eso es lo que desbloquea el poder
 * (journal.js anota '1:0' → wind-pull.js) y abre su tarjeta (element-card.js). En esa carta el
 * juego sigue en pausa hasta pasarla: de la carta se va directo a la tarjeta, sin poder moverse
 * en el medio.
 *
 * El juego queda en pausa mientras dura. Interactuar, saltar, Intro, clic, un toque o A/B/X/Y del
 * mando pasan la línea; Esc o Start saltan el recuerdo. En multijugador no se puede pausar a los demás: la carta se lee
 * sin recuerdo (notes.js), que queda pendiente para cuando se juegue solo.
 *
 * Las escenas (dibujo, actores y textos) están en flashback-scenes.js.
 * Guardado: Progress 'cartas' = { id: true } (recuerdos ya vistos).
 *
 * API: window.Flashbacks.play(g, tab, alTerminar) · .seen(id) · .isPlaying() · .advance() · .skip()
 * Hooks: onBeforeUpdate · onAfterUpdate · onFreezeInput · onRenderScene · onAfterRender (antes que pixel-art.js) ·
 *        onBeforeTogglePause · onKeepDialog · onBeforeRoomLoad · onRestartGame (ver MAPA.md).
 */
(function () {
  'use strict';

  const W = 960, H = 540;
  const BAR_TOP = 42, BAR_BOTTOM = 84;      // franjas negras de cine; abajo va el texto
  // Carta: cuándo empieza a oscurecer, cuándo se apaga del todo, se va el texto y entra la escena
  const DARK_FROM = 90, DARK_TO = 215, TEXT_OUT = 205, SCENE_AT = 245;
  const FADE_IN = 45, FADE_OUT = 50, BACK = 45;
  const FIRST_WORDS = 70;                   // letras de la carta que se llegan a leer
  const BLACK = '#120b07';

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const readFrames = (text) => 80 + text.length * 1.5;

  const marker = { __flashback: true };     // g.activeNote mientras dura
  // phase: null · 'read' (la carta se oscurece) · 'scene' · 'out' (se apaga) · 'back' (vuelve el mundo)
  // Si la carta enseña un poder, además: 'letter' (en pausa hasta pasarla) · 'card' (un cuadro de
  // juego, sin teclas, para que wind-pull.js y el Diario la anoten antes de abrir la tarjeta)
  const st = { phase: null, t: 0, tab: null, done: null, scene: null, line: -1, lt: 0, dark: 0, afterCard: null };
  let seen = window.Progress.read('cartas') || {};

  // Primeras palabras de la carta, cortadas en un espacio
  function opening(text) {
    if (text.length <= FIRST_WORDS) return text;
    return text.slice(0, text.lastIndexOf(' ', FIRST_WORDS)).replace(/[.,;:]+$/, '') + '...';
  }

  function hud(hide) {
    const el = document.getElementById('hud-overlay');
    if (el) el.classList.toggle('flashback', hide);
  }

  function chime() {
    const sk = window.SoundKit;
    if (!sk) return;
    // Cajita de música: arpegio que baja, como quien se queda dormido
    [1175, 988, 784, 587].forEach((freq, i) => sk.tone({ freq, gain: 0.05, release: 1.3, stopAt: 1.4, delay: i * 0.24 }));
  }

  function play(g, tab, done) {
    const def = window.FlashbackScenes && window.FlashbackScenes[tab.letter];
    if (!def || st.phase) return false;
    st.phase = 'read'; st.t = 0; st.dark = 0;
    st.tab = tab; st.done = done || null;
    g.isPaused = true;
    g.keys = {};
    g.activeNote = marker;
    hud(true);
    g.showDialog(tab.speaker, opening(tab.text), true);
    return true;
  }

  function startScene(g) {
    st.phase = 'scene'; st.t = 0; st.line = -1; st.lt = 0;
    st.scene = window.FlashbackScenes.create(st.tab.letter);
    g.hideDialog();
  }

  function showLine(g, i) {
    st.line = i; st.lt = 0;
    const [who, text] = st.scene.lines[i];
    g.showDialog(who || st.scene.title, text, true);
  }

  function nextLine(g) {
    if (st.line + 1 < st.scene.lines.length) showLine(g, st.line + 1);
    else endScene(g);
  }

  function endScene(g) {
    st.phase = 'out'; st.t = 0;
    g.hideDialog();
  }

  function comeBack(g) {
    st.phase = 'back'; st.t = 0;
    st.scene = null;
    // La carta entera: acá está la pista de hacia dónde siguió Angelo
    g.showDialog(st.tab.speaker, st.tab.text, true);
    g.finishTyping();
  }

  // ¿Al terminar esta carta se abre la tarjeta de un poder nuevo?
  function teaches(tab) {
    const C = window.ElementCard, wind = window.WindPull;
    return tab.style === 'aire' && !!C && C.announces() && !!wind && !wind.isUnlocked();
  }

  const hintEl = () => document.querySelector('#dialog-box .dialog-hint');
  let hintText = null;                      // el aviso original del cuadro, para devolverlo

  // ¿Se está jugando con mando? Manda lo último que se tocó (tecla, ratón o mando)
  let keyT = -1e9;
  function usingPad() {
    const A = window.Aim;
    return !!(A && A.usingPad && A.usingPad() && A.padTime() > keyT);
  }

  // A, B y Start llegan por togglePause (main.js, en pausa). X e Y no: se leen acá
  const isDown = (pad, i) => !!(pad && pad.buttons[i] && pad.buttons[i].pressed);
  const padHeld = { 2: false, 3: false };
  function readPad(g) {
    const pad = g.getPad ? g.getPad() : null;
    for (const i of [2, 3]) {
      const down = isDown(pad, i);
      if (down && !padHeld[i] && st.phase) advance();
      padHeld[i] = down;
    }
  }
  const startPressed = (g) => isDown(g.getPad ? g.getPad() : null, 9) && !(g.padPrev && g.padPrev[9]);

  function holdLetter(g) {
    st.phase = 'letter'; st.t = 0;
    const el = hintEl(), TC = window.TouchControls;
    if (!el) return;
    if (hintText === null) hintText = el.textContent;
    el.textContent = TC && TC.active() ? '[Tocá para seguir]' : usingPad() ? '[A para seguir]' : '[Intro para seguir]';
    g.dialogBox.classList.remove('auto');   // con 'auto' el aviso no se ve
  }

  function restoreHint(g) {
    if (hintText === null) return;
    hintEl().textContent = hintText;
    hintText = null;
    g.dialogBox.classList.add('auto');
  }

  function close(g) {
    restoreHint(g);
    st.phase = null; st.dark = 0; st.scene = null;
    g.keys = {};
    g.isPaused = false;
    hud(false);
  }

  function finish(g) {
    const { tab, done } = st;
    const card = teaches(tab);
    seen[tab.letter] = true;
    window.Progress.write('cartas', seen);
    close(g);
    g.activeNote = tab;      // el Diario la anota como leída
    if (card) st.phase = 'card';
    else if (done) done();
  }

  // Ya quedó anotada: la tarjeta reemplaza a la carta. El aviso de guardado espera a que se cierre
  function openCard(g) {
    st.phase = null;
    if (window.ElementCard.takeOver(g)) st.afterCard = st.done;
    else if (st.done) st.done();
  }

  // Se corta sin terminar (cambio de sala forzado, partida nueva): el recuerdo queda sin ver
  function abort(g) {
    st.afterCard = null;
    if (!st.phase) return;
    close(g);
    g.activeNote = null;
    g.hideDialog();
  }

  // Un toque: completa el texto, pasa la línea o apura la oscuridad
  function advance() {
    const g = window.gameInstance;
    if (st.phase === 'read') { if (st.t > 20) st.t = Math.max(st.t, DARK_FROM); }
    else if (st.phase === 'scene' && st.line >= 0) { if (g.dialogTyping) g.finishTyping(); else nextLine(g); }
    // Termina en el próximo cuadro: así el clic que la pasa no es también un espadazo
    else if (st.phase === 'letter') st.t = Infinity;
  }

  function skip() {
    const g = window.gameInstance;
    if (st.phase === 'read') { st.scene = null; g.hideDialog(); st.phase = 'out'; st.t = Math.round(st.dark * FADE_OUT); }
    else if (st.phase === 'scene') endScene(g);
    else advance();
  }

  function step(g) {
    if (st.afterCard && !window.ElementCard.isOpen()) { const done = st.afterCard; st.afterCard = null; done(); }
    if (!st.phase || st.phase === 'card') return;
    st.t++;
    if (st.phase === 'read') {
      st.dark = clamp((st.t - DARK_FROM) / (DARK_TO - DARK_FROM));
      if (st.t === DARK_FROM + 20) chime();
      if (st.t === TEXT_OUT) g.hideDialog();
      if (st.t >= SCENE_AT) startScene(g);
    } else if (st.phase === 'scene') {
      st.dark = 1 - clamp(st.t / FADE_IN);
      if (st.line < 0) { if (st.t >= FADE_IN) showLine(g, 0); } else {
        st.lt++;
        const [, text, min] = st.scene.lines[st.line];
        if (!g.dialogTyping && st.lt >= Math.max(readFrames(text), min || 0)) nextLine(g);
      }
      if (st.scene) st.scene.step(Math.max(0, st.line), st.lt);
    } else if (st.phase === 'out') {
      st.dark = clamp(st.t / FADE_OUT);
      if (st.scene) st.scene.step(st.scene.lines.length - 1, 9999);
      if (st.t >= FADE_OUT) comeBack(g);
    } else if (st.phase === 'back') {
      st.dark = 1 - clamp(st.t / BACK);
      if (st.t >= BACK) { if (teaches(st.tab)) holdLetter(g); else finish(g); }
    } else if (st.t >= 2 * readFrames(st.tab.text)) finish(g);   // aparece entera de golpe: más tiempo que una línea
  }

  // En pixel art la oscuridad baja de a escalones, como el fundido de una consola vieja
  function shade(ctx) {
    if (st.dark <= 0) return;
    const pixel = !!(window.PixelArt && window.PixelArt.enabled);
    ctx.save();
    ctx.globalAlpha = pixel ? Math.round(st.dark * 8) / 8 : st.dark;
    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawScene(ctx) {
    ctx.save();
    st.scene.draw(ctx);
    ctx.restore();
    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, BAR_TOP);
    ctx.fillRect(0, H - BAR_BOTTOM, W, BAR_BOTTOM);
    const TC = window.TouchControls;
    if (st.phase === 'scene' && !(TC && TC.active())) {
      ctx.save();
      ctx.font = '600 14px Outfit, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#b58952';
      ctx.fillText(usingPad() ? 'A: seguir  ·  Start: saltar' : 'Esc: saltar', W - 24, BAR_TOP / 2);
      ctx.restore();
    }
  }

  const KEYS = ['Enter', 'NumpadEnter', 'Space', 'KeyE', 'KeyW', 'ArrowUp', 'Escape'];

  function install() {
    const H2 = window.GameHooks;
    const css = document.createElement('style');
    css.textContent = '#hud-overlay > * { transition: opacity .4s ease; } ' +
      '#hud-overlay.flashback > *:not(#dialog-box) { opacity: 0; pointer-events: none; }';
    document.head.appendChild(css);

    H2.onBeforeUpdate.push((g) => {
      try { readPad(g); step(g); } catch (e) { console.error('[Flashback]', e); if (st.phase) { comeBack(g); finish(g); } }
    });
    H2.onAfterUpdate.push((g, running) => {
      if (!running || st.phase !== 'card' || g.hitStopFrames > 0) return;
      try { openCard(g); } catch (e) { console.error('[Flashback]', e); st.phase = null; }
    });
    H2.onFreezeInput.push(() => st.phase === 'card');
    H2.onRenderScene.push((g, ctx) => {
      if (!st.scene) return false;
      drawScene(ctx);
      return true;
    });
    // Se registra antes que el de pixel-art.js (orden de index.html): la oscuridad también se convierte
    H2.onAfterRender.push((g, ctx) => shade(ctx));
    // Mando: A / B / Start llegan como togglePause(false), y Start salta; el botón de pausa, sin valor
    H2.onBeforeTogglePause.push((g, force) => {
      if (!st.phase) return false;
      if (force === null || (force === false && startPressed(g))) skip(); else if (force === false) advance();
      return true;
    });
    H2.onBeforeRoomLoad.push((g) => abort(g));
    // El cuadro en que se abre la carta sigue corriendo: que nadie la cierre por distancia
    H2.onKeepDialog.push((g) => g.activeNote === marker || st.phase === 'card');
    H2.onRestartGame.push((g) => { abort(g); seen = {}; });

    window.addEventListener('keydown', (e) => {
      keyT = performance.now();
      if (!st.phase || e.ctrlKey || e.metaKey || e.altKey || !KEYS.includes(e.code)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') skip(); else advance();
    }, true);
    window.addEventListener('pointerdown', () => { if (st.phase) advance(); }, true);
  }

  window.Flashbacks = {
    play, advance, skip,
    seen: (id) => !!seen[id],
    isPlaying: () => !!st.phase,
    phase: () => st.phase,
    line: () => st.line
  };

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    try { install(); } catch (e) { console.error('[Flashback] no se pudo iniciar:', e); }
  });
})();
