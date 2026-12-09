/**
 * Núcleo de renderizado en <canvas> del gráfico de avance capítulo a capítulo:
 * grilla Y, bandas de arcos/temporadas, barras o curvas, capas analíticas y crosshair.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const cc = global.SeriesTracker.chartCanvas;

  /**
   * Dibuja el núcleo del gráfico en cualquier canvasCtx/dimensión (pantalla y exportación PNG).
   */
  function drawChartCore(canvasCtx, options) {
    const {
      width,
      height,
      stats,
      series,
      activeSeason,
      activeArcFilter,
      chartScope,
      prefs,
      hoveredPointIndex,
      padOverride
    } = options;

    const data = stats.scopeRated;
    const selectedSeasons = Array.isArray(stats.selectedSeasons)
      ? stats.selectedSeasons
      : (chartScope === 'series' ? series.seasons : [activeSeason]);
    const isSeriesScope = chartScope === 'series';
    const isSeasonsScope = chartScope === 'seasons';
    const isSingleSelectedSeason = isSeasonsScope && selectedSeasons.length === 1;
    const isMultiSeasonScope = isSeriesScope || (isSeasonsScope && selectedSeasons.length > 1);
    const isBarChart = prefs.chartType === 'bar';
    const labels = typeof model.getMediaLabels === 'function' ? model.getMediaLabels(series) : null;
    const isAspectsMode = Boolean(labels && labels.ratingMode === 'aspects');
    const pad = padOverride || { top: 44, right: 28, bottom: 44, left: 46 };
    const plotW = Math.max(80, width - pad.left - pad.right);
    const plotH = Math.max(80, height - pad.top - pad.bottom);
    const plotBottom = pad.top + plotH;

    const { minY, maxY, ticks, subTicks } = cc.computeYAxisBounds(data, prefs.yScaleMode);
    const ySpan = Math.max(0.01, maxY - minY);
    const scoreToY = (score) => pad.top + ((maxY - score) / ySpan) * plotH;
    const hardBoxes = [];
    const softBoxes = [];

    // 1. Grilla horizontal y eje Y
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

      canvasCtx.fillStyle = 'rgba(238, 242, 248, 0.52)';
      const tickLabel = Number.isInteger(tick) ? String(tick) : tick.toFixed(1);
      canvasCtx.fillText(tickLabel, pad.left - 10, y);
    });
    canvasCtx.restore();

    // Calcular posiciones X e Y de los puntos
    const barSlotW = data.length > 0 ? plotW / data.length : plotW;
    const points = data.map((item, idx) => {
      let x;
      if (isBarChart) {
        x = pad.left + barSlotW * (idx + 0.5);
      } else {
        x = data.length === 1
          ? pad.left + plotW / 2
          : pad.left + (idx / (data.length - 1)) * plotW;
      }
      const y = scoreToY(item.score);
      return { x, y, data: item, idx };
    });

    // 2. Bandas / filtros de color por arco o temporada
    const segments = prefs.showSegments && typeof model.buildChartSegments === 'function'
      ? model.buildChartSegments(data, series, activeSeason, chartScope)
      : [];
    const hasColoredSegments = segments.some((seg) => Boolean(seg.color));

    const getSegmentBoundsX = (seg) => {
      const startPt = points[seg.startIdx];
      const endPt = points[seg.endIdx];
      let xStart;
      let xEnd;
      if (isBarChart) {
        xStart = seg.startIdx === 0 ? pad.left : startPt.x - barSlotW / 2;
        xEnd = seg.endIdx === points.length - 1 ? pad.left + plotW : endPt.x + barSlotW / 2;
      } else {
        xStart = seg.startIdx === 0
          ? pad.left
          : (points[seg.startIdx - 1].x + startPt.x) / 2;
        xEnd = seg.endIdx === points.length - 1
          ? pad.left + plotW
          : (endPt.x + points[seg.endIdx + 1].x) / 2;
      }
      return { xStart, xEnd };
    };

    const pointInActiveArc = (item) => {
      if (!activeArcFilter) return true;
      return item.arcId === activeArcFilter;
    };

    if (hasColoredSegments) {
      segments.forEach((seg) => {
        const { xStart, xEnd } = getSegmentBoundsX(seg);
        const segW = Math.max(0, xEnd - xStart);
        if (segW <= 0) return;

        const isDimmed = Boolean(activeArcFilter && (seg.kind !== 'arc' || seg.id !== activeArcFilter));
        if (seg.color) {
          const bandGrad = canvasCtx.createLinearGradient(0, pad.top, 0, plotBottom);
          const alphaTop = isDimmed ? 0.04 : (activeArcFilter ? 0.24 : 0.16);
          const alphaBot = isDimmed ? 0.01 : 0.03;
          bandGrad.addColorStop(0, cc.hexToRgba(seg.color, alphaTop));
          bandGrad.addColorStop(1, cc.hexToRgba(seg.color, alphaBot));

          canvasCtx.save();
          canvasCtx.fillStyle = bandGrad;
          canvasCtx.fillRect(xStart, pad.top, segW, plotH);

          // Franja superior de color identificativa del segmento
          canvasCtx.fillStyle = cc.hexToRgba(seg.color, isDimmed ? 0.22 : 0.88);
          canvasCtx.fillRect(xStart, pad.top, segW, 3);
          canvasCtx.restore();
        }

        if (seg.startIdx > 0) {
          canvasCtx.save();
          canvasCtx.setLineDash([4, 5]);
          canvasCtx.strokeStyle = seg.color ? cc.hexToRgba(seg.color, 0.36) : 'rgba(255, 255, 255, 0.16)';
          canvasCtx.lineWidth = 1;
          canvasCtx.beginPath();
          canvasCtx.moveTo(xStart, pad.top);
          canvasCtx.lineTo(xStart, plotBottom);
          canvasCtx.stroke();
          canvasCtx.restore();
        }

        if (seg.color && segW >= 38) {
          canvasCtx.save();
          canvasCtx.font = '700 10px system-ui, -apple-system, sans-serif';
          canvasCtx.textAlign = 'left';
          canvasCtx.textBaseline = 'top';
          canvasCtx.fillStyle = cc.hexToRgba(seg.color, isDimmed ? 0.45 : 0.94);
          const fullLabel = `${seg.name} · ${seg.avgScore.toFixed(2)}`;
          const fitted = canvasCtx.measureText(fullLabel).width <= segW - 12
            ? fullLabel
            : cc.fitCanvasText(canvasCtx, seg.name, segW - 12);
          if (fitted) {
            canvasCtx.fillText(fitted, xStart + 6, pad.top + 8);
            const fittedW = canvasCtx.measureText(fitted).width;
            hardBoxes.push({ x: xStart + 4, y: pad.top + 6, w: fittedW + 6, h: 14, weight: 400 });
          }
          canvasCtx.restore();
        }
      });
    } else if (isMultiSeasonScope && selectedSeasons.length > 1) {
      // Separadores clásicos de temporada en vistas multitemporada si las bandas están desactivadas
      for (let i = 1; i < points.length; i += 1) {
        if (points[i].data.seasonNumber !== points[i - 1].data.seasonNumber) {
          const sepX = (points[i - 1].x + points[i].x) / 2;
          canvasCtx.save();
          canvasCtx.setLineDash([4, 5]);
          canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
          canvasCtx.lineWidth = 1;
          canvasCtx.beginPath();
          canvasCtx.moveTo(sepX, pad.top);
          canvasCtx.lineTo(sepX, plotBottom);
          canvasCtx.stroke();
          canvasCtx.restore();

          canvasCtx.save();
          canvasCtx.fillStyle = 'rgba(238, 242, 248, 0.48)';
          canvasCtx.font = '700 10px system-ui, sans-serif';
          canvasCtx.textAlign = 'left';
          canvasCtx.textBaseline = 'top';
          canvasCtx.fillText(`T${points[i].data.seasonNumber}`, sepX + 5, pad.top + 4);
          hardBoxes.push({ x: sepX + 3, y: pad.top + 2, w: 26, h: 14, weight: 400 });
          canvasCtx.restore();
        }
      }
    }

    // 3. Serie principal: Barras o Área + Línea (Suave o Recta)
    const hasDistinctExtremes = stats.maxScore !== null && stats.minScore !== null && stats.maxScore > stats.minScore;

    if (isBarChart) {
      const barWidth = Math.max(8, Math.min(44, barSlotW * 0.64));
      points.forEach((p) => {
        const score = p.data.score;
        const isMax = prefs.showMax && hasDistinctExtremes && score === stats.maxScore;
        const isMin = prefs.showMin && hasDistinctExtremes && score === stats.minScore;
        const isHovered = p.idx === hoveredPointIndex;
        const inFilter = pointInActiveArc(p.data);
        const segmentColor = hasColoredSegments
          ? (p.data.arcColor || (isMultiSeasonScope ? p.data.seasonColor : ''))
          : '';
        const baseColor = isMax
          ? '#fbbf24'
          : (isMin ? '#f87171' : (segmentColor || model.getScoreHexColor(score)));
        const barH = Math.max(3, plotBottom - p.y);
        const barX = p.x - barWidth / 2;

        canvasCtx.save();
        const grad = canvasCtx.createLinearGradient(0, p.y, 0, plotBottom);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.35)');
        canvasCtx.globalAlpha = !inFilter ? 0.25 : (isHovered ? 1 : 0.86);
        canvasCtx.fillStyle = grad;
        cc.drawTopRoundedRect(canvasCtx, barX, p.y, barWidth, barH, 6);
        canvasCtx.fill();

        canvasCtx.lineWidth = isHovered || isMax || isMin ? 1.8 : 1;
        canvasCtx.strokeStyle = isHovered ? '#ffffff' : baseColor;
        canvasCtx.stroke();
        canvasCtx.restore();

        hardBoxes.push({ x: barX - 3, y: p.y - 6, w: barWidth + 6, h: 14, weight: 800 });
        softBoxes.push({ x: barX - 2, y: p.y, w: barWidth + 4, h: barH, weight: 40 });
      });
    } else if (points.length > 1) {
      // Área degradada bajo la curva
      const areaGrad = canvasCtx.createLinearGradient(0, pad.top, 0, plotBottom);
      areaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      areaGrad.addColorStop(0.55, 'rgba(192, 132, 252, 0.08)');
      areaGrad.addColorStop(1, 'rgba(9, 13, 22, 0)');

      canvasCtx.save();
      canvasCtx.beginPath();
      canvasCtx.moveTo(points[0].x, plotBottom);
      if (prefs.chartType === 'smooth') {
        cc.traceMonotoneCurve(canvasCtx, points, false);
      } else {
        points.forEach((p) => canvasCtx.lineTo(p.x, p.y));
      }
      canvasCtx.lineTo(points[points.length - 1].x, plotBottom);
      canvasCtx.closePath();
      canvasCtx.fillStyle = areaGrad;
      canvasCtx.fill();
      canvasCtx.restore();

      if (hasColoredSegments) {
        // Curva continua recortada por segmento para mantener fluidez sin perder el color del arco/temporada
        segments.forEach((seg) => {
          const { xStart, xEnd } = getSegmentBoundsX(seg);
          const segColor = seg.color || '#94a3b8';
          const isDimmed = Boolean(activeArcFilter && (seg.kind !== 'arc' || seg.id !== activeArcFilter));

          canvasCtx.save();
          canvasCtx.beginPath();
          canvasCtx.rect(xStart, pad.top - 12, Math.max(1, xEnd - xStart), plotH + 24);
          canvasCtx.clip();

          canvasCtx.beginPath();
          if (prefs.chartType === 'smooth') {
            cc.traceMonotoneCurve(canvasCtx, points, true);
          } else {
            canvasCtx.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i += 1) {
              canvasCtx.lineTo(points[i].x, points[i].y);
            }
          }
          canvasCtx.globalAlpha = isDimmed ? 0.3 : 1;
          canvasCtx.shadowColor = cc.hexToRgba(segColor, 0.45);
          canvasCtx.shadowBlur = isDimmed ? 2 : 10;
          canvasCtx.strokeStyle = segColor;
          canvasCtx.lineWidth = 3;
          canvasCtx.lineJoin = 'round';
          canvasCtx.lineCap = 'round';
          canvasCtx.stroke();
          canvasCtx.restore();
        });
      } else {
        // Línea principal clásica con glow sutil
        const lineGrad = canvasCtx.createLinearGradient(pad.left, 0, width - pad.right, 0);
        lineGrad.addColorStop(0, '#f472b6');
        lineGrad.addColorStop(0.5, '#c084fc');
        lineGrad.addColorStop(1, '#38bdf8');

        canvasCtx.save();
        canvasCtx.beginPath();
        if (prefs.chartType === 'smooth') {
          cc.traceMonotoneCurve(canvasCtx, points, true);
        } else {
          canvasCtx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length; i += 1) {
            canvasCtx.lineTo(points[i].x, points[i].y);
          }
        }
        canvasCtx.shadowColor = 'rgba(192, 132, 252, 0.35)';
        canvasCtx.shadowBlur = 10;
        canvasCtx.strokeStyle = lineGrad;
        canvasCtx.lineWidth = 3;
        canvasCtx.lineJoin = 'round';
        canvasCtx.lineCap = 'round';
        canvasCtx.stroke();
        canvasCtx.restore();
      }

      // Muestrear la trayectoria de la curva para preferir zonas limpias al ubicar píldoras
      for (let i = 0; i < points.length - 1; i += 1) {
        const p1 = points[i];
        const p2 = points[i + 1];
        const segSteps = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 16));
        for (let s = 1; s < segSteps; s += 1) {
          const t = s / segSteps;
          const sx = p1.x + (p2.x - p1.x) * t;
          const sy = p1.y + (p2.y - p1.y) * t;
          softBoxes.push({ x: sx - 4, y: sy - 4, w: 8, h: 8, weight: 8 });
        }
      }
    }

    // 4. Media móvil (3 capítulos)
    const movingAvg = stats.analytics && stats.analytics.movingAvg ? stats.analytics.movingAvg : [];
    if (prefs.showMovingAvg && points.length >= 3 && movingAvg.length === points.length) {
      const maPoints = points.map((p, idx) => ({ x: p.x, y: scoreToY(movingAvg[idx]) }));
      canvasCtx.save();
      canvasCtx.beginPath();
      cc.traceMonotoneCurve(canvasCtx, maPoints, true);
      canvasCtx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      canvasCtx.lineWidth = 2;
      canvasCtx.setLineDash([4, 3]);
      canvasCtx.lineJoin = 'round';
      canvasCtx.lineCap = 'round';
      canvasCtx.stroke();
      canvasCtx.restore();
    }

    // 5. Líneas de promedio (si showAverage está activo)
    const pillOverlays = [];
    const drawHorizontalRefLine = (value, labelText, color, labelOnLeft) => {
      if (value === null || value < minY || value > maxY) return;
      const lineY = scoreToY(value);

      canvasCtx.save();
      canvasCtx.setLineDash([6, 6]);
      canvasCtx.strokeStyle = color;
      canvasCtx.lineWidth = 1.6;
      canvasCtx.beginPath();
      canvasCtx.moveTo(pad.left, lineY);
      canvasCtx.lineTo(width - pad.right, lineY);
      canvasCtx.stroke();
      canvasCtx.restore();

      pillOverlays.push({ y: lineY, labelText, color, labelOnLeft });
    };

    const chartSectionAvgLabel = labels ? labels.chartSectionAvg : 'Prom. Temp';
    const chartEntityAvgLabel = labels ? labels.chartEntityAvg : 'Prom. Serie';
    const wholeScopeLabel = labels ? labels.wholeLabel : 'Toda la serie';
    const unitPerLabel = labels ? labels.unitPer : '/cap';

    if (prefs.showAverage) {
      if (isSeasonsScope) {
        if (isSingleSelectedSeason) {
          const singleAvg = stats.selectionAvg !== undefined ? stats.selectionAvg : stats.seasonAvg;
          if (singleAvg !== null) {
            drawHorizontalRefLine(singleAvg, `${chartSectionAvgLabel}: ${singleAvg.toFixed(2)}`, '#38bdf8', false);
          }
          if (stats.seriesAvg !== null && series.seasons.length > 1) {
            const placeLeft = singleAvg !== null && Math.abs(stats.seriesAvg - singleAvg) < (ySpan * 0.14);
            drawHorizontalRefLine(stats.seriesAvg, `${chartEntityAvgLabel}: ${stats.seriesAvg.toFixed(2)}`, '#c084fc', placeLeft);
          }
        } else {
          const selAvg = stats.selectionAvg !== undefined ? stats.selectionAvg : stats.seriesAvg;
          if (selAvg !== null) {
            const allSelected = selectedSeasons.length >= series.seasons.length;
            drawHorizontalRefLine(selAvg, `${allSelected ? chartEntityAvgLabel : 'Prom. Selección'}: ${selAvg.toFixed(2)}`, '#c084fc', false);
          }
        }
      } else {
        const showSeasonAvgLine = stats.seasonAvg !== null && !isSeriesScope;
        const showSeriesAvgLine = stats.seriesAvg !== null && (isSeriesScope || series.seasons.length > 1);

        if (showSeasonAvgLine) {
          drawHorizontalRefLine(stats.seasonAvg, `${chartSectionAvgLabel}: ${stats.seasonAvg.toFixed(2)}`, '#38bdf8', false);
        }
        if (showSeriesAvgLine) {
          const placeLeft = showSeasonAvgLine && Math.abs(stats.seriesAvg - stats.seasonAvg) < (ySpan * 0.14);
          drawHorizontalRefLine(stats.seriesAvg, `${chartEntityAvgLabel}: ${stats.seriesAvg.toFixed(2)}`, '#c084fc', placeLeft);
        }
      }
    }

    // 6. Línea de tendencia lineal (regresión por mínimos cuadrados)
    const trend = stats.analytics ? stats.analytics.trend : null;
    if (prefs.showTrend && trend && points.length >= 2) {
      const x1 = points[0].x;
      const y1 = scoreToY(Math.min(maxY, Math.max(minY, trend.startY)));
      const x2 = points[points.length - 1].x;
      const y2 = scoreToY(Math.min(maxY, Math.max(minY, trend.endY)));

      const trendColor = trend.direction === 'up'
        ? '#34d399'
        : (trend.direction === 'down' ? '#fb7185' : '#94a3b8');

      canvasCtx.save();
      canvasCtx.setLineDash([9, 5]);
      canvasCtx.strokeStyle = trendColor;
      canvasCtx.lineWidth = 2.2;
      canvasCtx.beginPath();
      canvasCtx.moveTo(x1, y1);
      canvasCtx.lineTo(x2, y2);
      canvasCtx.stroke();
      canvasCtx.setLineDash([]);

      // Punta de flecha sutil al final de la tendencia
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const arrowLen = 8;
      canvasCtx.fillStyle = trendColor;
      canvasCtx.beginPath();
      canvasCtx.moveTo(x2, y2);
      canvasCtx.lineTo(x2 - arrowLen * Math.cos(angle - Math.PI / 6), y2 - arrowLen * Math.sin(angle - Math.PI / 6));
      canvasCtx.lineTo(x2 - arrowLen * Math.cos(angle + Math.PI / 6), y2 - arrowLen * Math.sin(angle + Math.PI / 6));
      canvasCtx.closePath();
      canvasCtx.fill();
      canvasCtx.restore();

      const arrowSym = trend.direction === 'up' ? '↗' : (trend.direction === 'down' ? '↘' : '→');
      const slopeSign = trend.slope >= 0 ? '+' : '';
      pillOverlays.push({
        y: y2,
        labelText: `${arrowSym} Tend. ${slopeSign}${trend.slope.toFixed(2)}${unitPerLabel}`,
        color: trendColor,
        labelOnLeft: false
      });
    }

    // 7. Crosshair interactivo en hover
    if (hoveredPointIndex >= 0 && points[hoveredPointIndex]) {
      const hp = points[hoveredPointIndex];
      canvasCtx.save();
      canvasCtx.setLineDash([3, 4]);
      canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      canvasCtx.lineWidth = 1;

      canvasCtx.beginPath();
      canvasCtx.moveTo(hp.x, pad.top);
      canvasCtx.lineTo(hp.x, plotBottom);
      canvasCtx.stroke();

      canvasCtx.beginPath();
      canvasCtx.moveTo(pad.left, hp.y);
      canvasCtx.lineTo(hp.x, hp.y);
      canvasCtx.stroke();
      canvasCtx.restore();

      const valText = model.formatScore(hp.data.score);
      canvasCtx.save();
      canvasCtx.font = '700 10px system-ui, sans-serif';
      const pillW = Math.max(30, canvasCtx.measureText(valText).width + 10);
      const pillH = 18;
      const pillX = Math.max(2, pad.left - pillW - 4);
      const pillY = Math.max(pad.top - 8, Math.min(plotBottom - pillH + 6, hp.y - pillH / 2));

      canvasCtx.fillStyle = model.getScoreHexColor(hp.data.score);
      cc.drawRoundedRect(canvasCtx, pillX, pillY, pillW, pillH, 5);
      canvasCtx.fill();

      canvasCtx.fillStyle = '#090d16';
      canvasCtx.textAlign = 'center';
      canvasCtx.textBaseline = 'middle';
      canvasCtx.fillText(valText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
      canvasCtx.restore();
    }

    // 8. Etiquetas del eje X espaciadas según ancho disponible
    const maxLabels = isAspectsMode
      ? Math.max(2, Math.floor(plotW / 72))
      : Math.max(2, Math.floor(plotW / 62));
    const step = isAspectsMode && points.length <= maxLabels
      ? 1
      : Math.max(1, Math.ceil(points.length / maxLabels));
    canvasCtx.save();
    canvasCtx.font = '600 11px system-ui, sans-serif';
    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'top';

    const secPrefix = labels ? labels.sectionPrefix : 'T';
    const unitPrefix = labels ? labels.unitShortPrefix : 'C';
    const unitShort = labels ? labels.unitShort : 'Cap';

    points.forEach((p, idx) => {
      if (idx % step === 0 || idx === points.length - 1) {
        let xLabel;
        if (isAspectsMode) {
          const rawAspect = p.data.title && p.data.title.trim()
            ? p.data.title.trim()
            : `Asp ${p.data.number}`;
          const maxAspectW = Math.max(46, Math.floor((plotW / Math.max(1, Math.min(points.length, maxLabels))) - 8));
          xLabel = cc.fitCanvasText(canvasCtx, rawAspect, maxAspectW);
        } else {
          const displayEpNum = isMultiSeasonScope && Number.isFinite(p.data.seriesNumber)
            ? p.data.seriesNumber
            : p.data.number;
          xLabel = prefs.showSeasonPrefix
            ? `${secPrefix}${p.data.seasonNumber}·${unitPrefix}${p.data.number}`
            : `${unitShort} ${displayEpNum}`;
        }
        canvasCtx.fillStyle = idx === hoveredPointIndex
          ? '#ffffff'
          : 'rgba(238, 242, 248, 0.55)';
        canvasCtx.fillText(xLabel, p.x, plotBottom + 12);
      }
    });
    canvasCtx.restore();

    // 9. Puntos, valores y etiquetas de Máximos / Mínimos
    let maxTagsDrawn = 0;
    let minTagsDrawn = 0;
    const canDrawAllValues = prefs.showValues && (points.length <= 28 || plotW / points.length >= 26);

    points.forEach((p) => {
      const score = p.data.score;
      const isMax = prefs.showMax && hasDistinctExtremes && score === stats.maxScore;
      const isMin = prefs.showMin && hasDistinctExtremes && score === stats.minScore;
      const isHovered = p.idx === hoveredPointIndex;
      const inFilter = pointInActiveArc(p.data);
      const segPointColor = hasColoredSegments
        ? (p.data.arcColor || (isMultiSeasonScope ? p.data.seasonColor : ''))
        : '';

      if (!isBarChart) {
        canvasCtx.save();
        if (!inFilter) {
          canvasCtx.globalAlpha = 0.26;
        }
        if (isHovered) {
          canvasCtx.beginPath();
          canvasCtx.arc(p.x, p.y, 13, 0, Math.PI * 2);
          canvasCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          canvasCtx.fill();
        }

        if (isMax) {
          canvasCtx.beginPath();
          canvasCtx.arc(p.x, p.y, 11, 0, Math.PI * 2);
          canvasCtx.fillStyle = 'rgba(251, 191, 36, 0.22)';
          canvasCtx.fill();
          canvasCtx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          canvasCtx.lineWidth = 1.6;
          canvasCtx.stroke();
        } else if (isMin) {
          canvasCtx.beginPath();
          canvasCtx.arc(p.x, p.y, 11, 0, Math.PI * 2);
          canvasCtx.fillStyle = 'rgba(248, 113, 113, 0.22)';
          canvasCtx.fill();
          canvasCtx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
          canvasCtx.lineWidth = 1.6;
          canvasCtx.stroke();
        }

        const radius = isMax || isMin ? 6.2 : (isHovered ? 6 : 4.2);
        canvasCtx.beginPath();
        canvasCtx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        canvasCtx.fillStyle = isMax
          ? '#fbbf24'
          : (isMin ? '#f87171' : (segPointColor || model.getScoreHexColor(score)));
        canvasCtx.fill();
        canvasCtx.strokeStyle = '#090d16';
        canvasCtx.lineWidth = 2;
        canvasCtx.stroke();
        canvasCtx.restore();

        const pointR = (isMax || isMin) ? 13 : 9;
        hardBoxes.push({ x: p.x - pointR, y: p.y - pointR, w: pointR * 2, h: pointR * 2, weight: 850 });
      }

      // Etiquetas destacadas de máximo / mínimo
      let tagDrawn = false;
      let tagRect = null;
      if (isMax && maxTagsDrawn < 2 && inFilter) {
        maxTagsDrawn += 1;
        tagDrawn = true;
        tagRect = cc.drawPointTag(canvasCtx, p.x, p.y, `★ MÁX ${model.formatScore(score)}`, '#fbbf24', true, width);
      } else if (isMin && minTagsDrawn < 2 && inFilter) {
        minTagsDrawn += 1;
        tagDrawn = true;
        const placeAbove = isBarChart || score < minY + ySpan * 0.22;
        tagRect = cc.drawPointTag(canvasCtx, p.x, p.y, `▼ MÍN ${model.formatScore(score)}`, '#f87171', placeAbove, width);
      } else if (points.length === 1) {
        tagDrawn = true;
        tagRect = cc.drawPointTag(canvasCtx, p.x, p.y, `${model.formatScore(score)} / 10`, '#38bdf8', true, width);
      }

      if (tagRect) {
        hardBoxes.push({ x: tagRect.x - 2, y: tagRect.y - 2, w: tagRect.w + 4, h: tagRect.h + 4, weight: 1000 });
      }

      // Valores numéricos por punto si el toggle está activado
      if (canDrawAllValues && !tagDrawn && inFilter) {
        const valText = model.formatScore(score);
        canvasCtx.save();
        canvasCtx.font = '700 10px system-ui, sans-serif';
        canvasCtx.textAlign = 'center';
        canvasCtx.textBaseline = 'bottom';
        canvasCtx.fillStyle = isHovered ? '#ffffff' : 'rgba(238, 242, 248, 0.82)';
        const labelY = Math.max(pad.top + 10, p.y - (isBarChart ? 6 : 10));
        canvasCtx.fillText(valText, p.x, labelY);
        const valW = canvasCtx.measureText(valText).width;
        hardBoxes.push({ x: p.x - valW / 2 - 4, y: labelY - 13, w: valW + 8, h: 15, weight: 1000 });
        canvasCtx.restore();
      }
    });

    // 10. Píldoras de promedio y tendencia sin tapar puntuaciones ni etiquetas visibles
    const pillBounds = {
      minX: pad.left + 4,
      maxX: width - pad.right - 4,
      minY: Math.max(6, pad.top - 38),
      maxY: plotBottom - 2
    };

    pillOverlays.forEach(({ y, labelText, color, labelOnLeft }) => {
      canvasCtx.save();
      canvasCtx.font = '700 11px system-ui, sans-serif';
      const textWidth = canvasCtx.measureText(labelText).width;
      const pillW = textWidth + 14;
      const pillH = 20;

      const placed = cc.placeOverlayPill({
        pillW,
        pillH,
        targetY: y,
        preferLeft: labelOnLeft,
        bounds: pillBounds,
        hardBoxes,
        softBoxes
      });

      hardBoxes.push({
        x: placed.x - 3,
        y: placed.y - 3,
        w: pillW + 6,
        h: pillH + 6,
        weight: 1500
      });

      canvasCtx.fillStyle = 'rgba(9, 13, 22, 0.94)';
      canvasCtx.strokeStyle = color;
      canvasCtx.lineWidth = 1;
      cc.drawRoundedRect(canvasCtx, placed.x, placed.y, pillW, pillH, 6);
      canvasCtx.fill();
      canvasCtx.stroke();

      canvasCtx.fillStyle = color;
      canvasCtx.textAlign = 'left';
      canvasCtx.textBaseline = 'middle';
      canvasCtx.fillText(labelText, placed.x + 7, placed.y + pillH / 2 + 0.5);
      canvasCtx.restore();
    });

    return points;
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.chartCore = {
    drawChartCore
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.SeriesTracker.chartCore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
