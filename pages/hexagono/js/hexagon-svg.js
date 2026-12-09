/**
 * Construcción del árbol SVG del Hexágono de Arquetipos y utilidades geométricas/SVG puras.
 */
(function (global) {
  const model = global.HexagonoApp.model;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HEX_RADIUS = 205;
  const RADAR_MAX_RADIUS = 192;
  const VIEWBOX_MIN_X = -430;
  const VIEWBOX_MIN_Y = -325;
  const VIEWBOX_W = 860;
  const VIEWBOX_H = 650;

  const ANCHOR_CONFIG = [
    { dx: 0, dy: -46, subDy: -28, anchor: 'middle' },
    { dx: 30, dy: -8, subDy: 10, anchor: 'start' },
    { dx: 30, dy: -4, subDy: 14, anchor: 'start' },
    { dx: 0, dy: 44, subDy: 61, anchor: 'middle' },
    { dx: -30, dy: -4, subDy: 14, anchor: 'end' },
    { dx: -30, dy: -8, subDy: 10, anchor: 'end' }
  ];

  function svgEl(tag, attrs = {}, textContent = null) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== null && value !== undefined) {
        el.setAttribute(key, String(value));
      }
    }
    if (textContent !== null && textContent !== undefined) {
      el.textContent = String(textContent);
    }
    return el;
  }

  function hexToRgba(hex, alpha) {
    if (!model.isValidHexColor(hex)) {
      return `rgba(129, 140, 248, ${alpha})`;
    }
    const clean = hex.trim().slice(1);
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getVertices(radius = HEX_RADIUS) {
    return model.VERTEX_ANGLES_DEG.map((_, i) => {
      const unit = model.getVertexUnitVector(i);
      return { x: unit.x * radius, y: unit.y * radius };
    });
  }

  function getEdgeMidpoints(vertices) {
    return vertices.map((v, i) => {
      const next = vertices[(i + 1) % vertices.length];
      return { x: (v.x + next.x) / 2, y: (v.y + next.y) / 2 };
    });
  }

  function pointsToAttr(pts) {
    return pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  }

  /**
   * Construye todas las capas del tablero SVG y devuelve sus referencias para animación e interacción.
   */
  function buildHexagonBoardSvg(svg, ctx, callbacks) {
    svg.innerHTML = '';
    svg.setAttribute('viewBox', `${VIEWBOX_MIN_X} ${VIEWBOX_MIN_Y} ${VIEWBOX_W} ${VIEWBOX_H}`);

    const sectorEls = [];
    const vertexEls = [];
    const nodeMap = new Map();

    const archetypes = ctx.board.archetypes;
    const vertices = getVertices(HEX_RADIUS);
    const midpoints = getEdgeMidpoints(vertices);

    // Definiciones de gradientes y filtros luminosos
    const defs = svgEl('defs');
    const baseGrad = svgEl('radialGradient', { id: 'hex-base-grad', cx: '50%', cy: '50%', r: '60%' });
    baseGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'rgba(30, 41, 74, 0.72)' }));
    baseGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'rgba(9, 14, 28, 0.88)' }));
    defs.appendChild(baseGrad);

    const glowFilter = svgEl('filter', { id: 'hex-glow-soft', x: '-40%', y: '-40%', width: '180%', height: '180%' });
    glowFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '4.5', result: 'blur' }));
    const merge = svgEl('feMerge');
    merge.appendChild(svgEl('feMergeNode', { in: 'blur' }));
    merge.appendChild(svgEl('feMergeNode', { in: 'SourceGraphic' }));
    glowFilter.appendChild(merge);
    defs.appendChild(glowFilter);

    archetypes.forEach((arch, idx) => {
      const grad = svgEl('radialGradient', {
        id: `hex-sector-grad-${idx}`,
        cx: '50%',
        cy: '50%',
        r: '75%'
      });
      grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': hexToRgba(arch.color, 0.08) }));
      grad.appendChild(svgEl('stop', { offset: '65%', 'stop-color': hexToRgba(arch.color, 0.28) }));
      grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': hexToRgba(arch.color, 0.54) }));
      defs.appendChild(grad);
    });

    ctx.board.people.forEach((person) => {
      if (!person.avatarUrl) return;
      const clip = svgEl('clipPath', { id: `hex-clip-${person.id}` });
      clip.appendChild(svgEl('circle', { cx: '0', cy: '0', r: '15.5' }));
      defs.appendChild(clip);
    });
    svg.appendChild(defs);

    // Capa orbital decorativa
    const orbitLayer = svgEl('g', { class: 'hex-orbit-layer' });
    orbitLayer.appendChild(svgEl('circle', {
      cx: '0',
      cy: '0',
      r: '246',
      class: 'hex-orbit-ring is-outer'
    }));
    orbitLayer.appendChild(svgEl('circle', {
      cx: '0',
      cy: '0',
      r: '226',
      class: 'hex-orbit-ring is-inner'
    }));
    svg.appendChild(orbitLayer);

    // Base hexagonal principal
    const hexBase = svgEl('polygon', {
      points: pointsToAttr(vertices),
      fill: 'url(#hex-base-grad)',
      stroke: 'rgba(255, 255, 255, 0.16)',
      'stroke-width': '1.6',
      class: 'hex-shell'
    });
    svg.appendChild(hexBase);

    // 6 Sectores territoriales centrados en cada vértice
    const sectorsLayer = svgEl('g', { id: 'hex-sectors-layer' });
    archetypes.forEach((arch, idx) => {
      const leftMid = midpoints[(idx + 5) % 6];
      const vertex = vertices[idx];
      const rightMid = midpoints[idx];
      const pts = [{ x: 0, y: 0 }, leftMid, vertex, rightMid];

      const sectorGroup = svgEl('g', {
        class: 'hex-sector',
        'data-arch-idx': String(idx),
        role: 'button',
        tabindex: '0',
        'aria-label': `Arquetipo ${arch.name} (${arch.dimension})`
      });

      const poly = svgEl('polygon', {
        points: pointsToAttr(pts),
        fill: `url(#hex-sector-grad-${idx})`,
        stroke: hexToRgba(arch.color, 0.45),
        'stroke-width': '1.2',
        class: 'hex-sector-poly'
      });

      const edgeGlow = svgEl('polyline', {
        points: pointsToAttr([leftMid, vertex, rightMid]),
        fill: 'none',
        stroke: arch.color,
        'stroke-width': '2.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        class: 'hex-sector-edge'
      });

      sectorGroup.appendChild(poly);
      sectorGroup.appendChild(edgeGlow);

      sectorGroup.addEventListener('pointerenter', () => callbacks.onSectorEnter(idx, arch, vertex));
      sectorGroup.addEventListener('pointerleave', () => callbacks.onSectorLeave(idx));
      sectorGroup.addEventListener('click', () => callbacks.onSectorClick(idx));
      sectorGroup.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          callbacks.onSectorClick(idx);
        }
      });

      sectorsLayer.appendChild(sectorGroup);
      sectorEls.push(sectorGroup);
    });
    svg.appendChild(sectorsLayer);

    // Rejilla concéntrica y ejes
    const gridLayer = svgEl('g', { class: 'hex-grid-layer', 'pointer-events': 'none' });
    [0.25, 0.5, 0.75, 1].forEach((scale, ringIdx) => {
      const ringPts = vertices.map((v) => ({ x: v.x * scale, y: v.y * scale }));
      gridLayer.appendChild(svgEl('polygon', {
        points: pointsToAttr(ringPts),
        fill: 'none',
        stroke: ringIdx === 3 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.09)',
        'stroke-width': ringIdx === 3 ? '1.8' : '1',
        'stroke-dasharray': ringIdx === 1 || ringIdx === 2 ? '4 5' : null
      }));
    });

    vertices.forEach((v, idx) => {
      gridLayer.appendChild(svgEl('line', {
        x1: '0',
        y1: '0',
        x2: v.x.toFixed(2),
        y2: v.y.toFixed(2),
        stroke: hexToRgba(archetypes[idx].color, 0.28),
        'stroke-width': '1.2'
      }));
      const mid = midpoints[idx];
      gridLayer.appendChild(svgEl('line', {
        x1: '0',
        y1: '0',
        x2: mid.x.toFixed(2),
        y2: mid.y.toFixed(2),
        stroke: 'rgba(255, 255, 255, 0.08)',
        'stroke-width': '1',
        'stroke-dasharray': '3 6'
      }));
    });

    gridLayer.appendChild(svgEl('circle', {
      cx: '0',
      cy: '0',
      r: (HEX_RADIUS * 0.12).toFixed(1),
      fill: 'rgba(15, 23, 42, 0.85)',
      stroke: 'rgba(255, 255, 255, 0.24)',
      'stroke-width': '1.2'
    }));
    gridLayer.appendChild(svgEl('text', {
      x: '0',
      y: '3.5',
      'text-anchor': 'middle',
      class: 'hex-center-label'
    }, 'HEXACO'));
    svg.appendChild(gridLayer);

    // Capa de polígono promedio del grupo
    const groupAvgGroup = svgEl('g', { id: 'hex-group-avg-layer', 'pointer-events': 'none' });
    svg.appendChild(groupAvgGroup);

    // Capa de radar HEXACO animado + tethers constelación
    const radarLayer = svgEl('g', { id: 'hex-radar-layer', 'pointer-events': 'none' });
    const tethersGroup = svgEl('g', { id: 'hex-tethers' });
    const radarPolyEl = svgEl('polygon', {
      id: 'hex-radar-poly',
      points: '0,0 0,0 0,0 0,0 0,0 0,0',
      fill: 'rgba(129, 140, 248, 0.24)',
      stroke: '#818cf8',
      'stroke-width': '2.2',
      'stroke-linejoin': 'round',
      opacity: '0',
      filter: 'url(#hex-glow-soft)'
    });
    const radarDotsGroup = svgEl('g', { id: 'hex-radar-dots', opacity: '0' });
    for (let i = 0; i < 6; i += 1) {
      radarDotsGroup.appendChild(svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '4.2',
        stroke: '#0b1020',
        'stroke-width': '1.5',
        fill: archetypes[i].color
      }));
    }
    radarLayer.appendChild(tethersGroup);
    radarLayer.appendChild(radarPolyEl);
    radarLayer.appendChild(radarDotsGroup);
    svg.appendChild(radarLayer);

    // Medallones y etiquetas de los 6 arquetipos en los vértices
    const verticesLayer = svgEl('g', { id: 'hex-vertices-layer' });
    archetypes.forEach((arch, idx) => {
      const v = vertices[idx];
      const cfg = ANCHOR_CONFIG[idx];
      const g = svgEl('g', {
        class: 'hex-vertex',
        'data-arch-idx': String(idx),
        role: 'button',
        tabindex: '0',
        'aria-label': `${arch.name} — ${arch.dimension}`
      });

      g.appendChild(svgEl('circle', {
        cx: v.x.toFixed(2),
        cy: v.y.toFixed(2),
        r: '22',
        fill: hexToRgba(arch.color, 0.14),
        stroke: hexToRgba(arch.color, 0.6),
        'stroke-width': '1.2',
        class: 'hex-vertex-halo'
      }));

      g.appendChild(svgEl('circle', {
        cx: v.x.toFixed(2),
        cy: v.y.toFixed(2),
        r: '16',
        fill: '#0c1324',
        stroke: arch.color,
        'stroke-width': '2.2',
        class: 'hex-vertex-core'
      }));

      g.appendChild(svgEl('text', {
        x: v.x.toFixed(2),
        y: (v.y + 5.5).toFixed(2),
        'text-anchor': 'middle',
        class: 'hex-vertex-emoji'
      }, arch.emoji));

      g.appendChild(svgEl('text', {
        x: (v.x + cfg.dx).toFixed(2),
        y: (v.y + cfg.dy).toFixed(2),
        'text-anchor': cfg.anchor,
        fill: '#f8fafc',
        class: 'hex-vertex-title'
      }, `${arch.key} · ${arch.name}`));

      g.appendChild(svgEl('text', {
        x: (v.x + cfg.dx).toFixed(2),
        y: (v.y + cfg.subDy).toFixed(2),
        'text-anchor': cfg.anchor,
        fill: arch.color,
        class: 'hex-vertex-dim'
      }, arch.dimension));

      g.addEventListener('pointerenter', () => callbacks.onVertexEnter(idx, arch, v));
      g.addEventListener('pointerleave', () => callbacks.onVertexLeave(idx));
      g.addEventListener('click', () => callbacks.onVertexClick(idx));

      verticesLayer.appendChild(g);
      vertexEls.push(g);
    });
    svg.appendChild(verticesLayer);

    // Fichas de personas
    const nodesLayer = svgEl('g', { id: 'hex-nodes-layer' });
    ctx.board.people.forEach((person) => {
      const dom = model.getDominantArchetypes(person, archetypes);
      const color = person.color || dom.primary.color;
      const px = person.pos.x * HEX_RADIUS;
      const py = person.pos.y * HEX_RADIUS;

      const g = svgEl('g', {
        class: 'hex-node',
        transform: `translate(${px.toFixed(2)}, ${py.toFixed(2)})`,
        'data-person-id': person.id,
        role: 'button',
        tabindex: '0',
        'aria-label': `${person.name} (${dom.primary.name})`
      });

      g.appendChild(svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '24',
        fill: hexToRgba(color, 0.16),
        stroke: hexToRgba(color, 0.55),
        'stroke-width': '1.2',
        class: 'hex-node-ring'
      }));

      g.appendChild(svgEl('circle', {
        cx: '0',
        cy: '0',
        r: '17',
        fill: '#0d1527',
        stroke: color,
        'stroke-width': '2.4',
        class: 'hex-node-circle'
      }));

      const emojiFallback = svgEl('text', {
        x: '0',
        y: '5.5',
        'text-anchor': 'middle',
        class: 'hex-node-emoji'
      }, person.emoji || '✨');
      g.appendChild(emojiFallback);

      if (person.avatarUrl) {
        const img = svgEl('image', {
          href: person.avatarUrl,
          x: '-15.5',
          y: '-15.5',
          width: '31',
          height: '31',
          preserveAspectRatio: 'xMidYMid slice',
          'clip-path': `url(#hex-clip-${person.id})`
        });
        img.addEventListener('error', () => {
          img.remove();
        });
        g.appendChild(img);
      }

      const displayName = person.name.length > 14 ? `${person.name.slice(0, 13)}…` : person.name;
      const pillWidth = Math.max(46, displayName.length * 7 + 16);
      g.appendChild(svgEl('rect', {
        x: (-pillWidth / 2).toFixed(1),
        y: '21',
        width: pillWidth.toFixed(1),
        height: '18',
        rx: '9',
        fill: 'rgba(8, 12, 24, 0.88)',
        stroke: hexToRgba(color, 0.45),
        'stroke-width': '1',
        class: 'hex-node-pill'
      }));

      g.appendChild(svgEl('text', {
        x: '0',
        y: '33',
        'text-anchor': 'middle',
        class: 'hex-node-label'
      }, displayName));

      callbacks.bindNodeEvents(g, person, color);
      nodesLayer.appendChild(g);
      nodeMap.set(person.id, g);
    });
    svg.appendChild(nodesLayer);

    return {
      radarPolyEl,
      radarDotsGroup,
      tethersGroup,
      groupAvgGroup,
      sectorEls,
      vertexEls,
      nodeMap
    };
  }

  global.HexagonoApp = global.HexagonoApp || {};
  global.HexagonoApp.svg = {
    HEX_RADIUS,
    RADAR_MAX_RADIUS,
    VIEWBOX_MIN_X,
    VIEWBOX_MIN_Y,
    VIEWBOX_W,
    VIEWBOX_H,
    svgEl,
    hexToRgba,
    getVertices,
    getEdgeMidpoints,
    pointsToAttr,
    buildHexagonBoardSvg
  };
})(window);
