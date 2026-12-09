/**
 * Renderizado de estadísticas KPI, pestañas de series/temporadas y lista de capítulos.
 */
(function (global) {
  const model = global.SeriesTracker.model;

  /**
   * Actualiza las tarjetas KPI y la cabecera del gráfico.
   */
  function renderStats(ctx, stats, series, activeSeason) {
    const { el, state } = ctx;
    const arcsUi = global.SeriesTracker.arcsUi;
    const labels = model.getMediaLabels(series);
    const isSeriesScope = state.chartScope === 'series';
    const isSeasonsScope = state.chartScope === 'seasons';
    const isCompareScope = state.chartScope === 'compare';
    const selectedSeasons = Array.isArray(stats.selectedSeasons) ? stats.selectedSeasons : [activeSeason];
    const isMultiSeasonSelection = isSeasonsScope && selectedSeasons.length > 1;
    const useSeriesSummary = isSeriesScope || (isCompareScope && series.seasons.length > 1) || isMultiSeasonSelection;
    const scopeLabel = model.formatSeasonsScopeLabel(series, activeSeason, state.chartScope, selectedSeasons);

    el.statSeasonAvg.textContent = stats.seasonAvg !== null ? stats.seasonAvg.toFixed(2) : '—';
    el.statSeasonAvgSub.textContent = `${stats.seasonRated.length} / ${stats.seasonTotalEpisodes} ${labels.unitShortPlural} en ${model.getSeasonLabel(activeSeason, true, series)}`;

    el.statSeriesAvg.textContent = stats.seriesAvg !== null ? stats.seriesAvg.toFixed(2) : '—';
    el.statSeriesAvgSub.textContent = `${stats.allRated.length} / ${stats.totalSeriesEpisodes} ${labels.unitShortPlural} en ${series.seasons.length} ${series.seasons.length === 1 ? labels.sectionShort.toLowerCase() : labels.sectionShortPlural}`;

    if (stats.maxScore !== null) {
      el.statMaxEp.textContent = model.formatScore(stats.maxScore);
      el.statMaxEpSub.textContent = model.formatExtremumLabels(stats.maxEpisodes, useSeriesSummary || series.seasons.length > 1, series);
    } else {
      el.statMaxEp.textContent = '—';
      el.statMaxEpSub.textContent = 'Sin puntuaciones';
    }

    if (stats.minScore !== null) {
      el.statMinEp.textContent = model.formatScore(stats.minScore);
      el.statMinEpSub.textContent = model.formatExtremumLabels(stats.minEpisodes, useSeriesSummary || series.seasons.length > 1, series);
    } else {
      el.statMinEp.textContent = '—';
      el.statMinEpSub.textContent = 'Sin puntuaciones';
    }

    const done = stats.scopeRated.length;
    const total = stats.scopeTotalEpisodes;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    el.statProgress.textContent = `${done} / ${total}`;
    el.statProgressBar.style.width = `${pct}%`;
    el.statProgressSub.textContent = `${pct}% · ${isSeasonsScope ? scopeLabel : (useSeriesSummary ? labels.wholeLabel : model.getSeasonLabel(activeSeason, true, series))}`;

    const prefs = typeof ctx.getEffectiveChartPrefs === 'function'
      ? ctx.getEffectiveChartPrefs(series)
      : (ctx.chartPrefs || model.DEFAULT_CHART_PREFS);
    const scaleNote = prefs.yScaleMode === 'auto' ? 'escala automática' : 'escala 0 a 10';
    if (isCompareScope) {
      const targetLabel = ctx.compareInternalMode === 'arcs' ? labels.groupPlural : labels.sectionPlural;
      el.chartSubtitle.textContent = `Comparativa de ${targetLabel} dentro del ${labels.entitySingular} (${scaleNote})`;
    } else if (isSeasonsScope) {
      el.chartSubtitle.textContent = `${scopeLabel} · ${stats.scopeRated.length} ${labels.unitPlural} puntuados (${scaleNote})`;
    } else if (isSeriesScope) {
      el.chartSubtitle.textContent = `Evolución completa (${labels.wholeLabel.toLowerCase()}) · ${stats.allRated.length} ${labels.unitPlural} puntuados (${scaleNote})`;
    } else if (labels.ratingMode === 'aspects') {
      el.chartSubtitle.textContent = `${model.getSeasonLabel(activeSeason, false, series)} · puntuación por criterios (${scaleNote})`;
    } else {
      el.chartSubtitle.textContent = `${model.getSeasonLabel(activeSeason, false, series)} · evolución ${labels.unitSingular} a ${labels.unitSingular} (${scaleNote})`;
    }

    // Franja analítica (Tendencia, Mediana, Consistencia, Amplitud)
    const analytics = stats.analytics || {};
    if (el.insightTrendVal && el.insightTrendChip) {
      el.insightTrendChip.classList.remove('is-up', 'is-down', 'is-flat');
      if (analytics.trend) {
        const { direction, slope } = analytics.trend;
        const sign = slope >= 0 ? '+' : '';
        if (direction === 'up') {
          el.insightTrendVal.textContent = `↗ En alza (${sign}${slope.toFixed(2)}${labels.unitPer})`;
          el.insightTrendChip.classList.add('is-up');
        } else if (direction === 'down') {
          el.insightTrendVal.textContent = `↘ A la baja (${slope.toFixed(2)}${labels.unitPer})`;
          el.insightTrendChip.classList.add('is-down');
        } else {
          el.insightTrendVal.textContent = `→ Estable (${sign}${slope.toFixed(2)}${labels.unitPer})`;
          el.insightTrendChip.classList.add('is-flat');
        }
      } else {
        el.insightTrendVal.textContent = stats.scopeRated.length === 1 ? `Requiere 2+ ${labels.unitShortPlural}` : '—';
      }
    }

    if (el.insightMedianVal) {
      el.insightMedianVal.textContent = analytics.median !== null && analytics.median !== undefined
        ? model.formatScore(analytics.median)
        : '—';
    }

    if (el.insightConsistencyVal) {
      if (analytics.stdDev !== null && analytics.stdDev !== undefined && stats.scopeRated.length >= 2) {
        el.insightConsistencyVal.textContent = `${analytics.consistencyLabel} (σ ${analytics.stdDev.toFixed(2)})`;
      } else {
        el.insightConsistencyVal.textContent = stats.scopeRated.length === 1 ? `1 ${labels.unitSingular}` : '—';
      }
    }

    if (el.insightSpreadVal) {
      if (stats.minScore !== null && stats.maxScore !== null) {
        el.insightSpreadVal.textContent = `${model.formatScore(stats.minScore)} – ${model.formatScore(stats.maxScore)} (Δ ${analytics.spread.toFixed(1)})`;
      } else {
        el.insightSpreadVal.textContent = '—';
      }
    }

    // Leyenda dinámica sincronizada con las capas activas
    const isSingleSelectedSeason = isSeasonsScope && selectedSeasons.length === 1;
    const showSeasonAvg = !isCompareScope && prefs.showAverage && (
      (!isSeriesScope && !isSeasonsScope && stats.seasonAvg !== null) ||
      (isSingleSelectedSeason && stats.selectionAvg !== null)
    );
    const showSeriesAvg = !isCompareScope && prefs.showAverage && (
      (isMultiSeasonSelection && stats.selectionAvg !== null) ||
      (!isMultiSeasonSelection && stats.seriesAvg !== null && (series.seasons.length > 1 || isSeriesScope))
    );
    if (el.legendSeasonAvgItem) {
      el.legendSeasonAvgItem.style.display = showSeasonAvg ? 'inline-flex' : 'none';
    }
    if (el.legendSeriesAvgItem) {
      el.legendSeriesAvgItem.style.display = showSeriesAvg ? 'inline-flex' : 'none';
    }
    if (el.legendTrendItem) {
      el.legendTrendItem.hidden = isCompareScope || !(prefs.showTrend && stats.scopeRated.length >= 2);
    }
    if (el.legendMaItem) {
      el.legendMaItem.hidden = isCompareScope || !(prefs.showMovingAvg && stats.scopeRated.length >= 3);
    }
    if (el.legendMaxItem) {
      el.legendMaxItem.style.display = !isCompareScope && prefs.showMax ? 'inline-flex' : 'none';
    }
    if (el.legendMinItem) {
      el.legendMinItem.style.display = !isCompareScope && prefs.showMin ? 'inline-flex' : 'none';
    }
    if (el.chartExportPngBtn) {
      const compareHasData = isCompareScope && global.SeriesTracker.chart?.getVisibleInternalCompareItems
        ? global.SeriesTracker.chart.getVisibleInternalCompareItems(ctx, stats, series, activeSeason).items.length > 0
        : false;
      el.chartExportPngBtn.disabled = isCompareScope ? !compareHasData : stats.scopeRated.length === 0;
    }

    syncSeriesFinalScoreUi(el, series, activeSeason, state.chartScope, ctx.finalScoreTarget);
    syncExtraScoresUi(el, series, activeSeason, state.chartScope, ctx.extraScoresTarget, ctx.isReadOnly(), ctx.activeOpeningNumber);

    if (arcsUi) {
      arcsUi.renderArcsBar(ctx, stats, series, activeSeason);
      if (arcsUi.renderSeasonsFilterBar) {
        arcsUi.renderSeasonsFilterBar(ctx, stats, series, activeSeason);
      }
      arcsUi.renderInternalCompareBar(ctx, stats, series, activeSeason);
      arcsUi.renderChartSegmentsLegend(ctx, stats, series, activeSeason);
    }
  }

  /**
   * Actualiza la apariencia visual, los botones de ámbito y el valor del campo de nota final.
   */
  function syncSeriesFinalScoreUi(el, series, activeSeason, chartScope = 'season', finalScoreTarget = 'auto') {
    if (!el.seriesFinalScoreInput) return;
    const labels = model.getMediaLabels(series);
    const resolved = model.getEffectiveFinalScore(series, activeSeason, chartScope, finalScoreTarget);
    const rated = model.isRated(resolved.score);
    const selectedSeasons = model.getSelectedSeasons(series, activeSeason, chartScope);
    const seasonForBtn = (resolved.targetType === 'season' && resolved.season)
      ? resolved.season
      : (chartScope === 'seasons' && selectedSeasons.length === 1 ? selectedSeasons[0] : activeSeason)
        || (Array.isArray(series?.seasons) ? series.seasons[0] : null);
    const seasonTitle = seasonForBtn ? model.getSeasonLabel(seasonForBtn, false, series) : `la ${labels.sectionSingular} actual`;

    if (document.activeElement !== el.seriesFinalScoreInput) {
      el.seriesFinalScoreInput.value = rated ? String(resolved.score) : '';
    }

    if (el.seriesFinalScoreSeasonBtn) {
      const isSeasonActive = resolved.targetType === 'season';
      const customName = seasonForBtn && typeof seasonForBtn.name === 'string' ? seasonForBtn.name.trim() : '';
      const shortBtnLabel = seasonForBtn
        ? (labels.ratingMode === 'aspects'
          ? (customName ? customName.slice(0, 10) : `${labels.sectionShort} ${seasonForBtn.number}`)
          : `${labels.sectionPrefix}${seasonForBtn.number}`)
        : labels.sectionShort;
      el.seriesFinalScoreSeasonBtn.textContent = shortBtnLabel;
      el.seriesFinalScoreSeasonBtn.classList.toggle('active', isSeasonActive);
      el.seriesFinalScoreSeasonBtn.classList.toggle('has-score', model.isRated(seasonForBtn?.finalScore));
      el.seriesFinalScoreSeasonBtn.setAttribute('aria-pressed', String(isSeasonActive));
      el.seriesFinalScoreSeasonBtn.title = `Nota final de ${seasonTitle}`;
    }

    if (el.seriesFinalScoreSeriesBtn) {
      const isSeriesActive = resolved.targetType === 'series';
      el.seriesFinalScoreSeriesBtn.textContent = labels.wholeScopeShort;
      el.seriesFinalScoreSeriesBtn.classList.toggle('active', isSeriesActive);
      el.seriesFinalScoreSeriesBtn.classList.toggle('has-score', model.isRated(series?.finalScore));
      el.seriesFinalScoreSeriesBtn.setAttribute('aria-pressed', String(isSeriesActive));
      el.seriesFinalScoreSeriesBtn.title = `Nota final general de ${labels.wholeLabel.toLowerCase()}`;
    }

    el.seriesFinalScoreInput.className = `series-final-score-input ${model.getScoreColorClass(resolved.score)}`;
    el.seriesFinalScoreInput.setAttribute(
      'aria-label',
      resolved.targetType === 'season'
        ? `Nota final de ${seasonTitle} (0 a 10)`
        : `Nota final de ${labels.wholeLabel.toLowerCase()} (0 a 10)`
    );

    if (el.seriesFinalScoreClearBtn) {
      el.seriesFinalScoreClearBtn.hidden = !rated;
      el.seriesFinalScoreClearBtn.title = resolved.targetType === 'season'
        ? `Quitar nota final de ${seasonTitle}`
        : `Quitar nota final del ${labels.entitySingular}`;
    }
  }

  /**
   * Sincroniza el selector de número de opening y los chips de openings puntuados.
   */
  function syncOpeningSelectorUi(el, extraScores, isReadOnly, activeOpeningNumber) {
    const ratedOpenings = model.getRatedOpenings(extraScores);
    const activeOpNum = model.resolveActiveOpeningNumber(extraScores, activeOpeningNumber, isReadOnly);
    const ratedMap = new Map(ratedOpenings.map((op) => [op.number, op.score]));

    if (el.extraScoreOpeningSelect) {
      const select = el.extraScoreOpeningSelect;
      select.innerHTML = '';

      if (isReadOnly) {
        if (ratedOpenings.length === 0) {
          const opt = document.createElement('option');
          opt.value = '1';
          opt.textContent = 'Opening 1';
          select.appendChild(opt);
          select.disabled = true;
        } else if (ratedOpenings.length === 1) {
          const onlyOp = ratedOpenings[0];
          const opt = document.createElement('option');
          opt.value = String(onlyOp.number);
          opt.textContent = `Opening ${onlyOp.number}`;
          select.appendChild(opt);
          select.disabled = true;
        } else {
          ratedOpenings.forEach((op) => {
            const opt = document.createElement('option');
            opt.value = String(op.number);
            opt.textContent = op.number === activeOpNum
              ? `Opening ${op.number}`
              : `Opening ${op.number} · ${model.formatScore(op.score)}`;
            select.appendChild(opt);
          });
          select.disabled = false;
        }
      } else {
        const maxRated = ratedOpenings.length ? ratedOpenings[ratedOpenings.length - 1].number : 1;
        const optionCount = Math.min(model.MAX_OPENINGS, Math.max(20, activeOpNum + 5, maxRated + 5));
        for (let n = 1; n <= optionCount; n += 1) {
          const opt = document.createElement('option');
          opt.value = String(n);
          const score = ratedMap.get(n);
          opt.textContent = n !== activeOpNum && model.isRated(score)
            ? `Opening ${n} · ${model.formatScore(score)}`
            : `Opening ${n}`;
          select.appendChild(opt);
        }
        select.disabled = false;
      }

      select.value = String(activeOpNum);
    }

    if (el.extraOpeningsChips) {
      const showChips = ratedOpenings.length >= 2
        || (ratedOpenings.length === 1 && ratedOpenings[0].number !== activeOpNum);

      if (!showChips) {
        el.extraOpeningsChips.hidden = true;
        el.extraOpeningsChips.innerHTML = '';
      } else {
        el.extraOpeningsChips.hidden = false;
        el.extraOpeningsChips.innerHTML = '';

        const label = document.createElement('span');
        label.className = 'extra-openings-chips-label';
        label.textContent = 'Openings:';
        el.extraOpeningsChips.appendChild(label);

        ratedOpenings.forEach((op) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isCurrent = op.number === activeOpNum;
          btn.className = `extra-opening-chip${isCurrent ? ' active' : ''}`;
          btn.dataset.openingNumber = String(op.number);
          btn.setAttribute('aria-pressed', String(isCurrent));
          btn.title = `Ver o editar Opening ${op.number}`;

          const numSpan = document.createElement('span');
          numSpan.textContent = `OP ${op.number}`;
          btn.appendChild(numSpan);

          const scoreSpan = document.createElement('span');
          scoreSpan.className = `extra-opening-chip-score ${model.getScoreColorClass(op.score)}`;
          scoreSpan.textContent = model.formatScore(op.score);
          btn.appendChild(scoreSpan);

          el.extraOpeningsChips.appendChild(btn);
        });
      }
    }

    return activeOpNum;
  }

  /**
   * Actualiza los botones de ámbito y los valores de Banda sonora, Opening y Animación.
   */
  function syncExtraScoresUi(
    el,
    series,
    activeSeason,
    chartScope = 'season',
    extraScoresTarget = 'auto',
    isReadOnly = false,
    activeOpeningNumber = null
  ) {
    if (!el.extraScoresBar || !el.extraScoreInputs) return 1;

    const labels = model.getMediaLabels(series);
    const resolved = model.getEffectiveExtraScores(series, activeSeason, chartScope, extraScoresTarget);
    const selectedSeasons = model.getSelectedSeasons(series, activeSeason, chartScope);
    const seasonForBtn = (resolved.targetType === 'season' && resolved.season)
      ? resolved.season
      : (chartScope === 'seasons' && selectedSeasons.length === 1 ? selectedSeasons[0] : activeSeason)
        || (Array.isArray(series?.seasons) ? series.seasons[0] : null);
    const seasonTitle = seasonForBtn ? model.getSeasonLabel(seasonForBtn, false, series) : 'la sección actual';
    const seasonHasAny = model.hasAnyExtraScores(seasonForBtn?.extraScores);
    const seriesHasAny = model.hasAnyExtraScores(series?.extraScores);

    el.extraScoresBar.hidden = Boolean(isReadOnly && !seasonHasAny && !seriesHasAny);

    if (el.extraScoresSeasonBtn) {
      const isSeasonActive = resolved.targetType === 'season';
      el.extraScoresSeasonBtn.textContent = seasonForBtn
        ? `${labels.sectionPrefix}${seasonForBtn.number}`
        : labels.sectionShort;
      el.extraScoresSeasonBtn.classList.toggle('active', isSeasonActive);
      el.extraScoresSeasonBtn.classList.toggle('has-score', seasonHasAny);
      el.extraScoresSeasonBtn.setAttribute('aria-pressed', String(isSeasonActive));
      el.extraScoresSeasonBtn.title = `Puntuar banda sonora, opening y animación de ${seasonTitle}`;
    }

    if (el.extraScoresSeriesBtn) {
      const isSeriesActive = resolved.targetType === 'series';
      el.extraScoresSeriesBtn.textContent = labels.wholeScopeShort;
      el.extraScoresSeriesBtn.classList.toggle('active', isSeriesActive);
      el.extraScoresSeriesBtn.classList.toggle('has-score', seriesHasAny);
      el.extraScoresSeriesBtn.setAttribute('aria-pressed', String(isSeriesActive));
      el.extraScoresSeriesBtn.title = `Puntuar banda sonora, opening y animación de ${labels.wholeLabel.toLowerCase()}`;
    }

    const activeOpNum = syncOpeningSelectorUi(el, resolved.scores, isReadOnly, activeOpeningNumber);

    const clearBtnByKey = new Map();
    if (el.extraScoreClearBtns) {
      el.extraScoreClearBtns.forEach((btn) => {
        if (btn.dataset.extraClear) {
          clearBtnByKey.set(btn.dataset.extraClear, btn);
        }
      });
    }

    el.extraScoreInputs.forEach((input) => {
      const key = input.dataset.extraKey;
      const val = key === 'opening'
        ? model.getOpeningScore(resolved.scores, activeOpNum)
        : (key ? resolved.scores[key] : null);
      const rated = model.isRated(val);

      if (document.activeElement !== input) {
        input.value = rated ? String(val) : '';
      }
      input.className = `extra-score-input ${model.getScoreColorClass(val)}`;

      if (key === 'opening') {
        input.setAttribute('aria-label', `Nota de Opening ${activeOpNum} (0 a 10)`);
      }

      const clearBtn = key ? clearBtnByKey.get(key) : null;
      if (clearBtn) {
        clearBtn.hidden = !rated;
        if (key === 'opening') {
          clearBtn.title = `Quitar nota de Opening ${activeOpNum}`;
          clearBtn.setAttribute('aria-label', `Quitar nota de Opening ${activeOpNum}`);
        }
      }
    });

    return activeOpNum;
  }

  /**
   * Renderiza las pestañas de series/juegos y sus secciones (temporadas, partes o evaluaciones).
   */
  function renderSeriesAndSeasons(ctx, series, activeSeason) {
    const { el, state } = ctx;
    const mediaUi = global.SeriesTracker.mediaUi;
    const visibleItems = mediaUi ? mediaUi.getFilteredItems(ctx) : state.seriesList;
    const activeLabels = model.getMediaLabels(series);

    el.seriesTabs.innerHTML = '';
    if (visibleItems.length === 0) {
      const emptyWrap = document.createElement('div');
      emptyWrap.className = 'series-tabs-empty';
      const emptyLabel = ctx.mediaFilter === 'game' ? 'Todavía no agregaste juegos.' : 'Todavía no agregaste series.';
      emptyWrap.appendChild(document.createTextNode(emptyLabel));
      if (!ctx.isReadOnly()) {
        const quickBtn = document.createElement('button');
        quickBtn.type = 'button';
        quickBtn.className = ctx.mediaFilter === 'game' ? 'btn-pill btn-game' : 'btn-pill';
        quickBtn.textContent = ctx.mediaFilter === 'game' ? '+ Nuevo Juego' : '+ Nueva Serie';
        quickBtn.addEventListener('click', () => {
          if (ctx.mediaFilter === 'game' && mediaUi) {
            mediaUi.openNewGameModal(ctx);
          } else if (el.addSeriesBtn) {
            el.addSeriesBtn.click();
          }
        });
        emptyWrap.appendChild(quickBtn);
      }
      el.seriesTabs.appendChild(emptyWrap);
    } else {
      visibleItems.forEach((item) => {
        const itemLabels = model.getMediaLabels(item);
        const isActive = item.id === series.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(isActive));
        btn.className = `tab-btn series-tab-btn${itemLabels.mediaType === 'game' ? ' is-game' : ''}${isActive ? ' active' : ''}`;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'tab-media-icon';
        iconSpan.setAttribute('aria-hidden', 'true');
        iconSpan.textContent = itemLabels.icon;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'tab-title-text';
        titleSpan.textContent = item.title.trim() || itemLabels.untitled;

        btn.appendChild(iconSpan);
        btn.appendChild(titleSpan);

        btn.addEventListener('click', () => {
          if (state.activeSeriesId !== item.id) {
            ctx.playUiPop();
            state.activeSeriesId = item.id;
            ctx.activeArcFilter = null;
            ctx.finalScoreTarget = 'auto';
            ctx.extraScoresTarget = 'auto';
            ctx.activeOpeningNumber = null;
            if (ctx.hiddenCompareSegments) ctx.hiddenCompareSegments.clear();
            ctx.internalCompareHover = null;
            ctx.hoveredPointIndex = -1;
            if (!ctx.isReadOnly()) ctx.saveState();
            ctx.renderAll();
          }
        });
        el.seriesTabs.appendChild(btn);
        if (isActive && typeof btn.scrollIntoView === 'function') {
          btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
    }

    if (el.seriesTitleInput.value !== series.title && document.activeElement !== el.seriesTitleInput) {
      el.seriesTitleInput.value = series.title;
    }
    syncSeriesFinalScoreUi(el, series, activeSeason, state.chartScope, ctx.finalScoreTarget);
    syncExtraScoresUi(el, series, activeSeason, state.chartScope, ctx.extraScoresTarget, ctx.isReadOnly(), ctx.activeOpeningNumber);

    el.deleteSeriesBtn.disabled = state.seriesList.length <= 1;

    el.seasonTabs.innerHTML = '';
    series.seasons.forEach((sea, seaIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tab-btn season-tab-btn${sea.id === activeSeason.id ? ' active' : ''}`;
      if (series.seasons.length > 1 || model.isValidHexColor(sea.color)) {
        const dot = document.createElement('span');
        dot.className = 'season-tab-dot';
        dot.style.background = model.getSeasonColor(sea, seaIdx);
        btn.appendChild(dot);
      }
      const txt = document.createElement('span');
      txt.textContent = sea.name
        ? model.getSeasonLabel(sea, true, series)
        : model.getSeasonLabel(sea, false, series);
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        if (series.activeSeasonId !== sea.id) {
          ctx.playUiPop();
          series.activeSeasonId = sea.id;
          ctx.activeArcFilter = null;
          ctx.activeOpeningNumber = null;
          ctx.hoveredPointIndex = -1;
          if (!ctx.isReadOnly()) ctx.saveState();
          ctx.renderAll();
        }
      });
      el.seasonTabs.appendChild(btn);
    });

    el.deleteSeasonBtn.disabled = series.seasons.length <= 1;

    el.scopeSeasonBtn.classList.toggle('active', state.chartScope === 'season');
    if (el.scopeSeasonsBtn) {
      el.scopeSeasonsBtn.classList.toggle('active', state.chartScope === 'seasons');
    }
    el.scopeSeriesBtn.classList.toggle('active', state.chartScope === 'series');
    if (el.scopeCompareBtn) {
      el.scopeCompareBtn.classList.toggle('active', state.chartScope === 'compare');
      const hasArcsInSeason = Array.isArray(activeSeason.arcs) && activeSeason.arcs.length >= 2;
      const compareLabel = series.seasons.length <= 1 && hasArcsInSeason
        ? `Comparar ${activeLabels.groupPlural}`
        : `Comparar ${activeLabels.sectionPlural}`;
      // Dentro del desplegable solo se reemplaza el texto principal (conserva icono y descripción).
      const labelSpan = el.scopeCompareBtn.querySelector('[data-scope-label]');
      if (labelSpan) {
        if (labelSpan.textContent !== compareLabel) labelSpan.textContent = compareLabel;
        el.scopeCompareBtn.dataset.ddLabel = compareLabel;
      } else {
        el.scopeCompareBtn.textContent = compareLabel;
      }
    }
  }

  /**
   * Actualiza los estilos y badges de las filas de capítulos existentes sin recrear el DOM.
   */
  function syncEpisodeRowsVisualState(ctx, stats, activeSeason) {
    const { el } = ctx;
    const { series } = ctx.getActiveContext();
    const labels = model.getMediaLabels(series);
    const hasDistinctExtremes = stats.maxScore !== null && stats.minScore !== null && stats.maxScore > stats.minScore;
    const rows = el.episodesList.querySelectorAll('.episode-row');

    rows.forEach((row) => {
      const epId = row.dataset.episodeId;
      const ep = activeSeason.episodes.find((item) => item.id === epId);
      if (!ep) return;

      const rated = model.isRated(ep.score);
      const isMax = rated && hasDistinctExtremes && ep.score === stats.maxScore;
      const isMin = rated && hasDistinctExtremes && ep.score === stats.minScore;

      row.classList.toggle('is-max', isMax);
      row.classList.toggle('is-min', isMin);

      const extremumBadge = row.querySelector('.ep-extremum-badge');
      if (extremumBadge) {
        if (isMax) {
          extremumBadge.className = 'ep-extremum-badge max';
          extremumBadge.textContent = '🏆 MÁX';
          extremumBadge.hidden = false;
        } else if (isMin) {
          extremumBadge.className = 'ep-extremum-badge min';
          extremumBadge.textContent = '📉 MÍN';
          extremumBadge.hidden = false;
        } else {
          extremumBadge.hidden = true;
        }
      }

      const scorePill = row.querySelector('.score-pill');
      if (scorePill) {
        scorePill.className = `score-pill ${model.getScoreColorClass(ep.score)}`;
        scorePill.textContent = rated ? model.formatScore(ep.score) : labels.unratedText;
      }

      const clearBtn = row.querySelector('.btn-clear-ep');
      if (clearBtn) {
        clearBtn.disabled = !rated;
      }

      const quickBtns = row.querySelectorAll('.quick-score-btn');
      quickBtns.forEach((qBtn) => {
        const val = Number(qBtn.dataset.score);
        const isExact = rated && ep.score === val;
        const isBase = rated && !isExact && Math.floor(ep.score) === val;
        qBtn.classList.toggle('active', isExact);
        qBtn.classList.toggle('active-base', isBase);
      });

      const arc = ep.arcId ? model.getArcById(activeSeason, ep.arcId) : null;
      row.classList.toggle('has-arc', Boolean(arc));
      if (arc) {
        row.style.setProperty('--ep-arc-color', arc.color);
      } else {
        row.style.removeProperty('--ep-arc-color');
      }

      const arcSelect = row.querySelector('.ep-arc-select');
      if (arcSelect) {
        arcSelect.value = arc ? arc.id : '';
      }
      const arcBadge = row.querySelector('.ep-arc-badge');
      if (arcBadge) {
        if (arc) {
          arcBadge.hidden = false;
          arcBadge.textContent = arc.name;
          arcBadge.style.setProperty('--ep-arc-color', arc.color);
        } else {
          arcBadge.hidden = true;
        }
      }
    });
  }

  /**
   * Crea el elemento DOM de una fila de capítulo, misión o aspecto (solo lectura o editable).
   */
  function createEpisodeRow(ctx, ep, activeSeason, series) {
    const { state } = ctx;
    const labels = model.getMediaLabels(series);
    const ro = ctx.isReadOnly();
    const row = document.createElement('div');
    row.className = 'episode-row';
    row.dataset.episodeId = ep.id;

    // Columna 1: Información del elemento
    const infoCol = document.createElement('div');
    infoCol.className = 'episode-info';

    const head = document.createElement('div');
    head.className = 'episode-head';

    const numBadge = document.createElement('span');
    numBadge.className = 'ep-number-badge';
    numBadge.textContent = labels.ratingMode === 'aspects'
      ? `#${ep.number}`
      : `${labels.unitShort} ${ep.number}`;

    const extremumBadge = document.createElement('span');
    extremumBadge.className = 'ep-extremum-badge';
    extremumBadge.hidden = true;

    head.appendChild(numBadge);
    head.appendChild(extremumBadge);

    const arcs = Array.isArray(activeSeason?.arcs) ? activeSeason.arcs : [];
    if (arcs.length > 0) {
      if (ro) {
        const arcBadge = document.createElement('span');
        arcBadge.className = 'ep-arc-badge';
        const epArc = ep.arcId ? model.getArcById(activeSeason, ep.arcId) : null;
        if (epArc) {
          arcBadge.textContent = epArc.name;
          arcBadge.style.setProperty('--ep-arc-color', epArc.color);
        } else {
          arcBadge.hidden = true;
        }
        head.appendChild(arcBadge);
      } else {
        const arcSelect = document.createElement('select');
        arcSelect.className = 'ep-arc-select edit-only';
        arcSelect.setAttribute('aria-label', `${labels.groupSingularCap} de ${labels.unitSingular} ${ep.number}`);

        const noneOpt = document.createElement('option');
        noneOpt.value = '';
        noneOpt.textContent = `Sin ${labels.groupSingular}`;
        arcSelect.appendChild(noneOpt);

        arcs.forEach((arc) => {
          const opt = document.createElement('option');
          opt.value = arc.id;
          opt.textContent = arc.name;
          arcSelect.appendChild(opt);
        });

        arcSelect.value = ep.arcId || '';
        arcSelect.addEventListener('change', (e) => {
          if (ctx.isReadOnly()) return;
          ctx.playUiPop();
          ep.arcId = e.target.value || null;
          ctx.saveState();
          if (ctx.activeArcFilter) {
            ctx.renderAll();
          } else {
            ctx.refreshAnalyticsAndVisuals();
          }
        });
        head.appendChild(arcSelect);
      }
    }

    infoCol.appendChild(head);

    if (ro) {
      if (ep.title && ep.title.trim()) {
        const titleReadonly = document.createElement('p');
        titleReadonly.className = 'ep-title-readonly';
        titleReadonly.textContent = ep.title.trim();
        infoCol.appendChild(titleReadonly);
      }

      const actionsCol = document.createElement('div');
      actionsCol.className = 'episode-actions';

      const scorePill = document.createElement('span');
      scorePill.className = 'score-pill';
      actionsCol.appendChild(scorePill);

      row.appendChild(infoCol);
      row.appendChild(actionsCol);
      return row;
    }

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'ep-title-input';
    titleInput.placeholder = labels.itemTitlePlaceholder;
    titleInput.maxLength = 100;
    titleInput.value = ep.title || '';
    titleInput.addEventListener('input', (e) => {
      if (ctx.isReadOnly()) return;
      ep.title = e.target.value;
      ctx.saveState();
      if (labels.ratingMode === 'aspects') {
        ctx.refreshAnalyticsAndVisuals();
      }
    });
    infoCol.appendChild(titleInput);

    // Columna 2: Controles de puntuación 0-10
    const ratingCol = document.createElement('div');
    ratingCol.className = 'episode-rating-controls';

    const quickBtnsWrap = document.createElement('div');
    quickBtnsWrap.className = 'quick-score-buttons';

    const rangeInput = document.createElement('input');
    rangeInput.type = 'range';
    rangeInput.className = 'ep-range';
    rangeInput.min = '0';
    rangeInput.max = '10';
    rangeInput.step = '0.1';
    rangeInput.value = model.isRated(ep.score) ? String(ep.score) : '0';
    rangeInput.setAttribute('aria-label', `Deslizador de puntuación ${labels.unitSingular} ${ep.number}`);

    const numberInput = document.createElement('input');
    numberInput.type = 'text';
    numberInput.inputMode = 'decimal';
    numberInput.className = 'ep-number-input';
    numberInput.placeholder = 'Ej: 8.5';
    numberInput.maxLength = 5;
    numberInput.value = model.isRated(ep.score) ? String(ep.score) : '';
    numberInput.setAttribute('aria-label', `Puntuación decimal ${labels.unitSingular} ${ep.number}`);

    const applyScore = (newScore, source) => {
      if (ctx.isReadOnly()) return;
      ep.score = newScore;
      if (source !== 'range') {
        rangeInput.value = model.isRated(newScore) ? String(newScore) : '0';
      }
      if (source !== 'number') {
        numberInput.value = model.isRated(newScore) ? String(newScore) : '';
      }
      ctx.saveState();
      ctx.refreshAnalyticsAndVisuals();
    };

    for (let val = 0; val <= 10; val += 1) {
      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'quick-score-btn';
      qBtn.dataset.score = String(val);
      qBtn.textContent = String(val);
      qBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        applyScore(val, 'quick');
        if (state.episodeFilter === 'unrated') {
          renderEpisodesList(ctx);
        }
      });
      quickBtnsWrap.appendChild(qBtn);
    }

    rangeInput.addEventListener('input', (e) => {
      if (ctx.isReadOnly()) return;
      const val = model.normalizeScore(e.target.value);
      applyScore(val, 'range');
    });

    numberInput.addEventListener('input', (e) => {
      if (ctx.isReadOnly()) return;
      const raw = e.target.value.trim();
      if (raw === '') {
        applyScore(null, 'number');
        return;
      }
      const normalizedText = raw.replace(',', '.');
      if (normalizedText === '.') return;
      const val = model.normalizeScore(normalizedText);
      if (val !== null) {
        applyScore(val, 'number');
      }
    });

    numberInput.addEventListener('blur', () => {
      numberInput.value = model.isRated(ep.score) ? String(ep.score) : '';
      if (state.episodeFilter !== 'all') {
        renderEpisodesList(ctx);
      }
    });

    const decimalGroup = document.createElement('div');
    decimalGroup.className = 'decimal-step-group';
    [-0.5, -0.1, 0.1, 0.5].forEach((delta) => {
      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';
      stepBtn.className = 'decimal-step-btn';
      stepBtn.textContent = delta > 0 ? `+${delta}` : `${delta}`;
      stepBtn.title = `Ajustar nota (${delta > 0 ? `+${delta}` : delta})`;
      stepBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        const baseScore = model.isRated(ep.score) ? ep.score : 0;
        const nextScore = model.normalizeScore(baseScore + delta);
        applyScore(nextScore, 'step');
        if (state.episodeFilter === 'unrated') {
          renderEpisodesList(ctx);
        }
      });
      decimalGroup.appendChild(stepBtn);
    });

    const sliderRow = document.createElement('div');
    sliderRow.className = 'slider-number-row';
    sliderRow.appendChild(rangeInput);
    sliderRow.appendChild(decimalGroup);
    sliderRow.appendChild(numberInput);

    ratingCol.appendChild(quickBtnsWrap);
    ratingCol.appendChild(sliderRow);

    // Columna 3: Badge de nota + limpiar + eliminar
    const actionsCol = document.createElement('div');
    actionsCol.className = 'episode-actions';

    const scorePill = document.createElement('span');
    scorePill.className = 'score-pill';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn-clear-ep';
    clearBtn.textContent = labels.unratedText;
    clearBtn.title = 'Quitar puntuación';
    clearBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      ctx.playUiPop();
      applyScore(null, 'clear');
      if (state.episodeFilter === 'rated') {
        renderEpisodesList(ctx);
      }
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-remove-ep';
    removeBtn.textContent = '×';
    removeBtn.title = `Eliminar ${labels.unitSingular}`;
    removeBtn.setAttribute('aria-label', `Eliminar ${labels.unitSingular} ${ep.number}`);
    removeBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      const { season } = ctx.getActiveContext();
      season.episodes = season.episodes.filter((item) => item.id !== ep.id);
      season.episodes.forEach((item, idx) => {
        item.number = idx + 1;
      });
      ctx.hoveredPointIndex = -1;
      ctx.saveState();
      ctx.renderAll();
    });

    actionsCol.appendChild(scorePill);
    actionsCol.appendChild(clearBtn);
    actionsCol.appendChild(removeBtn);

    row.appendChild(infoCol);
    row.appendChild(ratingCol);
    row.appendChild(actionsCol);

    return row;
  }

  /**
   * Renderiza la lista de capítulos de la temporada activa aplicando el filtro actual.
   */
  function renderEpisodesList(ctx) {
    const { el, state } = ctx;
    const { series, season } = ctx.getActiveContext();
    const labels = model.getMediaLabels(series);
    const stats = model.computeStats(series, season, state.chartScope);

    const activeArc = ctx.activeArcFilter ? model.getArcById(season, ctx.activeArcFilter) : null;
    if (ctx.activeArcFilter && !activeArc) {
      ctx.activeArcFilter = null;
    }

    el.episodesSectionTitle.textContent = activeArc
      ? `${labels.sectionIcon} ${labels.unitPluralCap} · ${model.getSeasonLabel(season, true, series)} · ${activeArc.name}`
      : `${labels.sectionIcon} ${labels.unitPluralCap} · ${model.getSeasonLabel(season, false, series)}`;

    el.filterBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === state.episodeFilter);
    });

    const filtered = season.episodes.filter((ep) => {
      if (ctx.activeArcFilter && ep.arcId !== ctx.activeArcFilter) return false;
      if (state.episodeFilter === 'rated') return model.isRated(ep.score);
      if (state.episodeFilter === 'unrated') return !model.isRated(ep.score);
      return true;
    });

    el.episodesCountBadge.textContent = ctx.activeArcFilter
      ? `${filtered.length} de ${season.episodes.length} ${labels.unitPlural}`
      : `${season.episodes.length} ${season.episodes.length === 1 ? labels.unitSingular : labels.unitPlural}`;

    el.episodesList.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'episodes-empty';
      empty.textContent = season.episodes.length === 0
        ? (ctx.isReadOnly()
          ? `Esta ${labels.sectionSingular} aún no tiene ${labels.unitPlural} cargados.`
          : `Esta ${labels.sectionSingular} aún no tiene ${labels.unitPlural}. Usa "+ Añadir ${labels.unitSingularCap}" o el generador rápido.`)
        : (ctx.activeArcFilter
          ? `No hay ${labels.unitPlural} asignados a esta ${labels.groupSingular} con el filtro seleccionado.`
          : `No hay ${labels.unitPlural} que coincidan con el filtro seleccionado.`);
      el.episodesList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach((ep) => {
      fragment.appendChild(createEpisodeRow(ctx, ep, season, series));
    });
    el.episodesList.appendChild(fragment);

    syncEpisodeRowsVisualState(ctx, stats, season);
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.episodesUi = {
    renderStats,
    renderSeriesAndSeasons,
    syncSeriesFinalScoreUi,
    syncExtraScoresUi,
    syncEpisodeRowsVisualState,
    createEpisodeRow,
    renderEpisodesList
  };
})(window);
