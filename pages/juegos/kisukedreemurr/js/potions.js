/**
 * Pociones - Ruben: En Busca de Angelo (Claude)
 *
 * Tres pociones (TYPES). La acción "potion" (R / H, o LB en el mando) bebe la ELEGIDA, sin
 * ningún cartel: se nota en el sonido, las chispas y el casillero del HUD. Cuál es la elegida
 * se cambia en el menú de pausa (fila POCIÓN RÁPIDA, #pause-potions).
 *   cura     +1 de vida cada 7 s, 8 veces (~1 minuto). Se empieza con 5.
 *   fuerte   +2 de vida cada 1,5 s, 6 veces (9 s): cura más y más rápido, pero dura menos.
 *   energia  20 s de tajos y piernas mucho más rápidos (boost(), lo aplica journal.js).
 * Las dos nuevas se compran en la tienda de Arroyo (js/master-shop.js).
 *
 * Varias curas bebidas se acumulan: cada una lleva su propio reloj. Otro energizante suma tiempo.
 * El reloj cuenta cuadros de lógica (60 por segundo), así que se detiene en pausa.
 * Al morir se pierden los efectos activos (no las pociones que quedan).
 *
 * Hooks: onInit · onAction · onAfterUpdate · onBeforeTogglePause · onRestartGame (ver MAPA.md).
 * API: window.Potions = { TYPES, ids, get(id), total, count (de la elegida), selected, select(id),
 *   add(n, id), drink(), activeEffects() (curas), boost(), save(), restore(datos) }
 * La partida guardada (js/save-game.js) guarda save(). Antes era solo el número de curas: restore
 * acepta los dos.
 */
(function () {
  'use strict';

  const START_COUNT = 5;
  const TYPES = {
    cura: {
      name: 'Poción de cura', desc: '+1 de vida cada 7 s, durante 1 min',
      icon: 'potion', color: '#9cf0a4', price: 45, heal: 1, every: 7 * 60, ticks: 8
    },
    fuerte: {
      name: 'Cura fuerte', desc: '+2 de vida cada 1,5 s, durante 9 s',
      icon: 'potion-strong', color: '#ff9a9a', price: 80, heal: 2, every: 90, ticks: 6
    },
    energia: {
      name: 'Energizante', desc: 'Golpes y pasos más rápidos, durante 20 s',
      icon: 'potion-energy', color: '#ffb347', price: 60, frames: 20 * 60, atk: 1.6, move: 1.25
    }
  };
  const IDS = Object.keys(TYPES);
  const CALM = Object.freeze({ atk: 1, move: 1 });

  const state = { have: { cura: START_COUNT, fuerte: 0, energia: 0 }, pick: 'cura', effects: [], energy: 0 };
  let els = null;
  let frame = 0;
  let shownIcon = '';
  // ¿Lo último que se usó fue el mando? (el HUD muestra su botón en vez de la tecla)
  let lastPad = false;
  const markKeyboard = () => { lastPad = false; };
  window.addEventListener('keydown', markKeyboard, true);
  window.addEventListener('mousedown', markKeyboard, true);

  function readPad(game) {
    const pad = game.getPad ? game.getPad() : null;
    if (!pad) { lastPad = false; return; }
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i];
      if (b && b.pressed) { lastPad = true; return; }
    }
    for (let i = 0; i < Math.min(4, pad.axes.length); i++) {
      if (Math.abs(pad.axes[i] || 0) > 0.35) { lastPad = true; return; }
    }
  }

  // Cuánto le queda al efecto de una poción: 1 = recién bebida, 0 = nada
  function left(id) {
    const ty = TYPES[id];
    if (ty.frames) return Math.min(1, state.energy / ty.frames);
    let most = 0;
    for (const e of state.effects) if (e.id === id) most = Math.max(most, 1 - e.t / (ty.ticks * ty.every));
    return most;
  }

  function hud(game) {
    if (!els) {
      els = {
        slot: document.getElementById('potion-indicator'),
        count: document.getElementById('potion-count'),
        key: document.getElementById('potion-key')
      };
      els.icon = els.slot && els.slot.querySelector('.slot-icon');
    }
    const ty = TYPES[state.pick], n = state.have[state.pick];
    if (els.count) els.count.textContent = String(n);
    if (els.key) {
      const cm = game && game.controlsManager;
      // Con mando se muestra su botón (LB por defecto); si no, la tecla
      const padKey = lastPad && cm && cm.getPadDisplay ? cm.getPadDisplay('potion') : '';
      const k = padKey || (cm && cm.getPrimaryDisplayKey ? cm.getPrimaryDisplayKey('potion') : 'R');
      if (els.key.textContent !== (k || 'R')) els.key.textContent = k || 'R';
    }
    if (els.slot) {
      if (shownIcon !== ty.icon && els.icon && window.UIIcons) {
        shownIcon = ty.icon;
        els.icon.innerHTML = window.UIIcons.svg(ty.icon);
        els.icon.dataset.iconDone = '1';
        els.slot.style.setProperty('--potion', ty.color);
        els.slot.title = ty.name;
      }
      const rest = left(state.pick);
      els.slot.classList.toggle('is-active', rest > 0);
      els.slot.classList.toggle('is-empty', n <= 0);
      els.slot.style.setProperty('--left', rest.toFixed(3));   // rayita que se acorta (css/potions.css)
    }
    if (game && game.healthBar) game.healthBar.classList.toggle('hp-regen', state.effects.length > 0);
  }

  // Energizante: journal.js multiplica con esto la velocidad de ataque y de movimiento
  const boost = () => (state.energy > 0 ? TYPES.energia : CALM);
  function setEnergy(frames) {
    const was = state.energy > 0;
    state.energy = Math.max(0, frames);
    const j = window.gameInstance && window.gameInstance.journal;
    if (was !== state.energy > 0 && j) j.applyPassives();
  }
  function stopEffects() {
    state.effects.length = 0;
    setEnergy(0);
  }

  function drink(game) {
    const p = game.player;
    if (!p || p.dead || game.deathTimer > 0) return;
    const id = state.pick, ty = TYPES[id];
    if (state.have[id] <= 0) {
      if (els && els.slot && game.retriggerClass) game.retriggerClass(els.slot, 'slot-shake');
      return;
    }
    state.have[id]--;
    const x = p.x + p.width / 2, y = p.y + p.height / 2;
    const ps = window.particleSystem;
    if (window.soundManager && window.soundManager.playPickup) window.soundManager.playPickup();
    if (ps) ps.createDust(x, y, 14, ty.color);
    if (ty.frames) {
      setEnergy(state.energy + ty.frames);
      if (ps) ps.createShockwave(x, y, 40, ty.color, 3);
      if (p.anim) { p.anim.sy = 1.25; p.anim.vsy = 0; }
      if (window.SoundKit) window.SoundKit.tone({ type: 'sawtooth', freq: 180, freqTo: 900, sweep: 0.28, gain: 0.05, release: 0.3, stopAt: 0.34 });
    } else {
      state.effects.push({ id, t: 0 });
    }
    if (els && els.slot && game.retriggerClass) game.retriggerClass(els.slot, 'slot-pulse');
    hud(game);
  }

  function update(game, running) {
    if (!running) return;
    frame++;
    readPad(game);
    // Refrescar la tecla (teclado ↔ mando) y lo que queda del efecto, unas veces por segundo
    if (!state.effects.length && !state.energy) { if (frame % 30 === 0) hud(game); return; }
    const p = game.player;
    if (!p) return;
    if (p.dead || game.deathTimer > 0) { stopEffects(); hud(game); return; }

    let healed = 0;
    for (let i = state.effects.length - 1; i >= 0; i--) {
      const e = state.effects[i], ty = TYPES[e.id];
      e.t++;
      if (e.t % ty.every === 0) healed += ty.heal;
      if (e.t >= ty.ticks * ty.every) state.effects.splice(i, 1);
    }

    const ps = window.particleSystem;
    // Brillo suave que sube mientras dura la cura
    if (ps && state.effects.length && frame % 24 === 0 && Math.random() < 0.8) {
      ps.createDust(p.x + p.width / 2, p.y + p.height * 0.4, 2, TYPES[state.effects[0].id].color);
    }
    if (state.energy > 0) {
      setEnergy(state.energy - 1);
      // Estela que queda atrás al correr; quieto, chispas sueltas
      const fast = Math.abs(p.vx) > 1;
      if (ps && frame % (fast ? 4 : 14) === 0) {
        ps.createRunPuff(p.x + p.width / 2 - p.facing * 6, p.y + p.height * (0.25 + Math.random() * 0.6), -p.facing, 1, frame % 8 ? '#ffb347' : '#ffe484');
      }
    }

    if (healed > 0) {
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + healed);
      if (p.hp > before && ps) ps.createDoubleJumpSparks(p.x + p.width / 2, p.y + p.height / 2);
      game.updateHUD();
      hud(game);
    } else if (frame % 10 === 0 || (!state.effects.length && !state.energy)) {
      hud(game);
    }
  }

  // ------------------------------------------------------------------ guardado
  const amount = (n) => (typeof n === 'number' && n >= 0 ? Math.floor(n) : 0);
  function save() { return Object.assign({ pick: state.pick }, state.have); }
  // Sin datos: partida nueva. Un número: partidas de antes, cuando solo existía la de cura
  function restore(data) {
    const d = data && typeof data === 'object' ? data : { cura: typeof data === 'number' && data >= 0 ? data : START_COUNT };
    for (const id of IDS) state.have[id] = amount(d[id]);
    state.pick = TYPES[d.pick] ? d.pick : 'cura';
    stopEffects();
    refresh();
  }

  // Sumar pociones sin cortar las que ya están haciendo efecto (tienda de Arroyo)
  function add(n, id = 'cura') {
    state.have[id] += Math.max(0, n | 0);
    refresh();
  }

  function select(id) {
    if (!TYPES[id]) return;
    state.pick = id;
    refresh();
  }

  function refresh() {
    hud(window.gameInstance);
    renderMenu();
  }

  // ------------------------------------------------------------------ menú de pausa
  let menu = null, info = null;
  function buildMenu() {
    menu = document.getElementById('pause-potions');
    if (!menu) return;
    menu.innerHTML = '<div class="potion-title">POCIÓN RÁPIDA</div><div class="potion-row"></div><div class="potion-info"><b></b><span></span></div>';
    info = menu.querySelector('.potion-info');
    const row = menu.querySelector('.potion-row');
    for (const id of IDS) {
      const ty = TYPES[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-secondary potion-pick';
      b.dataset.potion = id;
      b.style.setProperty('--potion', ty.color);
      b.innerHTML = `<span class="ui-icon">${window.UIIcons ? window.UIIcons.svg(ty.icon) : ''}</span><b></b>`;
      b.addEventListener('click', () => {
        select(id);
        if (window.soundManager && window.soundManager.playPickup) window.soundManager.playPickup();
        if (window.SaveGame) window.SaveGame.saveNow();
      });
      // La línea de abajo cuenta la que se está mirando; al salir, la elegida
      for (const ev of ['mouseenter', 'focus']) b.addEventListener(ev, () => describe(id));
      for (const ev of ['mouseleave', 'blur']) b.addEventListener(ev, () => describe(state.pick));
      row.appendChild(b);
    }
    renderMenu();
  }

  function describe(id) {
    info.firstChild.textContent = TYPES[id].name;
    info.lastChild.textContent = state.have[id] > 0 || id === 'cura' ? TYPES[id].desc : TYPES[id].desc + ' · No tenés';
  }

  function renderMenu() {
    if (!menu) return;
    menu.querySelectorAll('.potion-pick').forEach((b) => {
      const id = b.dataset.potion, on = id === state.pick;
      b.classList.toggle('is-picked', on);
      b.classList.toggle('is-empty', state.have[id] <= 0);
      b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', `${TYPES[id].name}: ${state.have[id]}`);
      b.lastChild.textContent = state.have[id];
    });
    describe(state.pick);
  }

  window.Potions = {
    TYPES, ids: IDS,
    get: (id) => state.have[id] || 0,
    get count() { return state.have[state.pick]; },
    get total() { return IDS.reduce((n, id) => n + state.have[id], 0); },
    get selected() { return state.pick; },
    select, save, restore, add, boost,
    drink: () => window.gameInstance && drink(window.gameInstance),
    activeEffects: () => state.effects.length
  };

  const H = window.GameHooks = window.GameHooks || {};
  (H.onInit = H.onInit || []).push((game) => {
    (H.onAction = H.onAction || []).push((g, action) => {
      if (action !== 'potion') return false;
      drink(g);
      return true;
    });
    (H.onAfterUpdate = H.onAfterUpdate || []).push(update);
    (H.onBeforeTogglePause = H.onBeforeTogglePause || []).push(() => { renderMenu(); return false; });
    (H.onRestartGame = H.onRestartGame || []).push(() => restore());
    buildMenu();
    hud(game);
  });
})();
