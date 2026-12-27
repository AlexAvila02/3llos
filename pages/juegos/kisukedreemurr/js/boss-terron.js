/**
 * Terrón, el escarabajo de barro (jefe) - Ruben: En Busca de Angelo (Claude)
 *
 * Cierra el camino entre la Laguna del Maestro y la Hondonada del Pastor (sala 28,
 * levels-viento.js). Duerme como un montículo de barro; al acercarse despierta, unas raíces
 * tapan las dos salidas y aparece su barra de vida. Se lo puede vencer de dos maneras:
 *
 *   - A GOLPES: la coraza de barro frena el tajo (hace el 60 %). Si embiste contra una pared
 *     queda mareado un rato: ahí el golpe entra entero y tocarlo no lastima.
 *   - CON LOS ELEMENTOS: el agua (bola o esfera) ablanda el barro 7 s y, mojado, SOPLARLE se lo
 *     arranca y le quita vida. Sin barro cae patas arriba. Seco, el viento no le hace nada,
 *     pero devuelve las bolas de barro que tira. Jalar no sirve: pesa demasiado.
 *   Las dos se pueden mezclar. Un pilar de la Tierra también lo frena.
 *
 * Ataques: embestida (agacha la cabeza y rasca el suelo antes), bolas de barro (en arco) y
 * salto aplastante (dos ondas por el piso: se saltan). Con menos de media vida se apura.
 *
 * `heavy = true`: wind-pull.js no lo atrapa, empuja ni marea y earth-power.js no lo levanta.
 * `onWater(vx, vy)`: lo llama water-power.js en vez de marearlo.
 * Vencido una vez no vuelve (Progress 'viento' → boss). Morir o irse reinicia la pelea.
 * Multijugador: lo simula el anfitrión; netState() manda estado, barro, bolas y ondas, y cada
 * invitado se calcula el daño a su propio Ruben.
 * Hooks: onBeforeUpdate · onBeforeRoomLoad · onRestartGame · onRenderWorld (ver MAPA.md).
 * API: window.Terron.isDefeated() · .boss() · .fighting()
 */
(function () {
  'use strict';

  const OUT = '#3a2416';
  const FLOOR = 460;
  const MAX_HP = 320;
  const CRUST = 100;
  const WET_FRAMES = 420;
  const WAKE_DIST = 400;
  const GATE_W = 34;
  const BALLS = 6;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const readSave = () => Object.assign({ glide: false, boss: false }, window.Progress.read('viento'));
  let defeated = !!readSave().boss;
  function saveDefeated() {
    defeated = true;
    if (window.Multiplayer && window.Multiplayer.isGuest && window.Multiplayer.isGuest()) return;
    const s = readSave();
    s.boss = true;
    window.Progress.write('viento', s);
  }

  // ---------------- sonidos ----------------
  function thud(vol) {
    const SK = window.SoundKit;
    if (!SK) return;
    SK.noiseHit('brown', { type: 'lowpass', freq: 360, freqTo: 90, sweep: 0.3, Q: 0.8, peak: 0.6 * vol, attack: 0.01, release: 0.4, stopAt: 0.5 });
    SK.tone({ type: 'triangle', freq: 84, freqTo: 40, sweep: 0.25, gain: 0.3 * vol, release: 0.35, stopAt: 0.4 });
  }
  function squish(vol) {
    const SK = window.SoundKit;
    if (SK) SK.noiseHit('pink', { type: 'bandpass', freq: 900, freqTo: 260, sweep: 0.14, Q: 1.4, peak: 0.35 * vol, attack: 0.01, release: 0.18, stopAt: 0.25, randomStart: true });
  }
  function roar() {
    const SK = window.SoundKit;
    if (!SK) return;
    SK.tone({ type: 'sawtooth', freq: 70, freqTo: 118, sweep: 0.3, gain: 0.1, release: 0.9, stopAt: 1 });
    SK.tone({ type: 'square', freq: 52, freqTo: 38, sweep: 0.8, gain: 0.07, release: 0.9, stopAt: 1 });
    SK.noiseHit('brown', { type: 'bandpass', freq: 240, freqTo: 420, sweep: 0.4, Q: 1, peak: 0.5, attack: 0.05, release: 0.9, stopAt: 1 });
  }
  const dust = (x, y, n, c) => { if (window.particleSystem) window.particleSystem.createDust(x, y, n, c || '#8c6a46'); };
  const shake = (k, ms) => { const g = window.gameInstance; if (g && g.triggerScreenShake) g.triggerScreenShake(k, ms); };

  // ------------------------------------------------------------------------------- Terrón
  class TerronBoss {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.width = 122;
      this.height = 84;
      this.hp = MAX_HP;
      this.maxHp = MAX_HP;
      this.alive = true;
      this.heavy = true;          // el viento y la tierra no lo mueven
      this.harmless = true;       // dormido, mareado o patas arriba: tocarlo no lastima
      this.anim = {};             // margen ancho al dibujarlo (main.js, renderSnapped)
      this.facing = -1;
      this.vx = 0;
      this.vy = 0;
      this.hitCooldown = 0;
      this.dyingTimer = 0;
      this.DYING_FRAMES = 110;
      this.state = 'sleep';
      this.stateT = 0;
      this.crust = CRUST;         // barro que le queda
      this.wet = 0;               // cuadros que sigue mojado
      this.waterCd = 0;
      this.combo = 0;             // embestidas seguidas (segunda mitad de la pelea)
      this.lastMove = '';
      this.blown = 0;             // 0..1: cuánto viento le pega (dibujo)
      this.blownDir = 1;
      this.dryHint = 0;
      this.animT = 0;
      this.sq = 1; this.vsq = 0;  // resorte de aplastamiento
      this.roll = 0;              // giro al caer patas arriba
      this.balls = [];
      for (let i = 0; i < BALLS; i++) this.balls.push({ on: 0, x: 0, y: 0, vx: 0, vy: 0, back: 0, t: 0 });
      this.waves = [{ on: 0, x: 0, dir: -1, t: 0 }, { on: 0, x: 0, dir: 1, t: 0 }];
    }

    get engaged() { return this.alive && this.state !== 'sleep'; }
    get angry() { return this.hp < this.maxHp / 2; }
    get cx() { return this.x + this.width / 2; }
    get cy() { return this.y + this.height / 2; }

    setState(s, t) {
      this.state = s;
      this.stateT = t;
      this.harmless = s === 'sleep' || s === 'dizzy' || s === 'flip';
    }

    // ---------------- recibir ----------------
    // Tajos, piedras y pilares
    takeDamage(amount) {
      if (this.hitCooldown > 0 || !this.alive) return;
      const open = this.state === 'dizzy' || this.state === 'flip' || this.crust <= 0;
      this.hitCooldown = 15;
      this.sq = 0.92; this.vsq = 0;
      window.soundManager.playHit();
      if (!open) dust(this.cx + rnd(-40, 40), this.y + 20, 5);
      if (this._net) return;                       // invitado: la vida la decide el anfitrión
      if (this.state === 'sleep') this.wake();
      this.hurt(open ? amount : amount * 0.6);
    }

    hurt(amount) {
      if (!this.alive) return;
      this.hp = Math.max(0, this.hp - amount);
      if (this.hp <= 0) this.die();
    }

    // Una bola o la esfera de agua lo mojó
    onWater(vx) {
      if (!this.alive || this.waterCd > 0) return;
      this.waterCd = 40;
      if (this.state === 'sleep') this.wake();
      const first = this.wet <= 0;
      this.wet = WET_FRAMES;
      this.sq = 0.88; this.vsq = 0;
      if (this.state === 'dizzy') this.stateT = Math.min(190, this.stateT + 50);
      // El chapuzón le corta la embestida que estaba preparando
      if (this.state === 'aim') this.setState('rest', 40);
      squish(1);
      dust(this.cx, this.y + 10, 8, '#6e4f34');
      if (first) this.say('El barro se ablanda...');
      this.hurt(10);
    }

    die() {
      this.alive = false;
      this.dyingTimer = this.DYING_FRAMES;
      this.harmless = true;
      this.vx = 0;
      for (const b of this.balls) b.on = 0;
      for (const w of this.waves) w.on = 0;
      roar();
      shake(9, 500);
      saveDefeated();
      if (window.Coins && window.Coins.add) window.Coins.add(60);
      this.say('¡Terrón se deshizo! El camino quedó libre');
    }

    say(msg) { const g = window.gameInstance; if (g && g.showNotification) g.showNotification(msg); }

    wake() {
      this.setState('wake', 70);
      roar();
      shake(6, 600);
      dust(this.cx, FLOOR, 16);
    }

    // ---------------- cuadro a cuadro ----------------
    update(world, player) {
      this.vsq = (this.vsq + (1 - this.sq) * 0.25) * 0.75;
      this.sq += this.vsq;
      this.roll += ((this.state === 'flip' || !this.alive ? 1 : 0) - this.roll) * 0.16;
      if (this.hitCooldown > 0) this.hitCooldown--;
      if (!this.alive) { this.dying(); return; }
      const g = window.gameInstance;
      if (!g || !g.player) return;
      this.stepBlown();
      if (this._net) { this.animT += Math.abs(this.x - (this.px || this.x)) * 0.05; this.px = this.x; this.stepHazards(g); this.touch(g); this.drip(); return; }

      if (this.waterCd > 0) this.waterCd--;
      if (this.wet > 0) this.wet--;
      if (this.dryHint > 0) this.dryHint--;
      this.think(world, player);
      this.stepWind(g);
      this.stepHazards(g);
      this.touch(g);
      this.drip();
    }

    dying() {
      if (this.dyingTimer <= 0) return;
      this.dyingTimer--;
      if (this.dyingTimer % 9 === 0) {
        dust(this.cx + rnd(-55, 55), this.y + rnd(10, this.height), 7);
        squish(0.6);
      }
      if (this.dyingTimer === 0) { thud(1); dust(this.cx, FLOOR - 10, 26); }
    }

    think(world, player) {
      const px = player.x + player.width / 2;
      const dx = px - this.cx;
      const fast = this.angry ? 1.3 : 1;
      this.stateT--;
      switch (this.state) {
        case 'sleep':
          if (!player.dead && Math.abs(dx) < WAKE_DIST) this.wake();
          return;
        case 'wake':
          if (this.stateT <= 0) this.setState('walk', 50);
          break;
        case 'walk': {
          // Camina hacia Ruben y elige el próximo ataque
          if (Math.abs(dx) > 20) this.facing = Math.sign(dx);
          this.vx = this.facing * 1.15 * fast * (Math.abs(dx) > 70 ? 1 : 0);
          this.animT += Math.abs(this.vx) * 0.12;
          if (this.stateT <= 0) this.choose(dx);
          break;
        }
        case 'aim':
          // Rasca el suelo; fija el lado sobre el final
          this.vx = -this.facing * 0.35;
          this.animT += 0.5;
          if (this.stateT > 12 && Math.abs(dx) > 10) this.facing = Math.sign(dx);
          if (this.stateT % 8 === 0) dust(this.cx - this.facing * 40, FLOOR, 4);
          if (this.stateT <= 0) { this.setState('charge', 170); this.vx = this.facing * 3; thud(0.5); }
          break;
        case 'charge': {
          const top = 7.2 * fast * (1 - 0.45 * this.blown * (this.blownDir === -this.facing ? 1 : 0));
          this.vx += (this.facing * top - this.vx) * 0.12;
          this.animT += 0.6;
          if (this.stateT % 5 === 0) dust(this.cx - this.facing * 50, FLOOR, 3);
          if (this.stateT <= 0) this.setState('rest', 40);
          break;
        }
        case 'throwing':
          this.vx = 0;
          if (Math.abs(dx) > 10) this.facing = Math.sign(dx);
          if (this.stateT % 14 === 0 && this.stateT > 0) this.throwBall(dx, player);
          if (this.stateT <= 0) this.setState('rest', 45);
          break;
        case 'crouch':
          this.vx = 0;
          this.sq += (0.78 - this.sq) * 0.3;
          if (this.stateT <= 0) {
            this.setState('leap', 200);
            this.vy = -12.5;
            // Cae más o menos donde está Ruben
            this.vx = Math.max(-8, Math.min(8, dx / 52));
            this.sq = 1.2; this.vsq = 0;
            dust(this.cx, FLOOR, 12);
          }
          break;
        case 'dizzy':
        case 'flip':
          this.vx *= 0.8;
          if (this.stateT <= 0) {
            // Se levanta revolcándose: vuelve a cubrirse de barro
            if (this.state === 'flip') { this.crust = CRUST; this.wet = 0; squish(1); dust(this.cx, FLOOR, 14); }
            this.setState('rest', 36);
          }
          break;
        default:                                    // rest
          this.vx *= 0.8;
          if (this.stateT <= 0) this.setState('walk', this.angry ? 30 : 60);
      }
      this.move(world);
    }

    choose(dx) {
      const moves = ['aim', 'throwing', 'crouch'].filter(m => m !== this.lastMove);
      // De cerca prefiere saltar o embestir; de lejos, tirar barro o embestir
      let m = moves[Math.random() * moves.length | 0];
      if (Math.abs(dx) < 110 && m === 'throwing') m = moves.find(o => o !== 'throwing');
      this.lastMove = m;
      this.vx = 0;
      if (m === 'aim') { this.combo = this.angry ? 1 : 0; this.setState('aim', this.angry ? 34 : 46); roarSmall(); }
      else if (m === 'throwing') this.setState('throwing', this.angry ? 70 : 56);
      else this.setState('crouch', this.angry ? 24 : 34);
    }

    move(world) {
      const room = world.getCurrentRoom();
      this.x += this.vx;
      let wall = 0;
      const lo = GATE_W, hi = room.width - GATE_W - this.width;
      if (this.x < lo) { this.x = lo; wall = -1; } else if (this.x > hi) { this.x = hi; wall = 1; }
      // Pilar de la Tierra en el camino: choca y lo voltea
      for (const pl of room.platforms) {
        if (pl.type !== 'earth' || !pl.state || pl.state === 3 || pl.gate) continue;
        if (this.x < pl.x + pl.w && this.x + this.width > pl.x && this.y + this.height > pl.y + 6) {
          pl.state = 3;
          if (this.state === 'charge') wall = this.facing;
        }
      }
      if (wall && this.state === 'charge' && wall === this.facing) this.crash();

      if (this.y + this.height < FLOOR || this.vy < 0) {
        this.vy = Math.min(13, this.vy + 0.48);
        this.y += this.vy;
      }
      if (this.y + this.height >= FLOOR) {
        const fell = this.vy;
        this.y = FLOOR - this.height;
        this.vy = 0;
        if (this.state === 'leap' && fell > 0) this.land();
      }
    }

    // Contra la pared: mareado (o, enojado, se da vuelta y embiste de nuevo una vez)
    crash() {
      thud(1);
      shake(8, 320);
      dust(this.facing > 0 ? this.x + this.width : this.x, FLOOR - 40, 14);
      this.sq = 0.75; this.vsq = 0;
      this.vx = -this.facing * 3;
      if (this.combo > 0) { this.combo--; this.facing = -this.facing; this.setState('aim', 30); return; }
      this.setState('dizzy', 135);
    }

    land() {
      thud(1);
      shake(8, 280);
      this.sq = 0.7; this.vsq = 0;
      dust(this.cx, FLOOR, 18);
      for (const w of this.waves) { w.on = 1; w.t = 0; w.x = this.cx + w.dir * 50; }
      this.setState('rest', this.angry ? 38 : 56);
    }

    throwBall(dx, player) {
      const b = this.balls.find(o => !o.on);
      if (!b) return;
      const n = this.stateT / 14 | 0;
      const x0 = this.cx + this.facing * 40, y0 = this.y + 6;
      const T = 46 + n * 5;                         // cuadros de vuelo hasta Ruben
      const ty = player.y + player.height / 2;
      b.on = 1; b.back = 0; b.t = 0; b.x = x0; b.y = y0;
      b.vx = Math.max(-9, Math.min(9, (dx - this.facing * 40 + rnd(-34, 34)) / T));
      b.vy = (ty - y0) / T - 0.5 * 0.26 * T;
      this.sq = 1.12; this.vsq = 0;
      squish(0.8);
    }

    // ---------------- viento ----------------
    // Cuánto le sopla cualquier jugador (propio o de la red)
    stepBlown() {
      const WP = window.WindPull;
      let f = 0;
      if (WP && WP.strongestAt) {
        // El punto del cuerpo más cercano al que sopla: es grande, el centro puede quedar lejos
        for (const b of WP.bands()) {
          if (b.mode !== 'push' && b.mode !== undefined) continue;
          const bx = Math.max(this.x + 8, Math.min(this.x + this.width - 8, b.hx + b.dirX * 30));
          const by = Math.max(this.y + 8, Math.min(this.y + this.height - 8, b.hy + b.dirY * 30));
          const k = Math.max(WP.forceFrom(b, bx, by, 14).f, WP.forceFrom(b, this.cx, this.cy, 14).f);
          if (k > f) { f = k; this.blownDir = this.cx >= b.hx ? 1 : -1; }
        }
      }
      this.blown += (f - this.blown) * 0.3;
      if (this.blown < 0.02) this.blown = 0;
    }

    stepWind() {
      if (this.blown < 0.12 || this.state === 'sleep' || this.state === 'flip') return;
      if (this.wet <= 0) {
        if (this.dryHint <= 0 && this.blown > 0.4) { this.dryHint = 600; this.say('El barro seco no se mueve ni con viento'); }
        return;
      }
      const k = this.blown;
      this.crust = Math.max(0, this.crust - 0.62 * k);
      this.hurt(0.5 * k);
      if (!this.alive) return;
      if (Math.random() < 0.5 * k) dust(this.cx + this.blownDir * rnd(10, 60), this.y + rnd(4, 60), 2, '#6e4f34');
      if (this.crust <= 0) {
        // Sin barro que lo ancle, el viento lo da vuelta
        this.setState('flip', 200);
        this.vx = this.blownDir * 5;
        this.vy = -6;
        this.y -= 1;
        this.say('¡Patas arriba!');
        thud(1);
        shake(7, 260);
        this.hurt(24);
      }
    }

    // ---------------- bolas de barro y ondas ----------------
    stepHazards(g) {
      const p = g.player, WP = window.WindPull;
      for (const b of this.balls) {
        if (!b.on) continue;
        b.t++;
        b.vy += 0.26;
        // Soplarle a una bola la devuelve
        if (!b.back && !this._net && WP && WP.strongestAt) {
          const s = WP.strongestAt(b.x, b.y, 12);
          if (s.f > 0.18 && s.band && s.band.mode !== 'pull') {
            b.back = 1;
            b.vx = s.band.dirX * 9;
            b.vy = s.band.dirY * 9 - 1.5;
          }
        }
        b.x += b.vx; b.y += b.vy;
        if (b.t % 4 === 0) dust(b.x, b.y, 1);
        if (b.back) {
          if (b.x > this.x && b.x < this.x + this.width && b.y > this.y && b.y < this.y + this.height) {
            this.splat(b);
            if (!this._net) { this.hitCooldown = 15; this.hurt(20); }
            continue;
          }
        } else if (!p.dead && b.x + 10 > p.x && b.x - 10 < p.x + p.width && b.y + 10 > p.y && b.y - 10 < p.y + p.height) {
          p.takeDamage(3, Math.sign(b.vx || 1) * 5);
          this.splat(b);
          continue;
        }
        if (b.y > FLOOR - 8 || b.x < 0 || b.x > g.world.getCurrentRoom().width) this.splat(b);
      }
      for (const w of this.waves) {
        if (!w.on) continue;
        w.t++;
        w.x += w.dir * 5.2;
        if (w.t % 3 === 0) dust(w.x, FLOOR - 4, 2);
        if (!p.dead && Math.abs(w.x - (p.x + p.width / 2)) < 22 && p.y + p.height > FLOOR - 26) p.takeDamage(4, w.dir * 6);
        if (w.t > 95) w.on = 0;
      }
    }

    splat(b) { b.on = 0; squish(0.6); dust(b.x, b.y, 8); }

    // Tocarlo
    touch(g) {
      const p = g.player;
      if (this.harmless || p.dead) return;
      const m = 8;                                  // la coraza es redonda: las puntas no pegan
      if (p.x + p.width > this.x + m && p.x < this.x + this.width - m && p.y + p.height > this.y + m && p.y < this.y + this.height) {
        const dir = Math.sign(p.x + p.width / 2 - this.cx) || 1;
        p.takeDamage(this.state === 'charge' || this.state === 'leap' ? 6 : 4, dir * 8);
      }
    }

    drip() {
      if (this.wet > 0 && this.wet % 7 === 0) dust(this.cx + rnd(-48, 48), this.y + rnd(30, 70), 1, '#6e4f34');
    }

    // ---------------- multijugador ----------------
    netState() {
      const r = Math.round;
      return [TerronBoss.STATES.indexOf(this.state), r(this.stateT), r(this.crust), this.wet > 0 ? 1 : 0,
        this.balls.map(b => (b.on ? [r(b.x), r(b.y), r(b.vx * 10) / 10, r(b.vy * 10) / 10, b.back] : 0)),
        this.waves.map(w => (w.on ? r(w.x) : 0))];
    }
    applyNetState(s) {
      this._net = true;
      if (!s) return;
      const st = TerronBoss.STATES[s[0]] || 'walk';
      if (st !== this.state) {
        if (st === 'wake') roar();
        if (st === 'dizzy' || (this.state === 'leap' && st === 'rest')) { thud(1); shake(7, 260); }
      }
      this.setState(st, s[1]);
      this.crust = +s[2] || 0;
      this.wet = s[3] ? Math.max(8, this.wet) : 0;
      (s[4] || []).forEach((n, i) => {
        const b = this.balls[i];
        if (!b) return;
        // Ya reventó acá contra este Ruben: no vuelve a aparecer hasta que el anfitrión la suelte
        if (!n) { b.on = 0; b.gone = 0; return; }
        if (!b.on && b.gone) return;
        b.on = 1; b.gone = 1; b.x = +n[0]; b.y = +n[1]; b.vx = +n[2]; b.vy = +n[3]; b.back = n[4] ? 1 : 0;
      });
      (s[5] || []).forEach((x, i) => {
        const w = this.waves[i];
        if (!w) return;
        if (!x) { w.on = 0; return; }
        if (!w.on) w.t = 0;
        w.on = 1; w.x = +x;
      });
    }

    // ---------------- dibujo ----------------
    render(ctx, cam) {
      if (!this.alive && this.dyingTimer <= 0) return;
      const W = this.width, H = this.height;
      const cx = this.cx - cam.x, by = this.y + H - cam.y;
      const f = this.facing;
      const st = this.state, now = Date.now();
      const flash = this.hitCooldown > 9;
      const asleep = st === 'sleep';
      const over = st === 'flip';
      const k = this.crust / CRUST;
      const MUD = flash ? '#fff8ec' : this.wet > 0 ? '#5e4029' : '#94704a';
      const MUD_HI = flash ? '#fff8ec' : this.wet > 0 ? '#8a6848' : '#b8925e';
      const SHELL = flash ? '#fff8ec' : '#3f7f77';
      const SHELL_HI = flash ? '#ffffff' : '#7cc0ae';

      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (!this.alive) {
        const d = 1 - this.dyingTimer / this.DYING_FRAMES;      // se hunde deshecho en barro
        ctx.translate(Math.sin(now * 0.05) * 3 * (1 - d), 0);
        ctx.translate(cx, by); ctx.scale(1 + d * 0.35, Math.max(0.05, 1 - d)); ctx.translate(-cx, -by);
      }
      ctx.fillStyle = 'rgba(40, 22, 10, 0.25)';
      ctx.beginPath(); ctx.ellipse(cx, by + 1, W * 0.5, 5, 0, 0, Math.PI * 2); ctx.fill();

      const shiver = st === 'aim' || st === 'wake' ? Math.sin(now * 0.08) * 2 : this.blown > 0.2 ? Math.sin(now * 0.11) * 3 * this.blown : 0;
      ctx.translate(cx + shiver, by);
      ctx.scale(f * (2 - this.sq), this.sq);
      if (this.roll > 0.01) { ctx.translate(0, -H * 0.5); ctx.rotate(-Math.PI * this.roll); ctx.translate(0, H * 0.5 - 8 * this.roll); }
      if (st === 'aim') ctx.rotate(0.09);
      if (st === 'charge') ctx.rotate(0.05);
      // Desde acá: origen en los pies, +x = adelante

      if (asleep) {
        // Montículo de barro que respira
        const br = 1 + Math.sin(now * 0.002) * 0.03;
        ctx.scale(1, br);
        ctx.fillStyle = MUD; ctx.strokeStyle = OUT; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-66, 0);
        ctx.quadraticCurveTo(-60, -36, -34, -46);
        ctx.quadraticCurveTo(-14, -70, 12, -60);
        ctx.quadraticCurveTo(46, -56, 52, -26);
        ctx.quadraticCurveTo(64, -14, 68, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = MUD_HI;
        ctx.beginPath(); ctx.ellipse(-10, -52, 20, 6, -0.2, 0, Math.PI * 2); ctx.fill();
        // Pasto encima y un cuerno que asoma
        ctx.strokeStyle = '#5c9963'; ctx.lineWidth = 3;
        for (let i = 0; i < 5; i++) { const gx = -26 + i * 9; ctx.beginPath(); ctx.moveTo(gx, -56); ctx.lineTo(gx + 3 - i, -67); ctx.stroke(); }
        ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.fillStyle = '#e9d3a0';
        ctx.beginPath(); ctx.moveTo(48, -22); ctx.quadraticCurveTo(72, -24, 74, -44); ctx.quadraticCurveTo(62, -36, 46, -36); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        return;
      }

      // Patas: tres de cada lado; patas arriba patalean
      for (let i = 0; i < 4; i++) {
        const lx = -38 + i * 24;
        const ph = over || !this.alive ? now * 0.02 + i * 1.7 : this.animT * 2 + i * 2.1;
        const sw = Math.sin(ph) * 7, up = Math.max(0, Math.cos(ph)) * 6;
        ctx.strokeStyle = OUT; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(lx, -20); ctx.quadraticCurveTo(lx + sw * 0.4 + 6, -12, lx + sw, -2 - up); ctx.stroke();
        ctx.strokeStyle = flash ? '#fff8ec' : '#6e4a2a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(lx, -20); ctx.quadraticCurveTo(lx + sw * 0.4 + 6, -12, lx + sw, -2 - up); ctx.stroke();
      }

      // Panza
      ctx.fillStyle = flash ? '#fff8ec' : '#e0b878'; ctx.strokeStyle = OUT; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(-4, -24, 52, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Coraza verde (lo que hay debajo del barro)
      ctx.fillStyle = SHELL;
      ctx.beginPath();
      ctx.moveTo(-58, -20);
      ctx.bezierCurveTo(-62, -66, -34, -84, -4, -84);
      ctx.bezierCurveTo(26, -84, 44, -62, 42, -22);
      ctx.quadraticCurveTo(-8, -10, -58, -20);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = SHELL_HI;
      ctx.beginPath(); ctx.ellipse(-14, -70, 18, 5, -0.25, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-2, -83); ctx.quadraticCurveTo(-14, -48, -10, -16); ctx.stroke();

      // Barro: se va achicando desde arriba hacia el ruedo a medida que el viento lo arranca
      if (k > 0.02) {
        ctx.fillStyle = MUD; ctx.lineWidth = 3;
        const top = -26 - 62 * k;
        ctx.beginPath();
        ctx.moveTo(-62, -16);
        ctx.bezierCurveTo(-68, -24 + (top + 24) * 0.7, -38, top, -4, top);
        ctx.bezierCurveTo(30, top, 48, -24 + (top + 24) * 0.7, 45, -18);
        // Borde de abajo con goterones
        const drop = this.wet > 0 ? 7 + Math.sin(now * 0.006) * 3 : 4;
        for (let i = 0; i < 5; i++) {
          const x1 = 45 - i * 21.4;
          ctx.quadraticCurveTo(x1 - 6, -14 + drop + (i % 2) * 5, x1 - 11, -16);
          ctx.lineTo(x1 - 21.4, -18);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        if (k > 0.35) {
          ctx.fillStyle = MUD_HI;
          ctx.beginPath(); ctx.ellipse(-18, top + 12, 20 * k, 5, -0.25, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(18, top + 24, 8, 4, 0.3, 0, Math.PI * 2); ctx.fill();
          // Grietas del barro seco
          if (this.wet <= 0) {
            ctx.strokeStyle = 'rgba(58, 36, 22, 0.6)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(-40, -40); ctx.lineTo(-32, -50); ctx.lineTo(-36, -60); ctx.moveTo(8, -34); ctx.lineTo(14, -46); ctx.lineTo(8, -54); ctx.stroke();
          }
        }
      }

      // Cabeza con cuerno
      ctx.strokeStyle = OUT; ctx.lineWidth = 3;
      const low = st === 'aim' || st === 'charge' ? 8 : 0;
      ctx.save();
      ctx.translate(46, -30 + low);
      ctx.fillStyle = flash ? '#fff8ec' : '#e9d3a0';
      ctx.beginPath(); ctx.moveTo(8, -12); ctx.quadraticCurveTo(34, -14, 36, -42); ctx.quadraticCurveTo(20, -30, -2, -20); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff8ec' : '#2f625c';
      ctx.beginPath(); ctx.ellipse(2, 0, 20, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const PA = window.PixelArt;
      const out = !this.alive || st === 'dizzy' || over;
      if (out) {
        ctx.strokeStyle = '#fff6df'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(3, -8); ctx.lineTo(11, 0); ctx.moveTo(11, -8); ctx.lineTo(3, 0); ctx.stroke();
      } else {
        ctx.fillStyle = this.angry ? '#ffd76a' : '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(8, -4, 7, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2b1a10';
        ctx.beginPath(); ctx.arc(10.5, -3, 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(-1, -13); ctx.lineTo(16, -8 + (st === 'aim' ? 2 : 0)); ctx.stroke();
      }
      // Mandíbulas
      const bite = st === 'wake' ? Math.abs(Math.sin(now * 0.02)) * 6 : 1;
      ctx.strokeStyle = OUT; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(14, 8); ctx.quadraticCurveTo(26, 8 - bite, 25, 2 - bite); ctx.moveTo(10, 13); ctx.quadraticCurveTo(24, 17 + bite, 27, 10 + bite); ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Mareado: estrellitas
      if (this.alive && (st === 'dizzy' || over)) {
        ctx.save();
        ctx.fillStyle = '#ffe28a'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          const a = now * 0.005 + i * Math.PI / 2;
          const x = cx + (over ? 0 : f * 40) + Math.cos(a) * 30, y = this.y - cam.y - 12 + Math.sin(a) * 7;
          ctx.beginPath();
          for (let j = 0; j < 10; j++) {
            const r = j % 2 ? 3 : 7, b = j * Math.PI / 5 - Math.PI / 2;
            if (j) ctx.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); else ctx.moveTo(x + Math.cos(b) * r, y + Math.sin(b) * r);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
      if (PA && !PA.enabled && this.wet > 0 && this.alive) {
        ctx.save();
        ctx.fillStyle = 'rgba(150, 214, 238, 0.8)';
        for (let i = 0; i < 4; i++) {
          const q = (now * 0.0012 + i * 0.27) % 1;
          ctx.beginPath(); ctx.arc(cx - 42 + i * 28, by - 60 + q * 50, 2.6, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    // Bolas de barro y ondas (fuera de la caja del cuerpo: van aparte)
    renderHazards(ctx, cam) {
      const PA = window.PixelArt;
      for (const b of this.balls) {
        if (!b.on) continue;
        const x = b.x - cam.x, y = b.y - cam.y;
        const paint = (c) => {
          c.save();
          c.fillStyle = b.back ? '#b8925e' : '#7a5a3a'; c.strokeStyle = OUT; c.lineWidth = 2;
          c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#b8925e';
          c.beginPath(); c.arc(x - 3, y - 4, 3.4, 0, Math.PI * 2); c.fill();
          c.restore();
        };
        if (PA) PA.sprite(ctx, x - 18, y - 18, 36, 36, paint); else paint(ctx);
      }
      for (const w of this.waves) {
        if (!w.on) continue;
        const x = w.x - cam.x, y = FLOOR - cam.y, h = 26 * Math.min(1, w.t / 6) * Math.min(1, (96 - w.t) / 20);
        const paint = (c) => {
          c.save();
          c.fillStyle = '#7a5a3a'; c.strokeStyle = OUT; c.lineWidth = 2; c.lineJoin = 'round';
          c.beginPath();
          c.moveTo(x - w.dir * 26, y);
          c.quadraticCurveTo(x - w.dir * 6, y - h * 0.5, x + w.dir * 4, y - h);
          c.quadraticCurveTo(x + w.dir * 14, y - h * 0.8, x + w.dir * 16, y);
          c.closePath(); c.fill(); c.stroke();
          c.restore();
        };
        if (PA) PA.sprite(ctx, x - 34, y - 36, 68, 42, paint); else paint(ctx);
      }
    }
  }
  TerronBoss.STATES = ['sleep', 'wake', 'walk', 'aim', 'charge', 'throwing', 'crouch', 'leap', 'rest', 'dizzy', 'flip'];

  function roarSmall() {
    const SK = window.SoundKit;
    if (SK) SK.tone({ type: 'sawtooth', freq: 96, freqTo: 60, sweep: 0.3, gain: 0.07, release: 0.4, stopAt: 0.45 });
  }

  // ------------------------------------------------------------------ la pelea en la sala
  // Raíces que tapan las salidas mientras dura. Son plataformas `type: 'earth'` (sólidas y que
  // terrain-art.js no pinta) con `gate: true`.
  const gates = [
    { x: 0, y: 0, w: GATE_W, h: FLOOR, type: 'earth', gate: true, k: 0 },
    { x: 0, y: 0, w: GATE_W, h: FLOOR, type: 'earth', gate: true, k: 0 }
  ];
  let gateRoom = null;
  let barK = 0;                  // 0..1: la barra entra y sale
  let ghost = 1;                 // vida "fantasma" que se vacía detrás

  function findBoss(g) {
    for (const e of g.enemies || []) {
      const r = e && (e.real || e);
      if (r instanceof TerronBoss) return r;
    }
    return null;
  }

  function dropGates() {
    if (!gateRoom) return;
    gateRoom.platforms = gateRoom.platforms.filter(p => !p.gate);
    gateRoom = null;
    for (const q of gates) q.k = 0;
  }

  function step(g) {
    const b = findBoss(g);
    const on = !!(b && b.engaged);
    const room = g.world.getCurrentRoom();
    if (on && gateRoom !== room) {
      dropGates();
      gateRoom = room;
      gates[1].x = room.width - GATE_W;
      const p = g.player;
      // Que las raíces no lo agarren adentro
      p.x = Math.max(GATE_W + 1, Math.min(room.width - GATE_W - p.width - 1, p.x));
      room.platforms.push(gates[0], gates[1]);
    } else if (!on && gateRoom) {
      for (const q of gates) dust(q.x + GATE_W / 2, FLOOR - 40, 12);
      dropGates();
    }
    if (gateRoom) for (const q of gates) q.k = Math.min(1, q.k + 0.05);
    barK += ((on ? 1 : 0) - barK) * 0.08;
    if (barK < 0.01) { barK = 0; ghost = 1; }
    if (b) ghost += (b.hp / b.maxHp - ghost) * 0.05;
  }

  function drawGate(ctx, q, cam, left) {
    const x = q.x - cam.x, base = FLOOR - cam.y;
    if (x > 980 || x < -60) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const H = (FLOOR + 10) * q.k;
    for (let i = 0; i < 3; i++) {
      const rx = x + 6 + i * 11;
      const path = () => {
        ctx.beginPath(); ctx.moveTo(rx, base + 4);
        for (let y = 24; y <= H; y += 24) ctx.lineTo(rx + Math.sin(y * 0.03 + i * 2.1) * 7, base - y);
        ctx.stroke();
      };
      ctx.strokeStyle = OUT; ctx.lineWidth = 15; path();
      ctx.strokeStyle = i === 1 ? '#8a5f38' : '#6e4a2a'; ctx.lineWidth = 9; path();
    }
    ctx.fillStyle = '#e9d3a0'; ctx.strokeStyle = OUT; ctx.lineWidth = 2;
    const d = left ? 1 : -1, ex = left ? x + GATE_W : x;
    for (let y = 40; y < H; y += 62) {
      ctx.beginPath(); ctx.moveTo(ex - d * 5, base - y - 7); ctx.lineTo(ex + d * 9, base - y); ctx.lineTo(ex - d * 5, base - y + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBar(ctx, b) {
    const W = 420, x = (960 - W) / 2, y = 505 + (1 - barK) * 50;
    ctx.save();
    ctx.fillStyle = OUT; ctx.fillRect(x - 6, y - 6, W + 12, 24);
    ctx.fillStyle = '#d9a634'; ctx.fillRect(x - 3, y - 3, W + 6, 18);
    ctx.fillStyle = '#2b1a10'; ctx.fillRect(x, y, W, 12);
    ctx.fillStyle = '#f2d29b'; ctx.fillRect(x, y, Math.round(W * Math.max(0, ghost)), 12);
    ctx.fillStyle = b && b.wet > 0 ? '#3f86ad' : '#a8432f';
    ctx.fillRect(x, y, Math.round(W * (b ? Math.max(0, b.hp / b.maxHp) : 0)), 12);
    ctx.font = '600 18px Cinzel, Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = OUT; ctx.fillStyle = '#fff2d0';
    ctx.strokeText('TERRÓN, EL ESCARABAJO DE BARRO', 480, y - 20);
    ctx.fillText('TERRÓN, EL ESCARABAJO DE BARRO', 480, y - 20);
    ctx.restore();
  }

  function render(g, ctx, cam) {
    const b = findBoss(g);
    if (gateRoom && gateRoom === g.world.getCurrentRoom()) { drawGate(ctx, gates[0], cam, true); drawGate(ctx, gates[1], cam, false); }
    if (b) b.renderHazards(ctx, cam);
    if (barK > 0 && !g.activeNote) drawBar(ctx, b);     // el cuadro de texto ocupa el mismo lugar
  }

  function install() {
    const H = window.GameHooks;
    H.onBeforeUpdate.push((g, running) => { if (running) step(g); });
    H.onBeforeRoomLoad.push(() => { dropGates(); barK = 0; ghost = 1; });
    H.onRestartGame.push(() => { defeated = false; dropGates(); barK = 0; });
    H.onRenderWorld.push((g, ctx, cam) => {
      try { render(g, ctx, cam); } catch (e) { console.error('[Terrón]', e); }
    });
  }

  window.TerronBoss = TerronBoss;
  window.Terron = {
    isDefeated: () => defeated,
    // Para spawnEnemies: nada si ya fue vencido
    spawn: (x) => (defeated ? [] : [new TerronBoss(x, FLOOR - 84)]),
    boss: () => findBoss(window.gameInstance),
    fighting: () => !!gateRoom
  };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    try { install(); } catch (e) { console.error('[Terrón] no se pudo iniciar:', e); }
  });
})();
