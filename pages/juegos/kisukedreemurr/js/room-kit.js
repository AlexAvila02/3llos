/**
 * Piezas para armar salas - Ruben: En Busca de Angelo (Claude)
 * Atajos que comparten los archivos de salas (levels-*.js, abyss.js). En un archivo nuevo:
 *
 *   const { addRoom, ground, wall, crawler } = window.RoomKit;
 *   addRoom({ id: 26, platforms: [ground(0, 960), wall(0)], spawnEnemies: () => [crawler(400, 460, 80)] });
 *
 * El suelo está en y = 460 y el techo en y = 0. `top` = altura de la superficie donde se apoya.
 * Las clases de enemigos se buscan recién al crear cada uno (enemies.js, enemies-plus.js, enemies-wit.js).
 */
(function () {
  'use strict';

  window.PendingRooms = window.PendingRooms || [];

  window.RoomKit = Object.freeze({
    // Deja la sala en la cola que levanta World al crearse
    addRoom: (cfg) => window.PendingRooms.push(cfg),

    // Plataformas
    ground: (x, w) => ({ x, y: 460, w, h: 80, type: 'ground' }),
    ceiling: (x, w) => ({ x, y: 0, w, h: 20, type: 'ceiling' }),
    wall: (x) => ({ x, y: 0, w: 30, h: 540, type: 'wall' }),
    ruin: (x, y, w, h = 22) => ({ x, y, w, h, type: 'ruins' }),
    // Rama o tabla fina: se atraviesa desde abajo y con Abajo + saltar se baja
    branch: (x, y, w) => ({ x, y, w, h: 14, type: 'branch', oneWay: true }),

    // Peligros (hazards.js): piso flojo, y plataforma que va a (x + dx, y + dy) y vuelve en `time` cuadros
    crumble: (x, y, w) => ({ x, y, w, h: 18, type: 'crumble', oneWay: true }),
    mover: (x, y, w, dx, dy, time = 240) => ({ x, y, w, h: 14, type: 'mover', oneWay: true, x0: x, y0: y, dx, dy, time }),

    // Enemigos y piedras
    crawler: (x, top, patrol) => new CrawlerEnemy(x, top - 24, patrol),
    scorpion: (x, top, patrol) => new ScorpionEnemy(x, top - 22, patrol),
    shade: (x, y) => new FlyingShadeEnemy(x, y),
    wasp: (x, y) => new WaspEnemy(x, y),
    // Piden ingenio (enemies-wit.js): escarabajo con escudo, sapo que escupe, armadura que se rearma
    shield: (x, top, patrol) => new ShieldEnemy(x, top - 24, patrol),
    frog: (x, top) => new FrogEnemy(x, top - 26),
    armor: (x, top, patrol) => new ArmorEnemy(x, top - 46, patrol),
    stone: (x, top) => new ThrowableDebris(x, top - 18)
  });
})();
