/**
 * Personajes no jugables (NPC) - Ruben: En Busca de Angelo (Claude)
 *
 * Una sala declara sus NPC con `npcs: [{ id, name, x, y, facing, lines: [...], farewell }]`
 * (x = centro, y = altura de los pies). Al acercarse aparece una burbuja con la tecla de
 * Interactuar; cada pulsación muestra la siguiente línea en el cuadro de diálogo de siempre.
 * Al terminar dice la despedida, y el toque siguiente cierra. Alejarse también cierra; si quedaba
 * una línea a medio leer, al volver a hablarle la repite.
 *
 * Dibujos: Maestro del Agua (look: 'water-master', enseña con teaches: 'water') y el
 * viejo pastor (por defecto). Otro archivo puede sumar un dibujo con
 * `window.NPCLooks[look] = (ctx, n, cam, t, hablando, mira, bocaAbierta) => {...}` (ej. quarry.js:
 * 'stonecutter'). Decorados en props.js, notas en notes.js, brisa en ambience.js.
 * Los dos reaccionan al agua y al viento de Ruben: el estado lo calcula npc-reactions.js y
 * lo deja en `npc.fx` (brazos, pelo, ojos); acá solo se dibuja.
 * Hooks: onAction · onKeepDialog · onBeforeUpdate · onBeforeRoomLoad (ver MAPA.md); dibuja en
 * la capa world de AnimationRegistry (orden 50, detrás de Ruben). Sin basura por cuadro.
 *
 * API: window.NPCs.getNear() → NPC cercano o null · window.NPCs.drawBubble(ctx, texto, x, y)
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const TALK_DIST_X = 52;
  const TALK_DIST_Y = 56;
  const state = { near: null, talkT: 0, t: 0, more: false };   // more: el toque siguiente trae algo más
  // Reacciones al agua y al viento (npc-reactions.js escribe npc.fx; sin él, en reposo)
  const NO_FX = {
    wind: 0, flut: 0, squint: 0, startle: 0, wet: 0, phase: '', eyes: '',
    arms: 0, h1x: 17, h1y: -27, h2x: -8, h2y: -24, flinch: 0, shake: 0, lean: 0, face: 0
  };
  const lerp = (a, b, k) => a + (b - a) * k;

  function roomNpcs(g) {
    const room = g.world && g.world.getCurrentRoom();
    return (room && room.npcs) || null;
  }

  function findNear(g) {
    const list = roomNpcs(g);
    if (!list || g.player.dead) return null;
    const px = g.player.x + g.player.width / 2;
    const py = g.player.y + g.player.height / 2;
    for (const n of list) {
      if (Math.abs(px - n.x) < TALK_DIST_X && Math.abs(py - (n.y - 22)) < TALK_DIST_Y) return n;
    }
    // Con quien ya se está hablando, un paso no corta la charla: hay que alejarse de verdad
    const n = g.activeNote;
    if (n && list.includes(n) && g.constructor.stillReading(px - n.x, py - (n.y - 22))) return n;
    return null;
  }

  // Despedida según el avance. Maestro del Agua: campanas de la laguna → pide mejorar la
  // habilidad → (mejorada) explica la esfera guiada → (campana del techo) despedida final.
  // Mejorada pero con campanas de la laguna sin tocar: manda primero a esas.
  function farewellText(n, room) {
    const WC = window.WaterControl;
    if (n.teaches === 'water' && WC) {
      if (room && room.waterBellsDone && n.farewellDone) return n.farewellDone;
      if (WC.isUpgraded && WC.isUpgraded()) {
        const lakePending = room && room.waterBells && !room.waterLakeBellsDone;
        if (lakePending && n.farewellUpgradedLake) return n.farewellUpgradedLake;
        if (n.farewellUpgraded) return n.farewellUpgraded;
      }
      if (room && room.waterLakeBellsDone && n.farewellLake) return n.farewellLake;
    } else if (n.farewellDone && room && room.waterBellsDone) {
      return n.farewellDone;
    }
    return n.farewell || n.lines[n.lines.length - 1];
  }

  const sells = (n) => !!(n.shop && n.lineIdx >= n.lines.length && window.MasterShop);

  function talk(g, n) {
    // Recién enseñó un poder: el toque siguiente muestra su tarjeta, no la despedida
    const open = g.activeNote === n;
    if (open && window.ElementCard && window.ElementCard.takeOver(g)) return;
    // Ya dijo todo: el toque cierra
    if (open && !state.more) { g.activeNote = null; g.hideDialog(); return; }
    if (n.lineIdx === undefined) n.lineIdx = 0;
    // Ruben se fue en medio de la charla: retoma la línea que quedó sin pasar
    if (!open && n.lineIdx > 0 && n.lineIdx < n.lines.length) n.lineIdx--;
    // Vendedor (shop: true): después de sus líneas abre la tienda (js/master-shop.js)
    if (sells(n)) { window.MasterShop.open(g); return; }
    // Si ya enseñó su habilidad (de otra partida guardada), salta directo a la despedida
    if (n.teaches === 'water' && window.WaterControl && window.WaterControl.isLearned() && n.lineIdx === 0) {
      n.lineIdx = n.lines.length;
    }
    // Otros maestros: window.ElementTeachers[teaches] = { isLearned(), learn(g), blockedText?(g), farewellText?(g, n) }
    const T = n.teaches && n.teaches !== 'water' && window.ElementTeachers ? window.ElementTeachers[n.teaches] : null;
    if (T && T.isLearned() && n.lineIdx === 0) n.lineIdx = n.lines.length;
    const blocked = T && T.blockedText ? T.blockedText(g) : null;
    if (blocked) {
      g.activeNote = n;
      g.showDialog(n.name, blocked, true);
      state.more = false;
      state.talkT = 70;
      return;
    }
    // Tras sus líneas, la despedida (los maestros ya no suben estadísticas: solo los objetos)
    const bye = () => (T && T.farewellText && T.farewellText(g, n)) || farewellText(n, g.world.getCurrentRoom());
    let text;
    if (n.lineIdx < n.lines.length) {
      text = n.lines[n.lineIdx];
      n.lineIdx++;
      state.more = n.lineIdx < n.lines.length || sells(n) || !!n.teaches || bye() !== text;
    } else {
      text = bye();
      state.more = false;
    }
    g.activeNote = n;
    g.showDialog(n.name, text, true, state.more);
    state.talkT = 70; // cuadros moviendo la boca
    // Al terminar sus líneas, el maestro enseña su habilidad
    if (n.lineIdx >= n.lines.length && n.teaches === 'water' && window.WaterControl) {
      window.WaterControl.learn(g);
    }
    if (T && n.lineIdx >= n.lines.length && !T.isLearned()) T.learn(g);
  }

  // ---------------- piezas compartidas por los dos dibujos ----------------
  // Respiración + saltito al hablar + reacciones (encogerse por el chapuzón, sacudirse),
  // todo escalado desde los pies.
  function bodyTransform(ctx, x, fy, breathe, bob, fx) {
    ctx.translate(x + fx.shake, fy);
    ctx.scale((1 - breathe * 0.5) * (1 + fx.flinch * 0.1), (1 + breathe) * (1 - fx.flinch * 0.13));
    ctx.translate(-x, -fy - bob);
  }
  // Un ojo. modo: '' (abierto), 'blink', 'calm' (cerrado sereno), 'shut' (apretado),
  // 'happy' (arco sonriente), 'wide' (sorprendido). squint 0..1 lo entrecierra (viento de
  // cara); look desplaza la pupila. side = -1 / 1 (para que los apretados miren a la nariz).
  function drawEye(ctx, ex, ey, r, mode, squint, look, side) {
    if (window.PixelArt && window.PixelArt.eyes(ctx, ex, ey, mode === 'wide' ? 'wide' : (mode || squint > 0.5 ? 'shut' : 'dot'))) return;
    ctx.strokeStyle = OUT; ctx.fillStyle = OUT; ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (mode === 'blink') {
      ctx.moveTo(ex - 1.6, ey); ctx.lineTo(ex + 1.6, ey); ctx.stroke();
    } else if (mode === 'calm') {
      ctx.arc(ex, ey - 0.8, 1.9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    } else if (mode === 'happy') {
      ctx.arc(ex, ey + 1, 1.9, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    } else if (mode === 'shut') {
      ctx.moveTo(ex + side * 1.9, ey - 1.7); ctx.lineTo(ex - side * 1.3, ey); ctx.lineTo(ex + side * 1.9, ey + 1.7); ctx.stroke();
    } else if (mode === 'wide') {
      ctx.fillStyle = '#fffaf0'; ctx.lineWidth = 1;
      ctx.arc(ex, ey, r + 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(ex + look * 0.6, ey, r * 0.85, 0, Math.PI * 2); ctx.fill();
    } else if (squint > 0.75) {
      // Casi cerrado: una rendija apenas curvada
      ctx.moveTo(ex - 1.9, ey - 0.3); ctx.quadraticCurveTo(ex, ey + 0.9, ex + 1.9, ey - 0.3); ctx.stroke();
    } else {
      ctx.ellipse(ex + look, ey, r, r * (1 - squint * 0.72), 0, 0, Math.PI * 2); ctx.fill();
      if (squint > 0.2) {   // párpado que baja
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(ex - 2.1, ey - r * (1 - squint)); ctx.lineTo(ex + 2.1, ey - r * (1 - squint)); ctx.stroke();
      }
    }
    ctx.lineWidth = 2;
  }
  function eyeMode(fx, blink) { return fx.eyes || (fx.startle > 0 ? 'wide' : (blink ? 'blink' : '')); }

  // ---------------- dibujo (Maestro del Agua, estilo años 50) ----------------
  // Anciano de túnica turquesa con olas en el ruedo, cabeza calva, cejas y bigote blancos
  // largos que flotan, y un orbe de agua que gira sobre su palma con gotitas en órbita.
  function drawWaterMaster(ctx, n, cam, t, talking, lookDir) {
    const x = n.x - cam.x, fy = n.y - cam.y;
    const f = lookDir;
    const breathe = Math.sin(t * 0.04) * 0.025;
    const bob = talking ? Math.abs(Math.sin(t * 0.35)) * 1.5 : 0;
    const fx = n.fx || NO_FX;
    const w = fx.wind, fl = fx.flut, aw = Math.abs(w);
    // Con viento parpadea más seguido
    const blink = (t % (aw > 0.15 ? 70 : 240)) < 7;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Sombra
    ctx.fillStyle = 'rgba(40, 22, 10, 0.22)';
    ctx.beginPath(); ctx.ellipse(x, fy + 1, 17, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;
    // bend (0..1): se agacha a dejar una maceta (lo controla water.js en la escena final)
    const bend = n.bend || 0;
    bodyTransform(ctx, x, fy, breathe, bob, fx);

    // Sandalias (no se inclinan con el cuerpo)
    ctx.fillStyle = '#8a5a35';
    ctx.beginPath(); ctx.ellipse(x - 6, fy - 2.5, 6, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + 6, fy - 2.5, 6, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // El cuerpo se inclina hacia adelante desde los pies
    // (fx.lean: se echa atrás para tomar impulso y adelante al lanzar el agua)
    if (bend > 0 || fx.lean) {
      ctx.translate(x, fy - 4);
      ctx.rotate(f * (0.42 * bend + fx.lean));
      ctx.translate(-x, -(fy - 4));
    }
    // Manos: en reposo, la de adelante sostiene el orbe; al reaccionar al agua
    // (fx.arms 0..1) los dos brazos siguen la pose que marca npc-reactions.js
    const A = fx.arms;
    // pray (0..1): antes de conocer a Ruben reza con las palmas juntas frente al pecho,
    // la cabeza gacha y los ojos cerrados (lo calcula render())
    const pray = (n.pray || 0) * (1 - A) * (1 - bend);
    const hx = x + f * lerp(lerp(17, 9, pray), fx.h1x, A), hy = fy + lerp(lerp(-27 + bend * 8, -31, pray), fx.h1y, A);
    if (A > 0.03) {
      // Brazo de atrás (sale de detrás de la túnica)
      const bx = x + f * lerp(-8, fx.h2x, A), by = fy + lerp(-24, fx.h2y, A);
      ctx.strokeStyle = OUT; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x - f * 6, fy - 31); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = '#357a80'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(x - f * 6, fy - 31); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2;
      ctx.fillStyle = '#dcb088';
      ctx.beginPath(); ctx.arc(bx, by - 1, 3.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Túnica larga turquesa (campana)
    ctx.fillStyle = '#3f8a8f';
    ctx.beginPath();
    ctx.moveTo(x - 8, fy - 38);
    ctx.quadraticCurveTo(x - 19, fy - 10, x - 17, fy - 5);
    ctx.lineTo(x + 17, fy - 5);
    ctx.quadraticCurveTo(x + 19, fy - 10, x + 8, fy - 38);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Olas blancas en el ruedo
    ctx.strokeStyle = '#e6f7f5'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const wx = x - 13 + i * 8.5, wy = fy - 9 + Math.sin(t * 0.08 + i) * 0.6;
      ctx.moveTo(wx - 3.5, wy); ctx.quadraticCurveTo(wx, wy - 4, wx + 3.5, wy);
    }
    ctx.stroke();
    // Faja azul oscuro
    ctx.strokeStyle = '#21545e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 12, fy - 22); ctx.lineTo(x + 12, fy - 22); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;

    // Brazo extendido con la palma hacia arriba (al agacharse baja hacia el suelo)
    ctx.strokeStyle = OUT; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x + f * 6, fy - 31); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = '#3f8a8f'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(x + f * 6, fy - 31); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;
    ctx.fillStyle = '#e8bf95';
    if (pray > 0.03) {
      // La otra palma, apoyada contra la de adelante
      ctx.beginPath(); ctx.ellipse(hx - f * 1.5, hy - 1.5, 2.6, 2.6 + 2.2 * pray, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(hx + f * 2 * (1 - A) * (1 - pray), hy - 1 - pray * 0.5, 4 - A * 0.7 - pray * 1.4, 2.6 + A * 0.7 + pray * 2.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Orbe de agua flotando sobre la palma, con gotitas en órbita (lo guarda mientras
    // está ocupado con las macetas o devolviendo el agua que le tiraron)
    if (!n.busy && !fx.phase) {
    const ox = hx + f * 2, oy = hy - 14 + Math.sin(t * 0.06) * 2.5;
    const og = ctx.createRadialGradient(ox - 2, oy - 2, 1, ox, oy, 7.5);
    og.addColorStop(0, 'rgba(240, 253, 255, 0.95)');
    og.addColorStop(1, 'rgba(70, 150, 175, 0.9)');
    ctx.fillStyle = og;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(ox, oy, 7 + Math.sin(t * 0.2) * 0.6, 7 - Math.sin(t * 0.2) * 0.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath(); ctx.ellipse(ox - 2.5, oy - 3, 2, 1.1, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9fdcef';
    for (let i = 0; i < 3; i++) {
      const a = t * 0.07 + i * 2.094;
      ctx.beginPath(); ctx.arc(ox + Math.cos(a) * 12, oy + Math.sin(a) * 4, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    }
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;

    // Cabeza calva
    const cx = x + f * (1.5 + pray * 1.5), cy = fy - 47 + pray * 2.5;
    ctx.fillStyle = '#e8bf95';
    ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Brillo en la calva
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath(); ctx.ellipse(cx - f * 3, cy - 6, 3, 1.6, -0.4 * f, 0, Math.PI * 2); ctx.fill();
    // Rodete de pelo blanco atrás; con viento se le sueltan mechones que vuelan
    const bunX = cx - f * 9 + w * 1.5, bunY = cy + 1;
    if (aw > 0.08) {
      ctx.strokeStyle = '#f6efe0'; ctx.lineWidth = 1.7;
      for (let i = 0; i < 3; i++) {
        const len = (9 + i * 4) * aw, wave = Math.sin(t * 0.8 + i * 1.9) * 3 * aw;
        ctx.beginPath(); ctx.moveTo(bunX, bunY - 2 + i * 2);
        ctx.quadraticCurveTo(bunX + w * len * 0.55, bunY - 3 + i * 2 - wave, bunX + Math.sign(w) * len, bunY - 1 + i * 2.5 + wave);
        ctx.stroke();
      }
      ctx.strokeStyle = OUT; ctx.lineWidth = 2;
    }
    ctx.fillStyle = '#f6efe0';
    ctx.beginPath(); ctx.ellipse(bunX, bunY, 4 + aw * 0.8, 4 - aw * 0.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Ojos: parpadean, siguen el viento con la mirada, se entrecierran con el viento de
    // cara y reaccionan al agua (fx.eyes)
    let mode = eyeMode(fx, blink || (talking && (t % 90) < 4));
    if (pray > 0.5 && (mode === '' || mode === 'blink')) mode = 'calm';
    for (let k = -1; k <= 1; k += 2) drawEye(ctx, cx + f * 2 + k * 4, cy - 1, 1.3, mode, fx.squint, f * 0.6 + w * 0.9, k);
    // Cejas blancas largas que caen y se mecen; el viento las tiende y las hace aletear
    ctx.strokeStyle = '#f6efe0'; ctx.lineWidth = 2.4;
    const sway = Math.sin(t * 0.05) * 1.5;
    const wx = w * 11 + fl * 2.5, lift = aw * 7, wet = fx.wet * 3;
    ctx.beginPath(); ctx.moveTo(cx + f * 2 - 6, cy - 4.5); ctx.quadraticCurveTo(cx + f * 2 - 12 + wx * 0.4, cy - 4 - lift * 0.3, cx + f * 2 - 14 + wx, cy + 2 + sway - lift + fl * 2 + wet); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + f * 2 + 6, cy - 4.5); ctx.quadraticCurveTo(cx + f * 2 + 12 + wx * 0.4, cy - 4 - lift * 0.3, cx + f * 2 + 14 + wx, cy + 2 - sway - lift - fl * 2 + wet); ctx.stroke();
    // Bigote largo que cuelga como dos chorritos de agua (mojado cuelga más)
    const mouth = talking && state.talkT > 0 ? (0.5 + 0.5 * Math.sin(t * 0.6)) : 0;
    const mx = w * 15 + fl * 3.5, mlift = aw * 10;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx + f * 3, cy + 4); ctx.quadraticCurveTo(cx + f * 3 - 7 + mx * 0.35, cy + 6, cx + f * 3 - 9 + mx, cy + 17 + sway - mlift + fl * 2.5 + wet); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + f * 3, cy + 4); ctx.quadraticCurveTo(cx + f * 3 + 7 + mx * 0.35, cy + 6, cx + f * 3 + 9 + mx, cy + 17 - sway - mlift - fl * 2.5 + wet); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;
    if (mouth > 0.15) {
      ctx.fillStyle = '#5a2418';
      ctx.beginPath(); ctx.ellipse(cx + f * 3, cy + 7, 2.4, 0.8 + mouth * 1.8, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Nariz
    ctx.fillStyle = '#d99a7a';
    ctx.beginPath(); ctx.arc(cx + f * 6, cy + 2, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---------------- dibujo (viejo pastor, estilo años 50) ----------------
  function drawShepherd(ctx, n, cam, t, talking, lookDir) {
    const x = n.x - cam.x, fy = n.y - cam.y;
    const f = lookDir;
    const breathe = Math.sin(t * 0.045) * 0.025;
    const bob = talking ? Math.abs(Math.sin(t * 0.35)) * 1.5 : 0;
    const fx = n.fx || NO_FX;
    const w = fx.wind, fl = fx.flut, aw = Math.abs(w);
    const blink = (t % (aw > 0.15 ? 64 : 210)) < 7;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Sombra
    ctx.fillStyle = 'rgba(40, 22, 10, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, fy + 1, 16, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;

    // Cayado (detrás del cuerpo, del lado hacia donde mira)
    const sx = x + f * 15;
    ctx.strokeStyle = OUT; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(sx, fy); ctx.lineTo(sx, fy - 50); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx - f * 6, fy - 50, 6, 0, Math.PI, f > 0); ctx.stroke();
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(sx, fy); ctx.lineTo(sx, fy - 50); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx - f * 6, fy - 50, 6, 0, Math.PI, f > 0); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;

    // Respiración: escala desde los pies (más encogerse / sacudirse si lo mojan)
    bodyTransform(ctx, x, fy, breathe, bob, fx);

    // Botas
    ctx.fillStyle = '#5a3a22';
    ctx.beginPath(); ctx.ellipse(x - 6, fy - 3, 6, 3.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + 6, fy - 3, 6, 3.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Capa / túnica de lana (pera ancha)
    ctx.fillStyle = '#7a5a3a';
    ctx.beginPath();
    ctx.moveTo(x - 8, fy - 34);
    ctx.quadraticCurveTo(x - 17, fy - 8, x - 14, fy - 5);
    ctx.lineTo(x + 14, fy - 5);
    ctx.quadraticCurveTo(x + 17, fy - 8, x + 8, fy - 34);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Ribete de lana clara en el ruedo
    ctx.fillStyle = '#efe4cc';
    ctx.beginPath();
    ctx.roundRect(x - 15, fy - 9, 30, 5, 2.5);
    ctx.fill(); ctx.stroke();
    // Cinturón de cuerda
    ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - 11, fy - 20); ctx.lineTo(x + 11, fy - 20); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;

    // Mano sobre el cayado
    ctx.fillStyle = '#f0c49a';
    ctx.beginPath(); ctx.arc(x + f * 13, fy - 26, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Cabeza
    const hx = x + f * 1.5, hy = fy - 43;
    ctx.fillStyle = '#f0c49a';
    ctx.beginPath(); ctx.arc(hx, hy, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Barba blanca grande (se abre al hablar)
    const mouth = talking && state.talkT > 0 ? (0.5 + 0.5 * Math.sin(t * 0.6)) : 0;
    ctx.fillStyle = '#f6efe0';
    ctx.beginPath();
    // El viento se lleva la punta de la barba y la hace aletear; mojada cuelga más
    const bw = w * 11 + fl * 3, bl = aw * 5 - fx.wet * 3;
    ctx.moveTo(hx - 9, hy + 1);
    ctx.quadraticCurveTo(hx - 10 + bw * 0.45, hy + 14 + Math.sin(t * 0.04) * 1 - bl * 0.4, hx + f * 2 + bw, hy + 18 - bl + fl * 1.5);
    ctx.quadraticCurveTo(hx + 10 + bw * 0.45, hy + 14 - bl * 0.4, hx + 9, hy + 1);
    ctx.quadraticCurveTo(hx, hy + 5, hx - 9, hy + 1);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    if (mouth > 0.15) {
      ctx.fillStyle = '#5a2418';
      ctx.beginPath(); ctx.ellipse(hx + f * 2, hy + 7, 2.6, 1 + mouth * 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Bigote
    ctx.fillStyle = '#f6efe0';
    ctx.beginPath(); ctx.ellipse(hx + f * 2 - 3.5 + w * 1.2, hy + 3.5, 4, 2.2, 0.3 + w * 0.45 + fl * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(hx + f * 2 + 3.5 + w * 1.2, hy + 3.5, 4, 2.2, -0.3 + w * 0.45 + fl * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Nariz redonda
    ctx.fillStyle = '#e0957a';
    ctx.beginPath(); ctx.arc(hx + f * 4, hy + 0.5, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Ojos (parpadean) y cejas pobladas
    const mode = eyeMode(fx, blink);
    for (let k = -1; k <= 1; k += 2) drawEye(ctx, hx + f * 2 + k * 3.8, hy - 3, 1.4, mode, fx.squint, f * 0.6 + w * 0.9, k);
    // Cejas: se fruncen con el viento de cara, se levantan con la sorpresa y aletean
    const frown = fx.squint * 1.6, up = mode === 'wide' ? 1.6 : 0;
    ctx.strokeStyle = '#f6efe0'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(hx + f * 2 - 6 + w * 2, hy - 6.5 - up - aw * 1.5 + fl); ctx.lineTo(hx + f * 2 - 1.5, hy - 5.5 - up + frown); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + f * 2 + 1.5, hy - 5.5 - up + frown); ctx.lineTo(hx + f * 2 + 6 + w * 2, hy - 6.5 - up - aw * 1.5 - fl); ctx.stroke();
    ctx.strokeStyle = OUT; ctx.lineWidth = 2;

    // Sombrero de paja de ala ancha
    ctx.fillStyle = '#c9a24a';
    ctx.beginPath(); ctx.ellipse(hx, hy - 8, 16, 3.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx - 8, hy - 9);
    ctx.quadraticCurveTo(hx - 8, hy - 19, hx, hy - 19);
    ctx.quadraticCurveTo(hx + 8, hy - 19, hx + 8, hy - 9);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#8c412b'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(hx - 7.5, hy - 11); ctx.lineTo(hx + 7.5, hy - 11); ctx.stroke();

    ctx.restore();
  }

  // Burbuja "E · Hablar" (o "E / Y · Hablar" si hay mando conectado) sobre la cabeza
  function drawPrompt(ctx, g, n, cam, t) {
    const cm = g.controlsManager;
    const key = cm && cm.getPrimaryDisplayKey ? cm.getPrimaryDisplayKey('interact') : 'E';
    const verb = sells(n) ? 'Comprar' : 'Hablar';
    const label = (g.padIndex !== null && g.padIndex !== undefined) ? `${key} / Y · ${verb}` : `${key} · ${verb}`;
    drawBubble(ctx, label, n.x - cam.x, n.y - cam.y - 78 + Math.sin(t * 0.08) * 2);
  }

  // Cápsula oscura con borde mostaza (mismo estilo que los avisos) centrada en (x, y)
  function drawBubble(ctx, label, x, y) {
    ctx.save();
    ctx.font = 'bold 11px Georgia, serif';
    const w = ctx.measureText(label).width + 16;
    if (window.PixelArt && window.PixelArt.enabled) {
      // Pixel art: cartel con las esquinas mordidas, igual que los marcos de la interfaz
      const U = window.PixelArt.CELL, sn = window.PixelArt.snap;
      const W = Math.ceil((w + 8) / U) * U, H = U * 13, X = sn(x - W / 2), Y = sn(y + 18 - H);
      const box = (d, h, color) => { ctx.fillStyle = color; ctx.fillRect(X + d + U, Y + d, W - 2 * d - 2 * U, h - 2 * d); ctx.fillRect(X + d, Y + d + U, W - 2 * d, h - 2 * d - 2 * U); };
      box(0, H, '#1e120e'); box(U, H, '#d1a252'); box(U * 2, H, '#302228');
      ctx.fillStyle = '#1e120e'; ctx.fillRect(sn(x) - U * 2, Y + H, U * 4, U);
      ctx.fillStyle = '#d1a252'; ctx.fillRect(sn(x) - U, Y + H - U, U * 2, U * 2);
      ctx.fillStyle = '#fff2d0'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(label, X + W / 2, Y + U * 3);
      ctx.restore();
      return;
    }
    ctx.fillStyle = 'rgba(48, 30, 18, 0.92)';
    ctx.strokeStyle = '#d9a634';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
    ctx.fill(); ctx.stroke();
    // Piquito de la burbuja
    ctx.beginPath();
    ctx.moveTo(x - 4, y + 10); ctx.lineTo(x, y + 15); ctx.lineTo(x + 4, y + 10);
    ctx.fill();
    ctx.fillStyle = '#fff2d0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
  }


  function render(g, ctx, cam) {
    const room = g.world && g.world.getCurrentRoom();
    if (!room) return;
    const list = room.npcs;
    if (!list) return;
    const px = g.player.x + g.player.width / 2;
    for (const n of list) {
      const talking = g.activeNote === n;
      const fx = n.fx;
      // Mira a Ruben si está cerca (o a donde le marque la escena / la reacción al agua)
      const look = n.forceFace || (fx && fx.face) || (Math.abs(px - n.x) < 260 ? (px >= n.x ? 1 : -1) : (n.facing || 1));
      if (fx) fx.look = look;
      if (n.teaches === 'water') {
        // Reza hasta que Ruben le habla por primera vez (si ya enseñó en otra partida, no)
        const WC = window.WaterControl;
        const want = !n.lineIdx && !(WC && WC.isLearned && WC.isLearned()) ? 1 : 0;
        n.pray = (n.pray || 0) + (want - (n.pray || 0)) * 0.08;
        if (n.pray < 0.005) n.pray = 0;
      }
      // Dibujos de otros archivos: window.NPCLooks[look](ctx, n, cam, t, talking, mira, bocaAbierta)
      const custom = n.look && window.NPCLooks && window.NPCLooks[n.look];
      const paint = (c) => {
        if (custom) custom(c, n, cam, state.t, talking, look, talking && state.talkT > 0);
        else if (n.look === 'water-master') drawWaterMaster(c, n, cam, state.t, talking, look);
        else drawShepherd(c, n, cam, state.t, talking, look);
      };
      // Pixel art: el vecino entero pasa por el mismo acabado de sprite que Ruben
      if (window.PixelArt) window.PixelArt.sprite(ctx, n.x - cam.x - 90, n.y - cam.y - 150, 180, 180, paint);
      else paint(ctx);
      const reacting = !!(fx && (fx.phase || fx.sayT > 0));
      if (state.near === n && !talking && !n.busy && !reacting) drawPrompt(ctx, g, n, cam, state.t);
    }
  }

  function install(g) {
    const H = window.GameHooks;
    // Interactuar junto a un NPC: habla
    H.onAction.push((game, action) => {
      if (action !== 'interact' || !state.near) return false;
      if (state.near.busy) return false;   // en una escena: el toque es de ella (water-quest.js)
      // Con el texto escribiéndose, el primer toque lo completa
      if (!game.dialogBox.classList.contains('hidden') && !game.passDialog()) return true;
      talk(game, state.near);
      return true;
    });
    // El diálogo del NPC no se cierra mientras Ruben siga al lado
    H.onKeepDialog.push((game) => !!(game.activeNote && game.activeNote.lines && game.activeNote === state.near));
    H.onBeforeUpdate.push((game, running) => {
      if (!running) return;
      state.t++;
      if (state.talkT > 0) state.talkT--;
      state.near = findNear(game);
    });
    H.onBeforeRoomLoad.push(() => { state.near = null; });

    // NPC DETRÁS de Ruben, enemigos y piedras: se dibujan justo después de las plataformas
    // (capa 'world' de AnimationRegistry). Si no existe, encima (respaldo).
    const AR = window.AnimationRegistry || window.AnimSystem;
    if (AR && AR.registerLayer) {
      AR.registerLayer('world', 'npcs', {
        order: 50,
        after(world, ctx, cam) {
          try { render(g, ctx, cam); } catch (e) { console.error('[NPC]', e); }
        }
      });
    } else {
      H.onRenderWorld.push((game, ctx, cam) => {
        try { render(game, ctx, cam); } catch (e) { console.error('[NPC]', e); }
      });
    }
  }

  window.NPCs = { getNear: () => state.near, drawBubble };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[NPC] no se pudo iniciar:', e); }
  });
})();
