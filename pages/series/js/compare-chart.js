/**
 * Fachada del gráfico multi-serie del Comparador de Series Tracker:
 * renderizado en vivo, hover, tooltip multi-serie y exportación PNG.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const cc = global.SeriesTracker.chartCanvas;
  const compareCore = global.SeriesTracker.compareChartCore;

  /**
   * Renderiza el gráfico comparativo en el canvas visible de la interfaz.
   */
  function renderCompareChart(canvas, container, emptyEl, tooltipEl, selectedEntries, options) {
    if (!canvas || !container) {
      return { mode: options.mode, ratedEntries: [], columns: [], points: [], bars: [] };
    }

    const rect = container.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width));
    const height = Math.max(240, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);

    const ratedEntries = (selectedEntries || []).filter((item) => item && item.ratedCount > 0);
    if (ratedEntries.length === 0) {
      if (emptyEl) emptyEl.hidden = false;
      if (tooltipEl) tooltipEl.hidden = true;
      return { mode: options.mode, ratedEntries: [], columns: [], points: [], bars: [] };
    }

    if (emptyEl) emptyEl.hidden = true;
    return compareCore.drawCompareCore(c, {
      width,
      height,
      entries: ratedEntries,
      mode: options.mode,
      lineStyle: options.lineStyle,
      yScaleMode: options.yScaleMode,
      showAverages: options.showAverages,
      hoverState: options.hoverState || null
    });
  }

  /**
   * Determina qué puntos o barra están bajo el puntero para el crosshair y tooltip.
   */
  function resolveHover(hitData, px, py) {
    if (!hitData || !hitData.ratedEntries || hitData.ratedEntries.length === 0) return null;

    if (hitData.mode === 'summary') {
      let bestBar = null;
      let bestDx = Infinity;
      hitData.bars.forEach((bar) => {
        const halfSlot = Math.max(bar.barW / 2 + 12, 24);
        const dx = Math.abs(bar.x - px);
        if (dx <= halfSlot && dx < bestDx) {
          bestDx = dx;
          bestBar = bar;
        }
      });
      if (!bestBar) return null;
      return {
        key: `bar-${bestBar.idx}`,
        barIndex: bestBar.idx,
        bar: bestBar,
        x: bestBar.x,
        y: bestBar.y
      };
    }

    if (hitData.mode === 'progress') {
      let closestPt = null;
      let bestDist = 34;
      hitData.points.forEach((pt) => {
        const dist = Math.hypot(pt.x - px, pt.y - py);
        if (dist <= bestDist) {
          bestDist = dist;
          closestPt = pt;
        }
      });
      if (!closestPt) return null;
      return {
        key: `pt-${closestPt.entry.key}-${closestPt.colKey}`,
        guideX: closestPt.x,
        x: closestPt.x,
        y: closestPt.y,
        activePoints: [closestPt],
        headerLabel: `${closestPt.pct}% de progreso`
      };
    }

    // Para 'episode' o 'season': buscar la columna X más cercana
    if (!hitData.columns || hitData.columns.length === 0) return null;
    let closestCol = null;
    let bestDx = 42;
    hitData.columns.forEach((col) => {
      const dx = Math.abs(col.x - px);
      if (dx <= bestDx) {
        bestDx = dx;
        closestCol = col;
      }
    });
    if (!closestCol) return null;

    const matchingPoints = hitData.points.filter((pt) => pt.colKey === closestCol.colKey);
    if (matchingPoints.length === 0) return null;

    const avgY = matchingPoints.reduce((acc, p) => acc + p.y, 0) / matchingPoints.length;
    return {
      key: `col-${closestCol.colKey}`,
      colKey: closestCol.colKey,
      guideX: closestCol.x,
      x: closestCol.x,
      y: avgY,
      activePoints: matchingPoints,
      headerLabel: hitData.mode === 'season' ? `Sección ${closestCol.colKey}` : `Elemento ${closestCol.colKey + 1}`
    };
  }

  /**
   * Actualiza y posiciona el tooltip multi-serie dentro del contenedor del gráfico.
   */
  function renderTooltip(tooltipEl, container, hitData, hoverState) {
    if (!tooltipEl || !container || !hoverState) {
      if (tooltipEl) tooltipEl.hidden = true;
      return;
    }

    let html = '';
    if (hitData.mode === 'summary' && hoverState.bar) {
      const { entry, color } = hoverState.bar;
      const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
      const typeLabel = entry.itemType && entry.itemType !== 'series'
        ? ` · ${entry.badgeLabel || (entry.itemType === 'arc' ? labels.groupSingularCap : labels.sectionSingularCap)}`
        : '';
      html = `
        <div class="tooltip-head">
          <span style="color:${color}">${labels.icon} ${model.escapeHtml(entry.title)}</span>
          <span class="tooltip-score" style="color:${color}">${entry.avgScore.toFixed(2)} / 10</span>
        </div>
        <div class="tooltip-diff">@${model.escapeHtml(entry.userDisplayName)} · ${entry.ratedCount} ${labels.unitShortPlural} puntuados${model.escapeHtml(typeLabel)}</div>
        <div class="tooltip-diff">Máx: ${model.formatScore(entry.maxScore)} · Mín: ${model.formatScore(entry.minScore)}</div>
      `;
    } else if (hoverState.activePoints && hoverState.activePoints.length > 0) {
      const sorted = [...hoverState.activePoints].sort((a, b) => b.score - a.score);
      const rowsHtml = sorted.map((pt) => {
        const labels = model.getMediaLabels(pt.entry.mediaType, pt.entry.ratingMode);
        const typeSuffix = pt.entry.itemType && pt.entry.itemType !== 'series'
          ? ` · ${pt.entry.itemType === 'arc' ? labels.groupSingularCap : labels.sectionShort}`
          : '';
        return `
        <div class="compare-tooltip-row">
          <span class="compare-tooltip-series">
            <i class="compare-tooltip-dot" style="background:${pt.color}"></i>
            <span>${labels.icon} ${model.escapeHtml(pt.entry.title)}</span>
            <small>@${model.escapeHtml(pt.entry.userSlug)}${typeSuffix}</small>
          </span>
          <strong class="compare-tooltip-val" style="color:${pt.color}">${model.formatScore(pt.score)}</strong>
        </div>
      `;
      }).join('');

      const detailNote = sorted.length === 1
        ? `<div class="tooltip-diff">${model.escapeHtml(sorted[0].subtitle)}</div>`
        : '';

      html = `
        <div class="tooltip-head">
          <span>${model.escapeHtml(hoverState.headerLabel || 'Detalle')}</span>
        </div>
        <div class="compare-tooltip-list">${rowsHtml}</div>
        ${detailNote}
      `;
    }

    if (!html) {
      tooltipEl.hidden = true;
      return;
    }

    tooltipEl.innerHTML = html;
    const containerW = container.clientWidth;
    const clampedX = Math.max(125, Math.min(containerW - 125, hoverState.x));
    const clampedY = Math.max(96, hoverState.y - 14);
    tooltipEl.style.left = `${clampedX}px`;
    tooltipEl.style.top = `${clampedY}px`;
    tooltipEl.hidden = false;
  }

  /**
   * Exporta el gráfico comparativo actual como imagen PNG de alta resolución.
   */
  function exportComparePng(selectedEntries, options, showToast) {
    const ratedEntries = (selectedEntries || []).filter((item) => item && item.ratedCount > 0);
    if (ratedEntries.length === 0) {
      if (typeof showToast === 'function') {
        showToast('Selecciona al menos una serie con puntuaciones para exportar.');
      }
      return;
    }

    const width = 1280;
    const height = 720;
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const c = offscreen.getContext('2d');

    cc.drawExportBackdrop(c, width, height);

    const modeLabels = {
      episode: 'Elemento a elemento',
      progress: 'Progreso porcentual (0%–100%)',
      season: 'Promedio por temporada / parte',
      summary: 'Promedios generales y rango'
    };

    c.fillStyle = '#eef2f8';
    c.font = '800 28px system-ui, -apple-system, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText('Comparativa de Series y Juegos · Papubanda', 48, 30);

    c.fillStyle = 'rgba(238, 242, 248, 0.62)';
    c.font = '600 14px system-ui, -apple-system, sans-serif';
    c.fillText(`${modeLabels[options.mode] || 'Comparativa'} · ${ratedEntries.length} títulos seleccionados`, 48, 66);

    // Leyenda superior horizontal
    let legendX = 48;
    const legendY = 98;
    ratedEntries.forEach((entry, idx) => {
      const color = entry.color || model.COMPARE_PALETTE[idx % model.COMPARE_PALETTE.length];
      const text = `${cc.truncateLabel(entry.title, 20)} (@${entry.userSlug}) · ${entry.avgScore.toFixed(2)}`;
      c.font = '700 12px system-ui, -apple-system, sans-serif';
      const itemW = c.measureText(text).width + 26;
      if (legendX + itemW > width - 48) return;

      c.fillStyle = color;
      c.beginPath();
      c.arc(legendX + 6, legendY + 7, 5, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#eef2f8';
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillText(text, legendX + 17, legendY);
      legendX += itemW + 14;
    });

    // Marco interior
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    c.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    c.lineWidth = 1.5;
    cc.drawRoundedRect(c, 36, 132, width - 72, height - 166, 18);
    c.fill();
    c.stroke();

    compareCore.drawCompareCore(c, {
      width,
      height,
      entries: ratedEntries,
      mode: options.mode,
      lineStyle: options.lineStyle,
      yScaleMode: options.yScaleMode,
      showAverages: options.showAverages,
      hoverState: null,
      padOverride: {
        top: 168,
        right: 68,
        bottom: options.mode === 'summary' ? 98 : 82,
        left: 88
      }
    });

    const link = document.createElement('a');
    link.download = 'comparativa-series-juegos.png';
    link.href = offscreen.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (typeof showToast === 'function') {
      showToast('Gráfico comparativo exportado como PNG');
    }
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.compareChart = {
    renderCompareChart,
    resolveHover,
    renderTooltip,
    exportComparePng
  };
})(window);
