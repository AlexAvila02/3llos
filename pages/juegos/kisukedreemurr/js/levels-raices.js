/**
 * Pozo de las Raíces - Ruben: En Busca de Angelo (Claude, 31/12)
 *
 * Primera sala alta del juego: sala 31, tres pantallas de alto (1620). Rincón opcional al este
 * de las Raíces del Roble Viejo (sala 5): se entra arriba, se baja y se vuelve trepando.
 * Las raíces finas (RoomKit.branch) se atraviesan desde abajo; con Abajo + saltar se baja.
 *
 * Es también el ejemplo para otras salas altas (MAPA.md → "Salas altas"):
 *   - `height` mayor que 540: la cámara sube y baja sola.
 *   - `cave: true`: fondo de gruta (sin sol ni hora del día).
 *   - `paintBackdrop(ctx, cam)`: decorado propio entre el fondo y las plataformas.
 */
(function () {
  'use strict';

  const { addRoom: R, ceiling, ruin, branch, crawler, scorpion, shade, stone } = window.RoomKit;

  const W = 1120, H = 1620, FLOOR = 1540;

  // ==========================================================
  // Decorado: tierra y raíces del roble en dos planos con paralaje. Se pinta una sola vez
  // en lienzos altos; con pixel art, colores lisos (los degradados se parten en franjas).
  // ==========================================================
  const LAYERS = [
    { k: 0.35, cv: null },   // lejos: tierra por capas y raíces finas
    { k: 0.65, cv: null }    // cerca: raíces gruesas a los costados
  ];
  let seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // Raíz que baja serpenteando y se afina, con sus ramales
  function drawRoot(c, x, y, len, wide, color, sway) {
    const N = 26, ph = rnd() * 6, L = [], Q = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, w = wide * (1 - u * 0.85) / 2;
      const cx = x + Math.sin(ph + u * 5) * sway * u + Math.sin(ph * 2 + u * 13) * sway * 0.2;
      L.push([cx - w, y + len * u]); Q.push([cx + w, y + len * u]);
    }
    c.fillStyle = color;
    c.beginPath();
    L.concat(Q.reverse()).forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
    c.fill();
    if (wide < 14) return;
    for (let i = 6; i < N - 3; i += 5) {
      const side = rnd() < 0.5 ? -1 : 1, p = L[i];
      drawRoot(c, p[0] + wide * 0.3, p[1], len * (0.16 + rnd() * 0.12), wide * 0.34, color, side * 30);
    }
  }

  function paintLayer(n) {
    const lay = LAYERS[n], cv = document.createElement('canvas');
    cv.width = 960 + Math.ceil((W - 960) * lay.k);
    cv.height = 540 + Math.ceil((H - 540) * lay.k);
    const c = cv.getContext('2d'), w = cv.width, h = cv.height;
    seed = 4177 + n * 977;
    if (n === 0) {
      // Capas de tierra: cada vez más oscura hacia el fondo
      ['#5a463c', '#4d3a36', '#41312f', '#35282b'].forEach((col, i) => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, h);
        for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, i ? h * i / 4 + Math.sin(x * 0.011 + i * 2) * 16 + Math.sin(x * 0.037 + i) * 6 : 0);
        c.lineTo(w + 8, h);
        c.closePath();
        c.fill();
      });
      for (let i = 0; i < 46; i++) {   // piedras enterradas
        c.fillStyle = i % 3 ? '#2f2428' : '#6a5448';
        c.beginPath();
        c.ellipse(rnd() * w, 60 + rnd() * (h - 80), 6 + rnd() * 12, 4 + rnd() * 7, rnd() - 0.5, 0, Math.PI * 2);
        c.fill();
      }
      for (let i = 0; i < 6; i++) drawRoot(c, 90 + i * (w - 160) / 5 + rnd() * 40, -20, h * (0.5 + rnd() * 0.5), 20 + rnd() * 10, '#2f2428', 46);
    } else {
      [[20, 1, 74], [w - 24, 0.95, 82], [w * 0.52, 0.55, 40], [w * 0.29, 0.34, 26], [w * 0.78, 0.4, 28]].forEach(([x, len, wide]) =>
        drawRoot(c, x, -20, h * len + 20, wide, '#241a22', 36));
    }
    lay.cv = cv;
  }

  function paintBackdrop(ctx, cam) {
    const PA = window.PixelArt, snap = PA && PA.snap ? PA.snap : Math.round;
    for (let n = 0; n < LAYERS.length; n++) {
      const lay = LAYERS[n];
      if (!lay.cv) paintLayer(n);
      ctx.drawImage(lay.cv, -snap(cam.x * lay.k), -snap(cam.y * lay.k));
    }
  }

  // ==========================================================
  // SALA 31: Pozo de las Raíces (bosque). Escalones de 108 px: un salto completo llega a 144.
  // ==========================================================
  R({
    id: 31,
    name: 'POZO DE LAS RAÍCES',
    biome: 'bosque',
    cave: true,
    width: W,
    height: H,
    paintBackdrop,
    platforms: [
      ceiling(0, W),
      { x: 0, y: 460, w: 260, h: 80, type: 'ground' },              // repisa de entrada
      { x: 0, y: 540, w: 30, h: 1000, type: 'wall' },
      { x: W - 30, y: 0, w: 30, h: FLOOR, type: 'wall' },
      { x: 0, y: FLOOR, w: W, h: 80, type: 'ground' },
      // Raíces, de arriba hacia abajo; las que están encimadas se suben de un salto derecho
      branch(300, 568, 170),
      branch(330, 676, 170), branch(520, 784, 170), branch(560, 892, 180),
      branch(330, 1000, 170), branch(300, 1108, 170),
      branch(110, 1216, 170), branch(140, 1324, 170), branch(350, 1432, 180),
      // Piedra firme: nicho bajo la entrada y repisa del este
      ruin(30, 784, 170), ruin(800, 1000, 290)
    ],
    tablets: [
      {
        x: 170, y: 415, style: 'cartel', speaker: 'Cartel del camino',
        text: '«Las raíces finas ceden: saltando desde abajo se atraviesan. Para bajar por ellas, apretá abajo y saltá.»'
      }
    ],
    collectibles: [
      { item: 'emblema', x: 80, y: 748 },       // nicho escondido bajo la entrada
      { item: 'emblema', x: 1030, y: 1504 }     // el fondo del pozo
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 5, targetX: 1350, targetY: 410 }
    ],
    spawnEnemies: () => [
      shade(700, 640),
      crawler(940, 1000, 90),
      shade(220, 1090),
      scorpion(800, FLOOR, 150)
    ],
    spawnDebris: () => [stone(1040, 1000), stone(620, FLOOR)]
  });
})();
