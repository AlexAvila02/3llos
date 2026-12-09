/**
 * Gestión visual de arcos, paleta de colores, leyenda de segmentos del gráfico
 * y barra de comparación interna de temporadas/arcos.
 */
(function (global) {
  const model = global.SeriesTracker.model;

  /**
   * Renderiza una paleta de colores seleccionable sincronizada con un input <input type="color">.
   */
  function renderColorPalette(container, customInput, selectedColor, onSelect) {
    if (!container) return;
    const normalized = model.sanitizeHexColor(selectedColor);
    container.innerHTML = '';

    model.SEGMENT_PALETTE.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-swatch-btn${normalized === hex ? ' active' : ''}`;
      btn.style.setProperty('--swatch-color', hex);
      btn.title = hex;
      btn.setAttribute('aria-label', `Color ${hex}`);
      btn.addEventListener('click', () => {
        onSelect(hex);
      });
      container.appendChild(btn);
    });

    if (customInput) {
      customInput.value = normalized || model.SEGMENT_PALETTE[0];
    }
  }

  /**
   * Resuelve qué elementos (temporadas o arcos) están disponibles para la comparación interna.
   */
  function resolveInternalCompareItems(stats, series, season, requestedMode) {
    const seasonsList = Array.isArray(stats?.allSeasonSummaries) ? stats.allSeasonSummaries : [];
    const seasonArcs = Array.isArray(stats?.seasonArcSummaries) ? stats.seasonArcSummaries : [];
    const allArcs = Array.isArray(stats?.allArcSummaries) ? stats.allArcSummaries : [];

    // Si la temporada activa tiene arcos, en modo arcos priorizamos los de la temporada activa salvo que haya más en toda la serie
    const rawArcs = seasonArcs.length >= 2 || allArcs.length <= seasonArcs.length
      ? seasonArcs
      : allArcs;

    let effectiveMode = requestedMode === 'arcs' ? 'arcs' : 'seasons';
    if (effectiveMode === 'seasons' && seasonsList.length <= 1 && rawArcs.length >= 2) {
      effectiveMode = 'arcs';
    }

    const sourceList = effectiveMode === 'arcs'
      ? rawArcs.map((arc, idx) => ({
        id: `arc:${arc.seasonId}:${arc.id}`,
        itemType: 'arc',
        seasonId: arc.seasonId,
        seasonNumber: arc.seasonNumber,
        arcId: arc.id,
        label: seasonsList.length > 1 && seasonArcs.length < 2
          ? `${arc.name} (T${arc.seasonNumber})`
          : arc.name,
        shortLabel: arc.name,
        color: arc.color || model.SEGMENT_PALETTE[idx % model.SEGMENT_PALETTE.length],
        avgScore: arc.avgScore,
        maxScore: arc.maxScore,
        minScore: arc.minScore,
        ratedCount: arc.ratedCount,
        totalEpisodes: arc.totalEpisodes,
        ratedPoints: arc.ratedPoints || []
      }))
      : seasonsList.map((sea) => ({
        id: `season:${sea.id}`,
        itemType: 'season',
        seasonId: sea.id,
        seasonNumber: sea.number,
        arcId: null,
        label: sea.shortLabel,
        shortLabel: sea.shortLabel,
        color: sea.color,
        avgScore: sea.avgScore,
        maxScore: sea.maxScore,
        minScore: sea.minScore,
        ratedCount: sea.ratedCount,
        totalEpisodes: sea.totalEpisodes,
        ratedPoints: sea.ratedPoints || []
      }));

    return {
      effectiveMode,
      items: sourceList,
      ratedItems: sourceList.filter((item) => item.ratedCount > 0),
      hasMultipleSeasons: seasonsList.length > 1,
      hasArcs: rawArcs.length > 0
    };
  }

  /**
   * Renderiza la barra superior de arcos de la temporada actual.
   */
  function renderArcsBar(ctx, stats, series, season) {
    const { el } = ctx;
    if (!el.arcsBar || !el.arcsChips) return;

    const ro = ctx.isReadOnly();
    const arcs = Array.isArray(season?.arcs) ? season.arcs : [];

    if (arcs.length === 0) {
      if (ro) {
        el.arcsBar.hidden = true;
        return;
      }
      el.arcsBar.hidden = false;
      el.arcsChips.innerHTML = '<span class="arcs-empty-hint">Sin arcos definidos en esta temporada</span>';
      if (el.addArcBtn) {
        el.addArcBtn.textContent = '+ Dividir en arcos';
      }
      return;
    }

    el.arcsBar.hidden = false;
    if (el.addArcBtn) {
      el.addArcBtn.textContent = '+ Arco';
    }

    if (ctx.activeArcFilter && !arcs.some((arc) => arc.id === ctx.activeArcFilter)) {
      ctx.activeArcFilter = null;
    }

    el.arcsChips.innerHTML = '';
    const summaryById = new Map((stats?.seasonArcSummaries || []).map((s) => [s.id, s]));

    // Chip "Todos"
    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = `arc-chip arc-chip-all${ctx.activeArcFilter === null ? ' active' : ''}`;
    allChip.textContent = 'Todos';
    allChip.title = 'Ver todos los capítulos de la temporada';
    allChip.addEventListener('click', () => {
      if (ctx.activeArcFilter === null) return;
      ctx.playUiPop();
      ctx.activeArcFilter = null;
      ctx.hoveredPointIndex = -1;
      ctx.renderAll();
    });
    el.arcsChips.appendChild(allChip);

    arcs.forEach((arc) => {
      const summary = summaryById.get(arc.id);
      const isSelected = ctx.activeArcFilter === arc.id;

      const wrap = document.createElement('div');
      wrap.className = `arc-chip${isSelected ? ' active' : ''}`;
      wrap.style.setProperty('--arc-color', arc.color);

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'arc-chip-main';
      mainBtn.title = isSelected ? 'Quitar filtro de este arco' : `Filtrar y destacar ${arc.name}`;

      const dot = document.createElement('span');
      dot.className = 'arc-chip-dot';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'arc-chip-name';
      nameSpan.textContent = arc.name;

      mainBtn.appendChild(dot);
      mainBtn.appendChild(nameSpan);

      if (summary && summary.startEp !== null && summary.endEp !== null) {
        const rangeSpan = document.createElement('span');
        rangeSpan.className = 'arc-chip-meta';
        rangeSpan.textContent = summary.startEp === summary.endEp
          ? `C${summary.startEp}`
          : `C${summary.startEp}–${summary.endEp}`;
        mainBtn.appendChild(rangeSpan);
      }

      if (summary && model.isRated(summary.avgScore)) {
        const avgSpan = document.createElement('span');
        avgSpan.className = 'arc-chip-avg';
        avgSpan.textContent = summary.avgScore.toFixed(2);
        mainBtn.appendChild(avgSpan);
      }

      mainBtn.addEventListener('click', () => {
        ctx.playUiPop();
        ctx.activeArcFilter = isSelected ? null : arc.id;
        ctx.hoveredPointIndex = -1;
        ctx.renderAll();
      });

      wrap.appendChild(mainBtn);

      if (!ro) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'arc-chip-edit edit-only';
        editBtn.textContent = '✎';
        editBtn.title = `Editar arco "${arc.name}"`;
        editBtn.setAttribute('aria-label', `Editar arco ${arc.name}`);
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          ctx.playUiPop();
          global.SeriesTracker.arcsUi.openArcModal(ctx, arc);
        });
        wrap.appendChild(editBtn);
      }

      el.arcsChips.appendChild(wrap);
    });
  }

  /**
   * Renderiza la leyenda interactiva de arcos/temporadas debajo del gráfico.
   */
  function renderChartSegmentsLegend(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.chartSegmentsLegend) return;

    const prefs = ctx.chartPrefs || model.DEFAULT_CHART_PREFS;
    if (state.chartScope === 'compare' || !prefs.showSegments || !stats?.scopeRated?.length) {
      el.chartSegmentsLegend.hidden = true;
      el.chartSegmentsLegend.innerHTML = '';
      return;
    }

    const segments = model.buildChartSegments(stats.scopeRated, series, season, state.chartScope);
    const colored = segments.filter((seg) => Boolean(seg.color));
    if (colored.length === 0) {
      el.chartSegmentsLegend.hidden = true;
      el.chartSegmentsLegend.innerHTML = '';
      return;
    }

    // Agrupar segmentos repetidos por clave para mostrar una ficha limpia por cada arco/temporada
    const groupedMap = new Map();
    colored.forEach((seg) => {
      const existing = groupedMap.get(seg.key);
      if (existing) {
        existing.count += seg.count;
        existing.scoreSum += seg.scoreSum;
        existing.avgScore = Math.round((existing.scoreSum / existing.count) * 100) / 100;
      } else {
        groupedMap.set(seg.key, { ...seg });
      }
    });

    const isSeasonScope = state.chartScope === 'season';
    el.chartSegmentsLegend.hidden = false;
    el.chartSegmentsLegend.innerHTML = '';

    const prefix = document.createElement('span');
    prefix.className = 'segments-legend-title';
    prefix.textContent = isSeasonScope ? 'Filtro por arco:' : 'Segmentos:';
    el.chartSegmentsLegend.appendChild(prefix);

    groupedMap.forEach((seg) => {
      const canFilter = isSeasonScope && seg.kind === 'arc';
      const isActive = canFilter && ctx.activeArcFilter === seg.id;
      const isDimmed = canFilter && ctx.activeArcFilter && ctx.activeArcFilter !== seg.id;

      const chip = document.createElement(canFilter ? 'button' : 'span');
      if (canFilter) chip.type = 'button';
      chip.className = `segment-legend-chip${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`;
      chip.style.setProperty('--seg-color', seg.color);

      const dot = document.createElement('i');
      dot.className = 'segment-legend-dot';

      const name = document.createElement('span');
      name.textContent = seg.name;

      const meta = document.createElement('small');
      meta.textContent = `${seg.avgScore.toFixed(2)} · ${seg.count}c`;

      chip.appendChild(dot);
      chip.appendChild(name);
      chip.appendChild(meta);

      if (canFilter) {
        chip.title = isActive ? 'Mostrar todos los arcos' : `Filtrar capítulos y destacar ${seg.name}`;
        chip.addEventListener('click', () => {
          ctx.playUiPop();
          ctx.activeArcFilter = isActive ? null : seg.id;
          ctx.hoveredPointIndex = -1;
          ctx.renderAll();
        });
      }

      el.chartSegmentsLegend.appendChild(chip);
    });
  }

  /**
   * Renderiza la barra de configuración cuando el alcance del gráfico es "Comparar Temps".
   */
  function renderInternalCompareBar(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.internalCompareBar) return;

    if (state.chartScope !== 'compare') {
      el.internalCompareBar.hidden = true;
      return;
    }

    el.internalCompareBar.hidden = false;
    const resolved = resolveInternalCompareItems(stats, series, season, ctx.compareInternalMode);
    ctx.compareInternalMode = resolved.effectiveMode;

    if (el.internalCompareTargetGroup) {
      el.internalCompareTargetGroup.querySelectorAll('[data-internal-compare]').forEach((btn) => {
        const modeVal = btn.dataset.internalCompare;
        const active = modeVal === resolved.effectiveMode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
        if (modeVal === 'arcs') {
          btn.disabled = !resolved.hasArcs;
          btn.title = resolved.hasArcs ? 'Comparar arcos con notas' : 'Crea al menos un arco para comparar arcos';
        } else {
          btn.disabled = false;
        }
      });
    }

    const prefs = ctx.chartPrefs || model.DEFAULT_CHART_PREFS;
    if (el.internalCompareAlignGroup) {
      el.internalCompareAlignGroup.hidden = prefs.chartType === 'bar';
      el.internalCompareAlignGroup.querySelectorAll('[data-internal-align]').forEach((btn) => {
        const active = btn.dataset.internalAlign === ctx.compareInternalAlign;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    if (el.internalCompareChips) {
      el.internalCompareChips.innerHTML = '';
      if (resolved.ratedItems.length === 0) {
        const emptyHint = document.createElement('span');
        emptyHint.className = 'arcs-empty-hint';
        emptyHint.textContent = resolved.effectiveMode === 'arcs'
          ? 'Asigna capítulos puntuados a tus arcos para compararlos aquí.'
          : 'Puntúa capítulos en tus temporadas para compararlas.';
        el.internalCompareChips.appendChild(emptyHint);
      } else {
        resolved.ratedItems.forEach((item) => {
          const isHidden = ctx.hiddenCompareSegments.has(item.id);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `internal-compare-chip${isHidden ? ' is-hidden' : ''}`;
          chip.style.setProperty('--seg-color', item.color);
          chip.title = isHidden ? `Mostrar ${item.label}` : `Ocultar ${item.label}`;

          const dot = document.createElement('i');
          dot.className = 'segment-legend-dot';

          const text = document.createElement('span');
          text.textContent = item.label;

          const avg = document.createElement('small');
          avg.textContent = item.avgScore !== null ? item.avgScore.toFixed(2) : '—';

          chip.appendChild(dot);
          chip.appendChild(text);
          chip.appendChild(avg);

          chip.addEventListener('click', () => {
            ctx.playUiPop();
            if (isHidden) {
              ctx.hiddenCompareSegments.delete(item.id);
            } else {
              const visibleCount = resolved.ratedItems.filter((it) => !ctx.hiddenCompareSegments.has(it.id)).length;
              if (visibleCount <= 1) {
                ctx.showToast('Deja al menos un elemento visible en la comparativa.');
                return;
              }
              ctx.hiddenCompareSegments.add(item.id);
            }
            ctx.internalCompareHover = null;
            ctx.refreshAnalyticsAndVisuals();
          });

          el.internalCompareChips.appendChild(chip);
        });
      }
    }

    if (el.internalOpenGlobalCompareBtn) {
      el.internalOpenGlobalCompareBtn.disabled = resolved.ratedItems.length === 0;
    }
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.arcsUi = Object.assign(global.SeriesTracker.arcsUi || {}, {
    renderColorPalette,
    resolveInternalCompareItems,
    renderArcsBar,
    renderChartSegmentsLegend,
    renderInternalCompareBar
  });
})(window);
