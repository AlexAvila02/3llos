/**
 * Primitivas compartidas de dibujo en <canvas> para los gráficos del Series Tracker
 * (gráfico principal, comparativa interna y comparador global).
 */
(function (global) {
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
   * Trunca una etiqueta de texto por longitud máxima de caracteres.
   */
  function truncateLabel(text, maxLen = 16) {
    const clean = String(text || '').trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1)}…`;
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
   * Dibuja una insignia flotante junto a un punto destacado del gráfico
   * y devuelve su rectángulo delimitador.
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

    return { x: tagX, y: tagY, w: tagW, h: tagH };
  }

  /**
   * Calcula el área de solapamiento entre dos rectángulos `{ x, y, w, h }`.
   */
  function rectOverlapArea(a, b) {
    const xOverlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    if (xOverlap <= 0) return 0;
    const yOverlap = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return xOverlap * yOverlap;
  }

  /**
   * Encuentra la mejor posición `(x, y)` para una píldora flotante (promedio o tendencia)
   * priorizando mantenerse junto a `targetY` sin tapar puntuaciones, etiquetas ni barras.
   */
  function placeOverlayPill(options) {
    const {
      pillW,
      pillH,
      targetY,
      preferLeft = false,
      bounds,
      hardBoxes = [],
      softBoxes = []
    } = options;

    const minX = bounds.minX;
    const maxX = Math.max(minX, bounds.maxX - pillW);
    const minY = bounds.minY;
    const maxY = Math.max(minY, bounds.maxY - pillH);

    const clampX = (x) => Math.max(minX, Math.min(maxX, x));
    const clampY = (y) => Math.max(minY, Math.min(maxY, y));

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const prefX = preferLeft ? clampX(minX + 4) : maxX;
    const altX = preferLeft ? maxX : clampX(minX + 4);

    // Candidatos X ordenados según preferencia lateral y barrido completo
    const xList = [];
    const seenX = new Set();
    const pushX = (rawX) => {
      const cx = Math.round(clampX(rawX));
      if (!seenX.has(cx)) {
        seenX.add(cx);
        xList.push(cx);
      }
    };

    pushX(prefX);
    pushX(altX);
    const stepsX = Math.min(28, Math.max(8, Math.floor(spanX / 16)));
    for (let i = 0; i <= stepsX; i += 1) {
      const ratio = stepsX === 0 ? 0 : i / stepsX;
      const x = preferLeft ? minX + ratio * spanX : maxX - ratio * spanX;
      pushX(x);
    }

    // Candidatos Y: primero pegados a targetY (arriba/abajo), luego desplazamientos progresivos
    const yList = [];
    const seenY = new Set();
    const pushY = (rawY) => {
      const cy = Math.round(clampY(rawY));
      if (!seenY.has(cy)) {
        seenY.add(cy);
        yList.push(cy);
      }
    };

    const yAbove = clampY(targetY - pillH - 4);
    const yBelow = clampY(targetY + 4);
    pushY(yAbove);
    pushY(yBelow);

    for (let offset = 10; offset <= spanY + pillH + 10; offset += 8) {
      pushY(targetY - pillH - offset);
      pushY(targetY + offset);
    }
    pushY(minY);
    pushY(maxY);

    let best = null;
    const linePreferredYs = new Set([Math.round(yAbove), Math.round(yBelow)]);

    for (let yi = 0; yi < yList.length; yi += 1) {
      const y = yList[yi];
      const onTargetLine = linePreferredYs.has(y);

      for (let xi = 0; xi < xList.length; xi += 1) {
        const x = xList[xi];
        const rect = { x, y, w: pillW, h: pillH };

        let hardPenalty = 0;
        for (let hi = 0; hi < hardBoxes.length; hi += 1) {
          const box = hardBoxes[hi];
          const area = rectOverlapArea(rect, box);
          if (area > 0) {
            hardPenalty += area * (box.weight || 1000);
          }
        }

        let softPenalty = 0;
        for (let si = 0; si < softBoxes.length; si += 1) {
          const box = softBoxes[si];
          const area = rectOverlapArea(rect, box);
          if (area > 0) {
            softPenalty += area * (box.weight || 10);
          }
        }

        // Si está pegada a la línea y totalmente libre, retornamos inmediatamente
        if (onTargetLine && hardPenalty === 0 && softPenalty === 0) {
          return { x, y, w: pillW, h: pillH, hardPenalty: 0, softPenalty: 0 };
        }

        const yDist = Math.abs((y + pillH / 2) - targetY);
        const xDist = Math.abs(x - prefX);
        const cost = hardPenalty * 1000 + softPenalty * 10 + yDist * 2 + xDist * 0.08;

        if (!best || cost < best.cost) {
          best = { x, y, w: pillW, h: pillH, hardPenalty, softPenalty, cost };
        }
      }

      // Si ya encontramos una posición libre en la banda de la línea, no hace falta alejarse más
      if (onTargetLine && best && best.hardPenalty === 0 && best.softPenalty === 0) {
        return best;
      }
    }

    return best || { x: prefX, y: yAbove, w: pillW, h: pillH, hardPenalty: 0, softPenalty: 0 };
  }

  /**
   * Calcula los límites y marcas (ticks) del eje Y según el modo ('fixed' o 'auto').
   * Acepta un arreglo de números o de objetos `{ score }`.
   */
  function computeYAxisBounds(itemsOrScores, yScaleMode) {
    if (yScaleMode !== 'auto' || !itemsOrScores || itemsOrScores.length === 0) {
      return {
        minY: 0,
        maxY: 10,
        ticks: [0, 2, 4, 6, 8, 10],
        subTicks: [1, 3, 5, 7, 9]
      };
    }

    const scores = itemsOrScores.map((d) => (typeof d === 'number' ? d : d.score));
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
    for (let i = 0; i < n - 1; i += 1) {
      dx[i] = pts[i + 1].x - pts[i].x;
      dy[i] = pts[i + 1].y - pts[i].y;
      m[i] = dx[i] !== 0 ? dy[i] / dx[i] : 0;
    }

    // Tangentes iniciales
    const t = new Array(n);
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
      t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    }

    // Ajuste Fritsch-Carlson para garantizar monotonicidad estricta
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
      const cp1x = pts[i].x + h;
      const cp1y = pts[i].y + t[i] * h;
      const cp2x = pts[i + 1].x - h;
      const cp2y = pts[i + 1].y - t[i + 1] * h;
      canvasCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, pts[i + 1].x, pts[i + 1].y);
    }
  }

  /**
   * Pinta el fondo degradado oscuro y acentos radiales para las exportaciones PNG.
   */
  function drawExportBackdrop(c, width, height) {
    const bgGrad = c.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.5, '#0f1628');
    bgGrad.addColorStop(1, '#0b1020');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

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
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.chartCanvas = {
    hexToRgba,
    fitCanvasText,
    truncateLabel,
    drawRoundedRect,
    drawTopRoundedRect,
    drawPointTag,
    rectOverlapArea,
    placeOverlayPill,
    computeYAxisBounds,
    traceMonotoneCurve,
    drawExportBackdrop
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.SeriesTracker.chartCanvas;
  }
})(typeof window !== 'undefined' ? window : globalThis);
