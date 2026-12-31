/**
 * Caminos que se abren con los poderes - Ruben: En Busca de Angelo (Claude)
 *
 * Lugares de salas viejas que se ven desde la primera visita y se alcanzan volviendo con un poder:
 *  - CORRIENTES DE AIRE: `room.updrafts: [{ x, y, w, h }]`. Con la bufanda abierta (planeo,
 *    wind-glide.js) Ruben sube por la columna; sin planear no hacen nada.
 *  - COMPUERTA DE AGUA: `room.waterGate: { x, y, w, h, wheel: { x, y } }`. Una bola de agua (o la
 *    esfera guiada) en la rueda levanta la compuerta para siempre. Hace falta agua cerca
 *    (`springs` + prop 'stone-basin') y que la rueda quede a menos de ~250 px de donde se tira.
 *    La compuerta entra en room.platforms como `type: 'gate'` (terrain-art.js no la pinta).
 *  - Con la TIERRA no hace falta nada: una repisa a más de 144 px (un salto) y menos de ~300.
 *
 * Hoy: sala 0 (tierra), sala 3 → 32 (viento, js/levels-copas.js) y sala 9 (agua).
 * Guardado: Progress 'caminos' { gates: { <id de sala>: true } }.
 * Hooks: onBeforeUpdate · onAfterUpdate · onRoomLoad · onRestartGame (ver MAPA.md).
 * API: window.PowerPaths.updraftAt(jugador) → corriente o null · .isOpen(idSala)
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const WHEEL_R = 28;
  const OPEN_FRAMES = 70;       // lo que tarda la compuerta en subir
  const N = 26;                 // rayas de aire por corriente
  const LEAVES = { pradera: ['#a5b84d', '#e0b84a', '#c98a3a'], bosque: ['#7fa05a', '#a5b84d', '#e0b84a'], montana: ['#ffffff', '#dfeaf2', '#c4d6e4'], castillo: ['#e0b84a', '#c98a3a', '#b84a3a'] };

  let save = Object.assign({ gates: {} }, window.Progress.read('caminos'));
  if (!save.gates) save.gates = {};
  let t = 0;
  let loop = null;              // sonido de la corriente
  const wheel = { angle: 0, spin: 0, opening: -1 };

  const roomOf = (g) => g && g.world && g.world.getCurrentRoom();
  const isOpen = (id) => !!save.gates[id];

  // ---------------- corrientes ----------------
  function updraftAt(p) {
    const room = roomOf(window.gameInstance);
    const x = p.x + p.width / 2, y = p.y + p.height / 2;
    for (const u of (room && room.updrafts) || []) if (x > u.x && x < u.x + u.w && y > u.y && y < u.y + u.h) return u;
    return null;
  }

  // Se la escucha al acercarse
  function sound(g) {
    const room = roomOf(g), p = g.player;
    let near = 0;
    if (g.isPlaying && !p.dead) {
      for (const u of (room && room.updrafts) || []) {
        const d = Math.abs(p.x + p.width / 2 - u.x - u.w / 2);
        near = Math.max(near, 1 - d / 340);
      }
    }
    if (near <= 0.02 || !window.SoundKit) { if (loop) { loop.stop(0.2, 0.6); loop = null; } return; }
    if (!loop) loop = window.SoundKit.loop('pink', { type: 'lowpass', freq: 600, Q: 0.7 });
    if (!loop) return;
    if (!window.SoundKit.ctx()) { loop.stop(0.2, 0.6); loop = null; return; }
    loop.setLevel(0.07 * near, 0.2);
    loop.setFreq(420 + 500 * near + 120 * Math.sin(t * 0.03), 0.3);
  }

  // Rayas y hojas que suben: colores lisos que nacen y mueren acortándose (MAPA.md → Pixel art)
  function drawUpdraft(ctx, u, cam, leaves) {
    const PA = window.PixelArt, on = !!(PA && PA.enabled), snap = on ? PA.snap : (v) => v, cell = on ? PA.CELL : 2;
    const x0 = u.x - cam.x, y0 = u.y - cam.y;
    if (x0 > 980 || x0 + u.w < -20) return;
    for (let i = 0; i < N; i++) {
      const sp = 0.0045 + (i * 7 % 5) * 0.0011;
      const k = (t * sp + i * 0.382) % 1;                    // 0 = abajo · 1 = arriba
      const len = (26 + (i * 13 % 5) * 9) * Math.sin(k * Math.PI);
      if (len < 5) continue;
      const x = x0 + 8 + ((i * 0.618) % 1) * (u.w - 16) + Math.sin(t * 0.04 + i * 2) * 4;
      const y = y0 + u.h * (1 - k);
      ctx.fillStyle = i % 3 ? '#fff6e0' : '#dfeaf2';
      ctx.fillRect(snap(x), snap(y - len / 2), cell, snap(len));
    }
    for (let i = 0; i < 9; i++) {
      const k = (t * 0.005 + i * 0.382) % 1, a = t * 0.08 + i * 1.7;
      const x = x0 + u.w / 2 + Math.sin(a) * u.w * 0.36, y = y0 + u.h * (1 - k);
      const flat = Math.cos(a * 1.3) > 0;
      ctx.fillStyle = leaves[i % 3];
      ctx.fillRect(snap(x), snap(y), flat ? 6 : 4, flat ? 4 : 6);
    }
  }

  // ---------------- compuerta ----------------
  function setGate(room, h) {
    const G = room.waterGate;
    let pl = room.platforms.find((q) => q.type === 'gate');
    if (h <= 0) { if (pl) room.platforms.splice(room.platforms.indexOf(pl), 1); return; }
    if (!pl) { pl = { x: G.x, y: G.y, w: G.w, h: G.h, type: 'gate' }; room.platforms.push(pl); }
    pl.h = h;
  }

  function enter(g, room) {
    wheel.opening = -1; wheel.spin = 0;
    if (room && room.waterGate) setGate(room, isOpen(room.id) ? 0 : room.waterGate.h);
  }

  function open(g, room) {
    save.gates[room.id] = true;
    window.Progress.write('caminos', save);
    wheel.opening = 0;
    if (window.soundManager && window.soundManager.playDoorUnlock) window.soundManager.playDoorUnlock();
  }

  function hitWheel(g, room, vx) {
    const w = room.waterGate.wheel;
    wheel.spin = Math.sign(vx || 1) * 0.28;
    if (window.particleSystem) window.particleSystem.createShockwave(w.x, w.y, 40, 'rgba(200, 236, 255, 0.85)', 2);
    if (!isOpen(room.id)) open(g, room);
  }

  function gateStep(g, room) {
    const w = room.waterGate.wheel, WC = window.WaterControl;
    for (const s of (WC && WC.shots) || []) {
      if (!s.on || Math.hypot(s.x - w.x, s.y - w.y) > WHEEL_R + s.r) continue;
      hitWheel(g, room, s.vx);
      s.t = s.life;                // la bola se deshace ahí y su agua cae
    }
    const gd = WC && WC.guide;
    if (gd && gd.on && Math.abs(wheel.spin) < 0.1 && Math.hypot(gd.x - w.x, gd.y - w.y) < WHEEL_R + gd.r) hitWheel(g, room, gd.vx);
    wheel.angle += wheel.spin;
    wheel.spin *= wheel.opening >= 0 ? 0.995 : 0.985;
    if (wheel.opening < 0) return;
    const k = Math.min(1, ++wheel.opening / OPEN_FRAMES);
    setGate(room, room.waterGate.h * (1 - k));
    if (wheel.opening % 14 === 1) {
      if (g.triggerScreenShake) g.triggerScreenShake(2, 120);
      if (window.SoundKit) window.SoundKit.noiseHit('brown', { type: 'lowpass', freq: 380, freqTo: 160, sweep: 0.15, Q: 0.8, peak: 0.3, attack: 0.01, release: 0.2 });
    }
    if (k >= 1) wheel.opening = -1;
  }

  function drawGate(ctx, room, cam) {
    const G = room.waterGate, pl = room.platforms.find((q) => q.type === 'gate');
    const x = G.x - cam.x, y = G.y - cam.y, wx = G.wheel.x - cam.x, wy = G.wheel.y - cam.y;
    if (x < -120 || wx > 1080) return;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // Cadena de la rueda a la compuerta
    ctx.strokeStyle = OUT; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx, y + 8); ctx.lineTo(x + G.w / 2, y + 8); ctx.stroke();
    ctx.strokeStyle = '#9a8a6c'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.lineDashOffset = -wheel.angle * 12;
    ctx.stroke(); ctx.setLineDash([]);
    // Rejas: el dibujo sube entero y se esconde en el techo (se ve lo que hay detrás)
    if (pl) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x - 4, y, G.w + 8, G.h + 2); ctx.clip();
      const by = y + pl.h - G.h;
      for (let i = 0; i < 3; i++) {
        const bx = x + 4 + i * (G.w - 8) / 2;
        ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + G.h - 4); ctx.stroke();
        ctx.strokeStyle = '#8d8794'; ctx.lineWidth = 3; ctx.stroke();
      }
      for (let yy = 18; yy < G.h; yy += 42) {
        ctx.fillStyle = OUT; ctx.fillRect(x - 2, by + yy - 5, G.w + 4, 10);
        ctx.fillStyle = '#b07a3a'; ctx.fillRect(x, by + yy - 3, G.w, 6);
      }
      ctx.restore();
    }
    ctx.restore();
    const paint = (c) => {
      c.save();
      c.translate(wx, wy);
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.rotate(wheel.angle);
      for (let i = 0; i < 8; i++) {
        c.rotate(Math.PI / 4);
        c.strokeStyle = OUT; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -WHEEL_R + 4); c.stroke();
        c.strokeStyle = '#a8703c'; c.lineWidth = 2.4; c.stroke();
        c.fillStyle = i % 2 ? '#8a5a32' : '#a8703c'; c.strokeStyle = OUT; c.lineWidth = 2;
        c.beginPath(); c.rect(-7, -WHEEL_R - 4, 14, 8); c.fill(); c.stroke();
      }
      c.strokeStyle = OUT; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, WHEEL_R - 8, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = '#c08a4c'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#d9a634'; c.strokeStyle = OUT; c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.fill(); c.stroke();
      c.restore();
    };
    if (window.PixelArt) window.PixelArt.sprite(ctx, wx - 40, wy - 40, 80, 80, paint); else paint(ctx);
  }

  function install(game) {
    const H = window.GameHooks;
    H.onBeforeUpdate.push((g, running) => { if (running) t++; sound(g); });
    H.onAfterUpdate.push((g, running) => {
      const room = running && roomOf(g);
      if (room && room.waterGate) gateStep(g, room);
    });
    H.onRoomLoad.push((g, room) => enter(g, room));
    H.onRestartGame.push(() => { save = { gates: {} }; wheel.opening = -1; });
    window.AnimationRegistry.registerLayer('world', 'power-paths', {
      order: 49,
      after(world, ctx, cam) {
        const room = roomOf(game);
        if (!room) return;
        for (const u of room.updrafts || []) drawUpdraft(ctx, u, cam, LEAVES[room.biome] || LEAVES.pradera);
        if (room.waterGate) drawGate(ctx, room, cam);
      }
    });
  }

  window.PowerPaths = { updraftAt, isOpen };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Caminos] no se pudo iniciar:', e); }
  });
})();
