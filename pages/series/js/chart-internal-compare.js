/**
 * Renderizado e interacción de la comparativa interna de temporadas y arcos
 * dentro del gráfico principal del Series Tracker.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const cc = global.SeriesTracker.chartCanvas;

  /**
   * Obtiene los elementos visibles para comparar dentro del propio tracker (temporadas o arcos).
   */
  function getVisibleInternalCompareItems(appCtx, stats, series, season) {
    const arcsUi = global.SeriesTracker.arcsUi;
    if (!arcsUi || typeof arcsUi.resolveInternalCompareItems !== 'function') {
      return { effectiveMode: 'seasons', items: [] };
    }
    const resolved = arcsUi.resolveInternalCompareItems(stats, series, season, appCtx.compareInternalMode);
    const hiddenSet = appCtx.hiddenCompareSegments || new Set();
    return {
      effectiveMode: resolved.effectiveMode,
      items: resolved.ratedItems.filter((item) => !hiddenSet.has(item.id))
    };
  }

  /**
   * Dibuja la comparativa interna de temporadas o arcos dentro del gráfico principal.
   */
  function drawInternalCompareCore(canvasCtx, options) {
    const {
      width,
      height,
      series,
      compareItems,
      alignMode,
      prefs,
      hoverState,
      padOverride
    } = options;
    const labels = typeof model.getMediaLabels === 'function' ? model.getMediaLabels(series) : null;
    const unitShort = labels ? labels.unitShort : 'Cap';
    const unitShortPlural = labels ? labels.unitShortPlural : 'caps';
    const unitSingularCap = labels ? labels.unitSingularCap : 'Capítulo';

    if (!Array.isArray(compareItems) || compareItems.length === 0) {
      return { mode: prefs.chartType === 'bar' ? 'bar' : alignMode, items: [], columns: [], points: [], bars: [] };
    }

    const isBarChart = prefs.chartType === 'bar';
    const pad = padOverride || { top: 34, right: 28, bottom: isBarChart ? 58 : 44, left: 46 };
    const plotW = Math.max(80, width - pad.left - pad.right);
    const plotH = Math.max(80, height - pad.top - pad.bottom);
    const plotBottom = pad.top + plotH;

    const allScores = [];
    compareItems.forEach((item) => {
      if (isBarChart) {
        if (model.isRated(item.avgScore)) allScores.push(item.avgScore);
        if (model.isRated(item.maxScore)) allScores.push(item.maxScore);
        if (model.isRated(item.minScore)) allScores.push(item.minScore);
      } else {
        item.ratedPoints.forEach((pt) => allScores.push(pt.score));
      }
    });

    const { minY, maxY, ticks, subTicks } = cc.computeYAxisBounds(allScores, prefs.yScaleMode);
    const ySpan = Math.max(0.01, maxY - minY);
    const scoreToY = (score) => pad.top + ((maxY - score) / ySpan) * plotH;

    // Grilla horizontal
    canvasCtx.save();
    subTicks.forEach((tick) => {
      const y = scoreToY(tick);
      canvasCtx.beginPath();
      canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
      canvasCtx.lineWidth = 1;
      canvasCtx.moveTo(pad.left, y);
      canvasCtx.lineTo(width - pad.right, y);
      canvasCtx.stroke();
    });

    canvasCtx.font = '600 11px system-ui, -apple-system, sans-serif';
    canvasCtx.textAlign = 'right';
    canvasCtx.textBaseline = 'middle';
    ticks.forEach((tick, idx) => {
      const y = scoreToY(tick);
      canvasCtx.beginPath();
      canvasCtx.strokeStyle = idx === 0 ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.075)';
      canvasCtx.lineWidth = 1;
      canvasCtx.moveTo(pad.left, y);
      canvasCtx.lineTo(width - pad.right, y);
      canvasCtx.stroke();

      canvasCtx.fillStyle = 'rgba(238, 242, 248, 0.54)';
      canvasCtx.fillText(Number.isInteger(tick) ? String(tick) : tick.toFixed(1), pad.left - 10, y);
    });
    canvasCtx.restore();

    // Modo Barras: 1 barra por temporada/arco con bigote mín-máx
    if (isBarChart) {
      const slotW = plotW / compareItems.length;
      const barW = Math.max(18, Math.min(72, slotW * 0.56));
      const bars = [];

      compareItems.forEach((item, idx) => {
        const cx = pad.left + slotW * (idx + 0.5);
        const barX = cx - barW / 2;
        const avgY = scoreToY(item.avgScore);
        const barH = Math.max(4, plotBottom - avgY);
        const isHovered = hoverState && hoverState.barIndex === idx;

        canvasCtx.save();
        const grad = canvasCtx.createLinearGradient(0, avgY, 0, plotBottom);
        grad.addColorStop(0, item.color);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.38)');
        canvasCtx.globalAlpha = isHovered ? 1 : 0.88;
        canvasCtx.fillStyle = grad;
        cc.drawTopRoundedRect(canvasCtx, barX, avgY, barW, barH, 8);
        canvasCtx.fill();

        canvasCtx.lineWidth = isHovered ? 2.2 : 1.2;
        canvasCtx.strokeStyle = isHovered ? '#ffffff' : item.color;
        canvasCtx.stroke();
        canvasCtx.restore();

        if (model.isRated(item.minScore) && model.isRated(item.maxScore) && item.maxScore > item.minScore) {
          const minYPos = scoreToY(item.minScore);
          const maxYPos = scoreToY(item.maxScore);
          canvasCtx.save();
          canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
          canvasCtx.lineWidth = 1.6;
          canvasCtx.beginPath();
          canvasCtx.moveTo(cx, maxYPos);
          canvasCtx.lineTo(cx, minYPos);
          canvasCtx.moveTo(cx - 6, maxYPos);
          canvasCtx.lineTo(cx + 6, maxYPos);
          canvasCtx.moveTo(cx - 6, minYPos);
          canvasCtx.lineTo(cx + 6, minYPos);
          canvasCtx.stroke();
          canvasCtx.restore();
        }

        const topAnchor = model.isRated(item.maxScore) ? Math.min(avgY, scoreToY(item.maxScore)) : avgY;
        canvasCtx.save();
        canvasCtx.font = '800 12px system-ui, -apple-system, sans-serif';
        canvasCtx.fillStyle = isHovered ? '#ffffff' : item.color;
        canvasCtx.textAlign = 'center';
        canvasCtx.textBaseline = 'bottom';
        canvasCtx.fillText(item.avgScore.toFixed(2), cx, Math.max(pad.top + 12, topAnchor - 6));

        canvasCtx.textBaseline = 'top';
        canvasCtx.font = '700 11px system-ui, -apple-system, sans-serif';
        canvasCtx.fillStyle = isHovered ? '#ffffff' : 'rgba(238, 242, 248, 0.9)';
        canvasCtx.fillText(cc.fitCanvasText(canvasCtx, item.label, Math.max(60, slotW - 10)), cx, plotBottom + 10);

        canvasCtx.font = '600 10px system-ui, -apple-system, sans-serif';
        canvasCtx.fillStyle = 'rgba(238, 242, 248, 0.5)';
        canvasCtx.fillText(`${item.ratedCount}/${item.totalEpisodes} ${unitShortPlural}`, cx, plotBottom + 26);
        canvasCtx.restore();

        bars.push({ idx, x: cx, y: avgY, barW, item });
      });

      return { mode: 'bar', pad, plotBottom, items: compareItems, columns: [], points: [], bars, unitShort, unitShortPlural, unitSingularCap };
    }

    // Modo Curva / Recta superpuestas
    const seriesRenderList = [];
    const allPoints = [];
    const xTicks = [];

    if (alignMode === 'progress') {
      [0, 25, 50, 75, 100].forEach((pct) => {
        xTicks.push({ x: pad.left + (pct / 100) * plotW, label: `${pct}%`, colKey: pct });
      });

      compareItems.forEach((item) => {
        const len = item.ratedPoints.length;
        const pts = item.ratedPoints.map((pt, idx) => {
          const ratio = len === 1 ? 0.5 : idx / (len - 1);
          const pct = Math.round(ratio * 100);
          return {
            x: pad.left + ratio * plotW,
            y: scoreToY(pt.score),
            score: pt.score,
            colKey: idx,
            pct,
            meta: pt,
            item,
            color: item.color
          };
        });
        seriesRenderList.push({ item, pts });
        allPoints.push(...pts);
      });
    } else {
      const maxLen = Math.max(...compareItems.map((it) => it.ratedPoints.length));
      const xAt = (idx) => (maxLen <= 1 ? pad.left + plotW / 2 : pad.left + (idx / (maxLen - 1)) * plotW);
      for (let i = 0; i < maxLen; i += 1) {
        xTicks.push({ x: xAt(i), label: `${unitShort} ${i + 1}`, colKey: i });
      }

      compareItems.forEach((item) => {
        const pts = item.ratedPoints.map((pt, idx) => ({
          x: xAt(idx),
          y: scoreToY(pt.score),
          score: pt.score,
          colKey: idx,
          meta: pt,
          item,
          color: item.color
        }));
        seriesRenderList.push({ item, pts });
        allPoints.push(...pts);
      });
    }

    if (prefs.showAverage) {
      seriesRenderList.forEach(({ item }) => {
        if (!model.isRated(item.avgScore)) return;
        const avgY = scoreToY(item.avgScore);
        canvasCtx.save();
        canvasCtx.setLineDash([5, 5]);
        canvasCtx.globalAlpha = 0.45;
        canvasCtx.strokeStyle = item.color;
        canvasCtx.lineWidth = 1.4;
        canvasCtx.beginPath();
        canvasCtx.moveTo(pad.left, avgY);
        canvasCtx.lineTo(width - pad.right, avgY);
        canvasCtx.stroke();
        canvasCtx.restore();
      });
    }

    seriesRenderList.forEach(({ item, pts }) => {
      if (pts.length <= 1) return;
      canvasCtx.save();
      canvasCtx.beginPath();
      if (prefs.chartType === 'smooth') {
        cc.traceMonotoneCurve(canvasCtx, pts, true);
      } else {
        canvasCtx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          canvasCtx.lineTo(pts[i].x, pts[i].y);
        }
      }
      canvasCtx.shadowColor = item.color;
      canvasCtx.shadowBlur = 8;
      canvasCtx.strokeStyle = item.color;
      canvasCtx.lineWidth = 2.8;
      canvasCtx.lineJoin = 'round';
      canvasCtx.lineCap = 'round';
      canvasCtx.stroke();
      canvasCtx.restore();
    });

    if (hoverState && Number.isFinite(hoverState.guideX)) {
      canvasCtx.save();
      canvasCtx.setLineDash([3, 4]);
      canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      canvasCtx.lineWidth = 1;
      canvasCtx.beginPath();
      canvasCtx.moveTo(hoverState.guideX, pad.top);
      canvasCtx.lineTo(hoverState.guideX, plotBottom);
      canvasCtx.stroke();
      canvasCtx.restore();
    }

    const highlightedSet = new Set(hoverState && hoverState.activePoints ? hoverState.activePoints : []);
    seriesRenderList.forEach(({ item, pts }) => {
      pts.forEach((pt) => {
        const isHighlighted = highlightedSet.has(pt);
        const radius = isHighlighted ? 6 : (pts.length > 32 ? 3 : 4.2);
        if (isHighlighted) {
          canvasCtx.save();
          canvasCtx.beginPath();
          canvasCtx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
          canvasCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          canvasCtx.fill();
          canvasCtx.restore();
        }
        canvasCtx.save();
        canvasCtx.beginPath();
        canvasCtx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        canvasCtx.fillStyle = item.color;
        canvasCtx.fill();
        canvasCtx.strokeStyle = isHighlighted ? '#ffffff' : '#090d16';
        canvasCtx.lineWidth = isHighlighted ? 2 : 1.5;
        canvasCtx.stroke();
        canvasCtx.restore();
      });
    });

    const maxLabels = Math.max(2, Math.floor(plotW / 66));
    const step = Math.max(1, Math.ceil(xTicks.length / maxLabels));
    canvasCtx.save();
    canvasCtx.font = '600 11px system-ui, -apple-system, sans-serif';
    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'top';
    xTicks.forEach((tick, idx) => {
      if (alignMode === 'progress' || idx % step === 0 || idx === xTicks.length - 1) {
        const isActive = hoverState && hoverState.colKey === tick.colKey && alignMode !== 'progress';
        canvasCtx.fillStyle = isActive ? '#ffffff' : 'rgba(238, 242, 248, 0.56)';
        canvasCtx.fillText(tick.label, tick.x, plotBottom + 12);
      }
    });
    canvasCtx.restore();

    return {
      mode: alignMode,
      pad,
      plotBottom,
      items: compareItems,
      columns: xTicks,
      points: allPoints,
      bars: [],
      unitShort,
      unitShortPlural,
      unitSingularCap
    };
  }

  /**
   * Resuelve el elemento o columna bajo el puntero en el modo Comparar Temporadas/Partes/Arcos.
   */
  function resolveInternalCompareHover(hitData, px, py) {
    if (!hitData || !hitData.items || hitData.items.length === 0) return null;
    const unitSingularCap = hitData.unitSingularCap || 'Capítulo';

    if (hitData.mode === 'bar') {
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
        key: `pt-${closestPt.item.id}-${closestPt.colKey}`,
        guideX: closestPt.x,
        x: closestPt.x,
        y: closestPt.y,
        activePoints: [closestPt],
        headerLabel: `${closestPt.pct}% de progreso`
      };
    }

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

    const matching = hitData.points.filter((pt) => pt.colKey === closestCol.colKey);
    if (matching.length === 0) return null;
    const avgY = matching.reduce((acc, p) => acc + p.y, 0) / matching.length;
    return {
      key: `col-${closestCol.colKey}`,
      colKey: closestCol.colKey,
      guideX: closestCol.x,
      x: closestCol.x,
      y: avgY,
      activePoints: matching,
      headerLabel: `${unitSingularCap} ${closestCol.colKey + 1}`
    };
  }

  /**
   * Muestra el tooltip multi-temporada/arco en el gráfico principal.
   */
  function showInternalCompareTooltip(appCtx, hoverState) {
    const { el } = appCtx;
    const tooltip = el.chartTooltip;
    const hitData = appCtx.internalCompareHitData;
    if (!tooltip || !el.chartContainer || !hoverState || !hitData) {
      if (tooltip) tooltip.hidden = true;
      return;
    }

    const unitShort = hitData.unitShort || 'Cap';
    const unitShortPlural = hitData.unitShortPlural || 'caps';
    let html = '';
    if (hitData.mode === 'bar' && hoverState.bar) {
      const { item } = hoverState.bar;
      html = `
        <div class="tooltip-head">
          <span style="color:${item.color}">${model.escapeHtml(item.label)}</span>
          <span class="tooltip-score" style="color:${item.color}">${item.avgScore.toFixed(2)} / 10</span>
        </div>
        <div class="tooltip-diff">${item.ratedCount} / ${item.totalEpisodes} ${unitShortPlural} puntuados</div>
        <div class="tooltip-diff">Máx: ${model.formatScore(item.maxScore)} · Mín: ${model.formatScore(item.minScore)}</div>
      `;
    } else if (hoverState.activePoints && hoverState.activePoints.length > 0) {
      const sorted = [...hoverState.activePoints].sort((a, b) => b.score - a.score);
      const rowsHtml = sorted.map((pt) => `
        <div class="compare-tooltip-row">
          <span class="compare-tooltip-series">
            <i class="compare-tooltip-dot" style="background:${pt.color}"></i>
            <span>${model.escapeHtml(pt.item.label)}</span>
            <small>${model.escapeHtml(pt.meta.title?.trim() || `${unitShort} ${pt.meta.number}`)}</small>
          </span>
          <strong class="compare-tooltip-val" style="color:${pt.color}">${model.formatScore(pt.score)}</strong>
        </div>
      `).join('');

      html = `
        <div class="tooltip-head">
          <span>${model.escapeHtml(hoverState.headerLabel || 'Comparativa')}</span>
        </div>
        <div class="compare-tooltip-list">${rowsHtml}</div>
      `;
    }

    if (!html) {
      tooltip.hidden = true;
      return;
    }

    tooltip.innerHTML = html;
    const containerW = el.chartContainer.clientWidth;
    const clampedX = Math.max(120, Math.min(containerW - 120, hoverState.x));
    const clampedY = Math.max(94, hoverState.y - 14);
    tooltip.style.left = `${clampedX}px`;
    tooltip.style.top = `${clampedY}px`;
    tooltip.hidden = false;
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.chartInternalCompare = {
    getVisibleInternalCompareItems,
    drawInternalCompareCore,
    resolveInternalCompareHover,
    showInternalCompareTooltip
  };
})(window);
