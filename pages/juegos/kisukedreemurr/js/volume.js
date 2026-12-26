/**
 * Volumen - Ruben: En Busca de Angelo (Claude)
 *
 * Dos barras, MÚSICA y EFECTOS, de 0 a 100 % en pasos de 10. Aparecen en cada elemento con
 * `data-volumes` de index.html: pausa → OPCIONES y la ventana de controles (OPCIONES del inicio).
 *
 * Ratón o dedo: tocar o arrastrar la barra. Teclado o mando: izquierda / derecha (menu-nav.js
 * avisa con el evento 'menu-step'). Tocar el nombre, Enter o A: silencia y vuelve al valor anterior.
 *
 * El valor lo guarda y lo aplica audio.js (soundManager.volume / setVolume / level).
 * Hooks: onInit (MAPA.md).
 */
(function () {
  'use strict';

  const KINDS = [
    { id: 'music', name: 'MÚSICA', icon: 'music', label: 'Volumen de la música' },
    { id: 'sfx', name: 'EFECTOS', icon: 'sound', label: 'Volumen de los efectos de sonido' }
  ];
  const buttons = [];
  const before = { music: 10, sfx: 10 };   // a qué valor vuelve al sacar el silencio
  let dragFrom = 0;                        // valor al empezar a arrastrar (0: no se arrastra)

  function refresh() {
    for (const b of buttons) {
      const v = window.soundManager.volume[b.dataset.volume];
      b.setAttribute('aria-valuenow', v * 10);
      b.setAttribute('aria-valuetext', v * 10 + ' %');
      b.querySelectorAll('.vol-bar i').forEach((seg, i) => seg.classList.toggle('on', i < v));
      b.querySelector('.vol-num').textContent = v * 10 + '%';
    }
  }

  function set(kind, value) {
    const sm = window.soundManager;
    const v = Math.max(0, Math.min(10, value));
    if (v === sm.volume[kind]) return;
    if (!v) before[kind] = dragFrom || sm.volume[kind];
    sm.setVolume(kind, v);
    refresh();
    if (kind === 'sfx') sm.playPickup();   // una muestra; la música ya se escucha sola
  }

  function make(kind) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-secondary vol-btn';
    b.dataset.volume = kind.id;
    b.setAttribute('role', 'slider');
    b.setAttribute('aria-label', kind.label);
    b.setAttribute('aria-valuemin', 0);
    b.setAttribute('aria-valuemax', 100);
    b.innerHTML = `<span class="ui-icon">${window.UIIcons.svg(kind.icon)}</span><span class="btn-label">${kind.name}</span>`
      + `<span class="vol-bar">${'<i></i>'.repeat(10)}</span><span class="vol-num"></span>`;

    const bar = b.querySelector('.vol-bar');
    const now = () => window.soundManager.volume[kind.id];
    const point = (e) => {
      const r = bar.getBoundingClientRect();
      set(kind.id, Math.ceil((e.clientX - r.left) / r.width * 10));
    };
    let dragged = false;
    b.addEventListener('pointerdown', (e) => {
      dragged = e.target === bar && e.button === 0;
      if (!dragged) return;
      bar.setPointerCapture(e.pointerId);
      dragFrom = now();
      point(e);
    });
    bar.addEventListener('pointermove', (e) => { if (bar.hasPointerCapture(e.pointerId)) point(e); });
    bar.addEventListener('lostpointercapture', () => { dragFrom = 0; });
    b.addEventListener('click', (e) => {
      const fromBar = dragged && e.detail > 0;   // detail 0: teclado o mando
      dragged = false;
      if (!fromBar) set(kind.id, now() ? 0 : before[kind.id]);
    });
    b.addEventListener('menu-step', (e) => set(kind.id, now() + e.detail));
    buttons.push(b);
    return b;
  }

  window.GameHooks = window.GameHooks || {};
  (window.GameHooks.onInit = window.GameHooks.onInit || []).push(() => {
    document.querySelectorAll('[data-volumes]').forEach((box) => KINDS.forEach((k) => box.appendChild(make(k))));
    refresh();
  });
})();
