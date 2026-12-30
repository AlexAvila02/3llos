/**
 * Casa y tienda del Maestro Arroyo - Ruben: En Busca de Angelo (Claude)
 * (pedido del usuario, 25/12)
 *
 *  - PUERTA (sala 12, decorado 'master-house'): se abre cuando termina el entrenamiento, o sea
 *    cuando florecen las tres macetas (room.potQuest.phase === 'finished', que ya guarda
 *    save-game.js). Con Interactuar se entra. Antes, avisa que está cerrada.
 *  - SALA 25: el interior. Se sale caminando hacia la izquierda. No figura en el mapa.
 *  - TIENDA: Arroyo (NPC con `shop: true`, ver npcs.js) vende las pociones de Potions.TYPES
 *    (precio incluido, js/potions.js) por monedas (coins.js).
 *
 * El interior se pinta encima del paisaje (capa world, orden 47); el mostrador va delante del
 * maestro (orden 51). La ventana usa el teclado y el mando de MenuNavigator.
 * Hooks: onInit · onAction · onBeforeUpdate · onRoomLoad · onBeforeTogglePause · onRenderWorld.
 *
 * API: window.MasterShop = { open(g), close(), isOpen() }
 */
(function () {
  'use strict';

  const LAGOON = 12, HOME = 25;
  const DOOR_DX = 36;            // centro de la puerta respecto del centro de la casa (master-home.js)
  const OUT = '#3a2416';
  const TAU = Math.PI * 2;
  const FLOOR = 460;

  window.PendingRooms = window.PendingRooms || [];
  window.PendingRooms.push({
    id: HOME,
    name: 'CASA DEL MAESTRO ARROYO',
    biome: 'bosque',
    hideOnMap: true,
    width: 960,
    height: 540,
    platforms: [
      { x: 0, y: FLOOR, w: 960, h: 80, type: 'ground' },
      { x: 0, y: 0, w: 960, h: 20, type: 'ceiling' },
      { x: 930, y: 0, w: 30, h: 540, type: 'wall' }
    ],
    npcs: [
      {
        id: 'arroyo-tienda',
        look: 'water-master',
        shop: true,
        name: 'Maestro Arroyo',
        x: 640, y: FLOOR - 15, facing: -1,   // sobre una tarima, para asomar tras el mostrador
        lines: ['Pasa, pasa. El agua siempre llega antes que los pies. Tengo pociones que curan como la lluvia, y una que despierta hasta a las piedras.']
      }
    ],
    exits: [
      { x: 0, y: 340, w: 40, h: 120, targetRoom: LAGOON, targetX: 644, targetY: 350 }
    ]
  });

  let t = 0;
  let nearDoor = false;

  function houseOf(room) {
    return room && room.id === LAGOON && room.props ? room.props.find(p => p.type === 'master-house') : null;
  }
  const trained = (room) => !!(room.potQuest && room.potQuest.phase === 'finished');

  // ------------------------------------------------------------------ puerta
  function doorStep(g) {
    const room = g.world.getCurrentRoom();
    const h = houseOf(room);
    nearDoor = false;
    if (!h) return;
    const open = trained(room);
    if (open && h.open === false) g.showNotification('Arroyo te espera en su casa, pasando las flores');
    h.open = open;
    const p = g.player;
    nearDoor = !p.dead && Math.abs(p.x + p.width / 2 - (h.x + DOOR_DX)) < 32 && Math.abs(p.y + p.height - h.y) < 30;
  }

  function useDoor(g) {
    const h = houseOf(g.world.getCurrentRoom());
    if (!h) return;
    if (!h.open) {
      g.showNotification('Está cerrada. Arroyo la abrirá cuando termines tu entrenamiento');
      return;
    }
    if (window.SoundKit) window.SoundKit.tone({ freq: 190, freqTo: 80, sweep: 0.14, gain: 0.14, release: 0.18, stopAt: 0.2 });
    g.loadRoom(HOME, 72, 410);
    g.player.facing = 1;
  }

  function drawDoorPrompt(g, ctx, cam) {
    const h = nearDoor && houseOf(g.world.getCurrentRoom());
    if (!h || !h.open || !window.NPCs) return;
    const cm = g.controlsManager;
    const key = cm && cm.getPrimaryDisplayKey ? cm.getPrimaryDisplayKey('interact') : 'E';
    const pad = g.padIndex !== null && g.padIndex !== undefined;
    window.NPCs.drawBubble(ctx, `${key}${pad ? ' / Y' : ''} · Entrar`, h.x + DOOR_DX - cam.x, h.y - cam.y - 84 + Math.sin(t * 0.08) * 2);
  }

  // ------------------------------------------------------------------ interior
  // Colores lisos y formas de 3 px o más: con pixel art lo más fino se pierde
  function box(ctx, x, y, w, h, fill, line = 2) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (line) { ctx.lineWidth = line; ctx.strokeStyle = OUT; ctx.strokeRect(x, y, w, h); }
  }

  function bottle(ctx, x, y, color, s = 1) {
    ctx.lineWidth = 2; ctx.strokeStyle = OUT;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y - 9 * s, 9 * s, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e6f0e4';
    ctx.fillRect(x - 3 * s, y - 24 * s, 6 * s, 8 * s); ctx.strokeRect(x - 3 * s, y - 24 * s, 6 * s, 8 * s);
    ctx.fillStyle = '#a0713f';
    ctx.fillRect(x - 4 * s, y - 28 * s, 8 * s, 5 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(x - 5 * s, y - 13 * s, 3, 5 * s);
  }

  function drawInterior(ctx, cam) {
    const ox = -cam.x, oy = -cam.y;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // Pared encalada, zócalo de madera, vigas y piso
    ctx.fillStyle = '#c9b48e'; ctx.fillRect(-60, -60, 1080, 660);
    ctx.fillStyle = '#a98a62'; ctx.fillRect(-60, 366, 1080, 94);
    ctx.fillStyle = '#8f7150';
    for (let x = 24; x < 960; x += 60) ctx.fillRect(x, 372, 3, 88);
    ctx.fillStyle = '#7a5434'; ctx.fillRect(-60, 360, 1080, 9);
    ctx.fillStyle = '#5b3d25'; ctx.fillRect(-60, -60, 1080, 90);
    ctx.fillStyle = OUT; ctx.fillRect(-60, 30, 1080, 3);
    for (const x of [228, 522, 816]) box(ctx, x, 30, 24, 330, '#8a6440', 0);
    ctx.fillStyle = '#6b452b'; ctx.fillRect(-60, FLOOR, 1080, 140);
    ctx.fillStyle = '#b07c48'; ctx.fillRect(-60, FLOOR, 1080, 6);
    ctx.fillStyle = OUT; ctx.fillRect(-60, FLOOR - 3, 1080, 3);
    ctx.fillStyle = '#523220';
    ctx.fillRect(-60, 486, 1080, 3); ctx.fillRect(-60, 513, 1080, 3);
    for (let i = 0; i < 9; i++) { ctx.fillRect(60 + i * 108, 466, 3, 20); ctx.fillRect(114 + i * 108, 489, 3, 24); }

    // Puerta abierta a la laguna (izquierda)
    ctx.fillStyle = '#7a5434'; ctx.fillRect(-60, 330, 117, 130);
    ctx.fillStyle = '#b98a80'; ctx.fillRect(-60, 342, 105, 118);
    ctx.fillStyle = '#6f9a5a'; ctx.fillRect(-60, 432, 105, 28);
    ctx.fillStyle = OUT; ctx.fillRect(45, 342, 3, 118); ctx.fillRect(57, 330, 3, 130); ctx.fillRect(-60, 327, 120, 3);

    // Cama con manta de olas
    box(ctx, 105, 390, 9, 70, '#7a5434');
    box(ctx, 108, 426, 108, 22, '#efe4cc');
    box(ctx, 138, 420, 81, 28, '#4f8f8c');
    ctx.fillStyle = '#e6f7f5'; for (let i = 0; i < 4; i++) ctx.fillRect(147 + i * 18, 432 + (i % 2) * 3, 9, 3);
    box(ctx, 216, 411, 9, 49, '#7a5434');
    box(ctx, 114, 414, 24, 13, '#fffaf0');

    // Ventana redonda
    ctx.lineWidth = 3; ctx.strokeStyle = OUT;
    ctx.fillStyle = '#7a5434'; ctx.beginPath(); ctx.arc(378, 210, 57, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a6f96'; ctx.beginPath(); ctx.arc(378, 210, 45, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a5434'; ctx.fillRect(375, 165, 6, 90); ctx.fillRect(333, 207, 90, 6);
    // Mesita con jarrón de flores bajo la ventana
    box(ctx, 330, 405, 96, 9, '#a0713f');
    box(ctx, 339, 414, 9, 46, '#7a5434'); box(ctx, 408, 414, 9, 46, '#7a5434');
    box(ctx, 366, 381, 24, 24, '#c0663a');
    ctx.fillStyle = '#5f8f3e'; ctx.fillRect(369, 357, 3, 24); ctx.fillRect(378, 348, 3, 33); ctx.fillRect(387, 360, 3, 21);
    const petals = ['#e2705a', '#f6e27a', '#f2a3c0'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = petals[i]; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(370 + i * 9, [354, 345, 357][i], 6, 0, TAU); ctx.fill(); ctx.stroke();
    }

    // Lámpara eléctrica (la luz viene de la rueda)
    ctx.fillStyle = OUT; ctx.fillRect(471, 30, 3, 66);
    ctx.fillStyle = 'rgba(255, 232, 150, 0.22)'; ctx.beginPath(); ctx.arc(472, 111, 48, 0, TAU); ctx.fill();
    box(ctx, 460, 93, 25, 9, '#7d6e60');
    ctx.lineWidth = 2; ctx.fillStyle = '#ffe58a'; ctx.beginPath(); ctx.arc(472, 111, 10, 0, TAU); ctx.fill(); ctx.stroke();

    // Estantes con pociones, detrás del maestro
    for (const y of [180, 252, 324]) {
      box(ctx, 558, y, 246, 9, '#7a5434');
    }
    const cols = ['#7fe08a', '#6fb8d8', '#7fe08a', '#e2b25a', '#7fe08a', '#c98ad0'];
    for (let i = 0; i < 6; i++) {
      bottle(ctx, 582 + i * 39, 179, cols[i]);
      bottle(ctx, 582 + i * 39, 251, cols[(i + 3) % 6]);
    }
    for (const x of [588, 768]) box(ctx, x, 300, 24, 24, '#c0663a');

    // Estufa con la tetera (derecha)
    box(ctx, 864, 30, 18, 330, '#5d5550');
    box(ctx, 840, 360, 66, 90, '#6d645e');
    box(ctx, 846, 450, 9, 10, '#4a433f'); box(ctx, 891, 450, 9, 10, '#4a433f');
    box(ctx, 852, 396, 42, 33, '#2b1712');
    const f = Math.floor(t / 9) % 3;
    ctx.fillStyle = '#e2703a'; ctx.fillRect(858, 411, 30, 18); ctx.fillRect(861 + f * 6, 405, 12, 6);
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(867, 417 - (f === 1 ? 3 : 0), 12, 12);
    box(ctx, 855, 339, 33, 21, '#6fa3b8');
    // Alfombra
    ctx.fillStyle = '#3f8a8f'; ctx.fillRect(420, FLOOR, 330, 6);
    ctx.fillStyle = '#e6f7f5'; for (let x = 432; x < 744; x += 24) ctx.fillRect(x, FLOOR, 9, 3);
    ctx.restore();
  }

  // Mostrador, delante del maestro
  function drawCounter(ctx, cam) {
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    box(ctx, 564, 432, 156, 28, '#8a5f36');
    ctx.fillStyle = '#6b452b'; for (let x = 594; x < 716; x += 30) ctx.fillRect(x, 435, 3, 24);
    box(ctx, 555, 423, 174, 10, '#b58250');
    bottle(ctx, 579, 422, '#7fe08a');
    bottle(ctx, 603, 422, '#7fe08a');
    // Cuenco con monedas
    ctx.fillStyle = '#ffcf4d'; ctx.fillRect(687, 408, 24, 6);
    box(ctx, 684, 413, 30, 9, '#4f8f8c');
    ctx.restore();
  }

  // ------------------------------------------------------------------ ventana de la tienda
  let modal = null, elCoins = null, elMsg = null;

  // Cada poción (Potions.TYPES) es un botón: elegirlo compra una
  function build() {
    modal = document.createElement('div');
    modal.id = 'shop-modal';
    modal.className = 'modal-overlay hidden';
    const P = window.Potions;
    const item = (id) => {
      const ty = P.TYPES[id];
      return `<button class="btn-secondary shop-item" type="button" data-potion="${id}">` +
        `<span class="ui-icon shop-potion" data-icon="${ty.icon}" style="color:${ty.color}"></span>` +
        `<span class="shop-desc"><b>${ty.name}</b><span>${ty.desc}</span></span>` +
        `<span class="shop-side"><span class="shop-price"><span class="ui-icon" data-icon="coin"></span>${ty.price}</span>` +
        '<span class="shop-own"></span></span></button>';
    };
    modal.innerHTML =
      '<div class="modal-card pause-card shop-card">' +
      '  <h2 class="modal-title">POCIONES DE ARROYO</h2>' +
      '  <div class="shop-have">Tenés <span class="ui-icon" data-icon="coin"></span><b id="shop-coins"></b></div>' +
      `  <div class="shop-list">${P.ids.map(item).join('')}</div>` +
      '  <div id="shop-msg" class="shop-msg"></div>' +
      '  <div class="pause-actions"><button id="shop-exit" class="btn-start" type="button">SALIR</button></div>' +
      '</div>';
    document.getElementById('hud-overlay').appendChild(modal);
    if (window.UIIcons) window.UIIcons.fill(modal);
    elCoins = modal.querySelector('#shop-coins');
    elMsg = modal.querySelector('#shop-msg');
    modal.querySelectorAll('.shop-item').forEach((b) => b.addEventListener('click', () => buy(b.dataset.potion)));
    modal.querySelector('.shop-item').id = 'shop-first';
    modal.querySelector('#shop-exit').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  }

  const isOpen = () => !!modal && !modal.classList.contains('hidden');

  function refresh(msg, bad) {
    elCoins.textContent = window.Coins.total;
    modal.querySelectorAll('.shop-item').forEach((b) => {
      b.querySelector('.shop-own').textContent = `Tenés ${window.Potions.get(b.dataset.potion)}`;
      b.classList.toggle('is-dear', window.Coins.total < window.Potions.TYPES[b.dataset.potion].price);
    });
    elMsg.textContent = msg;
    elMsg.classList.toggle('is-bad', !!bad);
  }

  function open(g) {
    if (!modal || isOpen() || g.isPaused || g.deathTimer > 0) return;
    g.activeNote = null;
    g.hideDialog();
    g.isPaused = true;
    g.keys = {};
    refresh('');
    modal.classList.remove('hidden');
  }

  function close() {
    if (!isOpen()) return;
    const g = window.gameInstance;
    modal.classList.add('hidden');
    // Sin esto, Enter o Espacio seguirían apretando el botón escondido
    if (modal.contains(document.activeElement)) document.activeElement.blur();
    g.keys = {};
    g.isPaused = false;
  }

  function buy(id) {
    if (!isOpen()) return;
    const price = window.Potions.TYPES[id].price;
    if (!window.Coins.spend(price)) {
      const left = price - window.Coins.total;
      refresh(left === 1 ? 'Te falta 1 moneda' : `Te faltan ${left} monedas`, true);
      return;
    }
    window.Potions.add(1, id);
    // Las monedas ya quedaron guardadas: guardar también la poción
    if (window.SaveGame) window.SaveGame.saveNow();
    if (window.soundManager && window.soundManager.playPickup) window.soundManager.playPickup();
    refresh(id === 'energia' ? '¡Despacio con ese, que patea!' : '¡Que te haga bien!');
  }

  // Teclado y mando: la ventana se suma a los menús de MenuNavigator (igual que el mapa)
  function setupNav(nav) {
    if (!nav) return;
    nav.defaults['shop-modal'] = 'shop-first';
    const active = nav.getActiveMenu.bind(nav);
    nav.getActiveMenu = () => (isOpen() ? modal : active());
    const pad = nav.handlePad.bind(nav);
    nav.handlePad = (pressed, prev) => {
      if (isOpen() && ((pressed[1] && !prev[1]) || (pressed[9] && !prev[9]))) { close(); return true; }
      return pad(pressed, prev);
    };
  }

  // ------------------------------------------------------------------ instalación
  function install(g) {
    const H = window.GameHooks;
    build();
    setupNav(g.menuNav);
    H.onBeforeTogglePause.push(() => { if (!isOpen()) return false; close(); return true; });
    H.onBeforeUpdate.push((game, running) => { if (running) { t++; doorStep(game); } });
    H.onAction.push((game, action) => {
      if (action !== 'interact' || !nearDoor) return false;
      useDoor(game);
      return true;
    });
    // Adentro sigue la música de la laguna
    H.onRoomLoad.push((game, room) => {
      nearDoor = false;
      const sm = window.soundManager;
      if (room && room.id === HOME && sm && sm.enterLagunaTheme) sm.enterLagunaTheme();
    });
    H.onRenderWorld.push(drawDoorPrompt);

    const layer = (draw) => (world, ctx, cam) => {
      const room = world.getCurrentRoom();
      if (!room || room.id !== HOME) return;
      try { draw(ctx, cam); } catch (e) { console.error('[Casa de Arroyo]', e); }
    };
    const AR = window.AnimationRegistry;
    AR.registerLayer('world', 'arroyo-interior', { order: 47, after: layer(drawInterior) });
    AR.registerLayer('world', 'arroyo-counter', { order: 51, after: layer(drawCounter) });
  }

  window.MasterShop = { open, close, isOpen };
  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push((game) => {
    try { install(game); } catch (e) { console.error('[Casa de Arroyo] no se pudo iniciar:', e); }
  });
})();
