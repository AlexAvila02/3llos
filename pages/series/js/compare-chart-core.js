/**
 * Núcleo de renderizado en <canvas> del gráfico multi-serie del Comparador Global:
 * grilla Y, barras de promedios con rango mín/máx y curvas por capítulo/progreso/temporada.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const cc = global.SeriesTracker.chartCanvas;

  /**
   * Prepara las puntuaciones visibles para estimar el rango del eje Y según el modo activo.
   */
  function collectVisibleScores(ratedEntries, mode) {
    const scores = [];
    ratedEntries.forEach((entry) => {
      if (mode === 'summary') {
        if (model.isRated(entry.avgScore)) scores.push(entry.avgScore);
        if (model.isRated(entry.minScore)) scores.push(entry.minScore);
        if (model.isRated(entry.maxScore)) scores.push(entry.maxScore);
      } else if (mode === 'season') {
        entry.seasonSummaries.forEach((sea) => {
          if (model.isRated(sea.avgScore)) scores.push(sea.avgScore);
        });
      } else {
        entry.ratedPoints.forEach((pt) => {
          if (model.isRated(pt.score)) scores.push(pt.score);
        });
      }
    });
    return scores;
  }

  /**
   * Dibuja la grilla horizontal y marcas del eje Y.
   */
  function drawYGrid(c, width, pad, plotH, bounds) {
    const { minY, maxY, ticks, subTicks } = bounds;
    const ySpan = Math.max(0.01, maxY - minY);
    const scoreToY = (score) => pad.top + ((maxY - score) / ySpan) * plotH;

    c.save();
    subTicks.forEach((tick) => {
      const y = scoreToY(tick);
      c.beginPath();
      c.strokeStyle = 'rgba(255, 255, 255, 0.03)';
      c.lineWidth = 1;
      c.moveTo(pad.left, y);
      c.lineTo(width - pad.right, y);
      c.stroke();
    });

    c.font = '600 11px system-ui, -apple-system, sans-serif';
    c.textAlign = 'right';
    c.textBaseline = 'middle';

    ticks.forEach((tick, idx) => {
      const y = scoreToY(tick);
      c.beginPath();
      c.strokeStyle = idx === 0 ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.075)';
      c.lineWidth = 1;
      c.moveTo(pad.left, y);
      c.lineTo(width - pad.right, y);
      c.stroke();

      c.fillStyle = 'rgba(238, 242, 248, 0.54)';
      const label = Number.isInteger(tick) ? String(tick) : tick.toFixed(1);
      c.fillText(label, pad.left - 10, y);
    });
    c.restore();

    return { scoreToY, ySpan };
  }

  /**
   * Dibuja el núcleo del gráfico comparativo y devuelve metadatos de hit-testing.
   */
  function drawCompareCore(c, options) {
    const {
      width,
      height,
      entries,
      mode,
      lineStyle,
      yScaleMode,
      showAverages,
      hoverState,
      padOverride
    } = options;

    const ratedEntries = entries.filter((item) => item && item.ratedCount > 0);
    if (ratedEntries.length === 0) {
      return { mode, ratedEntries: [], columns: [], points: [], bars: [] };
    }

    const pad = padOverride || {
      top: 28,
      right: 28,
      bottom: mode === 'summary' ? 62 : 44,
      left: 48
    };
    const plotW = Math.max(80, width - pad.left - pad.right);
    const plotH = Math.max(80, height - pad.top - pad.bottom);
    const plotBottom = pad.top + plotH;

    const visibleScores = collectVisibleScores(ratedEntries, mode);
    const bounds = cc.computeYAxisBounds(visibleScores, yScaleMode);
    const { scoreToY } = drawYGrid(c, width, pad, plotH, bounds);

    // MODO BARRAS (PROMEDIOS + RANGO MÍN/MÁX)
    if (mode === 'summary') {
      const slotW = plotW / ratedEntries.length;
      const barW = Math.max(18, Math.min(72, slotW * 0.56));
      const bars = [];

      ratedEntries.forEach((entry, idx) => {
        const color = entry.color || model.COMPARE_PALETTE[idx % model.COMPARE_PALETTE.length];
        const cx = pad.left + slotW * (idx + 0.5);
        const barX = cx - barW / 2;
        const avgY = scoreToY(entry.avgScore);
        const barH = Math.max(4, plotBottom - avgY);
        const isHovered = hoverState && hoverState.barIndex === idx;

        c.save();
        const grad = c.createLinearGradient(0, avgY, 0, plotBottom);
        grad.addColorStop(0, color);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.38)');
        c.globalAlpha = isHovered ? 1 : 0.86;
        c.fillStyle = grad;
        cc.drawTopRoundedRect(c, barX, avgY, barW, barH, 8);
        c.fill();

        c.lineWidth = isHovered ? 2.2 : 1.2;
        c.strokeStyle = isHovered ? '#ffffff' : color;
        c.stroke();
        c.restore();

        // Bigote vertical de rango (mínimo a máximo)
        if (model.isRated(entry.minScore) && model.isRated(entry.maxScore) && entry.maxScore > entry.minScore) {
          const minYPos = scoreToY(entry.minScore);
          const maxYPos = scoreToY(entry.maxScore);
          c.save();
          c.strokeStyle = 'rgba(255, 255, 255, 0.58)';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(cx, maxYPos);
          c.lineTo(cx, minYPos);
          c.moveTo(cx - 6, maxYPos);
          c.lineTo(cx + 6, maxYPos);
          c.moveTo(cx - 6, minYPos);
          c.lineTo(cx + 6, minYPos);
          c.stroke();
          c.restore();
        }

        // Valor numérico sobre la barra
        const topAnchorY = model.isRated(entry.maxScore) ? Math.min(avgY, scoreToY(entry.maxScore)) : avgY;
        c.save();
        c.font = '800 12px system-ui, -apple-system, sans-serif';
        c.fillStyle = isHovered ? '#ffffff' : color;
        c.textAlign = 'center';
        c.textBaseline = 'bottom';
        c.fillText(entry.avgScore.toFixed(2), cx, Math.max(pad.top + 12, topAnchorY - 6));
        c.restore();

        // Etiquetas debajo de cada barra: Serie + @usuario
        c.save();
        c.textAlign = 'center';
        c.textBaseline = 'top';
        c.font = '700 11px system-ui, -apple-system, sans-serif';
        c.fillStyle = isHovered ? '#ffffff' : 'rgba(238, 242, 248, 0.88)';
        c.fillText(cc.truncateLabel(entry.title, 18), cx, plotBottom + 10);

        c.font = '600 10px system-ui, -apple-system, sans-serif';
        c.fillStyle = 'rgba(238, 242, 248, 0.52)';
        c.fillText(`@${cc.truncateLabel(entry.userSlug, 14)}`, cx, plotBottom + 26);
        c.restore();

        bars.push({
          idx,
          x: cx,
          y: avgY,
          barX,
          barW,
          entry,
          color
        });
      });

      return {
        mode,
        pad,
        plotBottom,
        ratedEntries,
        columns: [],
        points: [],
        bars
      };
    }

    // MODOS DE LÍNEAS / CURVAS (episode, progress, season)
    const seriesRenderList = [];
    const allPoints = [];
    const xTicks = [];

    if (mode === 'episode') {
      const maxLen = Math.max(...ratedEntries.map((e) => e.ratedPoints.length));
      const xAt = (idx) => (maxLen <= 1 ? pad.left + plotW / 2 : pad.left + (idx / (maxLen - 1)) * plotW);

      for (let i = 0; i < maxLen; i += 1) {
        xTicks.push({ x: xAt(i), label: `#${i + 1}`, colKey: i });
      }

      ratedEntries.forEach((entry, sIdx) => {
        const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
        const color = entry.color || model.COMPARE_PALETTE[sIdx % model.COMPARE_PALETTE.length];
        const pts = entry.ratedPoints.map((pt, idx) => {
          const itemLabel = labels.ratingMode === 'aspects'
            ? (pt.title && pt.title.trim() ? pt.title.trim() : `${labels.unitSingularCap} ${pt.number}`)
            : `${labels.sectionPrefix}${pt.seasonNumber} · ${labels.unitShort} ${pt.number}${pt.title ? ` · ${pt.title}` : ''}`;
          return {
            x: xAt(idx),
            y: scoreToY(pt.score),
            score: pt.score,
            colKey: idx,
            meta: pt,
            entry,
            color,
            subtitle: itemLabel
          };
        });
        seriesRenderList.push({ entry, color, pts });
        allPoints.push(...pts);
      });
    } else if (mode === 'progress') {
      [0, 25, 50, 75, 100].forEach((pct) => {
        xTicks.push({ x: pad.left + (pct / 100) * plotW, label: `${pct}%`, colKey: pct });
      });

      ratedEntries.forEach((entry, sIdx) => {
        const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
        const color = entry.color || model.COMPARE_PALETTE[sIdx % model.COMPARE_PALETTE.length];
        const len = entry.ratedPoints.length;
        const pts = entry.ratedPoints.map((pt, idx) => {
          const ratio = len === 1 ? 0.5 : idx / (len - 1);
          const pct = Math.round(ratio * 100);
          const itemDetail = labels.ratingMode === 'aspects'
            ? (pt.title && pt.title.trim() ? pt.title.trim() : `${labels.unitSingularCap} ${pt.number}`)
            : `${labels.sectionPrefix}${pt.seasonNumber} · ${labels.unitShort} ${pt.number}`;
          return {
            x: pad.left + ratio * plotW,
            y: scoreToY(pt.score),
            score: pt.score,
            colKey: idx,
            pct,
            meta: pt,
            entry,
            color,
            subtitle: `${pct}% · ${itemDetail} (${idx + 1}/${len})`
          };
        });
        seriesRenderList.push({ entry, color, pts });
        allPoints.push(...pts);
      });
    } else if (mode === 'season') {
      const seasonNumSet = new Set();
      ratedEntries.forEach((entry) => {
        entry.seasonSummaries.forEach((sea) => {
          if (model.isRated(sea.avgScore)) seasonNumSet.add(sea.number);
        });
      });
      const seasonNumbers = Array.from(seasonNumSet).sort((a, b) => a - b);
      const xPosMap = new Map();
      seasonNumbers.forEach((num, idx) => {
        const x = seasonNumbers.length <= 1
          ? pad.left + plotW / 2
          : pad.left + (idx / (seasonNumbers.length - 1)) * plotW;
        xPosMap.set(num, x);
        xTicks.push({ x, label: `T${num}`, colKey: num });
      });

      ratedEntries.forEach((entry, sIdx) => {
        const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
        const color = entry.color || model.COMPARE_PALETTE[sIdx % model.COMPARE_PALETTE.length];
        const pts = entry.seasonSummaries
          .filter((sea) => model.isRated(sea.avgScore) && xPosMap.has(sea.number))
          .map((sea) => ({
            x: xPosMap.get(sea.number),
            y: scoreToY(sea.avgScore),
            score: sea.avgScore,
            colKey: sea.number,
            meta: sea,
            entry,
            color,
            subtitle: `${sea.shortLabel || `${labels.sectionShort} ${sea.number}`} (${sea.ratedCount}/${sea.totalEpisodes} ${labels.unitShortPlural})`
          }));
        seriesRenderList.push({ entry, color, pts });
        allPoints.push(...pts);
      });
    }

    // Líneas punteadas de promedio por serie
    if (showAverages) {
      seriesRenderList.forEach(({ entry, color }) => {
        if (!model.isRated(entry.avgScore)) return;
        const avgY = scoreToY(entry.avgScore);
        c.save();
        c.setLineDash([5, 5]);
        c.globalAlpha = 0.45;
        c.strokeStyle = color;
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(pad.left, avgY);
        c.lineTo(width - pad.right, avgY);
        c.stroke();
        c.restore();
      });
    }

    // Trazado de curvas/líneas de cada serie
    seriesRenderList.forEach(({ color, pts }) => {
      if (pts.length <= 1) return;
      c.save();
      c.beginPath();
      if (lineStyle === 'smooth') {
        cc.traceMonotoneCurve(c, pts, true);
      } else {
        c.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          c.lineTo(pts[i].x, pts[i].y);
        }
      }
      c.shadowColor = color;
      c.shadowBlur = 8;
      c.strokeStyle = color;
      c.lineWidth = 2.8;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke();
      c.restore();
    });

    // Crosshair vertical en hover
    if (hoverState && Number.isFinite(hoverState.guideX)) {
      c.save();
      c.setLineDash([3, 4]);
      c.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(hoverState.guideX, pad.top);
      c.lineTo(hoverState.guideX, plotBottom);
      c.stroke();
      c.restore();
    }

    // Puntos sobre cada serie
    const highlightedSet = new Set(hoverState && hoverState.activePoints ? hoverState.activePoints : []);
    seriesRenderList.forEach(({ color, pts }) => {
      pts.forEach((pt) => {
        const isHighlighted = highlightedSet.has(pt);
        const radius = isHighlighted ? 6.2 : (pts.length > 35 ? 2.8 : 4);
        if (isHighlighted) {
          c.save();
          c.beginPath();
          c.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
          c.fillStyle = 'rgba(255, 255, 255, 0.16)';
          c.fill();
          c.restore();
        }
        c.save();
        c.beginPath();
        c.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = isHighlighted ? '#ffffff' : '#090d16';
        c.lineWidth = isHighlighted ? 2 : 1.5;
        c.stroke();
        c.restore();
      });
    });

    // Etiquetas del eje X
    const maxLabels = Math.max(2, Math.floor(plotW / 66));
    const step = Math.max(1, Math.ceil(xTicks.length / maxLabels));
    c.save();
    c.font = '600 11px system-ui, -apple-system, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    xTicks.forEach((tick, idx) => {
      if (mode === 'progress' || idx % step === 0 || idx === xTicks.length - 1) {
        const isActiveCol = hoverState && hoverState.colKey === tick.colKey && mode !== 'progress';
        c.fillStyle = isActiveCol ? '#ffffff' : 'rgba(238, 242, 248, 0.56)';
        c.fillText(tick.label, tick.x, plotBottom + 12);
      }
    });
    c.restore();

    return {
      mode,
      pad,
      plotBottom,
      ratedEntries,
      columns: xTicks,
      points: allPoints,
      bars: []
    };
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.compareChartCore = {
    drawCompareCore
  };
})(window);
