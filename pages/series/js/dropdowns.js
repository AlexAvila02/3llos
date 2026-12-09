/**
 * Series Tracker · Menús desplegables genéricos (Popover API).
 *
 * Agrupa botones existentes dentro de paneles `popover="auto"` sin alterar sus
 * IDs ni sus listeners originales. Cada panel declara su comportamiento con
 * `data-dd-mode`:
 *   - "menu":  acciones; se cierra al pulsar un elemento.
 *   - "radio": una opción activa; el disparador muestra la opción elegida.
 *   - "multi": varias capas activables; queda abierto y muestra el conteo.
 *   - "panel": contenido libre (formularios); solo cierra con [data-dd-close].
 *
 * Marcado esperado:
 *   <button class="dd-trigger" commandfor="ID" command="toggle-popover">…
 *     <span data-dd-current></span> / <span data-dd-count></span>
 *   </button>
 *   <div class="dd-panel" id="ID" popover="auto" data-dd-mode="radio">…</div>
 */
(function () {
  'use strict';

  const supportsPopover = typeof HTMLElement !== 'undefined'
    && Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');
  const supportsCommand = typeof HTMLButtonElement !== 'undefined'
    && 'commandForElement' in HTMLButtonElement.prototype;
  const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports
    && CSS.supports('position-area', 'block-end');
  const supportsFocusgroup = typeof HTMLElement !== 'undefined'
    && 'focusGroup' in HTMLElement.prototype;
  // Si falta el invocador declarativo o el anclaje CSS, se posiciona por JS.
  const useJsPosition = !(supportsCommand && supportsAnchor);

  const ITEM_SELECTOR = 'button:not([disabled]):not([hidden]), input:not([disabled]):not([type="hidden"])';
  const OPEN_PANELS = new Set();

  function triggerFor(panel) {
    return document.querySelector(`[commandfor="${panel.id}"]`);
  }

  function isOpen(panel) {
    try {
      return panel.matches(':popover-open');
    } catch (_) {
      return panel.classList.contains('is-dd-open');
    }
  }

  /** Elementos navegables visibles dentro del panel. */
  function visibleItems(panel) {
    return Array.from(panel.querySelectorAll(ITEM_SELECTOR))
      .filter((item) => item.offsetParent !== null || item.getClientRects().length > 0);
  }

  function itemIsActive(item) {
    return item.classList.contains('active')
      || item.classList.contains('is-active')
      || item.getAttribute('aria-pressed') === 'true';
  }

  /** Coloca el panel bajo el disparador (solo sin anclaje CSS nativo). */
  function positionPanel(panel, trigger) {
    if (!useJsPosition || !trigger) return;
    const gap = 6;
    const rect = trigger.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;

    let left = rect.left;
    if (left + pw > vw - 8) left = Math.max(8, rect.right - pw);
    let top = rect.bottom + gap;
    if (top + ph > vh - 8 && rect.top - gap - ph > 8) top = rect.top - gap - ph;

    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }

  /** Sincroniza el texto/conteo del disparador con el estado de las opciones. */
  function syncTrigger(panel) {
    const trigger = triggerFor(panel);
    if (!trigger) return;
    const mode = panel.dataset.ddMode;
    const items = Array.from(panel.querySelectorAll('.dd-item'));

    if (mode === 'radio') {
      const active = items.find(itemIsActive);
      const current = trigger.querySelector('[data-dd-current]');
      if (active && current) {
        const label = active.dataset.ddLabel || active.textContent.replace(/\s+/g, ' ').trim();
        if (current.textContent !== label) current.textContent = label;
      }
    }

    if (mode === 'multi') {
      const count = items.filter(itemIsActive).length;
      const counter = trigger.querySelector('[data-dd-count]');
      if (counter) {
        const text = String(count);
        if (counter.textContent !== text) counter.textContent = text;
        counter.classList.toggle('is-zero', count === 0);
      }
    }

    // Resalta el disparador si alguna acción interna está en estado activo.
    if (mode === 'menu') {
      trigger.classList.toggle('has-active-item', items.some((it) => it.classList.contains('is-active')));
    }
  }

  function closePanel(panel) {
    if (!isOpen(panel)) return;
    if (supportsPopover) panel.hidePopover();
  }

  function focusItem(panel, index) {
    const items = visibleItems(panel);
    if (!items.length) return;
    const next = (index + items.length) % items.length;
    items[next].focus({ preventScroll: true });
  }

  /** Navegación con flechas, Home/End (respaldo de focusgroup). */
  function bindKeyboard(panel) {
    const group = panel.querySelector('[focusgroup]');
    if (group && supportsFocusgroup) return;
    if (group) {
      group.setAttribute('role', 'menu');
      group.querySelectorAll('button:not([role])').forEach((btn) => btn.setAttribute('role', 'menuitem'));
    }

    panel.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      if (event.target.tagName === 'INPUT' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return;
      const items = visibleItems(panel);
      const current = items.indexOf(document.activeElement);
      event.preventDefault();
      if (event.key === 'Home') return focusItem(panel, 0);
      if (event.key === 'End') return focusItem(panel, items.length - 1);
      const step = event.key === 'ArrowUp' ? -1 : 1;
      focusItem(panel, current < 0 ? 0 : current + step);
    });
  }

  function initPanel(panel) {
    const trigger = triggerFor(panel);
    if (!trigger) return;
    const mode = panel.dataset.ddMode || 'menu';

    if (useJsPosition) panel.classList.add('dd-js-pos');

    // Sin popover nativo: el panel queda como bloque desplegable simple.
    if (!supportsPopover) {
      panel.removeAttribute('popover');
      panel.hidden = true;
      trigger.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        panel.classList.toggle('is-dd-open', !panel.hidden);
        trigger.setAttribute('aria-expanded', String(!panel.hidden));
      });
    } else if (!supportsCommand) {
      // Respaldo del invocador declarativo `commandfor`.
      let wasOpenOnPointer = false;
      trigger.addEventListener('pointerdown', () => { wasOpenOnPointer = isOpen(panel); });
      trigger.addEventListener('click', () => {
        if (wasOpenOnPointer || isOpen(panel)) {
          wasOpenOnPointer = false;
          panel.hidePopover();
          return;
        }
        panel.showPopover();
      });
    }

    // Diferencia aperturas por teclado (entran al menú) de aperturas con puntero.
    let openedByPointer = false;
    trigger.addEventListener('pointerdown', () => { openedByPointer = true; });
    trigger.addEventListener('keydown', (event) => {
      openedByPointer = false;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!isOpen(panel)) trigger.click();
        else focusItem(panel, 0);
      }
    });

    // Posición preliminar antes de pintar (evita un parpadeo en el respaldo JS).
    panel.addEventListener('beforetoggle', (event) => {
      if (!useJsPosition || event.newState !== 'open') return;
      const rect = trigger.getBoundingClientRect();
      panel.style.left = `${Math.round(rect.left)}px`;
      panel.style.top = `${Math.round(rect.bottom + 6)}px`;
    });

    panel.addEventListener('toggle', (event) => {
      const open = event.newState === 'open';
      trigger.setAttribute('aria-expanded', String(open));
      trigger.classList.toggle('is-open', open);
      if (open) {
        OPEN_PANELS.add(panel);
        syncTrigger(panel);
        positionPanel(panel, trigger);
        if (!openedByPointer) {
          const items = visibleItems(panel);
          const target = mode === 'radio' ? (items.find(itemIsActive) || items[0]) : items[0];
          if (target) target.focus({ preventScroll: true });
        }
      } else {
        OPEN_PANELS.delete(panel);
      }
      openedByPointer = false;
    });

    // Cierre tras activar una acción u opción (las capas "multi" quedan abiertas).
    panel.addEventListener('click', (event) => {
      const item = event.target.closest('button');
      if (!item || !panel.contains(item)) return;
      if (item.hasAttribute('data-dd-close')) {
        setTimeout(() => closePanel(panel), 0);
        return;
      }
      if (mode === 'menu' || mode === 'radio') {
        setTimeout(() => closePanel(panel), mode === 'radio' ? 120 : 0);
      }
    });

    // Mantiene el disparador al día cuando la app cambia clases o atributos.
    const observer = new MutationObserver(() => syncTrigger(panel));
    observer.observe(panel, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'aria-pressed', 'hidden', 'disabled'],
    });

    bindKeyboard(panel);
    syncTrigger(panel);
  }

  function repositionOpenPanels() {
    if (!useJsPosition) return;
    OPEN_PANELS.forEach((panel) => positionPanel(panel, triggerFor(panel)));
  }

  function init() {
    document.querySelectorAll('.dd-panel[id]').forEach(initPanel);
    window.addEventListener('resize', repositionOpenPanels);
    window.addEventListener('scroll', repositionOpenPanels, { passive: true, capture: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
