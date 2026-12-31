/**
 * Copas de los Susurros (sala 32) - Ruben: En Busca de Angelo (Claude)
 *
 * Arriba del Bosque de los Susurros (sala 3): se sube planeando por la corriente de aire del
 * hueco entre las copas (js/power-paths.js). Se cruza de corriente en corriente; abajo no hay
 * vacío: el que cae vuelve al bosque y puede subir otra vez.
 */
(function () {
  'use strict';

  const { addRoom, ceiling, wall, ruin, shade, wasp } = window.RoomKit;

  addRoom({
    id: 32,
    name: 'COPAS DE LOS SUSURROS',
    biome: 'bosque',
    width: 1760,
    height: 540,
    platforms: [
      ceiling(0, 1760), wall(0), wall(1730),
      { x: 130, y: 460, w: 220, h: 80, type: 'ground' },   // copa de llegada
      ruin(220, 190, 110),                                 // hacia atrás, desde la primera corriente (emblema)
      ruin(640, 210, 120),
      ruin(1190, 150, 120),                                // nido (pluma)
      ruin(1640, 330, 90)                                  // la última copa (emblema)
    ],
    updrafts: [
      { x: 430, y: 100, w: 110, h: 440 },
      { x: 990, y: 90, w: 110, h: 450 },
      { x: 1430, y: 250, w: 100, h: 290 }
    ],
    tablets: [],
    collectibles: [
      { item: 'pluma', x: 1250, y: 114 },
      { item: 'emblema', x: 275, y: 154 },
      { item: 'emblema', x: 1685, y: 294 }
    ],
    exits: [
      // Todo el fondo baja al bosque (sin tocar los bordes: ahí las salidas valen a cualquier altura)
      { x: 40, y: 500, w: 1680, h: 60, targetRoom: 3, targetX: 1098, targetY: 60, hint: { dir: 'down', x: 30, w: 100 } }
    ],
    spawnEnemies: () => [shade(860, 240), wasp(1500, 170)],
    spawnDebris: () => []
  });
})();
