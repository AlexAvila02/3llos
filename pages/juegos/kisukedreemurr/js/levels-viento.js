/**
 * El camino del Maestro del Viento - Ruben: En Busca de Angelo (Claude)
 *
 * Terrón está en el camino principal, subiendo la Montaña Gris. Vencido el jefe, desde el
 * Puente (sala 8) se trepa a lo de Tobías, el Maestro del Viento (salas 6, 28, 8 y 11 en
 * levels-expansion.js):
 *
 *   6 Senda → 28 Cornisa → 27 Barrizal → 7 TERRÓN (jefe) → 8 Puente → 9 Murallas...
 *                                                            ↑
 *                                              11 Tobías → 30 Prado → 29 Quebrada
 *
 * Pedido del usuario (27/12): ni el jefe ni el maestro se conectan con la Laguna (sala 12).
 * De ese lado queda solo la Cañada (sala 26), un rincón sin salida con un emblema.
 *
 * La carta del Barrizal es el punto de guardado antes del jefe (js/boss-terron.js). Sus pilas
 * de agua (`springs` + prop 'stone-basin') alcanzan desde cualquier lugar de la guarida.
 * En la Quebrada hay un emblema al que solo se llega planeando (js/wind-glide.js).
 *
 * Decorados propios (`room.props`, x = centro, y = suelo): 'stone-basin' (pila de piedra que
 * gotea) y 'reeds' (juncos, `n` tallos, que se mecen con la brisa).
 * Hooks: onInit · onBeforeUpdate (reloj) (ver MAPA.md).
 */
(function () {
  'use strict';

  const { addRoom, ground, ceiling, wall, ruin, crawler, scorpion, shade, wasp, stone } = window.RoomKit;
  const left = (targetRoom, targetX, targetY = 410) => ({ x: 0, y: 340, w: 40, h: 120, targetRoom, targetX, targetY });
  const right = (width, targetRoom, targetX = 60, targetY = 410) => ({ x: width - 40, y: 340, w: 40, h: 120, targetRoom, targetX, targetY });

  // SALA 26: Cañada de los Juncos (bosque) — rincón al este de la Laguna (sala 12): dos charcas
  // con piedras para cruzar por arriba y un emblema. No sigue a ningún lado.
  addRoom({
    id: 26,
    name: 'CAÑADA DE LOS JUNCOS',
    biome: 'bosque',
    width: 1760,
    height: 540,
    platforms: [
      ground(0, 480), ground(740, 380), ground(1400, 360),
      { x: 480, y: 520, w: 260, h: 20, type: 'ground' },     // fondo de las charcas
      { x: 1120, y: 520, w: 280, h: 20, type: 'ground' },
      wall(1730),
      ruin(560, 370, 110),
      ruin(780, 270, 120),
      ruin(980, 170, 110),                                   // rama alta (emblema)
      ruin(1210, 360, 110)
    ],
    water: [{ x: 480, y: 474, w: 260, h: 46 }, { x: 1120, y: 474, w: 280, h: 46 }],
    props: [
      { type: 'reeds', x: 450, y: 460, n: 6 }, { type: 'reeds', x: 772, y: 460, n: 5 },
      { type: 'reeds', x: 1092, y: 460, n: 6 }, { type: 'reeds', x: 1434, y: 460, n: 7 }
    ],
    tablets: [
      {
        x: 210, y: 415, style: 'cartel', speaker: 'Cartel del camino',
        text: '«Cañada sin salida. A la hondonada de Tobías, el pastor, se llega por la Montaña Gris, trepando desde el puente.»'
      }
    ],
    collectibles: [{ item: 'emblema', x: 1035, y: 134 }],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 12, targetX: 2716, targetY: 350 }
    ],
    spawnEnemies: () => [crawler(900, 460, 90), shade(620, 240), wasp(1260, 230), crawler(1560, 460, 90)],
    spawnDebris: () => [stone(330, 460), stone(1480, 460)]
  });

  // SALA 27: Barrizal del Deshielo (montana) — antesala del jefe, con la carta (punto de guardado)
  addRoom({
    id: 27,
    name: 'BARRIZAL DEL DESHIELO',
    biome: 'montana',
    width: 1680,
    height: 540,
    platforms: [
      ground(0, 1160),
      { x: 1160, y: 400, w: 520, h: 140, type: 'ground' },   // loma de la carta: los bichos no la suben
      ruin(300, 350, 130), ruin(520, 260, 120), ruin(760, 340, 140), ruin(980, 250, 110)
    ],
    props: [{ type: 'reeds', x: 180, y: 460, n: 5 }, { type: 'reeds', x: 700, y: 460, n: 4 }, { type: 'reeds', x: 1590, y: 400, n: 6 }],
    tablets: [
      {
        x: 1340, y: 355, letter: 'terron', speaker: 'Carta de Angelo',
        text: '«Antes del puente duerme Terrón, un escarabajo grande como una carreta. Yo pasé en puntas de pie, pero tiene el sueño liviano: entrá descansado, Ruben. Del otro lado, trepando, vive el pastor que habla con el viento. — A.»'
      },
      {
        x: 1490, y: 355, style: 'cartel', speaker: 'Cartel del camino',
        text: '«¡Cuidado con Terrón! El barro seco aguanta todo. El barro mojado se vuela de un soplido. Y contra una pared, hasta él se marea.»'
      }
    ],
    exits: [left(28, 1840), { x: 1640, y: 280, w: 40, h: 120, targetRoom: 7, targetX: 60, targetY: 410 }],
    spawnEnemies: () => [scorpion(380, 460, 90), crawler(570, 260, 40), crawler(700, 460, 90), scorpion(940, 460, 90)],
    spawnDebris: () => [stone(230, 460), stone(1070, 460)]
  });

  // SALA 7: Guarida de Terrón (montana) — el jefe. Ruben entra por la izquierda y las raíces
  // tapan las dos salidas hasta el final de la pelea. Piso llano y dos repisas para esquivar.
  addRoom({
    id: 7,
    name: 'GUARIDA DE TERRÓN',
    biome: 'montana',
    width: 1440,
    height: 540,
    platforms: [
      ground(0, 1440), ceiling(0, 1440),
      ruin(390, 330, 130), ruin(920, 330, 130)
    ],
    springs: [{ x: 262, y: 424, w: 76 }, { x: 1102, y: 424, w: 76 }],
    props: [
      { type: 'stone-basin', x: 300, y: 460 }, { type: 'stone-basin', x: 1140, y: 460 }
    ],
    tablets: [],
    exits: [left(27, 1610, 350), right(1440, 8)],
    spawnEnemies: () => (window.Terron ? window.Terron.spawn(860) : []),
    spawnDebris: () => [stone(200, 460), stone(620, 460), stone(1220, 460)]
  });

  // SALA 29: Quebrada de los Silbidos (pradera) — final del camino: subida en zigzag. La repisa del este
  // (emblema) queda a 430 px de la cumbre: solo se llega planeando.
  addRoom({
    id: 29,
    name: 'QUEBRADA DE LOS SILBIDOS',
    biome: 'pradera',
    ambience: 'breeze',
    width: 1680,
    height: 540,
    platforms: [
      ground(0, 1680), wall(1650),
      ruin(260, 350, 130), ruin(460, 250, 120), ruin(650, 150, 130),   // cumbre
      ruin(1210, 170, 120)                                            // repisa del planeo
    ],
    tablets: [],
    collectibles: [{ item: 'emblema', x: 1270, y: 134 }],
    exits: [left(30, 1370)],
    spawnEnemies: () => [crawler(520, 460, 110), wasp(900, 250), crawler(1080, 460, 100), wasp(1430, 260)],
    spawnDebris: () => [stone(340, 460), stone(1300, 460)]
  });

  // SALA 30: Prado de las Ovejas (pradera) — entre la hondonada y la Quebrada
  addRoom({
    id: 30,
    name: 'PRADO DE LAS OVEJAS',
    biome: 'pradera',
    ambience: 'breeze',
    width: 1440,
    height: 540,
    platforms: [
      ground(0, 1440),
      ruin(420, 350, 130), ruin(640, 270, 120), ruin(880, 350, 130)
    ],
    props: [
      { type: 'sheep', x: 300, y: 460, range: 60, facing: 1 },
      { type: 'sheep', x: 980, y: 460, range: 70, facing: -1, small: true },
      { type: 'sheep', x: 1180, y: 460, range: 50, facing: 1 }
    ],
    tablets: [
      {
        x: 200, y: 415, style: 'cartel', speaker: 'Cartel del camino',
        text: '«Al este, la Quebrada de los Silbidos. Desde la cumbre se ve una repisa a la que nadie llega saltando: hay que dejarse llevar por el viento.»'
      }
    ],
    exits: [left(11, 1840), right(1440, 29)],
    spawnEnemies: () => [shade(700, 180), crawler(620, 460, 90)],
    spawnDebris: () => [stone(520, 460)]
  });

  // ---------------- decorados ----------------
  const OUT = '#3a2416';
  let t = 0;

  function drawReeds(ctx, pr, cam) {
    const x = pr.x - cam.x, gy = pr.y - cam.y;
    const n = pr.n || 5;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const bx = x + (i - (n - 1) / 2) * 9;
      const h = 46 + ((i * 37 + pr.x) % 5) * 9;
      const sway = Math.sin(t * 0.025 + i * 0.7 + pr.x) * 4;
      ctx.strokeStyle = OUT; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(bx, gy); ctx.quadraticCurveTo(bx, gy - h * 0.6, bx + sway, gy - h); ctx.stroke();
      ctx.strokeStyle = i % 2 ? '#5c9963' : '#86a04e'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(bx, gy); ctx.quadraticCurveTo(bx, gy - h * 0.6, bx + sway, gy - h); ctx.stroke();
      if (i % 2 === 0) {
        ctx.fillStyle = '#8a5a32'; ctx.strokeStyle = OUT; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(bx + sway, gy - h - 5, 4, 10, sway * 0.03, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBasin(ctx, pr, cam) {
    const x = pr.x - cam.x, gy = pr.y - cam.y;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = 2.4;
    // Gotera que baja del techo
    ctx.fillStyle = '#9fdcef';
    for (let i = 0; i < 3; i++) {
      const k = ((t * 0.012) + i / 3) % 1;
      ctx.beginPath(); ctx.ellipse(x, 20 - cam.y + k * k * (gy - 60 + cam.y), 3, 6, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Pie y pila de piedra
    ctx.fillStyle = '#8f8678';
    ctx.beginPath(); ctx.moveTo(x - 18, gy); ctx.lineTo(x - 12, gy - 18); ctx.lineTo(x + 12, gy - 18); ctx.lineTo(x + 18, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b3a690';
    ctx.beginPath(); ctx.moveTo(x - 46, gy - 40); ctx.quadraticCurveTo(x - 38, gy - 14, x, gy - 13); ctx.quadraticCurveTo(x + 38, gy - 14, x + 46, gy - 40); ctx.closePath(); ctx.fill(); ctx.stroke();
    // Agua
    ctx.fillStyle = '#3f86ad';
    ctx.beginPath(); ctx.ellipse(x, gy - 38, 40, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const r = (t * 0.036) % 1;
    ctx.strokeStyle = '#c4ecf6'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(x, gy - 38, 6 + r * 26, 1 + r * 3.4, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function install(g) {
    window.GameHooks.onBeforeUpdate.push((game, running) => { if (running) t++; });
    window.AnimationRegistry.registerLayer('world', 'viento-props', {
      order: 48,
      after(world, ctx, cam) {
        const room = g.world.getCurrentRoom();
        for (const pr of (room && room.props) || []) {
          if (pr.type === 'reeds') drawReeds(ctx, pr, cam);
          else if (pr.type === 'stone-basin') drawBasin(ctx, pr, cam);
        }
      }
    });
  }

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Camino del viento] decorados:', e); }
  });
})();
