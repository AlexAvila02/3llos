/**
 * Enemigos que piden ingenio - Ruben: En Busca de Angelo (Claude)
 *
 *  ShieldEnemy (escudero):  escarabajo con escudo de madera. De frente para la espada y las
 *                           piedras. Se le pega por la espalda (tarda en darse vuelta), desde
 *                           arriba o mojado y mareado. El viento (jalar o soplar) le arranca el
 *                           escudo, que cae y se puede levantar y tirar como una piedra.
 *  FrogEnemy (sapo):        no camina: infla el buche y escupe un cascote en arco (3 de vida).
 *                           Con la espada o soplando, el cascote vuelve por donde vino y lo vence.
 *  ArmorEnemy (armadura):   parece un adorno del castillo hasta que Ruben se acerca. Levanta la
 *                           maza y golpea el piso (5). Vencida queda en pedazos y a los 4 segundos
 *                           se vuelve a armar: hay que pegarle, o soplarle, mientras está tirada.
 *
 * Heredan de CrawlerEnemy (enemies.js): gravedad, golpes, tierra, agua, monedas y diario igual que
 * los demás. En las salas: RoomKit.shield / frog / armor (dejar al sapo 250 px o más de campo libre).
 *
 * Contratos con otros módulos:
 *  - e.onWind(fuente) → true: resistió, el viento no lo atrapa ni lo mueve (wind-pull.js).
 *  - e.harmless: no lastima por contacto (multiplayer.js).  - e.drawMargin: aire para dibujarlo (main.js).
 *  - netState() / applyNetState(): estado que manda el anfitrión (multiplayer.js).
 * Hooks: onInit · onAfterPlayerUpdate (cascotes) · onRoomLoad · onRenderWorld.
 */

const WitKit = {
  OUT: '#3a2416',
  // Nadie: para mover a un enemigo sin que vea ni toque a Ruben
  NOBODY: { x: -1e6, y: -1e6, width: 1, height: 1, dead: true, takeDamage() {} },
  told: new Set(),
  // Pista corta, una sola vez por sesión
  hint(id, text) {
    const g = window.gameInstance;
    if (this.told.has(id) || !g || !g.showNotification) return;
    this.told.add(id);
    g.showNotification(text);
  },
  biome() {
    const g = window.gameInstance, r = g && g.world && g.world.getCurrentRoom && g.world.getCurrentRoom();
    return r ? r.biome : 'pradera';
  },
  metal() {
    const SK = window.SoundKit;
    if (!SK) return;
    SK.tone({ type: 'triangle', freq: 1250, freqTo: 880, sweep: 0.08, gain: 0.07, release: 0.2, stopAt: 0.26 });
    SK.noiseHit('white', { type: 'bandpass', freq: 3200, Q: 2, peak: 0.08, attack: 0.002, release: 0.07, stopAt: 0.12 });
  },
  clatter() {
    const SK = window.SoundKit;
    if (!SK) return;
    for (let i = 0; i < 4; i++) SK.tone({ type: 'triangle', freq: 700 - i * 110, freqTo: 420 - i * 60, sweep: 0.06, gain: 0.05, release: 0.12, delay: i * 0.07, stopAt: 0.2 });
  },
  // Figura con contorno de tinta
  ink(ctx, fill, path, line = 2) {
    ctx.beginPath();
    path(ctx);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = line;
    ctx.strokeStyle = this.OUT;
    ctx.stroke();
  },
  bang(ctx, x, y, alert) {
    if (alert <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alert / 10);
    ctx.font = '800 15px Cinzel, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.OUT;
    ctx.fillStyle = '#ffe28a';
    ctx.strokeText('!', x, y);
    ctx.fillText('!', x, y);
    ctx.restore();
  },
  // Derrota: salta girando patas arriba y se desvanece (como el escarabajo)
  dying(ctx, e, cx, midY) {
    const k = 1 - e.dyingTimer / e.DYING_FRAMES;
    ctx.globalAlpha = Math.max(0, 1 - k * k);
    ctx.translate(cx, midY - Math.sin(Math.min(1, k * 1.6) * Math.PI) * 14);
    ctx.rotate(Math.PI * Math.min(1, k * 2.2) * e.facing);
    ctx.translate(-cx, -midY);
  }
};

// ------------------------------------------------------------------- Escudo suelto (se arroja)
class WoodShield extends ThrowableDebris {
  constructor(x, y) {
    super(x, y);
    this.width = 22;
    this.height = 22;
  }
  static draw(ctx, rx, ry) {
    const ink = WitKit.ink.bind(WitKit);
    if (rx < ry * 0.7) {       // de perfil: pocos trazos, que se lea en pixel art
      ink(ctx, '#c98a48', (c) => c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2), 2.4);
      ctx.fillStyle = '#8a5a34';
      ctx.fillRect(-rx * 0.8, -ry * 0.52, rx * 1.6, 3);
      ctx.fillRect(-rx * 0.8, ry * 0.4, rx * 1.6, 3);
      ink(ctx, '#f0eae0', (c) => c.ellipse(0, 0, 4, 5, 0, 0, Math.PI * 2), 1.8);
      return;
    }
    ink(ctx, '#8f8a86', (c) => c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2));
    ink(ctx, '#b57c42', (c) => c.ellipse(0, 0, rx * 0.72, ry * 0.8, 0, 0, Math.PI * 2), 1.4);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.6, -ry * 0.28); ctx.lineTo(rx * 0.6, -ry * 0.28);
    ctx.moveTo(-rx * 0.6, ry * 0.32); ctx.lineTo(rx * 0.6, ry * 0.32);
    ctx.stroke();
    ink(ctx, '#e6ded2', (c) => c.ellipse(0, 0, Math.max(2, rx * 0.26), ry * 0.24, 0, 0, Math.PI * 2), 1.4);
  }
  render(ctx, camera) {
    if (!this.active) return;
    ctx.save();
    ctx.translate(this.x - camera.x + this.width / 2, this.y - camera.y + this.height / 2);
    ctx.rotate(this.rot);
    WoodShield.draw(ctx, 11, 11);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------------- Escudero
class ShieldEnemy extends CrawlerEnemy {
  constructor(x, y, patrolDistance = 110) {
    super(x, y, patrolDistance);
    this.speed = 0.8;
    this.chaseSpeed = 1.5;
    this.shield = true;
    this.turnT = 0;       // cuadros con Ruben a la espalda: tarda en darse vuelta
    this.blockT = 0;      // retroceso del escudo al parar un golpe
    this.blocks = 0;
    this.tug = 0;         // cuánto le tironeó el viento
    this.grace = 0;       // recién desarmado: el viento todavía no lo atrapa
  }

  // Los golpes de costado empujan con más de 4,5; los verticales (tajo arriba o abajo) con menos
  blocksHit(knockback) {
    return this.shield && this.alive && !this.__wind && Math.abs(knockback) > 4.5 && knockback * this.facing < 0;
  }

  takeDamage(amount, knockback = 0) {
    if (!this.blocksHit(knockback)) { super.takeDamage(amount, knockback); return; }
    if (this.blockT > 6) return;
    this.blockT = 14;
    this.sx = 0.85; this.vsx = 0;
    WitKit.metal();
    window.particleSystem.createSlashSparks(this.x + this.width / 2 + this.facing * 20, this.y + 8, -this.facing);
    if (++this.blocks === 2) WitKit.hint('escudo', 'El escudo para la espada. ¿Y el viento?');
    const g = window.gameInstance, p = g && g.player;
    if (p && p.isAttacking && Math.abs(p.x - this.x) < 110) p.vx = this.facing * 5;   // la espada rebota
  }

  die() {
    super.die();
    if (this.shield) this.dropShield(-this.facing);
  }

  dropShield(dir) {
    this.shield = false;
    const g = window.gameInstance;
    if (!g || !g.debrisItems) return;
    const s = new WoodShield(this.x + this.width / 2 - 11, this.y - 8);
    s.vx = dir * 9;
    s.vy = -5;
    g.debrisItems.push(s);
  }

  disarm(dir) {
    if (!this.shield) return;
    this.dropShield(dir);
    this.grace = 26;
    this.alert = 32;
    this.speed = 1.2;
    this.chaseSpeed = 2.2;     // sin el peso del escudo corre
    this.vy = -3;
    WitKit.metal();
    window.particleSystem.createDust(this.x + this.width / 2, this.y, 8, '#f5ecd8');
  }

  onWind(src) {
    if (!this.shield) return this.grace > 0;
    this.tug += 1.5;
    this.blockT = Math.max(this.blockT, 3);
    if (this.tug >= 18) this.disarm(Math.sign(src.dirX * (src.mode === 'push' ? 1 : -1)) || 1);
    return true;
  }

  netState() { return [this.shield ? 1 : 0, this.blockT > 0 ? 1 : 0]; }
  applyNetState(s) {
    const first = !this._net;
    this._net = true;
    if (!s) return;
    if (this.shield && !s[0]) { if (first || !this.alive) this.shield = false; else this.disarm(this.facing); }
    if (s[1] && this.blockT <= 0) this.blockT = 10;
  }

  update(world, player) {
    if (!this.alive) { super.update(world, player); return; }
    if (this.blockT > 0) this.blockT--;
    if (this.grace > 0) this.grace--;
    if (this.tug > 0) this.tug = Math.max(0, this.tug - 0.5);
    const s = this.speed, cs = this.chaseSpeed;
    if (this._net) {
      const f = this.facing;
      this.speed = 0; this.chaseSpeed = 0;
      super.update(world, player);
      this.facing = f;
      const mv = Math.abs(this.x - (this._px === undefined ? this.x : this._px));
      this._px = this.x;
      this.animT += mv * 0.22;
    } else {
      if (this.shield) {
        const dx = player.x + player.width / 2 - this.x - this.width / 2;
        const behind = !player.dead && Math.abs(dx) > 12 && Math.abs(dx) < 210 && Math.sign(dx) === -this.facing &&
          Math.abs(player.y + player.height - this.y - this.height) < 60;
        this.turnT = behind ? this.turnT + 1 : 0;
        if (behind && this.turnT < 42) { this.turnCooldown = 2; this.speed = 0; this.chaseSpeed = 0; }
        if (this.blockT > 0) { this.speed = 0; this.chaseSpeed = 0; }
      }
      super.update(world, player);
    }
    this.speed = s; this.chaseSpeed = cs;
  }

  render(ctx, camera) {
    super.render(ctx, camera);
    if (!this.alive || !this.shield) return;
    const push = this.blockT > 0 ? Math.min(6, this.blockT * 0.5) : 0;
    const shake = this.tug > 2 ? Math.sin(this.tug * 2.4) * 3 : 0;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.translate(this.x - camera.x + this.width / 2 + this.facing * (21 - push) + shake, this.y - camera.y + this.height - 18 - Math.abs(Math.sin(this.animT)) * 1.5);
    ctx.rotate(this.facing * (0.08 + push * 0.03) + shake * 0.06);
    WoodShield.draw(ctx, 9, 19);
    ctx.restore();
  }
}

// -------------------------------------------------------------------------------------- Sapo
class FrogEnemy extends CrawlerEnemy {
  constructor(x, y) {
    super(x, y, 0);
    this.width = 34;
    this.height = 26;
    this.hp = 25;
    this.maxHp = 25;
    this.speed = 0;
    this.chaseSpeed = 0;
    this.state = 'sit';        // sit · gulp (infla el buche) · spit
    this.stateT = 0;
    this.cd = 50;
    this.hopCd = 0;
    this.puff = 0;             // 0 = buche vacío · 1 = lleno
    this.shotV = [0, 0];
    this.shotN = 0;            // cuántos escupió (el invitado del multijugador los cuenta)
  }

  turnAround() { /* no patrulla */ }

  takeDamage(amount, knockback = 0) {
    const was = this.hitCooldown;
    super.takeDamage(amount, knockback);
    // Pegarle mientras infla el buche se lo desinfla
    if (this.alive && was <= 0 && this.hitCooldown > 0 && this.state === 'gulp') { this.state = 'sit'; this.cd = 70; }
  }

  mouthX() { return this.x + this.width / 2 + this.facing * 14; }
  mouthY() { return this.y + 9; }

  groundAt(world, x) {
    const y = this.y + this.height + 4;
    return world.getPlatforms().some((q) => q.type !== 'wall' && x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
  }

  spit(vx, vy) {
    this.state = 'spit';
    this.stateT = 16;
    this.shotV[0] = vx; this.shotV[1] = vy;
    this.shotN++;
    this.sx = 1.25; this.vsx = 0;
    FrogShots.fire(this, vx, vy);
    if (window.SoundKit) window.SoundKit.tone({ type: 'square', freq: 220, freqTo: 620, sweep: 0.09, gain: 0.05, release: 0.12, stopAt: 0.18 });
  }

  netState() { return [this.state === 'gulp' ? 1 : 0, this.shotN, Math.round(this.shotV[0] * 100) / 100, Math.round(this.shotV[1] * 100) / 100]; }
  applyNetState(s) {
    const first = !this._net;
    this._net = true;
    if (!s) return;
    if (first) this.shotN = s[1];
    else if (s[1] !== this.shotN && this.alive) { this.spit(s[2], s[3]); this.shotN = s[1]; }
    if (this.state !== 'spit' && (this.state === 'gulp') !== !!s[0]) {
      this.state = s[0] ? 'gulp' : 'sit';
      if (s[0]) this.croak();
    }
  }

  croak() {
    this.alert = 26;
    if (window.SoundKit) window.SoundKit.tone({ type: 'sawtooth', freq: 95, freqTo: 150, sweep: 0.35, gain: 0.05, release: 0.4, stopAt: 0.5 });
  }

  update(world, player) {
    const f = this.facing;
    super.update(world, player);
    this.facing = f;
    if (!this.alive) return;
    this.animT += 0.02;
    this.puff += ((this.state === 'gulp' ? 1 : 0) - this.puff) * (this.state === 'gulp' ? 0.07 : 0.35);
    if (this.state === 'spit' && --this.stateT <= 0) this.state = 'sit';
    if (this._net) return;

    if (this.cd > 0) this.cd--;
    if (this.hopCd > 0) this.hopCd--;
    const dx = player.x + player.width / 2 - this.x - this.width / 2;
    const dy = player.y + player.height / 2 - this.mouthY();
    const dist = Math.abs(dx);
    const sees = !player.dead && dist < 430 && Math.abs(dy) < 190 &&
      hasLineOfSight(world, this.x + this.width / 2, this.mouthY(), player.x + player.width / 2, player.y + player.height / 2);
    if (sees && dist > 10 && this.state !== 'spit') this.facing = Math.sign(dx);

    if (this.state === 'gulp') {
      if (--this.stateT > 0) return;
      // Tiro en arco hacia donde está Ruben, siempre lento: da tiempo a pegarle al cascote
      const n = Math.max(24, Math.min(92, dist / 4.6)), G = FrogShots.GRAVITY;
      const tx = player.x + player.width / 2 - this.mouthX();
      this.spit(tx / n, dy / n - G * (n + 1) / 2);
      this.cd = 105;
      return;
    }
    if (!sees || this.state !== 'sit' || !this.isGrounded) return;
    if (dist < 74 && this.hopCd <= 0) {
      // Demasiado cerca: salta para atrás, si tiene dónde caer
      this.hopCd = 80;
      const back = -Math.sign(dx) || 1;
      if (this.groundAt(world, this.x + this.width / 2 + back * 62)) { this.knockbackVx = back * 8; this.vy = -5; this.isGrounded = false; }
    } else if (this.cd <= 0) {
      this.state = 'gulp';
      this.stateT = 44;
      this.croak();
    }
  }

  render(ctx, camera) {
    if (!this.alive && this.dyingTimer <= 0) return;
    const ink = WitKit.ink.bind(WitKit), f = this.facing;
    const flash = this.hitCooldown > 9;
    const [skin, light] = flash ? ['#fff8ec', '#fff8ec'] : ({ montana: ['#8fa27e', '#e4e2c4'], castillo: ['#8b8a4c', '#e6d9a8'] }[WitKit.biome()] || ['#7fa04a', '#ecdfa6']);
    const cx = this.x - camera.x + this.width / 2, base = this.y - camera.y + this.height;
    const air = this.alive && !this.isGrounded && !this.__wind;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!this.alive) WitKit.dying(ctx, this, cx, base - this.height / 2);
    ctx.fillStyle = 'rgba(40, 22, 10, 0.2)';
    ctx.beginPath(); ctx.ellipse(cx, base + 1, 17, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(cx, base);
    const breathe = 1 + Math.sin(this.animT * 3) * 0.02 + this.puff * 0.06;
    ctx.scale(f * this.sx * breathe, 1 / this.sx);

    // Pata de atrás, cuerpo, panza
    ink(ctx, skin, (c) => c.ellipse(-10, air ? -3 : -6, 9, air ? 4.5 : 7, air ? 0.5 : -0.3, 0, Math.PI * 2));
    ink(ctx, skin, (c) => { c.moveTo(-16, -4); c.quadraticCurveTo(-17, -20, 0, -23); c.quadraticCurveTo(17, -22, 17, -11); c.quadraticCurveTo(16, -1, 4, -1); c.lineTo(-12, -1); c.closePath(); });
    // Buche
    const r = 5 + this.puff * 8;
    ink(ctx, light, (c) => c.ellipse(10 + this.puff * 3, -6 - this.puff * 2, r, r * 0.86, 0, 0, Math.PI * 2), 1.6);
    // Boca y verrugas
    ctx.lineWidth = 1.8;
    if (this.state === 'spit') ink(ctx, '#6b2a22', (c) => c.ellipse(15, -13, 4, 5, 0, 0, Math.PI * 2), 1.6);
    else { ctx.beginPath(); ctx.moveTo(3, -12); ctx.quadraticCurveTo(11, -9.5, 17, -13); ctx.stroke(); }
    ctx.fillStyle = 'rgba(58, 36, 22, 0.35)';
    for (const [x, y] of [[-9, -15], [-4, -18], [-12, -10]]) { ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill(); }
    // Pata de adelante
    ink(ctx, skin, (c) => c.ellipse(7, -1.5, 5.5, 2.6, 0, 0, Math.PI * 2), 1.6);
    // Ojos saltones
    ink(ctx, skin, (c) => c.arc(1, -23, 5, 0, Math.PI * 2), 1.6);
    ink(ctx, skin, (c) => c.arc(9, -23, 5.6, 0, Math.PI * 2), 1.6);
    const PA = window.PixelArt, blink = this.alive && this.state !== 'gulp' && (Date.now() * 0.001 + this.startX * 0.013) % 3.4 < 0.12;
    if (blink || !this.alive) { ctx.beginPath(); ctx.moveTo(6, -23); ctx.lineTo(13, -23); ctx.stroke(); }
    else if (!(PA && PA.eyes(ctx, 10, -23, 'side', 1))) {
      ink(ctx, '#ffffff', (c) => c.arc(10, -23, 3.6, 0, Math.PI * 2), 1.2);
      ctx.fillStyle = '#2b1a10'; ctx.beginPath(); ctx.arc(11.4, -22.6, 1.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (this.alive) WitKit.bang(ctx, cx, base - 38, this.alert);
  }
}

// -------------------------------------------------------------------------- Cascotes del sapo
const FrogShots = (function () {
  const GRAVITY = 0.07, R = 7, BACK = 1.7;   // al volver va 1,7 veces más rápido
  const pool = [];
  for (let i = 0; i < 10; i++) pool.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, g: 0, t: 0, back: false });

  function fire(owner, vx, vy) {
    const s = pool.find((q) => !q.on) || pool[0];
    s.on = true; s.x = owner.mouthX(); s.y = owner.mouthY();
    s.vx = vx; s.vy = vy; s.g = GRAVITY; s.t = 0; s.back = false;
    return s;
  }

  function burst(s) {
    s.on = false;
    window.particleSystem.createDust(s.x, s.y, 7, '#b49a7a');
    if (window.SoundKit) window.SoundKit.noiseHit('brown', { type: 'lowpass', freq: 1100, freqTo: 300, sweep: 0.08, Q: 0.8, peak: 0.25, attack: 0.003, release: 0.1, stopAt: 0.16 });
  }

  // Vuelve por la misma curva hasta la boca que lo escupió. Si el golpe va para el mismo lado
  // que el cascote, sigue de largo en esa dirección.
  function turn(s, dx, dy) {
    s.back = true;
    s.t = 0;
    if (dx * Math.sign(s.vx) > 0.3) { s.vx = dx * 9; s.vy = dy * 9; s.g = 0; }
    else { s.vx *= -BACK; s.vy *= -BACK; s.g *= BACK * BACK; }
    window.particleSystem.createHitImpact(s.x, s.y, 6);
    WitKit.metal();
  }

  const touches = (s, x, y, w, h, pad) => s.x + R + pad > x && s.x - R - pad < x + w && s.y + R + pad > y && s.y - R - pad < y + h;

  function step(g) {
    const p = g.player, WP = window.WindPull;
    let plats = null, bands = null;
    for (const s of pool) {
      if (!s.on) continue;
      plats = plats || g.world.getPlatforms();
      s.vy += s.g; s.x += s.vx; s.y += s.vy;
      if (++s.t > 260) { s.on = false; continue; }
      if (!s.back) {
        const box = p.attackBox;
        if (!p.dead && p.swingFrames > 0 && touches(s, box.x, box.y, box.w, box.h, 0)) {
          if (p.swingDY > 0.5 && !p.isGrounded) {
            // Tajo hacia abajo: rebota en él y lo rompe
            p.swingConnected = true;
            p.vy = -8.6; p.jumpHolding = false; p.coyoteTime = 0;
            burst(s);
            continue;
          }
          turn(s, p.swingDX, p.swingDY);
          if (g.hitStop) g.hitStop(4);
        } else if (WP && WP.bands) {
          bands = bands || WP.bands();
          for (const b of bands) if (b.mode === 'push' && WP.forceFrom(b, s.x, s.y, 12).f > 0.12) { turn(s, b.dirX, b.dirY); break; }
        }
      }
      if (s.back) {
        const e = g.enemies.find((q) => q && q.alive && !(q.real || q).heavy && touches(s, q.x, q.y, q.width, q.height, 5));
        if (e) { e.takeDamage(25, (Math.sign(s.vx) || 1) * 6); burst(s); if (g.hitStop) g.hitStop(5); continue; }
      } else if (!p.dead && touches(s, p.x, p.y, p.width, p.height, -3)) {
        if (p.invulnerableTimer <= 0) { p.takeDamage(3, (Math.sign(s.vx) || 1) * 5); WitKit.hint('sapo', '¡Devolvele el cascote con la espada!'); }
        burst(s);
        continue;
      }
      for (const q of plats) if (!q.oneWay && touches(s, q.x, q.y, q.w, q.h, -2)) { burst(s); break; }
    }
  }

  function render(g, ctx, cam) {
    const PA = window.PixelArt;
    for (const s of pool) {
      if (!s.on) continue;
      const x = s.x - cam.x, y = s.y - cam.y;
      if (x < -20 || x > 980) continue;
      const draw = (c) => {
        c.save();
        c.translate(x, y);
        c.rotate(s.t * 0.12 * Math.sign(s.vx));
        WitKit.ink(c, s.back ? '#ffd27a' : '#a8977f', (k) => { k.moveTo(-6, -4); k.lineTo(2, -7); k.lineTo(7, -1); k.lineTo(4, 6); k.lineTo(-5, 5); k.closePath(); });
        c.fillStyle = 'rgba(255, 248, 230, 0.6)';
        c.fillRect(-2, -4, 3, 3);
        c.restore();
      };
      if (PA) PA.sprite(ctx, x - 12, y - 12, 24, 24, draw); else draw(ctx);
    }
  }

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    const H = window.GameHooks, on = (k, fn) => (H[k] = H[k] || []).push(fn);
    on('onAfterPlayerUpdate', step);
    on('onRoomLoad', () => { for (const s of pool) s.on = false; });
    on('onRenderWorld', render);
  });

  return { GRAVITY, fire, pool };
})();

// --------------------------------------------------------------------------- Armadura vacía
class ArmorEnemy extends CrawlerEnemy {
  constructor(x, y, patrolDistance = 100) {
    super(x, y, patrolDistance);
    this.width = 28;
    this.height = ArmorEnemy.TALL;
    this.hp = 45;
    this.maxHp = 45;
    this.speed = 0.7;
    this.chaseSpeed = 1.3;
    this.drawMargin = 64;
    this.state = 'sleep';      // sleep · wake · walk · lift · slam · recover · heap · rise
    this.stateT = 0;
    this.harmless = true;
    this.arm = 1.35;           // ángulo de la maza (0 = adelante, negativo = arriba)
    this.scatter = 0;          // cuánto le sopló el viento estando en pedazos
    this.slamCd = 0;
    this.hitDone = false;
  }

  get still() { return this.state !== 'walk'; }
  turnAround() { if (!this.still) super.turnAround(); }

  setState(st) {
    const low = st === 'heap', wasLow = this.state === 'heap';
    if (low !== wasLow) {      // en pedazos ocupa menos lugar
      const h = low ? ArmorEnemy.LOW : ArmorEnemy.TALL;
      this.y += this.height - h;
      this.height = h;
    }
    this.state = st;
    this.stateT = ArmorEnemy.TIME[st] || 0;
    this.harmless = st === 'sleep' || st === 'wake' || low || st === 'rise';
    this.hitDone = false;
    const cx = this.x + this.width / 2, base = this.y + this.height;
    if (st === 'wake') { this.alert = 32; WitKit.clatter(); }
    if (st === 'lift') this.alert = 20;
    if (st === 'rise') WitKit.clatter();
    if (low) { WitKit.clatter(); window.particleSystem.createDust(cx, base - 8, 12, '#b9b2bd'); }
    if (st === 'slam') {
      const g = window.gameInstance;
      window.particleSystem.createDust(cx + this.facing * 38, base, 9, '#b49a7a');
      if (g && g.triggerScreenShake) g.triggerScreenShake(5, 120);
      if (window.SoundKit) window.SoundKit.noiseHit('brown', { type: 'lowpass', freq: 500, freqTo: 120, sweep: 0.15, Q: 0.8, peak: 0.55, attack: 0.004, release: 0.22, stopAt: 0.3 });
    }
  }

  takeDamage(amount, knockback = 0) {
    if (!this.alive || this.hitCooldown > 0) return;
    if (this.state === 'heap' && this.stateT > ArmorEnemy.TIME.heap - 16) return;   // que no la remate el mismo golpe
    super.takeDamage(amount, knockback * 0.45);     // pesa: retrocede poco
    if (!this.alive) return;
    this.vy = Math.max(this.vy, -1.2);
    if (this.state === 'sleep' && !this._net) this.setState('wake');
  }

  // Sin vida se desarma; solo se la vence cuando está en pedazos
  die() {
    if (this.state === 'heap') { this.hp = 0; super.die(); WitKit.clatter(); return; }
    this.hp = 1;
    this.scatter = 0;
    this.setState('heap');
  }

  onWind() {
    if (this.state === 'heap' && this.stateT < ArmorEnemy.TIME.heap - 16) {
      this.scatter += 1.5;
      if (this.scatter >= 22) this.die();
    }
    return true;               // de pie es demasiado pesada para el viento
  }

  netState() { return [ArmorEnemy.STATES.indexOf(this.state)]; }
  applyNetState(s) {
    this._net = true;
    const st = ArmorEnemy.STATES[s ? s[0] : 0] || 'walk';
    if (st !== this.state) this.setState(st);
  }

  slamHit(victim) {
    if (this.hitDone || !victim || victim.dead || typeof victim.hp !== 'number') return;
    const x = this.facing > 0 ? this.x + this.width - 8 : this.x + 8 - 54;
    if (!aabbOverlap(x, this.y - 2, 54, this.height + 2, victim.x, victim.y, victim.width, victim.height)) return;
    this.hitDone = true;
    victim.takeDamage(5, this.facing * 8);
  }

  update(world, player) {
    if (!this.alive) { super.update(world, player); return; }
    const st = this.state, f = this.facing, x0 = this.startX, s = this.speed, cs = this.chaseSpeed;
    if (this.still || this._net) { this.speed = 0; this.chaseSpeed = 0; }
    super.update(world, this.harmless ? WitKit.NOBODY : player);
    this.speed = s; this.chaseSpeed = cs;
    if (!this.alive) return;
    if (this.still || this._net) { this.facing = f; this.startX = x0; }
    if (this.scatter > 0) this.scatter = Math.max(0, this.scatter - 0.5);
    if (this.slamCd > 0) this.slamCd--;
    if (this.stateT > 0) this.stateT--;

    const arm = st === 'lift' ? -2.1 : st === 'slam' || st === 'recover' ? 0.62 : st === 'walk' ? 0.95 : 1.35;
    this.arm += (arm - this.arm) * (st === 'slam' ? 0.6 : 0.16);
    const g = window.gameInstance;
    if (st === 'slam') { this.slamHit(player); if (g && g.player !== player) this.slamHit(g.player); }
    if (this._net) {
      const mv = Math.abs(this.x - (this._px === undefined ? this.x : this._px));
      this._px = this.x;
      this.animT += mv * 0.22;
      return;
    }

    const dx = player.x + player.width / 2 - this.x - this.width / 2;
    const near = !player.dead && Math.abs(player.y + player.height - this.y - this.height) < 70;
    if (st === 'sleep') {
      if (near && Math.abs(dx) < 140 && hasLineOfSight(world, this.x + this.width / 2, this.y + 10, player.x + player.width / 2, player.y + player.height / 2)) {
        this.facing = Math.sign(dx) || 1;
        this.setState('wake');
      }
    } else if (st === 'walk') {
      if (near && this.slamCd <= 0 && this.isGrounded && dx * this.facing > -6 && Math.abs(dx) < 62) this.setState('lift');
    } else if (this.stateT <= 0) {
      if (st === 'lift') this.setState('slam');
      else if (st === 'slam') this.setState('recover');
      else if (st === 'heap') { this.setState('rise'); this.hp = 30; WitKit.hint('armadura', '¡Se volvió a armar! Pegale cuando está en pedazos'); }
      else { if (st === 'recover') this.slamCd = 26; this.setState('walk'); }
    }
  }

  render(ctx, camera) {
    if (!this.alive && this.dyingTimer <= 0) return;
    const ink = WitKit.ink.bind(WitKit), f = this.facing, st = this.state;
    const flash = this.hitCooldown > 9;
    const M = flash ? '#fff8ec' : '#a3a0ad', L = flash ? '#fff8ec' : '#d9d6e0', D = flash ? '#fff8ec' : '#6f6b7b', RED = '#b5452f';
    const cx = this.x - camera.x + this.width / 2, base = this.y - camera.y + this.height;
    const now = Date.now();
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!this.alive) WitKit.dying(ctx, this, cx, base - this.height / 2);
    ctx.fillStyle = 'rgba(40, 22, 10, 0.2)';
    ctx.beginPath(); ctx.ellipse(cx, base + 1, 17, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(cx, base);
    ctx.scale(f * this.sx, 1 / this.sx);

    const mace = (x, y, a) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ink(ctx, '#8a5a34', (c) => c.rect(-4, -1.8, 28, 3.6), 1.6);
      ink(ctx, D, (c) => { for (let i = 0; i < 12; i++) { const r = i % 2 ? 5.5 : 9, q = i * Math.PI / 6; c.lineTo(28 + Math.cos(q) * r, Math.sin(q) * r); } c.closePath(); }, 1.8);
      ctx.restore();
    };
    const helmet = (eyes) => {
      ink(ctx, RED, (c) => { c.moveTo(-1, -9); c.quadraticCurveTo(-4, -19, -15, -13); c.quadraticCurveTo(-10, -10, -9, -4); c.closePath(); }, 1.8);
      ink(ctx, M, (c) => { c.moveTo(-9, 7); c.lineTo(-9, -2); c.quadraticCurveTo(-8, -11, 1, -11); c.quadraticCurveTo(10, -10, 11, -1); c.lineTo(8, 7); c.closePath(); });
      ctx.fillStyle = L; ctx.fillRect(-5, -8, 5, 3);
      ink(ctx, '#2b1a10', (c) => c.rect(0, -3, 11, 4.5), 1.4);
      if (eyes) { ctx.fillStyle = '#ffc24a'; ctx.fillRect(2, -2, 3, 3); ctx.fillRect(7, -2, 3, 3); }
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(3, 3.5); ctx.lineTo(3, 6); ctx.moveTo(6, 3.5); ctx.lineTo(6, 6); ctx.stroke();
    };
    const chest = () => {
      ink(ctx, M, (c) => { c.moveTo(-10, -8); c.quadraticCurveTo(0, -12, 11, -8); c.lineTo(9, 5); c.quadraticCurveTo(0, 10, -8, 5); c.closePath(); });
      ctx.fillStyle = L; ctx.fillRect(-1, -7, 6, 3);
      ink(ctx, RED, (c) => { c.moveTo(-1, -2); c.lineTo(6, -2); c.lineTo(5.5, 3); c.lineTo(2.5, 6); c.lineTo(-0.5, 3); c.closePath(); }, 1.2);
    };
    const boot = (x, y) => ink(ctx, D, (c) => { c.moveTo(x - 4, y - 9); c.lineTo(x + 3, y - 9); c.lineTo(x + 3, y - 4); c.quadraticCurveTo(x + 8, y - 3, x + 8, y); c.lineTo(x - 4, y); c.closePath(); }, 1.8);

    // Pedazos: tirada (tiembla cuando está por armarse) o subiendo de vuelta a su lugar
    const k = st === 'heap' ? 0 : st === 'rise' ? 1 - this.stateT / ArmorEnemy.TIME.rise : 1;
    if (k < 1) {
      const wob = this.scatter > 1 || (st === 'heap' && this.stateT < 70) ? Math.sin(now * 0.05) * (this.scatter > 1 ? 3 : 1.6) : 0;
      const e = k * k * (3 - 2 * k);
      const mix = (a, b) => a + (b - a) * e;
      const bit = (x, y, r, draw) => { ctx.save(); ctx.translate(x, y); ctx.rotate(r); draw(); ctx.restore(); };
      bit(mix(-16, -5), mix(0, 0), mix(-0.5, 0), () => boot(0, 0));
      bit(mix(15, 5), mix(-1, 0), mix(0.6, 0), () => boot(0, 0));
      mace(mix(-22, 5), mix(-3, -29), mix(0.05, 1.35));
      bit(mix(-3 + wob, 0), mix(-8, -22), mix(-0.5, 0), chest);
      bit(mix(9 - wob, 1), mix(-15 - Math.abs(wob), -38), mix(0.5, 0), () => helmet(st === 'rise' || (this.stateT < 70 && now % 300 < 170)));
      ctx.restore();
      return;
    }

    const asleep = st === 'sleep';
    const jitter = st === 'wake' ? Math.sin(now * 0.06) * 1.2 : 0;
    const walk = st === 'walk' && !asleep ? Math.sin(this.animT * 1.6) : 0;
    const lean = st === 'lift' ? -0.12 : st === 'slam' || st === 'recover' ? 0.2 : 0;
    boot(-5 + walk * 5, Math.min(0, walk * 3));
    boot(5 - walk * 5, Math.min(0, -walk * 3));
    ctx.translate(jitter, -Math.abs(walk) * 1.2);
    ctx.rotate(lean);
    ink(ctx, D, (c) => c.rect(-7, -18, 14, 9), 1.6);
    ctx.save(); ctx.translate(0, -22); chest(); ctx.restore();
    ctx.save(); ctx.translate(1, asleep ? -36 : -38); ctx.rotate(asleep || st === 'recover' ? 0.25 : 0); helmet(!asleep && this.alive); ctx.restore();
    mace(5, -27, this.arm);
    ink(ctx, L, (c) => c.arc(3, -28, 5, 0, Math.PI * 2), 1.8);          // hombrera
    ink(ctx, D, (c) => c.arc(5 + Math.cos(this.arm) * 5, -27 + Math.sin(this.arm) * 5, 3.4, 0, Math.PI * 2), 1.6);
    ctx.restore();
    if (this.alive && !asleep) WitKit.bang(ctx, cx, base - this.height - 16, this.alert);
  }
}
ArmorEnemy.TALL = 46;
ArmorEnemy.LOW = 24;
ArmorEnemy.STATES = ['sleep', 'wake', 'walk', 'lift', 'slam', 'recover', 'heap', 'rise'];
ArmorEnemy.TIME = { wake: 34, lift: 36, slam: 10, recover: 46, heap: 240, rise: 40 };

window.ShieldEnemy = ShieldEnemy;
window.FrogEnemy = FrogEnemy;
window.ArmorEnemy = ArmorEnemy;
window.WoodShield = WoodShield;
