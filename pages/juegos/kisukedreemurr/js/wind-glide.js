/**
 * Planeo y el Maestro del Viento - Ruben: En Busca de Angelo (Claude)
 *
 * Tobías, el pastor de la Hondonada (sala 11), es el Maestro del Viento. Enseña a PLANEAR, y
 * solo si Ruben ya mueve el aire (la carta azul de la sala 1): en el aire, volver a apretar
 * SALTAR y mantenerlo. Ruben abre la bufanda como una vela y baja despacio.
 *   - Hay que apretar de nuevo en el aire: mantener el primer salto no planea (así el salto
 *     alto de siempre se siente igual).
 *   - Gasta energía elemental despacio (stamina.js lee isGliding()). Sin energía, cae.
 *   - En una corriente de aire (room.updrafts, js/power-paths.js) la vela sube en vez de bajar.
 *   - Un golpe, el agua, tocar el piso o soltar el botón lo cortan.
 *
 * La maestría se da con `teaches: 'air'` vía window.ElementTeachers (npcs.js). Tarjeta en
 * element-card.js, escena en power-demos.js y recuerdo en memories.js (id 'glide').
 * Guardado: Progress 'viento' { glide, boss } (boss lo escribe boss-terron.js).
 * Hooks: onAction · onBeforeUpdate · onAfterPlayerUpdate · onBeforeRoomLoad · onRoomLoad ·
 *        onRestartGame · onRenderWorld (ver MAPA.md).
 * API: window.WindGlide.isLearned() · .learn(g) · .isGliding() · .drawSail(ctx, jugador, cam, abierta, t)
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const FALL = 1.7;             // velocidad de caída planeando (px por cuadro)
  const LIFT = 5;               // velocidad de subida en una corriente
  const NAME = 'Tobías, Maestro del Viento';

  const st = { on: false, lifted: false, armed: false, open: 0, t: 0 };
  const readSave = () => Object.assign({ glide: false, boss: false }, window.Progress.read('viento'));
  let learned = !!readSave().glide;

  const isLearned = () => learned;
  const windKnown = () => !!(window.WindPull && window.WindPull.isUnlocked());

  function learn(g) {
    if (learned) return;
    learned = true;
    const s = readSave();
    s.glide = true;
    window.Progress.write('viento', s);
    nameMaster(g);
    if (window.soundManager && window.soundManager.playUnlockAbility) window.soundManager.playUnlockAbility();
    // El aviso lo da la tarjeta; en el multijugador, que no se pausa, esta línea
    if (g && g.showNotification && !(window.ElementCard && window.ElementCard.announces())) g.showNotification('✦ Ruben aprendió a planear: en el aire, mantené SALTAR');
  }

  // Ya se sabe quién es: cambia su nombre en los diálogos
  function nameMaster(g) {
    const room = learned && g && g.world && g.world.getCurrentRoom();
    for (const n of (room && room.npcs) || []) if (n.teaches === 'air') n.name = NAME;
  }

  window.ElementTeachers = window.ElementTeachers || {};
  window.ElementTeachers.air = {
    isLearned,
    learn,
    blockedText: () => (windKnown() ? null
      : 'El aire todavía no te conoce, muchacho. Tu hermano dejó una carta azul en el Portón Norte: léela y vuelve a verme.')
  };

  // ---------------- planeo ----------------
  function canGlide(g) {
    const p = g.player;
    if (!learned || p.dead || p.isGrounded || (p.anim && p.anim.hurtFlash > 0)) return false;
    if (window.WaterControl && window.WaterControl.getState().swimming) return false;
    return !window.Stamina || window.Stamina.canUse();
  }

  function swoosh() {
    if (window.SoundKit) window.SoundKit.noiseHit('pink', { type: 'bandpass', freq: 500, freqTo: 1300, sweep: 0.25, Q: 0.8, peak: 0.12, attack: 0.06, release: 0.4, stopAt: 0.5, randomStart: true });
  }

  function afterPlayer(g) {
    const p = g.player;
    if (p.isGrounded || !st.armed || !p.isJumpHeld(g.keys, g.controlsManager)) st.armed = false;
    const was = st.on;
    const up = st.armed && window.PowerPaths ? window.PowerPaths.updraftAt(p) : null;
    // Al salir por arriba de una corriente sigue subiendo un poco con la vela abierta
    if (up) st.lifted = true; else if (p.vy > 0 || !st.armed) st.lifted = false;
    st.on = st.armed && (p.vy > 0 || st.lifted) && canGlide(g);
    if (!st.on) return;
    if (!was) swoosh();
    if (up) {
      p.vy = Math.max(Math.min(p.vy, -LIFT - p.gravity), p.vy - 1.5);
      p.jumpHolding = false;
      return;
    }
    // La vela frena de a poco: se siente el tirón, no un tope seco. player.js suma la gravedad
    // antes de mover, así que se descuenta acá.
    p.vy = Math.min(p.vy, Math.max(FALL - p.gravity, p.vy - 1.2));
    if (st.t % 9 === 0 && window.particleSystem) window.particleSystem.createDust(p.x + p.width / 2 + (Math.random() - 0.5) * 34, p.y + p.height + 6, 1, '#fffaf0');
  }

  // Bufanda abierta como una vela sobre la cabeza, tomada con las dos manos
  function drawSail(ctx, p, cam, open, t) {
    if (open < 0.05) return;
    const x = p.x + p.width / 2 - cam.x, y = p.y - cam.y;
    const col = (p.palette && p.palette.scarf) || '#d9a634';
    const w = 34 * open, h = 17 * open, fl = Math.sin(t * 0.3) * 2 * open;
    const top = y - 12 - h;
    const paint = (c) => {
      c.save();
      c.lineJoin = 'round'; c.lineCap = 'round';
      // Brazos en alto
      for (const s of [-1, 1]) {
        c.strokeStyle = OUT; c.lineWidth = 6;
        c.beginPath(); c.moveTo(x + s * 6, y + 18); c.lineTo(x + s * (9 + w * 0.42), y - 4); c.stroke();
        c.strokeStyle = '#f0c49a'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x + s * 6, y + 18); c.lineTo(x + s * (9 + w * 0.42), y - 4); c.stroke();
      }
      c.fillStyle = col; c.strokeStyle = OUT; c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(x - w, y - 5 + fl);
      c.quadraticCurveTo(x - w * 0.8, top, x, top - 3);
      c.quadraticCurveTo(x + w * 0.8, top, x + w, y - 5 - fl);
      c.quadraticCurveTo(x + w * 0.45, y - 17, x, y - 15);
      c.quadraticCurveTo(x - w * 0.45, y - 17, x - w, y - 5 + fl);
      c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#fff2d0'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x - w * 0.55, top + 8); c.quadraticCurveTo(x - w * 0.2, top + 2, x + w * 0.1, top + 2); c.stroke();
      c.restore();
    };
    if (window.PixelArt) window.PixelArt.sprite(ctx, x - 48, y - 48, 96, 78, paint); else paint(ctx);
  }

  // Hojas que giran alrededor de Tobías: el viento anda siempre cerca suyo
  function drawLeaves(ctx, n, cam, t) {
    const PA = window.PixelArt, snap = PA && PA.enabled ? PA.snap : (v) => v;
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const a = t * 0.022 + i * 1.257;
      if (Math.sin(a) < -0.25) continue;                 // las de atrás quedan tapadas
      const x = snap(n.x - cam.x + Math.cos(a) * 34), y = snap(n.y - cam.y - 34 + Math.sin(a) * 9 + Math.sin(t * 0.03 + i) * 12);
      ctx.fillStyle = ['#a5b84d', '#e0b84a', '#c98a3a'][i % 3];
      const flat = Math.cos(a * 3 + i) > 0;
      ctx.fillRect(x, y, flat ? 6 : 3, flat ? 3 : 6);
    }
    ctx.restore();
  }

  function stop() { st.on = false; st.lifted = false; st.armed = false; st.open = 0; }

  function install(game) {
    const H = window.GameHooks;
    // Apretar SALTAR en el aire arma el planeo (no consume la acción: el salto en espera sigue)
    H.onAction.push((g, action) => {
      if (action === 'jump' && learned && !g.player.isGrounded && g.player.coyoteTime <= 0) st.armed = true;
      return false;
    });
    H.onBeforeUpdate.push((g, running) => {
      if (!running) return;
      st.t++;
      st.open += ((st.on ? 1 : 0) - st.open) * 0.25;
    });
    H.onAfterPlayerUpdate.push((g) => afterPlayer(g));
    H.onBeforeRoomLoad.push(stop);
    H.onRoomLoad.push((g) => nameMaster(g));
    H.onRestartGame.push(() => { learned = false; stop(); });
    H.onRenderWorld.push((g, ctx, cam) => drawSail(ctx, g.player, cam, g.player.dead ? 0 : st.open, st.t));
    window.AnimationRegistry.registerLayer('world', 'wind-master', {
      order: 51,
      after(world, ctx, cam) {
        const room = game.world.getCurrentRoom();
        for (const n of (room && room.npcs) || []) if (n.teaches === 'air') drawLeaves(ctx, n, cam, st.t);
      }
    });
  }

  window.WindGlide = { isLearned, learn: (g) => learn(g || window.gameInstance), isGliding: () => st.on, drawSail };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Planeo] no se pudo iniciar:', e); }
  });
})();
