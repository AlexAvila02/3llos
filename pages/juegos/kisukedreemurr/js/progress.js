/**
 * Progreso guardado - Ruben: En Busca de Angelo (Claude)
 * Único lugar que lee, escribe y borra el progreso de la partida en localStorage.
 *
 * Para guardar algo nuevo: una entrada en KEYS y, en el módulo,
 *   const save = Progress.read('algo') || { ...valores de una partida nueva };
 *   Progress.write('algo', save);
 * "Reiniciar juego" borra del navegador todo lo de KEYS sin que el módulo haga nada (menos
 * 'partida', ver abajo); el módulo solo vuelve a poner sus variables como al principio en su
 * propio onRestartGame.
 *
 * NO cambiar los nombres guardados ni la forma de los datos: hay partidas hechas con ellos
 * (scripts/play-test.js lo comprueba). Las preferencias (volumen, controles, estilo, mi
 * música, nombre) no son progreso: no van acá y no se borran al reiniciar.
 *
 * API: window.Progress { read(name) → valor o null, write(name, valor), remove(name), KEYS }
 * Hooks: onRestartGame. Se carga primero, así borra antes de que los módulos se reinicien.
 */
(function () {
  'use strict';

  const KEYS = Object.freeze({
    partida: 'ruben_partida_v1',                  // save-game.js: última carta, llaves, muros rotos...
    diario: 'ruben_diario_v1',                    // journal.js: objetos, notas leídas, equipo
    monedas: 'ruben_monedas_v1',                  // coins.js
    abismo: 'ruben_abismo_v1',                    // abyss.js
    energia: 'ruben_energia_v1',                  // stamina.js
    agua: 'ruben_agua_v1',                        // water-power.js: 1 = aprendida
    aguaMaestria: 'ruben_agua_maestria_v1',       // water-power.js
    tierra: 'ruben_tierra_v1',                    // earth-power.js
    recuerdos: 'ruben_recuerdos_v1',              // memories.js
    cartas: 'ruben_cartas_v1',                    // flashbacks.js: recuerdos de cartas ya vistos
    viento: 'ruben_viento_v1',                    // wind-glide.js (planeo) y boss-terron.js (jefe vencido)
    caminos: 'ruben_caminos_v1',                  // power-paths.js: compuertas de agua abiertas
    tarjetas: 'ruben_tarjetas_elemento_v1'        // element-card.js
  });

  function keyOf(name) {
    if (!KEYS[name]) throw new Error(`[Progreso] falta '${name}' en KEYS (js/progress.js)`);
    return KEYS[name];
  }

  // null si no hay nada, si está dañado o si el navegador no deja guardar
  function read(name) {
    const key = keyOf(name);
    try { return JSON.parse(window.localStorage.getItem(key)); } catch (e) { return null; }
  }
  function write(name, value) {
    const key = keyOf(name);
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* sin guardado */ }
  }
  function remove(name) {
    const key = keyOf(name);
    try { window.localStorage.removeItem(key); } catch (e) { /* sin guardado */ }
  }

  // 27/12: la Cornisa pasó de la sala 7 a la 28 (la 7 es ahora la guarida de Terrón). En la
  // guarida no hay objetos, cartas ni barrancos: un guardado que nombre la 7 habla de la Cornisa.
  function moveRoom7() {
    const d = read('diario'), c = d && d.collected;
    if (c && c['7:0']) { c['28:0'] = c['7:0']; delete c['7:0']; write('diario', d); }
    const p = read('partida');
    if (p && p.room === 7) { p.room = 28; write('partida', p); }
    const a = read('abismo');
    if (a && a.back && a.back.room === 7) { a.back.room = 28; write('abismo', a); }
  }
  moveRoom7();

  window.Progress = { read, write, remove, KEYS };

  // Mismas listas iniciales que crean los demás módulos: este archivo se carga primero
  const H = window.GameHooks = window.GameHooks || { onInit: [], onRoomLoad: [], onUpdate: [], onRenderWorld: [], onAction: [] };
  (H.onRestartGame = H.onRestartGame || []).push(() => {
    // 'partida' la maneja save-game.js: al reiniciar se vuelve a guardar sola, y de invitado
    // en multijugador no hay que tocar la propia
    for (const name of Object.keys(KEYS)) if (name !== 'partida') remove(name);
  });
})();
