/**
 * Probador del Diario - Ruben: En Busca de Angelo (Claude)
 *
 * La escena de la pestaña OBJETOS: Ruben de cuerpo entero (el mismo dibujo del juego, con su
 * ropa) probando el objeto elegido ANTES de equiparlo.
 *   arma                → la empuña y tira tajos a la velocidad real que tendría
 *   daño / alcance / ritmo → tajos con el arma puesta
 *   velocidad           → corre en el lugar
 *   defensa             → le tiran piedritas y rebotan
 *   lo que no se equipa → lo levanta sobre la cabeza
 *
 * API: GearStage.create(drawIcon) → { canvas, show(vista), cheer(), start(sigue), stop() }
 *   vista = { item, weapon, act: 'swing' | 'run' | 'guard' | 'lift' | 'idle', cooldown }
 *   sigue() → false corta el bucle (Diario cerrado u otra pestaña)
 */
(function () {
  'use strict';

  const W = 104, H = 98;           // medidas del juego; en pantalla se agranda (css .gear-stage)
  const FLOOR = 84, HOME = 32;     // HOME = x de Ruben: a la derecha entra el tajo más largo
  const CAM = Object.freeze({ x: 0, y: 0 });
  const INK = '#3a2416';
  const STARS = [[8, 10], [20, 28], [62, 8], [84, 22], [94, 46], [90, 6]];
  const REST = 34;                 // pausa entre tandas de tajos
  const pixel = () => !!(window.PixelArt && window.PixelArt.enabled);

  function create(drawIcon) {
    const canvas = document.createElement('canvas');
    canvas.className = 'gear-stage';
    canvas.setAttribute('aria-hidden', 'true');

    const r = new Player(HOME, FLOOR - 38);
    r.isGrounded = true;
    r.gear = { weapon: null, outfit: null };
    for (let i = 0; i < 20; i++) r.updateCapePhysics();

    let view = { item: null, weapon: null, act: 'idle', cooldown: 18 };
    let t = 0, wait = 0, swings = 0, lift = 0, run = 0;
    let pebble = null, block = 0, sparks = [];
    let raf = 0, openedAt = 0, steps = 0;
    // Siempre el mismo objeto: TerrainArt guarda el suelo pintado por plataforma
    const ground = { x: -40, y: FLOOR, w: W + 280, h: 40, type: 'ground' };

    function swing() {
      r.isAttacking = true;
      r.attackTimer = r.attackDuration;
      r.anim.swingDir *= -1;
      r.anim.lunge = 1;
      r.anim.sx = 1.12; r.anim.vsx = 0;
    }

    function step() {
      t++;
      const act = view.act;
      if (r.isAttacking && --r.attackTimer <= 0) r.isAttacking = false;
      if (wait > 0) wait--;
      if (act === 'swing' && !wait && !r.isAttacking) {
        swing();
        // Tres tajos seguidos al ritmo verdadero y un respiro
        swings = (swings + 1) % 3;
        wait = Math.max(view.cooldown, r.attackDuration) + (swings ? 0 : REST);
      }
      // Hasta 2.4: más rápido levantaría polvo en la sala del juego (updateAnimation)
      run += ((act === 'run' ? 2.4 : 0) - run) * 0.15;
      r.vx = Math.abs(run) < 0.05 ? 0 : run;
      lift += ((act === 'lift' ? 1 : 0) - lift) * 0.2;
      r.carriedItem = act === 'lift' ? view : null;   // solo la pose: el brazo sube

      if (act === 'guard') {
        if (!pebble && !wait) pebble = { x: W + 6, y: 60, vx: -2.6, vy: -0.5, hit: false };
      } else pebble = null;
      if (pebble) {
        pebble.x += pebble.vx; pebble.y += pebble.vy;
        pebble.vy += pebble.hit ? 0.22 : 0.018;
        if (!pebble.hit && pebble.x < HOME + 38) {
          pebble.hit = true; pebble.vx = 1.9; pebble.vy = -2.2;
          block = 14; r.anim.sx = 0.86;
          burst(pebble.x, pebble.y, 5, '#fff2d0');
        }
        if (pebble.y > FLOOR - 2) { pebble = null; wait = 40; }
      }
      if (block > 0) block--;

      for (const s of sparks) { s.x += s.vx; s.y += s.vy; s.vy += 0.05; s.t--; }
      sparks = sparks.filter((s) => s.t > 0);

      r.stepWalkCycle(); r.updateAnimation(r.vx ? 1 : 0); r.updateCapePhysics();
    }

    function burst(x, y, n, color) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3;
        sparks.push({ x, y, vx: Math.cos(a) * 1.5, vy: Math.sin(a) * 1.5 - 0.5, t: 16 + (i % 3) * 4, color });
      }
    }

    // Figura con el mismo acabado de sprite que en el juego
    function figure(c, x, y, w, h, paint) {
      if (pixel()) window.PixelArt.sprite(c, x, y, w, h, paint); else paint(c);
    }

    function draw(c) {
      // Noche en planos lisos: Ruben y el tajo se despegan del fondo
      c.fillStyle = '#2f2c51'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#404869'; c.beginPath(); c.arc(HOME + 14, 54, 38, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffefaf'; for (const [x, y] of STARS) c.fillRect(x, y, 2, 2);
      c.fillStyle = '#272557';
      c.beginPath(); c.ellipse(8, 94, 40, 24, 0, 0, Math.PI * 2); c.ellipse(96, 96, 46, 21, 0, 0, Math.PI * 2); c.fill();
      const g = window.gameInstance, room = g && g.world && g.world.getCurrentRoom();
      const biome = room && World.BIOMES[room.biome] ? room.biome : 'pradera';
      const scroll = run > 0.05 ? (t * run) % 200 : 0;
      window.TerrainArt.drawPlatform(c, ground, ground.x - scroll, FLOOR, biome, World.BIOMES[biome]);

      figure(c, r.x - 50, r.y - 50, r.width + 100, r.height + 100, (k) => r.render(k, CAM));

      if (lift > 0.05 && view.item) {
        const y = r.y - 9 - 5 * lift + Math.sin(t * 0.07) * 1.5;
        figure(c, r.x + 12 - 18, y - 18, 36, 36, (k) => drawIcon(k, view.item, r.x + 12, y, 24 * lift));
      }
      if (pebble) figure(c, pebble.x - 8, pebble.y - 8, 16, 16, (k) => {
        k.fillStyle = '#9d9483'; k.strokeStyle = INK; k.lineWidth = 1.4;
        k.beginPath(); k.arc(pebble.x, pebble.y, 3.4, 0, Math.PI * 2); k.fill(); k.stroke();
      });
      if (block > 0) {
        c.strokeStyle = block > 7 ? '#fffaf0' : '#8fdcf5'; c.lineWidth = 3;
        c.beginPath(); c.arc(r.x + 12, r.y + 19, 25, -0.95, 0.95); c.stroke();
      }
      for (const s of sparks) { c.fillStyle = s.color; const z = s.t > 9 ? 3 : 2; c.fillRect(s.x - z / 2, s.y - z / 2, z, z); }
    }

    function paint() {
      const px = pixel();
      const k = px ? 1 : Math.min(6, 3 * Math.max(1, Math.round(window.devicePixelRatio || 1)));
      if (canvas.width !== W * k) { canvas.width = W * k; canvas.height = H * k; }
      const c = canvas.getContext('2d', { willReadFrequently: true });
      c.setTransform(k, 0, 0, k, 0, 0);
      draw(c);
      if (px) window.PixelArt.pixelate(canvas, window.PixelArt.CELL);
    }

    return {
      canvas,
      show(next) {
        const same = view.item === next.item;
        view = next;
        const me = window.gameInstance && window.gameInstance.player;
        if (me) { r.palette = me.palette; r.gear.outfit = me.gear ? me.gear.outfit : null; }
        r.gear.weapon = next.weapon;
        if (same) return;
        // Objeto nuevo: arranca de cero, con un saltito para que se note el cambio
        r.isAttacking = false; pebble = null; block = 0; lift = 0; swings = 0;
        wait = 14;
        r.anim.sy = 0.86; r.anim.vsy = 0;
      },
      // Festejo al equipar: destello blanco, estirón y chispas
      cheer() {
        r.anim.hurtFlash = 9; r.anim.sy = 1.22; r.anim.vsy = 0;
        burst(r.x + 12, r.y + 16, 12, '#ffd34d');
        wait = 22;
      },
      // 60 pasos por segundo sin importar la frecuencia de la pantalla
      start(keepGoing) {
        if (raf) return;
        openedAt = performance.now(); steps = 0;
        const loop = () => {
          if (!keepGoing()) { raf = 0; return; }
          raf = requestAnimationFrame(loop);
          const due = Math.floor((performance.now() - openedAt) * 0.06) - steps;
          if (due < 1) return;
          steps += due;
          try {
            for (let i = Math.min(due, 5); i > 0; i--) step();
            paint();
          } catch (e) { cancelAnimationFrame(raf); raf = 0; console.error('[Probador]', e); }
        };
        step(); paint();
        raf = requestAnimationFrame(loop);
      },
      stop() { cancelAnimationFrame(raf); raf = 0; }
    };
  }

  window.GearStage = { create };
})();
