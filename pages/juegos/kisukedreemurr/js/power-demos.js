/**
 * Escenas de los poderes - Ruben: En Busca de Angelo (Claude)
 *
 * Una escena corta que se repite por cada poder: Ruben (con su ropa y su arma), un bicho y el
 * poder de verdad (se usan los mismos dibujos del juego). La muestra la tarjeta de
 * element-card.js, que ilumina las teclas al mismo tiempo que Ruben las "usa".
 *
 * Para sumar un poder: una entrada en DEMOS con
 *   loop          cuántos cuadros dura (a 60 por segundo)
 *   start(s)      arma la escena (s.r = Ruben, s.foe = bicho, s.plats = suelo)
 *   step(s, t)    mueve todo en el cuadro t. s.active = qué control se está usando (0, 1, 2 o -1)
 *   draw(s, c)    lo que va encima de Ruben (el poder). `back` va detrás.
 *
 * API: PowerDemos.create(id) → { step(), draw(ctx), active, dirs } · PowerDemos.W / H
 */
(function () {
  'use strict';

  const W = 342, H = 132;          // múltiplos de 3: la celda del pixel art
  const FLOOR = 105;
  const INK = '#3a2416';
  const FADE = 12;
  const CAM = { x: 0, y: 0 };
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const ramp = (t, a, b) => clamp((t - a) / (b - a));

  // ---------------- piezas ----------------
  function ruben(x) {
    const r = new Player(x, FLOOR - 38);
    const me = window.gameInstance && window.gameInstance.player;
    if (me) { r.gear = me.gear; r.palette = me.palette; }
    r.isGrounded = true;
    for (let i = 0; i < 20; i++) r.updateCapePhysics();
    return r;
  }
  function moth(x, y) { const e = new FlyingShadeEnemy(x, y); e.lookX = -1; return e; }
  function beetle(x) { const e = new CrawlerEnemy(x, FLOOR - 24, 0); e.facing = -1; e.isGrounded = true; return e; }

  // Bicho atrapado (1), mareado (2) o normal (0): el mismo efecto del juego
  function daze(e, kind, spin) {
    if (window.WindPull && window.WindPull.applyNetFx) window.WindPull.applyNetFx(e, kind ? [kind, spin || 0] : 0);
  }

  function splash(s, x, y, n, sp) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random());
      s.drops.push({ x, y, vx: Math.cos(a) * sp * (0.4 + Math.random()), vy: Math.sin(a) * sp * (0.5 + Math.random() * 0.8), r: 2 + Math.random() * 2, t: 34 });
    }
  }

  function drawPool(c, t, x1) {
    c.fillStyle = '#3f86ad';
    c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= x1; x += 6) c.lineTo(x, FLOOR + 5 + Math.sin(x * 0.09 + t * 0.07) * 1.6);
    c.lineTo(x1, H); c.closePath(); c.fill();
    c.strokeStyle = '#c4ecf6'; c.lineWidth = 3;
    c.beginPath();
    for (let x = 0; x <= x1; x += 6) c.lineTo(x, FLOOR + 5 + Math.sin(x * 0.09 + t * 0.07) * 1.6);
    c.stroke();
  }

  // Mira: a dónde apunta el ratón o el stick
  function drawAim(c, x, y, t) {
    const r = 10 + Math.sin(t * 0.18) * 2;
    for (const [col, lw, m] of [[INK, 9, 3], ['#ffffff', 3, 0]]) {
      c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'butt';
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const dx = [1, 0, -1, 0][i], dy = [0, 1, 0, -1][i];
        c.moveTo(x + dx * (r * 0.5 - m), y + dy * (r * 0.5 - m)); c.lineTo(x + dx * (r * 1.3 + m), y + dy * (r * 1.3 + m));
      }
      c.stroke();
    }
  }

  function pillar(x) { return { x, y: FLOOR, w: 56, h: 0, base: FLOOR, target: 0, state: 0, life: 999, seed: 40 }; }
  function movePillar(pl) {
    if (pl.state === 1) { pl.h = Math.min(pl.target, pl.h + 8); if (pl.h >= pl.target) pl.state = 2; }
    else if (pl.state === 3) { pl.h = Math.max(0, pl.h - 4); if (!pl.h) pl.state = 0; }
    pl.y = pl.base - pl.h;
  }

  // ---------------- escenas ----------------
  const ground = (x = -30, w = W + 60) => ({ x, y: FLOOR, w, h: 70, type: 'ground' });

  const DEMOS = {
    // Atrae una polilla y después la manda lejos
    wind: {
      loop: 262,
      start(s) {
        s.r = ruben(40); s.foe = moth(262, 40); s.plats = [ground()];
        s.wind = { hx: 0, hy: 0, facing: 1, rel: -0.16, power: 0, reach: 0, flow: 0 };
        s.push = 0;
      },
      step(s, t) {
        const e = s.foe, w = s.wind;
        const pull = t >= 26 && t < 122, push = t >= 154 && t < 236;
        s.active = pull ? 0 : push ? 1 : -1;
        w.power += ((pull || push ? 0.9 : 0) - w.power) * 0.12;
        if (w.power < 0.02) w.power = 0;
        w.reach = 300 * w.power;
        w.flow += (0.6 + w.power) * (push ? -1.6 : 1);
        w.hx = s.r.x + 12 + Math.cos(w.rel) * 16; w.hy = s.r.y + 19 + Math.sin(w.rel) * 14;
        s.r.setArmPose('wind', w.power, w.rel);
        if (pull && t > 38) {
          e.x += Math.max(-2.4, (92 - e.x) * 0.06); e.y += (66 - e.y) * 0.03;
          daze(e, 1, Math.sin(t * 0.13) * 0.4);
        } else if (push && t > 162) {
          s.push = Math.min(6, s.push + 0.22); e.x += s.push; e.y -= 0.5;
          daze(e, 1, s.push * 0.5);
        } else if (t >= 122 && t < 170) daze(e, 2, 0.2);
        else { e.flapT += 0.35; e.y += Math.sin(t * 0.12) * 0.35; }
      },
      draw(s, c) {
        if (s.wind.power > 0.02 && window.WindPull.drawBand) window.WindPull.drawBand(c, CAM, s.wind, s.biome, s.t);
      }
    },

    // Junta agua de la orilla y la lanza: el escarabajo queda empapado y mareado
    water: {
      loop: 256,
      start(s) { s.r = ruben(112); s.foe = beetle(272); s.plats = [ground(96)]; s.size = 0; s.shot = null; },
      step(s, t) {
        const e = s.foe, hold = t >= 26 && t < 122;
        s.active = hold ? 0 : t >= 122 && t < 160 ? 1 : -1;
        s.aim = t < 142 ? { x: 290, y: 70 } : null;
        s.r.setArmPose('water', hold ? ramp(t, 26, 36) : 1 - ramp(t, 126, 142), -0.06);
        if (hold) s.size = ramp(t, 32, 104);
        if (t === 122) { s.shot = { x: 162, y: 84, vx: 6.4, vy: -0.6 }; s.r.anim.sx = 0.86; }
        if (s.shot) {
          s.shot.x += s.shot.vx; s.shot.y += s.shot.vy; s.shot.vy += 0.09;
          if (s.shot.x > e.x) { splash(s, e.x + 12, 88, 14, 3.4); s.shot = null; s.hit = t; e.sx = 1.35; }
        }
        if (s.hit) { e.x += 1.6 * (1 - ramp(t, s.hit, s.hit + 20)); daze(e, 2, 0); }
        else e.x -= t < 122 ? 0.06 : 0;
        e.vsx = ((e.vsx || 0) + (1 - e.sx) * 0.3) * 0.7; e.sx += e.vsx;
        if (!s.hit) e.animT += 0.12;
      },
      back(s, c) { drawPool(c, s.t, 102); },
      draw(s, c) {
        const WC = window.WaterCore, WP = window.WaterControl;
        if (!WC) return;
        if (s.active === 0 && s.size > 0.02) {
          const r = 5 + 10 * s.size, x = 147 + r, y = 84;
          if (WP && WP.drawStream) WP.drawStream(c, 74, FLOOR + 5, x, y, r, s.t);
          WC.drawOrb(c, x, y, r, s.t, 0, 0);
        }
        if (s.shot) WC.drawOrb(c, s.shot.x, s.shot.y, 15, s.t, s.shot.vx, s.shot.vy);
      }
    },

    // La esfera pasa por arriba del muro y revienta sobre el escarabajo
    'water-guide': {
      loop: 270,
      start(s) {
        s.r = ruben(112); s.foe = beetle(284);
        s.plats = [ground(96), { x: 200, y: 54, w: 30, h: 60, type: 'ruins' }];
        s.orb = null;
      },
      step(s, t) {
        const e = s.foe;
        s.active = t >= 26 && t < 56 ? 0 : t >= 56 && t < 172 ? 1 : t >= 172 && t < 204 ? 2 : -1;
        s.r.setArmPose('water', ramp(t, 26, 38) - ramp(t, 176, 196), -0.5);
        s.dirs = '';
        if (t >= 26 && t < 172) {
          const k = ramp(t, 56, 170), u = k * k * (3 - 2 * k), v = 1 - u;
          const x = v * v * 160 + 2 * v * u * 214 + u * u * 298, y = v * v * 74 - 2 * v * u * 26 + u * u * 84;
          const o = s.orb || { x, y };
          s.orb = { x, y, vx: x - o.x, vy: y - o.y, r: 15 * ramp(t, 26, 44) };
          if (s.active === 1) s.dirs = (s.orb.vy < -0.25 ? 'u' : s.orb.vy > 0.25 ? 'd' : '') + (s.orb.vx > 0.25 ? 'r' : '');
        }
        if (t === 172) { splash(s, s.orb.x, 86, 20, 4); s.orb = null; e.sx = 1.4; }
        if (t >= 172) { e.x += 1.2 * (1 - ramp(t, 172, 190)); daze(e, 2, 0); } else e.animT += 0.1;
        e.vsx = ((e.vsx || 0) + (1 - e.sx) * 0.3) * 0.7; e.sx += e.vsx;
      },
      back(s, c) { drawPool(c, s.t, 102); },
      draw(s, c) {
        if (s.orb && window.WaterCore) window.WaterCore.drawOrb(c, s.orb.x, s.orb.y, s.orb.r, s.t, s.orb.vx, s.orb.vy);
      }
    },

    // Un pilar lanza al escarabajo; otro, bajo los pies, sube a Ruben a la cornisa
    earth: {
      loop: 286,
      start(s) {
        s.r = ruben(40); s.foe = beetle(258);
        s.plats = [ground(), { x: 86, y: 51, w: 78, h: 20, type: 'ruins' }];
        s.a = pillar(247); s.b = pillar(24);
      },
      step(s, t) {
        const e = s.foe, r = s.r;
        s.active = (t >= 40 && t < 74) || (t >= 148 && t < 182) ? 0 : -1;
        s.aim = t < 62 ? { x: 275, y: 62 } : t >= 104 && t < 156 ? { x: 52, y: 44 } : null;
        if (t === 40) { s.a.state = 1; s.a.target = 42; }
        if (t === 122) s.a.state = 3;
        if (t === 148) { s.b.state = 1; s.b.target = 54; r.anim.sy = 0.76; }
        movePillar(s.a); movePillar(s.b);
        r.setArmPose('earth', Math.max(ramp(t, 36, 40) - ramp(t, 52, 66), ramp(t, 144, 148) - ramp(t, 158, 170)), 0.7);
        // El escarabajo sale volando, patas arriba
        if (t === 42) { e.alive = false; e.dyingTimer = e.DYING_FRAMES; s.vy = -5.2; }
        if (!e.alive && e.dyingTimer > 0) { e.x += 1.5; e.y += s.vy; s.vy += 0.26; if (t % 2) e.dyingTimer--; }
        else e.animT += 0.12;
        if (s.b.state) r.y = Math.min(r.y, s.b.y - r.height);
        r.vx = t >= 184 && t < 224 ? 2 : r.vx * 0.7;
        r.x += r.vx;
      },
      back(s, c) {
        const EP = window.EarthPower;
        if (EP && EP.drawPillar) for (const p of [s.a, s.b]) if (p.state) EP.drawPillar(c, p, CAM);
      },
      draw() {}
    },

    // Se tira de una piedra, abre la bufanda y pasa planeando sobre el escarabajo
    glide: {
      loop: 250,
      start(s) {
        s.r = ruben(20); s.r.y = 69 - 38; s.foe = beetle(136); s.vy = 0; s.open = 0;
        s.plats = [ground(), { x: -20, y: 69, w: 92, h: 20, type: 'ruins' }];
      },
      step(s, t) {
        const r = s.r, floor = r.x + 12 < 74 ? 69 : FLOOR;
        const air = r.y + 38 < floor - 0.5;
        const hold = air && t > 50;
        s.active = hold ? 0 : -1;
        s.open += ((hold ? 1 : 0) - s.open) * 0.2;
        r.vx = t > 24 && t < 200 ? (air ? 2.1 : 1.8) : r.vx * 0.7;
        r.x += r.vx;
        s.vy = air ? (hold ? (r.x < 160 ? 0.2 : 0.7) : s.vy + 0.1) : 0;
        r.y = Math.min(floor - 38, r.y + s.vy);
        r.vy = s.vy; r.isGrounded = !air;
        s.foe.animT += 0.12; s.foe.x -= 0.15;
      },
      draw(s, c) { if (window.WindGlide) window.WindGlide.drawSail(c, s.r, CAM, s.open, s.t); }
    }
  };

  // ---------------- escena en marcha ----------------
  // Figuras con el mismo acabado de sprite que en el juego
  function figure(c, e, m) {
    const PA = window.PixelArt;
    if (!PA || !PA.enabled) { e.render(c, CAM); return; }
    const dx = PA.snap(e.x) - e.x, dy = PA.snap(e.y) - e.y;
    PA.sprite(c, e.x + dx - m, e.y + dy - m, e.width + m * 2, e.height + m * 2, (k) => {
      k.save(); k.translate(dx, dy);
      try { e.render(k, CAM); } finally { k.restore(); }
    });
  }

  function create(id) {
    const D = DEMOS[id];
    if (!D) return null;
    const g = window.gameInstance;
    const room = g && g.world && g.world.getCurrentRoom();
    const biome = (room && World.BIOMES[room.biome] && room.biome) || 'pradera';
    const s = { biome, t: 0, active: -1, dirs: '' };
    function restart() {
      s.t = 0; s.active = -1; s.dirs = ''; s.aim = null; s.hit = 0; s.drops = [];
      D.start(s);
    }
    restart();
    return {
      get active() { return s.active; },
      get dirs() { return s.dirs; },
      step() {
        if (++s.t >= D.loop) restart();
        D.step(s, s.t);
        s.r.stepWalkCycle(); s.r.updateAnimation(s.r.vx > 0.4 ? 1 : 0); s.r.updateCapePhysics();
        for (const d of s.drops) { d.x += d.vx; d.y += d.vy; d.vy += 0.22; d.t--; }
        s.drops = s.drops.filter((d) => d.t > 0 && d.y < FLOOR);
      },
      draw(c) {
        // Fondo tranquilo: cielo parejo y una loma lejana
        c.fillStyle = '#8aaec2'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#7391ab';
        c.beginPath(); c.ellipse(90, 128, 170, 52, 0, 0, Math.PI * 2); c.ellipse(300, 130, 130, 40, 0, 0, Math.PI * 2); c.fill();
        const B = World.BIOMES[s.biome];
        if (D.back && id !== 'earth') D.back(s, c);
        for (const p of s.plats) window.TerrainArt.drawPlatform(c, p, p.x, p.y, s.biome, B);
        if (D.back && id === 'earth') D.back(s, c);
        figure(c, s.foe, 42);
        figure(c, s.r, 60);
        D.draw(s, c);
        for (const d of s.drops) {
          c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          c.fillStyle = '#8fd6ee'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1; c.stroke();
        }
        if (s.aim) drawAim(c, s.aim.x, s.aim.y, s.t);
        // La escena se repite: entra y sale con un fundido corto
        const f = 1 - Math.min(ramp(s.t, 0, FADE), 1 - ramp(s.t, D.loop - FADE, D.loop));
        if (f > 0) { c.globalAlpha = f; c.fillStyle = '#f6e7c4'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      }
    };
  }

  window.PowerDemos = { W, H, create };
})();
