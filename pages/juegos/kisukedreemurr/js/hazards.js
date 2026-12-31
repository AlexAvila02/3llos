/**
 * Peligros de las salas - Ruben: En Busca de Angelo (Claude)
 *
 *  - PISO FLOJO: `RoomKit.crumble(x, y, w)` en room.platforms. Al pisarlo tiembla, se cae y
 *    vuelve solo a los 2,5 segundos (nunca encima de Ruben).
 *  - PLATAFORMA MÓVIL: `RoomKit.mover(x, y, w, dx, dy, cuadros)`. Va de (x, y) a (x + dx, y + dy)
 *    y vuelve; `cuadros` = ida y vuelta. Lleva a Ruben encima. Al entrar a la sala arranca en (x, y).
 *  - PINCHES: `room.spikes: [{ x, w }]` (y = 460 si no se indica). Sacan DAMAGE de vida y rebotan a
 *    Ruben hacia el borde más cercano; el tajo hacia abajo rebota en ellos. También lastiman a los
 *    enemigos que caminan o son empujados encima (dejarlos fuera de sus patrullas).
 *
 * Las dos plataformas son `oneWay`: se atraviesan desde abajo, así una que baja no aplasta a nadie.
 * Al ubicarlos: salto completo = 144 px de alto y ~235 de largo; dejar 80 px libres para aterrizar
 * y ninguno a menos de 150 px de una entrada (reaparición). Sin ruinas bajas (a menos de 190 px del
 * suelo) sobre los pinches ni sobre el borde desde donde se salta: Ruben se golpea la cabeza y cae.
 * Hooks: onBeforeUpdate (mueve antes que Ruben) · onAfterPlayerUpdate · onBeforeRoomLoad · onRoomLoad.
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const SHAKE = 36, GONE = 150, GROW = 24;   // cuadros temblando · ausente · últimos en que se rearma
  const DAMAGE = 4, SPIKE_H = 20;
  // Piedra o madera del piso flojo (cara, luz, sombra) y pinches (cuerpo, luz) por zona
  const LOOK = {
    pradera:  { slab: ['#a9763f', '#d9a765', '#7a4f2b'], spike: ['#7d8a4a', '#d8dc9a'] },
    bosque:   { slab: ['#a9763f', '#d9a765', '#7a4f2b'], spike: ['#7d8a4a', '#d8dc9a'] },
    montana:  { slab: ['#a59c93', '#d8d0c4', '#756c69'], spike: ['#9fb9cf', '#f4fbff'] },
    castillo: { slab: ['#b08a66', '#dcb98c', '#7d5a44'], spike: ['#9a96a4', '#f2f0f6'] }
  };

  let t = 0;
  let crumbles = [], movers = [];   // los de la sala actual

  const roomOf = (g) => g.world && g.world.getCurrentRoom();
  const over = (p, q) => p.x < q.x + q.w && p.x + p.width > q.x;
  const crack = (peak) => window.SoundKit && window.SoundKit.noiseHit('brown', { type: 'lowpass', freq: 900, freqTo: 240, sweep: 0.12, Q: 0.8, peak, attack: 0.005, release: 0.16 });

  // ---------------- piso flojo ----------------
  function restore(room, c) {
    c.state = 0; c.t = 0;
    if (room.platforms.indexOf(c) < 0) room.platforms.push(c);
  }

  function stepCrumble(g, room, c) {
    const p = g.player;
    if (!c.state) {
      if (!p.isGrounded || p.standingOn !== c) return;
      c.state = 1; c.t = 0;
      crack(0.22);
      return;
    }
    c.t++;
    if (c.state === 1) {
      if (c.t % 9 === 0) window.particleSystem.createDust(c.x + Math.random() * c.w, c.y + c.h, 2, '#b49a7a');
      if (c.t < SHAKE) return;
      c.state = 2; c.t = 0;
      room.platforms.splice(room.platforms.indexOf(c), 1);
      crack(0.4);
      window.particleSystem.createDust(c.x + c.w / 2, c.y + c.h, 10, '#b49a7a');
    } else if (c.t >= GONE && !(over(p, c) && p.y < c.y + c.h && p.y + p.height > c.y)) restore(room, c);
  }

  // ---------------- plataforma móvil ----------------
  function place(m) {
    const k = (1 - Math.cos(m.t / m.time * Math.PI * 2)) / 2;   // frena en cada punta
    m.x = m.x0 + m.dx * k;
    m.y = m.y0 + m.dy * k;
  }

  function stepMover(g, m) {
    const p = g.player, ox = m.x, oy = m.y;
    const riding = p.isGrounded && p.standingOn === m;
    const feet = p.y + p.height;
    m.t++;
    place(m);
    if (p.dropY === oy) p.dropY = m.y;     // se está bajando por ella: que no lo vuelva a atajar
    else if (riding) { p.x += m.x - ox; p.y = m.y - p.height; }
    // Subió justo por donde caía Ruben: lo recibe en vez de pasarlo de largo
    else if (p.vy >= 0 && over(p, m) && feet <= oy + 1 && feet > m.y) p.y = m.y - p.height;
  }

  // ---------------- pinches ----------------
  const spikeTop = (s) => (s.y === undefined ? 460 : s.y) - SPIKE_H;
  const inSpikes = (s, x, y, w, h) => x < s.x + s.w - 6 && x + w > s.x + 6 && y + h > spikeTop(s) + 6 && y < spikeTop(s) + SPIKE_H + 4;

  function stepSpikes(g, s) {
    const p = g.player, mid = s.x + s.w / 2;
    if (!p.dead) {
      const box = p.attackBox;
      // El tajo hacia abajo rebota, igual que en un enemigo (player.js → swingHitCheck)
      if (p.swingFrames > 0 && p.swingDY > 0.5 && !p.isGrounded && !p.swingConnected && inSpikes(s, box.x, box.y, box.w, box.h)) {
        p.swingConnected = true;
        p.vy = -8.6; p.jumpHolding = false; p.coyoteTime = 0;
        window.particleSystem.createSlashSparks(p.x + p.width / 2, spikeTop(s), p.facing);
      } else if (p.invulnerableTimer <= 0 && inSpikes(s, p.x, p.y, p.width, p.height)) {
        const dir = Math.sign(p.x + p.width / 2 - mid) || -p.facing;
        p.takeDamage(DAMAGE, dir * 6);
        if (!p.dead) { p.vy = -8; p.isGrounded = false; p.jumpHolding = false; }
      }
    }
    if (window.Multiplayer && window.Multiplayer.isGuest && window.Multiplayer.isGuest()) return;   // los enemigos los maneja el anfitrión
    for (const e of g.enemies) {
      if (!e.alive || e.heavy || e._spikeT > t || !inSpikes(s, e.x, e.y, e.width, e.height)) continue;
      e._spikeT = t + 45;
      e.takeDamage(15, (Math.sign(e.x + e.width / 2 - mid) || 1) * 7);
    }
  }

  // ---------------- dibujo ----------------
  const sprite = (ctx, x, y, w, h, draw) => { if (window.PixelArt) window.PixelArt.sprite(ctx, x, y, w, h, draw); else draw(ctx); };
  const seen = (x, w) => x < 970 && x + w > -10;

  function slabShape(c, x, y, w, h) {
    c.beginPath();
    c.moveTo(x + 2, y); c.lineTo(x + w - 2, y); c.lineTo(x + w, y + 5);
    c.lineTo(x + w * 0.86, y + h); c.lineTo(x + w * 0.7, y + h - 4); c.lineTo(x + w * 0.52, y + h + 2);
    c.lineTo(x + w * 0.36, y + h - 3); c.lineTo(x + w * 0.16, y + h); c.lineTo(x, y + 5); c.closePath();
  }

  function drawCrumble(ctx, c, cam, look) {
    let x = c.x - cam.x, y = c.y - cam.y;
    if (!seen(x, c.w)) return;
    const [face, light, dark] = look.slab;
    if (c.state === 2) {
      const back = c.t - (GONE - GROW);
      if (c.t < 40) {                      // los pedazos caen girando
        ctx.fillStyle = OUT;
        for (let i = 0; i < 5; i++) {
          const px = x + (i + 0.5) * c.w / 5 + (i - 2) * c.t * 0.25, py = y + 6 + c.t * c.t * (0.16 + (i % 3) * 0.03), r = 6 + (i % 2) * 2;
          const box = (d, col) => { ctx.save(); ctx.translate(px, py); ctx.rotate(c.t * 0.07 * (i % 2 ? 1 : -1)); ctx.fillStyle = col; ctx.fillRect(-r - d, -r + 2 - d, (r + d) * 2, (r - 2 + d) * 2); ctx.restore(); };
          box(2, OUT); box(0, i % 2 ? face : dark);
        }
      } else if (back > 0) {               // se rearma creciendo desde el centro
        const w = c.w * Math.min(1, back / GROW);
        ctx.fillStyle = OUT; ctx.fillRect(x + (c.w - w) / 2, y, w, 6);
        ctx.fillStyle = light; ctx.fillRect(x + (c.w - w) / 2 + 2, y + 2, Math.max(0, w - 4), 2);
      }
      return;
    }
    if (c.state === 1) { x += c.t % 4 < 2 ? -2 : 2; y += c.t > SHAKE * 0.6 ? 2 : 0; }
    sprite(ctx, x - 8, y - 8, c.w + 16, c.h + 16, (k) => {
      k.save();
      k.lineJoin = 'round'; k.lineCap = 'round';
      slabShape(k, x, y, c.w, c.h);
      k.fillStyle = face; k.fill();
      k.save(); k.clip();
      k.fillStyle = light; k.fillRect(x, y, c.w, 5);
      k.fillStyle = dark; k.fillRect(x, y + c.h - 5, c.w, 8);
      k.restore();
      k.strokeStyle = OUT; k.lineWidth = 2.4; slabShape(k, x, y, c.w, c.h); k.stroke();
      // Grietas: se abren al temblar
      k.lineWidth = c.state ? 3 : 2;
      for (const u of [0.24, 0.5, 0.77]) {
        k.beginPath(); k.moveTo(x + c.w * u, y + 1); k.lineTo(x + c.w * u + 4, y + 6); k.lineTo(x + c.w * u - 2, y + 10); k.lineTo(x + c.w * u + 1, y + c.h - 2); k.stroke();
      }
      k.restore();
    });
  }

  function drawMover(ctx, m, cam) {
    const PA = window.PixelArt, snap = PA && PA.enabled ? PA.snap : Math.round;
    const half = m.w / 2, x0 = m.x0 + half - cam.x, y0 = m.y0 + 8 - cam.y;
    // Recorrido: puntitos y un perno en cada punta, para ver hasta dónde llega
    const n = Math.max(1, Math.round(Math.hypot(m.dx, m.dy) / 14));
    for (let i = 0; i <= n; i++) {
      const end = i === 0 || i === n, r = end ? 8 : 4;
      const x = snap(x0 + m.dx * i / n - r / 2), y = snap(y0 + m.dy * i / n - r / 2);
      ctx.fillStyle = OUT; ctx.fillRect(x, y, r, r);
      if (end) { ctx.fillStyle = '#d9a634'; ctx.fillRect(x + 2, y + 2, 4, 4); }
    }
    const x = m.x - cam.x, y = m.y - cam.y;
    if (!seen(x, m.w)) return;
    sprite(ctx, x - 8, y - 8, m.w + 16, 44, (k) => {
      k.save();
      k.lineJoin = 'round';
      k.fillStyle = '#d9a634'; k.strokeStyle = OUT; k.lineWidth = 2.4;
      k.beginPath(); k.arc(x + half, y + 15, 9, 0, Math.PI * 2); k.fill(); k.stroke();     // polea
      const a = (m.x + m.y) * 0.09;
      k.beginPath(); k.moveTo(x + half - Math.cos(a) * 6, y + 15 - Math.sin(a) * 6); k.lineTo(x + half + Math.cos(a) * 6, y + 15 + Math.sin(a) * 6); k.stroke();
      k.fillStyle = '#b97a3e'; k.beginPath(); k.roundRect(x, y, m.w, 13, 3); k.fill();
      k.fillStyle = '#e6b36a'; k.fillRect(x + 2, y + 1, m.w - 4, 4);
      k.beginPath(); k.roundRect(x, y, m.w, 13, 3); k.stroke();
      k.fillStyle = '#6b6472';
      for (const ex of [x + 1, x + m.w - 10]) { k.fillRect(ex, y - 1, 9, 15); k.strokeRect(ex, y - 1, 9, 15); }   // herrajes
      k.restore();
    });
  }

  function drawSpikes(ctx, s, cam, look) {
    const x = s.x - cam.x, y = spikeTop(s) - cam.y, base = y + SPIKE_H;
    if (!seen(x, s.w)) return;
    const n = Math.max(1, Math.round(s.w / 14)), sw = s.w / n;
    sprite(ctx, x - 8, y - 10, s.w + 16, SPIKE_H + 18, (k) => {
      k.save();
      k.lineJoin = 'round'; k.strokeStyle = OUT;
      for (let i = 0; i < n; i++) {
        const bx = x + i * sw, top = y + (i % 2 ? 4 : -2), tip = bx + sw / 2 + (i % 3 - 1) * 2;
        k.lineWidth = 2.4;
        k.beginPath(); k.moveTo(bx, base + 2); k.lineTo(tip, top); k.lineTo(bx + sw, base + 2); k.closePath();
        k.fillStyle = look.spike[0]; k.fill(); k.stroke();
        k.fillStyle = look.spike[1];
        k.beginPath(); k.moveTo(tip, top + 3); k.lineTo(tip - 1, base - 3); k.lineTo(bx + 3, base - 1); k.closePath(); k.fill();
      }
      k.restore();
    });
  }

  function install(game) {
    const H = window.GameHooks;
    H.onBeforeRoomLoad.push((g) => {
      const room = roomOf(g);
      if (room) for (const c of crumbles) if (c.state) restore(room, c);
      crumbles = []; movers = [];
    });
    H.onRoomLoad.push((g, room) => {
      crumbles = room.platforms.filter((q) => q.type === 'crumble');
      movers = room.platforms.filter((q) => q.type === 'mover');
      for (const c of crumbles) c.state = c.t = 0;
      for (const m of movers) { m.t = 0; place(m); }
    });
    H.onBeforeUpdate.push((g, running) => {
      if (!running || g.hitStopFrames > 0 || g.deathTimer > 0) return;
      t++;
      const room = roomOf(g);
      for (const m of movers) stepMover(g, m);
      for (const c of crumbles) stepCrumble(g, room, c);
    });
    H.onAfterPlayerUpdate.push((g) => {
      const room = roomOf(g);
      for (const s of (room && room.spikes) || []) stepSpikes(g, s);
    });
    window.AnimationRegistry.registerLayer('world', 'hazards', {
      order: 48,
      after(world, ctx, cam) {
        const room = roomOf(game);
        if (!room) return;
        const look = LOOK[room.biome] || LOOK.pradera;
        for (const m of movers) drawMover(ctx, m, cam);
        for (const c of crumbles) drawCrumble(ctx, c, cam, look);
        for (const s of room.spikes || []) drawSpikes(ctx, s, cam, look);
      }
    });
  }

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Peligros] no se pudo iniciar:', e); }
  });
})();
