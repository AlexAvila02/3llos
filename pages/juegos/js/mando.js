/**
 * Lógica del Test de Mando: detección mediante Gamepad API, esquema adaptable,
 * telemetría de sticks y gatillos, botones virtuales, historial reciente y prueba de vibración.
 * Requiere cargar mando-layouts.js previamente (window.MandoHelper).
 */
(function () {
  const {
    STANDARD_BUTTON_COUNT,
    BUTTON_LAYOUTS,
    clamp,
    formatAxis,
    getButtonLabel: getLabelForLayout,
    detectLayoutFromId,
    drawStickCanvas
  } = window.MandoHelper;

  const MAX_HISTORY_TAGS = 20;
  const SVG_STICK_RADIUS = 16;

  // Estado general de la prueba
  let currentLayout = 'xbox';
  let userSelectedLayout = false;
  let totalPresses = 0;
  const testedButtons = new Set();
  const virtualPressed = new Set();

  let activePadIndex = null;
  let lastPadsSignature = '';
  let lastActiveIndex = null;
  let prevPressed = [];
  let currentButtonCount = STANDARD_BUTTON_COUNT;
  let currentExtraAxisCount = 0;
  let lastRumbleTimer = null;

  const stickTrails = {
    left: [],
    right: []
  };

  // Referencias del DOM
  const statusDot = document.getElementById('statusDot');
  const gamepadNameEl = document.getElementById('gamepadName');
  const mappingBadgeEl = document.getElementById('mappingBadge');
  const gamepadSelect = document.getElementById('gamepadSelect');
  const layoutButtons = document.querySelectorAll('.layout-btn');

  const svgStickLeft = document.getElementById('svgStickLeft');
  const svgStickRight = document.getElementById('svgStickRight');
  const svgTriggerFill6 = document.getElementById('svgTriggerFill6');
  const svgTriggerFill7 = document.getElementById('svgTriggerFill7');

  const leftStickCanvas = document.getElementById('leftStickCanvas');
  const rightStickCanvas = document.getElementById('rightStickCanvas');
  const leftAxisXEl = document.getElementById('leftAxisX');
  const leftAxisYEl = document.getElementById('leftAxisY');
  const leftAxisMagEl = document.getElementById('leftAxisMag');
  const rightAxisXEl = document.getElementById('rightAxisX');
  const rightAxisYEl = document.getElementById('rightAxisY');
  const rightAxisMagEl = document.getElementById('rightAxisMag');

  const triggerBar6 = document.getElementById('triggerBar6');
  const triggerBar7 = document.getElementById('triggerBar7');
  const triggerVal6 = document.getElementById('triggerVal6');
  const triggerVal7 = document.getElementById('triggerVal7');

  const buttonsGrid = document.getElementById('buttonsGrid');
  const extraAxesSection = document.getElementById('extraAxesSection');
  const extraAxesGrid = document.getElementById('extraAxesGrid');

  const lastButtonEl = document.getElementById('lastButton');
  const pressedButtonsEl = document.getElementById('pressedButtons');
  const totalPressesEl = document.getElementById('totalPresses');
  const uniqueButtonsEl = document.getElementById('uniqueButtons');
  const connectedCountEl = document.getElementById('connectedCount');
  const rumbleBtn = document.getElementById('rumbleBtn');
  const resetBtn = document.getElementById('resetBtn');
  const rumbleStatusEl = document.getElementById('rumbleStatus');

  // Cache de elementos por índice de botón para actualizar SVG + chips sin consultar el DOM cada frame
  const svgButtonsByIndex = new Map();
  const chipButtonsByIndex = new Map();
  const extraAxisElements = [];

  function getButtonLabel(index) {
    return getLabelForLayout(index, currentLayout);
  }

  function applyLayoutLabels() {
    layoutButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layout === currentLayout);
    });

    document.querySelectorAll('[data-label-btn]').forEach((el) => {
      const idx = Number(el.dataset.labelBtn);
      el.textContent = getButtonLabel(idx).short;
    });

    chipButtonsByIndex.forEach((chip, idx) => {
      const labelEl = chip.querySelector('.pad-chip-label');
      if (labelEl) {
        labelEl.textContent = getButtonLabel(idx).short;
      }
    });
  }

  function setLayout(layout, isManual = true) {
    if (!BUTTON_LAYOUTS[layout]) return;
    currentLayout = layout;
    if (isManual) {
      userSelectedLayout = true;
    }
    applyLayoutLabels();
  }

  function updateUniqueCounter() {
    uniqueButtonsEl.textContent = `${testedButtons.size} / ${currentButtonCount}`;
  }

  function registerButtonPress(index) {
    totalPresses += 1;
    testedButtons.add(index);

    const { full } = getButtonLabel(index);
    lastButtonEl.textContent = full;
    totalPressesEl.textContent = String(totalPresses);
    updateUniqueCounter();

    const tag = document.createElement('div');
    tag.className = 'pressed-button-tag';
    tag.textContent = full;
    pressedButtonsEl.appendChild(tag);

    while (pressedButtonsEl.children.length > MAX_HISTORY_TAGS) {
      pressedButtonsEl.removeChild(pressedButtonsEl.firstChild);
    }
    pressedButtonsEl.scrollTop = pressedButtonsEl.scrollHeight;
  }

  function pressVirtualButton(index) {
    if (!virtualPressed.has(index)) {
      virtualPressed.add(index);
      registerButtonPress(index);
    }
  }

  function releaseVirtualButton(index) {
    virtualPressed.delete(index);
  }

  function clearAllVirtualButtons() {
    if (virtualPressed.size > 0) {
      virtualPressed.clear();
    }
  }

  function bindVirtualEvents(element, index) {
    element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pressVirtualButton(index);
    });
    element.addEventListener('pointerup', () => releaseVirtualButton(index));
    element.addEventListener('pointerleave', () => releaseVirtualButton(index));
    element.addEventListener('pointercancel', () => releaseVirtualButton(index));
  }

  function registerSvgButtons() {
    document.querySelectorAll('#gamepadSvg [data-button]').forEach((el) => {
      const idx = Number(el.dataset.button);
      if (!svgButtonsByIndex.has(idx)) {
        svgButtonsByIndex.set(idx, []);
      }
      svgButtonsByIndex.get(idx).push(el);
      bindVirtualEvents(el, idx);
    });
  }

  function buildButtonsGrid(count) {
    currentButtonCount = count;
    buttonsGrid.innerHTML = '';
    chipButtonsByIndex.clear();

    for (let i = 0; i < count; i += 1) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'pad-chip';
      chip.dataset.button = String(i);
      if (testedButtons.has(i)) {
        chip.classList.add('tested');
      }

      const labelSpan = document.createElement('span');
      labelSpan.className = 'pad-chip-label';
      labelSpan.textContent = getButtonLabel(i).short;

      const indexSpan = document.createElement('span');
      indexSpan.className = 'pad-chip-index';
      indexSpan.textContent = `B${i}`;

      chip.appendChild(labelSpan);
      chip.appendChild(indexSpan);
      bindVirtualEvents(chip, i);

      buttonsGrid.appendChild(chip);
      chipButtonsByIndex.set(i, chip);
    }

    updateUniqueCounter();
  }

  function buildExtraAxesGrid(totalAxes) {
    const extraCount = Math.max(0, totalAxes - 4);
    currentExtraAxisCount = extraCount;
    extraAxesGrid.innerHTML = '';
    extraAxisElements.length = 0;

    if (extraCount === 0) {
      extraAxesSection.hidden = true;
      return;
    }

    extraAxesSection.hidden = false;
    for (let axisIdx = 4; axisIdx < totalAxes; axisIdx += 1) {
      const item = document.createElement('div');
      item.className = 'extra-axis-item';

      const head = document.createElement('div');
      head.className = 'extra-axis-head';

      const title = document.createElement('span');
      title.textContent = `Eje ${axisIdx}`;

      const valueEl = document.createElement('span');
      valueEl.className = 'extra-axis-val';
      valueEl.textContent = '+0.000';

      head.appendChild(title);
      head.appendChild(valueEl);

      const track = document.createElement('div');
      track.className = 'extra-axis-track';

      const center = document.createElement('div');
      center.className = 'extra-axis-center';

      const marker = document.createElement('div');
      marker.className = 'extra-axis-marker';

      track.appendChild(center);
      track.appendChild(marker);
      item.appendChild(head);
      item.appendChild(track);
      extraAxesGrid.appendChild(item);

      extraAxisElements.push({ axisIdx, valueEl, marker });
    }
  }

  function updateExtraAxes(axes) {
    if (!axes || axes.length <= 4) {
      if (currentExtraAxisCount !== 0) {
        buildExtraAxesGrid(0);
      }
      return;
    }

    if (axes.length - 4 !== currentExtraAxisCount) {
      buildExtraAxesGrid(axes.length);
    }

    for (const entry of extraAxisElements) {
      const raw = Number(axes[entry.axisIdx] || 0);
      const clamped = clamp(raw, -1, 1);
      entry.valueEl.textContent = formatAxis(raw);
      entry.marker.style.left = `${((clamped + 1) / 2) * 100}%`;
    }
  }

  function readPadButtons(pad, previous) {
    const count = pad.buttons ? pad.buttons.length : 0;
    const pressed = new Array(count).fill(false);

    for (let i = 0; i < count; i += 1) {
      const btn = pad.buttons[i];
      if (!btn) continue;

      if (i === 6 || i === 7) {
        const val = clamp(Number(btn.value || 0), 0, 1);
        // Histéresis en gatillos analógicos para evitar rebotes cerca del umbral
        if (previous[i]) {
          pressed[i] = Boolean(btn.pressed || val >= 0.12);
        } else {
          pressed[i] = Boolean(btn.pressed || val >= 0.25);
        }
      } else {
        pressed[i] = Boolean(btn.pressed || btn.value > 0.5);
      }
    }

    // Compatibilidad con mandos no estándar (ejes 6/7 o hat switch en eje 9 para cruceta)
    if (pad.mapping !== 'standard' && pad.axes) {
      const a6 = pad.axes[6];
      const a7 = pad.axes[7];
      const a9 = pad.axes[9];

      if (a6 !== undefined) {
        if (a6 < -0.5) pressed[14] = true;
        if (a6 > 0.5) pressed[15] = true;
      }
      if (a7 !== undefined) {
        if (a7 < -0.5) pressed[12] = true;
        if (a7 > 0.5) pressed[13] = true;
      }
      if (a9 !== undefined && a9 >= -1.05 && a9 <= 1.05) {
        if (a9 > 0.3) pressed[14] = true;
        if (a9 < -0.2 && a9 > -0.9) pressed[15] = true;
        if (a9 < -0.6 || a9 > 0.9) pressed[12] = true;
        if (a9 > -0.3 && a9 < 0.6) pressed[13] = true;
      }
    }

    return pressed;
  }

  function getTriggerValue(pad, index) {
    if (virtualPressed.has(index)) {
      return 1;
    }
    const btn = pad && pad.buttons && pad.buttons[index];
    if (!btn) return 0;
    const val = clamp(Number(btn.value || 0), 0, 1);
    return btn.pressed && val === 0 ? 1 : val;
  }

  function updateSticksAndTriggers(pad, physicalPressed) {
    const lx = pad && pad.axes && pad.axes.length > 0 ? Number(pad.axes[0] || 0) : 0;
    const ly = pad && pad.axes && pad.axes.length > 1 ? Number(pad.axes[1] || 0) : 0;
    const rx = pad && pad.axes && pad.axes.length > 2 ? Number(pad.axes[2] || 0) : 0;
    const ry = pad && pad.axes && pad.axes.length > 3 ? Number(pad.axes[3] || 0) : 0;

    // Desplazamiento en el SVG acotado al radio del pozo
    const lMag = Math.hypot(lx, ly);
    const lScale = lMag > 1 ? SVG_STICK_RADIUS / lMag : SVG_STICK_RADIUS;
    svgStickLeft.setAttribute(
      'transform',
      `translate(${(lx * lScale).toFixed(2)}, ${(ly * lScale).toFixed(2)})`
    );

    const rMag = Math.hypot(rx, ry);
    const rScale = rMag > 1 ? SVG_STICK_RADIUS / rMag : SVG_STICK_RADIUS;
    svgStickRight.setAttribute(
      'transform',
      `translate(${(rx * rScale).toFixed(2)}, ${(ry * rScale).toFixed(2)})`
    );

    // Lecturas numéricas
    leftAxisXEl.textContent = formatAxis(lx);
    leftAxisYEl.textContent = formatAxis(ly);
    leftAxisMagEl.textContent = `${Math.round(clamp(lMag, 0, 1) * 100)}%`;

    rightAxisXEl.textContent = formatAxis(rx);
    rightAxisYEl.textContent = formatAxis(ry);
    rightAxisMagEl.textContent = `${Math.round(clamp(rMag, 0, 1) * 100)}%`;

    const l3Active = Boolean(physicalPressed[10] || virtualPressed.has(10));
    const r3Active = Boolean(physicalPressed[11] || virtualPressed.has(11));
    drawStickCanvas(leftStickCanvas, lx, ly, stickTrails.left, l3Active);
    drawStickCanvas(rightStickCanvas, rx, ry, stickTrails.right, r3Active);

    // Gatillos analógicos
    const t6 = getTriggerValue(pad, 6);
    const t7 = getTriggerValue(pad, 7);

    svgTriggerFill6.setAttribute('width', (t6 * 120).toFixed(1));
    svgTriggerFill7.setAttribute('width', (t7 * 120).toFixed(1));

    triggerBar6.style.width = `${(t6 * 100).toFixed(1)}%`;
    triggerBar7.style.width = `${(t7 * 100).toFixed(1)}%`;
    triggerVal6.textContent = `${Math.round(t6 * 100)}% (${t6.toFixed(2)})`;
    triggerVal7.textContent = `${Math.round(t7 * 100)}% (${t7.toFixed(2)})`;
  }

  function updateButtonVisuals(physicalPressed) {
    const total = Math.max(currentButtonCount, physicalPressed.length);

    for (let i = 0; i < total; i += 1) {
      const isPressed = Boolean(physicalPressed[i] || virtualPressed.has(i));
      const isTested = testedButtons.has(i);

      const svgEls = svgButtonsByIndex.get(i);
      if (svgEls) {
        for (const el of svgEls) {
          el.classList.toggle('pressed', isPressed);
          el.classList.toggle('tested', isTested);
        }
      }

      const chip = chipButtonsByIndex.get(i);
      if (chip) {
        chip.classList.toggle('pressed', isPressed);
        chip.classList.toggle('tested', isTested);
      }
    }
  }

  function getConnectedPads() {
    if (!navigator.getGamepads) {
      return { supported: false, pads: [] };
    }
    try {
      const raw = navigator.getGamepads();
      const pads = [];
      if (raw) {
        for (const p of raw) {
          if (p && p.connected) pads.push(p);
        }
      }
      return { supported: true, pads };
    } catch {
      return { supported: false, pads: [] };
    }
  }

  function syncGamepadSelector(pads) {
    const signature = pads.map((p) => `${p.index}:${p.id}:${p.mapping}`).join('|');
    if (signature === lastPadsSignature) {
      return;
    }
    lastPadsSignature = signature;
    connectedCountEl.textContent = String(pads.length);

    gamepadSelect.innerHTML = '';
    for (const pad of pads) {
      const opt = document.createElement('option');
      opt.value = String(pad.index);
      const cleanName = pad.id || `Mando ${pad.index + 1}`;
      opt.textContent = `#${pad.index + 1} · ${cleanName}`;
      gamepadSelect.appendChild(opt);
    }

    if (pads.length >= 2) {
      gamepadSelect.hidden = false;
      if (activePadIndex !== null && pads.some((p) => p.index === activePadIndex)) {
        gamepadSelect.value = String(activePadIndex);
      }
    } else {
      gamepadSelect.hidden = true;
    }
  }

  function updateConnectionHeader(supported, activePad) {
    if (!supported) {
      statusDot.classList.remove('connected');
      statusDot.classList.add('unsupported');
      gamepadNameEl.textContent = 'Este navegador no soporta Gamepad API';
      gamepadNameEl.title = '';
      mappingBadgeEl.hidden = true;
      return;
    }

    statusDot.classList.remove('unsupported');

    if (!activePad) {
      statusDot.classList.remove('connected');
      gamepadNameEl.textContent = 'Esperando mando... (presiona un botón para activarlo)';
      gamepadNameEl.title = '';
      mappingBadgeEl.hidden = true;
      return;
    }

    statusDot.classList.add('connected');
    const name = activePad.id || `Mando #${activePad.index + 1}`;
    gamepadNameEl.textContent = name;
    gamepadNameEl.title = name;

    mappingBadgeEl.hidden = false;
    if (activePad.mapping === 'standard') {
      mappingBadgeEl.textContent = 'Estándar';
      mappingBadgeEl.classList.remove('compat');
    } else {
      mappingBadgeEl.textContent = 'Compatibilidad';
      mappingBadgeEl.classList.add('compat');
    }
  }

  function pollLoop() {
    const { supported, pads } = getConnectedPads();

    if (!supported) {
      syncGamepadSelector([]);
      updateConnectionHeader(false, null);
      updateSticksAndTriggers(null, []);
      updateButtonVisuals([]);
      updateExtraAxes(null);
      requestAnimationFrame(pollLoop);
      return;
    }

    syncGamepadSelector(pads);

    let activePad = null;
    if (pads.length > 0) {
      activePad = pads.find((p) => p.index === activePadIndex) || pads[0];
      activePadIndex = activePad.index;
      if (!gamepadSelect.hidden) {
        gamepadSelect.value = String(activePadIndex);
      }
    } else {
      activePadIndex = null;
    }

    updateConnectionHeader(true, activePad);

    if (!activePad) {
      lastActiveIndex = null;
      prevPressed = [];
      if (currentButtonCount !== STANDARD_BUTTON_COUNT) {
        buildButtonsGrid(STANDARD_BUTTON_COUNT);
      }
      updateSticksAndTriggers(null, []);
      updateButtonVisuals([]);
      updateExtraAxes(null);
      requestAnimationFrame(pollLoop);
      return;
    }

    const desiredButtonCount = Math.max(
      STANDARD_BUTTON_COUNT,
      activePad.buttons ? activePad.buttons.length : STANDARD_BUTTON_COUNT
    );
    if (desiredButtonCount !== currentButtonCount) {
      buildButtonsGrid(desiredButtonCount);
    }

    const currentPressed = readPadButtons(activePad, prevPressed);

    // Al detectar un mando nuevo o cambiar de mando, evitar disparos fantasma iniciales
    if (lastActiveIndex !== activePad.index) {
      lastActiveIndex = activePad.index;
      prevPressed = currentPressed;
      if (!userSelectedLayout) {
        setLayout(detectLayoutFromId(activePad.id), false);
      }
    } else {
      for (let i = 0; i < currentPressed.length; i += 1) {
        if (currentPressed[i] && !prevPressed[i]) {
          registerButtonPress(i);
        }
      }
      prevPressed = currentPressed;
    }

    updateSticksAndTriggers(activePad, currentPressed);
    updateButtonVisuals(currentPressed);
    updateExtraAxes(activePad.axes);

    requestAnimationFrame(pollLoop);
  }

  function showRumbleMessage(msg) {
    rumbleStatusEl.textContent = msg;
    clearTimeout(lastRumbleTimer);
    lastRumbleTimer = setTimeout(() => {
      if (rumbleStatusEl.textContent === msg) {
        rumbleStatusEl.textContent = '';
      }
    }, 3500);
  }

  function testRumble() {
    const { supported, pads } = getConnectedPads();
    if (!supported) {
      showRumbleMessage('Tu navegador no soporta Gamepad API.');
      return;
    }

    const pad = pads.find((p) => p.index === activePadIndex) || pads[0];
    if (!pad) {
      showRumbleMessage('Conecta un mando físico para probar la vibración.');
      return;
    }

    if (pad.vibrationActuator && typeof pad.vibrationActuator.playEffect === 'function') {
      try {
        const result = pad.vibrationActuator.playEffect('dual-rumble', {
          duration: 400,
          strongMagnitude: 0.7,
          weakMagnitude: 0.45
        });
        if (result && typeof result.then === 'function') {
          result
            .then(() => showRumbleMessage('Vibración enviada al mando.'))
            .catch(() => showRumbleMessage('El mando o navegador rechazó la vibración.'));
        } else {
          showRumbleMessage('Vibración enviada al mando.');
        }
        return;
      } catch {
        showRumbleMessage('Este mando no pudo ejecutar la vibración.');
        return;
      }
    }

    if (pad.hapticActuators && pad.hapticActuators[0] && typeof pad.hapticActuators[0].pulse === 'function') {
      try {
        pad.hapticActuators[0].pulse(0.7, 400);
        showRumbleMessage('Vibración enviada al mando.');
        return;
      } catch {
        showRumbleMessage('Este mando no pudo ejecutar la vibración.');
        return;
      }
    }

    showRumbleMessage('Este mando o navegador no soporta vibración.');
  }

  function resetTest() {
    totalPresses = 0;
    testedButtons.clear();
    virtualPressed.clear();
    stickTrails.left.length = 0;
    stickTrails.right.length = 0;

    lastButtonEl.textContent = '-';
    totalPressesEl.textContent = '0';
    updateUniqueCounter();
    pressedButtonsEl.innerHTML = '';
    rumbleStatusEl.textContent = '';

    document.querySelectorAll('.pad-btn.tested, .pad-btn.pressed, .pad-chip.tested, .pad-chip.pressed').forEach((el) => {
      el.classList.remove('tested', 'pressed');
    });
  }

  // Eventos de interfaz
  layoutButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setLayout(btn.dataset.layout, true);
    });
  });

  gamepadSelect.addEventListener('change', () => {
    const chosen = Number(gamepadSelect.value);
    if (!Number.isNaN(chosen)) {
      activePadIndex = chosen;
      lastActiveIndex = null;
    }
  });

  rumbleBtn.addEventListener('click', testRumble);
  resetBtn.addEventListener('click', resetTest);

  window.addEventListener('pointerup', clearAllVirtualButtons);
  window.addEventListener('pointercancel', clearAllVirtualButtons);
  window.addEventListener('blur', clearAllVirtualButtons);

  window.addEventListener('gamepadconnected', (e) => {
    if (activePadIndex === null) {
      activePadIndex = e.gamepad.index;
    }
    if (!userSelectedLayout) {
      setLayout(detectLayoutFromId(e.gamepad.id), false);
    }
  });

  window.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad.index === activePadIndex) {
      activePadIndex = null;
      lastActiveIndex = null;
      prevPressed = [];
    }
  });

  // Inicialización
  registerSvgButtons();
  buildButtonsGrid(STANDARD_BUTTON_COUNT);
  applyLayoutLabels();

  if (typeof initThemeControls === 'function') {
    initThemeControls({ sound: 'slide' });
  }

  requestAnimationFrame(pollLoop);
})();
