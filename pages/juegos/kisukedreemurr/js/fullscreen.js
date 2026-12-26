/**
 * Pantalla - Ruben: En Busca de Angelo (Claude)
 *
 * El juego se diseña a 960×540 y acá se agranda (o achica) entero, con HUD y menús incluidos,
 * hasta ocupar toda la ventana sin deformarse. También maneja la pantalla completa del
 * navegador: botón en el menú de inicio y en la pausa (OPCIONES).
 *
 * Al agrandar con `transform`, el resto del juego sigue midiendo 960×540: nadie tiene que
 * enterarse. Para posiciones del ratón usar getBoundingClientRect() (como js/aim.js).
 *
 * API: GameScreen.scale · GameScreen.isFull() · GameScreen.toggle()
 */
(function () {
  'use strict';

  const W = 960, H = 540;
  const box = document.getElementById('game-container');
  if (!box) return;

  const GS = window.GameScreen = { scale: 1, isFull, toggle };

  function fit() {
    const dpr = window.devicePixelRatio || 1;
    // (clientWidth y no innerWidth: en celulares innerWidth crece si algo sobresale)
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    if (!vw || !vh) return;
    // Ancho y posición en píxeles enteros de la pantalla: el pixel art queda nítido
    const k = Math.floor(W * Math.min(vw / W, vh / H) * dpr) / (W * dpr);
    const at = (free) => Math.floor(Math.max(0, free / 2) * dpr) / dpr;
    GS.scale = k;
    box.style.transform = `translate(${at(vw - W * k)}px, ${at(vh - H * k)}px) scale(${k})`;
    if (window.PixelArt && window.PixelArt.resized) window.PixelArt.resized();
  }

  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function isFull() { return !!fsElement(); }

  function toggle() {
    const root = document.documentElement;
    if (isFull()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    const ask = root.requestFullscreen || root.webkitRequestFullscreen;
    const fail = () => {
      const g = window.gameInstance;
      if (g && g.showNotification) g.showNotification('Pantalla completa: usá F11 o el botón con un clic');
    };
    if (!ask) { fail(); return; }
    try {
      const p = ask.call(root, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(fail); // p. ej. pedida con el mando: el navegador exige teclado o ratón
    } catch (e) { fail(); }
  }

  const buttons = [];
  function refresh() {
    const on = isFull();
    for (const b of buttons) b.querySelector('.btn-label').textContent = on ? 'SALIR DE PANTALLA COMPLETA' : 'PANTALLA COMPLETA';
    // Esc sigue siendo la pausa del juego (Chrome y Edge; para salir se mantiene apretada)
    const kb = navigator.keyboard;
    if (kb && kb.lock) { if (on) kb.lock(['Escape']).catch(() => {}); else kb.unlock(); }
    fit();
  }

  function make(parent, before, icon) {
    if (!parent) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-secondary';
    b.innerHTML = (icon && window.UIIcons ? window.UIIcons.svg('expand', 'ui-icon') : '') + '<span class="btn-label"></span>';
    b.addEventListener('click', toggle);
    parent.insertBefore(b, before || null);
    buttons.push(b);
  }

  window.addEventListener('resize', fit);
  window.addEventListener('load', fit);
  document.addEventListener('fullscreenchange', refresh);
  document.addEventListener('webkitfullscreenchange', refresh);
  fit();

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    make(document.querySelector('#overlay-screen .menu-actions'), null, false);
    make(document.querySelector('#pause-options .pause-actions'), document.getElementById('btn-pause-style'), true);
    refresh();
  });
})();
