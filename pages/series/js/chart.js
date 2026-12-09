/**
 * Fachada y controladores de alto nivel del gráfico principal del Series Tracker:
 * renderizado, exportación PNG, tooltip individual y hit-testing.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const cc = global.SeriesTracker.chartCanvas;
  const core = global.SeriesTracker.chartCore;
  const internalCmp = global.SeriesTracker.chartInternalCompare;

  /**
   * Renderiza el gráfico de avance en <canvas> usando las preferencias visuales activas.
   */
  function renderChart(appCtx, stats, series, activeSeason) {
    const { el, state } = appCtx;
    const canvas = el.chartCanvas;
    const container = el.chartContainer;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width));
    const height = Math.max(220, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const canvasCtx = canvas.getContext('2d');
    canvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvasCtx.clearRect(0, 0, width, height);

    const prefs = typeof appCtx.getEffectiveChartPrefs === 'function'
      ? appCtx.getEffectiveChartPrefs(series)
      : (appCtx.chartPrefs || model.DEFAULT_CHART_PREFS);

    if (state.chartScope === 'compare') {
      appCtx.chartPoints = [];
      const season = activeSeason || (series.seasons.find((s) => s.id === series.activeSeasonId) || series.seasons[0]);
      const { items } = internalCmp.getVisibleInternalCompareItems(appCtx, stats, series, season);
      if (items.length === 0) {
        appCtx.internalCompareHitData = null;
        el.chartEmpty.hidden = false;
        el.chartTooltip.hidden = true;
        return;
      }
      el.chartEmpty.hidden = true;
      appCtx.internalCompareHitData = internalCmp.drawInternalCompareCore(canvasCtx, {
        width,
        height,
        series,
        compareItems: items,
        alignMode: appCtx.compareInternalAlign || 'episode',
        prefs,
        hoverState: appCtx.internalCompareHover
      });
      return;
    }

    appCtx.internalCompareHitData = null;
    const data = stats.scopeRated;
    appCtx.chartPoints = [];

    if (data.length === 0) {
      el.chartEmpty.hidden = false;
      el.chartTooltip.hidden = true;
      return;
    }
    el.chartEmpty.hidden = true;

    appCtx.chartPoints = core.drawChartCore(canvasCtx, {
      width,
      height,
      stats,
      series,
      activeSeason,
      activeArcFilter: appCtx.activeArcFilter,
      chartScope: state.chartScope,
      prefs,
      hoveredPointIndex: appCtx.hoveredPointIndex
    });
  }

  /**
   * Resuelve la nota final para exportar PNG respetando el alcance del gráfico
   * y usando respaldo automático en series de 1 temporada o según la selección activa.
   */
  function resolveExportFinalScore(appCtx, series, targetSeason, defaultScope) {
    const resolved = model.getEffectiveFinalScore(series, targetSeason, defaultScope, 'auto');
    if (model.isRated(resolved.score)) return resolved;

    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    if (seasons.length === 1) {
      const fallbackScope = defaultScope === 'series' ? 'season' : 'series';
      const singleFallback = model.getEffectiveFinalScore(series, seasons[0], fallbackScope, 'auto');
      if (model.isRated(singleFallback.score)) return singleFallback;
    }

    if (appCtx.finalScoreTarget === 'season' || appCtx.finalScoreTarget === 'series') {
      const manual = model.getEffectiveFinalScore(
        series,
        targetSeason,
        appCtx.state.chartScope,
        appCtx.finalScoreTarget
      );
      if (model.isRated(manual.score)) return manual;
    }

    return resolved;
  }

  /**
   * Resuelve las puntuaciones extra (banda sonora, opening, animación) para exportar PNG,
   * respetando el alcance activo y usando respaldo automático en obras de 1 sola sección.
   */
  function resolveExportExtraScores(appCtx, series, targetSeason, defaultScope) {
    if (appCtx.extraScoresTarget === 'season' || appCtx.extraScoresTarget === 'series') {
      const manual = model.getEffectiveExtraScores(
        series,
        targetSeason,
        appCtx.state.chartScope,
        appCtx.extraScoresTarget
      );
      if (manual.hasAny) return manual;
    }

    const resolved = model.getEffectiveExtraScores(series, targetSeason, defaultScope, 'auto');
    if (resolved.hasAny) return resolved;

    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    if (seasons.length === 1) {
      const fallbackScope = defaultScope === 'series' ? 'season' : 'series';
      const singleFallback = model.getEffectiveExtraScores(series, seasons[0], fallbackScope, 'auto');
      if (singleFallback.hasAny) return singleFallback;
    }

    return resolved;
  }

  /**
   * Construye la lista ordenada de notas extra puntuadas para la barra inferior del PNG.
   */
  function buildExportExtraScoreEntries(extraScores) {
    const entries = [];
    if (model.isRated(extraScores?.soundtrack)) {
      entries.push({ labelText: '🎵 Banda sonora', score: extraScores.soundtrack });
    }
    const openings = typeof model.getRatedOpenings === 'function'
      ? model.getRatedOpenings(extraScores)
      : (model.isRated(extraScores?.opening) ? [{ number: 1, score: extraScores.opening }] : []);
    openings.forEach((op) => {
      entries.push({ labelText: `🎬 Opening ${op.number}`, score: op.score });
    });
    if (model.isRated(extraScores?.animation)) {
      entries.push({ labelText: '✨ Animación', score: extraScores.animation });
    }
    return entries;
  }

  /**
   * Calcula las dimensiones y distribuye en filas centradas las píldoras de notas extra.
   */
  function layoutExportExtraScoreRows(c, entries, maxRowWidth) {
    if (!entries || entries.length === 0) return [];
    const pillH = 34;
    const gap = 14;
    const padX = 16;
    const innerGap = 10;

    const items = entries.map((entry) => {
      const scoreText = model.formatScore(entry.score);
      c.font = '700 13px system-ui, -apple-system, sans-serif';
      const labelW = c.measureText(entry.labelText).width;
      c.font = '800 14px system-ui, -apple-system, sans-serif';
      const scoreW = c.measureText(scoreText).width;
      const pillW = padX * 2 + labelW + innerGap + scoreW;
      return {
        labelText: entry.labelText,
        scoreText,
        labelW,
        innerGap,
        padX,
        pillW,
        pillH,
        scoreHex: model.getScoreHexColor(entry.score)
      };
    });

    const rows = [];
    let currentRow = [];
    let currentWidth = 0;

    items.forEach((it) => {
      const nextWidth = currentRow.length === 0 ? it.pillW : currentWidth + gap + it.pillW;
      if (currentRow.length > 0 && nextWidth > maxRowWidth) {
        rows.push({ items: currentRow, totalW: currentWidth, gap, pillH });
        currentRow = [it];
        currentWidth = it.pillW;
      } else {
        currentRow.push(it);
        currentWidth = nextWidth;
      }
    });

    if (currentRow.length > 0) {
      rows.push({ items: currentRow, totalW: currentWidth, gap, pillH });
    }

    return rows;
  }

  /**
   * Dibuja filas centradas de píldoras con las notas extra puntuadas debajo del marco del gráfico.
   */
  function drawExportExtraScoresBar(c, width, barY, rows) {
    if (!rows || rows.length === 0) return;
    const rowGap = 10;

    c.save();
    c.textAlign = 'left';
    c.textBaseline = 'middle';

    let cursorY = barY;
    rows.forEach((row) => {
      let cursorX = Math.max(36, (width - row.totalW) / 2);
      const centerY = cursorY + row.pillH / 2;

      row.items.forEach((it) => {
        c.fillStyle = 'rgba(255, 255, 255, 0.055)';
        c.strokeStyle = cc.hexToRgba(it.scoreHex, 0.48);
        c.lineWidth = 1.2;
        cc.drawRoundedRect(c, cursorX, cursorY, it.pillW, it.pillH, 10);
        c.fill();
        c.stroke();

        c.font = '700 13px system-ui, -apple-system, sans-serif';
        c.fillStyle = '#cbd5e1';
        c.fillText(it.labelText, cursorX + it.padX, centerY);

        c.font = '800 14px system-ui, -apple-system, sans-serif';
        c.fillStyle = it.scoreHex;
        c.fillText(it.scoreText, cursorX + it.padX + it.labelW + it.innerGap, centerY);

        cursorX += it.pillW + row.gap;
      });

      cursorY += row.pillH + rowGap;
    });

    c.restore();
  }

  /**
   * Exporta el gráfico actual a un archivo PNG de alta resolución listo para compartir.
   */
  function exportChartPng(appCtx, stats, series, season) {
    const labels = model.getMediaLabels(series);
    const isCompareScope = appCtx.state.chartScope === 'compare';
    const compareResolved = isCompareScope
      ? internalCmp.getVisibleInternalCompareItems(appCtx, stats, series, season)
      : null;

    if (isCompareScope) {
      if (!compareResolved || compareResolved.items.length === 0) {
        appCtx.showToast(`Puntúa ${labels.unitPlural} en tus ${labels.sectionPlural} o ${labels.groupPlural} antes de exportar.`);
        return;
      }
    } else if (!stats || !stats.scopeRated || stats.scopeRated.length === 0) {
      appCtx.showToast(`Puntúa al menos un ${labels.unitSingular} antes de exportar el gráfico.`);
      return;
    }

    // Cabecera del PNG: nombre de la obra, sección correspondiente, promedio y nota final
    const chartScope = appCtx.state.chartScope;
    const isSeriesScope = chartScope === 'series';
    const isSeasonsScope = chartScope === 'seasons';
    const title = (series.title || labels.untitled).trim();

    let scopeLabel;
    let activeAvg;
    let effectiveFinal;
    let effectiveExtra;
    let exportFilenameScope = chartScope;
    let exportSingleSeason = season;

    if (isCompareScope) {
      if (compareResolved.effectiveMode === 'seasons') {
        const visibleIds = new Set(compareResolved.items.map((item) => item.seasonId));
        const visibleSeasons = series.seasons.filter((s) => visibleIds.has(s.id));
        scopeLabel = model.formatSeasonsScopeLabel(series, season, 'seasons', visibleSeasons);
        const visiblePoints = visibleSeasons.flatMap((s) => s.episodes.filter((ep) => model.isRated(ep.score)));
        activeAvg = visiblePoints.length > 0
          ? visiblePoints.reduce((acc, ep) => acc + ep.score, 0) / visiblePoints.length
          : stats.seriesAvg;
        effectiveFinal = visibleSeasons.length === 1
          ? resolveExportFinalScore(appCtx, series, visibleSeasons[0], 'season')
          : resolveExportFinalScore(appCtx, series, season, 'series');
        effectiveExtra = visibleSeasons.length === 1
          ? resolveExportExtraScores(appCtx, series, visibleSeasons[0], 'season')
          : resolveExportExtraScores(appCtx, series, season, 'series');
      } else {
        scopeLabel = `${model.getSeasonLabel(season, false, series)} · ${labels.groupPluralCap}`;
        activeAvg = stats.seasonAvg;
        effectiveFinal = resolveExportFinalScore(appCtx, series, season, 'season');
        effectiveExtra = resolveExportExtraScores(appCtx, series, season, 'season');
      }
    } else {
      const ratedSeasonIds = Array.isArray(stats?.scopeRated)
        ? new Set(stats.scopeRated.map((pt) => pt.seasonId).filter(Boolean))
        : new Set();
      const singlePlottedSeason = ratedSeasonIds.size === 1
        ? (series.seasons.find((s) => ratedSeasonIds.has(s.id)) || season)
        : (series.seasons.length === 1 ? series.seasons[0] : null);
      const allSeriesRatedPlotted = Array.isArray(stats?.scopeRated)
        && Array.isArray(stats?.allRated)
        && stats.scopeRated.length === stats.allRated.length;

      if (isSeriesScope) {
        activeAvg = stats.seriesAvg;
      } else if (isSeasonsScope) {
        activeAvg = stats.selectionAvg !== undefined ? stats.selectionAvg : stats.seasonAvg;
      } else {
        activeAvg = stats.seasonAvg;
      }

      if (appCtx.finalScoreTarget === 'season' && singlePlottedSeason) {
        scopeLabel = model.getSeasonLabel(singlePlottedSeason, false, series);
        effectiveFinal = resolveExportFinalScore(appCtx, series, singlePlottedSeason, 'season');
        effectiveExtra = resolveExportExtraScores(appCtx, series, singlePlottedSeason, 'season');
        exportFilenameScope = 'season';
        exportSingleSeason = singlePlottedSeason;
      } else if (appCtx.finalScoreTarget === 'series' && allSeriesRatedPlotted) {
        scopeLabel = labels.wholeLabel;
        effectiveFinal = resolveExportFinalScore(appCtx, series, season, 'series');
        effectiveExtra = resolveExportExtraScores(appCtx, series, season, 'series');
        exportFilenameScope = 'series';
      } else {
        scopeLabel = model.formatSeasonsScopeLabel(series, season, chartScope, stats.selectedSeasons);
        effectiveFinal = resolveExportFinalScore(appCtx, series, season, chartScope);
        effectiveExtra = resolveExportExtraScores(appCtx, series, season, chartScope);
      }
    }

    const width = 1280;
    const baseHeight = 680;
    const offscreen = document.createElement('canvas');
    const c = offscreen.getContext('2d');
    const extraEntries = effectiveExtra && effectiveExtra.hasAny
      ? buildExportExtraScoreEntries(effectiveExtra.scores)
      : [];
    const extraRows = layoutExportExtraScoreRows(c, extraEntries, width - 72);
    const extraBarH = extraRows.length === 0
      ? 0
      : 20 + extraRows.length * 34 + (extraRows.length - 1) * 10;
    const height = baseHeight + extraBarH;
    offscreen.width = width;
    offscreen.height = height;

    cc.drawExportBackdrop(c, width, height);

    const avgText = `Prom: ${activeAvg !== null ? activeAvg.toFixed(2) : '—'}`;
    const hasFinalScore = model.isRated(effectiveFinal.score);
    const finalText = `Nota final: ${hasFinalScore ? model.formatScore(effectiveFinal.score) : '—'}`;

    const headerCenterY = 52;
    c.font = '700 17px system-ui, -apple-system, sans-serif';
    c.textBaseline = 'middle';
    const finalW = c.measureText(finalText).width;
    const sepText = '   ·   ';
    const sepW = c.measureText(sepText).width;
    const avgW = c.measureText(avgText).width;
    const metricsTotalW = avgW + sepW + finalW;

    c.textAlign = 'right';
    c.fillStyle = hasFinalScore ? model.getScoreHexColor(effectiveFinal.score) : 'rgba(238, 242, 248, 0.55)';
    c.fillText(finalText, width - 48, headerCenterY);

    c.fillStyle = 'rgba(238, 242, 248, 0.35)';
    c.fillText(sepText, width - 48 - finalW, headerCenterY);

    c.fillStyle = '#7dd3fc';
    c.fillText(avgText, width - 48 - finalW - sepW, headerCenterY);

    const maxHeaderLeftW = Math.max(200, width - 96 - metricsTotalW - 32);
    const titleSuffix = scopeLabel && scopeLabel !== labels.wholeLabel ? scopeLabel : '';
    const titleBaselineY = 62;

    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    if (titleSuffix) {
      c.font = '700 22px system-ui, -apple-system, sans-serif';
      const maxSuffixW = Math.min(c.measureText(titleSuffix).width, Math.floor(maxHeaderLeftW * 0.48));
      const fittedSuffix = cc.fitCanvasText(c, titleSuffix, maxSuffixW);
      const suffixW = c.measureText(fittedSuffix).width;
      const gap = 12;

      c.font = '800 30px system-ui, -apple-system, sans-serif';
      const fittedTitle = cc.fitCanvasText(c, title, Math.max(120, maxHeaderLeftW - suffixW - gap));
      const titleW = c.measureText(fittedTitle).width;

      c.fillStyle = '#eef2f8';
      c.fillText(fittedTitle, 48, titleBaselineY);

      c.font = '700 22px system-ui, -apple-system, sans-serif';
      c.fillStyle = 'rgba(238, 242, 248, 0.72)';
      c.fillText(fittedSuffix, 48 + titleW + gap, titleBaselineY);
    } else {
      c.fillStyle = '#eef2f8';
      c.font = '800 30px system-ui, -apple-system, sans-serif';
      c.fillText(cc.fitCanvasText(c, title, maxHeaderLeftW), 48, titleBaselineY);
    }

    // Marco interior del gráfico
    c.fillStyle = 'rgba(0, 0, 0, 0.26)';
    c.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    c.lineWidth = 1.5;
    cc.drawRoundedRect(c, 36, 94, width - 72, baseHeight - 130, 18);
    c.fill();
    c.stroke();

    const prefs = typeof appCtx.getEffectiveChartPrefs === 'function'
      ? appCtx.getEffectiveChartPrefs(series)
      : (appCtx.chartPrefs || model.DEFAULT_CHART_PREFS);
    if (isCompareScope) {
      let legendX = 56;
      const legendY = 108;
      compareResolved.items.forEach((item) => {
        const text = `${item.label} · ${item.avgScore !== null ? item.avgScore.toFixed(2) : '—'}`;
        c.font = '700 12px system-ui, -apple-system, sans-serif';
        const itemW = c.measureText(text).width + 24;
        if (legendX + itemW > width - 56) return;
        c.fillStyle = item.color;
        c.beginPath();
        c.arc(legendX + 5, legendY + 6, 4.5, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#eef2f8';
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.fillText(text, legendX + 15, legendY);
        legendX += itemW + 12;
      });

      internalCmp.drawInternalCompareCore(c, {
        width,
        height,
        series,
        compareItems: compareResolved.items,
        alignMode: appCtx.compareInternalAlign || 'episode',
        prefs,
        hoverState: null,
        padOverride: { top: 144, right: 68, bottom: 78 + extraBarH, left: 88 }
      });
    } else {
      core.drawChartCore(c, {
        width,
        height,
        stats,
        series,
        activeSeason: season,
        activeArcFilter: appCtx.activeArcFilter,
        chartScope: appCtx.state.chartScope,
        prefs,
        hoveredPointIndex: -1,
        padOverride: { top: 134, right: 68, bottom: 78 + extraBarH, left: 88 }
      });
    }

    if (extraRows.length > 0) {
      drawExportExtraScoresBar(c, width, baseHeight - 20, extraRows);
    }

    const slugTitle = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || labels.entitySingular;

    const secFilePrefix = labels.sectionPrefix.toLowerCase();
    let suffix;
    if (isCompareScope) {
      suffix = `comparativa-${compareResolved.effectiveMode}`;
    } else if (exportFilenameScope === 'series') {
      suffix = 'completa';
    } else if (exportFilenameScope === 'seasons') {
      const sel = Array.isArray(stats.selectedSeasons) ? stats.selectedSeasons : [season];
      suffix = sel.length >= series.seasons.length && series.seasons.length > 1
        ? 'completa'
        : sel.map((s) => `${secFilePrefix}${s.number}`).join('-');
    } else {
      suffix = `${secFilePrefix}${exportSingleSeason.number}`;
    }
    const link = document.createElement('a');
    link.download = `grafico-${slugTitle}-${suffix}.png`;
    link.href = offscreen.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    appCtx.showToast('Gráfico exportado como PNG');
  }

  /**
   * Muestra el tooltip interactivo para un punto del gráfico.
   */
  function showChartTooltip(appCtx, point, stats) {
    const { el, state } = appCtx;
    const tooltip = el.chartTooltip;
    const { series } = typeof appCtx.getActiveContext === 'function' ? appCtx.getActiveContext() : { series: null };
    const labels = model.getMediaLabels(series);
    const prefs = typeof appCtx.getEffectiveChartPrefs === 'function'
      ? appCtx.getEffectiveChartPrefs(series)
      : (appCtx.chartPrefs || model.DEFAULT_CHART_PREFS);
    const { data, x, y, idx } = point;
    const refAvg = state.chartScope === 'series'
      ? stats.seriesAvg
      : (state.chartScope === 'seasons' ? (stats.selectionAvg ?? stats.seasonAvg) : stats.seasonAvg);
    const diff = refAvg !== null ? data.score - refAvg : null;
    const hasDistinctExtremes = stats.maxScore > stats.minScore;
    const isMax = hasDistinctExtremes && data.score === stats.maxScore;
    const isMin = hasDistinctExtremes && data.score === stats.minScore;

    const diffLabel = diff !== null
      ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} vs promedio`
      : '';

    const trend = stats.analytics ? stats.analytics.trend : null;
    let trendDiffHtml = '';
    if (prefs.showTrend && trend) {
      const expected = trend.predict(idx);
      const tDiff = data.score - expected;
      trendDiffHtml = `<div class="tooltip-diff">${tDiff >= 0 ? '+' : ''}${tDiff.toFixed(2)} vs tendencia (${expected.toFixed(2)})</div>`;
    }

    const isAspectsMode = labels.ratingMode === 'aspects';
    const titleHtml = !isAspectsMode && data.title
      ? `<div class="tooltip-title">${model.escapeHtml(data.title)}</div>`
      : '';

    let arcHtml = '';
    if (data.arcId && data.arcName) {
      const arcColor = data.arcColor || '#38bdf8';
      const arcSummary = (stats.allArcSummaries || []).find(
        (a) => a.id === data.arcId && a.seasonId === data.seasonId
      );
      let arcDeltaText = '';
      if (arcSummary && model.isRated(arcSummary.avgScore)) {
        const arcDiff = data.score - arcSummary.avgScore;
        arcDeltaText = ` (${arcDiff >= 0 ? '+' : ''}${arcDiff.toFixed(2)} vs ${labels.groupSingular})`;
      }
      arcHtml = `<div class="tooltip-arc-pill" style="--arc-color:${arcColor}"><i class="tooltip-arc-dot"></i><span>${model.escapeHtml(data.arcName)}${arcDeltaText}</span></div>`;
    }

    let extremumHtml = '';
    if (isMax) extremumHtml = '<div class="tooltip-badge max">🏆 Máximo</div>';
    else if (isMin) extremumHtml = '<div class="tooltip-badge min">📉 Mínimo</div>';

    const headText = isAspectsMode
      ? ((data.title && data.title.trim()) ? data.title.trim() : `${labels.unitSingularCap} ${data.number}`)
      : `${labels.sectionPrefix}${data.seasonNumber} · ${labels.unitShort} ${data.number}`;

    tooltip.innerHTML = `
      <div class="tooltip-head">
        <span>${model.escapeHtml(headText)}</span>
        <span class="tooltip-score" style="color:${model.getScoreHexColor(data.score)}">${model.formatScore(data.score)} / 10</span>
      </div>
      ${arcHtml}
      ${titleHtml}
      ${diffLabel ? `<div class="tooltip-diff">${diffLabel}</div>` : ''}
      ${trendDiffHtml}
      ${extremumHtml}
    `;

    const containerW = el.chartContainer.clientWidth;
    const clampedX = Math.max(105, Math.min(containerW - 105, x));
    const clampedY = Math.max(84, y - 14);

    tooltip.style.left = `${clampedX}px`;
    tooltip.style.top = `${clampedY}px`;
    tooltip.hidden = false;
  }

  /**
   * Devuelve el índice del punto del gráfico más cercano al puntero dentro del radio máximo.
   */
  function findClosestChartPoint(chartPoints, px, py, maxDist = 28) {
    let closestIdx = -1;
    let closestDist = maxDist;

    chartPoints.forEach((pt, idx) => {
      const dist = Math.hypot(pt.x - px, pt.y - py);
      if (dist <= closestDist) {
        closestDist = dist;
        closestIdx = idx;
      }
    });

    return closestIdx;
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.chart = {
    drawRoundedRect: cc.drawRoundedRect,
    drawPointTag: cc.drawPointTag,
    renderChart,
    exportChartPng,
    showChartTooltip,
    findClosestChartPoint,
    resolveInternalCompareHover: internalCmp.resolveInternalCompareHover,
    showInternalCompareTooltip: internalCmp.showInternalCompareTooltip,
    getVisibleInternalCompareItems: internalCmp.getVisibleInternalCompareItems
  };
})(window);
