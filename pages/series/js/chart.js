/**
 * Renderizado profesional del gráfico interactivo en <canvas>, crosshair,
 * capas analíticas (máximos, mínimos, promedios, tendencia, media móvil),
 * modos de visualización (curva suave, recta, barras), escala Y y exportación PNG.
 */
(function (global) {
  const model = global.SeriesTracker.model;

  /**
   * Convierte un color hexadecimal #rrggbb a rgba(...) con la opacidad dada.
   */
  function hexToRgba(hex, alpha = 1) {
    if (typeof hex !== 'string') return `rgba(56, 189, 248, ${alpha})`;
    const clean = hex.trim().replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return `rgba(56, 189, 248, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /**
   * Ajusta un texto para que quepa dentro del ancho máximo disponible en canvas.
   */
  function fitCanvasText(canvasCtx, text, maxWidth) {
    const clean = String(text || '').trim();
    if (!clean || maxWidth <= 12) return '';
    if (canvasCtx.measureText(clean).width <= maxWidth) return clean;
    let len = clean.length;
    while (len > 1 && canvasCtx.measureText(`${clean.slice(0, len)}…`).width > maxWidth) {
      len -= 1;
    }
    return len > 1 ? `${clean.slice(0, len)}…` : '';
  }

  /**
   * Dibuja un rectángulo redondeado en el contexto 2D del canvas.
   */
  function drawRoundedRect(canvasCtx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    canvasCtx.beginPath();
    canvasCtx.moveTo(x + radius, y);
    canvasCtx.arcTo(x + w, y, x + w, y + h, radius);
    canvasCtx.arcTo(x + w, y + h, x, y + h, radius);
    canvasCtx.arcTo(x, y + h, x, y, radius);
    canvasCtx.arcTo(x, y, x + w, y, radius);
    canvasCtx.closePath();
  }

  /**
   * Dibuja un rectángulo con solo las esquinas superiores redondeadas (para barras).
   */
  function drawTopRoundedRect(canvasCtx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h);
    canvasCtx.beginPath();
    canvasCtx.moveTo(x, y + h);
    canvasCtx.lineTo(x, y + radius);
    canvasCtx.quadraticCurveTo(x, y, x + radius, y);
    canvasCtx.lineTo(x + w - radius, y);
    canvasCtx.quadraticCurveTo(x + w, y, x + w, y + radius);
    canvasCtx.lineTo(x + w, y + h);
    canvasCtx.closePath();
  }

  /**
   * Dibuja una insignia flotante junto a un punto destacado del gráfico.
   */
  function drawPointTag(canvasCtx, x, y, text, color, above, canvasWidth) {
    canvasCtx.font = '800 10px system-ui, -apple-system, sans-serif';
    const textW = canvasCtx.measureText(text).width;
    const tagW = textW + 14;
    const tagH = 20;
    const tagX = Math.max(8, Math.min(canvasWidth - tagW - 8, x - tagW / 2));
    const tagY = above ? Math.max(6, y - 34) : y + 15;

    canvasCtx.save();
    canvasCtx.fillStyle = 'rgba(9, 13, 22, 0.94)';
    canvasCtx.strokeStyle = color;
    canvasCtx.lineWidth = 1.1;
    drawRoundedRect(canvasCtx, tagX, tagY, tagW, tagH, 6);
    canvasCtx.fill();
    canvasCtx.stroke();

    canvasCtx.fillStyle = color;
    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'middle';
    canvasCtx.fillText(text, tagX + tagW / 2, tagY + tagH / 2 + 0.5);
    canvasCtx.restore();
  }

  /**
   * Calcula los límites y marcas (ticks) del eje Y según el modo ('fixed' o 'auto').
   */
  function computeYAxisBounds(data, yScaleMode) {
    if (yScaleMode !== 'auto' || !data || data.length === 0) {
      return {
        minY: 0,
        maxY: 10,
        ticks: [0, 2, 4, 6, 8, 10],
        subTicks: [1, 3, 5, 7, 9]
      };
    }

    const scores = data.map((d) => d.score);
    const rawMin = Math.min(...scores);
    const rawMax = Math.max(...scores);
    const span = rawMax - rawMin;

    let minY;
    let maxY;
    if (span < 0.8) {
      minY = Math.max(0, Math.floor((rawMin - 1) * 2) / 2);
      maxY = Math.min(10, Math.ceil((rawMax + 1) * 2) / 2);
    } else {
      const margin = Math.max(0.5, span * 0.18);
      minY = Math.max(0, Math.floor((rawMin - margin) * 2) / 2);
      maxY = Math.min(10, Math.ceil((rawMax + margin) * 2) / 2);
    }

    if (maxY - minY < 1.5) {
      minY = Math.max(0, minY - 0.5);
      maxY = Math.min(10, maxY + 0.5);
    }

    const range = maxY - minY;
    const step = range <= 2.5 ? 0.5 : (range <= 6 ? 1 : 2);
    const ticks = [];
    for (let v = minY; v <= maxY + 0.001; v += step) {
      ticks.push(Math.round(v * 100) / 100);
    }
    if (ticks[ticks.length - 1] < maxY - 0.01) {
      ticks.push(maxY);
    }

    return { minY, maxY, ticks, subTicks: [] };
  }

  /**
   * Traza una curva cúbica monotónica (sin overshoot) entre puntos ordenados en X.
   */
  function traceMonotoneCurve(canvasCtx, pts, moveToFirst = true) {
    const n = pts.length;
    if (n === 0) return;
    if (moveToFirst) {
      canvasCtx.moveTo(pts[0].x, pts[0].y);
    } else {
      canvasCtx.lineTo(pts[0].x, pts[0].y);
    }
    if (n === 1) return;
    if (n === 2) {
      canvasCtx.lineTo(pts[1].x, pts[1].y);
      return;
    }

    // Pendientes secantes
    const dx = [];
    const dy = [];
    const m = [];
    for (let i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1].x - pts[i].x;
      dy[i] = pts[i + 1].y - pts[i].y;
      m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
    }

    // Tangentes iniciales
    const t = new Array(n);
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) {
        t[i] = 0;
      } else {
        t[i] = (m[i - 1] + m[i]) / 2;
      }
    }

    // Ajuste Fritsch-Carlson para garantizar monotonicidad estricta
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) {
        t[i] = 0;
        t[i + 1] = 0;
      } else {
        const alpha = t[i] / m[i];
        const beta = t[i + 1] / m[i];
        const sumSq = alpha * alpha + beta * beta;
        if (sumSq > 9) {
          const tau = 3 / Math.sqrt(sumSq);
          t[i] = tau * alpha * m[i];
          t[i + 1] = tau * beta * m[i];
        }
      }
    }

    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      const cp1x = pts[i].x + h;
      const cp1y = pts[i].y + t[i] * h;
      const cp2x = pts[i + 1].x - h;
      const cp2y = pts[i + 1].y - t[i + 1] * h;
      canvasCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, pts[i + 1].x, pts[i + 1].y);
    }
  }

  /**
   * Dibuja el núcleo del gráfico en cualquier canvasCtx/dimensión (usado en pantalla y exportación PNG).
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
    const isSeriesScope = chartScope === 'series';
    const isBarChart = prefs.chartType === 'bar';
    const pad = padOverride || { top: 44, right: 28, bottom: 44, left: 46 };
    const plotW = Math.max(80, width - pad.left - pad.right);
    const plotH = Math.max(80, height - pad.top - pad.bottom);
    const plotBottom = pad.top + plotH;

    const { minY, maxY, ticks, subTicks } = computeYAxisBounds(data, prefs.yScaleMode);
    const ySpan = Math.max(0.01, maxY - minY);
    const scoreToY = (score) => pad.top + ((maxY - score) / ySpan) * plotH;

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
          bandGrad.addColorStop(0, hexToRgba(seg.color, alphaTop));
          bandGrad.addColorStop(1, hexToRgba(seg.color, alphaBot));

          canvasCtx.save();
          canvasCtx.fillStyle = bandGrad;
          canvasCtx.fillRect(xStart, pad.top, segW, plotH);

          // Franja superior de color identificativa del segmento
          canvasCtx.fillStyle = hexToRgba(seg.color, isDimmed ? 0.22 : 0.88);
          canvasCtx.fillRect(xStart, pad.top, segW, 3);
          canvasCtx.restore();
        }

        if (seg.startIdx > 0) {
          canvasCtx.save();
          canvasCtx.setLineDash([4, 5]);
          canvasCtx.strokeStyle = seg.color ? hexToRgba(seg.color, 0.36) : 'rgba(255, 255, 255, 0.16)';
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
          canvasCtx.fillStyle = hexToRgba(seg.color, isDimmed ? 0.45 : 0.94);
          const fullLabel = `${seg.name} · ${seg.avgScore.toFixed(2)}`;
          const fitted = canvasCtx.measureText(fullLabel).width <= segW - 12
            ? fullLabel
            : fitCanvasText(canvasCtx, seg.name, segW - 12);
          if (fitted) {
            canvasCtx.fillText(fitted, xStart + 6, pad.top + 8);
          }
          canvasCtx.restore();
        }
      });
    } else if (isSeriesScope && series.seasons.length > 1) {
      // Separadores clásicos de temporada en vista "Toda la Serie" si las bandas están desactivadas
      for (let i = 1; i < points.length; i++) {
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
          ? (p.data.arcColor || (isSeriesScope ? p.data.seasonColor : ''))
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
        drawTopRoundedRect(canvasCtx, barX, p.y, barWidth, barH, 6);
        canvasCtx.fill();

        canvasCtx.lineWidth = isHovered || isMax || isMin ? 1.8 : 1;
        canvasCtx.strokeStyle = isHovered ? '#ffffff' : baseColor;
        canvasCtx.stroke();
        canvasCtx.restore();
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
        traceMonotoneCurve(canvasCtx, points, false);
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
            traceMonotoneCurve(canvasCtx, points, true);
          } else {
            canvasCtx.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) {
              canvasCtx.lineTo(points[i].x, points[i].y);
            }
          }
          canvasCtx.globalAlpha = isDimmed ? 0.3 : 1;
          canvasCtx.shadowColor = hexToRgba(segColor, 0.45);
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
          traceMonotoneCurve(canvasCtx, points, true);
        } else {
          canvasCtx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length; i++) {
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
    }

    // 4. Media móvil (3 capítulos)
    const movingAvg = stats.analytics && stats.analytics.movingAvg ? stats.analytics.movingAvg : [];
    if (prefs.showMovingAvg && points.length >= 3 && movingAvg.length === points.length) {
      const maPoints = points.map((p, idx) => ({ x: p.x, y: scoreToY(movingAvg[idx]) }));
      canvasCtx.save();
      canvasCtx.beginPath();
      traceMonotoneCurve(canvasCtx, maPoints, true);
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

    if (prefs.showAverage) {
      const showSeasonAvgLine = stats.seasonAvg !== null && !isSeriesScope;
      const showSeriesAvgLine = stats.seriesAvg !== null && (isSeriesScope || series.seasons.length > 1);

      if (showSeasonAvgLine) {
        drawHorizontalRefLine(stats.seasonAvg, `Prom. Temp: ${stats.seasonAvg.toFixed(2)}`, '#38bdf8', false);
      }
      if (showSeriesAvgLine) {
        const placeLeft = showSeasonAvgLine && Math.abs(stats.seriesAvg - stats.seasonAvg) < (ySpan * 0.14);
        drawHorizontalRefLine(stats.seriesAvg, `Prom. Serie: ${stats.seriesAvg.toFixed(2)}`, '#c084fc', placeLeft);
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
        labelText: `${arrowSym} Tend. ${slopeSign}${trend.slope.toFixed(2)}/cap`,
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

      // Guía vertical
      canvasCtx.beginPath();
      canvasCtx.moveTo(hp.x, pad.top);
      canvasCtx.lineTo(hp.x, plotBottom);
      canvasCtx.stroke();

      // Guía horizontal hasta el eje Y
      canvasCtx.beginPath();
      canvasCtx.moveTo(pad.left, hp.y);
      canvasCtx.lineTo(hp.x, hp.y);
      canvasCtx.stroke();
      canvasCtx.restore();

      // Etiqueta de valor exacto sobre el eje Y
      const valText = model.formatScore(hp.data.score);
      canvasCtx.save();
      canvasCtx.font = '700 10px system-ui, sans-serif';
      const pillW = Math.max(30, canvasCtx.measureText(valText).width + 10);
      const pillH = 18;
      const pillX = Math.max(2, pad.left - pillW - 4);
      const pillY = Math.max(pad.top - 8, Math.min(plotBottom - pillH + 6, hp.y - pillH / 2));

      canvasCtx.fillStyle = model.getScoreHexColor(hp.data.score);
      drawRoundedRect(canvasCtx, pillX, pillY, pillW, pillH, 5);
      canvasCtx.fill();

      canvasCtx.fillStyle = '#090d16';
      canvasCtx.textAlign = 'center';
      canvasCtx.textBaseline = 'middle';
      canvasCtx.fillText(valText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
      canvasCtx.restore();
    }

    // 8. Etiquetas del eje X espaciadas según ancho disponible
    const maxLabels = Math.max(2, Math.floor(plotW / 62));
    const step = Math.max(1, Math.ceil(points.length / maxLabels));
    canvasCtx.save();
    canvasCtx.font = '600 11px system-ui, sans-serif';
    canvasCtx.textAlign = 'center';
    canvasCtx.textBaseline = 'top';

    points.forEach((p, idx) => {
      if (idx % step === 0 || idx === points.length - 1) {
        const xLabel = isSeriesScope
          ? `T${p.data.seasonNumber}·C${p.data.number}`
          : `Cap ${p.data.number}`;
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
        ? (p.data.arcColor || (isSeriesScope ? p.data.seasonColor : ''))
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
      }

      // Etiquetas destacadas de máximo / mínimo
      let tagDrawn = false;
      if (isMax && maxTagsDrawn < 2 && inFilter) {
        maxTagsDrawn += 1;
        tagDrawn = true;
        drawPointTag(canvasCtx, p.x, p.y, `★ MÁX ${model.formatScore(score)}`, '#fbbf24', true, width);
      } else if (isMin && minTagsDrawn < 2 && inFilter) {
        minTagsDrawn += 1;
        tagDrawn = true;
        const placeAbove = isBarChart || score < minY + ySpan * 0.22;
        drawPointTag(canvasCtx, p.x, p.y, `▼ MÍN ${model.formatScore(score)}`, '#f87171', placeAbove, width);
      } else if (points.length === 1) {
        tagDrawn = true;
        drawPointTag(canvasCtx, p.x, p.y, `${model.formatScore(score)} / 10`, '#38bdf8', true, width);
      }

      // Valores numéricos por punto si el toggle está activado
      if (canDrawAllValues && !tagDrawn && inFilter) {
        canvasCtx.save();
        canvasCtx.font = '700 10px system-ui, sans-serif';
        canvasCtx.textAlign = 'center';
        canvasCtx.textBaseline = 'bottom';
        canvasCtx.fillStyle = isHovered ? '#ffffff' : 'rgba(238, 242, 248, 0.82)';
        const labelY = Math.max(pad.top + 10, p.y - (isBarChart ? 6 : 10));
        canvasCtx.fillText(model.formatScore(score), p.x, labelY);
        canvasCtx.restore();
      }
    });

    // 10. Píldoras de promedio y tendencia (evitando solapamientos verticales)
    const placedRightYs = [];
    const placedLeftYs = [];

    pillOverlays.forEach(({ y, labelText, color, labelOnLeft }) => {
      canvasCtx.save();
      canvasCtx.font = '700 11px system-ui, sans-serif';
      const textWidth = canvasCtx.measureText(labelText).width;
      const pillW = textWidth + 14;
      const pillH = 20;
      const pillX = labelOnLeft ? pad.left + 8 : width - pad.right - pillW - 4;
      let pillY = Math.max(6, Math.min(plotBottom - pillH - 2, y - pillH - 4));

      const bucket = labelOnLeft ? placedLeftYs : placedRightYs;
      for (let attempt = 0; attempt < 5; attempt++) {
        const collides = bucket.some((usedY) => Math.abs(usedY - pillY) < pillH + 3);
        if (!collides) break;
        pillY = pillY + pillH + 4 <= plotBottom - pillH
          ? pillY + pillH + 4
          : Math.max(6, pillY - pillH - 4);
      }
      bucket.push(pillY);

      canvasCtx.fillStyle = 'rgba(9, 13, 22, 0.94)';
      canvasCtx.strokeStyle = color;
      canvasCtx.lineWidth = 1;
      drawRoundedRect(canvasCtx, pillX, pillY, pillW, pillH, 6);
      canvasCtx.fill();
      canvasCtx.stroke();

      canvasCtx.fillStyle = color;
      canvasCtx.textAlign = 'left';
      canvasCtx.textBaseline = 'middle';
      canvasCtx.fillText(labelText, pillX + 7, pillY + pillH / 2 + 0.5);
      canvasCtx.restore();
    });

    return points;
  }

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
      compareItems,
      alignMode,
      prefs,
      hoverState,
      padOverride
    } = options;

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

    const boundsData = allScores.map((score) => ({ score }));
    const { minY, maxY, ticks, subTicks } = computeYAxisBounds(boundsData, prefs.yScaleMode);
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
        drawTopRoundedRect(canvasCtx, barX, avgY, barW, barH, 8);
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
        canvasCtx.fillText(fitCanvasText(canvasCtx, item.label, Math.max(60, slotW - 10)), cx, plotBottom + 10);

        canvasCtx.font = '600 10px system-ui, -apple-system, sans-serif';
        canvasCtx.fillStyle = 'rgba(238, 242, 248, 0.5)';
        canvasCtx.fillText(`${item.ratedCount}/${item.totalEpisodes} caps`, cx, plotBottom + 26);
        canvasCtx.restore();

        bars.push({ idx, x: cx, y: avgY, barW, item });
      });

      return { mode: 'bar', pad, plotBottom, items: compareItems, columns: [], points: [], bars };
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
        xTicks.push({ x: xAt(i), label: `Cap ${i + 1}`, colKey: i });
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
        traceMonotoneCurve(canvasCtx, pts, true);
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
      bars: []
    };
  }

  /**
   * Resuelve el elemento o columna bajo el puntero en el modo Comparar Temporadas/Arcos.
   */
  function resolveInternalCompareHover(hitData, px, py) {
    if (!hitData || !hitData.items || hitData.items.length === 0) return null;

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
      headerLabel: `Capítulo ${closestCol.colKey + 1}`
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

    let html = '';
    if (hitData.mode === 'bar' && hoverState.bar) {
      const { item } = hoverState.bar;
      html = `
        <div class="tooltip-head">
          <span style="color:${item.color}">${model.escapeHtml(item.label)}</span>
          <span class="tooltip-score" style="color:${item.color}">${item.avgScore.toFixed(2)} / 10</span>
        </div>
        <div class="tooltip-diff">${item.ratedCount} / ${item.totalEpisodes} capítulos puntuados</div>
        <div class="tooltip-diff">Máx: ${model.formatScore(item.maxScore)} · Mín: ${model.formatScore(item.minScore)}</div>
      `;
    } else if (hoverState.activePoints && hoverState.activePoints.length > 0) {
      const sorted = [...hoverState.activePoints].sort((a, b) => b.score - a.score);
      const rowsHtml = sorted.map((pt) => `
        <div class="compare-tooltip-row">
          <span class="compare-tooltip-series">
            <i class="compare-tooltip-dot" style="background:${pt.color}"></i>
            <span>${model.escapeHtml(pt.item.label)}</span>
            <small>Cap ${pt.meta.number}</small>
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
      const { items } = getVisibleInternalCompareItems(appCtx, stats, series, season);
      if (items.length === 0) {
        appCtx.internalCompareHitData = null;
        el.chartEmpty.hidden = false;
        el.chartTooltip.hidden = true;
        return;
      }
      el.chartEmpty.hidden = true;
      appCtx.internalCompareHitData = drawInternalCompareCore(canvasCtx, {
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

    appCtx.chartPoints = drawChartCore(canvasCtx, {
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
      ? getVisibleInternalCompareItems(appCtx, stats, series, season)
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

    // Fondo degradado oscuro profesional
    const bgGrad = c.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.5, '#0f1628');
    bgGrad.addColorStop(1, '#0b1020');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    // Acentos radiales sutiles
    const glow1 = c.createRadialGradient(180, 60, 10, 180, 60, 380);
    glow1.addColorStop(0, 'rgba(244, 114, 182, 0.16)');
    glow1.addColorStop(1, 'rgba(244, 114, 182, 0)');
    c.fillStyle = glow1;
    c.fillRect(0, 0, width, height);

    const glow2 = c.createRadialGradient(width - 180, 80, 10, width - 180, 80, 380);
    glow2.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    glow2.addColorStop(1, 'rgba(56, 189, 248, 0)');
    c.fillStyle = glow2;
    c.fillRect(0, 0, width, height);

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
    drawRoundedRect(c, 36, 112, width - 72, height - 148, 18);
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

      drawInternalCompareCore(c, {
        width,
        height,
        compareItems: compareResolved.items,
        alignMode: appCtx.compareInternalAlign || 'episode',
        prefs,
        hoverState: null,
        padOverride: { top: 162, right: 68, bottom: 78, left: 88 }
      });
    } else {
      drawChartCore(c, {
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
    drawRoundedRect,
    drawPointTag,
    renderChart,
    exportChartPng,
    showChartTooltip,
    findClosestChartPoint,
    resolveInternalCompareHover,
    showInternalCompareTooltip,
    getVisibleInternalCompareItems
  };
})(window);
