/**
 * Escenas de los flashbacks - Ruben: En Busca de Angelo (Claude)
 *
 * Un recuerdo de Ruben y Angelo de chicos por cada carta. Los pasa flashbacks.js. Los hermanos
 * son el mismo dibujo de Ruben (player.js) agrandado y sin espada. Angelo es una sombra negra y
 * difusa, sin cara ni ropa: Ruben se olvidó de cómo era (pedido del usuario). Ver shadow().
 *
 * Para sumar una carta: `letter: 'id'` en la nota de la sala y una entrada en SCENES con el mismo id:
 *   title, biome, hour (0 = tarde, 1 = noche cerrada)
 *   lines: [[quién | null (narrador), texto, cuadros mínimos]]
 *   start(s)            arma la escena (s.r = Ruben, s.a = Angelo ya existen)
 *   step(s, line, lt)   un cuadro. line = línea en pantalla, lt = cuadros desde que apareció.
 *                       Escribir destinos (a.to, s.power...), no sumar: el jugador puede pasar
 *                       las líneas rápido
 *   back(s, c)          detrás del suelo · mid(s, c) detrás de los hermanos · front(s, c) delante
 *
 * API: window.FlashbackScenes[id] · .create(id) → { title, lines, step(line, lt), draw(ctx) }
 */
(function () {
  'use strict';

  const W = 960, H = 540;
  const FLOOR = 414;
  const INK = '#3a2416';
  const CAM = Object.freeze({ x: 0, y: 0 });
  const RUBEN = { tunic: '#5f9e6e', scarf: '#d9a634' };     // de chico

  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ramp = (t, a, b) => clamp((t - a) / (b - a));
  const pixel = () => !!(window.PixelArt && window.PixelArt.enabled);
  const snap = (v) => (pixel() ? window.PixelArt.snap(v) : v);
  const kit = (fn, ...args) => { const k = window.SoundKit; if (k && k[fn]) k[fn](...args); };

  // ---------------- los hermanos ----------------
  function brother(who, x, facing, size) {
    const p = new Player(-12, -38);          // los pies en (0, 0): se dibuja con escala
    p.gear = { weapon: 'ninguna', outfit: null };
    p.palette = RUBEN;
    p.ownPalette = true;                     // el multijugador no le cambia los colores
    p.isGrounded = true;
    p.facing = p.anim.lastFacing = facing;
    for (let i = 0; i < 20; i++) p.updateCapePhysics();
    // to = a dónde camina · kneel = 1 se agacha · lie = 1 acostado
    return { p, x, y: FLOOR, base: FLOOR, size, to: null, speed: 2.4, vy: 0, air: false, kneel: 0, k: 0, lie: 0, forgotten: who === 'angelo' };
  }

  function hop(a, v = 5.5) { if (!a.air) { a.air = true; a.vy = -v; a.p.anim.sy = 1.2; } }

  function stepBrother(a) {
    const p = a.p;
    let dir = 0;
    if (a.to !== null) {
      const d = a.to - a.x;
      if (Math.abs(d) <= a.speed) { a.x = a.to; a.to = null; }
      else { dir = Math.sign(d); a.x += dir * a.speed; p.facing = dir; }
    }
    p.vx = dir * 2.4;                        // más rápido levantaría polvo en la sala del juego
    if (a.air) {
      a.vy += 0.45; a.y += a.vy; p.vy = a.vy;
      if (a.y >= a.base) { a.y = a.base; a.air = false; p.vy = 0; p.anim.sy = 0.82; }
    }
    p.isGrounded = !a.air;
    a.k += (a.kneel - a.k) * 0.12;
    p.fatigue = a.k > 0.01 ? { tired: 0, kneel: a.k, collapse: 0, breath: (p.fatigue ? p.fatigue.breath : 0) + 0.04 } : null;
    p.stepWalkCycle();
    p.updateAnimation(dir);
    p.updateCapePhysics();
  }

  function figure(c, a, t) {
    const s = a.size, X = snap(a.x), Y = snap(a.y), m = a.lie ? 64 : 38;
    const paint = (k) => {
      k.save();
      k.translate(X, Y);
      if (a.lie) { k.translate(0, -9 * s); k.rotate(-Math.PI / 2 * a.p.facing); k.translate(0, 19 * s); }
      k.scale(s, s);
      a.p.render(k, CAM);
      k.restore();
    };
    if (a.forgotten) shadow(c, X, Y, s, paint, t, a.night);
    else if (pixel()) window.PixelArt.sprite(c, X - m * s, Y - 60 * s, m * 2 * s, 68 * s, paint);
    else paint(c);
  }

  // Sombra difusa: la figura pasa a una grilla de celdas, sin colores; el borde se deshace
  // y sube como humo (de noche, con un borde de luna para que no se pierda). En pixel art las celdas son lisas; en el dibujo, el borde es suave.
  let maskCv = null, mask = null, fogCv = null, fog = null, at = null;   // at = dónde quedó la sombra
  function shadow(c, X, Y, s, paint, t, night) {
    // Q = tamaño de la celda contra una de 3 px: el humo mide lo mismo en los dos estilos
    const CELL = pixel() ? window.PixelArt.CELL : 3, Q = CELL / 3, SMOKE = Math.round(10 / Q); // SMOKE = celdas de más arriba y a los lados
    const cols = Math.ceil(76 * s / CELL) + SMOKE * 2, rows = Math.ceil(64 * s / CELL) + SMOKE, n = cols * rows;
    if (!mask) {
      maskCv = document.createElement('canvas'); mask = maskCv.getContext('2d', { willReadFrequently: true });
      fogCv = document.createElement('canvas'); fog = fogCv.getContext('2d');
    }
    maskCv.width = fogCv.width = cols; maskCv.height = fogCv.height = rows;     // (también los borra)
    const x0 = X - Math.round(cols / 2) * CELL, y0 = Y - Math.round(rows - 4 * s / CELL) * CELL;
    mask.setTransform(1 / CELL, 0, 0, 1 / CELL, -x0 / CELL, -y0 / CELL);
    paint(mask);
    const src = mask.getImageData(0, 0, cols, rows).data;
    let body = new Float32Array(n), dense = new Float32Array(n);
    for (let i = 0; i < n; i++) body[i] = src[i * 4 + 3] > 120 ? 1 : 0;         // 120: sin la sombra del suelo
    const noise = (cx, cy, x = cx * Q, y = cy * Q) => (Math.sin(x * 0.9 + t * 0.05) + Math.sin(y * 0.7 + x * 0.45 + t * 0.09) + Math.sin(x * 0.31 - y * 0.5 - t * 0.04)) / 6 + 0.5;
    // Promedio con las vecinas: redondea la figura y borra los detalles
    for (let pass = Q < 1 ? 2 : 1; pass > 0; pass--) {
      if (dense.some((v) => v > 0)) { body = dense; dense = new Float32Array(n); }
      for (let y = 1; y < rows - 1; y++) for (let x = 2; x < cols - 2; x++) {
        const i = y * cols + x;
        dense[i] = (body[i] * 2 + body[i - 1] + body[i + 1] + body[i - 2] + body[i + 2] + body[i - cols] + body[i + cols] + body[i - cols - 1] + body[i + cols + 1] + body[i - cols + 1] + body[i + cols - 1]) / 12;
      }
    }
    // Humo: cada celda hereda un poco de la de abajo
    for (let y = rows - 3; y > 0; y--) {
      for (let x = 2; x < cols - 2; x++) {
        const i = y * cols + x, up = dense[i + cols + (noise(y, x) > 0.5 ? 1 : -1)] * Math.pow(0.3 + 0.65 * noise(x, y), Q) - 0.02 * Q;
        if (up > dense[i]) dense[i] = up;
      }
    }
    const flat = pixel(), out = fog.createImageData(cols, rows), d = out.data;
    for (let i = 0; i < n; i++) {
      const v = dense[i] + (noise(i % cols, i / cols | 0) - 0.5) * 0.3;
      if (dense[i] < 0.04) continue;
      const k = night ? 1 - ramp(v, 0.3, flat ? 0.5 : 0.6) : 0;              // 0 = negro, 1 = borde de luna
      d[i * 4] = 10 + 70 * k; d[i * 4 + 1] = 6 + 82 * k; d[i * 4 + 2] = 12 + 118 * k;
      d[i * 4 + 3] = flat ? (v > 0.56 ? 255 : v > 0.32 ? 165 : v > 0.1 ? 80 : 0) : 245 * ramp(v, 0.05, 0.75);
    }
    fog.putImageData(out, 0, 0);
    // Pedacitos que se desprenden, suben y se achican (detrás: sobre el cuerpo parecerían ojos)
    fog.globalCompositeOperation = 'destination-over';
    fog.fillStyle = night ? 'rgba(46, 50, 76, 0.8)' : 'rgba(10, 6, 12, 0.7)';
    for (let i = 0; i < 9; i++) {
      const k = (t * 0.006 + i * 0.37) % 1, size = Math.round((k < 0.55 ? 2 : 1) / Q);
      const px = cols / 2 + (Math.sin(i * 2.4) * 10 * s / 2 + Math.sin(t * 0.03 + i) * 3) / Q, py = rows - (8 + (i % 4) * 5 + k * 30) / Q;
      fog.fillRect(Math.round(px), Math.round(py), size, size);
    }
    c.save();
    c.imageSmoothingEnabled = !flat;
    at = [x0, y0, cols * CELL, rows * CELL];
    c.drawImage(fogCv, ...at);
    c.restore();
  }

  // Tinte sepia de recuerdo, el mismo de memories.js. No alcanza a la sombra: la volvería marrón
  let sepiaCv = null;
  function sepia(c) {
    if (!sepiaCv) { sepiaCv = document.createElement('canvas'); sepiaCv.width = W; sepiaCv.height = H; }
    const k = sepiaCv.getContext('2d');
    k.globalCompositeOperation = 'copy';
    k.fillStyle = 'rgb(200, 160, 110)';
    k.fillRect(0, 0, W, H);
    k.globalCompositeOperation = 'destination-out';    // lienzo propio, no el del juego
    k.imageSmoothingEnabled = !pixel();
    k.drawImage(fogCv, ...at);
    c.save();
    c.globalAlpha = 0.14;
    c.drawImage(sepiaCv, 0, 0);
    c.restore();
  }

  // La palma con el brazo extendido (la misma cuenta que player.render)
  const hand = (a, rel) => ({ x: a.x + a.p.facing * (1 + 16 * Math.cos(rel)) * a.size, y: a.y + (-19.5 + 16 * Math.sin(rel)) * a.size });
  const lantern = (a) => [snap(a.x + a.p.facing * 33), snap(a.y - (a.k > 0.5 ? 27 : 36) + Math.sin(a.p.walkPhase) * 3)];
  const headY = (a) => a.y - 41 * a.size;

  // ---------------- piezas de dibujo ----------------
  function shape(c, fill, pts, lw = 3) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = fill; c.fill();
    if (lw) { c.strokeStyle = INK; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
  }
  function box(c, fill, x, y, w, h, lw = 3) { shape(c, fill, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], lw); }
  function dot(c, fill, x, y, n = pixel() ? 4 : 3) { c.fillStyle = fill; c.fillRect(snap(x), snap(y), n, n); }
  function disc(c, fill, x, y, r) { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

  // Luz de fuego o farol: discos lisos (los degradados se parten en franjas)
  function glow(c, x, y, r, t, k = 1) {
    const f = r + Math.sin(t * 0.17) * 4;
    c.save();
    c.globalAlpha = 0.17 * k; disc(c, '#ff7a2a', x, y, f);
    c.globalAlpha = 0.2 * k; disc(c, '#ff9d42', x, y, f * 0.6);
    c.restore();
  }

  function fire(c, x, y, t) {
    box(c, '#6b4327', x - 24, y - 9, 48, 9);
    for (const [col, w, h, ph] of [['#dd5d41', 17, 45, 0], ['#ff974c', 12, 32, 1.3], ['#ffd676', 6, 18, 2.4]]) {
      const top = h + Math.sin(t * 0.21 + ph) * 6, lean = Math.sin(t * 0.13 + ph) * 5;
      shape(c, col, [[x - w, y - 9], [x - w * 0.7 + lean * 0.3, y - 9 - top * 0.55], [x + lean, y - 9 - top], [x + w * 0.8 + lean * 0.3, y - 9 - top * 0.5], [x + w, y - 9]], 0);
    }
  }

  function kite(c, k, t) {
    c.save();
    c.translate(k.x, k.y);
    c.rotate(k.tilt);
    // Cola con moños
    c.strokeStyle = INK; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 36);
    for (let i = 1; i <= 6; i++) c.lineTo(Math.sin(t * 0.12 + i) * 7, 36 + i * 11);
    c.stroke();
    for (let i = 2; i <= 6; i += 2) { const x = Math.sin(t * 0.12 + i) * 7; box(c, '#d9a634', x - 6, 33 + i * 11, 12, 6, 0); }
    shape(c, '#c45443', [[0, -36], [27, -3], [0, 36], [-27, -3]]);
    shape(c, '#ffd676', [[0, -33], [24, -3], [0, -3]], 0);
    shape(c, '#ffd676', [[0, 33], [-24, -3], [0, -3]], 0);
    c.restore();
  }

  // Castillo de la familia, a lo lejos
  function farCastle(c, x, y, k, wall) {
    c.save(); c.translate(x, y); c.scale(k, k);
    const tower = (tx, w, h) => {
      box(c, wall, tx, -h, w, h, 0);
      for (let i = 0; i < 3; i++) box(c, wall, tx + i * w * 0.4, -h - 9, w * 0.2, 9, 0);
    };
    tower(-75, 36, 90); tower(-39, 78, 60); tower(-15, 30, 126); tower(39, 36, 102);
    c.restore();
  }

  function banner(c, x, y, h, t) {
    const sw = Math.sin(t * 0.04 + x) * 3;
    shape(c, '#97414a', [[x - 24, y], [x + 24, y], [x + 24 + sw, y + h], [x + sw, y + h - 18], [x - 24 + sw, y + h]]);
    // La torre de la bandera de la familia
    box(c, '#ffd676', x - 9 + sw * 0.4, y + 30, 18, 33, 0);
    for (let i = -1; i <= 1; i++) box(c, '#ffd676', x - 3 + i * 9 + sw * 0.4, y + 21, 6, 9, 0);
  }

  const drift = (seed, n) => Array.from({ length: n }, (_, i) => ({ x: (i * 193 + seed * 71) % W, y: 60 + (i * 137 + seed * 53) % 330, p: i * 1.7 }));

  // ---------------- escenas ----------------
  const SCENES = {
    // Carta 1: Ruben recuerda el viento
    viento: {
      title: 'El último verano', biome: 'pradera', hour: 0.12,
      lines: [
        [null, 'Junto al molino, el último verano antes de la guerra. Angelo tenía un truco nuevo.', 150],
        ['Angelo', '«Mirá. Te plantás firme, la palma abierta... y el viento viene a vos.»', 190],
        ['Angelo', '«Y si lo soltás para arriba, se lleva todo lejos.»', 180],
        ['Angelo', '«Ahora vos, Ruben. No lo empujes: llamalo.»', 210],
        ['Ruben', '«¡Me hace caso! ¡Angelo, el aire me hace caso!»', 210],
        [null, 'Las manos se acuerdan antes que la cabeza. Ruben vuelve a sentir el viento entre los dedos.', 150]
      ],
      start(s) {
        s.a.x = 270; s.r.x = 375; s.r.p.facing = -1;
        s.kite = { x: 660, y: 190, tilt: 0.2 };
        s.mill = 0; s.spin = 0.008;
        s.wind = { hx: 0, hy: 0, facing: 1, rel: 0, power: 0, reach: 0, flow: 0 };
        s.who = s.a;
      },
      step(s, line, lt) {
        const { a, r, kite: k, wind: w } = s;
        const pull = (line === 1 || line === 3) && lt > 40, push = (line === 2 || line === 4) && lt > 15;
        if (line === 1 || line === 2) s.who = a;
        if (line === 3 || line === 4) s.who = r;
        r.p.facing = line === 0 || (line === 1 && lt < 60) ? -1 : 1;
        a.p.facing = 1;
        const goal = line === 1 && pull ? [495, 300] : line === 2 && push ? [735, 150] : line === 3 && pull ? [477, 330]
          : line === 4 && push ? [765, 105] : line === 5 ? [780, 110] : [k.x, k.y];
        const ease = push ? 0.035 : 0.022;
        k.x += (goal[0] - k.x) * ease; k.y += (goal[1] - k.y) * ease + Math.sin(s.t * 0.06) * 0.5;
        k.tilt += ((goal[0] - k.x) * 0.004 + Math.sin(s.t * 0.05) * 0.15 - k.tilt) * 0.08;
        // Viento: el mismo dibujo del poder
        const on = pull || push, p = hand(s.who, w.rel);
        w.power += ((on ? 0.95 : 0) - w.power) * 0.09;
        if (on) w.rel += (Math.atan2(k.y - (s.who.y - 38 * s.who.size * 0.5), Math.max(40, k.x - s.who.x)) - w.rel) * 0.15;
        w.reach = 350 * w.power;
        w.flow += (0.6 + w.power) * (push ? -1.6 : 1);
        w.hx = p.x; w.hy = p.y;
        a.p.setArmPose('wind', s.who === a ? w.power : 0, w.rel);
        r.p.setArmPose('wind', s.who === r ? w.power : 0, w.rel);
        s.spin += ((push ? (line === 4 ? 0.16 : 0.08) : 0.012) - s.spin) * 0.03;
        s.mill += s.spin;
        if (lt === 42 && pull) kit('noiseHit', 'pink', { freq: 700, freqTo: 260, sweep: 1.6, peak: 0.16, attack: 0.5, release: 2.4, stopAt: 2.6 });
        if (lt === 18 && push) kit('noiseHit', 'pink', { freq: 260, freqTo: 900, sweep: 1.2, peak: 0.2, attack: 0.3, release: 2.2, stopAt: 2.4 });
        if ((line === 0 && lt === 60) || (line === 2 && lt === 70) || (line === 5 && lt % 70 === 10 && lt < 200)) hop(r);
        if (line === 4 && lt > 110 && lt % 34 === 0) { hop(r); hop(a, 4.5); }
      },
      back(s, c) {
        c.save(); c.translate(800, FLOOR + 6); c.scale(1.8, 1.8);
        window.CodeArt.drawWindmill(c, 0, 0, s.mill);
        c.restore();
      },
      mid(s, c) { kite(c, s.kite, s.t); },
      front(s, c) {
        if (s.wind.power > 0.03 && window.WindPull) window.WindPull.drawBand(c, CAM, s.wind, 'pradera', s.t);
      }
    },

    // Carta 2: el pañuelo de mamá
    luciernagas: {
      title: 'Una noche en el claro', biome: 'bosque', hour: 0.97,
      lines: [
        [null, 'Se habían escapado de casa para ver las luciérnagas. Ninguno sabía cómo volver.'],
        ['Ruben', '«¿Y si nos perdimos para siempre?»'],
        ['Angelo', '«Nadie se pierde para siempre. Subís a la montaña más alta y desde ahí ves tu casa.»'],
        ['Angelo', '«Tomá, el pañuelo de mamá. Mientras lo tengas, no estás solo.»', 200],
        [null, 'Ruben se durmió contando luces. Angelo se quedó despierto, mirando la montaña.', 220]
      ],
      start(s) {
        s.a.x = 390; s.a.kneel = s.a.k = 1;
        s.r.x = 570; s.r.p.facing = -1; s.r.kneel = s.r.k = 1;
        s.flies = drift(3, 26); s.scarf = 0;
      },
      step(s, line, lt) {
        if (line >= 3) s.scarf += ((lt > 30 || line > 3 ? 1 : 0) - s.scarf) * 0.05;
        if (line === 4) {
          if (lt > 20) { s.r.lie = 1; s.r.kneel = s.r.k = 0; s.r.p.asleep = true; }
          s.a.kneel = 0;
          if (lt === 50) { s.a.to = 270; s.a.speed = 1.6; }
          if (s.a.to === null && lt > 60) s.a.p.facing = 1;
        }
      },
      mid(s, c) { glow(c, 480, FLOOR - 24, 99, s.t); fire(c, 480, FLOOR, s.t); },
      front(s, c) {
        const { a, r } = s;
        if (r.lie) shape(c, '#c9b48a', [[r.x - 45, FLOOR], [r.x - 42, FLOOR - 21], [r.x + 3, FLOOR - 30], [r.x + 9, FLOOR]]);
        if (s.scarf > 0.02) {
          // Pasa de mano en mano por arriba del fuego
          const k = s.scarf, x = a.lie ? 0 : 420 + (540 - 420) * k, y = FLOOR - 36 - Math.sin(k * Math.PI) * 66;
          if (!r.lie) shape(c, '#fffaf0', [[x - 12, y - 9], [x + 12, y - 9], [x + 9, y + 12], [x - 15, y + 9]]);
          else shape(c, '#fffaf0', [[r.x + 42, FLOOR - 15], [r.x + 63, FLOOR - 12], [r.x + 63, FLOOR], [r.x + 42, FLOOR]]);
          if (!r.lie) dot(c, '#c45443', x - 3, y);
        }
        for (const f of s.flies) {
          if (Math.sin(s.t * 0.035 + f.p) < -0.2) continue;
          dot(c, '#ffefaf', f.x + Math.sin(s.t * 0.011 + f.p) * 36, f.y + Math.cos(s.t * 0.014 + f.p * 2) * 24);
        }
      }
    },

    // Carta 3: la brújula de papá
    brujula: {
      title: 'La Montaña Gris', biome: 'montana', hour: 0.3,
      lines: [
        [null, 'La primera vez que subieron a la Montaña Gris. A Ruben le castañeteaban los dientes.'],
        ['Ruben', '«No veo nada. ¿Dónde está casa?»'],
        ['Angelo', '«Esta es la brújula de papá. No busca el norte: busca el castillo.»', 230],
        ['Angelo', '«Si algún día no sabés dónde estoy, seguí la aguja. Voy a estar ahí.»', 200]
      ],
      start(s) {
        s.a.x = 330; s.r.x = 230; s.snow = drift(5, 44); s.needle = -2.4; s.vn = 0.09; s.open = 0;
      },
      step(s, line, lt) {
        const { a, r } = s;
        if (line === 0 && lt % 9 === 0) r.p.anim.sx = 0.95;     // tirita
        if (line === 1 && lt === 10) r.to = 480;
        if (line >= 2 && r.to === null) r.p.facing = -1;
        if (line === 2 && lt === 1) { a.to = 400; r.to = 480; }
        if (line >= 2 && a.to === null) a.p.facing = 1;
        s.open += ((line >= 2 ? 1 : 0) - s.open) * 0.09;
        // La aguja da vueltas y se clava hacia el castillo
        if (line < 2 || (line === 2 && lt < 70)) s.needle += 0.11;
        else { s.vn = (s.vn + Math.sin(-0.12 - s.needle) * 0.02) * 0.94; s.needle += s.vn; }
        if (line === 3 && lt > 60 && r.to === null) r.p.facing = 1;
      },
      back(s, c) { farCastle(c, 780, FLOOR + 6, 1.1, '#43283f'); },
      front(s, c) {
        for (const f of s.snow) dot(c, '#fffaf0', (f.x - s.t * 0.9 + W * 40) % W, 42 + (f.y + s.t * 1.1 + Math.sin(s.t * 0.03 + f.p) * 9) % 380);
        if (s.open < 0.05) return;
        c.save();
        c.translate(440, 180); c.scale(s.open, s.open);
        disc(c, INK, 0, 0, 72); disc(c, '#d1a252', 0, 0, 66); disc(c, '#ffefaf', 0, 0, 51);
        for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4; box(c, '#8c5a31', Math.cos(q) * 42 - 2, Math.sin(q) * 42 - 2, i % 2 ? 3 : 6, i % 2 ? 3 : 6, 0); }
        c.rotate(s.needle);
        shape(c, '#c45443', [[36, 0], [0, -9], [0, 9]], 0);
        shape(c, '#595e67', [[-36, 0], [0, -9], [0, 9]], 0);
        disc(c, INK, 0, 0, 6);
        c.restore();
      }
    },

    // Carta 4: la noche en que cayó el reino
    puente: {
      title: 'La noche en que cayó el reino', biome: 'castillo', hour: 0.72,
      lines: [
        [null, 'Las campanas no paraban de sonar. El cielo del castillo era de fuego.'],
        ['Angelo', '«¡Corré, Ruben! ¡No mires atrás!»', 150],
        ['Ruben', '«¿Y papá? ¡Angelo, falta papá!»', 150],
        ['Angelo', '«Papá se quedó a cerrar el paso, para que pudiéramos salir nosotros.»', 200],
        ['Angelo', '«Algún día voy a volver a abrirlo. Y vamos a levantar todo de nuevo. Te lo prometo.»', 200]
      ],
      start(s) {
        s.a.x = 60; s.r.x = -30; s.a.speed = s.r.speed = 3.6;
        s.gate = 0; s.vg = 0; s.sparks = drift(9, 40); s.shake = 0;
      },
      step(s, line, lt) {
        const { a, r } = s;
        if (line <= 1 && lt === 1) { a.to = line ? 640 : 330; r.to = line ? 520 : 245; }
        if (line === 0 && lt % 75 === 20) kit('tone', { freq: 330, gain: 0.09, release: 1.6, stopAt: 1.7 });
        if (line >= 2) {
          if (lt === 1 && line === 2) { a.to = 640; r.to = 520; }
          if (a.to === null) a.p.facing = -1;
          if (r.to === null) r.p.facing = line === 2 || line === 3 ? -1 : 1;
        }
        if (line >= 3 && (lt > 25 || line > 3) && s.gate < 1) {
          s.vg += 0.004; s.gate = Math.min(1, s.gate + s.vg);
          if (s.gate === 1) {
            s.shake = 14;
            kit('noiseHit', 'brown', { type: 'lowpass', freq: 260, peak: 0.5, attack: 0.01, release: 0.7, stopAt: 0.8 });
            kit('tone', { freq: 92, freqTo: 46, sweep: 0.3, gain: 0.22, release: 0.5, stopAt: 0.6 });
          }
        }
        if (line === 4) { a.kneel = lt > 20 ? 1 : 0; if (lt === 10) a.to = 588; }
        s.shake *= 0.86;
      },
      back(s, c) {
        glow(c, 200, 280, 300, s.t, 1.6);
        farCastle(c, 190, FLOOR + 6, 2.2, '#4d2b3a');
        for (const [x, y] of [[62, 270], [190, 190], [300, 250]]) {
          const h = 36 + Math.sin(s.t * 0.19 + x) * 9;
          shape(c, '#dd5d41', [[x - 18, y], [x - 9, y - h * 0.6], [x, y - h], [x + 9, y - h * 0.5], [x + 18, y]], 0);
          shape(c, '#ffbf6e', [[x - 9, y], [x, y - h * 0.55], [x + 9, y]], 0);
        }
      },
      mid(s, c) {
        // El portón: dos pilares y el rastrillo que cae
        const y = 150 + s.gate * 144 + Math.sin(s.t) * s.shake * 0.3;
        for (let i = 0; i < 5; i++) box(c, '#595e67', 372 + i * 18, y - 24, 6, 138, 0);
        for (let i = 0; i < 3; i++) box(c, '#595e67', 366, y - 12 + i * 42, 90, 6, 0);
        box(c, '#6f5a63', 330, 126, 36, FLOOR - 126); box(c, '#6f5a63', 456, 126, 36, FLOOR - 126);
        box(c, '#7d6771', 318, 84, 186, 48);
      },
      front(s, c) {
        for (const f of s.sparks) dot(c, f.p % 3 < 1.5 ? '#ff974c' : '#ffd676', (f.x + s.t * 0.7) % W, 42 + (f.y - s.t * 1.3 + 38000) % 380);
      }
    },

    // Carta 5: el rey Ruben y el paso secreto
    trono: {
      title: 'El rey Ruben', biome: 'castillo', hour: 0.2, inside: true,
      lines: [
        [null, 'Cuando nadie miraba, el rey del castillo era Ruben.'],
        ['Ruben', '«¡Caballero Angelo! ¿Jura defender el reino?»', 160],
        ['Angelo', '«Con ingenio, majestad, y no solo con espada.»', 170],
        ['Angelo', '«Ahora vení, que te muestro un secreto: atrás del salón hay un paso a la torre del este.»', 260]
      ],
      start(s) { s.r.x = 315; s.r.y = s.r.base = FLOOR - 42; s.a.x = 510; s.a.p.facing = -1; s.door = 0; },
      step(s, line, lt) {
        const { a, r } = s;
        if (line === 1 && lt === 12) hop(r, 4);
        a.kneel = line === 1 || line === 2 ? 1 : 0;
        if (line === 3) {
          if (lt === 25) a.to = 720;
          if (lt === 45) { r.base = FLOOR; hop(r, 5); r.to = 600; }
          s.door += ((lt > 110 ? 1 : 0) - s.door) * 0.05;
          if (lt === 112) kit('noiseHit', 'brown', { type: 'lowpass', freq: 200, peak: 0.35, attack: 0.2, release: 1.1, stopAt: 1.2 });
          if (a.to === null && lt > 120) a.p.facing = lt % 160 > 80 ? 1 : -1;
        }
      },
      back(s, c) {
        // Pared del salón, ventanales y estandartes
        box(c, '#6c5560', 0, 0, W, FLOOR, 0);
        c.fillStyle = '#5b4652';
        for (let y = 60; y < FLOOR; y += 45) for (let x = (y / 45) % 2 ? 0 : 60; x < W; x += 120) c.fillRect(x, y, 57, 3);
        for (const x of [150, 480]) {
          c.fillStyle = INK; c.beginPath(); c.arc(x, 150, 36, Math.PI, 0); c.rect(x - 36, 150, 72, 96); c.fill();
          c.fillStyle = '#ffbf6e'; c.beginPath(); c.arc(x, 150, 30, Math.PI, 0); c.rect(x - 30, 150, 60, 90); c.fill();
          box(c, INK, x - 3, 120, 6, 120, 0); box(c, INK, x - 30, 174, 60, 6, 0);
        }
        banner(c, 315, 66, 132, s.t); banner(c, 645, 66, 132, s.t);
        // El paso secreto: una losa que se corre
        box(c, '#26160f', 780, 234, 90, FLOOR - 234);
        box(c, '#ffbf6e', 822, 300, 6, 9, 0);
        box(c, '#7a626e', 780, 234 - s.door * 168, 90, FLOOR - 234);
      },
      mid(s, c) {
        box(c, '#8c5a31', 240, FLOOR - 42, 150, 42);
        shape(c, '#a76e38', [[270, FLOOR - 42], [270, FLOOR - 165], [315, FLOOR - 195], [360, FLOOR - 165], [360, FLOOR - 42]]);
        box(c, '#97414a', 285, FLOOR - 150, 60, 105, 0);
      },
      front(s, c) {
        const r = s.r, x = snap(r.x), y = snap(headY(r)) + 3;
        shape(c, '#ffd34d', [[x - 18, y + 6], [x - 18, y - 15], [x - 9, y - 6], [x, y - 18], [x + 9, y - 6], [x + 18, y - 15], [x + 18, y + 6]]);
      }
    },

    // Carta 6: el humo de las canteras
    torre: {
      title: 'La cima de la torre', biome: 'castillo', hour: 0.42,
      lines: [
        [null, 'Papá los dejaba subir a la torre del este, si prometían no correr.'],
        ['Ruben', '«¿Qué es ese humo, allá lejos?»', 150],
        ['Angelo', '«Las canteras. De ahí salió cada piedra de este castillo.»', 160],
        ['Angelo', '«Dicen que en el fondo vive una maestra que habla con la tierra. Un día voy a ir a buscarla.»', 200],
        ['Ruben', '«¡Yo también! ¡El último en bajar es un escarabajo!»', 180]
      ],
      start(s) { s.a.x = 390; s.r.x = 260; s.puffs = 0; },
      step(s, line, lt) {
        const { a, r } = s;
        if (line === 1) { if (lt === 5) { r.to = 540; } if (lt === 100) hop(r, 4); r.p.setArmPose('point', r.to === null ? ramp(lt, 95, 110) : 0, -0.15); }
        else r.p.setArmPose('point', 0, 0);
        if (line === 2) { if (lt === 1) r.to = 540; if (lt === 10) a.to = 450; }
        if (line === 4) {
          if (lt === 30) { r.speed = 4.2; r.to = -80; }
          if (lt === 75) { a.speed = 4.4; a.to = -80; }
        } else if (line >= 2 && r.to === null) r.p.facing = line === 3 ? -1 : 1;
      },
      back(s, c) {
        // Humo en el horizonte
        for (let i = 0; i < 6; i++) {
          const k = (s.t * 0.0022 + i / 6) % 1;
          disc(c, '#d8c4bd', 786 + Math.sin(k * 5 + 1) * 15 + k * 24, 336 - k * 150, 6 + k * 15);
        }
        shape(c, '#6b5562', [[690, FLOOR], [720, 354], [768, 354], [780, 336], [810, 336], [822, 366], [870, 372], [900, FLOOR]], 0);
      },
      mid(s, c) {
        for (let x = 12; x < 700; x += 78) box(c, '#7d6771', x, FLOOR - 33, 45, 36);
      }
    },

    // Carta 7: el castillo de piedritas
    canteras: {
      title: 'Una tarde en las canteras', biome: 'montana', hour: 0.18,
      lines: [
        [null, 'Ruben había tardado toda la tarde en armar un castillo de piedritas.'],
        ['Angelo', '«¡Mirá qué fuerte me sale el vien...! Uy.»', 170],
        ['Ruben', '«¡Lo rompiste todo!»', 130],
        ['Angelo', '«Se cae y se levanta de nuevo, Ruben. Así se hace un reino.»', 220],
        ['Angelo', '«A mí la tierra no me escucha: soy puro apuro. A vos, un día, sí te va a escuchar.»', 180]
      ],
      start(s) {
        s.a.x = 250; s.r.x = 640; s.r.p.facing = -1; s.r.kneel = s.r.k = 1;
        // Piedritas: lugar en el castillo (hx, hy) y dónde caen (fx)
        s.stones = [];
        const rows = [5, 4, 4, 2, 1];
        rows.forEach((n, j) => { for (let i = 0; i < n; i++) s.stones.push({ hx: 510 + (i - n / 2) * 24, hy: FLOOR - 18 - j * 18, fx: 480 + ((i * 67 + j * 41) % 150), r: (i * 5 + j * 3) % 4 }); });
        for (const o of s.stones) { o.x = o.hx; o.y = o.hy; o.vy = 0; }
        s.wind = { hx: 0, hy: 0, facing: 1, rel: 0.06, power: 0, reach: 0, flow: 0 };
        s.fallen = false;
      },
      step(s, line, lt) {
        const { a, r, wind: w } = s;
        const blow = line === 1 && lt > 20 && lt < 105;
        w.power += ((blow ? 1 : 0) - w.power) * 0.1; w.reach = 340 * w.power; w.flow -= 1.6 * (0.6 + w.power);
        const p = hand(a, w.rel); w.hx = p.x; w.hy = p.y;
        a.p.setArmPose('wind', w.power, w.rel);
        if (line === 1 && lt === 22) kit('noiseHit', 'pink', { freq: 260, freqTo: 900, sweep: 1, peak: 0.2, attack: 0.25, release: 1.8, stopAt: 2 });
        if (!s.fallen && ((line === 1 && lt > 62) || line === 2)) { s.fallen = true; kit('noiseHit', 'brown', { type: 'lowpass', freq: 700, peak: 0.4, attack: 0.02, release: 0.8, stopAt: 0.9 }); }
        if (line >= 2) { r.kneel = line >= 3 ? 1 : 0; if (line === 2 && lt % 30 === 12 && lt < 110) hop(r, 4); }
        if (line === 2 && lt === 1) { a.to = 400; a.speed = 3; }
        if (line >= 3) { if (a.to === null) a.p.facing = 1; a.kneel = 1; }
        s.stones.forEach((o, i) => {
          const up = !s.fallen || (line === 3 && lt > 40 + i * 9) || line > 3;
          if (up) { o.x += (o.hx - o.x) * 0.16; o.y += (o.hy - o.y) * 0.16; o.vy = -3 - (i % 3); }
          else { o.x += (o.fx + 30 - o.x) * 0.05; o.vy += 0.4; o.y = Math.min(FLOOR - 18, o.y + o.vy); }
        });
      },
      back(s, c) {
        shape(c, '#8d8794', [[620, FLOOR], [640, 330], [720, 330], [726, 270], [810, 270], [816, 210], [W, 210], [W, FLOOR]], 0);
        shape(c, '#a7a1ab', [[640, 330], [720, 330], [720, 336], [640, 336]], 0);
        shape(c, '#a7a1ab', [[726, 270], [810, 270], [810, 276], [726, 276]], 0);
        shape(c, '#a7a1ab', [[816, 210], [W, 210], [W, 216], [816, 216]], 0);
      },
      mid(s, c) {
        const col = ['#b99083', '#a39a94', '#c7b7a5', '#8e8791'];
        for (const o of s.stones) box(c, col[o.r], snap(o.x), snap(o.y), 24, 18);
      },
      front(s, c) { if (s.wind.power > 0.03 && window.WindPull) window.WindPull.drawBand(c, CAM, s.wind, 'montana', s.t); }
    },

    // Carta 8: la despedida
    farol: {
      title: 'La noche en que Angelo se fue', biome: 'pradera', hour: 0.95,
      lines: [
        [null, 'Ruben siempre creyó que esa noche la había soñado.'],
        ['Angelo', '«Dormí, Ruben. Voy a buscar lo que nos falta: el viento, el agua, la tierra... y el fuego.»', 220],
        ['Angelo', '«Te dejo una carta en cada lugar. Si algún día te olvidás de mí, ellas te van a hacer acordar.»', 230],
        [null, 'El farol se alejó hacia la montaña que humea. Ruben ya recuerda esa noche. La cara de Angelo, todavía no.', 260]
      ],
      start(s) {
        s.r.x = 270; s.r.lie = 1; s.r.p.asleep = true;
        s.a.x = 420; s.a.p.facing = -1; s.a.speed = 1.7; s.letter = 0;
      },
      step(s, line, lt) {
        const a = s.a;
        a.kneel = line === 1 || (line === 2 && lt < 130) ? 1 : 0;
        if (line === 1 && lt === 1) a.to = 366;
        if (line <= 2 && a.to === null) a.p.facing = -1;
        s.letter += ((line > 2 || (line === 2 && lt > 50) ? 1 : 0) - s.letter) * 0.08;
        if (line === 3 && lt === 20) a.to = 1040;
      },
      back(s, c) {
        // La montaña que humea, con el resplandor del cuarto elemento
        glow(c, 780, 234, 90, s.t * 0.5, 1.5);
        shape(c, '#3f2d5f', [[570, FLOOR], [738, 246], [762, 258], [789, 243], [W, 402], [W, FLOOR]], 0);
        shape(c, '#dd5d41', [[738, 246], [762, 258], [789, 243], [777, 237], [750, 237]], 0);
        for (let i = 0; i < 5; i++) { const k = (s.t * 0.002 + i / 5) % 1; disc(c, '#735474', 762 + k * 42, 231 - k * 120, 6 + k * 15); }
      },
      mid(s, c) {
        // Alero de la casa y la cama de paja
        box(c, '#5a3821', 90, 210, 18, FLOOR - 210); box(c, '#6b4327', 0, 216, 90, FLOOR - 216, 0);
        shape(c, '#8c5a31', [[0, 150], [360, 210], [360, 228], [0, 228]]);
        box(c, '#d1a252', 192, FLOOR - 12, 150, 15);
        // La luz del farol va detrás de Angelo: lo recorta en negro
        const [lx, ly] = lantern(s.a);
        glow(c, lx, ly + 9, 96, s.t, 1.8);
      },
      front(s, c) {
        const { a, r } = s;
        shape(c, '#97414a', [[r.x - 6, FLOOR - 9], [r.x - 3, FLOOR - 39], [r.x + 42, FLOOR - 30], [r.x + 48, FLOOR - 9]]);
        if (s.letter > 0.03) {
          const x = snap(336 - 6 * s.letter), y = snap(FLOOR - 60 + 36 * s.letter);
          box(c, '#ffefaf', x, y, 24, 18); dot(c, '#c45443', x + 9, y + 6, 6);
        }
        const [lx, ly] = lantern(a);
        box(c, '#ffd676', lx - 6, ly, 12, 18); box(c, INK, lx - 9, ly - 3, 18, 3, 0); box(c, INK, lx - 9, ly + 18, 18, 3, 0);
      }
    },

    // Carta del Barrizal (camino del Maestro del Viento): el barro seco, mojado, se vuela
    terron: {
      title: 'Guerra de barro', biome: 'bosque', hour: 0.15,
      lines: [
        [null, 'Una siesta en el barrizal. Ruben había perdido la guerra de barro, y el barro ya se le había secado.', 170],
        ['Ruben', '«¡No sale! ¡Soplá más fuerte!»', 170],
        ['Angelo', '«Así, seco, no se mueve. Al barro primero hay que ablandarlo.»', 210],
        ['Angelo', '«Y ahora sí...»', 170],
        ['Ruben', '«¡Otra vez! ¡Otra vez!»', 170]
      ],
      start(s) {
        s.a.x = 330; s.r.x = 560; s.r.p.facing = -1;
        // Pegotes sobre Ruben (dx, dy desde los pies, radio)
        s.mud = [[-12, -9, 6], [9, -12, 6], [-6, -24, 9], [12, -27, 6], [15, -48, 6], [0, -63, 9]].map(([dx, dy, r]) => ({ dx, dy, r, off: 0, x: 0, y: 0, vx: 0, vy: 0 }));
        s.wet = 0; s.pour = 0;
        s.wind = { hx: 0, hy: 0, facing: 1, rel: 0.04, power: 0, reach: 0, flow: 0 };
      },
      step(s, line, lt) {
        const { a, r, wind: w } = s;
        const blow = (line === 1 || line === 3) && lt > 25 && lt < 120;
        w.power += ((blow ? 0.95 : 0) - w.power) * 0.1; w.reach = 330 * w.power; w.flow -= 1.6 * (0.6 + w.power);
        const p = hand(a, w.rel); w.hx = p.x; w.hy = p.y;
        a.p.setArmPose('wind', w.power, w.rel);
        if (blow && lt === 27) kit('noiseHit', 'pink', { freq: 260, freqTo: 900, sweep: 1, peak: 0.18, attack: 0.25, release: 1.8, stopAt: 2 });
        // El baldazo
        s.pour = line === 2 && lt > 70 && lt < 130 ? (lt - 70) / 60 : 0;
        s.wet += ((line > 2 || (line === 2 && lt > 100) ? 1 : 0) - s.wet) * 0.1;
        if (line === 2 && lt === 100) kit('noiseHit', 'pink', { type: 'lowpass', freq: 1200, freqTo: 400, sweep: 0.4, peak: 0.25, attack: 0.01, release: 0.6, stopAt: 0.7 });
        s.mud.forEach((m, i) => {
          if (!m.off && (line > 3 || (line === 3 && lt > 45 + i * 9))) {
            m.off = 1; m.x = r.x + m.dx; m.y = r.y + m.dy; m.vx = 5 + i % 3; m.vy = -3 - (i % 2) * 2;
          }
          if (m.off) { m.x += m.vx; m.y += m.vy; m.vy += 0.16; }
        });
        if (line === 4 && lt % 34 === 10 && lt < 150) { hop(r); if (lt > 40) hop(a, 4.5); }
      },
      back(s, c) {
        // Charcos de barro
        for (const [x, w] of [[90, 150], [690, 210]]) shape(c, '#6e4f34', [[x, FLOOR + 3], [x + 18, FLOOR - 6], [x + w - 21, FLOOR - 6], [x + w, FLOOR + 3]], 3);
      },
      front(s, c) {
        const r = s.r, col = s.wet > 0.5 ? '#5e4029' : '#94704a';
        for (const m of s.mud) {
          const x = snap(m.off ? m.x : r.x + m.dx), y = snap(m.off ? m.y : r.y + m.dy);
          if (x > W + 20 || y > FLOOR) continue;
          disc(c, INK, x, y, m.r + 3); disc(c, col, x, y, m.r);
        }
        // Agua que cae en arco desde las manos de Angelo
        if (s.pour) for (let i = 0; i < 16; i++) {
          const k = Math.min(1, s.pour * 1.8 - i * 0.05);
          if (k <= 0 || k >= 1) continue;
          const x = s.a.x + 40 + k * (r.x - s.a.x - 40), y = FLOOR - 60 - Math.sin(k * Math.PI) * 90 + (i % 4) * 6;
          disc(c, INK, snap(x), snap(y), 9); disc(c, '#8fd6ee', snap(x), snap(y), 6);
        }
        if (s.wind.power > 0.03 && window.WindPull) window.WindPull.drawBand(c, CAM, s.wind, 'bosque', s.t);
      }
    }
  };

  // ---------------- escena en marcha ----------------
  function create(id) {
    const D = SCENES[id];
    const s = { t: 0, r: brother('ruben', 0, 1, 1.65), a: brother('angelo', 0, 1, 2.15) };
    s.a.night = D.hour > 0.6;
    D.start(s);
    s.r.p.anim.lastFacing = s.r.p.facing; s.a.p.anim.lastFacing = s.a.p.facing;
    const ground = { x: -60, y: FLOOR, w: W + 120, h: 140, type: 'ground' };
    // El paisaje no se mueve: se pinta una sola vez (y otra si cambia el estilo)
    const sky = document.createElement('canvas');
    sky.width = W; sky.height = H;
    let painted = null;
    function landscape(c) {
      const style = pixel() ? 'pixel' : 'dibujo';
      if (painted !== style) {
        painted = style;
        window.CodeArt.renderBiomeBackground(sky.getContext('2d'), D.biome, { x: 300, y: 0 }, W, H, Date.now(), { progress: D.hour });
      }
      c.drawImage(sky, 0, 0);
    }
    return {
      title: D.title, lines: D.lines,
      step(line, lt) {
        s.t++;
        D.step(s, line, lt);
        stepBrother(s.a); stepBrother(s.r);
      },
      draw(c) {
        landscape(c);
        if (D.back) D.back(s, c);
        c.save();
        window.TerrainArt.drawPlatform(c, ground, ground.x, ground.y, D.biome, World.BIOMES[D.biome]);
        c.restore();
        if (D.mid) D.mid(s, c);
        figure(c, s.a, s.t); figure(c, s.r);
        if (D.front) D.front(s, c);
        if (!D.inside) window.CodeArt.renderTimeOfDayTint(c, W, H, pixel() ? 0.3 : 0.7);
        sepia(c);
      }
    };
  }

  window.FlashbackScenes = Object.assign({ create, ids: Object.keys(SCENES) }, SCENES);
})();
