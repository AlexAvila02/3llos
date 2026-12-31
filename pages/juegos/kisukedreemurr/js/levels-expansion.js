/**
 * Expansión de Niveles - Ruben: En Busca de Angelo (Claude)
 *
 * Salas nuevas 4 a 10 registradas vía window.PendingRooms (sin tocar world.js):
 *   4  Claro de las Luciérnagas   (bosque)
 *   5  Raíces del Roble Viejo     (bosque)   muro de raíces quebradizo + subida por las ramas
 *   6  Senda de la Montaña Gris   (montana)
 *   28 Cornisa del Viento Helado  (montana)  saltos de cornisa en cornisa sobre el abismo
 *      (después vienen el Barrizal, sala 27, y el jefe Terrón, sala 7: js/levels-viento.js)
 *   8  Puente del Paso Helado     (montana)  rastrillo oxidado quebradizo; por el hueco del
 *      techo se sube a la Hondonada de Tobías (sala 11)
 *   9  Murallas del Castillo      (castillo) foso
 *   10 Salón del Trono Olvidado   (castillo) final provisorio de la expansión
 *
 * Todas usan el mismo motor de fondos pintados (CodeArt) y su paralaje; además
 * js/bg-continuity.js empalma el fondo de cada sala con el de la anterior.
 *
 * `collectibles: [{ item, x, y }]` -> objetos del Diario (js/journal.js). x, y = centro.
 * `hint: { dir: 'down', x, w }` en una salida -> flecha hacia abajo (la dibuja journal.js).
 *
 * Además, en GameHooks.onInit se parchean las salas 0-3 de world.js:
 *   - sala 3 (Bosque de los Susurros): se quita el muro derecho y se agrega la salida a la sala 4.
 *   - salas 0, 2 y 3: un Emblema del Reino escondido en cada una.
 */
(function () {
  'use strict';

  // Atajos para armar salas (suelo en y = 460, techo en y = 0): js/room-kit.js
  const { addRoom: R, ground, ceiling, wall, ruin, crumble, mover, crawler, stone, wasp, scorpion, shield, frog, armor } = window.RoomKit;

  // ==========================================================
  // SALA 4: Claro de las Luciérnagas (bosque)
  // ==========================================================
  R({
    id: 4,
    name: 'CLARO DE LAS LUCIÉRNAGAS',
    biome: 'bosque',
    width: 1760,
    height: 540,
    platforms: [
      ground(0, 560), ground(700, 460), ground(1300, 460),
      ceiling(0, 1760),
      ruin(200, 360, 140), ruin(380, 270, 120),
      ruin(760, 350, 160), ruin(960, 260, 150),
      ruin(1180, 160, 120),               // rama alta (emblema)
      crumble(1195, 395, 70),             // tocón podrido sobre el segundo barranco
      ruin(1420, 340, 160)
    ],
    tablets: [
      {
        x: 260, y: 315, letter: 'luciernagas', speaker: 'Carta de Angelo',
        text: '«Dormí en este claro, entre las luciérnagas. En el fondo del barranco vive un maestro que habla con el agua; yo no tuve paciencia para quedarme. Sigo por el roble viejo: trepando sus ramas se llega a la Montaña Gris. — A.»'
      }
    ],
    collectibles: [
      { item: 'panuelo', x: 1035, y: 224 },
      { item: 'emblema', x: 1240, y: 124 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 3, targetX: 1190, targetY: 410 },
      { x: 1720, y: 340, w: 40, h: 120, targetRoom: 5, targetX: 60, targetY: 410 },
      // Primer barranco (x 560-700): baja a la Laguna del Maestro (sala 12)
      { x: 560, y: 500, w: 140, h: 60, targetRoom: 12, targetX: 1928, targetY: 30,
        hint: { dir: 'down', x: 560, w: 140 } }
    ],
    spawnEnemies: () => [
      crawler(240, 460, 110),
      crawler(900, 460, 140),
      new FlyingShadeEnemy(620, 230),
      wasp(1350, 190),
      crawler(1500, 460, 120)
    ],
    spawnDebris: () => [stone(150, 460), stone(820, 460)]
  });

  // ==========================================================
  // SALA 5: Raíces del Roble Viejo (bosque)
  // ==========================================================
  R({
    id: 5,
    name: 'RAÍCES DEL ROBLE VIEJO',
    biome: 'bosque',
    width: 1440,
    height: 540,
    platforms: [
      ground(0, 1440),
      ceiling(0, 1180), ceiling(1300, 140),   // hueco entre las copas (x 1180-1300)
      { x: 1410, y: 0, w: 30, h: 340, type: 'wall' },   // debajo se abre el Pozo de las Raíces (31)
      ruin(220, 360, 140), ruin(460, 280, 140), ruin(680, 200, 120),
      // Subida por las ramas del roble, al otro lado del muro de raíces
      ruin(1000, 380, 120), ruin(1300, 300, 110), ruin(1040, 220, 110),
      ruin(1160, 140, 160)
    ],
    breakables: [
      { x: 900, y: 20, w: 34, h: 440, broken: false }   // muro de raíces: se quiebra con una piedra
    ],
    tablets: [
      {
        x: 790, y: 415, style: 'cartel', speaker: 'Cartel del camino',
        text: '«La espada no corta estas raíces, pero una piedra bien lanzada las quiebra. Después, a trepar por las ramas.»'
      }
    ],
    collectibles: [
      { item: 'emblema', x: 740, y: 164 },
      { item: 'mapa', x: 1355, y: 264 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 4, targetX: 1680, targetY: 410 },
      // Pasaje hacia arriba por el hueco de las copas (igual que la sala 1)
      { x: 0, y: -400, w: 1440, h: 390, targetRoom: 6, targetX: 145, targetY: 410,
        hint: { dir: 'up', x: 1180, w: 120 } },
      { x: 1400, y: 340, w: 40, h: 120, targetRoom: 31, targetX: 60, targetY: 410 }   // js/levels-raices.js
    ],
    spawnEnemies: () => [
      crawler(300, 460, 150),
      new FlyingShadeEnemy(560, 200),
      frog(620, 460),
      scorpion(1150, 460, 120),
      new FlyingShadeEnemy(1220, 250)
    ],
    spawnDebris: () => [stone(140, 460), stone(520, 460), stone(700, 460), stone(260, 360)]
  });

  // ==========================================================
  // SALA 6: Senda de la Montaña Gris (montana)
  // ==========================================================
  R({
    id: 6,
    name: 'SENDA DE LA MONTAÑA GRIS',
    biome: 'montana',
    width: 1600,
    height: 540,
    platforms: [
      // Hueco en el suelo (x 30-130) junto a la pared: por ahí se sube desde el roble
      // y por ahí se baja de vuelta dejándose caer
      ground(130, 570), ground(860, 740),
      ceiling(0, 1600),
      wall(0),
      ruin(300, 370, 130), ruin(500, 290, 120),
      ruin(745, 365, 70, 20),            // piedra suelta sobre la grieta
      ruin(980, 300, 160), ruin(1200, 220, 140), ruin(1400, 330, 130)
    ],
    tablets: [
      {
        x: 200, y: 415, letter: 'brujula', speaker: 'Carta de Angelo',
        text: '«La brújula de papá apunta siempre al castillo, nuestro viejo hogar. Voy para allá: primero la cornisa, saltando de piedra en piedra, y después el puente. Ojo con las grietas: la nieve esconde el borde. — A.»'
      }
    ],
    collectibles: [
      { item: 'emblema', x: 560, y: 254 },
      { item: 'brujula', x: 1270, y: 184 }
    ],
    exits: [
      // Caer por el hueco del suelo → baja por el hueco de las copas de la sala 5
      { x: 30, y: 470, w: 100, h: 80, targetRoom: 5, targetX: 1225, targetY: 60,
        hint: { dir: 'down', x: 30, w: 100 } },
      { x: 1560, y: 340, w: 40, h: 120, targetRoom: 28, targetX: 60, targetY: 410 }
    ],
    spawnEnemies: () => [
      shield(560, 460, 90),
      new FlyingShadeEnemy(640, 210),
      crawler(1040, 300, 50),
      scorpion(1250, 460, 160),
      new FlyingShadeEnemy(1380, 200)
    ],
    spawnDebris: () => [stone(260, 460), stone(1000, 460)]
  });

  // ==========================================================
  // SALA 28: Cornisa del Viento Helado (montana) — entre la Senda (6) y el Barrizal (27).
  // Hasta el 27/12 era la sala 7; ese número es ahora la guarida de Terrón.
  // ==========================================================
  R({
    id: 28,
    name: 'CORNISA DEL VIENTO HELADO',
    biome: 'montana',
    width: 1920,
    height: 540,
    platforms: [
      ground(0, 360), ground(1560, 360),
      ceiling(0, 1920),
      // Cornisas sobre el abismo
      ruin(440, 400, 120), ruin(640, 340, 110), mover(780, 400, 110, 120, 0),
      ruin(1030, 320, 120), crumble(1230, 390, 110), ruin(1400, 330, 110),
      // Saliente alto (emblema)
      ruin(900, 200, 120), ruin(1120, 160, 100)
    ],
    collectibles: [
      { item: 'emblema', x: 960, y: 164 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 6, targetX: 1520, targetY: 410 },
      { x: 1880, y: 340, w: 40, h: 120, targetRoom: 27, targetX: 60, targetY: 410 }
    ],
    spawnEnemies: () => [
      new FlyingShadeEnemy(560, 250),
      wasp(1000, 230),
      crawler(1060, 320, 40),
      new FlyingShadeEnemy(1380, 240),
      crawler(1700, 460, 120)
    ],
    spawnDebris: () => [stone(250, 460)]
  });

  // ==========================================================
  // SALA 8: Puente del Paso Helado (montana)
  // ==========================================================
  R({
    id: 8,
    name: 'PUENTE DEL PASO HELADO',
    biome: 'montana',
    width: 1600,
    height: 540,
    platforms: [
      ground(0, 1600),
      ceiling(0, 970), ceiling(1090, 510),    // hueco (x 970-1090): sube a la Hondonada de Tobías
      ruin(250, 360, 150), ruin(520, 290, 140), ruin(780, 220, 140), ruin(1020, 320, 150),
      ruin(960, 140, 140)                     // último escalón, bajo el hueco
    ],
    spikes: [{ x: 800, w: 70 }],
    breakables: [
      { x: 1300, y: 20, w: 30, h: 440, broken: false }   // rastrillo oxidado
    ],
    tablets: [
      {
        x: 150, y: 415, letter: 'puente', speaker: 'Carta de Angelo',
        text: '«Trabé el rastrillo del puente para que nadie me siguiera... salvo vos: una piedra bien lanzada lo quiebra. Cruzando las murallas está el salón del trono. Voy a buscar el sello del reino. — A.»'
      },
      {
        x: 720, y: 415, style: 'cartel', speaker: 'Cartel del camino',
        text: '«Trepando por las piedras y saltando por el hueco se llega a la hondonada de Tobías, el pastor que habla con el viento. Al este, el castillo.»'
      }
    ],
    collectibles: [
      { item: 'campanilla', x: 850, y: 184 },
      { item: 'emblema', x: 1460, y: 424 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 7, targetX: 1370, targetY: 410 },
      { x: 1560, y: 340, w: 40, h: 120, targetRoom: 9, targetX: 60, targetY: 410 },
      // Pasaje hacia arriba por el hueco del techo (igual que las salas 1 y 5)
      { x: 0, y: -400, w: 1600, h: 390, targetRoom: 11, targetX: 145, targetY: 410,
        hint: { dir: 'up', x: 970, w: 120 } }
    ],
    spawnEnemies: () => [
      crawler(420, 460, 140),
      new FlyingShadeEnemy(660, 200),
      crawler(1080, 320, 50),
      wasp(1150, 220),
      scorpion(1440, 460, 80)
    ],
    spawnDebris: () => [stone(300, 360), stone(620, 460), stone(1120, 460), stone(950, 460)]
  });

  // ==========================================================
  // SALA 9: Murallas del Castillo (castillo)
  // ==========================================================
  R({
    id: 9,
    name: 'MURALLAS DEL CASTILLO',
    biome: 'castillo',
    width: 1760,
    height: 540,
    platforms: [
      ground(0, 820), ground(980, 780),
      ceiling(0, 1760),
      ruin(200, 370, 120), ruin(380, 290, 110), ruin(560, 210, 130),
      ruin(760, 140, 120),               // almena alta (emblema)
      ruin(875, 385, 60, 20),            // escalón sobre el foso
      ruin(1100, 350, 150), ruin(1320, 270, 150), ruin(1520, 350, 130),
      // Armería: cerrada por la compuerta. El muro evita que salga por el costado a la sala 10
      ruin(1510, 210, 250), { x: 1700, y: 0, w: 60, h: 232, type: 'wall' }
    ],
    waterGate: { x: 1560, y: 20, w: 26, h: 190, wheel: { x: 1490, y: 118 } },   // js/power-paths.js
    springs: [{ x: 1202, y: 424, w: 76 }],
    props: [{ type: 'stone-basin', x: 1240, y: 460 }],
    tablets: [
      {
        x: 1130, y: 415, style: 'cartel', speaker: 'Cartel de la guardia',
        text: '«Armería del rey. La reja sube cuando el agua mueve la rueda. El canal se secó: que alguien traiga agua.»'
      }
    ],
    collectibles: [
      { item: 'emblema', x: 820, y: 104 },
      { item: 'retrato', x: 1395, y: 234 },
      { item: 'espadon', x: 1668, y: 174 },
      { item: 'emblema', x: 1618, y: 174 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 8, targetX: 1520, targetY: 410 },
      { x: 1720, y: 340, w: 40, h: 120, targetRoom: 10, targetX: 60, targetY: 410 }
    ],
    spawnEnemies: () => [
      armor(400, 460, 120),
      new FlyingShadeEnemy(480, 200),
      shield(660, 460, 100),
      wasp(900, 260),
      scorpion(1160, 460, 150),
      new FlyingShadeEnemy(1450, 190),
      crawler(1380, 270, 50)
    ],
    spawnDebris: () => [stone(240, 460), stone(1050, 460), stone(1600, 460)]
  });

  // ==========================================================
  // SALA 10: Salón del Trono Olvidado (castillo)
  // ==========================================================
  R({
    id: 10,
    name: 'SALÓN DEL TRONO OLVIDADO',
    biome: 'castillo',
    width: 1440,
    height: 540,
    platforms: [
      ground(0, 1440),
      ceiling(0, 1440),
      wall(1410),
      ruin(240, 360, 140), ruin(520, 280, 160), ruin(820, 280, 160), ruin(1100, 360, 140),
      ruin(640, 170, 160)                // palco del trono
    ],
    tablets: [
      {
        x: 130, y: 415, letter: 'trono', speaker: 'Carta de Angelo',
        text: '«El trono está vacío, pero el sello seguía acá: te lo dejé arriba, en el palco. La pared del fondo es una puerta tapiada que se abre a pedradas. Detrás está el camino a la torre del este, y ahí voy. — A.»'
      },
      {
        x: 300, y: 315, style: 'inscripcion', speaker: 'Inscripción en la pared',
        text: '«Aquí se juró defender el reino con ingenio y no solo con espada.»'
      }
    ],
    collectibles: [
      { item: 'sello', x: 720, y: 134 }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: 9, targetX: 1680, targetY: 410 }
    ],
    spawnEnemies: () => [
      crawler(400, 460, 160),
      new FlyingShadeEnemy(600, 220),
      new FlyingShadeEnemy(900, 200),
      armor(960, 460, 140),
      wasp(1200, 250)
    ],
    spawnDebris: () => [stone(180, 460), stone(1300, 460)]
  });

  // ==========================================================
  // SALA 11: Hondonada del Pastor (pradera) — arriba del Puente del Paso Helado (sala 8):
  // se sube por el hueco del techo, después de vencer a Terrón (sala 7). Al este siguen el
  // Prado (30) y la Quebrada (29) para practicar el planeo (js/levels-viento.js).
  // Acá vive Tobías, el Maestro del Viento: enseña a planear (js/wind-glide.js).
  // ==========================================================
  // Mitad izquierda (x 0-960): prado de las ovejas · mitad derecha (x 960-1920): la
  // cabaña de Tobías y unas piedras altas para practicar el planeo.
  R({
    id: 11,
    name: 'HONDONADA DEL PASTOR',
    biome: 'pradera',
    ambience: 'breeze',          // brisa leve con su sonido (js/npcs.js)
    width: 1920,
    height: 540,
    platforms: [
      // Hueco en el suelo (x 30-130) junto a la pared: por ahí se sube y se baja al Puente
      ground(130, 1790),
      wall(0),
      // Prado de las ovejas
      ruin(220, 370, 130),
      ruin(440, 290, 120),
      ruin(700, 360, 110),
      // Piedras de práctica
      ruin(1380, 140, 120),
      ruin(1560, 210, 110),
      ruin(1720, 280, 120),
      ruin(1560, 370, 120)
    ],
    collectibles: [
      { item: 'emblema', x: 1780, y: 244 }     // premio por llegar hasta el maestro
    ],
    // Decorados sin colisión (los dibuja js/npcs.js detrás de Ruben)
    props: [
      { type: 'cabin', x: 1080, y: 460 },
      { type: 'sheep', x: 360, y: 460, range: 70, facing: 1 },
      { type: 'sheep', x: 590, y: 460, range: 50, facing: -1 },
      { type: 'sheep', x: 820, y: 460, range: 40, facing: 1, small: true }
    ],
    npcs: [
      {
        id: 'tobias',
        teaches: 'air',                        // al aprender pasa a llamarse "Maestro del Viento"
        name: 'Tobías, el viejo pastor',
        x: 1215, y: 460, facing: 1,
        lines: [
          '¿Pasaste por la guarida de Terrón? ¡Vaya, muchacho! Entonces las ovejas ya pueden volver al barrizal. Me llamo Tobías; cuidaba este rebaño cuando el reino todavía tenía rey.',
          '¿Buscas a un joven de bufanda mostaza? Pasó por aquí hace un par de semanas. Tenía la misma mirada testaruda que tú… debe ser tu hermano.',
          'Me contó que iba hacia el castillo, a buscar algo que su padre escondió. De chico venía a esta loma a remontar cometas. ¿No te acuerdas de quién sostenía el hilo?',
          'No soy solo un pastor: de los cuatro maestros, yo cuido el viento. Tú ya sabes empujarlo y llamarlo. Te falta lo más difícil: dejar que te lleve.',
          'Salta y, ya en el aire, abre la bufanda como una vela. No pelees con la caída. Recuéstate en ella.'
        ],
        farewell: 'Sube a las piedras y déjate caer: el viento te sostiene. Y dile a tu hermano que el viejo Tobías todavía guarda su lugar junto al fuego.'
      }
    ],
    exits: [
      { x: 30, y: 470, w: 100, h: 80, targetRoom: 8, targetX: 1015, targetY: 60,
        hint: { dir: 'down', x: 30, w: 100 } },
      { x: 1880, y: 340, w: 40, h: 120, targetRoom: 30, targetX: 60, targetY: 410 }
    ],
    // Escarabajos gordos del prado (lejos de la cabaña)
    spawnEnemies: () => [crawler(480, 460, 90), crawler(740, 460, 80)],
    spawnDebris: () => [stone(520, 460), stone(1300, 460)]
  });

  // ==========================================================
  // SALA 12: Laguna del Maestro (bosque) — debajo del primer barranco del Claro de las
  // Luciérnagas (sala 4). Se cae por el hueco del techo a la saliente alta; abajo hay una
  // laguna con física de olas (js/water.js) y el Maestro Arroyo, que enseña el Dominio
  // del Agua. Tres campanas sobre la laguna sirven de práctica.
  // Para volver: subir por las ruinas hasta la saliente y saltar por el hueco.
  // 11/11 (pedido del usuario): la sala se agrandó 1200 px hacia la izquierda (todo lo
  // anterior está corrido +1200). A la izquierda: la rueda hidráulica que genera energía
  // (alimentada por un manantial de la pared), el hogar del maestro y un prado de flores
  // que llega hasta él. Decorados sin colisión en js/master-home.js.
  // ==========================================================
  R({
    id: 12,
    name: 'LAGUNA DEL MAESTRO',
    biome: 'bosque',
    width: 2800,
    height: 540,
    platforms: [
      { x: 0, y: 400, w: 1720, h: 140, type: 'ground' },    // orilla oeste: rueda, hogar, prado y el maestro
      { x: 2280, y: 400, w: 520, h: 140, type: 'ground' },  // orilla este
      { x: 1720, y: 520, w: 560, h: 20, type: 'ground' },   // fondo de la laguna
      ceiling(0, 1840), ceiling(2000, 800),                  // hueco del techo (x 1840-2000)
      wall(0),                                               // al este, la Cañada (sala 26)
      ruin(1880, 140, 140),                                  // saliente bajo el hueco
      ruin(2200, 220, 120),
      ruin(2380, 310, 120),
      // Prado: dos piedras planas para mirar las flores desde arriba
      ruin(980, 320, 110),
      ruin(1180, 250, 100)
    ],
    // Laguna: superficie en y 412 (12 px bajo las orillas), 108 px de hondo
    water: [{ x: 1720, y: 412, w: 560, h: 108 }],
    // Agua de los decorados que Ruben también puede levantar (no se agota): el estanque de la
    // rueda hidráulica y el tonel de la casa (js/master-home.js)
    springs: [{ x: 155, y: 396, w: 190 }, { x: 724, y: 360, w: 26 }],
    waterBells: [
      { x: 1800, y: 210, pitch: 660 },
      { x: 2080, y: 262, pitch: 784 },
      { x: 2620, y: 170, pitch: 988 },
      // Campana del techo, sobre el maestro: pesa, una bola lanzada no la hace sonar;
      // solo la esfera guiada (habilidad mejorada)
      { x: 1500, y: 32, pitch: 1320, ceiling: true }
    ],
    collectibles: [
      { item: 'emblema', x: 2440, y: 274 }
    ],
    // Decorados sin colisión (js/master-home.js): rueda hidráulica, hogar y prado de flores
    props: [
      { type: 'water-wheel', x: 250, y: 400 },
      { type: 'master-house', x: 620, y: 400 },
      { type: 'flower-meadow', x: 800, y: 400, w: 620 }
    ],
    // Macetas que el maestro coloca al sonar la última campana (escena en js/water.js)
    potSpots: [
      { x: 1552, y: 400, color: '#e2705a' },
      { x: 1586, y: 400, color: '#f2d29b' },
      { x: 1620, y: 400, color: '#9fdcef' }
    ],
    npcs: [
      {
        id: 'arroyo',
        look: 'water-master',
        teaches: 'water',
        name: 'Maestro Arroyo',
        x: 1500, y: 400, facing: 1,
        lines: [
          'Ah, un muchacho que cae del cielo y todavía no se moja. Soy el Maestro Arroyo. El agua de esta laguna escucha a quien sabe pedirle.',
          'Tu hermano Angelo se sentó en esta misma orilla. Quería aprender, pero tenía prisa; siempre la tuvo. Me dijo que vendría alguien más paciente.',
          'Somos cuatro los maestros que sostenemos este reino: la Tierra le da forma, el Viento lo hace respirar, el Fuego lo mantiene tibio y yo le doy el agua para que florezca.',
          'Veo que el aire ya te obedece. Bien: es el primero que se aprende, porque nos rodea a todos; hasta quien agita una mano lo está empujando. Ahora te toca el agua.',
          'Escucha: el agua no se empuja, se invita. Abre la palma cerca de la laguna y llámala.'
        ],
        farewell: 'Haz sonar las tres campanas que cuelgan sobre la laguna. Cuanto más tiempo la sostengas, más fuerte sale el agua.',
        farewellLake: 'Bien hecho. Ahora, la campana sobre mi cabeza. Tu agua todavía no llega: úsala mucho, que crece con la práctica, y pronto te obedecerá también en el aire.',
        farewellUpgraded: 'Tu agua ya no se cae. Cerca de la laguna, pulsa G (L3 en el mando) y guía la esfera con el stick izquierdo o las teclas hasta la campana del techo.',
        farewellUpgradedLake: 'Tu agua ya no se cae. Cerca de la laguna, pulsa G (L3 en el mando) y guía la esfera con el stick izquierdo o las teclas. Primero, las campanas que faltan en la laguna.',
        farewellDone: 'Las cuatro campanas cantan: el agua ya es tu amiga. Ven a mi casa, pasando las flores; tengo pociones para tu viaje.'
      }
    ],
    exits: [
      { x: 0, y: -400, w: 2800, h: 390, targetRoom: 4, targetX: 720, targetY: 410,
        hint: { dir: 'up', x: 1840, w: 160 } },
      { x: 2760, y: 280, w: 40, h: 120, targetRoom: 26, targetX: 60, targetY: 410 }
    ],
    spawnEnemies: () => [new FlyingShadeEnemy(2550, 250)],
    spawnDebris: () => [stone(1360, 400), stone(2500, 400)]
  });

  // ==========================================================
  // Parches a las salas originales (world.js) sin editar ese archivo
  // ==========================================================
  function patchOriginalRooms(world) {
    const rooms = world.rooms;
    const addCollectible = (id, c) => {
      const r = rooms[id];
      if (!r) return;
      r.collectibles = r.collectibles || [];
      if (!r.collectibles.some(o => o.item === c.item && o.x === c.x && o.y === c.y)) r.collectibles.push(c);
    };

    // Sala 3: abrir el bosque hacia el Claro de las Luciérnagas
    const r3 = rooms[3];
    if (r3 && rooms[4] && !r3.exits.some(e => e.targetRoom === 4)) {
      r3.platforms = r3.platforms.filter(p => !(p.type === 'wall' && p.x >= r3.width - 40));
      r3.exits.push({ x: r3.width - 40, y: 340, w: 40, h: 120, targetRoom: 4, targetX: 60, targetY: 410 });
    }

    // Emblemas escondidos en la primera zona
    addCollectible(0, { item: 'emblema', x: 1050, y: 234 });  // ruina alta del extremo derecho
    // Cuchillo de Caza (arma equipable: se ve en la mano de Ruben) sobre la ruina del medio
    addCollectible(0, { item: 'cuchillo', x: 810, y: 324 });
    addCollectible(0, { item: 'emblema', x: 700, y: 74 });    // repisa alta: con un pilar de la Tierra
    addCollectible(2, { item: 'emblema', x: 680, y: 184 });   // a mitad de la subida al molino
    addCollectible(3, { item: 'emblema', x: 340, y: 324 });   // rama baja del bosque
  }

  // ==========================================================
  // Llegada a una sala de arriba (salas 2 y 6): Ruben sale disparado desde abajo
  // por el hueco del suelo, da una voltereta y aterriza en la plataforma de al lado.
  // Se activa al entrar por una salida con hint 'up' a una sala con salida hint 'down'.
  // ==========================================================
  const rise = { t: -1, hold: 8, dur: 30, x0: 0, y0: 0, x1: 0, y1: 0, h: 110, prevX: 0, prevY: 0 };
  const RISE_START_Y = 545;     // fuera de cámara, debajo del hueco

  function risePos(s) {
    // Tiro parabólico: y cuadrática en el tiempo; x con arranque y frenada suaves
    const e = s * s * (3 - 2 * s);
    return {
      x: rise.x0 + (rise.x1 - rise.x0) * e,
      y: rise.y0 + (rise.y1 - rise.y0) * s - rise.h * 4 * s * (1 - s)
    };
  }

  function installRiseArrival(game) {
    const p = game.player;
    const H = window.GameHooks;
    const rising = () => rise.t >= 0;

    // Al entrar por una salida 'up' a una sala con salida 'down': preparar la curva
    H.onRoomLoad.push((g, room, index, prevIndex, sx) => {
      rise.t = -1;
      const prev = g.world.rooms[prevIndex];
      const viaUp = !g.respawning && sx !== null && prev && prev !== room && prev.exits &&
        prev.exits.some(e => e.targetRoom === index && e.hint && e.hint.dir === 'up');
      if (!viaUp) return;
      const hole = room && room.exits && room.exits.find(e => e.hint && e.hint.dir === 'down');
      if (!hole) return;
      // Arranca escondido bajo el hueco y termina justo en el punto de aparición de siempre
      rise.x0 = hole.hint.x + hole.hint.w / 2 - p.width / 2;
      rise.y0 = RISE_START_Y;
      rise.x1 = p.x;
      rise.y1 = p.y;
      rise.t = 0;
      p.facing = rise.x1 >= rise.x0 ? 1 : -1;
      p.x = rise.x0; p.y = rise.y0;
      p.vx = 0; p.vy = 0;
      p.isGrounded = false;
      rise.prevX = p.x; rise.prevY = p.y;
    });

    // Mientras sube: no se revisan salidas (el hueco es la salida hacia abajo), no hay
    // acciones ni teclas, y la física corre igual (bufanda, resortes) pero la posición
    // la guía la curva
    H.onBlockExits.push(() => rising());
    H.onAction.push(() => rising());
    H.onFreezeInput.push(() => rising() && !p.dead);
    H.onAfterPlayerUpdate.push(() => {
      if (!rising()) return;
      if (p.dead) { rise.t = -1; return; }
      const t = rise.t++;
      if (t < rise.hold) {
        p.x = rise.x0; p.y = rise.y0; p.vx = 0; p.vy = 0; p.isGrounded = false;
        return;
      }
      const s = Math.min(1, (t - rise.hold + 1) / rise.dur);
      if (t === rise.hold) {
        // Despegue: estirón, sonido y polvo saliendo del hueco
        p.anim.sy = 1.32; p.anim.vsy = 0;
        if (window.soundManager && window.soundManager.playJump) window.soundManager.playJump();
        if (window.particleSystem) {
          window.particleSystem.createDust(rise.x0 + p.width / 2, 462, 10);
          if (window.particleSystem.createShockwave) {
            window.particleSystem.createShockwave(rise.x0 + p.width / 2, 462, 22, 'rgba(255, 236, 196, 0.7)', 2);
          }
        }
      }
      // Voltereta al pasar el borde del hueco (termina antes de aterrizar)
      if (s >= 0.22 && s - 1 / rise.dur < 0.22) p.anim.flip = 1;
      const pos = risePos(s);
      p.x = pos.x; p.y = pos.y;
      // Velocidades coherentes con la curva: inclinación y bufanda reaccionan bien
      p.vx = p.x - rise.prevX;
      p.vy = p.y - rise.prevY;
      p.isGrounded = false;
      rise.prevX = p.x; rise.prevY = p.y;
      if (s >= 1) {
        // Fin de la curva: la física normal hace el aterrizaje (polvo y aplastón)
        rise.t = -1;
        p.vx = 0;
      }
    });
  }

  window.GameHooks = window.GameHooks || { onInit: [], onRoomLoad: [], onUpdate: [], onRenderWorld: [], onAction: [] };
  window.GameHooks.onInit = window.GameHooks.onInit || [];
  window.GameHooks.onInit.push((game) => patchOriginalRooms(game.world));
  window.GameHooks.onInit.push((game) => {
    try { installRiseArrival(game); } catch (e) { console.error('[Salas] llegada desde abajo:', e); }
  });
  // "Reiniciar juego" crea un World nuevo: volver a aplicar los parches de las salas 0-3
  window.GameHooks.onRestartGame = window.GameHooks.onRestartGame || [];
  window.GameHooks.onRestartGame.push((game) => patchOriginalRooms(game.world));
  window.LevelsExpansion = { patchOriginalRooms };
})();
