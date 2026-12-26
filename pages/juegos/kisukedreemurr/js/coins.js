/**
 * Monedas - Ruben: En Busca de Angelo (Claude)
 *
 * Todo enemigo derrotado suelta entre 12 y 21 monedas (pedido del usuario, 25/12; antes soltaba
 * una roca). Cuantas más, más raro:
 *   - De cada 20 enemigos, uno (al azar dentro de la tanda) da 21 seguro. Ni más ni menos.
 *   - Los otros 19 dan de 12 a 20, con probabilidad decreciente (WEIGHTS).
 *
 * Las monedas saltan, rebotan y al rato vuelan solas hacia Ruben: no se pierde ninguna. El total
 * se anota apenas muere el enemigo; el HUD descuenta las que todavía están en el aire.
 *
 * Al morir, Ruben pierde la mitad de lo que tenía (pedido del usuario, 25/12; si es impar, la
 * moneda del medio se la queda). Se le caen y no se recuperan. Reiniciar la sala desde la pausa o
 * caer a una gruta no es morir.
 *
 * No depende de cómo murió el enemigo (espada, piedra, agua, pilar, caída): mira cuáles dejaron
 * de estar vivos en game.enemies. En multijugador cada jugador recibe sus propias monedas.
 *
 * Guardado: 'ruben_monedas_v1' (total y tanda de 20). "Reiniciar juego" lo borra.
 * Hooks: onInit · onAfterUpdate · onBeforeRoomLoad · onRestartGame · onRenderWorld (ver MAPA.md).
 * Pool fijo: sin basura por cuadro.
 *
 * API: window.Coins.total · .add(n) · .spend(n) → false si no alcanza · .roll()
 */
(function () {
  'use strict';

  const KEY = 'ruben_monedas_v1';
  const BLOCK = 20;        // uno de cada 20 enemigos da el máximo
  const MIN = 12, MAX = 21;
  const WEIGHTS = [17, 16, 14, 12, 11, 9, 8, 7, 6]; // 12, 13, ... 20 (suman 100)
  const POOL = 126;        // seis enemigos juntos con el máximo
  const R = 6;             // radio en px
  const FLY_AT = 38;       // cuadros antes de volar hacia Ruben
  const LABELS = 6;
  const LABEL_FRAMES = 60;

  // total: monedas de Ruben · n: enemigos de la tanda actual · lucky: cuál de la tanda da 21
  const state = { total: 0, n: 0, lucky: newLucky() };
  let flying = 0;          // ya contadas en total, pero todavía en el aire
  let lost = 0;            // monedas que se le están cayendo a Ruben (solo dibujo)
  let wasDead = false, lostNow = 0;
  let slot = null, text = null, lastShown = -1;
  let soundCd = 0, streak = 0, streakT = 0;

  const coins = [];
  for (let i = 0; i < POOL; i++) coins.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, wait: 0, spin: 0, lost: false });
  const labels = [];
  for (let i = 0; i < LABELS; i++) labels.push({ t: 0, x: 0, y: 0, txt: '', max: false });
  let nextLabel = 0;

  function newLucky() { return Math.floor(Math.random() * BLOCK); }

  function load() {
    try {
      const s = JSON.parse(window.localStorage.getItem(KEY));
      if (!s) return;
      state.total = Math.max(0, s.total | 0);
      if (s.n >= 0 && s.n < BLOCK && s.lucky >= 0 && s.lucky < BLOCK) { state.n = s.n | 0; state.lucky = s.lucky | 0; }
    } catch (e) { /* sin guardado */ }
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin guardado */ }
  }

  // Cuántas monedas da el próximo enemigo
  function roll() {
    const lucky = state.n === state.lucky;
    if (++state.n >= BLOCK) { state.n = 0; state.lucky = newLucky(); }
    if (lucky) return MAX;
    let r = Math.random() * 100;
    for (let i = 0; i < WEIGHTS.length; i++) { r -= WEIGHTS[i]; if (r < 0) return MIN + i; }
    return MIN;
  }

  // ------------------------------------------------------------------ HUD
  // Al lado de las pociones (.items-display está oculta: world-map.css)
  function buildHud() {
    const row = document.querySelector('.hp-row');
    if (!row) return;
    slot = document.createElement('div');
    slot.id = 'coin-indicator';
    slot.className = 'item-slot potion-slot';
    slot.style.gridArea = '1 / 3';
    slot.title = 'Monedas';
    slot.innerHTML = '<span class="slot-icon ui-icon" data-icon="coin" style="color:#ffd76a"></span><span class="slot-text">0</span>';
    text = slot.querySelector('.slot-text');
    row.appendChild(slot);
    if (window.UIIcons && window.UIIcons.fill) window.UIIcons.fill(slot);
  }
  function hud() {
    const shown = state.total - flying;
    if (!text || shown === lastShown) return;
    lastShown = shown;
    text.textContent = shown;
  }

  // ------------------------------------------------------------------ botín
  // Una moneda del pool que salta desde (x, y); null si no queda ninguna libre
  function toss(x, y) {
    for (let i = 0; i < POOL; i++) {
      const c = coins[i];
      if (c.on) continue;
      c.on = true;
      c.lost = false;
      c.x = x; c.y = y;
      c.vx = (Math.random() - 0.5) * 6;
      c.vy = -3 - Math.random() * 4;
      c.t = 0;
      c.spin = Math.random() * 6;
      return c;
    }
    return null;
  }
  function label(x, y, txt, max) {
    const l = labels[nextLabel];
    nextLabel = (nextLabel + 1) % LABELS;
    l.t = LABEL_FRAMES; l.x = x; l.y = y; l.txt = txt; l.max = max;
  }

  function drop(game, e) {
    const n = roll();
    state.total += n;
    save();
    const room = game.world.getCurrentRoom();
    const x = e.x + e.width / 2;
    // Si cayó al vacío, salen del borde de abajo
    const y = Math.min(e.y + e.height / 2, (room ? room.height : 540) - 10);
    for (let left = n; left > 0; left--) {
      const c = toss(x, y);
      if (!c) break;
      c.wait = FLY_AT + left * 2; // llegan en fila, no todas juntas
      flying++;
    }
    label(x, e.y - 8, '+' + n, n === MAX);
    if (n === MAX && window.particleSystem && window.particleSystem.createDoubleJumpSparks) window.particleSystem.createDoubleJumpSparks(x, y);
  }

  // Ruben murió: pierde la mitad. Se descuenta (y se guarda) en el momento, no al reaparecer
  function loseHalf(game) {
    settle();                                   // las que venían en el aire ya eran suyas
    lostNow = Math.floor(state.total / 2);
    if (!lostNow) return;
    state.total -= lostNow;
    save();
    const p = game.player, room = game.world.getCurrentRoom();
    const x = p.x + p.width / 2, y = Math.min(p.y + p.height / 2, (room ? room.height : 540) - 10);
    for (let i = Math.min(lostNow, 24); i > 0; i--) {
      const c = toss(x, y);
      if (!c) break;
      c.lost = true;
      lost++;
    }
    label(x, y - 30, '-' + lostNow, false);
  }
  function checkRuben(game) {
    const dead = !!game.player.dead;
    if (dead && !wasDead) loseHalf(game);
    else if (!dead && wasDead && lostNow > 0) {
      game.showNotification(lostNow === 1 ? 'Perdiste 1 moneda' : 'Perdiste la mitad de tus monedas: ' + lostNow);
      lostNow = 0;
    }
    wasDead = dead;
  }

  // Enemigos que estaban vivos y ya no: sueltan su botín una sola vez
  function checkDeaths(game) {
    const list = game.enemies;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e) continue;
      if (e.alive) e._coinsDue = true;
      else if (e._coinsDue) { e._coinsDue = false; drop(game, e); }
    }
  }

  function settle() {
    for (let i = 0; i < POOL; i++) coins[i].on = false;
    for (let i = 0; i < LABELS; i++) labels[i].t = 0;
    flying = 0;
    lost = 0;
    hud();
  }

  function pickSound() {
    if (soundCd > 0) return;
    soundCd = 3;
    streak = streakT > 0 ? Math.min(streak + 1, 10) : 0;
    streakT = 30;
    if (!window.SoundKit) return;
    const f = 988 * Math.pow(2, streak / 12);
    window.SoundKit.tone({ type: 'triangle', freq: f, gain: 0.05, release: 0.05, stopAt: 0.06 });
    window.SoundKit.tone({ type: 'triangle', freq: f * 1.335, gain: 0.06, delay: 0.045, release: 0.16, stopAt: 0.18 });
  }

  function moveCoin(c, world, room) {
    c.vy = Math.min(9, c.vy + 0.35);
    const plats = world.getPlatforms();
    c.x += c.vx;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (c.x + R > p.x && c.x - R < p.x + p.w && c.y + R > p.y + 1 && c.y - R < p.y + p.h) { c.x -= c.vx; c.vx *= -0.5; break; }
    }
    if (c.x < R) { c.x = R; c.vx = Math.abs(c.vx) * 0.5; }
    if (room && c.x > room.width - R) { c.x = room.width - R; c.vx = -Math.abs(c.vx) * 0.5; }
    c.y += c.vy;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (c.x + R > p.x && c.x - R < p.x + p.w && c.y + R > p.y && c.y - R < p.y + p.h) {
        if (c.vy > 0) { c.y = p.y - R; c.vy = c.vy > 1.5 ? -c.vy * 0.45 : 0; c.vx *= 0.75; }
        else { c.y = p.y + p.h + R; c.vy = 0; }
        break;
      }
    }
  }

  function update(game, running) {
    if (!running) return;
    checkDeaths(game);
    checkRuben(game);
    if (soundCd > 0) soundCd--;
    if (streakT > 0) streakT--;
    for (let i = 0; i < LABELS; i++) if (labels[i].t > 0) labels[i].t--;
    if (flying + lost > 0) {
      const p = game.player, room = game.world.getCurrentRoom();
      const px = p.x + p.width / 2, py = p.y + p.height / 2;
      const alive = !p.dead && !(game.deathTimer > 0);
      for (let i = 0; i < POOL; i++) {
        const c = coins[i];
        if (!c.on) continue;
        c.t++;
        c.spin += 0.16;
        if (c.lost || c.t < c.wait || !alive) {
          // En el piso o en el aire; si cae a un pozo espera ahí abajo
          if (!room || c.y < room.height + 40) moveCoin(c, game.world, room);
          continue;
        }
        // Vuela hacia Ruben, cada vez más rápido
        const dx = px - c.x, dy = py - c.y, d = Math.hypot(dx, dy);
        const v = Math.min(22, 3 + (c.t - c.wait) * 0.55);
        if (d <= Math.max(16, v)) {
          c.on = false;
          flying--;
          pickSound();
          continue;
        }
        c.x += dx / d * v;
        c.y += dy / d * v;
      }
    }
    hud();
  }

  // ------------------------------------------------------------------ dibujo
  const PX = { k: '#3a2416', w: '#fff3c4', y: '#ffcf4d', o: '#c98a2a' };
  const FACE = ['.kkk.', 'kwyyk', 'kyyok', 'kyook', '.kkk.'];
  const TURN = ['.k.', 'kwk', 'kyk', 'kok', '.k.'];
  const EDGE = ['k', 'y', 'y', 'o', 'k'];

  function render(game, ctx, cam) {
    const PA = window.PixelArt, pixel = !!(PA && PA.enabled);
    const W = ctx.canvas.width, H = ctx.canvas.height;
    if (flying + lost > 0) {
      for (let i = 0; i < POOL; i++) {
        const c = coins[i];
        if (!c.on) continue;
        const x = c.x - cam.x, y = c.y - cam.y;
        if (x < -12 || y < -12 || x > W + 12 || y > H + 12) continue;
        const k = Math.abs(Math.cos(c.spin)); // 1 = de frente, 0 = de canto
        if (pixel) { PA.stamp(ctx, x, y, k > 0.6 ? FACE : k > 0.25 ? TURN : EDGE, PX); continue; }
        ctx.save();
        ctx.fillStyle = PX.y;
        ctx.strokeStyle = PX.k;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x, y, Math.max(1.5, R * k), R, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (k > 0.4) { ctx.fillStyle = PX.w; ctx.beginPath(); ctx.ellipse(x - 2 * k, y - 2, 1.6 * k, 1.6, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }
    for (let i = 0; i < LABELS; i++) {
      const l = labels[i];
      if (l.t <= 0) continue;
      const k = 1 - l.t / LABEL_FRAMES;
      ctx.save();
      ctx.globalAlpha = Math.min(1, l.t / 12);
      ctx.font = `800 ${l.max ? 22 : 15}px Cinzel, Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = PX.k;
      ctx.fillStyle = l.max ? '#ffcf4d' : '#fff3c4';
      const x = l.x - cam.x, y = Math.max(24, Math.min(H - 20, l.y - cam.y)) - 26 * (1 - (1 - k) * (1 - k));
      ctx.strokeText(l.txt, x, y);
      ctx.fillText(l.txt, x, y);
      ctx.restore();
    }
  }

  window.Coins = {
    get total() { return state.total; },
    add(n) { state.total += Math.max(0, n | 0); save(); hud(); },
    spend(n) { if (state.total < n) return false; state.total -= n; save(); hud(); return true; },
    roll
  };

  const H = window.GameHooks = window.GameHooks || {};
  (H.onInit = H.onInit || []).push(() => {
    load();
    buildHud();
    hud();
    H.onAfterUpdate.push(update);
    // Al cambiar de sala, lo que quedaba en el aire ya es de Ruben
    H.onBeforeRoomLoad.push((g) => { checkDeaths(g); settle(); });
    H.onRestartGame.push(() => {
      wasDead = false; lostNow = 0;
      state.total = 0; state.n = 0; state.lucky = newLucky();
      save();
      settle();
    });
    H.onRenderWorld.push(render);
  });
})();
