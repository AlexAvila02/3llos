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

    const labels = model.getMediaLabels(series);
    const sourceList = effectiveMode === 'arcs'
      ? rawArcs.map((arc, idx) => ({
        id: `arc:${arc.seasonId}:${arc.id}`,
        itemType: 'arc',
        seasonId: arc.seasonId,
        seasonNumber: arc.seasonNumber,
        arcId: arc.id,
        label: seasonsList.length > 1 && seasonArcs.length < 2
          ? `${arc.name} (${labels.sectionPrefix}${arc.seasonNumber})`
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
   * Abre o cierra el menú desplegable de arcos de la temporada actual.
   */
  function setArcsDropdownOpen(ctx, open) {
    const { el } = ctx;
    if (!el.arcsDropdown || !el.arcsDropdownMenu || !el.arcsDropdownBtn) return;
    const shouldOpen = Boolean(open) && !el.arcsDropdown.hidden;
    el.arcsDropdownMenu.hidden = !shouldOpen;
    el.arcsDropdown.classList.toggle('is-open', shouldOpen);
    el.arcsDropdownBtn.setAttribute('aria-expanded', String(shouldOpen));
  }

  /**
   * Formatea el rango de elementos de un resumen de arco/zona (`C1–2`, `M1–2`, `A1–2`).
   */
  function formatArcRangeLabel(summary, prefix = 'C') {
    if (!summary || summary.startEp === null || summary.endEp === null) return '';
    return summary.startEp === summary.endEp
      ? `${prefix}${summary.startEp}`
      : `${prefix}${summary.startEp}–${summary.endEp}`;
  }

  /**
   * Renderiza la barra superior de arcos/zonas/categorías con selector desplegable.
   */
  function renderArcsBar(ctx, stats, series, season) {
    const { el } = ctx;
    if (!el.arcsBar || !el.arcsDropdown || !el.arcsDropdownMenu || !el.arcsDropdownLabel) return;

    const ro = ctx.isReadOnly();
    const labels = model.getMediaLabels(series);
    const arcs = Array.isArray(season?.arcs) ? season.arcs : [];

    if (arcs.length === 0) {
      setArcsDropdownOpen(ctx, false);
      el.arcsDropdown.hidden = true;
      if (ro) {
        el.arcsBar.hidden = true;
        return;
      }
      el.arcsBar.hidden = false;
      if (el.arcsEmptyHint) el.arcsEmptyHint.hidden = false;
      if (el.addArcBtn) {
        el.addArcBtn.textContent = `+ Dividir en ${labels.groupPlural}`;
      }
      return;
    }

    el.arcsBar.hidden = false;
    el.arcsDropdown.hidden = false;
    if (el.arcsEmptyHint) el.arcsEmptyHint.hidden = true;
    if (el.addArcBtn) {
      el.addArcBtn.textContent = `+ ${labels.groupSingularCap}`;
    }

    if (ctx.activeArcFilter && !arcs.some((arc) => arc.id === ctx.activeArcFilter)) {
      ctx.activeArcFilter = null;
    }

    const summaryById = new Map((stats?.seasonArcSummaries || []).map((s) => [s.id, s]));
    const activeArc = ctx.activeArcFilter
      ? arcs.find((arc) => arc.id === ctx.activeArcFilter) || null
      : null;

    // Actualizar etiqueta del botón desplegable principal
    el.arcsDropdownLabel.innerHTML = '';
    if (activeArc) {
      const activeSummary = summaryById.get(activeArc.id);
      el.arcsDropdown.classList.add('has-active-arc');
      el.arcsDropdown.style.setProperty('--arc-color', activeArc.color);

      const dot = document.createElement('span');
      dot.className = 'arc-chip-dot';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'arc-chip-name';
      nameSpan.textContent = activeArc.name;
      el.arcsDropdownLabel.appendChild(dot);
      el.arcsDropdownLabel.appendChild(nameSpan);

      const rangeLabel = formatArcRangeLabel(activeSummary, labels.unitShortPrefix);
      if (rangeLabel) {
        const rangeSpan = document.createElement('span');
        rangeSpan.className = 'arc-chip-meta';
        rangeSpan.textContent = rangeLabel;
        el.arcsDropdownLabel.appendChild(rangeSpan);
      }
      if (activeSummary && model.isRated(activeSummary.avgScore)) {
        const avgSpan = document.createElement('span');
        avgSpan.className = 'arc-chip-avg';
        avgSpan.textContent = activeSummary.avgScore.toFixed(2);
        el.arcsDropdownLabel.appendChild(avgSpan);
      }
    } else {
      el.arcsDropdown.classList.remove('has-active-arc');
      el.arcsDropdown.style.removeProperty('--arc-color');

      const allLabel = document.createElement('span');
      allLabel.className = 'arc-chip-name';
      allLabel.textContent = `Todos (${labels.groupPlural})`;
      const countMeta = document.createElement('span');
      countMeta.className = 'arc-chip-meta';
      countMeta.textContent = `${arcs.length} ${arcs.length === 1 ? labels.groupSingular : labels.groupPlural}`;
      el.arcsDropdownLabel.appendChild(allLabel);
      el.arcsDropdownLabel.appendChild(countMeta);
    }

    // Construir lista desplegable con opciones para seleccionar o editar cada grupo
    el.arcsDropdownMenu.innerHTML = '';

    const allItem = document.createElement('div');
    allItem.className = `arcs-dropdown-item is-all${ctx.activeArcFilter === null ? ' active' : ''}`;
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'arcs-dropdown-option-main';
    allBtn.setAttribute('role', 'option');
    allBtn.setAttribute('aria-selected', String(ctx.activeArcFilter === null));
    allBtn.title = `Ver todos los ${labels.unitPlural} de la ${labels.sectionSingular}`;

    const allName = document.createElement('span');
    allName.className = 'arc-chip-name';
    allName.textContent = 'Todos';
    const allMeta = document.createElement('span');
    allMeta.className = 'arc-chip-meta';
    allMeta.textContent = `${arcs.length} ${arcs.length === 1 ? labels.groupSingular : labels.groupPlural}`;
    allBtn.appendChild(allName);
    allBtn.appendChild(allMeta);

    allBtn.addEventListener('click', () => {
      setArcsDropdownOpen(ctx, false);
      if (ctx.activeArcFilter === null) return;
      ctx.playUiPop();
      ctx.activeArcFilter = null;
      ctx.hoveredPointIndex = -1;
      ctx.renderAll();
    });
    allItem.appendChild(allBtn);
    el.arcsDropdownMenu.appendChild(allItem);

    const divider = document.createElement('div');
    divider.className = 'arcs-dropdown-divider';
    el.arcsDropdownMenu.appendChild(divider);

    arcs.forEach((arc) => {
      const summary = summaryById.get(arc.id);
      const isSelected = ctx.activeArcFilter === arc.id;

      const row = document.createElement('div');
      row.className = `arcs-dropdown-item${isSelected ? ' active' : ''}`;
      row.style.setProperty('--arc-color', arc.color);

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'arcs-dropdown-option-main';
      mainBtn.setAttribute('role', 'option');
      mainBtn.setAttribute('aria-selected', String(isSelected));
      mainBtn.title = isSelected ? `Quitar filtro de ${arc.name}` : `Seleccionar y filtrar ${arc.name}`;

      const dot = document.createElement('span');
      dot.className = 'arc-chip-dot';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'arc-chip-name';
      nameSpan.textContent = arc.name;

      mainBtn.appendChild(dot);
      mainBtn.appendChild(nameSpan);

      const rangeLabel = formatArcRangeLabel(summary, labels.unitShortPrefix);
      if (rangeLabel) {
        const rangeSpan = document.createElement('span');
        rangeSpan.className = 'arc-chip-meta';
        rangeSpan.textContent = rangeLabel;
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
        setArcsDropdownOpen(ctx, false);
        ctx.activeArcFilter = isSelected ? null : arc.id;
        ctx.hoveredPointIndex = -1;
        ctx.renderAll();
      });

      row.appendChild(mainBtn);

      if (!ro) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'arcs-dropdown-edit edit-only';
        editBtn.textContent = '✎';
        editBtn.title = `Editar ${labels.groupSingular} "${arc.name}"`;
        editBtn.setAttribute('aria-label', `Editar ${labels.groupSingular} ${arc.name}`);
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          ctx.playUiPop();
          setArcsDropdownOpen(ctx, false);
          global.SeriesTracker.arcsUi.openArcModal(ctx, arc);
        });
        row.appendChild(editBtn);
      }

      el.arcsDropdownMenu.appendChild(row);
    });
  }

  /**
   * Renderiza la leyenda interactiva de arcos/temporadas debajo del gráfico.
   */
  function renderChartSegmentsLegend(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.chartSegmentsLegend) return;
    const labels = model.getMediaLabels(series);

    const prefs = typeof ctx.getEffectiveChartPrefs === 'function'
      ? ctx.getEffectiveChartPrefs(series)
      : (ctx.chartPrefs || model.DEFAULT_CHART_PREFS);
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
    prefix.textContent = isSeasonScope ? `Filtro por ${labels.groupSingular}:` : 'Segmentos:';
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
      meta.textContent = `${seg.avgScore.toFixed(2)} · ${seg.count}${labels.unitShortPrefix.toLowerCase()}`;

      chip.appendChild(dot);
      chip.appendChild(name);
      chip.appendChild(meta);

      if (canFilter) {
        chip.title = isActive ? `Mostrar todos (${labels.groupPlural})` : `Filtrar ${labels.unitPlural} y destacar ${seg.name}`;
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
   * Renderiza la barra de selección múltiple de secciones cuando el alcance es "Elegir ...".
   */
  function renderSeasonsFilterBar(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.seasonsFilterBar) return;
    const labels = model.getMediaLabels(series);

    if (state.chartScope !== 'seasons') {
      el.seasonsFilterBar.hidden = true;
      return;
    }

    el.seasonsFilterBar.hidden = false;
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const selectedSeasons = Array.isArray(stats?.selectedSeasons)
      ? stats.selectedSeasons
      : model.getSelectedSeasons(series, season, 'seasons');
    const selectedSet = new Set(selectedSeasons.map((s) => s.id));
    series.selectedSeasonIds = selectedSeasons.map((s) => s.id);

    if (el.seasonsFilterSummary) {
      el.seasonsFilterSummary.textContent = selectedSeasons.length === 1
        ? '1 seleccionada'
        : `${selectedSeasons.length} seleccionadas`;
    }
    if (el.seasonsSelectAllBtn) {
      el.seasonsSelectAllBtn.disabled = selectedSeasons.length >= seasons.length;
    }
    if (el.seasonsSelectActiveBtn) {
      el.seasonsSelectActiveBtn.disabled = selectedSeasons.length === 1 && selectedSet.has(season.id);
    }

    if (!el.seasonsFilterChips) return;
    el.seasonsFilterChips.innerHTML = '';

    const summaryById = new Map((stats?.allSeasonSummaries || []).map((item) => [item.id, item]));
    seasons.forEach((sea, seaIdx) => {
      const isSelected = selectedSet.has(sea.id);
      const summary = summaryById.get(sea.id);
      const color = model.getSeasonColor(sea, seaIdx);

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `internal-compare-chip${isSelected ? '' : ' is-hidden'}`;
      chip.style.setProperty('--seg-color', color);
      chip.setAttribute('aria-pressed', String(isSelected));
      chip.title = isSelected ? `Ocultar ${model.getSeasonLabel(sea, false, series)}` : `Incluir ${model.getSeasonLabel(sea, false, series)}`;

      const dot = document.createElement('i');
      dot.className = 'segment-legend-dot';

      const label = document.createElement('span');
      label.textContent = model.getSeasonLabel(sea, true, series);

      const avg = document.createElement('small');
      avg.textContent = summary && model.isRated(summary.avgScore) ? summary.avgScore.toFixed(2) : '—';

      chip.appendChild(dot);
      chip.appendChild(label);
      chip.appendChild(avg);

      chip.addEventListener('click', () => {
        ctx.playUiPop();
        const currentIds = new Set(Array.isArray(series.selectedSeasonIds) ? series.selectedSeasonIds : []);
        if (currentIds.has(sea.id)) {
          if (currentIds.size <= 1) {
            ctx.showToast(`Deja al menos una ${labels.sectionSingular} seleccionada.`);
            return;
          }
          currentIds.delete(sea.id);
        } else {
          currentIds.add(sea.id);
        }
        series.selectedSeasonIds = seasons.filter((s) => currentIds.has(s.id)).map((s) => s.id);
        ctx.hoveredPointIndex = -1;
        if (el.chartTooltip) el.chartTooltip.hidden = true;
        if (!ctx.isReadOnly()) ctx.saveState();
        ctx.refreshAnalyticsAndVisuals();
      });

      el.seasonsFilterChips.appendChild(chip);
    });
  }

  /**
   * Renderiza la barra de configuración cuando el alcance del gráfico es "Comparar".
   */
  function renderInternalCompareBar(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.internalCompareBar) return;
    const labels = model.getMediaLabels(series);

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
          btn.title = resolved.hasArcs
            ? `Comparar ${labels.groupPlural} con notas`
            : `Crea al menos un ${labels.groupSingular} para comparar`;
        } else {
          btn.disabled = false;
        }
      });
    }

    const prefs = typeof ctx.getEffectiveChartPrefs === 'function'
      ? ctx.getEffectiveChartPrefs(series)
      : (ctx.chartPrefs || model.DEFAULT_CHART_PREFS);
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
          ? `Asigna ${labels.unitPlural} puntuados a tus ${labels.groupPlural} para compararlos aquí.`
          : `Puntúa ${labels.unitPlural} en tus ${labels.sectionPlural} para compararlas.`;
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
    setArcsDropdownOpen,
    renderArcsBar,
    renderChartSegmentsLegend,
    renderSeasonsFilterBar,
    renderInternalCompareBar
  });
})(window);
