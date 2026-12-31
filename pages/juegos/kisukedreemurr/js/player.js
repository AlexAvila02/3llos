/**
 * Clase Ruben - El Protagonista
 * Manejo de física fluida, salto regulable, combate cuerpo a cuerpo y agarre/lanzamiento de escombros.
 */
// Búferes fijos para la estela del tajo (sin basura por cuadro): N + 1 puntos (x, y)
const SLASH_N = 18;
const SLASH_OUT = new Float32Array((SLASH_N + 1) * 2);
const SLASH_IN = new Float32Array((SLASH_N + 1) * 2);
// Puntos de la bufanda en pantalla (búfer fijo: sin basura por cuadro)
const CAPE_SCREEN = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
// Equipo que se VE en el sprite (lo elige el Diario, journal.js → player.gear).
// Armas: cómo se dibuja lo que Ruben lleva en la mano. len = largo de la hoja,
// arc = radio de la estela del tajo. Sin arma equipada usa 'espada'.
const WEAPON_LOOKS = {
  espada:   { len: 16.5, arc: 33 },
  cuchillo: { len: 10.5, arc: 26 },
  baston:   { len: 27,   arc: 48 },
  espadon:  { len: 21,   arc: 37 }
};
// Vestimentas: colores que reemplazan los de la túnica / bufanda (y botas) de Ruben.
// Para sumar una prenda: agregar su look acá y el objeto en journal.js (EQUIP, slot 'outfit').
const OUTFIT_LOOKS = {};
// Traza la media luna completa (borde exterior y vuelta por el interior)
function slashShape(ctx) {
  ctx.beginPath();
  ctx.moveTo(SLASH_OUT[0], SLASH_OUT[1]);
  for (let i = 1; i <= SLASH_N; i++) ctx.lineTo(SLASH_OUT[i * 2], SLASH_OUT[i * 2 + 1]);
  for (let i = SLASH_N; i >= 0; i--) ctx.lineTo(SLASH_IN[i * 2], SLASH_IN[i * 2 + 1]);
  ctx.closePath();
}

class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.width = 24;
    this.height = 38;

    // Físicas y movimiento
    this.vx = 0;
    this.vy = 0;
    this.speed = 4.8;
    this.acceleration = 0.55;
    this.friction = 0.82;
    this.gravity = 0.48;
    this.maxFallSpeed = 12;

    // Salto (sin doble salto, pedido del usuario 9/11). Más fuerte que antes (-9.6) para que
    // un solo salto alcance lo que antes pedía doble salto: sube ~144 px (antes 91 + 84 = 175),
    // suficiente para los huecos de las copas (~131 px) sin abrir atajos nuevos.
    this.jumpForce = -12;
    this.standingOn = null;   // plataforma que pisa
    this.dropY = null;        // altura de la rama por la que se está dejando caer
    this.isGrounded = false;
    this.coyoteTime = 0;
    this.walkPhase = 0;   // ciclo de caminata (avanza con la velocidad)
    this.dead = false;

    // Estado y dirección
    this.facing = 1; // 1 = derecha, -1 = izquierda
    this.hp = 20;
    this.maxHp = 20;   // barra de vida de 20 (un golpe enemigo quita 4)
    this.invulnerableTimer = 0;

    // Mecánica de Ataque (Espada)
    this.isAttacking = false;
    this.attackTimer = 0;
    this.attackDuration = Player.SWING_FRAMES;
    this.attackCooldown = 0;
    this.attackBox = { x: 0, y: 0, w: 51, h: 46 };

    this.jumpBuffer = 0;  // cuadros que un salto apretado en el aire sigue en espera

    // Mecánica de Agarre / Lanzamiento
    this.carriedItem = null;

    // Inventario de habilidades y llaves
    this.keys = 0;

    // Pose del brazo extendido con la palma abierta que piden las habilidades (viento, agua):
    // cada una escribe la suya con setArmPose(fuente, pose, ángulo) y se dibuja la más fuerte.
    this.armPoses = {};
    this._arm = { pose: 0, aim: 0 };

    // Cansancio (lo escribe js/stamina.js): { tired, kneel, collapse (0..1), breath (fase) }
    this.fatigue = null;

    // Viento de OTRO jugador (multijugador, lo escribe js/coop-elements.js):
    // { pull, push (0..1), dir (±1, hacia dónde lo lleva el viento) } o null
    this.windHit = null;

    // Modificadores que ajustan las estadísticas del Diario (journal.js → applyPassives)
    this.mods = {
      attackDamage: 1,      // multiplica el daño del tajo
      attackCooldown: 18,   // cuadros entre tajos
      throwDamage: 1,       // multiplica el daño de la piedra lanzada
      throwSpeed: 1,        // multiplica la velocidad horizontal del lanzamiento
      throwLift: 1,         // multiplica la velocidad vertical del lanzamiento
      hurtInvuln: 1,        // multiplica la invulnerabilidad tras un golpe
      blockChance: 0,       // probabilidad (0..1) de bloquear un golpe (Defensa)
      attackRange: 1        // multiplica el alcance del tajo (caja de golpe y distancia)
    };

    // Equipo visible (lo escribe journal.js → applyPassives; el multijugador lo copia a
    // los fantasmas): weapon / outfit = id de WEAPON_LOOKS / OUTFIT_LOOKS, o null
    this.gear = { weapon: null, outfit: null };

    // Estado de animación (solo visual: no afecta física ni hitboxes)
    this.anim = {
      sy: 1, vsy: 0,        // resorte de squash & stretch vertical (sx = 1/sy conserva el volumen)
      sx: 1, vsx: 0,        // resorte horizontal (giros y golpes)
      lean: 0,              // inclinación del cuerpo según la velocidad
      flip: 0,              // voltereta (llegada a las salas de arriba) (1 -> 0)
      hurtFlash: 0,         // cuadros de destello blanco al recibir daño
      swingDir: 1,          // alterna el sentido del tajo (combo arriba/abajo)
      lunge: 0,             // pequeño avance del cuerpo al atacar
      runDust: 0,           // temporizador de bocanadas de polvo al correr
      lastFacing: 1,
      fallSpeed: 0,         // velocidad de caída previa al aterrizaje
      walk: 0,              // 0..1: cuánto del ciclo de caminata se ve (entra y sale suave)
      armX: -7, armY: 27,   // mano libre (relativa al cuerpo), sigue su pose con retraso
      air: 0,               // 0..1: cuánto lleva en el aire (pose de salto / caída)
      deathVy: 0, deathY: 0, deathRot: 0
    };

    // Animación de capa
    this.capePoints = [
      { x: this.x, y: this.y + 16 },
      { x: this.x, y: this.y + 26 },
      { x: this.x, y: this.y + 36 }
    ];
  }

  // Pose del brazo: 0 = normal, 1 = brazo extendido. aim = ángulo relativo a donde mira
  // (0 = adelante, <0 = arriba). Fuentes: 'wind' (wind-pull.js), 'water' (water-power.js).
  setArmPose(source, pose, aim = 0) {
    const s = this.armPoses[source] || (this.armPoses[source] = { pose: 0, aim: 0 });
    s.pose = pose;
    s.aim = aim;
  }
  // La pose más fuerte de este cuadro (objeto reutilizado: no crea basura)
  armPose() {
    let best = null;
    for (const k in this.armPoses) {
      const s = this.armPoses[k];
      if (!best || s.pose > best.pose) best = s;
    }
    this._arm.pose = best ? best.pose : 0;
    this._arm.aim = best ? best.aim : 0;
    return this._arm;
  }

  jump() {
    if (this.dead) return;
    // En el aire: el salto queda "en espera" unos cuadros y sale solo al tocar el suelo
    // (apretar un instante antes de aterrizar ya no se pierde)
    if (!this.isGrounded && this.coyoteTime <= 0) { this.jumpBuffer = 7; return; }
    this.jumpBuffer = 0;
    {
      this.vy = this.jumpForce;
      this.isGrounded = false;
      this.coyoteTime = 0;
      this.jumpHolding = true;   // salto regulable: soltar antes corta la subida
      // Estirón de despegue (el resorte vuelve solo a la forma normal)
      this.anim.sy = 1.28; this.anim.vsy = 0;
      window.soundManager.playJump();
      window.particleSystem.createDust(this.x + this.width / 2, this.y + this.height, 8);
    }
  }

  // Abajo + saltar parado en una rama (`oneWay`): se deja caer. false = no hay por dónde bajar
  dropDown() {
    const plat = this.standingOn;
    if (this.dead || !this.isGrounded || !plat || !plat.oneWay) return false;
    this.dropY = plat.y;
    this.isGrounded = false;
    this.coyoteTime = 0;
    this.jumpBuffer = 0;
    this.vy = 2;
    this.anim.sy = 1.14; this.anim.vsy = 0;
    window.particleSystem.createDust(this.x + this.width / 2, plat.y, 4);
    return true;
  }

  // ¿Sigue apretado el botón de salto? (teclado reasignable o botón A del mando)
  isJumpHeld(keys, cm) {
    if (cm && cm.isActive) {
      if (cm.isActive('jump', keys)) return true;
    } else if (keys && (keys['Space'] || keys['KeyX'])) {
      return true;
    }
    const g = window.gameInstance;
    const pad = g && g.getPad ? g.getPad() : null;
    const b = pad && pad.buttons && pad.buttons[0];
    return !!(b && b.pressed);
  }

  attack(enemies, aim = {}) {
    if (this.attackCooldown > 0 || this.isAttacking || this.dead) return;

    // Dirección del tajo: adelante, arriba, abajo (solo en el aire) o diagonales.
    // aimAng está en el marco de Ruben: 0 = adelante, -90° = arriba, +90° = abajo.
    // aim.angle (rad, mundo; lo pone main.js con el ratón): tajo hacia donde apunta el ratón.
    if (typeof aim.angle === 'number') {
      const cx = Math.cos(aim.angle), sy = Math.sin(aim.angle);
      if (Math.abs(cx) > 0.05) this.facing = cx > 0 ? 1 : -1;
      let a = Math.atan2(sy, Math.abs(cx));               // al marco de Ruben (-90°..90°)
      if (this.isGrounded) a = Math.min(a, Math.PI / 4);  // en el suelo, como mucho abajo-adelante
      this.attackAim = a;
    } else {
      if (aim.right) this.facing = 1;
      if (aim.left) this.facing = -1;
      const horiz = !!(aim.left || aim.right);
      let vert = 0;
      if (aim.up) vert = -1;
      else if (aim.down && !this.isGrounded) vert = 1;
      else if (aim.down && horiz) vert = 1;   // en el suelo: abajo-adelante (barrido bajo)
      if (vert === 0) this.attackAim = 0;
      else if (horiz) this.attackAim = vert * Math.PI / 4;
      else this.attackAim = vert * Math.PI / 2;
    }
    const dirX = this.facing * Math.cos(this.attackAim);
    const dirY = Math.sin(this.attackAim);
    this.isAttacking = true;
    // Con el energizante (js/potions.js) el tajo mismo es más corto: si no, frenaría al siguiente
    this.attackDuration = Math.min(Player.SWING_FRAMES, this.mods.attackCooldown);
    this.attackTimer = this.attackDuration;
    this.attackCooldown = this.mods.attackCooldown;
    // Cada tajo alterna el sentido (combo) y da un pequeño impulso visual
    this.anim.swingDir *= -1;
    this.anim.lunge = 1;
    this.anim.sx = 1.12; this.anim.vsx = 0;
    window.soundManager.playSlash();

    // El tajo golpea durante sus primeros cuadros (no solo en el cuadro del botón): así
    // un enemigo rápido (el dash de la avispa) que entra en la caja un instante después
    // también recibe el golpe. Cada enemigo se golpea como mucho una vez por tajo.
    this.swingId = (this.swingId | 0) + 1;
    this.swingDX = dirX;
    this.swingDY = dirY;
    this.swingFrames = Player.SWING_ACTIVE_FRAMES;
    this.swingConnected = false;
    this.swingHitCheck(enemies);
  }

  // Revisa la caja del tajo actual contra los enemigos (la caja sigue a Ruben)
  swingHitCheck(enemies) {
    if (!enemies) return;
    const dirX = this.swingDX, dirY = this.swingDY;
    let connected = false;

    // Actualizar hitbox de ataque según la dirección (+10% de rango)
    // Caja de golpe centrada a ~37.4 px del cuerpo en la dirección del tajo
    // mods.attackRange (Bastón del Ermitaño: 1.5) agranda la caja y la aleja del cuerpo
    const vertical = Math.abs(dirY) > 0.9;
    const rng = this.mods.attackRange || 1;
    this.attackBox.w = (vertical ? 55 : 51) * rng;
    this.attackBox.h = (vertical ? 51 : 46) * rng;
    const bcx = this.x + this.width / 2 + dirX * 37.4 * rng;
    const bcy = this.y + this.height / 2 + dirY * 39.6 * rng;
    this.attackBox.x = bcx - this.attackBox.w / 2;
    this.attackBox.y = bcy - this.attackBox.h / 2;

    // Comprobar colisión con enemigos
    for (const enemy of enemies) {
      if (!enemy || !enemy.alive || enemy.swingHitId === this.swingId) continue;
      if (
        this.attackBox.x < enemy.x + enemy.width &&
        this.attackBox.x + this.attackBox.w > enemy.x &&
        this.attackBox.y < enemy.y + enemy.height &&
        this.attackBox.y + this.attackBox.h > enemy.y
      ) {
        enemy.swingHitId = this.swingId;
        // La invulnerabilidad del enemigo (15 cuadros) era más larga que el tajo más
        // rápido (12 cuadros): el segundo tajo hacía chispas pero no quitaba vida.
        // El ritmo de la espada ya lo limita el tajo, así que un tajo nuevo siempre pega.
        const real = enemy.real || enemy;   // multijugador: el invitado usa un intermediario
        if (real.hitCooldown > 0) real.hitCooldown = 0;
        const hp0 = real.hp;
        enemy.takeDamage(15 * this.mods.attackDamage, (dirX || this.facing * 0.5) * 8);
        if (!(real.hitCooldown > 0 || real.hp < hp0 || !real.alive)) continue;   // no le entró
        // Chispas en el punto de contacto
        const hx = Math.max(enemy.x, Math.min(enemy.x + enemy.width, this.x + this.width / 2 + dirX * 16));
        const hy = Math.max(enemy.y, Math.min(enemy.y + enemy.height, this.y + this.height / 2 + dirY * 16));
        window.particleSystem.createSlashSparks(hx, hy, this.facing);
        connected = true;
      }
    }
    // Pogo, retroceso y hit-stop solo la primera vez que el tajo conecta
    if (!connected || this.swingConnected) return;
    this.swingConnected = true;
    {
      if (dirY > 0.5 && !this.isGrounded) {
        // Pogo: el tajo hacia abajo rebota a Ruben
        this.vy = -8.6;
        this.jumpHolding = false;
        this.coyoteTime = 0;
      } else if (Math.abs(dirX) > 0.5) {
        // Retroceso sutil al golpear de frente
        this.vx = -this.facing * 2.5;
      }
    }

    // "Hit-stop": congelar unos cuadros al conectar le da peso al golpe
    if (connected && window.gameInstance && window.gameInstance.hitStop) {
      window.gameInstance.hitStop(5);
    }
  }

  interactOrThrow(debrisList) {
    // Si ya tiene un objeto agarrado -> Lanzarlo
    if (this.carriedItem) {
      this.carriedItem.isCarried = false;
      this.carriedItem.isThrown = true;
      this.carriedItem.vx = this.facing * 10 * this.mods.throwSpeed;
      this.carriedItem.vy = -3.8 * this.mods.throwLift;
      // Daño según las virtudes, siempre sobre el daño base de la piedra (antes se
      // duplicaba en cada lanzamiento de la misma piedra: 25, 50, 100...)
      const item = this.carriedItem;
      if (item.baseDamage === undefined) item.baseDamage = item.damage || 25;
      item.damage = item.baseDamage * this.mods.throwDamage;
      window.soundManager.playThrow();
      this.carriedItem = null;
      if (window.gameInstance) window.gameInstance.updateHUD();
      return;
    }

    // Si no tiene objeto -> Buscar escombro cercano en el suelo para levantarlo
    const pickupRadius = 45;
    for (const item of debrisList) {
      if (!item.active || item.isCarried || item.isThrown) continue;
      const dist = Math.hypot(
        (this.x + this.width / 2) - (item.x + item.width / 2),
        (this.y + this.height / 2) - (item.y + item.height / 2)
      );

      if (dist < pickupRadius) {
        item.isCarried = true;
        this.carriedItem = item;
        window.soundManager.playPickup();
        if (window.gameInstance) {
          const grabKey = (window.gameInstance.controlsManager && window.gameInstance.controlsManager.getPrimaryDisplayKey('grab')) || 'K';
          window.gameInstance.showNotification(`¡Objeto recogido! Presiona ${grabKey} para lanzarlo`);
          window.gameInstance.updateHUD();
        }
        break;
      }
    }
  }

  takeDamage(amount, knockback = 0) {
    if (this.invulnerableTimer > 0 || this.dead) return;
    // Defensa (Diario → ESTADÍSTICAS): a veces el golpe no hace daño. Igual activa la
    // invulnerabilidad, así un mismo contacto no tira el dado cada cuadro.
    if (this.mods.blockChance > 0 && Math.random() < this.mods.blockChance) {
      this.invulnerableTimer = Math.round(55 * this.mods.hurtInvuln);
      this.vx = knockback * 0.5;
      if (window.particleSystem) window.particleSystem.createDust(this.x + this.width / 2, this.y + this.height / 2, 8, '#e8dcc0');
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invulnerableTimer = Math.round(55 * this.mods.hurtInvuln);
    if (window.gameInstance && window.gameInstance.runHooks) window.gameInstance.runHooks('onPlayerHurt', amount);
    this.vx = knockback;
    this.vy = -4.5;
    // Destello blanco + aplastamiento por el impacto
    this.anim.hurtFlash = 7;
    this.anim.sx = 0.78; this.anim.vsx = 0;
    if (window.gameInstance) {
      window.gameInstance.damageFlash = 1;
      if (window.gameInstance.hitStop) window.gameInstance.hitStop(4);
    }
    window.soundManager.playHit();
    window.particleSystem.createHitImpact(this.x + this.width / 2, this.y + this.height / 2, 14);
    if (window.gameInstance) {
      window.gameInstance.triggerScreenShake(7, 180);
      window.gameInstance.updateHUD();
    }

    if (this.hp <= 0) {
      if (window.gameInstance) window.gameInstance.killPlayer();
      else this.respawn();
    }
  }

  // fullHeal=true al morir; false al caer al vacío (solo se reubica)
  respawn(fullHeal = true) {
    const rp = (window.gameInstance && window.gameInstance.respawnPoint) || { x: 80, y: 410 };
    if (fullHeal) this.hp = this.maxHp;
    this.x = rp.x;
    this.y = rp.y;
    this.vx = 0;
    this.vy = 0;
    this.invulnerableTimer = 60;
    if (this.carriedItem) {
      this.carriedItem.active = false;
      this.carriedItem = null;
    }
    if (window.gameInstance) {
      window.gameInstance.showNotification(fullHeal ? "Ruben vuelve a levantarse..." : "¡Cuidado con el barranco!");
      window.gameInstance.updateHUD();
    }
  }

  update(world, keys, controlsManager = null) {
    // Control horizontal fluido según configuración de teclas o valor por defecto
    let moveDir = 0;
    const isRight = controlsManager
      ? controlsManager.isActive('moveRight', keys)
      : (keys['ArrowRight'] || keys['KeyD'] || keys['PadRight']);
    const isLeft = controlsManager
      ? controlsManager.isActive('moveLeft', keys)
      : (keys['ArrowLeft'] || keys['KeyA'] || keys['PadLeft']);

    if (isRight) moveDir += 1;
    if (isLeft) moveDir -= 1;

    if (moveDir !== 0) {
      this.vx += moveDir * this.acceleration;
      if (Math.abs(this.vx) > this.speed) {
        this.vx = Math.sign(this.vx) * this.speed;
      }
      this.facing = moveDir;
    } else {
      this.vx *= this.friction;
      if (Math.abs(this.vx) < 0.1) this.vx = 0;
    }

    // Temporizadores
    if (this.invulnerableTimer > 0) this.invulnerableTimer--;
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (this.attackTimer > 0) {
      this.attackTimer--;
      if (this.attackTimer === 0) this.isAttacking = false;
    }
    // Cuadros activos del tajo: sigue buscando enemigos que entren en la caja
    if (this.swingFrames > 0) {
      this.swingFrames--;
      const g = window.gameInstance;
      if (this.swingFrames > 0 && this.isAttacking && !this.dead && g && g.enemies) this.swingHitCheck(g.enemies);
    }

    // Salto regulable: si se suelta el botón mientras sube, la subida se corta
    // (toque corto = saltito, mantener = salto completo)
    if (this.jumpHolding) {
      if (this.vy >= 0) {
        this.jumpHolding = false;
      } else if (!this.isJumpHeld(keys, controlsManager)) {
        this.vy *= 0.5;
        this.jumpHolding = false;
      }
    }

    // Gravedad
    this.vy += this.gravity;
    if (this.vy > this.maxFallSpeed) this.vy = this.maxFallSpeed;

    // Desplazamiento X y colisiones
    this.x += this.vx;
    this.handleHorizontalCollisions(world);

    // Desplazamiento Y y colisiones
    const wasGrounded = this.isGrounded;
    const impactVy = this.vy; // velocidad justo antes de tocar el suelo
    this.y += this.vy;
    this.handleVerticalCollisions(world);

    // Lógica de aterrizaje y coyote time
    if (!wasGrounded && this.isGrounded) {
      // Impacto proporcional a la velocidad de caída
      const impact = Math.min(1, Math.max(0, impactVy) / this.maxFallSpeed);
      window.particleSystem.createDust(this.x + this.width / 2, this.y + this.height, 4 + Math.round(impact * 8));
      if (impact > 0.75) {
        window.particleSystem.createShockwave(this.x + this.width / 2, this.y + this.height, 26, 'rgba(255, 236, 196, 0.8)', 2.5);
      }
      this.anim.sy = 1 - (0.12 + impact * 0.26); this.anim.vsy = 0;
      this.anim.flip = 0;
    }

    if (wasGrounded && !this.isGrounded) {
      this.coyoteTime = 6;
    } else if (this.coyoteTime > 0) {
      this.coyoteTime--;
    }

    // Salto en espera: sale apenas Ruben toca el suelo
    if (this.jumpBuffer > 0) {
      this.jumpBuffer--;
      if (this.isGrounded) this.jump();
    }

    this.stepWalkCycle();

    // Actualizar física de la bufanda
    this.updateCapePhysics();

    // Animación procedural (resortes, inclinación, polvo)
    this.updateAnimation(moveDir);
  }

  // Ciclo de caminata ligado a la velocidad real (no al reloj). Al frenar o saltar la fase
  // no vuelve a 0 de golpe: la amplitud (anim.walk) se apaga y recién ahí se reinicia, así
  // las piernas se acomodan en vez de saltar a la pose de reposo.
  stepWalkCycle() {
    const a = this.anim;
    const moving = this.isGrounded && Math.abs(this.vx) > 0.4;
    if (moving) this.walkPhase += Math.abs(this.vx) * 0.11;
    a.walk += ((moving ? 1 : 0) - a.walk) * (moving ? 0.3 : (this.isGrounded ? 0.2 : 0.4));
    if (!moving && a.walk < 0.03) { a.walk = 0; this.walkPhase = 0; }
    // Pose de aire: entra rápido al despegar y sale rápido al aterrizar
    a.air += ((this.isGrounded ? 0 : 1) - a.air) * (this.isGrounded ? 0.45 : 0.3);
    if (a.air < 0.02) a.air = 0;
  }

  // Resortes amortiguados: dan un rebote orgánico en lugar de cambios bruscos
  updateAnimation(moveDir) {
    const a = this.anim;
    const K = 0.3, DAMP = 0.68;
    a.vsy = (a.vsy + (1 - a.sy) * K) * DAMP;
    a.sy += a.vsy;
    a.vsx = (a.vsx + (1 - a.sx) * K) * DAMP;
    a.sx += a.vsx;

    // Giro: pequeño aplastamiento horizontal al cambiar de dirección + derrape
    if (this.facing !== a.lastFacing) {
      a.sx = 0.8; a.vsx = 0;
      if (this.isGrounded && Math.abs(this.vx) > 1.5) {
        window.particleSystem.createRunPuff(this.x + this.width / 2, this.y + this.height, this.facing, 4);
      }
      a.lastFacing = this.facing;
    }

    // Inclinación hacia donde corre (y hacia atrás al frenar)
    let leanTarget = (this.vx / this.speed) * 0.13;
    if (!this.isGrounded) leanTarget *= 0.6;
    if (moveDir === 0 && this.isGrounded) leanTarget = -(this.vx / this.speed) * 0.08;
    a.lean += (leanTarget - a.lean) * 0.2;

    // Voltereta (llegada a las salas de arriba)
    if (a.flip > 0) a.flip = Math.max(0, a.flip - 1 / 24);
    if (a.lunge > 0) a.lunge = Math.max(0, a.lunge - 1 / 10);
    if (a.hurtFlash > 0) a.hurtFlash--;

    // Bocanadas de polvo al correr, sincronizadas con los pasos
    if (this.isGrounded && Math.abs(this.vx) > 2.5) {
      a.runDust -= Math.abs(this.vx) * 0.11;
      if (a.runDust <= 0) {
        a.runDust = Math.PI; // un paso por medio ciclo de caminata
        window.particleSystem.createRunPuff(this.x + this.width / 2 - this.facing * 6, this.y + this.height, -this.facing, 1);
      }
    } else {
      a.runDust = 0;
    }
  }

  // Animación de derrota estilo cartoon: salta, gira y cae fuera de cuadro
  updateDeath() {
    const a = this.anim;
    a.deathVy += 0.42;
    a.deathY += a.deathVy;
    a.deathRot += 0.16 * this.facing;
  }

  startDeath() {
    const a = this.anim;
    a.deathVy = -7.5;
    a.deathY = 0;
    a.deathRot = 0;
    a.hurtFlash = 8;
  }

  handleHorizontalCollisions(world) {
    for (const plat of world.getPlatforms()) {
      if (plat.oneWay) continue;
      if (
        this.x < plat.x + plat.w &&
        this.x + this.width > plat.x &&
        this.y < plat.y + plat.h &&
        this.y + this.height > plat.y
      ) {
        if (this.vx > 0) {
          this.x = plat.x - this.width;
        } else if (this.vx < 0) {
          this.x = plat.x + plat.w;
        }
        this.vx = 0;
      }
    }
  }

  handleVerticalCollisions(world) {
    this.isGrounded = false;
    this.standingOn = null;
    const prevBottom = this.y + this.height - this.vy;
    if (this.dropY !== null && prevBottom > this.dropY + 1) this.dropY = null;
    for (const plat of world.getPlatforms()) {
      if (plat.oneWay && (plat.y === this.dropY || passesThrough(plat, prevBottom, this.vy))) continue;
      if (
        this.x < plat.x + plat.w &&
        this.x + this.width > plat.x &&
        this.y < plat.y + plat.h &&
        this.y + this.height > plat.y
      ) {
        if (this.vy > 0) {
          this.y = plat.y - this.height;
          this.vy = 0;
          this.isGrounded = true;
          this.standingOn = plat;
        } else if (this.vy < 0) {
          this.y = plat.y + plat.h;
          this.vy = 0;
        }
      }
    }
  }

  updateCapePhysics() {
    // Bufanda: segmentos de largo fijo. El ángulo depende de la velocidad
    // (cuelga quieta, flamea hacia atrás al correr, sube al caer).
    const SEG = 8;
    const anchor = this.capePoints[0];
    anchor.x = this.x + this.width / 2 - this.facing * 3;
    const fg = this.fatigue;
    anchor.y = this.y + 17 + (fg ? 7 * fg.kneel + 2 * fg.collapse : 0);   // de rodillas baja

    // El viento que jala Ruben empuja la bufanda hacia atrás
    let speed = Math.max(Math.min(1, Math.abs(this.vx) / this.speed), this.armPose().pose * 0.95);
    let back = -this.facing;
    // El viento de otro jugador la hace flamear hacia donde sopla
    const wh = this.windHit;
    if (wh) {
      const k = Math.max(wh.pull, wh.push);
      if (k > 0.05) { speed = Math.max(speed, Math.min(1, k * 1.3)); if (k > 0.25) back = wh.dir; }
    }
    const t = Date.now() * 0.008;
    for (let i = 1; i < this.capePoints.length; i++) {
      const prev = this.capePoints[i - 1];
      const cur = this.capePoints[i];
      // 0 rad = horizontal hacia atrás; PI/2 = colgando
      let ang = Math.PI / 2 * (1 - speed * 0.85) + this.vy * 0.06;
      ang += Math.sin(t + i * 1.3) * (0.12 + speed * 0.18);
      ang = Math.max(-0.6, Math.min(Math.PI / 2 + 0.2, ang));
      const tx = prev.x + back * Math.cos(ang) * SEG;
      const ty = prev.y + Math.sin(ang) * SEG;
      cur.x += (tx - cur.x) * 0.5;
      cur.y += (ty - cur.y) * 0.5;
      // Mantener el largo exacto del segmento
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      const d = Math.hypot(dx, dy) || 1;
      cur.x = prev.x + dx / d * SEG;
      cur.y = prev.y + dy / d * SEG;
    }
  }


  render(ctx, camera) {
    // Diseño original de Ruben: joven viajero del reino caído, estilo animación
    // a mano tipo años 50 (formas redondas, contorno cálido, squash & stretch).
    const a = this.anim;
    const sx = this.x - camera.x;
    const sy = this.y - camera.y;
    const cx = sx + this.width / 2;
    const feetY = sy + this.height;
    const t = Date.now() * 0.001;
    const f = this.facing;
    // Pixel art: el contorno lo pone el paso de sprites (PixelArt.sprite); por dentro casi sin
    // líneas, y la cara se arma con píxeles exactos (más abajo, "cara de píxeles")
    const PA = window.PixelArt && window.PixelArt.enabled ? window.PixelArt : null;
    const LW = PA ? 0.7 : 2;
    const flash = a.hurtFlash > 0 && Math.floor(a.hurtFlash / 2) % 2 === 0;
    const idle = this.isGrounded && Math.abs(this.vx) < 0.3 && !this.isAttacking;
    // Pose "Jalar el Aire" (js/wind-pull.js): 0 = normal, 1 = agachado, inclinado hacia atrás,
    // piernas abiertas y la mano libre extendida con la palma abierta tirando del viento
    const arm = this.armPose();
    const wp = arm.pose;
    // Viento de otro jugador (js/coop-elements.js): arrastrado (pull) o empujado (push).
    // whd = hacia dónde lo lleva el viento. Arrastrado: se echa atrás resistiendo, clava los
    // talones y manotea hacia atrás. Empujado: se inclina contra el viento y se tapa la cara.
    const wh = this.dead ? null : this.windHit;
    const whp = wh ? wh.pull : 0, whs = wh ? wh.push : 0, whd = wh ? wh.dir : 0;
    const blown = Math.max(whp, whs);
    const windTremble = (wp ? Math.sin(t * 47) * 0.5 * wp : 0) + (blown > 0.02 ? Math.sin(t * 39) * 0.7 * blown : 0);
    // Cansancio (js/stamina.js): cansado (respira rápido y suda), de rodillas sosteniendo el
    // poder con una mano y apoyado en la espada, o tirado con las dos manos en el suelo
    const fg = this.dead ? null : this.fatigue;
    const tired = fg ? fg.tired : 0;
    const kn = fg ? fg.kneel : 0;
    const col = fg ? fg.collapse : 0;
    const brW = fg ? Math.sin(fg.breath) : Math.sin(t * 2.6);   // onda de respiración
    const drop = 7 * kn + 2 * col;                                // el cuerpo baja al arrodillarse

    // Squash & stretch: resorte (aterrizaje/salto/golpe) + estirón por velocidad vertical
    let stretchY = a.sy;
    if (!this.isGrounded && !this.dead) stretchY *= 1 + Math.min(0.12, Math.abs(this.vy) * 0.011);
    // Respiración: suave en reposo; cansado, de rodillas o en el suelo cada vez más honda
    const breathAmp = (idle ? 0.018 : 0) + 0.022 * tired + 0.012 * kn + 0.02 * col;
    if (breathAmp) stretchY *= 1 + brW * breathAmp;
    if (wp) stretchY *= 1 - 0.1 * wp;                   // se agacha para afirmarse
    if (whs) stretchY *= 1 - 0.08 * whs;                // empujado: se encoge contra el viento
    const scaleY = stretchY * (1 + (1 - a.sx) * 0.5);
    const scaleX = a.sx / stretchY;

    // Balanceo al caminar: el cuerpo rebota dos veces por ciclo (wk = amplitud del paso)
    const wk = a.walk || 0, wph = this.walkPhase, air = a.air || 0;
    const bob = -Math.abs(Math.sin(wph)) * 2.5 * wk;
    const lungeK = Math.sin(a.lunge * Math.PI);          // 0 → 1 → 0 durante el tajo
    // Aterrizaje: mientras el cuerpo está aplastado, los pies se abren
    const landSpread = this.isGrounded ? Math.max(0, 1 - a.sy) * 9 : 0;
    // Pequeño avance del cuerpo al lanzar el tajo
    const lungeX = f * lungeK * 3;

    const OUT = '#3a2416';      // contorno marrón cálido (tinta de animación)
    const W = '#fff8ec';        // color del destello de daño
    const SKIN = flash ? W : '#f2c79b';
    const HAIR = flash ? W : '#b5562b';     // pelo cobrizo
    const pal = this.palette;               // colores propios (multijugador: cada jugador el suyo)
    const gear = this.gear || {};
    const fit = OUTFIT_LOOKS[gear.outfit] || null;   // vestimenta equipada (Diario)
    const TUNIC = flash ? W : (fit && fit.tunic) || (pal && pal.tunic) || '#3f7d5a';    // túnica verde bosque
    const SCARF = flash ? W : (fit && fit.scarf) || (pal && pal.scarf) || '#d9a634';    // bufanda mostaza (el color de la familia)
    const BOOT = flash ? W : (fit && fit.boot) || (PA ? '#8f552b' : '#6b3f22');

    // Sombra de contacto en el suelo (se encoge al aplastarse/estirarse)
    if (this.isGrounded && !this.dead) {
      ctx.save();
      ctx.fillStyle = 'rgba(40, 22, 10, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx + lungeX, feetY + 1, 11 * scaleX, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (!flash && !this.dead && this.invulnerableTimer > 0 && Math.floor(this.invulnerableTimer / 4) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = LW;
    ctx.strokeStyle = OUT;

    // Derrota: Ruben salta y gira hacia afuera del cuadro
    if (this.dead) {
      const pcx = cx, pcy = sy + this.height / 2 + a.deathY;
      ctx.translate(0, a.deathY);
      ctx.translate(pcx, pcy - a.deathY);
      ctx.rotate(a.deathRot);
      ctx.translate(-pcx, -(pcy - a.deathY));
    }

    // Escalado desde los pies (squash & stretch) + inclinación + avance del tajo
    ctx.translate(cx + lungeX + windTremble, feetY);
    const bodyRot = a.lean - f * 0.17 * wp + f * (0.07 * kn + 0.24 * col) - whd * (0.26 * whp + 0.2 * whs);
    ctx.rotate(bodyRot);
    ctx.scale(scaleX, scaleY);
    ctx.translate(-cx, -feetY);

    // Voltereta alrededor del centro del cuerpo (con aceleración y frenado)
    if (a.flip > 0) {
      const p = 1 - a.flip;
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const pcy = sy + this.height / 2;
      ctx.translate(cx, pcy);
      ctx.rotate(e * Math.PI * 2 * f);
      ctx.translate(-cx, -pcy);
    }

    // 1. Cola de la bufanda (cinta que se afina)
    {
      const P = CAPE_SCREEN;
      for (let i = 0; i < 3; i++) { P[i].x = this.capePoints[i].x - camera.x - lungeX; P[i].y = this.capePoints[i].y - camera.y + bob; }
      ctx.fillStyle = SCARF;
      ctx.beginPath();
      ctx.moveTo(P[0].x, P[0].y - 3);
      ctx.quadraticCurveTo(P[1].x, P[1].y - 2.5, P[2].x, P[2].y - 1);
      ctx.lineTo(P[2].x, P[2].y + 1.5);
      ctx.quadraticCurveTo(P[1].x, P[1].y + 2.5, P[0].x, P[0].y + 3);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }

    // 2. Piernas y botas: paso alternado (un pie adelante y levantado).
    //    En el aire: al subir, la rodilla de adelante arriba y la otra pierna estirada atrás;
    //    al caer, piernas abiertas que patalean buscando el suelo. Al atacar da un paso
    //    adelante; al aterrizar los pies se abren con el aplastamiento.
    ctx.fillStyle = BOOT;
    const rising = this.vy < -1;
    const fallK = this.dead ? 0 : Math.min(1, Math.max(0, this.vy) / 7) * air;
    for (let k = -1; k <= 1; k += 2) {
      const front = k === f;
      const ph = wph + (k === 1 ? 0 : Math.PI);
      const stepX = Math.cos(ph) * 4.5 * f * wk;
      const lift = Math.max(0, Math.sin(ph)) * 3.5 * wk;
      let airTuck = 0, airX = 0, airAng = 0;
      if (air > 0) {
        if (rising) {
          airTuck = (front ? 6.5 : 1.5) * air;
          airX = f * (front ? 2.5 : -3.5) * air;
          airAng = f * (front ? -0.35 : 0.45) * air;
        } else {
          const kick = Math.sin(t * 15 + k * 1.6) * 1.6 * fallK;
          airTuck = (1.5 + kick) * air;
          airX = k * (1.5 + 3 * fallK) * air;
          airAng = k * 0.3 * fallK;
        }
      }
      // Arrastrado: los pies se adelantan hacia donde lo jalan con la punta levantada (talones
      // clavados); empujado: se abren para afirmarse
      const footAng = -Math.sin(ph) * 0.25 * f * wk + airAng - whd * 0.35 * whp;
      let fx = cx + k * (4 + 3.2 * wp + landSpread * 0.5 + 2.2 * whs) + stepX + airX + f * 0.8 + (front ? f * 3.5 * lungeK : -f * 1.5 * lungeK) + whd * 3 * whp;
      let fy = feetY - 3 - lift - airTuck, rx = 5, ry = 3.5;
      if (kn > 0.01) {
        // De rodillas: el pie de adelante plantado, la otra pierna con la canilla en el suelo
        fx += ((front ? cx + f * 7 : cx - f * 8) - fx) * kn;
        fy += ((front ? feetY - 3 : feetY - 2.6) - fy) * kn;
        rx += ((front ? 5 : 6.8) - rx) * kn;
        ry += ((front ? 3.5 : 2.7) - ry) * kn;
      }
      ctx.beginPath();
      ctx.ellipse(fx, fy, rx, ry, footAng, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }

    // Todo lo de arriba de las piernas rebota con el paso
    ctx.translate(0, bob + drop);
    // Altura del suelo en este marco (ya inclinado y bajado), para apoyar manos y espada
    const tanRot = Math.tan(bodyRot);
    const groundAt = (x) => feetY - drop - bob - (x - cx) * tanRot;

    // 3. Cuerpo: túnica en forma de pera con cinturón (el ruedo flamea al moverse).
    //    De rodillas el ruedo se apoya en el suelo y se abre sobre las piernas.
    const hemSwing = Math.sin(wph * 2) * 1.2 * wk - (this.vx / this.speed) * 1.5;
    const hemY = feetY - 5 - drop + 4 * kn;
    const flare = 3 * kn;
    ctx.fillStyle = TUNIC;
    ctx.beginPath();
    ctx.moveTo(cx - 6, sy + 17);
    ctx.quadraticCurveTo(cx - 12 - flare + hemSwing, hemY + 1, cx - 9 - flare + hemSwing, hemY);
    ctx.lineTo(cx + 9 + flare + hemSwing, hemY);
    ctx.quadraticCurveTo(cx + 12 + flare + hemSwing, hemY + 1, cx + 6, sy + 17);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Rodilla de adelante levantada
    if (kn > 0.35) {
      ctx.beginPath();
      ctx.ellipse(cx + f * 7.5, groundAt(cx + f * 7.5) - 8.5, 4.6, 3.8, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = BOOT;
    ctx.fillRect(cx - 10, Math.min(sy + 28, hemY - 4), 20, 3);

    // Morral con las notas de Angelo (se mece con el paso)
    const bagSwing = Math.sin(wph + 0.6) * 1.2 * wk + Math.max(-1.5, Math.min(1.5, -this.vy * 0.15)) * air;
    ctx.fillStyle = flash ? W : '#c08a4e';
    ctx.beginPath();
    ctx.roundRect(cx - f * 9 - 4 - f * bagSwing * 0.5, sy + 24 + Math.abs(bagSwing) * 0.4, 8, 7, 2);
    ctx.fill(); ctx.stroke();

    // 3b. Brazo libre (el otro lleva la espada). Se mece al revés que las
    //     piernas, se abre para equilibrarse en el aire, se echa atrás en el tajo y sube a
    //     sostener la piedra. Sigue su pose con retraso (follow-through). Con los poderes
    //     o agotado en el suelo, ese brazo se dibuja más abajo (4b / 4c).
    if (wp <= 0.02 && col <= 0.05) {
      let tx = -7, ty = 27;                                   // colgando junto al cuerpo
      tx += Math.sin(wph) * 4.5 * wk; ty -= Math.abs(Math.sin(wph)) * 1.2 * wk;
      if (air > 0 && !this.dead) {
        if (rising) { tx += -3 * air; ty += -7 * air; }       // al subir: atrás y arriba
        else { tx += -4 * air; ty += (-13 - Math.sin(t * 15) * 1.5) * air * (0.4 + 0.6 * fallK); }  // al caer: aletea arriba
      }
      if (this.isAttacking) { tx = -11.5; ty = 23; }          // contrapeso del tajo
      if (this.carriedItem) { tx = -10; ty = -3; }            // sostiene la piedra sobre la cabeza
      if (blown > 0.05 && !this.carriedItem) {
        // Arrastrado: manotea hacia atrás (lejos de quien lo jala). Empujado: se tapa la cara.
        const bx = whp >= whs ? -whd * f * 12 : -whd * f * 8.5;
        const by = whp >= whs ? 11 + Math.sin(t * 17) * 5 : 8 + Math.sin(t * 31) * 0.8;
        tx += (bx - tx) * blown; ty += (by - ty) * blown;
      }
      if (kn > 0.01) { tx += (-9 - tx) * kn; ty += (25 - ty) * kn; }
      if (this.dead) { tx = -10; ty = 12; }
      a.armX += (tx - a.armX) * 0.3; a.armY += (ty - a.armY) * 0.3;
      const ax0 = cx - f * 5, ay0 = sy + 20;
      const ax1 = cx + f * a.armX, ay1 = sy + a.armY;
      ctx.strokeStyle = OUT; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      ctx.strokeStyle = flash ? W : TUNIC;
      ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.fillStyle = SKIN;
      ctx.beginPath(); ctx.arc(ax1, ay1, 2.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = LW;
    }

    // 4. Brazo y espada. Al atacar, la espada barre por delante (alternando arriba/abajo).
    const shoulderX = cx + f * 6, shoulderY = sy + 21;
    const UP = -1.9, DOWN = 1.1;
    let swordAng; // ángulo de la hoja (0 = hacia adelante)
    if (this.isAttacking) {
      const p = 1 - this.attackTimer / this.attackDuration;
      const e = 1 - Math.pow(1 - p, 4); // arranque explosivo, frenada suave
      const from = a.swingDir === 1 ? UP : DOWN;
      const to = a.swingDir === 1 ? DOWN : UP;
      swordAng = from + (to - from) * e + (this.attackAim || 0);
    } else {
      // Reposo: la espada respira y acompaña el paso
      // (en el aire: sube al saltar y queda en alto al caer, lista para el tajo hacia abajo)
      swordAng = -1.25 + Math.sin(wph) * 0.15 * wk + (idle ? Math.sin(t * 2.6) * 0.04 : 0) +
        (rising ? 0.25 : -0.35 * fallK) * air;
    }
    // Jalando el aire: la espada baja y queda atrás
    if (wp) swordAng += (2.05 - swordAng) * wp;
    let hx = shoulderX + f * Math.cos(swordAng * 0.5) * 5;
    let hy = shoulderY + Math.sin(swordAng * 0.5) * 5 + 2;
    if (kn > 0.01) {
      // De rodillas: la espada clavada adelante, Ruben se apoya en ella.
      // En el suelo: la espada cae plana y la mano queda apoyada en el piso.
      const px = cx + f * 9, py = shoulderY + 2;
      const pAng = Math.asin(Math.max(0.2, Math.min(1, (groundAt(px + f * 8) - py) / 16.5)));
      const cxH = cx + f * 9.5;
      const tx = px + (cxH - px) * col;
      const ty = py + (groundAt(cxH) - 2.5 - py) * col;
      const tAng = pAng + (0.06 - pAng) * col;
      hx += (tx - hx) * kn;
      hy += (ty - hy) * kn;
      swordAng += (tAng - swordAng) * kn;
    }
    // Arma en la mano: la del equipo del Diario (gear.weapon) o la espada de siempre
    if (gear.weapon === 'cuchillo') this.renderKnife(ctx, hx, hy, swordAng, f, flash, OUT, W);
    else if (gear.weapon === 'baston') this.renderStaff(ctx, hx, hy, swordAng, f, flash, OUT, W);
    else if (gear.weapon === 'espadon') this.renderKingSword(ctx, hx, hy, swordAng, f, flash, OUT, W);
    else if (gear.weapon !== 'ninguna') {   // 'ninguna' = manos vacías (de chico, en flashbacks.js)
      // Hoja
      ctx.strokeStyle = flash ? W : '#e4e9ee';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + f * Math.cos(swordAng) * 16.5, hy + Math.sin(swordAng) * 16.5);
      ctx.stroke();
      // Filete de tinta por el centro (en pixel art partía la hoja en pedacitos)
      if (!PA) { ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke(); }
      // Guarda
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = flash ? W : '#8a5a2b';
      const gx = -Math.sin(swordAng) * 3, gy = Math.cos(swordAng) * 3;
      ctx.beginPath();
      ctx.moveTo(hx - f * gx, hy - gy);
      ctx.lineTo(hx + f * gx, hy + gy);
      ctx.stroke();
    }
    ctx.strokeStyle = OUT;
    ctx.lineWidth = LW;
    // Mano
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.arc(hx, hy, 3, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // 4b. Brazo libre extendido hacia adelante con la palma abierta (Jalar el Aire)
    if (wp > 0.02) {
      const reach = 6 + 9 * wp;
      // arm.aim: hacia dónde apunta la palma (ratón / stick derecho), 0 = adelante, <0 = arriba
      const rel = arm.aim * wp;
      const ca = Math.cos(rel), sa = Math.sin(rel);
      const ax0 = cx + f * 1, ay0 = sy + 20;
      const ax1 = ax0 + f * ca * (reach - 1), ay1 = ay0 - 1.5 * ca + sa * (reach - 1) + Math.sin(t * 21) * 0.5 * wp;
      ctx.lineCap = 'round';
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      ctx.strokeStyle = TUNIC;
      ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      // Dedos abiertos (abanico) y palma
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.2;
      for (let i = -1.5; i <= 1.5; i += 1) {
        const ang = rel + i * 0.42;
        const bx = ax1 + f * 2 * ca, by = ay1 + 2 * sa;
        const fx = ax1 + f * (2.2 * ca + Math.cos(ang) * 4.2), fy = ay1 + 2.2 * sa + Math.sin(ang) * 4.2;
        ctx.strokeStyle = OUT; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(fx, fy); ctx.stroke();
        ctx.strokeStyle = SKIN; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(fx, fy); ctx.stroke();
      }
      ctx.fillStyle = SKIN;
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(ax1 + f * 1.5 * ca, ay1 + 1.5 * sa, 2.8, 3.4, f * rel, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = LW;
    }

    // 4c. En el suelo: la otra mano también apoyada en el piso
    if (col > 0.05 && wp < 0.5) {
      const ax0 = cx + f * 1, ay0 = sy + 20;
      const ax1 = ax0 + (cx + f * 3.5 - ax0) * col;
      const ay1 = ay0 + (groundAt(cx + f * 3.5) - 2.5 - ay0) * col;
      ctx.lineCap = 'round';
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      ctx.strokeStyle = TUNIC;
      ctx.lineWidth = 3.8;
      ctx.beginPath(); ctx.moveTo(ax0, ay0); ctx.lineTo(ax1, ay1); ctx.stroke();
      ctx.fillStyle = SKIN;
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(ax1 + f * 1.5, ay1 + 0.5, 3.4, 2.3, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = LW;
    }

    // 5. Nudo de la bufanda al cuello
    ctx.fillStyle = SCARF;
    ctx.beginPath();
    ctx.ellipse(cx, sy + (PA ? 19.5 : 17), PA ? 9 : 8, PA ? 4 : 3.5, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // 6. Cabeza redonda grande (proporciones de cartoon). Se retrasa un poco
    //    respecto del cuerpo ("follow-through") para que el movimiento se sienta vivo.
    const headLag = -a.lean * 6;
    // Cansado: los hombros suben y bajan con cada respiración; en el suelo, cabeza gacha
    const heave = brW * (idle ? 0.4 : 0) + brW * (0.7 * tired + 0.5 * kn + 0.6 * col);
    const headY = sy + 7 + heave + 4.5 * col;
    const hcx = cx + headLag + f * 3.5 * col;
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.ellipse(hcx, headY, 10, 10.5, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (PA && !flash) {
      // Sombra bajo la barbilla: separa la cara de la bufanda sin usar tinta
      ctx.strokeStyle = '#d08a5e'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(hcx, headY, 9.2, 0.6, Math.PI - 0.6); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = LW;
    }

    // Pelo cobrizo despeinado con mechón al frente (el mechón rebota con el movimiento)
    const tuft = Math.sin(t * 9) * (Math.abs(this.vx) / this.speed) * 1.2 + Math.max(-2, Math.min(2, this.vy * 0.25));
    ctx.fillStyle = HAIR;
    ctx.beginPath();
    // Todas las coordenadas X se espejan con f para que el peinado se vea igual a ambos lados
    ctx.moveTo(hcx - 10 * f, headY - 1);
    ctx.quadraticCurveTo(hcx - 9 * f, headY - 13, hcx + 1 * f, headY - 11);
    ctx.quadraticCurveTo(hcx + 12 * f + whd * 6 * blown, headY - 16 - tuft - 2.5 * blown + Math.sin(t * 23) * 1.5 * blown, hcx + 5 * f, headY - 7);
    ctx.quadraticCurveTo(hcx + 10 * f, headY - 6, hcx + 10 * f, headY - 1);
    ctx.quadraticCurveTo(hcx, headY - 6, hcx - 10 * f, headY - 1);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Ojos grandes y expresivos con brillo (parpadeo natural cada ~3 s)
    const blink = (t % 3.4) < 0.11;
    const hurt = a.hurtFlash > 0 || (this.invulnerableTimer > 40 && !this.dead);
    const ex = hcx + f * 3;
    const lookY = Math.max(-1, Math.min(1.2, this.vy * 0.15)); // mira hacia donde va
    const pantK = tired > 0.3 && !hurt && !this.dead ? 0.5 + 0.5 * brW : 0;
    if (PA) {
      // Cara de píxeles: ojos de 1×3 (cerrados: 1×1) y boca
      let eyes = ['K.K', 'K.K', 'K.K'];
      if (this.dead || hurt) eyes = ['K.K', 'K.K', '...'];
      else if (blink || this.asleep || col > 0.5 || whs > 0.4 || tired > 0.6) eyes = ['...', '...', 'K.K'];
      const open = this.isAttacking || hurt || this.dead || whp > 0.4 || wp > 0.35 || pantK > 0.55;
      PA.stamp(ctx, ex, headY + 2.5, [...eyes, open ? '.M.' : '...'], { K: '#2b1712', M: '#7a2a20' });
      if (tired > 0.3 && !this.dead) PA.stamp(ctx, hcx - f * 9, headY - 5 + ((t * (0.7 + kn * 0.6)) % 1) * 8, ['b', 'b'], { b: '#85d7f8' });
    }
    if (!PA) {
    for (let k = -1; k <= 1; k += 2) {
      const exx = ex + k * 3.5;
      if (this.dead) {
        // Ojos en cruz de cartoon
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(exx - 2, headY - 1); ctx.lineTo(exx + 2, headY + 3);
        ctx.moveTo(exx + 2, headY - 1); ctx.lineTo(exx - 2, headY + 3);
        ctx.stroke();
        ctx.lineWidth = LW;
      } else if (hurt) {
        // Ojos apretados por el golpe ( > < )
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(exx - 2 * k, headY - 1); ctx.lineTo(exx + 2 * k, headY + 1); ctx.lineTo(exx - 2 * k, headY + 3);
        ctx.stroke();
        ctx.lineWidth = LW;
      } else if (whs > 0.4) {
        // Empujado por el viento: ojos entrecerrados con fuerza
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(exx - 2.4, headY + 0.4); ctx.quadraticCurveTo(exx, headY + 2, exx + 2.4, headY + 0.4);
        ctx.moveTo(exx - 2.2, headY - 2.2 - k * 0.6); ctx.lineTo(exx + 2.2, headY - 2.2 + k * 0.6);
        ctx.stroke();
        ctx.lineWidth = LW;
      } else if (blink || this.asleep || col > 0.5) {
        // Parpadeo, o en el suelo: ojos cerrados con fuerza, mirando abajo
        ctx.beginPath();
        if (col > 0.5) ctx.arc(exx, headY + 1, 2, 0.15, Math.PI - 0.15);
        else { ctx.moveTo(exx - 2, headY + 1); ctx.lineTo(exx + 2, headY + 1); }
        ctx.stroke();
      } else {
        // Arrastrado: ojos muy abiertos de susto, con la pupila chiquita
        const wide = 1 + 0.25 * whp;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(exx, headY + 1, 2.6 * wide, 3.4 * wide, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1; ctx.stroke(); ctx.lineWidth = LW;
        ctx.fillStyle = '#2b1a10';
        ctx.beginPath();
        ctx.arc(exx + f * 0.8 * (1 - whp) + whd * whp, headY + 1.5 + lookY, 1.6 - 0.55 * whp, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(exx + f * 0.8 + 0.6, headY + 0.8 + lookY, 0.6, 0, Math.PI * 2);
        ctx.fill();
        if (tired > 0.3) {
          // Párpados caídos de cansancio (cubren la parte de arriba del ojo)
          //  caídos hacia afuera (cara de agotado, no de enojo) y cejas preocupadas
          const lidY = headY + 1 - 3.4 + 3.4 * (0.35 + 0.3 * Math.min(1, kn));
          const inX = exx - k * 2.8, outX = exx + k * 2.8;
          const inY = lidY - 0.9, outY = lidY + 1.1;
          ctx.fillStyle = SKIN;
          ctx.beginPath();
          ctx.moveTo(inX, headY - 3.2); ctx.lineTo(outX, headY - 3.2);
          ctx.lineTo(outX, outY); ctx.lineTo(inX, inY);
          ctx.closePath();
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(inX, inY); ctx.lineTo(outX, outY);
          ctx.moveTo(exx - k * 2.4, headY - 4.6); ctx.lineTo(exx + k * 2, headY - 3.6);
          ctx.stroke();
          ctx.lineWidth = LW;
        }
      }
    }
    // Gota de sudor que resbala por la sien
    if (tired > 0.3 && !this.dead) {
      const slide = (t * (0.7 + kn * 0.6)) % 1;
      const dx = hcx - f * 8.5, dy = headY - 4 + slide * 6;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, tired) * (1 - slide * 0.6);
      ctx.fillStyle = '#85d7f8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dx, dy - 3.2);
      ctx.quadraticCurveTo(dx + 2.2, dy, dx, dy + 1.6);
      ctx.quadraticCurveTo(dx - 2.2, dy, dx, dy - 3.2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Mejillas y boca (sonrisa decidida / grito al atacar / mueca al recibir daño)
    ctx.fillStyle = 'rgba(224, 120, 100, 0.45)';
    ctx.beginPath();
    ctx.arc(ex - 6, headY + 5, 2, 0, Math.PI * 2);
    ctx.arc(ex + 6, headY + 5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.3;
    const pant = tired > 0.3 && !hurt && !this.dead ? (0.5 + 0.5 * brW) * (0.6 + 0.25 * kn + 0.25 * col) : 0;
    if (whp > 0.4 && !hurt) {
      // Arrastrado: grito con la boca bien abierta (tiembla)
      ctx.fillStyle = '#5a2418';
      ctx.beginPath();
      ctx.ellipse(ex + f * 1.2, headY + 6.4, 2 + Math.sin(t * 29) * 0.3, 2.6 * whp + 0.6, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (whs > 0.4 && !hurt) {
      // Empujado: dientes apretados contra el viento
      ctx.fillStyle = '#fff8ec';
      ctx.beginPath();
      ctx.roundRect(ex + f * 1.2 - 2.8, headY + 4.8, 5.6, 2.6, 1.2);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(ex + f * 1.2 - 2.4, headY + 6.1); ctx.lineTo(ex + f * 1.2 + 2.4, headY + 6.1); ctx.stroke();
      ctx.lineWidth = 1.3;
    } else if (wp > 0.35 && !hurt && !this.dead) {
      // Boca en "O": está aspirando el aire con fuerza (y jadea si está cansado)
      ctx.fillStyle = '#5a2418';
      ctx.beginPath();
      ctx.ellipse(ex + f * 1.5, headY + 6, 1.6 + wp * 0.4, 2 + wp * 0.6 + pant * 0.5, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (pant > 0 && !this.isAttacking) {
      // Jadeo: boca abierta que se abre y cierra con la respiración
      ctx.fillStyle = '#5a2418';
      ctx.beginPath();
      ctx.ellipse(ex + f * 1.2, headY + 6, 1.8, 0.8 + pant * 1.3, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (this.isAttacking || hurt || this.dead) {
      ctx.fillStyle = '#5a2418';
      ctx.beginPath();
      ctx.ellipse(ex + f, headY + 6, 1.8, this.isAttacking ? 2.2 : 1.4, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ex + f, headY + 5, 2.2, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    }

    ctx.restore();

    // 7. Estela del corte ("smear"): media luna que se afina hacia la cola
    if (this.isAttacking && !this.dead) this.renderSlashTrail(ctx, cx + lungeX, sy + 21 + bob);
  }

  // Cuchillo de caza (equipo del Diario): mango de madera con remaches, virola de bronce y
  // hoja corta de lomo recto y panza curva. (u, v) = a lo largo de la hoja / hacia el filo,
  // espejado con f igual que la espada.
  renderKnife(ctx, hx, hy, ang, f, flash, OUT, W) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const X = (u, v) => hx + f * (c * u - s * v);
    const Y = (u, v) => hy + s * u + c * v;
    const L = WEAPON_LOOKS.cuchillo.len;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Mango (asoma por detrás del puño)
    ctx.strokeStyle = OUT; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(X(-5, 0), Y(-5, 0)); ctx.lineTo(X(1, 0), Y(1, 0)); ctx.stroke();
    ctx.strokeStyle = flash ? W : '#7a4a2b'; ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = flash ? W : '#e9c46a';
    ctx.beginPath(); ctx.arc(X(-3.6, 0), Y(-3.6, 0), 0.8, 0, Math.PI * 2); ctx.fill();
    // Hoja: lomo recto hasta la punta y panza curva de vuelta a la base
    ctx.fillStyle = flash ? W : '#dfe5ea';
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(X(1.6, -1.5), Y(1.6, -1.5));
    ctx.lineTo(X(L, -0.9), Y(L, -0.9));
    ctx.quadraticCurveTo(X(L * 0.72, 2.9), Y(L * 0.72, 2.9), X(1.6, 1.9), Y(1.6, 1.9));
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Brillo del filo
    if (!flash) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(X(3, -0.6), Y(3, -0.6)); ctx.lineTo(X(L - 2, -0.5), Y(L - 2, -0.5)); ctx.stroke();
    }
    // Virola de bronce entre mango y hoja
    ctx.strokeStyle = OUT; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(X(1.3, -2.4), Y(1.3, -2.4)); ctx.lineTo(X(1.3, 2.6), Y(1.3, 2.6)); ctx.stroke();
    ctx.strokeStyle = flash ? W : '#c98a3a'; ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // Espada del Rey (equipo del Diario): hoja ancha de dos filos, guarda dorada y pomo rojo
  renderKingSword(ctx, hx, hy, ang, f, flash, OUT, W) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const X = (u, v) => hx + f * (c * u - s * v);
    const Y = (u, v) => hy + s * u + c * v;
    const L = WEAPON_LOOKS.espadon.len;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = flash ? W : '#eef2f6';
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(X(2, -2.6), Y(2, -2.6)); ctx.lineTo(X(L - 4, -2.6), Y(L - 4, -2.6)); ctx.lineTo(X(L + 1, 0), Y(L + 1, 0));
    ctx.lineTo(X(L - 4, 2.6), Y(L - 4, 2.6)); ctx.lineTo(X(2, 2.6), Y(2, 2.6)); ctx.closePath();
    ctx.fill(); ctx.stroke();
    const bar = (u0, v0, u1, v1, w, color) => {
      ctx.beginPath(); ctx.moveTo(X(u0, v0), Y(u0, v0)); ctx.lineTo(X(u1, v1), Y(u1, v1));
      ctx.strokeStyle = OUT; ctx.lineWidth = w + 2; ctx.stroke();
      ctx.strokeStyle = flash ? W : color; ctx.lineWidth = w; ctx.stroke();
    };
    bar(2, -5, 2, 5, 2.4, '#e9b04a');
    bar(-5, 0, -5, 0, 2.6, '#c63d33');
    ctx.restore();
  }

  // Bastón del Ermitaño (equipo del Diario): vara larga de madera nudosa con la punta
  // envuelta en cuerda y una piedra verde de la gruta. Sobresale también por detrás del puño.
  renderStaff(ctx, hx, hy, ang, f, flash, OUT, W) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const X = (u) => hx + f * c * u;
    const Y = (u) => hy + s * u;
    const L = WEAPON_LOOKS.baston.len;
    ctx.save();
    ctx.lineCap = 'round';
    // Vara: contorno de tinta y madera encima
    ctx.strokeStyle = OUT; ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.moveTo(X(-9), Y(-9)); ctx.lineTo(X(L), Y(L)); ctx.stroke();
    ctx.strokeStyle = flash ? W : '#9a6a3c'; ctx.lineWidth = 2.6;
    ctx.stroke();
    // Nudos de la madera
    ctx.fillStyle = flash ? W : '#6b4426';
    ctx.beginPath(); ctx.arc(X(L * 0.38), Y(L * 0.38), 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(X(L * 0.66), Y(L * 0.66), 1.1, 0, Math.PI * 2); ctx.fill();
    // Cuerda cerca de la punta
    ctx.strokeStyle = flash ? W : '#e2c98f'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(X(L - 6.5), Y(L - 6.5)); ctx.lineTo(X(L - 3.5), Y(L - 3.5)); ctx.stroke();
    // Piedra de la gruta en la punta
    ctx.fillStyle = flash ? W : '#6fc49a';
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(X(L + 1.5), Y(L + 1.5), 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (!flash) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath(); ctx.arc(X(L + 0.6) - 0.8, Y(L + 0.6) - 0.8, 0.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // Estela del tajo ("smear" de animación clásica). Se dibuja cada cuadro con la posición
  // ACTUAL de Ruben, así viaja pegada a él aunque ataque corriendo o saltando.
  // La cabeza sigue a la hoja (arranque explosivo) y la cola la persigue con retraso:
  // el arco se abre rápido, se sostiene un instante y se cierra afinándose.
  renderSlashTrail(ctx, bodyX, oyBase) {
    const a = this.anim;
    const f = this.facing;
    const p = 1 - this.attackTimer / this.attackDuration;
    const UP = -1.9, DOWN = 1.1;
    const from = a.swingDir === 1 ? UP : DOWN;
    const to = a.swingDir === 1 ? DOWN : UP;
    const aimA = this.attackAim || 0;
    // Cabeza: ease-out cuártico (igual que la espada). Cola: arranca tarde y acelera.
    const hp = Math.min(1, p);
    const tp = Math.max(0, Math.min(1, (p - 0.22) / 0.78));
    const headE = 1 - Math.pow(1 - hp, 4);
    const tailE = tp * tp * (3 - 2 * tp);
    const head = from + (to - from) * headE + aimA;
    const tail = from + (to - from) * tailE + aimA;
    const span = head - tail;
    if (Math.abs(span) < 0.04) return;

    const ca = Math.cos(aimA), sa = Math.sin(aimA);
    const ox = bodyX + f * 8.8 * ca;
    const oy = oyBase + 8.8 * sa;
    // El arco se expande apenas al abrirse (sensación de impulso) y se adelgaza al final
    const look = WEAPON_LOOKS[this.gear && this.gear.weapon] || WEAPON_LOOKS.espada;
    const R = look.arc + 3 * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
    const maxT = 12 * (look.arc / 33) * (1 - 0.45 * p);
    const N = SLASH_N;
    for (let i = 0; i <= N; i++) {
      const k = i / N;                                  // 0 = cola, 1 = cabeza
      const ang = tail + span * k;
      // Grosor: cola en punta, panza ancha y cabeza redondeada junto a la hoja
      const body = Math.sin(Math.min(1, k * 1.08) * Math.PI * 0.5);
      const thick = 0.6 + maxT * body * body * (k > 0.92 ? 1 - (k - 0.92) * 4 : 1);
      const c = Math.cos(ang), s = Math.sin(ang);
      SLASH_OUT[i * 2] = ox + f * c * R;
      SLASH_OUT[i * 2 + 1] = oy + s * R;
      SLASH_IN[i * 2] = ox + f * c * (R - thick);
      SLASH_IN[i * 2 + 1] = oy + s * (R - thick);
    }

    // Opacidad: llena mientras corta, se apaga rápido al terminar
    const alpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
    if (alpha <= 0.02) return;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha;

    // 1. Resplandor cálido suave (trazo ancho translúcido, más barato que shadowBlur)
    slashShape(ctx);
    ctx.strokeStyle = 'rgba(255, 200, 110, 0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // 2. Relleno: la cola se desvanece, la cabeza es casi blanca
    const hx = SLASH_OUT[N * 2], hy = SLASH_OUT[N * 2 + 1];
    const grad = ctx.createLinearGradient(SLASH_OUT[0], SLASH_OUT[1], hx, hy);
    grad.addColorStop(0, 'rgba(255, 214, 130, 0)');
    grad.addColorStop(0.45, 'rgba(255, 228, 170, 0.55)');
    grad.addColorStop(0.85, 'rgba(255, 246, 222, 0.95)');
    grad.addColorStop(1, 'rgba(255, 255, 248, 1)');
    ctx.fillStyle = grad;
    slashShape(ctx);
    ctx.fill();

    // 3. Contorno de tinta en el borde exterior (estilo años 50), solo en la mitad delantera
    const start = Math.floor(N * 0.4);
    ctx.strokeStyle = 'rgba(58, 36, 22, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(SLASH_OUT[start * 2], SLASH_OUT[start * 2 + 1]);
    for (let i = start + 1; i <= N; i++) ctx.lineTo(SLASH_OUT[i * 2], SLASH_OUT[i * 2 + 1]);
    // cierra la punta redondeada hacia el borde interior
    ctx.lineTo(SLASH_IN[N * 2], SLASH_IN[N * 2 + 1]);
    ctx.stroke();

    // 4. Filo brillante justo por dentro del contorno
    ctx.strokeStyle = 'rgba(255, 255, 252, 0.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const s2 = Math.floor(N * 0.55);
    for (let i = s2; i <= N; i++) {
      const x = SLASH_OUT[i * 2] + (SLASH_IN[i * 2] - SLASH_OUT[i * 2]) * 0.18;
      const y = SLASH_OUT[i * 2 + 1] + (SLASH_IN[i * 2 + 1] - SLASH_OUT[i * 2 + 1]) * 0.18;
      if (i === s2) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 5. Líneas de velocidad: dos trazos finos que persiguen a la cabeza por fuera
    ctx.strokeStyle = 'rgba(255, 238, 200, 0.7)';
    ctx.lineWidth = 1;
    for (let j = 0; j < 2; j++) {
      const r = R + 4 + j * 4;
      const a1 = head - span * (0.08 + j * 0.06);
      const a0 = head - span * (0.45 + j * 0.12);
      ctx.globalAlpha = alpha * (0.7 - j * 0.3);
      ctx.beginPath();
      ctx.moveTo(ox + f * Math.cos(a0) * r, oy + Math.sin(a0) * r);
      ctx.quadraticCurveTo(
        ox + f * Math.cos((a0 + a1) / 2) * (r + 1.5), oy + Math.sin((a0 + a1) / 2) * (r + 1.5),
        ox + f * Math.cos(a1) * r, oy + Math.sin(a1) * r
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Cuadros en que el tajo puede golpear (el del botón incluido; el tajo dura 12)
Player.SWING_FRAMES = 12;
Player.SWING_ACTIVE_FRAMES = 6;
