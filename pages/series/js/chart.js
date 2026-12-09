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

    const prefs = appCtx.chartPrefs || model.DEFAULT_CHART_PREFS;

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
   * Exporta el gráfico actual a un archivo PNG de alta resolución listo para compartir.
   */
  function exportChartPng(appCtx, stats, series, season) {
    const isCompareScope = appCtx.state.chartScope === 'compare';
    const compareResolved = isCompareScope
      ? internalCmp.getVisibleInternalCompareItems(appCtx, stats, series, season)
      : null;

    if (isCompareScope) {
      if (!compareResolved || compareResolved.items.length === 0) {
        appCtx.showToast('Puntúa capítulos en tus temporadas o arcos antes de exportar.');
        return;
      }
    } else if (!stats || !stats.scopeRated || stats.scopeRated.length === 0) {
      appCtx.showToast('Puntúa al menos un capítulo antes de exportar el gráfico.');
      return;
    }

    const width = 1280;
    const height = 680;
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const c = offscreen.getContext('2d');

    cc.drawExportBackdrop(c, width, height);

    // Cabecera del PNG
    const isSeriesScope = appCtx.state.chartScope === 'series';
    const title = (series.title || 'Serie sin título').trim();
    const scopeText = isCompareScope
      ? `Comparativa de ${compareResolved.effectiveMode === 'arcs' ? 'arcos' : 'temporadas'} · ${compareResolved.items.length} elementos`
      : (isSeriesScope
        ? `Toda la serie · ${stats.allRated.length} capítulos puntuados`
        : `${model.getSeasonLabel(season, false)} · ${stats.seasonRated.length} capítulos puntuados`);
    const activeAvg = isSeriesScope || isCompareScope ? stats.seriesAvg : stats.seasonAvg;
    const userLabel = appCtx.viewedProfile ? `@${appCtx.viewedProfile.slug}` : 'Series Tracker';

    c.fillStyle = '#eef2f8';
    c.font = '800 30px system-ui, -apple-system, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(title, 48, 34);

    c.fillStyle = 'rgba(238, 242, 248, 0.62)';
    c.font = '600 15px system-ui, -apple-system, sans-serif';
    c.fillText(`${scopeText} · ${userLabel}`, 48, 72);

    // Resumen en esquina superior derecha
    const summaryText = `Prom: ${activeAvg !== null ? activeAvg.toFixed(2) : '—'}   ·   Máx: ${model.formatScore(stats.maxScore)}   ·   Mín: ${model.formatScore(stats.minScore)}`;
    c.textAlign = 'right';
    c.fillStyle = '#7dd3fc';
    c.font = '700 15px system-ui, -apple-system, sans-serif';
    c.fillText(summaryText, width - 48, 44);

    c.fillStyle = 'rgba(238, 242, 248, 0.42)';
    c.font = '600 12px system-ui, -apple-system, sans-serif';
    c.fillText('Papubanda · Series Tracker', width - 48, 72);

    // Marco interior del gráfico
    c.fillStyle = 'rgba(0, 0, 0, 0.26)';
    c.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    c.lineWidth = 1.5;
    cc.drawRoundedRect(c, 36, 112, width - 72, height - 148, 18);
    c.fill();
    c.stroke();

    const prefs = appCtx.chartPrefs || model.DEFAULT_CHART_PREFS;
    if (isCompareScope) {
      let legendX = 56;
      const legendY = 126;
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
        compareItems: compareResolved.items,
        alignMode: appCtx.compareInternalAlign || 'episode',
        prefs,
        hoverState: null,
        padOverride: { top: 162, right: 68, bottom: 78, left: 88 }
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
        padOverride: { top: 152, right: 68, bottom: 78, left: 88 }
      });
    }

    const slugTitle = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'serie';

    const suffix = isCompareScope
      ? `comparativa-${compareResolved.effectiveMode}`
      : (isSeriesScope ? 'completa' : `t${season.number}`);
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
    const prefs = appCtx.chartPrefs || model.DEFAULT_CHART_PREFS;
    const { data, x, y, idx } = point;
    const refAvg = state.chartScope === 'series' ? stats.seriesAvg : stats.seasonAvg;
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

    const titleHtml = data.title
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
        arcDeltaText = ` (${arcDiff >= 0 ? '+' : ''}${arcDiff.toFixed(2)} vs arco)`;
      }
      arcHtml = `<div class="tooltip-arc-pill" style="--arc-color:${arcColor}"><i class="tooltip-arc-dot"></i><span>${model.escapeHtml(data.arcName)}${arcDeltaText}</span></div>`;
    }

    let extremumHtml = '';
    if (isMax) extremumHtml = '<div class="tooltip-badge max">🏆 Máximo</div>';
    else if (isMin) extremumHtml = '<div class="tooltip-badge min">📉 Mínimo</div>';

    tooltip.innerHTML = `
      <div class="tooltip-head">
        <span>T${data.seasonNumber} · Cap ${data.number}</span>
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
