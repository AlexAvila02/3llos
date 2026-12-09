/**
 * Mapas de etiquetas por esquema (Xbox / PlayStation / Nintendo / Crudo),
 * utilidades numéricas y renderizado en <canvas> de los sticks analógicos para Test de Mando.
 */
(function (global) {
  const STANDARD_BUTTON_COUNT = 17;
  const MAX_STICK_TRAIL = 90;

  // Mapas de etiquetas por esquema para los 17 botones estándar (W3C Gamepad API)
  const BUTTON_LAYOUTS = {
    xbox: {
      0: { short: 'A', full: 'A' },
      1: { short: 'B', full: 'B' },
      2: { short: 'X', full: 'X' },
      3: { short: 'Y', full: 'Y' },
      4: { short: 'LB', full: 'LB' },
      5: { short: 'RB', full: 'RB' },
      6: { short: 'LT', full: 'LT' },
      7: { short: 'RT', full: 'RT' },
      8: { short: 'View', full: 'View' },
      9: { short: 'Menu', full: 'Menu' },
      10: { short: 'L3', full: 'L3 (Stick Izq.)' },
      11: { short: 'R3', full: 'R3 (Stick Der.)' },
      12: { short: '↑', full: 'Cruceta ↑' },
      13: { short: '↓', full: 'Cruceta ↓' },
      14: { short: '←', full: 'Cruceta ←' },
      15: { short: '→', full: 'Cruceta →' },
      16: { short: 'Xbox', full: 'Botón Xbox' }
    },
    playstation: {
      0: { short: '✕', full: 'Cruz (✕)' },
      1: { short: '○', full: 'Círculo (○)' },
      2: { short: '□', full: 'Cuadrado (□)' },
      3: { short: '△', full: 'Triángulo (△)' },
      4: { short: 'L1', full: 'L1' },
      5: { short: 'R1', full: 'R1' },
      6: { short: 'L2', full: 'L2' },
      7: { short: 'R2', full: 'R2' },
      8: { short: 'Share', full: 'Share / Create' },
      9: { short: 'Opts', full: 'Options' },
      10: { short: 'L3', full: 'L3 (Stick Izq.)' },
      11: { short: 'R3', full: 'R3 (Stick Der.)' },
      12: { short: '↑', full: 'Cruceta ↑' },
      13: { short: '↓', full: 'Cruceta ↓' },
      14: { short: '←', full: 'Cruceta ←' },
      15: { short: '→', full: 'Cruceta →' },
      16: { short: 'PS', full: 'Botón PS' }
    },
    nintendo: {
      0: { short: 'B', full: 'B (Abajo)' },
      1: { short: 'A', full: 'A (Derecha)' },
      2: { short: 'Y', full: 'Y (Izquierda)' },
      3: { short: 'X', full: 'X (Arriba)' },
      4: { short: 'L', full: 'L' },
      5: { short: 'R', full: 'R' },
      6: { short: 'ZL', full: 'ZL' },
      7: { short: 'ZR', full: 'ZR' },
      8: { short: '-', full: 'Menos (-)' },
      9: { short: '+', full: 'Más (+)' },
      10: { short: 'L3', full: 'Stick Izq. (L3)' },
      11: { short: 'R3', full: 'Stick Der. (R3)' },
      12: { short: '↑', full: 'Cruceta ↑' },
      13: { short: '↓', full: 'Cruceta ↓' },
      14: { short: '←', full: 'Cruceta ←' },
      15: { short: '→', full: 'Cruceta →' },
      16: { short: 'Home', full: 'Home' }
    },
    raw: {
      0: { short: 'B0', full: 'B0' },
      1: { short: 'B1', full: 'B1' },
      2: { short: 'B2', full: 'B2' },
      3: { short: 'B3', full: 'B3' },
      4: { short: 'B4', full: 'B4' },
      5: { short: 'B5', full: 'B5' },
      6: { short: 'B6', full: 'B6' },
      7: { short: 'B7', full: 'B7' },
      8: { short: 'B8', full: 'B8' },
      9: { short: 'B9', full: 'B9' },
      10: { short: 'B10', full: 'B10' },
      11: { short: 'B11', full: 'B11' },
      12: { short: 'B12', full: 'B12' },
      13: { short: 'B13', full: 'B13' },
      14: { short: 'B14', full: 'B14' },
      15: { short: 'B15', full: 'B15' },
      16: { short: 'B16', full: 'B16' }
    }
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatAxis(value) {
    const safe = Math.abs(value) < 0.0005 ? 0 : value;
    return (safe >= 0 ? '+' : '') + safe.toFixed(3);
  }

  function getButtonLabel(index, layout) {
    const map = BUTTON_LAYOUTS[layout] || BUTTON_LAYOUTS.xbox;
    if (map[index]) {
      return map[index];
    }
    if (index === 17 && layout === 'playstation') {
      return { short: 'Pad', full: 'B17 (Touchpad)' };
    }
    return { short: `B${index}`, full: `B${index}` };
  }

  function detectLayoutFromId(id) {
    const text = String(id || '');
    if (/playstation|dualsense|dualshock|wireless controller|054c/i.test(text)) {
      return 'playstation';
    }
    if (/nintendo|pro controller|joy-con|057e/i.test(text)) {
      return 'nintendo';
    }
    return 'xbox';
  }

  function drawStickCanvas(canvas, x, y, trail, clickActive) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w * 0.42;

    ctx.clearRect(0, 0, w, h);

    // Fondo circular
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    // Anillo de zona muerta (10%)
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Ejes X/Y
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.stroke();

    // Coordenada acotada dentro del círculo visual
    const rawMag = Math.hypot(x, y);
    const nx = rawMag > 1 ? x / rawMag : x;
    const ny = rawMag > 1 ? y / rawMag : y;
    const px = cx + nx * radius;
    const py = cy + ny * radius;

    if (rawMag > 0.04) {
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(px - last.x, py - last.y) > 0.5) {
        trail.push({ x: px, y: py });
        if (trail.length > MAX_STICK_TRAIL) {
          trail.shift();
        }
      }
    }

    // Rastro reciente del stick
    if (trail.length > 1) {
      ctx.beginPath();
      ctx.moveTo(trail[0].x, trail[0].y);
      for (let i = 1; i < trail.length; i += 1) {
        ctx.lineTo(trail[i].x, trail[i].y);
      }
      ctx.strokeStyle = 'rgba(78, 205, 196, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Vector desde el centro hasta la posición actual
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.strokeStyle = clickActive ? 'rgba(100, 200, 100, 0.85)' : 'rgba(78, 205, 196, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Punto indicador actual
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    if (clickActive) {
      ctx.fillStyle = '#4ade80';
    } else if (rawMag > 0.04) {
      ctx.fillStyle = '#4ecdc4';
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    }
    ctx.fill();
  }

  global.MandoHelper = {
    STANDARD_BUTTON_COUNT,
    MAX_STICK_TRAIL,
    BUTTON_LAYOUTS,
    clamp,
    formatAxis,
    getButtonLabel,
    detectLayoutFromId,
    drawStickCanvas
  };
})(window);
