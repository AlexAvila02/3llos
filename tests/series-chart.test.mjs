import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const model = require('../pages/series/js/model.js');

globalThis.SeriesTracker = globalThis.SeriesTracker || {};
globalThis.SeriesTracker.model = model;
const chartCanvas = require('../pages/series/js/chart-canvas.js');
globalThis.SeriesTracker.chartCanvas = chartCanvas;
const chartCore = require('../pages/series/js/chart-core.js');

/**
 * Crea un contexto 2D simulado que registra las cajas de textos y rectángulos dibujados.
 */
function createMockCanvasCtx() {
  const ops = [];
  const state = {
    font: '600 11px system-ui',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    globalAlpha: 1
  };
  const stack = [];
  let pathOps = [];

  const measureText = (text) => ({ width: String(text || '').length * 6.5 });

  return {
    ops,
    get font() { return state.font; },
    set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; },
    set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(v) { state.textBaseline = v; },
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = v; },
    set shadowColor(_) {},
    set shadowBlur(_) {},
    set lineJoin(_) {},
    set lineCap(_) {},
    save() { stack.push({ ...state }); },
    restore() { Object.assign(state, stack.pop() || {}); },
    beginPath() { pathOps = []; },
    closePath() {},
    moveTo(x, y) { pathOps.push({ type: 'moveTo', x, y }); },
    lineTo(x, y) { pathOps.push({ type: 'lineTo', x, y }); },
    arcTo(x1, y1, x2, y2, r) { pathOps.push({ type: 'arcTo', x1, y1, x2, y2, r }); },
    quadraticCurveTo(cpx, cpy, x, y) { pathOps.push({ type: 'qCurve', cpx, cpy, x, y }); },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { pathOps.push({ type: 'bezier', cp1x, cp1y, cp2x, cp2y, x, y }); },
    arc(x, y, r) { pathOps.push({ type: 'arc', x, y, r }); },
    rect(x, y, w, h) { pathOps.push({ type: 'rect', x, y, w, h }); },
    clip() {},
    setLineDash() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    fillRect(x, y, w, h) { ops.push({ type: 'fillRect', x, y, w, h }); },
    fill() { ops.push({ type: 'fill', path: [...pathOps] }); },
    stroke() { ops.push({ type: 'stroke', path: [...pathOps] }); },
    measureText,
    fillText(text, x, y) {
      const str = String(text);
      const w = measureText(str).width;
      let left = x;
      if (state.textAlign === 'center') left = x - w / 2;
      else if (state.textAlign === 'right') left = x - w;

      let top = y - 10;
      if (state.textBaseline === 'top') top = y;
      else if (state.textBaseline === 'middle') top = y - 5.5;
      else if (state.textBaseline === 'bottom') top = y - 11;

      ops.push({
        type: 'fillText',
        text: str,
        x,
        y,
        box: { x: left, y: top, w, h: 11 }
      });
    }
  };
}

/**
 * Extrae las cajas reales de píldoras de promedio/tendencia dibujadas en el mock.
 */
function findDrawnPills(ops, prefix) {
  const pills = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    if (op.type === 'fillText' && op.text.startsWith(prefix)) {
      const w = op.box.w + 14;
      const h = 20;
      pills.push({
        text: op.text,
        box: { x: op.x - 7, y: op.y - h / 2 - 0.5, w, h }
      });
    }
  }
  return pills;
}

/**
 * Extrae las cajas de puntuaciones numéricas y tags visibles dibujados en el gráfico.
 */
function findVisibleScoreBoxes(ops, pad) {
  const boxes = [];
  for (const op of ops) {
    if (op.type !== 'fillText') continue;
    // Ignorar ejes Y, eje X y píldoras de promedio/tendencia
    if (op.x < pad.left) continue;
    if (op.text.startsWith('Prom.') || op.text.startsWith('↗') || op.text.startsWith('↘') || op.text.startsWith('→')) continue;
    if (op.text.startsWith('Cap ') || /^T\d+/.test(op.text)) continue;

    if (op.text.startsWith('★ MÁX') || op.text.startsWith('▼ MÍN') || op.text.endsWith('/ 10')) {
      boxes.push({
        text: op.text,
        box: { x: op.x - (op.box.w + 14) / 2, y: op.y - 10.5, w: op.box.w + 14, h: 20 }
      });
    } else if (/^\d+(\.\d+)?$/.test(op.text)) {
      boxes.push({ text: op.text, box: op.box });
    }
  }
  return boxes;
}

test('placeOverlayPill evita hardBoxes y encuentra hueco sobre o cerca de la línea', () => {
  const bounds = { minX: 50, maxX: 760, minY: 6, maxY: 344 };
  const pillW = 115;
  const pillH = 20;
  const targetY = 120;

  // Ocupamos el extremo derecho justo arriba y abajo de targetY
  const hardBoxes = [
    { x: 640, y: 90, w: 120, h: 60, weight: 1000 }
  ];

  const placed = chartCanvas.placeOverlayPill({
    pillW,
    pillH,
    targetY,
    preferLeft: false,
    bounds,
    hardBoxes,
    softBoxes: []
  });

  const rect = { x: placed.x, y: placed.y, w: pillW, h: pillH };
  assert.equal(chartCanvas.rectOverlapArea(rect, hardBoxes[0]), 0);
  // Debe permanecer pegada a la línea (arriba o abajo de targetY) al deslizarse en X
  assert.ok(Math.abs((placed.y + pillH / 2) - targetY) <= 20);
});

test('drawChartCore evita que el promedio tape valores numéricos, puntos o tags en línea y barras', () => {
  const state = model.sanitizeState({
    seriesList: [
      {
        id: 's1',
        title: 'Serie de Prueba',
        seasons: [
          {
            id: 't1',
            number: 1,
            episodes: [
              { id: 'e1', number: 1, title: '', score: 8.1 },
              { id: 'e2', number: 2, title: '', score: 8.3 },
              { id: 'e3', number: 3, title: '', score: 9.5 },
              { id: 'e4', number: 4, title: '', score: 7.4 },
              { id: 'e5', number: 5, title: '', score: 8.2 },
              { id: 'e6', number: 6, title: '', score: 8.15 }
            ]
          },
          {
            id: 't2',
            number: 2,
            episodes: [
              { id: 'e7', number: 1, title: '', score: 8.25 }
            ]
          }
        ]
      }
    ]
  });

  const series = state.seriesList[0];
  const season = series.seasons[0];
  const stats = model.computeStats(series, season, 'season');
  const pad = { top: 44, right: 28, bottom: 44, left: 46 };

  for (const chartType of ['smooth', 'bar']) {
    for (const yScaleMode of ['fixed', 'auto']) {
      const ctx = createMockCanvasCtx();
      const points = chartCore.drawChartCore(ctx, {
        width: 720,
        height: 390,
        stats,
        series,
        activeSeason: season,
        activeArcFilter: null,
        chartScope: 'season',
        prefs: {
          ...model.DEFAULT_CHART_PREFS,
          chartType,
          yScaleMode,
          showValues: true,
          showAverage: true,
          showTrend: true,
          showMax: true,
          showMin: true
        },
        hoveredPointIndex: -1
      });

      const pills = [
        ...findDrawnPills(ctx.ops, 'Prom.'),
        ...findDrawnPills(ctx.ops, '↗'),
        ...findDrawnPills(ctx.ops, '↘'),
        ...findDrawnPills(ctx.ops, '→')
      ];
      assert.equal(pills.length, 3, `Se esperaban 3 píldoras en ${chartType}/${yScaleMode}`);

      const scoreBoxes = findVisibleScoreBoxes(ctx.ops, pad);
      assert.ok(scoreBoxes.length >= 6);

      // Ninguna píldora debe tapar ninguna puntuación visible ni tag MÁX/MÍN
      for (const pill of pills) {
        for (const sb of scoreBoxes) {
          assert.equal(
            chartCanvas.rectOverlapArea(pill.box, sb.box),
            0,
            `La píldora "${pill.text}" tapó "${sb.text}" en ${chartType}/${yScaleMode}`
          );
        }
        // Tampoco debe tapar los puntos del gráfico
        for (const pt of points) {
          const ptBox = { x: pt.x - 6, y: pt.y - 6, w: 12, h: 12 };
          assert.equal(
            chartCanvas.rectOverlapArea(pill.box, ptBox),
            0,
            `La píldora "${pill.text}" tapó el punto (${pt.x}, ${pt.y}) en ${chartType}/${yScaleMode}`
          );
        }
      }

      // Ninguna píldora debe tapar a otra píldora
      for (let i = 0; i < pills.length; i += 1) {
        for (let j = i + 1; j < pills.length; j += 1) {
          assert.equal(
            chartCanvas.rectOverlapArea(pills[i].box, pills[j].box),
            0,
            `Las píldoras "${pills[i].text}" y "${pills[j].text}" se solaparon`
          );
        }
      }
    }
  }
});

test('drawChartCore evita tapar la insignia de puntuación cuando hay 1 solo capítulo y respeta padOverride', () => {
  const state = model.sanitizeState({
    seriesList: [
      {
        id: 's1',
        title: 'Mini',
        seasons: [
          {
            id: 't1',
            number: 1,
            episodes: [{ id: 'e1', number: 1, title: '', score: 8 }]
          }
        ]
      }
    ]
  });
  const series = state.seriesList[0];
  const season = series.seasons[0];
  const stats = model.computeStats(series, season, 'season');

  const ctx = createMockCanvasCtx();
  const points = chartCore.drawChartCore(ctx, {
    width: 320,
    height: 300,
    stats,
    series,
    activeSeason: season,
    activeArcFilter: null,
    chartScope: 'season',
    prefs: { ...model.DEFAULT_CHART_PREFS, showAverage: true },
    hoveredPointIndex: -1
  });

  const pills = findDrawnPills(ctx.ops, 'Prom.');
  const scoreBoxes = findVisibleScoreBoxes(ctx.ops, { top: 44, right: 28, bottom: 44, left: 46 });
  assert.equal(pills.length, 1);
  assert.equal(scoreBoxes.length, 1);
  assert.equal(chartCanvas.rectOverlapArea(pills[0].box, scoreBoxes[0].box), 0);
  const ptBox = { x: points[0].x - 6, y: points[0].y - 6, w: 12, h: 12 };
  assert.equal(chartCanvas.rectOverlapArea(pills[0].box, ptBox), 0);

  // Con padOverride de exportación PNG (top: 152), la píldora no debe invadir la cabecera
  const exportCtx = createMockCanvasCtx();
  chartCore.drawChartCore(exportCtx, {
    width: 1280,
    height: 680,
    stats,
    series,
    activeSeason: season,
    activeArcFilter: null,
    chartScope: 'season',
    prefs: { ...model.DEFAULT_CHART_PREFS, showAverage: true },
    hoveredPointIndex: -1,
    padOverride: { top: 152, right: 68, bottom: 78, left: 88 }
  });
  const exportPills = findDrawnPills(exportCtx.ops, 'Prom.');
  assert.equal(exportPills.length, 1);
  assert.ok(exportPills[0].box.y >= 114);
});

test('drawChartCore usa orden numérico Cap N por defecto y muestra T#·C# solo cuando showSeasonPrefix está activo', () => {
  const state = model.sanitizeState({
    seriesList: [
      {
        id: 's1',
        title: 'Multi Temp',
        seasons: [
          {
            id: 't1',
            number: 1,
            episodes: [
              { id: 'e1', number: 1, title: '', score: 8 },
              { id: 'e2', number: 2, title: '', score: 9 }
            ]
          },
          {
            id: 't2',
            number: 2,
            episodes: [
              { id: 'e3', number: 1, title: '', score: 7.5 }
            ]
          }
        ]
      }
    ]
  });

  const series = state.seriesList[0];
  const season = series.seasons[0];
  const statsSeries = model.computeStats(series, season, 'series');
  const pad = { top: 44, right: 28, bottom: 44, left: 46 };
  const plotBottom = 390 - pad.bottom;
  const extractXLabels = (ops) => ops
    .filter((op) => op.type === 'fillText' && Math.abs(op.y - (plotBottom + 12)) < 0.5)
    .map((op) => op.text);

  // Por defecto (showSeasonPrefix: false), usa orden numérico continuo (Cap 1, Cap 2, Cap 3)
  const ctxDefault = createMockCanvasCtx();
  chartCore.drawChartCore(ctxDefault, {
    width: 720,
    height: 390,
    stats: statsSeries,
    series,
    activeSeason: season,
    activeArcFilter: null,
    chartScope: 'series',
    prefs: { ...model.DEFAULT_CHART_PREFS },
    hoveredPointIndex: -1
  });
  assert.deepEqual(extractXLabels(ctxDefault.ops), ['Cap 1', 'Cap 2', 'Cap 3']);

  // Con showSeasonPrefix: true, muestra el formato T#·C#
  const ctxSeasonPrefix = createMockCanvasCtx();
  chartCore.drawChartCore(ctxSeasonPrefix, {
    width: 720,
    height: 390,
    stats: statsSeries,
    series,
    activeSeason: season,
    activeArcFilter: null,
    chartScope: 'series',
    prefs: { ...model.DEFAULT_CHART_PREFS, showSeasonPrefix: true },
    hoveredPointIndex: -1
  });
  assert.deepEqual(extractXLabels(ctxSeasonPrefix.ops), ['T1·C1', 'T1·C2', 'T2·C1']);
});

test('exportChartPng dibuja la nota final y muestra la temporada junto al título solo cuando corresponde', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const canvases = [];
  const mockBody = {
    appendChild() {},
    removeChild() {}
  };

  globalThis.window = globalThis;
  globalThis.SeriesTracker.chartCore = chartCore;
  globalThis.document = {
    body: mockBody,
    createElement(tag) {
      if (tag === 'canvas') {
        const ctx = createMockCanvasCtx();
        const canvas = {
          width: 0,
          height: 0,
          ctx,
          getContext() { return ctx; },
          toDataURL() { return 'data:image/png;base64,test'; }
        };
        canvases.push(canvas);
        return canvas;
      }
      return { click() {}, download: '', href: '' };
    }
  };

  try {
    require('../pages/series/js/chart-internal-compare.js');
    require('../pages/series/js/chart.js');
    const chartApi = globalThis.SeriesTracker.chart;

    const exportAndReadTexts = (stateInput, finalScoreTarget = 'auto') => {
      const prevCount = canvases.length;
      const st = model.sanitizeState(stateInput);
      const s = st.seriesList[0];
      const sea = s.seasons[0];
      const stats = model.computeStats(s, sea, st.chartScope);
      chartApi.exportChartPng({
        state: st,
        finalScoreTarget,
        chartPrefs: { ...model.DEFAULT_CHART_PREFS },
        activeArcFilter: null,
        showToast() {}
      }, stats, s, sea);
      return canvases[prevCount].ctx.ops
        .filter((op) => op.type === 'fillText')
        .map((op) => op.text);
    };

    // 1. Temporada 1 de serie con 1 temporada donde solo Serie tenía nota (respaldo automático)
    const textsSingleFallback = exportAndReadTexts({
      chartScope: 'season',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.2,
        seasons: [{ id: 't1', number: 1, finalScore: null, episodes: [{ id: 'e1', number: 1, score: 9 }] }]
      }]
    });
    assert.ok(textsSingleFallback.includes('SNK'));
    assert.ok(textsSingleFallback.includes('Temporada 1'));
    assert.ok(textsSingleFallback.includes('Nota final: 9.2'));

    // 2. Serie completa: solo muestra el nombre de la serie (sin "Temporada 1" ni "Toda la serie")
    const textsFullSeries = exportAndReadTexts({
      chartScope: 'series',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.4,
        seasons: [
          { id: 't1', number: 1, finalScore: 8.8, episodes: [{ id: 'e1', number: 1, score: 8.5 }] },
          { id: 't2', number: 2, finalScore: 9.1, episodes: [{ id: 'e2', number: 1, score: 9.5 }] }
        ]
      }]
    });
    assert.ok(textsFullSeries.includes('SNK'));
    assert.ok(!textsFullSeries.includes('Temporada 1'));
    assert.ok(!textsFullSeries.includes('Toda la serie'));
    assert.ok(textsFullSeries.includes('Nota final: 9.4'));

    // 3. Multi-temporada: si la temporada no tiene nota pero el usuario dejó seleccionada "Serie" con nota, se muestra
    const textsManualFallback = exportAndReadTexts({
      chartScope: 'season',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.4,
        seasons: [
          { id: 't1', number: 1, finalScore: null, episodes: [{ id: 'e1', number: 1, score: 8.5 }] },
          { id: 't2', number: 2, finalScore: 9.1, episodes: [{ id: 'e2', number: 1, score: 9.5 }] }
        ]
      }]
    }, 'series');
    assert.ok(textsManualFallback.includes('SNK'));
    assert.ok(textsManualFallback.includes('Temporada 1'));
    assert.ok(textsManualFallback.includes('Nota final: 9.4'));

    // 4. Vista 'series' con solo T1 puntuada y selección explícita 'season': muestra "SNK" + "Temporada 1" y nota de T1
    const textsSelectedT1InSeriesView = exportAndReadTexts({
      chartScope: 'series',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.5,
        seasons: [
          { id: 't1', number: 1, finalScore: 8.7, episodes: [{ id: 'e1', number: 1, score: 8.68 }] }
        ]
      }]
    }, 'season');
    assert.ok(textsSelectedT1InSeriesView.includes('SNK'));
    assert.ok(textsSelectedT1InSeriesView.includes('Temporada 1'));
    assert.ok(textsSelectedT1InSeriesView.includes('Nota final: 8.7'));

    // 5. Vista 'season' con 1 temporada y selección explícita 'series': muestra solo "SNK" y nota de Serie
    const textsSelectedSeriesInSingleSeason = exportAndReadTexts({
      chartScope: 'season',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.5,
        seasons: [
          { id: 't1', number: 1, finalScore: 8.7, episodes: [{ id: 'e1', number: 1, score: 8.68 }] }
        ]
      }]
    }, 'series');
    assert.ok(textsSelectedSeriesInSingleSeason.includes('SNK'));
    assert.ok(!textsSelectedSeriesInSingleSeason.includes('Temporada 1'));
    assert.ok(textsSelectedSeriesInSingleSeason.includes('Nota final: 9.5'));

    // 6. Vista 'series' con 2 temporadas ambas puntuadas y selección 'season': mantiene solo "SNK"
    const textsMultiSeasonsInSeriesView = exportAndReadTexts({
      chartScope: 'series',
      seriesList: [{
        id: 's1',
        title: 'SNK',
        finalScore: 9.5,
        seasons: [
          { id: 't1', number: 1, finalScore: 8.7, episodes: [{ id: 'e1', number: 1, score: 8.5 }] },
          { id: 't2', number: 2, finalScore: 9.1, episodes: [{ id: 'e2', number: 1, score: 9.0 }] }
        ]
      }]
    }, 'season');
    assert.ok(textsMultiSeasonsInSeriesView.includes('SNK'));
    assert.ok(!textsMultiSeasonsInSeriesView.includes('Temporada 1'));

    // 7. Juego por aspectos: muestra nombres de aspectos en eje X y etiquetas adaptadas en PNG
    const gameAspectsState = model.sanitizeState({
      chartScope: 'season',
      seriesList: [
        {
          id: 'g-hk',
          mediaType: 'game',
          ratingMode: 'aspects',
          title: 'Hollow Knight',
          finalScore: 9.8,
          seasons: [
            {
              id: 'eval1',
              number: 1,
              name: 'Juego base',
              finalScore: 9.7,
              episodes: [
                { id: 'ge1', number: 1, title: 'Jugabilidad', score: 9.8 },
                { id: 'ge2', number: 2, title: 'Arte', score: 9.5 },
                { id: 'ge3', number: 3, title: 'Audio', score: 9.2 }
              ]
            }
          ]
        }
      ]
    });
    const hk = gameAspectsState.seriesList[0];
    const hkSeason = hk.seasons[0];
    const hkStats = model.computeStats(hk, hkSeason, 'season');
    const hkCanvasCtx = createMockCanvasCtx();
    chartCore.drawChartCore(hkCanvasCtx, {
      width: 720,
      height: 390,
      stats: hkStats,
      series: hk,
      activeSeason: hkSeason,
      activeArcFilter: null,
      chartScope: 'season',
      prefs: { ...model.DEFAULT_CHART_PREFS, chartType: 'bar' },
      hoveredPointIndex: -1
    });
    const hkTexts = hkCanvasCtx.ops.filter((op) => op.type === 'fillText').map((op) => op.text);
    assert.ok(hkTexts.includes('Jugabilidad'));
    assert.ok(hkTexts.includes('Arte'));
    assert.ok(hkTexts.includes('Audio'));
    assert.ok(hkTexts.some((t) => t.startsWith('Prom. Eval:')));

    const hkExportTexts = exportAndReadTexts(gameAspectsState);
    assert.ok(hkExportTexts.includes('Hollow Knight'));
    assert.ok(hkExportTexts.includes('Juego base'));
    assert.ok(hkExportTexts.includes('Nota final: 9.7'));

    // 8. Exportación PNG con múltiples openings (Opening 1 y Opening 2) junto a Banda sonora y Animación
    const multiOpeningTexts = exportAndReadTexts({
      chartScope: 'season',
      seriesList: [
        {
          id: 's-op',
          title: 'Jujutsu Kaisen',
          seasons: [
            {
              id: 't1',
              number: 1,
              extraScores: {
                soundtrack: 9.0,
                openings: [
                  { number: 1, score: 9.5 },
                  { number: 2, score: 8.75 }
                ],
                animation: 9.8
              },
              episodes: [{ id: 'e1', number: 1, score: 9 }]
            }
          ]
        }
      ]
    });
    assert.ok(multiOpeningTexts.includes('🎵 Banda sonora'));
    assert.ok(multiOpeningTexts.includes('🎬 Opening 1'));
    assert.ok(multiOpeningTexts.includes('9.5'));
    assert.ok(multiOpeningTexts.includes('🎬 Opening 2'));
    assert.ok(multiOpeningTexts.includes('8.75'));
    assert.ok(multiOpeningTexts.includes('✨ Animación'));
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});
