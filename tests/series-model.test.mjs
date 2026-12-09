import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const model = require('../pages/series/js/model.js');

test('normalizeUsernameClient normaliza acentos, espacios y rechaza reservados/cortos', () => {
  const valid = model.normalizeUsernameClient('  Álex  Pro ');
  assert.equal(valid.ok, true);
  assert.equal(valid.displayName, 'Álex Pro');
  assert.equal(valid.slug, 'alex-pro');

  assert.equal(model.normalizeUsernameClient('a').ok, false);
  assert.equal(model.normalizeUsernameClient('admin').ok, false);
  assert.equal(model.normalizeUsernameClient('register').ok, false);
  assert.equal(model.normalizeUsernameClient('compare').ok, false);
});

test('isRated, normalizeScore y formatScore manejan 0, 10, comas y valores inválidos', () => {
  assert.equal(model.isRated(0), true);
  assert.equal(model.isRated(10), true);
  assert.equal(model.isRated(null), false);
  assert.equal(model.isRated(11), false);
  assert.equal(model.isRated(-1), false);

  assert.equal(model.normalizeScore('8,756'), 8.76);
  assert.equal(model.normalizeScore('15'), 10);
  assert.equal(model.normalizeScore('-3'), 0);
  assert.equal(model.normalizeScore(''), null);
  assert.equal(model.normalizeScore('abc'), null);

  assert.equal(model.formatScore(8), '8.0');
  assert.equal(model.formatScore(8.25), '8.25');
  assert.equal(model.formatScore(null), '—');
});

test('sanitizeState repara estructuras incompletas sin perder notas válidas', () => {
  const fallback = model.sanitizeState(null);
  assert.equal(fallback.seriesList.length, 1);

  const repaired = model.sanitizeState({
    activeSeriesId: 'inexistente',
    chartScope: 'invalid',
    episodeFilter: 'rated',
    seriesList: [
      {
        id: 's1',
        title: 'Breaking Bad',
        finalScore: '9,75',
        seasons: [
          {
            id: 't1',
            number: 1,
            episodes: [
              { id: 'e1', number: 1, title: 'Piloto', score: '9,5' },
              { id: 'e2', number: 2, title: '', score: 0 }
            ]
          }
        ]
      }
    ]
  });

  assert.equal(repaired.activeSeriesId, 's1');
  assert.equal(repaired.chartScope, 'season');
  assert.equal(repaired.episodeFilter, 'rated');
  assert.equal(repaired.seriesList[0].finalScore, 9.75);
  assert.equal(repaired.seriesList[0].seasons[0].episodes[0].score, 9.5);
  assert.equal(repaired.seriesList[0].seasons[0].episodes[1].score, 0);
  assert.equal(fallback.seriesList[0].finalScore, null);
});

test('computeStats y computeProfileSummaryClient calculan promedios y extremos correctamente', () => {
  const state = {
    seriesList: [
      {
        id: 's1',
        title: 'Andor',
        activeSeasonId: 't1',
        seasons: [
          {
            id: 't1',
            number: 1,
            episodes: [
              { id: 'e1', number: 1, title: 'A', score: 7 },
              { id: 'e2', number: 2, title: 'B', score: 9.5 },
              { id: 'e3', number: 3, title: 'C', score: null }
            ]
          },
          {
            id: 't2',
            number: 2,
            episodes: [
              { id: 'e4', number: 1, title: 'D', score: 8.5 }
            ]
          }
        ]
      }
    ]
  };

  const series = state.seriesList[0];
  const stats = model.computeStats(series, series.seasons[0], 'season');
  assert.equal(stats.seasonRated.length, 2);
  assert.equal(stats.allRated.length, 3);
  assert.equal(stats.seasonAvg, 8.25);
  assert.equal(stats.seriesAvg, (7 + 9.5 + 8.5) / 3);
  assert.equal(stats.maxScore, 9.5);
  assert.equal(stats.minScore, 7);
  assert.deepEqual(stats.allRated.map((p) => p.seriesNumber), [1, 2, 4]);

  const summary = model.computeProfileSummaryClient('arroz', 'Arroz', state, '2026-01-01', '2026-01-02');
  assert.equal(summary.seriesCount, 1);
  assert.equal(summary.ratedCount, 3);
  assert.equal(summary.totalEpisodes, 4);
  assert.equal(summary.avgScore, 8.33);
  assert.equal(summary.topSeriesTitle, 'Andor');
});

test('computeLinearTrend, computeMovingAverage, computeAnalytics y sanitizeChartPrefs funcionan correctamente', () => {
  assert.equal(model.computeLinearTrend([]), null);
  assert.equal(model.computeLinearTrend([8]), null);

  const up = model.computeLinearTrend([6, 7, 8, 9]);
  assert.equal(up.direction, 'up');
  assert.equal(Math.round(up.slope * 100) / 100, 1);
  assert.equal(Math.round(up.startY * 100) / 100, 6);
  assert.equal(Math.round(up.endY * 100) / 100, 9);

  const down = model.computeLinearTrend([9, 8, 7, 6]);
  assert.equal(down.direction, 'down');
  assert.equal(Math.round(down.slope * 100) / 100, -1);

  const flat = model.computeLinearTrend([8, 8, 8]);
  assert.equal(flat.direction, 'flat');
  assert.equal(flat.slope, 0);

  const ma = model.computeMovingAverage([6, 8, 10, 8], 3);
  assert.deepEqual(ma.map((v) => Math.round(v * 100) / 100), [6, 7, 8, 8.67]);

  const analytics = model.computeAnalytics([
    { score: 6 },
    { score: 8 },
    { score: 10 },
    { score: 8 }
  ]);
  assert.equal(analytics.median, 8);
  assert.equal(analytics.spread, 4);
  assert.ok(analytics.stdDev > 1.4 && analytics.stdDev < 1.42);
  assert.equal(analytics.consistencyLabel, 'Variable');

  const prefs = model.sanitizeChartPrefs({
    showMax: false,
    showTrend: true,
    chartType: 'bar',
    yScaleMode: 'invalid'
  });
  assert.equal(prefs.showMax, false);
  assert.equal(prefs.showMin, true);
  assert.equal(prefs.showTrend, true);
  assert.equal(prefs.showSeasonPrefix, false);
  assert.equal(prefs.chartType, 'bar');
  assert.equal(prefs.yScaleMode, 'fixed');

  const prefsWithSeason = model.sanitizeChartPrefs({ showSeasonPrefix: true });
  assert.equal(prefsWithSeason.showSeasonPrefix, true);
});

test('normalizeSeriesTitle, buildSeriesCatalog, groupSharedSeries y computeHeadToHead funcionan correctamente', () => {
  assert.equal(model.normalizeSeriesTitle('  Breaking   Bad!! '), 'breaking bad');
  assert.equal(model.normalizeSeriesTitle('Shingeki no Kyojin: Época'), 'shingeki no kyojin epoca');

  const profiles = [
    {
      slug: 'alex',
      displayName: 'Alex',
      updatedAt: '2026-02-01T10:00:00.000Z',
      data: {
        seriesList: [
          {
            id: 's-arcane-a',
            title: 'Arcane',
            seasons: [
              {
                id: 't1',
                number: 1,
                episodes: [
                  { id: 'e1', number: 1, title: 'Uno', score: 9 },
                  { id: 'e2', number: 2, title: 'Dos', score: 10 }
                ]
              },
              {
                id: 't2',
                number: 2,
                episodes: [
                  { id: 'e3', number: 1, title: 'Tres', score: 8 }
                ]
              }
            ]
          },
          {
            id: 's-empty',
            title: 'Sin ver',
            seasons: [
              {
                id: 't1b',
                number: 1,
                episodes: [{ id: 'e4', number: 1, title: '', score: null }]
              }
            ]
          },
          {
            id: 's-default',
            title: 'Mi primera serie',
            seasons: [
              {
                id: 't1c',
                number: 1,
                episodes: [{ id: 'e5', number: 1, title: '', score: 7 }]
              }
            ]
          }
        ]
      }
    },
    {
      slug: 'calipso',
      displayName: 'Calipso',
      updatedAt: '2026-02-02T10:00:00.000Z',
      data: {
        seriesList: [
          {
            id: 's-arcane-c',
            title: '  Árcane ',
            seasons: [
              {
                id: 't1d',
                number: 1,
                episodes: [
                  { id: 'e6', number: 1, title: '', score: 9 },
                  { id: 'e7', number: 2, title: '', score: 8 },
                  { id: 'e8', number: 3, title: '', score: 9.5 }
                ]
              }
            ]
          },
          {
            id: 's-default-c',
            title: 'Mi primera serie',
            seasons: [
              {
                id: 't1e',
                number: 1,
                episodes: [{ id: 'e9', number: 1, title: '', score: 8 }]
              }
            ]
          }
        ]
      }
    }
  ];

  const catalog = model.buildSeriesCatalog(profiles);
  assert.equal(catalog.length, 5);
  // Ordenados por ratedCount>0 y mejor promedio primero: Alex Arcane (9.00) luego Calipso Arcane (8.83)
  assert.equal(catalog[0].key, 'alex::s-arcane-a');
  assert.equal(catalog[0].avgScore, 9);
  assert.equal(catalog[0].seasonsCount, 2);
  assert.equal(catalog[0].maxScore, 10);
  assert.equal(catalog[0].minScore, 8);
  assert.equal(catalog[0].ratedPoints.length, 3);
  assert.equal(catalog[1].key, 'calipso::s-arcane-c');
  assert.equal(catalog[1].avgScore, 8.83);
  // La serie sin notas debe quedar al final
  assert.equal(catalog[catalog.length - 1].ratedCount, 0);
  assert.equal(catalog[catalog.length - 1].avgScore, null);

  // groupSharedSeries agrupa Arcane entre 2 usuarios e ignora "Mi primera serie"
  const shared = model.groupSharedSeries(catalog);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].normalizedTitle, 'arcane');
  assert.equal(shared[0].userCount, 2);
  assert.equal(shared[0].entries.length, 2);

  // computeHeadToHead
  const h2h = model.computeHeadToHead(catalog[0], catalog[1]);
  assert.equal(h2h.sameTitle, true);
  assert.equal(h2h.avgDiff, 0.17);
  assert.equal(h2h.commonCount, 3);
  assert.equal(h2h.ties, 1);  // Cap 1: 9 vs 9
  assert.equal(h2h.winsA, 1); // Cap 2: 10 vs 8
  assert.equal(h2h.winsB, 1); // Cap 3: 8 vs 9.5

  assert.equal(model.computeHeadToHead(catalog[0], catalog[catalog.length - 1]), null);
});

test('arcos, colores de temporada, segmentos del gráfico y catálogo comparable funcionan correctamente', () => {
  const sanitized = model.sanitizeState({
    chartScope: 'compare',
    seriesList: [
      {
        id: 's-op',
        title: 'One Piece',
        seasons: [
          {
            id: 't1',
            number: 1,
            name: 'East Blue',
            color: '#38BDF8',
            arcs: [
              { id: 'arc1', name: 'Romance Dawn', color: '#f472b6' },
              { id: 'arc2', name: 'Arlong Park', color: 'color-invalido' }
            ],
            episodes: [
              { id: 'e1', number: 1, title: 'Cap 1', score: 8, arcId: 'arc1' },
              { id: 'e2', number: 2, title: 'Cap 2', score: 8.5, arcId: 'arc1' },
              { id: 'e3', number: 3, title: 'Cap 3', score: 9.5, arcId: 'arc2' },
              { id: 'e4', number: 4, title: 'Cap 4', score: 7, arcId: 'inexistente' }
            ]
          },
          {
            id: 't2',
            number: 2,
            name: 'Alabasta',
            color: 'invalido',
            arcs: [],
            episodes: [
              { id: 'e5', number: 1, title: 'Cap 5', score: 9, arcId: null }
            ]
          }
        ]
      }
    ]
  });

  assert.equal(sanitized.chartScope, 'compare');
  const series = sanitized.seriesList[0];
  const t1 = series.seasons[0];
  const t2 = series.seasons[1];
  assert.equal(t1.name, 'East Blue');
  assert.equal(t1.color, '#38bdf8');
  assert.equal(t2.color, '');
  assert.equal(t1.arcs[1].color, model.SEGMENT_PALETTE[1]);
  assert.equal(t1.episodes[3].arcId, null);
  assert.equal(model.getSeasonLabel(t1, true), 'T1 · East Blue');
  assert.equal(model.getSeasonLabel(t1, false), 'T1: East Blue');
  assert.equal(model.getSeasonColor(t2, 1), model.SEGMENT_PALETTE[1]);

  // assignArcRange y getArcEpisodeRange
  model.assignArcRange(t1, 'arc2', 3, 4);
  const arc2Range = model.getArcEpisodeRange(t1, 'arc2');
  assert.equal(arc2Range.count, 2);
  assert.equal(arc2Range.startEp, 3);
  assert.equal(arc2Range.endEp, 4);
  assert.equal(arc2Range.avgScore, 8.25);

  // computeStats incluye resúmenes de arcos y temporadas
  const stats = model.computeStats(series, t1, 'season');
  assert.equal(stats.seasonArcSummaries.length, 2);
  assert.equal(stats.seasonArcSummaries[0].avgScore, 8.25);
  assert.equal(stats.allSeasonSummaries.length, 2);
  assert.equal(stats.allSeasonSummaries[1].avgScore, 9);
  assert.equal(stats.allArcSummaries.length, 2);
  assert.equal(stats.seasonRated[0].arcColor, '#f472b6');

  // buildChartSegments en vista temporada y serie completa
  const seasonSegments = model.buildChartSegments(stats.seasonRated, series, t1, 'season');
  assert.equal(seasonSegments.length, 2);
  assert.equal(seasonSegments[0].name, 'Romance Dawn');
  assert.equal(seasonSegments[0].color, '#f472b6');
  assert.equal(seasonSegments[1].name, 'Arlong Park');

  const seriesSegments = model.buildChartSegments(stats.allRated, series, t1, 'series');
  assert.equal(seriesSegments.length, 3);
  assert.equal(seriesSegments[2].kind, 'season');
  assert.equal(seriesSegments[2].name, 'T2 · Alabasta');

  // Serie sin arcos y de una sola temporada: no dibuja bandas de segmento
  const singleSeasonSeries = model.sanitizeState({
    seriesList: [
      {
        id: 's-uni',
        title: 'Mini Serie',
        seasons: [
          {
            id: 'tu1',
            number: 1,
            episodes: [
              { id: 'eu1', number: 1, title: '', score: 8 },
              { id: 'eu2', number: 2, title: '', score: 9 }
            ]
          }
        ]
      }
    ]
  }).seriesList[0];
  const singleStats = model.computeStats(singleSeasonSeries, singleSeasonSeries.seasons[0], 'series');
  assert.deepEqual(
    model.buildChartSegments(singleStats.scopeRated, singleSeasonSeries, singleSeasonSeries.seasons[0], 'series'),
    []
  );

  // buildCompareItemsCatalog genera series completas, temporadas y arcos
  const catalog = model.buildSeriesCatalog([
    { slug: 'alex', displayName: 'Alex', data: sanitized }
  ]);
  const cmpItems = model.buildCompareItemsCatalog(catalog);
  assert.equal(cmpItems.seriesItems.length, 1);
  assert.equal(cmpItems.seasonItems.length, 2);
  assert.equal(cmpItems.arcItems.length, 2);
  assert.equal(cmpItems.allItems.length, 5);
  assert.ok(cmpItems.byKey.has('alex::s-op::season::t1'));
  assert.ok(cmpItems.byKey.has('alex::s-op::arc::t1::arc1'));
});

test('selección de 1 o varias temporadas y resolución de nota final funcionan correctamente', () => {
  const sanitized = model.sanitizeState({
    chartScope: 'seasons',
    seriesList: [
      {
        id: 's-aot',
        title: 'SNK',
        finalScore: 9.4,
        activeSeasonId: 't1',
        selectedSeasonIds: ['t1', 't3', 'inexistente', 't1'],
        seasons: [
          {
            id: 't1',
            number: 1,
            name: 'Inicio',
            finalScore: 8.8,
            episodes: [{ id: 'e1', number: 1, title: '', score: 8.5 }]
          },
          {
            id: 't2',
            number: 2,
            name: '',
            finalScore: '9,1',
            episodes: [{ id: 'e2', number: 1, title: '', score: 9.0 }]
          },
          {
            id: 't3',
            number: 3,
            name: 'Retorno',
            finalScore: null,
            episodes: [{ id: 'e3', number: 1, title: '', score: 9.5 }]
          }
        ]
      }
    ]
  });

  const series = sanitized.seriesList[0];
  assert.equal(sanitized.chartScope, 'seasons');
  assert.deepEqual(series.selectedSeasonIds, ['t1', 't3']);
  assert.equal(series.seasons[0].finalScore, 8.8);
  assert.equal(series.seasons[1].finalScore, 9.1);

  const statsMulti = model.computeStats(series, series.seasons[0], 'seasons');
  assert.equal(statsMulti.selectedSeasons.length, 2);
  assert.deepEqual(statsMulti.scopeRated.map((p) => p.seasonNumber), [1, 3]);
  assert.equal(statsMulti.selectionAvg, 9);
  assert.equal(
    model.formatSeasonsScopeLabel(series, series.seasons[0], 'seasons', statsMulti.selectedSeasons),
    'Temporadas 1 y 3'
  );
  assert.equal(model.getEffectiveFinalScore(series, series.seasons[0], 'seasons').score, 9.4);

  series.selectedSeasonIds = ['t2'];
  const statsSingle = model.computeStats(series, series.seasons[0], 'seasons');
  assert.equal(statsSingle.selectedSeasons.length, 1);
  assert.equal(statsSingle.selectionAvg, 9.0);
  assert.equal(
    model.formatSeasonsScopeLabel(series, series.seasons[0], 'seasons', statsSingle.selectedSeasons),
    'Temporada 2'
  );
  assert.equal(model.getEffectiveFinalScore(series, series.seasons[0], 'seasons').score, 9.1);

  series.selectedSeasonIds = ['t1', 't2', 't3'];
  assert.equal(model.formatSeasonsScopeLabel(series, series.seasons[0], 'seasons'), 'Toda la serie');
  assert.equal(model.formatSeasonsScopeLabel(series, series.seasons[0], 'season'), 'T1: Inicio');
  assert.equal(model.formatSeasonsScopeLabel(series, series.seasons[0], 'series'), 'Toda la serie');

  // Selección manual entre temporada y serie en getEffectiveFinalScore
  const overrideToSeries = model.getEffectiveFinalScore(series, series.seasons[0], 'season', 'series');
  assert.equal(overrideToSeries.targetType, 'series');
  assert.equal(overrideToSeries.score, 9.4);
  assert.equal(overrideToSeries.badge, 'Serie');

  const overrideToSeason = model.getEffectiveFinalScore(series, series.seasons[1], 'series', 'season');
  assert.equal(overrideToSeason.targetType, 'season');
  assert.equal(overrideToSeason.score, 9.1);
  assert.equal(overrideToSeason.badge, 'T2');

  // Independencia entre nota de temporada y nota de serie cuando hay 1 sola temporada
  const singleSeasonOnly = model.sanitizeState({
    seriesList: [
      {
        id: 's-single',
        title: 'Mini',
        finalScore: 9.5,
        seasons: [
          {
            id: 'ts1',
            number: 1,
            finalScore: 8.2,
            episodes: [{ id: 'es1', number: 1, title: '', score: 8 }]
          }
        ]
      }
    ]
  }).seriesList[0];
  assert.equal(model.getEffectiveFinalScore(singleSeasonOnly, singleSeasonOnly.seasons[0], 'season').score, 8.2);
  assert.equal(model.getEffectiveFinalScore(singleSeasonOnly, singleSeasonOnly.seasons[0], 'series').score, 9.5);
  assert.equal(model.getEffectiveFinalScore(singleSeasonOnly, singleSeasonOnly.seasons[0], 'season', 'series').score, 9.5);
  assert.equal(model.getEffectiveFinalScore(singleSeasonOnly, singleSeasonOnly.seasons[0], 'series', 'season').score, 8.2);
});

test('extraScores (banda sonora, opening, animacion) se sanean y resuelven por temporada o serie', () => {
  assert.deepEqual(model.createEmptyExtraScores(), {
    soundtrack: null,
    opening: null,
    openings: [],
    animation: null
  });
  assert.equal(model.hasAnyExtraScores(model.createEmptyExtraScores()), false);
  assert.equal(model.hasAnyExtraScores({ soundtrack: 0, opening: null, animation: null }), true);
  assert.equal(
    model.hasAnyExtraScores({ soundtrack: null, opening: null, openings: [{ number: 2, score: 8.5 }], animation: null }),
    true
  );

  const sanitizedExtra = model.sanitizeExtraScores({
    soundtrack: '9,25',
    opening: '14',
    animation: 'abc'
  });
  assert.deepEqual(sanitizedExtra, {
    soundtrack: 9.25,
    opening: 10,
    openings: [{ number: 1, score: 10 }],
    animation: null
  });

  const sanitized = model.sanitizeState({
    chartScope: 'seasons',
    seriesList: [
      {
        id: 's-mob',
        title: 'Mob Psycho 100',
        extraScores: { soundtrack: '9,4', opening: 10, animation: '9,85' },
        activeSeasonId: 't1',
        selectedSeasonIds: ['t1', 't2'],
        seasons: [
          {
            id: 't1',
            number: 1,
            extraScores: { soundtrack: 8.5, opening: '9,5', animation: 9.2 },
            episodes: [{ id: 'e1', number: 1, title: '', score: 8.5 }]
          },
          {
            id: 't2',
            number: 2,
            episodes: [{ id: 'e2', number: 1, title: '', score: 9.5 }]
          }
        ]
      }
    ]
  });

  const series = sanitized.seriesList[0];
  assert.deepEqual(series.extraScores, {
    soundtrack: 9.4,
    opening: 10,
    openings: [{ number: 1, score: 10 }],
    animation: 9.85
  });
  assert.deepEqual(series.seasons[0].extraScores, {
    soundtrack: 8.5,
    opening: 9.5,
    openings: [{ number: 1, score: 9.5 }],
    animation: 9.2
  });
  assert.deepEqual(series.seasons[1].extraScores, {
    soundtrack: null,
    opening: null,
    openings: [],
    animation: null
  });

  const seasonAuto = model.getEffectiveExtraScores(series, series.seasons[0], 'season');
  assert.equal(seasonAuto.targetType, 'season');
  assert.equal(seasonAuto.hasAny, true);
  assert.deepEqual(seasonAuto.scores, {
    soundtrack: 8.5,
    opening: 9.5,
    openings: [{ number: 1, score: 9.5 }],
    animation: 9.2
  });

  const seasonsMultiAuto = model.getEffectiveExtraScores(series, series.seasons[0], 'seasons');
  assert.equal(seasonsMultiAuto.targetType, 'series');
  assert.deepEqual(seasonsMultiAuto.scores, {
    soundtrack: 9.4,
    opening: 10,
    openings: [{ number: 1, score: 10 }],
    animation: 9.85
  });

  series.selectedSeasonIds = ['t2'];
  const seasonsSingleEmpty = model.getEffectiveExtraScores(series, series.seasons[0], 'seasons');
  assert.equal(seasonsSingleEmpty.targetType, 'season');
  assert.equal(seasonsSingleEmpty.season.id, 't2');
  assert.equal(seasonsSingleEmpty.hasAny, false);

  const manualSeries = model.getEffectiveExtraScores(series, series.seasons[0], 'season', 'series');
  assert.equal(manualSeries.targetType, 'series');
  assert.equal(manualSeries.badge, 'Serie');
  assert.deepEqual(manualSeries.scores, {
    soundtrack: 9.4,
    opening: 10,
    openings: [{ number: 1, score: 10 }],
    animation: 9.85
  });

  const manualSeason = model.getEffectiveExtraScores(series, series.seasons[0], 'series', 'season');
  assert.equal(manualSeason.targetType, 'season');
  assert.equal(manualSeason.badge, 'T1');
  assert.deepEqual(manualSeason.scores, {
    soundtrack: 8.5,
    opening: 9.5,
    openings: [{ number: 1, score: 9.5 }],
    animation: 9.2
  });
});

test('multiples openings (Opening 1, 2, 3...) se sanean, editan, borran y resuelven correctamente', () => {
  // Desordenados, duplicados y fuera de rango
  const multi = model.sanitizeExtraScores({
    openings: [
      { number: 3, score: '8,25' },
      { number: 1, score: 9 },
      { number: 1, score: 9.5 },
      { number: 0, score: 7 },
      { number: 99, score: 8 },
      { number: 2, score: null }
    ]
  });
  assert.deepEqual(multi.openings, [
    { number: 1, score: 9.5 },
    { number: 3, score: 8.25 }
  ]);
  assert.equal(multi.opening, 9.5);
  assert.equal(model.getOpeningScore(multi, 1), 9.5);
  assert.equal(model.getOpeningScore(multi, 2), null);
  assert.equal(model.getOpeningScore(multi, 3), 8.25);

  // Añadir Opening 2 y eliminar Opening 1 deja Opening 2 como opening principal
  let updated = model.setOpeningScore(multi, 2, '8,75');
  assert.deepEqual(model.getRatedOpenings(updated), [
    { number: 1, score: 9.5 },
    { number: 2, score: 8.75 },
    { number: 3, score: 8.25 }
  ]);
  updated = model.setOpeningScore(updated, 1, null);
  assert.deepEqual(model.getRatedOpenings(updated), [
    { number: 2, score: 8.75 },
    { number: 3, score: 8.25 }
  ]);
  assert.equal(updated.opening, 8.75);

  // Resolución de número activo en edición y solo lectura
  assert.equal(model.resolveActiveOpeningNumber(updated, null, false), 2);
  assert.equal(model.resolveActiveOpeningNumber(updated, 4, false), 4);
  assert.equal(model.resolveActiveOpeningNumber(updated, 4, true), 2);
  assert.equal(model.resolveActiveOpeningNumber(updated, 3, true), 3);

  // Borrado total de openings
  updated = model.setOpeningScore(updated, 2, null);
  updated = model.setOpeningScore(updated, 3, '');
  assert.deepEqual(model.getRatedOpenings(updated), []);
  assert.equal(updated.opening, null);
  assert.equal(model.resolveActiveOpeningNumber(updated, null, true), 1);
});

test('soporte de juegos (por avance y por aspectos), etiquetas dinámicas y catálogo separado funcionan correctamente', () => {
  const gameAspects = model.createMediaItem({
    title: 'Elden Ring',
    mediaType: 'game',
    ratingMode: 'aspects',
    aspectNames: ['Jugabilidad', 'Exploración', 'Banda sonora']
  });
  assert.equal(gameAspects.mediaType, 'game');
  assert.equal(gameAspects.ratingMode, 'aspects');
  assert.equal(gameAspects.seasons[0].name, 'Juego base');
  assert.deepEqual(
    gameAspects.seasons[0].episodes.map((ep) => ep.title),
    ['Jugabilidad', 'Exploración', 'Banda sonora']
  );

  const gameProgress = model.createMediaItem({
    title: 'The Last of Us',
    mediaType: 'game',
    ratingMode: 'progress'
  });
  assert.equal(gameProgress.mediaType, 'game');
  assert.equal(gameProgress.ratingMode, 'progress');
  assert.equal(gameProgress.seasons[0].episodes.length, 3);

  // Saneamiento seguro: valores desconocidos caen a series/progress; series no puede tener ratingMode='aspects'
  const sanitized = model.sanitizeState({
    seriesList: [
      {
        id: 's1',
        mediaType: 'series',
        ratingMode: 'aspects',
        title: 'Arcane',
        seasons: [{ id: 't1', number: 1, episodes: [{ id: 'e1', number: 1, score: 9 }] }]
      },
      {
        id: 'g1',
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
              { id: 'ga1', number: 1, title: 'Jugabilidad', score: 9.8 },
              { id: 'ga2', number: 2, title: 'Historia', score: 8.5 }
            ]
          }
        ]
      },
      {
        id: 'g2',
        mediaType: 'game',
        ratingMode: 'progress',
        title: 'Arcane',
        seasons: [
          {
            id: 'p1',
            number: 1,
            episodes: [{ id: 'gp1', number: 1, title: 'Prólogo', score: 8.2 }]
          }
        ]
      }
    ]
  });

  assert.equal(sanitized.seriesList[0].mediaType, 'series');
  assert.equal(sanitized.seriesList[0].ratingMode, 'progress');
  assert.equal(sanitized.seriesList[1].mediaType, 'game');
  assert.equal(sanitized.seriesList[1].ratingMode, 'aspects');
  assert.equal(sanitized.seriesList[2].mediaType, 'game');
  assert.equal(sanitized.seriesList[2].ratingMode, 'progress');

  // Etiquetas adaptadas
  assert.equal(model.getMediaLabels(sanitized.seriesList[1]).unitPlural, 'aspectos');
  assert.equal(model.getMediaLabels(sanitized.seriesList[2]).unitPlural, 'misiones');
  assert.equal(model.getSeasonLabel(sanitized.seriesList[1].seasons[0], false, sanitized.seriesList[1]), 'Juego base');
  assert.equal(model.getSeasonLabel(sanitized.seriesList[2].seasons[0], false, sanitized.seriesList[2]), 'Parte 1');
  assert.equal(model.formatSeasonsScopeLabel(sanitized.seriesList[1], sanitized.seriesList[1].seasons[0], 'series'), 'Todo el juego');
  assert.equal(model.getEffectiveFinalScore(sanitized.seriesList[1], sanitized.seriesList[1].seasons[0], 'series').badge, 'Juego');

  const hkStats = model.computeStats(sanitized.seriesList[1], sanitized.seriesList[1].seasons[0], 'season');
  assert.equal(model.formatExtremumLabels(hkStats.maxEpisodes, false, sanitized.seriesList[1]), 'Jugabilidad');
  assert.equal(model.formatExtremumLabels(hkStats.minEpisodes, false, sanitized.seriesList[1]), 'Historia');

  const summary = model.computeProfileSummaryClient('alex', 'Alex', sanitized, '2026-01-01', '2026-01-02');
  assert.equal(summary.seriesCount, 3);
  assert.equal(summary.onlySeriesCount, 1);
  assert.equal(summary.gamesCount, 2);
  assert.equal(summary.topSeriesTitle, 'Hollow Knight');
  assert.equal(summary.topSeriesMediaType, 'game');

  // groupSharedSeries separa series y juegos con el mismo título
  const catalog = model.buildSeriesCatalog([
    { slug: 'alex', displayName: 'Alex', data: sanitized },
    {
      slug: 'danilo',
      displayName: 'Danilo',
      data: {
        seriesList: [
          {
            id: 'dg1',
            mediaType: 'game',
            ratingMode: 'progress',
            title: 'Arcane',
            seasons: [{ id: 'dp1', number: 1, episodes: [{ id: 'de1', number: 1, score: 8.8 }] }]
          }
        ]
      }
    }
  ]);
  const shared = model.groupSharedSeries(catalog);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].mediaType, 'game');
  assert.equal(shared[0].userCount, 2);
});
