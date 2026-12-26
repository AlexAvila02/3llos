/**
 * Menú de pausa - Ruben: En Busca de Angelo (Claude)
 *
 * La ventana de pausa (#pause-modal) tiene dos vistas: la principal (#pause-main, 5 botones)
 * y OPCIONES (#pause-options, lo que se usa poco). Son la misma ventana a propósito: al cerrar
 * los controles o el multijugador se vuelve sola a la vista desde la que se abrieron.
 *
 * Volver a la principal: botón VOLVER, Esc o B. Start cierra la pausa desde cualquiera.
 * Un botón nuevo va en OPCIONES, salvo que se use en casi todas las pausas.
 *
 * API: PauseMenu.inOptions() · PauseMenu.back() → true si volvió de OPCIONES a la principal
 * Hooks: onInit · onBeforeTogglePause (MAPA.md). El botón B lo delega menu-nav.js.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let game = null;

  function inOptions() {
    const m = $('pause-modal'), o = $('pause-options');
    return !!m && !!o && !m.classList.contains('hidden') && !o.hidden;
  }

  function show(options) {
    $('pause-main').hidden = options;
    $('pause-options').hidden = !options;
    if (game && game.disarmNewGame) game.disarmNewGame();
  }

  // Cambia de vista a la vista del jugador: la selección de teclado / mando pasa a la nueva
  function go(options) {
    const nav = game && game.menuNav;
    const keys = !!(nav && nav.focused && nav.focused.classList.contains('pad-focus'));
    show(options);
    if (keys) nav.setFocus($(options ? 'btn-pause-controls' : 'btn-pause-options'), false);
  }

  function back() {
    if (!inOptions()) return false;
    go(false);
    return true;
  }

  window.PauseMenu = { inOptions, back };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((g) => {
    if (!$('pause-main') || !$('pause-options')) return;
    game = g;
    $('btn-pause-options').addEventListener('click', () => go(true));
    $('btn-pause-back').addEventListener('click', back);
    window.GameHooks.onBeforeTogglePause.push((gm, force) => {
      if (force === null && gm.isPaused && back()) return true; // Esc en OPCIONES: vuelve
      if (force !== false && !gm.isPaused) {
        show(false);                                            // la pausa abre siempre en la principal
        if (gm.notification) gm.notification.classList.add('hidden'); // un aviso viejo taparía el título
      }
      return false;
    });
  });
})();
