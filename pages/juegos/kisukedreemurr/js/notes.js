/**
 * Cartas de Angelo y carteles: cartel "↑ Leer" - Ruben: En Busca de Angelo (Claude)
 *
 * Hay dos clases de notas:
 *  - Cartas (`letter: 'id'`): PUNTOS DE GUARDADO. Cada vez que Ruben lee una queda guardada la
 *    partida ahí (SaveGame.setPoint) y, la primera vez, trae un recuerdo (flashbacks.js).
 *  - Carteles e inscripciones (`style: 'cartel' | 'inscripcion'`): solo texto.
 *
 * Las notas (`room.tablets`) NO se abren solas: al pararse sobre una aparece el cartel
 * "↑ Leer" y SOLO con ARRIBA (W/↑, stick o cruceta) se abre el texto. Otro ARRIBA o alejarse
 * lo cierra (main.js). En pantalla sale `corta` si la nota la tiene; el Diario muestra `text`.
 * Al abrirse se asigna game.activeNote = nota, que es lo que usan el Diario (notas leídas) y
 * el desbloqueo de "Jalar el Aire" (wind-pull.js).
 * Usa la burbuja de npcs.js (window.NPCs.drawBubble).
 * Hooks: onBeforeUpdate · onBeforeRoomLoad · onRenderWorld (ver MAPA.md).
 */
(function () {
  'use strict';

  const clock = { t: 0 };

  // ---------------- notas de Angelo: cartel "↑ Leer" ----------------
  // Al pararse sobre una nota aparece el cartel; SOLO con ARRIBA (W/↑, stick o cruceta)
  // se abre el texto (nunca se abre sola ni con Interactuar). Alejarse lo cierra. Al abrirse se asigna
  // game.activeNote = nota, que es lo que usan el Diario (notas leídas) y el desbloqueo
  // de "Jalar el Aire".
  const notes = { near: null, prevUp: false };

  function findNearTablet(g) {
    const room = g.world && g.world.getCurrentRoom();
    if (!room || !room.tablets || g.player.dead) return null;
    const px = g.player.x + g.player.width / 2;
    const py = g.player.y + g.player.height / 2;
    for (const tab of room.tablets) {
      if (Math.abs(px - (tab.x + 11)) < 38 && Math.abs(py - (tab.y + 17)) < 46) return tab;
    }
    // La que ya está abierta se puede cerrar (o completar) desde un poco más lejos
    const open = g.activeNote;
    if (open && room.tablets.includes(open) && g.constructor.stillReading(px - (open.x + 11), py - (open.y + 17))) return open;
    return null;
  }

  function readNote(g, tab) {
    if (g.activeNote === tab) {
      // Ya abierta: un toque completa el texto que se está escribiendo; el siguiente la cierra
      if (g.passDialog()) { g.activeNote = null; g.hideDialog(); }
      return;
    }
    if (tab.letter) {
      const saved = !!window.SaveGame && window.SaveGame.setPoint(g, tab);
      const tell = () => { if (saved) g.showNotification('Partida guardada'); };
      // Primera lectura: el recuerdo. En multijugador no se puede pausar a los demás
      const F = window.Flashbacks, coop = !!(window.Multiplayer && window.Multiplayer.isActive());
      if (F && !coop && !F.seen(tab.letter) && F.play(g, tab, tell)) return;
      tell();
    }
    g.activeNote = tab;
    g.showDialog(tab.speaker, tab.corta || tab.text, true);
  }

  function notesStep(g) {
    notes.near = findNearTablet(g);
    const cm = g.controlsManager;
    const up = !!((cm && cm.isActive && cm.isActive('aimUp', g.keys)) || g.keys.PadUp ||
      (!cm && (g.keys.KeyW || g.keys.ArrowUp)));
    if (up && !notes.prevUp && notes.near && g.deathTimer <= 0) readNote(g, notes.near);
    notes.prevUp = up;
  }

  const touching = () => !!(window.TouchControls && window.TouchControls.active());
  function notesRender(g, ctx, cam) {
    const tab = notes.near;
    if (!tab || g.activeNote === tab || !g.isPlaying || g.isPaused) return;
    const verb = tab.letter && window.Flashbacks && window.Flashbacks.seen(tab.letter) ? 'Guardar' : 'Leer';
    window.NPCs.drawBubble(ctx, (touching() ? 'USAR · ' : '↑ ') + verb, tab.x + 11 - cam.x, tab.y - cam.y - 36 + Math.sin(clock.t * 0.08) * 2);
  }

  function install() {
    const H = window.GameHooks;
    H.onBeforeUpdate.push((game, running) => {
      if (!running) return;
      clock.t++;
      notesStep(game);
    });
    H.onBeforeRoomLoad.push(() => { notes.near = null; });
    H.onRenderWorld.push((game, ctx, cam) => {
      try { notesRender(game, ctx, cam); } catch (e) { console.error('[Notas]', e); }
    });
  }

  // Botón USAR de js/touch-controls.js
  window.Notes = { getNear: () => notes.near, read: (g) => { if (notes.near && g.deathTimer <= 0) readNote(g, notes.near); } };

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Notas] no se pudo iniciar:', e); }
  });
})();
