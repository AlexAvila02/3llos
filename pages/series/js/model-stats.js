/**
 * Cálculos estadísticos, analítica (regresión lineal, media móvil),
 * segmentación de arcos/temporadas y preferencias del gráfico del Series Tracker.
 * Requiere cargar model-core.js previamente.
 */
(function (globalScope) {
  const core = (typeof module !== 'undefined' && module.exports)
    ? require('./model-core.js')
    : globalScope.SeriesTracker.model;

  /**
   * Normaliza las preferencias visuales del gráfico garantizando valores válidos.
   */
  function sanitizeChartPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const defaults = core.DEFAULT_CHART_PREFS;
    return {
      showMax: typeof src.showMax === 'boolean' ? src.showMax : defaults.showMax,
      showMin: typeof src.showMin === 'boolean' ? src.showMin : defaults.showMin,
      showAverage: typeof src.showAverage === 'boolean' ? src.showAverage : defaults.showAverage,
      showTrend: typeof src.showTrend === 'boolean' ? src.showTrend : defaults.showTrend,
      showMovingAvg: typeof src.showMovingAvg === 'boolean' ? src.showMovingAvg : defaults.showMovingAvg,
      showValues: typeof src.showValues === 'boolean' ? src.showValues : defaults.showValues,
      showSegments: typeof src.showSegments === 'boolean' ? src.showSegments : defaults.showSegments,
      showSeasonPrefix: typeof src.showSeasonPrefix === 'boolean' ? src.showSeasonPrefix : defaults.showSeasonPrefix,
      chartType: ['smooth', 'line', 'bar'].includes(src.chartType) ? src.chartType : defaults.chartType,
      aspectsChartType: ['smooth', 'line', 'bar'].includes(src.aspectsChartType)
        ? src.aspectsChartType
        : defaults.aspectsChartType,
      yScaleMode: ['fixed', 'auto'].includes(src.yScaleMode) ? src.yScaleMode : defaults.yScaleMode
    };
  }

  /**
   * Calcula la regresión lineal (tendencia) por mínimos cuadrados para una lista de notas.
   */
  function computeLinearTrend(scores) {
    if (!Array.isArray(scores) || scores.length < 2) return null;
    const n = scores.length;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;

    for (let i = 0; i < n; i++) {
      const y = scores[i];
      sumX += i;
      sumY += y;
      sumXY += i * y;
      sumXX += i * i;
    }

    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return null;

    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    const clampScore = (v) => Math.min(10, Math.max(0, v));

    const startY = clampScore(intercept);
    const endY = clampScore(intercept + slope * (n - 1));
    const deltaTotal = slope * (n - 1);
    let direction = 'flat';
    if (slope >= 0.03) direction = 'up';
    else if (slope <= -0.03) direction = 'down';

    return {
      slope,
      intercept,
      startY,
      endY,
      deltaTotal,
      direction,
      predict: (idx) => clampScore(intercept + slope * idx)
    };
  }

  /**
   * Calcula la media móvil simple (ventana por defecto de 3 capítulos).
   */
  function computeMovingAverage(scores, windowSize = 3) {
    if (!Array.isArray(scores) || scores.length === 0) return [];
    const size = Math.max(2, Math.floor(windowSize));
    return scores.map((_, idx) => {
      const start = Math.max(0, idx - size + 1);
      let sum = 0;
      for (let j = start; j <= idx; j++) {
        sum += scores[j];
      }
      return sum / (idx - start + 1);
    });
  }

  /**
   * Calcula analítica avanzada sobre los capítulos puntuados del alcance activo.
   */
  function computeAnalytics(scopeRated) {
    if (!Array.isArray(scopeRated) || scopeRated.length === 0) {
      return {
        trend: null,
        movingAvg: [],
        median: null,
        stdDev: null,
        spread: null,
        consistencyLabel: 'Sin datos'
      };
    }

    const scores = scopeRated.map((item) => item.score);
    const n = scores.length;
    const avg = scores.reduce((acc, s) => acc + s, 0) / n;

    const sorted = [...scores].sort((a, b) => a - b);
    const mid = Math.floor(n / 2);
    const median = n % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];

    const variance = scores.reduce((acc, s) => acc + (s - avg) ** 2, 0) / n;
    const stdDev = Math.sqrt(variance);
    const spread = sorted[n - 1] - sorted[0];

    let consistencyLabel = 'Constante';
    if (n < 2) consistencyLabel = '1 capítulo';
    else if (stdDev <= 0.45) consistencyLabel = 'Muy consistente';
    else if (stdDev <= 0.95) consistencyLabel = 'Estable';
    else if (stdDev <= 1.6) consistencyLabel = 'Variable';
    else consistencyLabel = 'Montaña rusa';

    return {
      trend: computeLinearTrend(scores),
      movingAvg: computeMovingAverage(scores, 3),
      median,
      stdDev,
      spread,
      consistencyLabel
    };
  }

  /**
   * Construye resúmenes de arcos de una temporada a partir de sus episodios y puntos puntuados.
   */
  function buildSeasonArcSummaries(season, seasonIdx, seasonRatedPoints, series = null) {
    const arcs = Array.isArray(season?.arcs) ? season.arcs : [];
    return arcs.map((arc) => {
      const range = core.getArcEpisodeRange(season, arc.id);
      const ratedPoints = seasonRatedPoints.filter((p) => p.arcId === arc.id);
      return {
        id: arc.id,
        seasonId: season.id,
        seasonNumber: season.number,
        seasonLabel: core.getSeasonLabel(season, true, series),
        seasonIdx,
        name: arc.name,
        color: arc.color,
        count: range.count,
        totalEpisodes: range.count,
        ratedCount: range.ratedCount,
        avgScore: range.avgScore,
        maxScore: range.maxScore,
        minScore: range.minScore,
        startEp: range.startEp,
        endEp: range.endEp,
        ratedPoints
      };
    });
  }

  /**
   * Calcula promedios, mínimos, máximos, progreso y analítica de la temporada, arcos y serie.
   */
  function computeStats(series, activeSeason, chartScope) {
    const activeSeasonIdx = Math.max(0, series.seasons.findIndex((s) => s.id === activeSeason.id));
    const activeSeasonColor = core.getSeasonColor(activeSeason, activeSeasonIdx);
    const activeSeasonName = activeSeason.name || '';
    const activeArcMap = new Map((activeSeason.arcs || []).map((arc) => [arc.id, arc]));

    const seasonRated = [];
    activeSeason.episodes.forEach((ep) => {
      if (core.isRated(ep.score)) {
        const arc = ep.arcId ? activeArcMap.get(ep.arcId) : null;
        seasonRated.push({
          episodeId: ep.id,
          seasonId: activeSeason.id,
          seasonNumber: activeSeason.number,
          seasonName: activeSeasonName,
          seasonColor: activeSeasonColor,
          arcId: arc ? arc.id : null,
          arcName: arc ? arc.name : '',
          arcColor: arc ? arc.color : '',
          number: ep.number,
          seriesNumber: ep.number,
          title: ep.title,
          score: ep.score
        });
      }
    });

    const allRated = [];
    const allSeasonSummaries = [];
    const allArcSummaries = [];
    let totalSeriesEpisodes = 0;
    let seasonsWithRatings = 0;
    let seriesNumberOffset = 0;
    let prevMaxSeriesNumber = 0;

    series.seasons.forEach((sea, seaIdx) => {
      totalSeriesEpisodes += sea.episodes.length;
      const seaColor = core.getSeasonColor(sea, seaIdx);
      const seaName = sea.name || '';
      const arcMap = new Map((sea.arcs || []).map((arc) => [arc.id, arc]));
      const seaRatedPoints = [];

      // Si una temporada reinicia la numeración (p. ej. 1..N), acumulamos el desplazamiento para mantener orden numérico continuo
      const firstEpNum = sea.episodes.length > 0
        ? Math.min(...sea.episodes.map((ep) => ep.number))
        : 1;
      if (seaIdx > 0 && firstEpNum <= prevMaxSeriesNumber) {
        seriesNumberOffset = prevMaxSeriesNumber;
      } else {
        seriesNumberOffset = 0;
      }

      let seaMaxSeriesNum = prevMaxSeriesNumber;
      sea.episodes.forEach((ep) => {
        const seriesNumber = seriesNumberOffset + ep.number;
        if (seriesNumber > seaMaxSeriesNum) {
          seaMaxSeriesNum = seriesNumber;
        }
        if (core.isRated(ep.score)) {
          const arc = ep.arcId ? arcMap.get(ep.arcId) : null;
          const pt = {
            episodeId: ep.id,
            seasonId: sea.id,
            seasonNumber: sea.number,
            seasonName: seaName,
            seasonColor: seaColor,
            arcId: arc ? arc.id : null,
            arcName: arc ? arc.name : '',
            arcColor: arc ? arc.color : '',
            number: ep.number,
            seriesNumber,
            title: ep.title,
            score: ep.score
          };
          seaRatedPoints.push(pt);
          allRated.push(pt);
        }
      });
      prevMaxSeriesNumber = seaMaxSeriesNum;

      if (seaRatedPoints.length > 0) seasonsWithRatings += 1;

      const seaScores = seaRatedPoints.map((p) => p.score);
      const seaAvg = seaScores.length > 0
        ? Math.round((seaScores.reduce((acc, v) => acc + v, 0) / seaScores.length) * 100) / 100
        : null;

      allSeasonSummaries.push({
        id: sea.id,
        number: sea.number,
        name: seaName,
        label: core.getSeasonLabel(sea, false, series),
        shortLabel: core.getSeasonLabel(sea, true, series),
        color: seaColor,
        totalEpisodes: sea.episodes.length,
        ratedCount: seaRatedPoints.length,
        avgScore: seaAvg,
        maxScore: seaScores.length > 0 ? Math.max(...seaScores) : null,
        minScore: seaScores.length > 0 ? Math.min(...seaScores) : null,
        ratedPoints: seaRatedPoints
      });

      allArcSummaries.push(...buildSeasonArcSummaries(sea, seaIdx, seaRatedPoints, series));
    });

    const seasonArcSummaries = buildSeasonArcSummaries(activeSeason, activeSeasonIdx, seasonRated, series);

    const seasonAvg = seasonRated.length
      ? seasonRated.reduce((acc, item) => acc + item.score, 0) / seasonRated.length
      : null;

    const seriesAvg = allRated.length
      ? allRated.reduce((acc, item) => acc + item.score, 0) / allRated.length
      : null;

    const selectedSeasons = typeof core.getSelectedSeasons === 'function'
      ? core.getSelectedSeasons(series, activeSeason, chartScope)
      : (chartScope === 'series' ? [...series.seasons] : [activeSeason]);

    let scopeRated;
    let scopeTotalEpisodes;
    let selectionAvg;

    if (chartScope === 'seasons') {
      const selectedIdSet = new Set(selectedSeasons.map((s) => s.id));
      scopeRated = allRated.filter((pt) => selectedIdSet.has(pt.seasonId));
      scopeTotalEpisodes = selectedSeasons.reduce((acc, sea) => acc + sea.episodes.length, 0);
      selectionAvg = scopeRated.length > 0
        ? scopeRated.reduce((acc, item) => acc + item.score, 0) / scopeRated.length
        : null;
    } else {
      const useSeriesData = chartScope === 'series' || (chartScope === 'compare' && series.seasons.length > 1);
      scopeRated = useSeriesData ? allRated : seasonRated;
      scopeTotalEpisodes = useSeriesData ? totalSeriesEpisodes : activeSeason.episodes.length;
      selectionAvg = useSeriesData ? seriesAvg : seasonAvg;
    }

    let maxScore = null;
    let minScore = null;
    let maxEpisodes = [];
    let minEpisodes = [];

    if (scopeRated.length > 0) {
      const scores = scopeRated.map((item) => item.score);
      maxScore = Math.max(...scores);
      minScore = Math.min(...scores);
      maxEpisodes = scopeRated.filter((item) => item.score === maxScore);
      minEpisodes = scopeRated.filter((item) => item.score === minScore);
    }

    const analytics = computeAnalytics(scopeRated);

    return {
      seasonRated,
      allRated,
      scopeRated,
      selectedSeasons,
      seasonAvg,
      seriesAvg,
      selectionAvg,
      seasonsWithRatings,
      maxScore,
      minScore,
      maxEpisodes,
      minEpisodes,
      seasonTotalEpisodes: activeSeason.episodes.length,
      totalSeriesEpisodes,
      scopeTotalEpisodes,
      seasonArcSummaries,
      allSeasonSummaries,
      allArcSummaries,
      analytics
    };
  }

  /**
   * Agrupa puntos consecutivos del gráfico en bandas/segmentos por arco o temporada.
   */
  function buildChartSegments(pointsData, series, activeSeason, chartScope) {
    if (!Array.isArray(pointsData) || pointsData.length === 0) return [];
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const selectedSeasons = chartScope === 'seasons' && typeof core.getSelectedSeasons === 'function'
      ? core.getSelectedSeasons(series, activeSeason, 'seasons')
      : (chartScope === 'series' ? seasons : [activeSeason]);
    const effectiveSingleSeason = chartScope === 'season'
      ? activeSeason
      : (chartScope === 'seasons' && selectedSeasons.length === 1 ? selectedSeasons[0] : null);
    const isSingleMode = Boolean(effectiveSingleSeason);
    const visibleSeasonCount = chartScope === 'seasons' ? selectedSeasons.length : seasons.length;

    if (isSingleMode) {
      const hasArcs = Array.isArray(effectiveSingleSeason?.arcs) && effectiveSingleSeason.arcs.length > 0;
      if (!hasArcs) return [];
    } else if (chartScope === 'series' || chartScope === 'seasons') {
      const hasAnyArc = pointsData.some((p) => Boolean(p.arcId));
      if (!hasAnyArc && visibleSeasonCount <= 1) return [];
    } else {
      return [];
    }

    const hasAnyArcInScope = pointsData.some((p) => Boolean(p.arcId));
    const seasonById = new Map(seasons.map((sea) => [sea.id, sea]));
    const labels = typeof core.getMediaLabels === 'function' ? core.getMediaLabels(series) : null;
    const defaultGroupName = labels ? labels.groupSingularCap : 'Arco';
    const unassignedLabel = labels ? `Sin ${labels.groupSingular}` : 'Sin arco';
    const sectionPrefix = labels ? labels.sectionPrefix : 'T';
    const palette = core.SEGMENT_PALETTE;
    const segments = [];

    pointsData.forEach((item, idx) => {
      let key;
      let kind;
      let id;
      let name;
      let color;

      if (isSingleMode) {
        if (item.arcId) {
          key = `arc:${item.arcId}`;
          kind = 'arc';
          id = item.arcId;
          name = item.arcName || defaultGroupName;
          color = item.arcColor || palette[0];
        } else {
          key = '__none__';
          kind = 'unassigned';
          id = null;
          name = unassignedLabel;
          color = null;
        }
      } else if (hasAnyArcInScope) {
        if (item.arcId) {
          key = `arc:${item.seasonId}:${item.arcId}`;
          kind = 'arc';
          id = item.arcId;
          name = item.arcName || defaultGroupName;
          color = item.arcColor || item.seasonColor || palette[0];
        } else if (visibleSeasonCount > 1) {
          const seaObj = seasonById.get(item.seasonId);
          key = `season:${item.seasonId}`;
          kind = 'season';
          id = item.seasonId;
          name = seaObj ? core.getSeasonLabel(seaObj, true, series) : `${sectionPrefix}${item.seasonNumber}`;
          color = item.seasonColor || palette[0];
        } else {
          key = '__none__';
          kind = 'unassigned';
          id = null;
          name = unassignedLabel;
          color = null;
        }
      } else {
        const seaObj = seasonById.get(item.seasonId);
        key = `season:${item.seasonId}`;
        kind = 'season';
        id = item.seasonId;
        name = seaObj ? core.getSeasonLabel(seaObj, true, series) : `${sectionPrefix}${item.seasonNumber}`;
        color = item.seasonColor || palette[0];
      }

      const last = segments[segments.length - 1];
      if (last && last.key === key) {
        last.endIdx = idx;
        last.count += 1;
        last.scoreSum += item.score;
        last.avgScore = Math.round((last.scoreSum / last.count) * 100) / 100;
      } else {
        segments.push({
          key,
          kind,
          id,
          seasonId: item.seasonId,
          seasonNumber: item.seasonNumber,
          name,
          color,
          startIdx: idx,
          endIdx: idx,
          count: 1,
          scoreSum: item.score,
          avgScore: Math.round(item.score * 100) / 100
        });
      }
    });

    return segments;
  }

  /**
   * Formatea la lista de capítulos, misiones o aspectos que obtuvieron el máximo o mínimo.
   */
  function formatExtremumLabels(items, includeSeason, series = null) {
    if (!items || items.length === 0) return 'Sin puntuaciones';
    const labels = typeof core.getMediaLabels === 'function' ? core.getMediaLabels(series) : null;
    const isAspects = Boolean(labels && labels.ratingMode === 'aspects');
    const isGameProgress = Boolean(labels && labels.mediaType === 'game' && labels.ratingMode === 'progress');

    const formatted = items.slice(0, 3).map((item) => {
      if (isAspects) {
        const aspectName = typeof item.title === 'string' && item.title.trim()
          ? item.title.trim()
          : `Aspecto ${item.number}`;
        if (!includeSeason) return aspectName;
        const secLabel = item.seasonName && item.seasonName.trim()
          ? item.seasonName.trim()
          : `Eval ${item.seasonNumber}`;
        return `${secLabel} · ${aspectName}`;
      }
      if (isGameProgress) {
        return includeSeason ? `P${item.seasonNumber} Misión ${item.number}` : `Misión ${item.number}`;
      }
      return includeSeason ? `T${item.seasonNumber} Cap ${item.number}` : `Cap ${item.number}`;
    });

    if (items.length > 3) {
      formatted.push(`+${items.length - 3} más`);
    }
    return formatted.join(', ');
  }

  const statsExports = {
    sanitizeChartPrefs,
    computeLinearTrend,
    computeMovingAverage,
    computeAnalytics,
    buildSeasonArcSummaries,
    computeStats,
    buildChartSegments,
    formatExtremumLabels
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = statsExports;
  }

  if (globalScope) {
    globalScope.SeriesTracker = globalScope.SeriesTracker || {};
    globalScope.SeriesTracker.model = Object.assign(globalScope.SeriesTracker.model || {}, statsExports);
  }
})(typeof window !== 'undefined' ? window : globalThis);
