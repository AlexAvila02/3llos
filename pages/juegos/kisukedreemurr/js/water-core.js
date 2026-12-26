/**
 * Agua: superficie, nado, gotas, charcos y sonidos - Ruben: En Busca de Angelo (Claude)
 * (Parte 1 de 3 del agua: water-core.js → water-quest.js → water-power.js)
 *
 * CUERPOS DE AGUA: una sala declara `water: [{ x, y, w, h }]` (y = superficie en reposo).
 *  - La superficie es una fila de resortes (una columna cada 8 px) que se contagian el
 *    movimiento: las salpicaduras forman olas que viajan, rebotan y se calman.
 *  - Ruben nada: flota, el agua lo frena, SALTAR da una brazada (o un salto fuera del agua
 *    si está en la superficie), ABAJO bucea. Entrar/salir salpica según la velocidad.
 *  - Piedras y enemigos que caen al agua salpican; las piedras se hunden despacio.
 *  - CHARCOS (`room.puddles`): el agua que cae al suelo queda como charco y se evapora
 *    (60 s uno lleno, también estando en otra sala). Son fuente para el Dominio del Agua.
 *  - El viento de Ruben (wind-pull.js) encrespa la superficie y los charcos y les arranca
 *    gotas y rocío (windOnWater).
 *  - Sonido ambiente de agua que lame la orilla (sigue en pausa, como la brisa).
 *
 * API interna para water-quest.js y water-power.js: window.WaterCore
 *   ws (reloj ws.t y estado de nado ws.swim / ws.swimBody), surfaceAt, splashAt, bodyAt,
 *   spawnDrop, spawnMist, burst, addPuddle, drawOrb, EVAP_FRAMES y sonidos (playSplash, playWhoosh,
 *   playBell, streamSound).
 * Hooks: onBeforeUpdate · onAfterUpdate · onAction (brazada) · onAfterPlayerUpdate (nado)
 *   · onBeforeRoomLoad · onRenderWorld · capa world 'water-puddles' (ver MAPA.md).
 * Pools fijos: sin basura por cuadro.
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const COL = 8;                 // px por columna de la superficie
  const K = 0.028, DAMP = 0.04, SPREAD = 0.24, PASSES = 4;

  // Estado compartido del agua (reloj de cuadros y nado)
  const ws = { t: 0, swim: false, swimBody: null, prevSwim: false, lastBody: null, waveT: 0, ambLevel: 0 };

  // ---------------- simulación de la superficie ----------------
  function sim(wb) {
    if (!wb._sim) {
      const n = Math.max(3, Math.round(wb.w / COL) + 1);
      wb._sim = { n, h: new Float32Array(n), v: new Float32Array(n), d: new Float32Array(n), t: Math.random() * 100 };
    }
    return wb._sim;
  }
  function colIndex(wb, x) {
    const s = sim(wb);
    return Math.max(0, Math.min(s.n - 1, Math.round((x - wb.x) / wb.w * (s.n - 1))));
  }
  function surfaceAt(wb, x) {
    const s = sim(wb);
    const f = Math.max(0, Math.min(s.n - 1, (x - wb.x) / wb.w * (s.n - 1)));
    const i = Math.min(s.n - 2, Math.floor(f));
    const t = f - i;
    return wb.y + s.h[i] * (1 - t) + s.h[i + 1] * t;
  }
  // force > 0 hunde la superficie (algo cayó), < 0 la levanta (el agua sube a la mano)
  function splashAt(wb, x, force, radius = 1) {
    const s = sim(wb);
    const i = colIndex(wb, x);
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j >= 0 && j < s.n) s.v[j] += force * (1 - Math.abs(k) / (radius + 1));
    }
  }
  function stepSim(wb) {
    const s = sim(wb);
    s.t++;
    // Ondulación de reposo muy suave (el agua nunca está quieta del todo)
    if (s.t % 40 === 0) s.v[(Math.random() * s.n) | 0] += (Math.random() - 0.5) * 0.6;
    for (let i = 0; i < s.n; i++) {
      s.v[i] += -K * s.h[i] - DAMP * s.v[i];
      s.h[i] += s.v[i];
      if (s.h[i] > 46) s.h[i] = 46; else if (s.h[i] < -60) s.h[i] = -60;
    }
    for (let p = 0; p < PASSES; p++) {
      s.d.fill(0);
      for (let i = 0; i < s.n; i++) {
        if (i > 0) { const dl = SPREAD * (s.h[i] - s.h[i - 1]); s.v[i - 1] += dl; s.d[i - 1] += dl; }
        if (i < s.n - 1) { const dr = SPREAD * (s.h[i] - s.h[i + 1]); s.v[i + 1] += dr; s.d[i + 1] += dr; }
      }
      for (let i = 0; i < s.n; i++) s.h[i] += s.d[i] * 0.5;
    }
  }
  function bodyAt(room, x, y, margin = 0) {
    if (!room || !room.water) return null;
    for (const wb of room.water) {
      if (x >= wb.x && x <= wb.x + wb.w && y >= wb.y - margin && y <= wb.y + wb.h) return wb;
    }
    return null;
  }

  // ---------------- gotas y burbujas (pools fijos) ----------------
  // Tres clases en el mismo pool: gota (cae con gravedad y se deshace al tocar suelo o agua),
  // burbuja (sube bajo el agua) y bruma (rocío fino que flota, se abre y se desvanece).
  const DROPS = [];
  const MIST_LIFE = 34;
  for (let i = 0; i < 200; i++) DROPS.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, r: 2, life: 0, bubble: false, mist: false });
  function spawnDrop(x, y, vx, vy, r, bubble) {
    for (const d of DROPS) {
      if (d.on) continue;
      d.on = true; d.x = x; d.y = y; d.vx = vx; d.vy = vy; d.r = r; d.life = bubble ? 50 : 70; d.bubble = !!bubble; d.mist = false;
      return d;
    }
    return null;
  }
  function spawnMist(x, y, vx, vy, r) {
    const d = spawnDrop(x, y, vx, vy, r, false);
    if (d) { d.mist = true; d.life = MIST_LIFE; }
    return d;
  }
  function burst(x, y, count, power, up = 1) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const sp = power * (0.45 + Math.random() * 0.75);
      spawnDrop(x + (Math.random() - 0.5) * 10, y, Math.cos(a) * sp, Math.sin(a) * sp * up, 1.6 + Math.random() * 2.2, false);
    }
  }
  function stepDrops(room, plats) {
    for (const d of DROPS) {
      if (!d.on) continue;
      d.life--;
      if (d.mist) {
        d.vx *= 0.94; d.vy = d.vy * 0.94 - 0.012; d.x += d.vx; d.y += d.vy; d.r += 0.16;
        if (d.life <= 0) d.on = false;
        continue;
      }
      if (d.bubble) {
        d.vy -= 0.04; d.vx *= 0.96; d.x += d.vx + Math.sin(d.life * 0.3) * 0.2; d.y += d.vy;
        const wb = bodyAt(room, d.x, d.y, 4);
        if (!wb || d.y <= surfaceAt(wb, d.x) || d.life <= 0) d.on = false;
        continue;
      }
      d.vy += 0.32; d.x += d.vx; d.y += d.vy;
      const wb = d.vy > 0 ? bodyAt(room, d.x, d.y, 0) : null;
      if (wb && d.y >= surfaceAt(wb, d.x)) { splashAt(wb, d.x, 0.25 + d.r * 0.08, 0); d.on = false; continue; }
      if (d.life <= 0 || (room && d.y > room.height + 20)) { d.on = false; continue; }
      // Al caer sobre el suelo la gota se deshace (las más gordas dejan un rocío)
      if (d.vy > 0 && plats) {
        for (const pl of plats) {
          if (d.x < pl.x || d.x > pl.x + pl.w || d.y < pl.y || d.y > pl.y + pl.h) continue;
          if (d.r > 2.2 && d.vy > 2.5) { d.mist = true; d.life = 14; d.y = pl.y - 1; d.vx *= 0.3; d.vy = -0.3; d.r *= 0.9; }
          else d.on = false;
          break;
        }
      }
    }
  }

  // ---------------- sonido (sound-kit.js: ruido y tonos sintetizados) ----------------
  const SK = window.SoundKit;
  const ac = () => SK.ctx();
  const snd = { amb: null, stream: null };
  function playSplash(intensity) {
    const I = Math.max(0.15, Math.min(1, intensity));
    SK.noiseHit('white', { type: 'bandpass', freq: 700 + Math.random() * 500, Q: 0.7, peak: 0.22 * I, attack: 0.012, release: 0.18 + 0.3 * I, stopAt: 0.6, randomStart: true });
    // "Bloop": burbuja que baja de tono
    SK.tone({ freq: 420 + Math.random() * 120, freqTo: 120, sweep: 0.16, gain: 0.1 * I, release: 0.18, stopAt: 0.2 });
  }
  function playStroke() {
    SK.tone({ freq: 260, freqTo: 520, sweep: 0.12, gain: 0.06, release: 0.16, stopAt: 0.18 });
  }
  function playWhoosh(size) {
    SK.noiseHit('white', { type: 'bandpass', freq: 500, freqTo: 2600, sweep: 0.22, Q: 1.2, peak: 0.14 * (0.5 + size * 0.5), attack: 0.03, release: 0.3, stopAt: 0.35, randomStart: true });
  }
  function playBell(pitch) {
    for (const [mul, vol] of [[1, 0.12], [2.76, 0.05], [5.4, 0.025]]) {
      SK.tone({ freq: pitch * mul, gain: vol, release: 1.6, floor: 0.0006, stopAt: 1.7 });
    }
  }
  // Bucle: ruido filtrado con gorgoteo (el agua subiendo a la mano)
  function streamSound(level) {
    if (!ac() || level <= 0.01) {
      if (snd.stream) { snd.stream.stop(0.06, 0.4); snd.stream = null; }
      return;
    }
    if (!snd.stream) snd.stream = SK.loop('white', { type: 'bandpass', freq: 1300, Q: 2.2, lfoFreq: 7, lfoDepth: 420 });
    if (snd.stream) snd.stream.setLevel(0.03 + 0.06 * level, 0.08);
  }
  // Ambiente: agua que lame la orilla (ruido grave con vaivén lento)
  function ambientSound(level, t) {
    if (!ac() || level <= 0.005) {
      if (snd.amb) { snd.amb.stop(0.3, 1.5); snd.amb = null; }
      return;
    }
    if (!snd.amb) snd.amb = SK.loop('white', { type: 'lowpass', freq: 380, Q: 0.9 });
    if (!snd.amb) return;
    const lap = 0.5 + 0.5 * Math.sin(t * 0.021) * Math.sin(t * 0.0067 + 1);
    snd.amb.setLevel(level * (0.018 + 0.03 * lap), 0.4);
    snd.amb.setFreq(260 + 260 * lap, 0.5);
  }

  // ---------------- nado ----------------
  function swimStep(g) {
    const p = g.player;
    const room = g.world.getCurrentRoom();
    const cx = p.x + p.width / 2, cy = p.y + p.height / 2;
    const wb = p.dead ? null : bodyAt(room, cx, cy, 0);
    const surf = wb ? surfaceAt(wb, cx) : 0;
    const inside = !!wb && cy > surf;
    ws.swim = inside;
    ws.swimBody = inside ? wb : null;

    // Entrar / salir: salpicadura según la velocidad
    if (inside && !ws.prevSwim) {
      const sp = Math.abs(p.vy) + Math.abs(p.vx) * 0.4;
      splashAt(wb, cx, Math.min(9, sp * 0.9), 2);
      burst(cx, surf, 6 + Math.round(sp * 1.6), 2 + sp * 0.35);
      playSplash(sp / 11);
    } else if (!inside && ws.prevSwim && ws.lastBody) {
      const wb2 = ws.lastBody;
      if (cx >= wb2.x && cx <= wb2.x + wb2.w) {
        splashAt(wb2, cx, -2.5, 1);
        burst(cx, surfaceAt(wb2, cx), 7, 3);
        playSplash(0.35);
      }
    }
    ws.prevSwim = inside;
    if (inside) ws.lastBody = wb;
    if (!inside) return;

    // Flotación: anula la gravedad y un resorte suave lleva a Ruben a flotar con la cabeza
    // afuera (centro ~6 px bajo la superficie); el agua frena todo. Con ABAJO bucea.
    const depth = cy - surf;
    const cm = g.controlsManager;
    const diving = !!(cm && cm.isActive && cm.isActive('aimDown', g.keys));
    p.vy -= p.gravity;
    p.vy += diving ? 0.32 : (6 - depth) * 0.025;
    p.vy *= 0.9;
    if (p.vy > 3) p.vy = 3;
    if (p.vy < -6) p.vy = -6;
    p.vx *= 0.84;
    p.coyoteTime = 0;
    // Olas al nadar por la superficie y burbujas al ir bajo el agua
    ws.waveT++;
    if (Math.abs(p.vx) > 0.8 && ws.waveT % 7 === 0 && cy - surf < 26) splashAt(wb, cx - p.vx * 3, 1.1, 1);
    if (ws.waveT % 18 === 0 && cy - surf > 20) spawnDrop(cx + p.facing * 6, p.y + 8, 0, -0.4, 1.5 + Math.random(), true);
  }

  function swimJump(g) {
    const p = g.player;
    const wb = ws.swimBody;
    const cx = p.x + p.width / 2;
    const depth = (p.y + p.height / 2) - surfaceAt(wb, cx);
    if (depth < 22) {
      // Cerca de la superficie: salto fuera del agua
      p.vy = -10.2;
      splashAt(wb, cx, 3.5, 2);
      burst(cx, surfaceAt(wb, cx), 10, 3.6);
      playSplash(0.5);
      if (p.anim) { p.anim.sy = 1.25; p.anim.vsy = 0; }
    } else {
      // Brazada: impulso hacia arriba con burbujas
      p.vy = Math.min(p.vy, -4.4);
      for (let i = 0; i < 3; i++) spawnDrop(cx + (Math.random() - 0.5) * 12, p.y + p.height - 4, (Math.random() - 0.5) * 0.6, -0.6, 1.6 + Math.random() * 1.4, true);
      playStroke();
      if (p.anim) { p.anim.sy = 1.15; p.anim.vsy = 0; }
    }
  }

  // Piedras y enemigos que caen al agua
  function objectsStep(g) {
    const room = g.world.getCurrentRoom();
    if (!room.water) return;
    for (const d of g.debrisItems || []) {
      if (!d.active || d.isCarried) { d._inWater = false; continue; }
      const cx = d.x + d.width / 2, cy = d.y + d.height / 2;
      const wb = bodyAt(room, cx, cy, 0);
      const inside = !!wb && cy > surfaceAt(wb, cx);
      if (inside && !d._inWater) {
        splashAt(wb, cx, Math.min(8, 2 + Math.abs(d.vy) * 0.8), 1);
        burst(cx, surfaceAt(wb, cx), 8, 2.6);
        playSplash(0.4 + Math.abs(d.vy) / 20);
      }
      d._inWater = inside;
      if (inside) { d.vx *= 0.88; if (d.vy > 1.3) d.vy = 1.3; }
    }
    for (const e of g.enemies || []) {
      if (!e.alive) continue;
      const cx = e.x + e.width / 2, cy = e.y + e.height / 2;
      const wb = bodyAt(room, cx, cy, 0);
      const inside = !!wb && cy > surfaceAt(wb, cx);
      if (inside && !e._inWater) {
        splashAt(wb, cx, 4, 1);
        burst(cx, surfaceAt(wb, cx), 8, 2.6);
        playSplash(0.4);
      }
      e._inWater = inside;
    }
  }

  // ---------------- charcos (el agua lanzada queda en el suelo y se evapora) ----------------
  // room.puddles = [{ x, y (suelo), vol, lastT }]. Un charco lleno (vol 1) tarda EVAP_FRAMES
  // en evaporarse, también mientras Ruben está en otra sala (usa el reloj global ws.t).
  // Sirven de fuente para el Dominio del Agua: lo que se saca se resta del charco.
  const EVAP_FRAMES = 3600;      // 60 s (+50%) para evaporar un charco (o un orbe lleno en la mano)
  function groundBelow(world, x, y) {
    let best = null;
    for (const pl of world.getPlatforms()) {
      if (x < pl.x || x > pl.x + pl.w || pl.y < y - 2) continue;
      if (!best || pl.y < best.y) best = pl;
    }
    return best;
  }
  function addPuddle(g, x, y, vol) {
    if (vol < 0.04) return;
    const room = g.world.getCurrentRoom();
    const pl = groundBelow(g.world, x, y);
    if (!pl) return;
    const px = Math.max(pl.x + 8, Math.min(pl.x + pl.w - 8, x));
    if (bodyAt(room, px, pl.y - 2, 0)) return;      // el fondo de una laguna no hace charco
    if (window.soundManager && window.soundManager.playWaterGroundImpact) {
      window.soundManager.playWaterGroundImpact(Math.min(1.2, vol * 1.1));
    }
    const list = room.puddles || (room.puddles = []);
    for (const p of list) {
      if (p.y === pl.y && Math.abs(p.x - px) < 46) {   // se junta con el charco vecino
        p.x = (p.x * p.vol + px * vol) / (p.vol + vol);
        p.vol = Math.min(2, p.vol + vol);
        p.pop = 1;
        return;
      }
    }
    if (list.length >= 14) list.shift();
    list.push({ x: px, y: pl.y, vol: Math.min(2, vol), lastT: ws.t, pop: 1, seed: Math.random() * 100 });
  }
  function puddlesStep(g, room) {
    const list = room.puddles;
    if (!list || !list.length) return;
    const p = g.player;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      q.vol -= (ws.t - q.lastT) / EVAP_FRAMES;
      q.lastT = ws.t;
      if (q.pop > 0) q.pop = Math.max(0, q.pop - 0.08);
      if (q.vol <= 0.03) { list.splice(i, 1); continue; }
      // Ruben chapotea al pisarlo
      if (p.isGrounded && Math.abs(p.vx) > 1 && ws.t % 9 === 0 &&
        Math.abs(p.y + p.height - q.y) < 3 && Math.abs(p.x + p.width / 2 - q.x) < puddleHalf(q)) {
        burst(p.x + p.width / 2, q.y - 1, 2, 1.6);
        if (ws.t % 27 === 0) playSplash(0.16);
      }
    }
  }
  function puddleHalf(q) { return 8 + 23 * Math.sqrt(Math.min(2, q.vol)); }

  function drawPuddles(ctx, room, cam, t) {
    const list = room.puddles;
    if (!list || !list.length) return;
    ctx.save();
    for (const q of list) {
      const x = q.x - cam.x, y = q.y - cam.y;
      const hw = puddleHalf(q) * (1 + q.pop * 0.25), hh = 2.2 + 1.3 * Math.sqrt(Math.min(2, q.vol));
      const a = Math.min(1, q.vol * 4);          // al final se desvanece
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(96, 176, 204, 0.62)';
      ctx.strokeStyle = 'rgba(58, 36, 22, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(x, y + 0.5, hw, hh, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(240, 253, 255, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x - hw * 0.55, y - hh * 0.25); ctx.lineTo(x - hw * 0.1, y - hh * 0.4); ctx.stroke();
      // Vapor: dos hilitos que suben y se desvanecen (se nota que se está evaporando)
      ctx.strokeStyle = 'rgba(240, 250, 255, 0.5)';
      ctx.lineWidth = 1.1;
      for (let k = 0; k < 2; k++) {
        const ph = ((t * 0.012 + q.seed + k * 0.5) % 1);
        const vx = x + (k ? 1 : -1) * hw * 0.35 + Math.sin(ph * 6 + q.seed) * 3;
        const vy = y - 4 - ph * 22;
        ctx.globalAlpha = a * (1 - ph) * 0.6;
        ctx.beginPath(); ctx.moveTo(vx, vy); ctx.quadraticCurveTo(vx + 3, vy - 3, vx, vy - 6); ctx.stroke();
      }
    }
    ctx.restore();
  }


  // ---------------- dibujo ----------------
  function drawWater(ctx, room, cam, t) {
    for (const wb of room.water) {
      const s = sim(wb);
      const x0 = wb.x - cam.x, bottom = wb.y + wb.h - cam.y;
      const step = wb.w / (s.n - 1);
      ctx.save();
      // Cuerpo del agua (translúcido: se ve a Ruben nadando)
      const grad = ctx.createLinearGradient(0, wb.y - cam.y - 10, 0, bottom);
      if (window.PixelArt && window.PixelArt.enabled) {
        // Pixel art: más viva, para que el cielo naranja de atrás no la vuelva gris
        grad.addColorStop(0, 'rgba(70, 184, 208, 0.64)');
        grad.addColorStop(0.35, 'rgba(24, 136, 158, 0.7)');
        grad.addColorStop(1, 'rgba(14, 84, 104, 0.84)');
      } else {
        grad.addColorStop(0, 'rgba(120, 196, 206, 0.58)');
        grad.addColorStop(0.35, 'rgba(62, 140, 160, 0.66)');
        grad.addColorStop(1, 'rgba(28, 70, 92, 0.82)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0, bottom);
      for (let i = 0; i < s.n; i++) ctx.lineTo(x0 + i * step, wb.y + s.h[i] - cam.y);
      ctx.lineTo(x0 + wb.w, bottom);
      ctx.closePath();
      ctx.fill();
      // Rayos de luz bajo el agua (recortados al cuerpo: no se meten en la orilla)
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#e8fbff';
      for (let k = 0; k < 4; k++) {
        const lx = x0 + ((k * 151 + t * 0.25) % wb.w);
        ctx.beginPath();
        ctx.moveTo(lx, wb.y - cam.y + 4); ctx.lineTo(lx + 16, wb.y - cam.y + 4);
        ctx.lineTo(lx + 36, bottom); ctx.lineTo(lx + 22, bottom);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // Contorno de tinta de la superficie + brillo claro debajo
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(58, 36, 22, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < s.n; i++) {
        const y = wb.y + s.h[i] - cam.y;
        if (i === 0) ctx.moveTo(x0, y); else ctx.lineTo(x0 + i * step, y);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(236, 252, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < s.n; i++) {
        const y = wb.y + s.h[i] - cam.y + 3;
        if (i === 0) ctx.moveTo(x0, y); else ctx.lineTo(x0 + i * step, y);
      }
      ctx.stroke();
      // Destellos que viajan por la superficie
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.4;
      for (let k = 0; k < 6; k++) {
        const u = ((k * 0.173 + t * 0.0016 * (k % 2 ? 1 : -0.7)) % 1 + 1) % 1;
        const sx = wb.x + 6 + u * (wb.w - 12);
        const sy = surfaceAt(wb, sx) - cam.y + 8 + (k % 3) * 6;
        const a = 0.35 + 0.35 * Math.sin(t * 0.07 + k);
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.moveTo(sx - cam.x - 5, sy); ctx.lineTo(sx - cam.x + 5, sy); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawDrops(ctx, cam) {
    ctx.save();
    for (const d of DROPS) {
      if (!d.on) continue;
      const x = d.x - cam.x, y = d.y - cam.y;
      if (d.bubble) {
        ctx.globalAlpha = Math.min(1, d.life / 20) * 0.8;
        ctx.strokeStyle = 'rgba(236, 252, 255, 0.95)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x, y, d.r, 0, Math.PI * 2); ctx.stroke();
      } else if (d.mist) {
        ctx.globalAlpha = Math.min(1, d.life / MIST_LIFE) * 0.34;
        ctx.fillStyle = '#f2fcff';
        ctx.beginPath(); ctx.arc(x, y, d.r, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.globalAlpha = Math.min(1, d.life / 15);
        ctx.fillStyle = '#bfe9f2';
        ctx.beginPath();
        // Gota estirada según la velocidad
        const sp = Math.min(3, Math.hypot(d.vx, d.vy) * 0.25);
        const a = Math.atan2(d.vy, d.vx);
        ctx.ellipse(x, y, d.r * (1 + sp * 0.4), d.r, a, 0, Math.PI * 2);
        ctx.fill();
        if (d.r > 2) {      // brillo en las gotas gordas
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath(); ctx.arc(x - d.r * 0.3, y - d.r * 0.3, d.r * 0.32, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }


  // Esfera de agua (la usan el orbe de Ruben, sus disparos y la bola de los maestros)
  // Contorno líquido: el borde ondula con varias olas que corren alrededor (no es un círculo)
  const ORB_N = 22;
  // dir / tail: en vuelo la parte de atrás se alarga en cola de gota (lágrima)
  function orbPath(ctx, r, t, dir, tail) {
    ctx.beginPath();
    for (let i = 0; i <= ORB_N; i++) {
      const a = (i / ORB_N) * Math.PI * 2;
      let k = 1 + 0.065 * Math.sin(3 * a + t * 0.17) + 0.04 * Math.sin(5 * a - t * 0.26) + 0.025 * Math.sin(2 * a + t * 0.33);
      let px = Math.cos(a), py = Math.sin(a);
      if (tail > 0) {
        // Coordenadas respecto de la dirección de vuelo: frente redondo, cola que se afina
        const c = Math.cos(a - dir), s = Math.sin(a - dir);
        const back = c < 0 ? -c : 0;
        const along = c * (1 + tail * back * back * 1.6), across = s * (1 - 0.18 * tail) * (1 - 0.55 * tail * back * back);
        px = along * Math.cos(dir) - across * Math.sin(dir);
        py = along * Math.sin(dir) + across * Math.cos(dir);
        k = 1 + (k - 1) * 0.6;
      }
      if (i === 0) ctx.moveTo(px * r * k, py * r * k); else ctx.lineTo(px * r * k, py * r * k);
    }
    ctx.closePath();
  }
  // vx / vy (opcionales): la esfera en vuelo se estira en la dirección en que va
  function drawOrb(ctx, x, y, r, t, vx, vy) {
    if (!(r > 0.5)) return;
    ctx.save();
    ctx.translate(x, y);
    const sp = (vx || vy) ? Math.hypot(vx, vy) : 0;
    const tail = sp > 0.5 ? Math.min(0.75, sp * 0.065) : 0;
    const dir = tail > 0 ? Math.atan2(vy, vx) : 0;
    if (tail <= 0) {
      const wob = Math.sin(t * 0.3) * 0.07;
      ctx.scale(1 + wob, 1 - wob);
    }
    // Cuerpo translúcido: claro al centro y más hondo en el borde (como una gota grande)
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * 1.08);
    g.addColorStop(0, 'rgba(214, 246, 252, 0.62)');
    g.addColorStop(0.55, 'rgba(120, 200, 222, 0.66)');
    g.addColorStop(1, 'rgba(36, 104, 142, 0.9)');
    orbPath(ctx, r, t, dir, tail);
    ctx.fillStyle = g;
    ctx.fill();
    if (r >= 5) {
      ctx.save();
      ctx.clip();
      // Sombra de refracción abajo (el agua "dobla" la luz)
      ctx.fillStyle = 'rgba(28, 86, 122, 0.32)';
      ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.62, r * 0.95, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      // Corrientes internas: dos remolinos que giran dentro de la esfera
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(240, 253, 255, 0.5)';
      ctx.lineWidth = Math.max(1, r * 0.09);
      const rot = t * 0.07;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, rot, rot + 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.08, r * 0.05, r * 0.34, -rot * 1.6 + 2.4, -rot * 1.6 + 3.6); ctx.stroke();
      ctx.strokeStyle = 'rgba(30, 96, 132, 0.4)';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, rot + Math.PI, rot + Math.PI + 1.1); ctx.stroke();
      // Burbujitas que suben por dentro y reaparecen abajo
      ctx.strokeStyle = 'rgba(244, 254, 255, 0.8)';
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 3; i++) {
        const ph = ((t * 0.012 + i * 0.37) % 1);
        const bx = Math.sin(i * 2.1 + t * 0.05) * r * 0.45;
        const by = r * (0.7 - ph * 1.4);
        ctx.globalAlpha = Math.sin(ph * Math.PI);
        ctx.beginPath(); ctx.arc(bx, by, r * (0.06 + 0.03 * i), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    // Contorno de tinta y un borde de luz abajo a la derecha (luz que atraviesa el agua)
    orbPath(ctx, r, t, dir, tail);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(210, 246, 255, 0.75)';
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0.2, 1.5); ctx.stroke();
    // Brillos: reflejo grande que tiembla y un puntito
    const sh = Math.sin(t * 0.21) * 0.08;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath(); ctx.ellipse(-r * 0.36, -r * 0.42, r * (0.3 + sh * 0.5), r * 0.15, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-r * 0.05, -r * 0.62, Math.max(0.8, r * 0.07), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // ---------------- el viento sobre el agua (wind-pull.js) ----------------
  // El viento no solo toca el agua que cae dentro de la franja: también riza la que queda
  // hasta WIND_SKIM px por fuera (soplar a ras de la laguna la encrespa).
  //  - Soplar: hunde la superficie con un picado irregular (olas que se propagan) y arranca
  //    gotas y rocío que vuelan en la dirección del viento.
  //  - Jalar: la levanta hacia Ruben y arranca gotitas que vuelan a su mano.
  //  - Apuntando hacia abajo, donde el chorro pega en el agua se abre un cráter que
  //    salpica en corona hacia los dos lados.
  //  - Los charcos también se rizan y sueltan gotas.
  const WIND_SKIM = 46;
  let windSplashT = 0;
  // Una gota arrancada por el viento en (x, y) con fuerza f
  function windSpray(b, x, y, f, push) {
    if (push) {
      const sp = (2.5 + Math.random() * 3.5) * f;
      spawnDrop(x, y - 1, b.dirX * sp + (Math.random() - 0.5) * 0.8,
        -(1.4 + Math.random() * 2.8) * f - Math.abs(b.dirY) * 1.6, 1.2 + Math.random() * 1.8, false);
      if (Math.random() < 0.5) spawnMist(x, y - 3, b.dirX * sp * 0.6, -0.6 - Math.random() * 0.8, 2.5 + Math.random() * 2.5);
    } else {
      // Jalar: la gota sale hacia la mano de Ruben
      const dx = b.hx - x, dy = b.hy - y, d = Math.hypot(dx, dy) || 1;
      const sp = (3 + Math.random() * 2.5) * (0.5 + f * 0.5);
      const drop = spawnDrop(x, y - 1, dx / d * sp, dy / d * sp - 1.6, 1.1 + Math.random() * 1.3, false);
      if (drop) drop.life = Math.min(70, 10 + d / sp);
    }
  }
  // Los demás jugadores (multijugador) también salpican al entrar y salir del agua, levantan
  // olas al nadar y chapotean en los charcos
  function othersInWater(room) {
    const MP = window.Multiplayer;
    if (!MP || !MP.isActive || !MP.isActive() || (!room.water && !room.puddles)) return;
    for (const pl of MP.others()) {
      const gh = pl.ghost;
      if (!gh || gh.dead) continue;
      const cx = gh.x + gh.width / 2, cy = gh.y + gh.height / 2;
      const wb = room.water ? bodyAt(room, cx, cy, 0) : null;
      const surf = wb ? surfaceAt(wb, cx) : 0;
      const inside = !!wb && cy > surf;
      const was = gh._inWater;
      if (inside && !was) {
        const sp = Math.min(11, Math.abs(gh.vy) + Math.abs(gh.vx) * 0.4);
        splashAt(wb, cx, Math.min(9, sp * 0.9), 2);
        burst(cx, surf, 6 + Math.round(sp * 1.6), 2 + sp * 0.35);
        playSplash(sp / 14);
      } else if (!inside && was && gh._lastBody) {
        const wb2 = gh._lastBody;
        if (cx >= wb2.x && cx <= wb2.x + wb2.w) { splashAt(wb2, cx, -2.5, 1); burst(cx, surfaceAt(wb2, cx), 7, 3); playSplash(0.25); }
      }
      gh._inWater = inside;
      if (inside) {
        gh._lastBody = wb;
        if (Math.abs(gh.vx) > 0.8 && ws.t % 7 === 0 && cy - surf < 26) splashAt(wb, cx - gh.vx * 3, 1.1, 1);
        if (ws.t % 18 === 0 && cy - surf > 20) spawnDrop(cx + (gh.facing || 1) * 6, gh.y + 8, 0, -0.4, 1.5 + Math.random(), true);
        continue;
      }
      if (!gh.isGrounded || Math.abs(gh.vx) <= 1 || ws.t % 9) continue;
      for (const q of room.puddles || []) {
        if (Math.abs(gh.y + gh.height - q.y) < 4 && Math.abs(cx - q.x) < puddleHalf(q)) {
          burst(cx, q.y - 1, 2, 1.6);
          break;
        }
      }
    }
  }

  // El viento de cualquier jugador (el propio y el de los demás) riza el agua y los charcos
  function windOnWater(room) {
    const WP = window.WindPull;
    if (!WP || !WP.forceFrom || !WP.bands || (!room.water && !room.puddles)) return;
    let strongest = 0;
    for (const b of WP.bands()) strongest = Math.max(strongest, windBandOnWater(room, WP, b));
    // Chapoteo del agua batida por el viento
    if (windSplashT > 0) windSplashT--;
    if (strongest > 0.3 && windSplashT === 0) {
      windSplashT = 16 + ((Math.random() * 14) | 0);
      playSplash(0.1 + strongest * 0.22);
    }
  }
  function windBandOnWater(room, WP, b) {
    const push = b.mode === 'push';
    let strongest = 0;
    for (const wb of room.water || []) {
      const s = sim(wb);
      const step = wb.w / (s.n - 1);
      for (let i = 0; i < s.n; i++) {
        const x = wb.x + i * step, y = wb.y + s.h[i];
        const f = WP.forceFrom(b, x, y, WIND_SKIM).f;
        if (f <= 0) continue;
        if (f > strongest) strongest = f;
        const chop = 0.55 + 0.45 * Math.sin(ws.t * 0.45 + i * 1.3);
        s.v[i] += (push ? 0.32 : -0.26) * f * chop;
        if (Math.random() < 0.12 * f) windSpray(b, x, y, f, push);
      }
      // Chorro apuntado al agua: cráter + corona de salpicaduras donde pega
      if (push && b.dirY > 0.2) {
        const k = (wb.y - b.hy) / b.dirY;
        const ix = b.hx + b.dirX * k;
        if (k > 0 && k < b.reach && ix > wb.x + 4 && ix < wb.x + wb.w - 4) {
          const hit = b.power * b.dirY * (1 - k / b.range * 0.5);
          splashAt(wb, ix, 0.9 * hit, 2);
          if (hit > strongest) strongest = hit;
          if (ws.t % 3 === 0) {
            const sy = surfaceAt(wb, ix);
            for (let side = -1; side <= 1; side += 2) {
              spawnDrop(ix + side * (6 + Math.random() * 10), sy - 1, side * (1.2 + Math.random() * 2.6) * hit + b.dirX,
                -(2.5 + Math.random() * 3.5) * hit, 1.5 + Math.random() * 2, false);
            }
            spawnMist(ix + (Math.random() - 0.5) * 20, sy - 4, (Math.random() - 0.5) * 1.5, -0.8 - Math.random(), 3 + Math.random() * 3);
          }
        }
      }
    }
    for (const q of room.puddles || []) {
      const f = WP.forceFrom(b, q.x, q.y, WIND_SKIM).f;
      if (f <= 0) continue;
      if (f > strongest) strongest = f;
      q.pop = Math.max(q.pop || 0, 0.35 * f);          // el charco se estira con el viento
      if (Math.random() < 0.1 * f) windSpray(b, q.x + (Math.random() - 0.5) * puddleHalf(q), q.y - 1, f, push);
    }
    return strongest;
  }

  // ---------------- instalación ----------------
  function install(g) {
    const H = window.GameHooks;
    // Después de mover a Ruben: física de nado. SALTAR en el agua = brazada.
    H.onAfterPlayerUpdate.push((game) => swimStep(game));
    H.onAction.push((game, action) => {
      if (action === 'jump' && ws.swim && ws.swimBody && !game.player.dead) { swimJump(game); return true; }
      return false;
    });
    H.onBeforeUpdate.push((game, running) => {
      if (!running) return;
      ws.t++;
      const room = game.world.getCurrentRoom();
      windOnWater(room);
      if (room.water) for (const wb of room.water) stepSim(wb);
    });
    H.onAfterUpdate.push((game, running) => {
      if (running) {
        const room = game.world.getCurrentRoom();
        objectsStep(game);
        stepDrops(room, game.world.getPlatforms());
        puddlesStep(game, room);
        othersInWater(room);
      }
      // Ambiente de agua: sigue en pausa / Diario; se apaga en el menú principal
      const room = game.world && game.world.getCurrentRoom();
      const wantAmb = game.isPlaying && room && room.water ? 1 : 0;
      ws.ambLevel += (wantAmb - ws.ambLevel) * 0.03;
      if (!game.isPlaying) ws.ambLevel = 0;
      ambientSound(ws.ambLevel, ws.t);
    });
    H.onBeforeRoomLoad.push(() => {
      ws.swim = false; ws.prevSwim = false; ws.lastBody = null;
      for (const d of DROPS) d.on = false;
      const MP = window.Multiplayer;
      if (MP && MP._state) for (const pl of MP._state.players.values()) if (pl.ghost) { pl.ghost._inWater = false; pl.ghost._lastBody = null; }
    });

    // Charcos detrás de Ruben (capa world); agua y gotas por delante (translúcidas)
    const AR = window.AnimationRegistry || window.AnimSystem;
    const drawPuddlesLayer = (ctx, cam) => { try { drawPuddles(ctx, g.world.getCurrentRoom(), cam, ws.t); } catch (e) { console.error('[Agua]', e); } };
    if (AR && AR.registerLayer) AR.registerLayer('world', 'water-puddles', { order: 60, after(world, ctx, cam) { drawPuddlesLayer(ctx, cam); } });
    else H.onRenderWorld.push((game, ctx, cam) => drawPuddlesLayer(ctx, cam));
    H.onRenderWorld.push((game, ctx, cam) => {
      try {
        const room = game.world.getCurrentRoom();
        if (room.water) drawWater(ctx, room, cam, ws.t);
        drawDrops(ctx, cam);
      } catch (e) { console.error('[Agua]', e); }
    });
  }

  window.WaterCore = {
    ws, EVAP_FRAMES, sim, surfaceAt, splashAt, bodyAt, spawnDrop, spawnMist, burst, addPuddle, drawOrb,
    playSplash, playWhoosh, playBell, streamSound
  };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Agua] no se pudo iniciar el núcleo:', e); }
  });
})();
