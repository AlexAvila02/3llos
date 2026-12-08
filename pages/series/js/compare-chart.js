/**
 * Renderizado del gráfico multi-serie en <canvas> para el comparador de Series Tracker.
 * Soporta comparación capítulo a capítulo, por progreso porcentual, por temporada y barras de promedio,
 * además de escala Y configurable, crosshair, tooltip multi-serie y exportación PNG.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const chartMod = global.SeriesTracker.chart;

  /**
   * Dibuja un rectángulo redondeado reutilizando el helper de chart.js si está cargado.
   */
  function drawRoundedRect(c, x, y, w, h, r) {
    if (chartMod && typeof chartMod.drawRoundedRect === 'function') {
      chartMod.drawRoundedRect(c, x, y, w, h, r);
      return;
    }
    const radius = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.arcTo(x + w, y, x + w, y + h, radius);
    c.arcTo(x + w, y + h, x, y + h, radius);
    c.arcTo(x, y + h, x, y, radius);
    c.arcTo(x, y, x + w, y, radius);
    c.closePath();
  }

  /**
   * Dibuja un rectángulo con solo las esquinas superiores redondeadas (barras).
   */
  function drawTopRoundedRect(c, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h);
    c.beginPath();
    c.moveTo(x, y + h);
    c.lineTo(x, y + radius);
    c.quadraticCurveTo(x, y, x + radius, y);
    c.lineTo(x + w - radius, y);
    c.quadraticCurveTo(x + w, y, x + w, y + radius);
    c.lineTo(x + w, y + h);
    c.closePath();
  }

  /**
   * Traza una curva cúbica monotónica (sin overshoot) entre puntos ordenados en X.
   */
  function traceMonotoneCurve(c, pts) {
    const n = pts.length;
    if (n === 0) return;
    c.moveTo(pts[0].x, pts[0].y);
    if (n === 1) return;
    if (n === 2) {
      c.lineTo(pts[1].x, pts[1].y);
      return;
    }

    const dx = [];
    const dy = [];
    const m = [];
    for (let i = 0; i < n - 1; i += 1) {
      dx[i] = pts[i + 1].x - pts[i].x;
      dy[i] = pts[i + 1].y - pts[i].y;
      m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
    }

    const t = new Array(n);
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
      t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    }

    for (let i = 0; i < n - 1; i += 1) {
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

    for (let i = 0; i < n - 1; i += 1) {
      const h = dx[i] / 3;
      c.bezierCurveTo(
        pts[i].x + h,
        pts[i].y + t[i] * h,
        pts[i + 1].x - h,
        pts[i + 1].y - t[i + 1] * h,
        pts[i + 1].x,
        pts[i + 1].y
      );
    }
  }

  /**
   * Calcula límites y marcas del eje Y para los valores visibles.
   */
  function computeYAxisBounds(scores, yScaleMode) {
    if (yScaleMode !== 'auto' || !scores || scores.length === 0) {
      return {
        minY: 0,
        maxY: 10,
        ticks: [0, 2, 4, 6, 8, 10],
        subTicks: [1, 3, 5, 7, 9]
      };
    }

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
   * Trunca una etiqueta de texto para que quepa bajo las barras del gráfico.
   */
  function truncateLabel(text, maxLen = 16) {
    const clean = String(text || '').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1)}…`;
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
    const bounds = computeYAxisBounds(visibleScores, yScaleMode);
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
        drawTopRoundedRect(c, barX, avgY, barW, barH, 8);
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
          // Topes horizontales superior e inferior
          c.moveTo(cx - 6, maxYPos);
          c.lineTo(cx + 6, maxYPos);
          c.moveTo(cx - 6, minYPos);
          c.lineTo(cx + 6, minYPos);
          c.stroke();
          c.restore();
        }

        // Valor numérico sobre la barra (arriba del rango o de la barra)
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
        c.fillText(truncateLabel(entry.title, 18), cx, plotBottom + 10);

        c.font = '600 10px system-ui, -apple-system, sans-serif';
        c.fillStyle = 'rgba(238, 242, 248, 0.52)';
        c.fillText(`@${truncateLabel(entry.userSlug, 14)}`, cx, plotBottom + 26);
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
    let xTicks = [];

    if (mode === 'episode') {
      const maxLen = Math.max(...ratedEntries.map((e) => e.ratedPoints.length));
      const xAt = (idx) => (maxLen <= 1 ? pad.left + plotW / 2 : pad.left + (idx / (maxLen - 1)) * plotW);

      for (let i = 0; i < maxLen; i += 1) {
        xTicks.push({ x: xAt(i), label: `Cap ${i + 1}`, colKey: i });
      }

      ratedEntries.forEach((entry, sIdx) => {
        const color = entry.color || model.COMPARE_PALETTE[sIdx % model.COMPARE_PALETTE.length];
        const pts = entry.ratedPoints.map((pt, idx) => ({
          x: xAt(idx),
          y: scoreToY(pt.score),
          score: pt.score,
          colKey: idx,
          meta: pt,
          entry,
          color,
          subtitle: `T${pt.seasonNumber} · Cap ${pt.number}${pt.title ? ` · ${pt.title}` : ''}`
        }));
        seriesRenderList.push({ entry, color, pts });
        allPoints.push(...pts);
      });
    } else if (mode === 'progress') {
      [0, 25, 50, 75, 100].forEach((pct) => {
        xTicks.push({ x: pad.left + (pct / 100) * plotW, label: `${pct}%`, colKey: pct });
      });

      ratedEntries.forEach((entry, sIdx) => {
        const color = entry.color || model.COMPARE_PALETTE[sIdx % model.COMPARE_PALETTE.length];
        const len = entry.ratedPoints.length;
        const pts = entry.ratedPoints.map((pt, idx) => {
          const ratio = len === 1 ? 0.5 : idx / (len - 1);
          const pct = Math.round(ratio * 100);
          return {
            x: pad.left + ratio * plotW,
            y: scoreToY(pt.score),
            score: pt.score,
            colKey: idx,
            pct,
            meta: pt,
            entry,
            color,
            subtitle: `${pct}% · T${pt.seasonNumber} · Cap ${pt.number} (${idx + 1}/${len})`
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
            subtitle: `Temp ${sea.number} (${sea.ratedCount}/${sea.totalEpisodes} caps)`
          }));
        seriesRenderList.push({ entry, color, pts });
        allPoints.push(...pts);
      });
    }

    // Líneas punteadas de promedio por serie (si está activado)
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
      if (pts.length === 0) return;

      if (pts.length > 1) {
        c.save();
        c.beginPath();
        if (lineStyle === 'smooth') {
          traceMonotoneCurve(c, pts);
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
      }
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
    return drawCompareCore(c, {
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
      headerLabel: hitData.mode === 'season' ? `Temporada ${closestCol.colKey}` : `Capítulo ${closestCol.colKey + 1}`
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
      const typeLabel = entry.itemType && entry.itemType !== 'series'
        ? ` · ${entry.badgeLabel || (entry.itemType === 'arc' ? 'Arco' : 'Temporada')}`
        : '';
      html = `
        <div class="tooltip-head">
          <span style="color:${color}">${model.escapeHtml(entry.title)}</span>
          <span class="tooltip-score" style="color:${color}">${entry.avgScore.toFixed(2)} / 10</span>
        </div>
        <div class="tooltip-diff">@${model.escapeHtml(entry.userDisplayName)} · ${entry.ratedCount} caps puntuados${model.escapeHtml(typeLabel)}</div>
        <div class="tooltip-diff">Máx: ${model.formatScore(entry.maxScore)} · Mín: ${model.formatScore(entry.minScore)}</div>
      `;
    } else if (hoverState.activePoints && hoverState.activePoints.length > 0) {
      const sorted = [...hoverState.activePoints].sort((a, b) => b.score - a.score);
      const rowsHtml = sorted.map((pt) => {
        const typeSuffix = pt.entry.itemType && pt.entry.itemType !== 'series'
          ? ` · ${pt.entry.itemType === 'arc' ? 'Arco' : 'Temp'}`
          : '';
        return `
        <div class="compare-tooltip-row">
          <span class="compare-tooltip-series">
            <i class="compare-tooltip-dot" style="background:${pt.color}"></i>
            <span>${model.escapeHtml(pt.entry.title)}</span>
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

    const bgGrad = c.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.5, '#0f1628');
    bgGrad.addColorStop(1, '#0b1020');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    const glow1 = c.createRadialGradient(200, 70, 10, 200, 70, 400);
    glow1.addColorStop(0, 'rgba(244, 114, 182, 0.16)');
    glow1.addColorStop(1, 'rgba(244, 114, 182, 0)');
    c.fillStyle = glow1;
    c.fillRect(0, 0, width, height);

    const glow2 = c.createRadialGradient(width - 200, 80, 10, width - 200, 80, 400);
    glow2.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    glow2.addColorStop(1, 'rgba(56, 189, 248, 0)');
    c.fillStyle = glow2;
    c.fillRect(0, 0, width, height);

    const modeLabels = {
      episode: 'Capítulo a capítulo',
      progress: 'Progreso porcentual (0%–100%)',
      season: 'Promedio por temporada',
      summary: 'Promedios generales y rango'
    };

    c.fillStyle = '#eef2f8';
    c.font = '800 28px system-ui, -apple-system, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText('Comparativa de Series · Papubanda', 48, 30);

    c.fillStyle = 'rgba(238, 242, 248, 0.62)';
    c.font = '600 14px system-ui, -apple-system, sans-serif';
    c.fillText(`${modeLabels[options.mode] || 'Comparativa'} · ${ratedEntries.length} series seleccionadas`, 48, 66);

    // Leyenda superior horizontal
    let legendX = 48;
    const legendY = 98;
    ratedEntries.forEach((entry, idx) => {
      const color = entry.color || model.COMPARE_PALETTE[idx % model.COMPARE_PALETTE.length];
      const text = `${truncateLabel(entry.title, 20)} (@${entry.userSlug}) · ${entry.avgScore.toFixed(2)}`;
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
    drawRoundedRect(c, 36, 132, width - 72, height - 166, 18);
    c.fill();
    c.stroke();

    drawCompareCore(c, {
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
    link.download = 'comparativa-series.png';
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
