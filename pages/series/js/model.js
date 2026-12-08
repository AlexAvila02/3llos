/**
 * Modelo de datos, validaciones y cálculos estadísticos del Series Tracker.
 * Compatible con navegador (window.SeriesTracker.model) y Node (module.exports).
 */
(function (globalScope) {
  const LEGACY_STORAGE_KEY = 'papubanda_series_tracker_v1';
  const SESSION_STORAGE_KEY = 'papubanda_series_session_v1';
  const LOCAL_DB_KEY = 'papubanda_series_local_db_v1';
  const CACHE_PREFIX = 'papubanda_series_cache_';
  const CHART_PREFS_STORAGE_KEY = 'papubanda_series_chart_prefs_v1';

  const DEFAULT_CHART_PREFS = Object.freeze({
    showMax: true,
    showMin: true,
    showAverage: true,
    showTrend: false,
    showMovingAvg: false,
    showValues: false,
    showSegments: true,
    chartType: 'smooth', // 'smooth' | 'line' | 'bar'
    yScaleMode: 'fixed'  // 'fixed' (0-10) | 'auto'
  });

  const MAX_ARCS_PER_SEASON = 40;
  const SEGMENT_PALETTE = Object.freeze([
    '#38bdf8',
    '#f472b6',
    '#a78bfa',
    '#34d399',
    '#fbbf24',
    '#fb923c',
    '#f87171',
    '#2dd4bf',
    '#818cf8',
    '#e879f9'
  ]);

  const COMPARE_PALETTE = Object.freeze([
    '#f472b6',
    '#38bdf8',
    '#c084fc',
    '#fbbf24',
    '#34d399',
    '#fb7185'
  ]);
  const MAX_COMPARE_ITEMS = 6;

  const RESERVED_SLUGS = new Set([
    'register',
    'login',
    'logout',
    'index',
    'users',
    'user',
    'profile',
    'profiles',
    'me',
    'admin',
    'api',
    'new',
    'create',
    'compare'
  ]);

  /**
   * Genera un identificador único breve para series, temporadas o capítulos.
   */
  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  /**
   * Escapa texto de usuario para insertarlo de forma segura en HTML.
   */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Normaliza un nombre de usuario en cliente replicando las reglas del servidor.
   */
  function normalizeUsernameClient(raw) {
    if (typeof raw !== 'string') {
      return { ok: false, error: 'Escribe un nombre de usuario válido.' };
    }
    const displayName = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    if (displayName.length < 2 || displayName.length > 24) {
      return { ok: false, error: 'El usuario debe tener entre 2 y 24 caracteres.' };
    }

    const slug = displayName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 24)
      .replace(/[-_]+$/g, '');

    if (!/^[a-z0-9][a-z0-9_-]{1,23}$/.test(slug)) {
      return { ok: false, error: 'Usa al menos 2 letras o números válidos.' };
    }

    if (RESERVED_SLUGS.has(slug)) {
      return { ok: false, error: 'Ese nombre de usuario está reservado. Elige otro.' };
    }

    return { ok: true, slug, displayName };
  }

  /**
   * Comprueba de forma segura si una puntuación es un número válido entre 0 y 10.
   */
  function isRated(score) {
    return typeof score === 'number' && !Number.isNaN(score) && Number.isFinite(score) && score >= 0 && score <= 10;
  }

  /**
   * Normaliza un valor numérico al rango [0, 10] aceptando coma o punto y hasta 2 decimales.
   */
  function normalizeScore(rawValue) {
    if (rawValue === null || rawValue === undefined) return null;
    const normalizedText = String(rawValue).trim().replace(',', '.');
    if (normalizedText === '') return null;
    const parsed = Number(normalizedText);
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) return null;
    const clamped = Math.min(10, Math.max(0, parsed));
    return Math.round(clamped * 100) / 100;
  }

  /**
   * Formatea una puntuación mostrando 2 decimales cuando corresponde y 1 decimal en el resto.
   */
  function formatScore(score) {
    if (!isRated(score)) return '—';
    const num = Number(score);
    const hasTwoDecimals = Math.round(num * 100) % 10 !== 0;
    return num.toFixed(hasTwoDecimals ? 2 : 1);
  }

  /**
   * Devuelve la clase CSS de color según la puntuación.
   */
  function getScoreColorClass(score) {
    if (!isRated(score)) return 'score-unrated';
    if (score >= 9.0) return 'score-master';
    if (score >= 7.5) return 'score-good';
    if (score >= 6.0) return 'score-ok';
    if (score >= 4.0) return 'score-weak';
    return 'score-bad';
  }

  /**
   * Devuelve el color hexadecimal correspondiente a una puntuación para el gráfico.
   */
  function getScoreHexColor(score) {
    if (!isRated(score)) return '#94a3b8';
    if (score >= 9.0) return '#fbbf24';
    if (score >= 7.5) return '#4ade80';
    if (score >= 6.0) return '#facc15';
    if (score >= 4.0) return '#fb923c';
    return '#f87171';
  }

  /**
   * Comprueba si una cadena es un color hexadecimal #rrggbb válido.
   */
  function isValidHexColor(str) {
    return typeof str === 'string' && /^#[0-9a-f]{6}$/i.test(str.trim());
  }

  /**
   * Normaliza un color hexadecimal #rrggbb o devuelve cadena vacía si no es válido.
   */
  function sanitizeHexColor(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim().toLowerCase();
    return /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed : '';
  }

  /**
   * Devuelve el color asignado a una temporada o un color automático de la paleta.
   */
  function getSeasonColor(season, seasonIdx = 0) {
    if (season && isValidHexColor(season.color)) {
      return season.color.trim().toLowerCase();
    }
    const idx = Math.max(0, Number(seasonIdx) || 0);
    return SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length];
  }

  /**
   * Devuelve la etiqueta legible de una temporada (con su nombre personalizado si tiene).
   */
  function getSeasonLabel(season, short = false) {
    const num = season && Number.isFinite(Number(season.number)) ? Number(season.number) : 1;
    const customName = season && typeof season.name === 'string' ? season.name.trim() : '';
    if (customName) {
      return short ? `T${num} · ${customName}` : `T${num}: ${customName}`;
    }
    return short ? `T${num}` : `Temporada ${num}`;
  }

  /**
   * Busca un arco por su identificador dentro de una temporada.
   */
  function getArcById(season, arcId) {
    if (!season || !Array.isArray(season.arcs) || !arcId) return null;
    return season.arcs.find((arc) => arc.id === arcId) || null;
  }

  /**
   * Calcula métricas y rango de capítulos pertenecientes a un arco dentro de una temporada.
   */
  function getArcEpisodeRange(season, arcId) {
    const episodes = Array.isArray(season?.episodes) ? season.episodes : [];
    const matching = episodes.filter((ep) => ep.arcId === arcId);
    if (matching.length === 0) {
      return {
        count: 0,
        ratedCount: 0,
        avgScore: null,
        maxScore: null,
        minScore: null,
        startEp: null,
        endEp: null
      };
    }

    const numbers = matching.map((ep) => ep.number);
    const rated = matching.filter((ep) => isRated(ep.score));
    const scores = rated.map((ep) => ep.score);
    const avgScore = scores.length > 0
      ? Math.round((scores.reduce((acc, v) => acc + v, 0) / scores.length) * 100) / 100
      : null;

    return {
      count: matching.length,
      ratedCount: rated.length,
      avgScore,
      maxScore: scores.length > 0 ? Math.max(...scores) : null,
      minScore: scores.length > 0 ? Math.min(...scores) : null,
      startEp: Math.min(...numbers),
      endEp: Math.max(...numbers)
    };
  }

  /**
   * Asigna un arco a todos los capítulos dentro de un rango inclusivo de números de episodio.
   */
  function assignArcRange(season, arcId, fromEpNum, toEpNum) {
    if (!season || !Array.isArray(season.episodes)) return;
    const from = Number(fromEpNum);
    const to = Number(toEpNum);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    const minEp = Math.min(from, to);
    const maxEp = Math.max(from, to);
    season.episodes.forEach((ep) => {
      if (ep.number >= minEp && ep.number <= maxEp) {
        ep.arcId = arcId || null;
      }
    });
  }

  /**
   * Crea un estado inicial limpio sin puntuaciones ficticias.
   */
  function createDefaultState() {
    const season1Id = generateId('season');
    const series1Id = generateId('series');
    return {
      activeSeriesId: series1Id,
      chartScope: 'season',
      episodeFilter: 'all',
      seriesList: [
        {
          id: series1Id,
          title: 'Mi primera serie',
          activeSeasonId: season1Id,
          seasons: [
            {
              id: season1Id,
              number: 1,
              name: '',
              color: '',
              arcs: [],
              episodes: [
                { id: generateId('ep'), number: 1, title: '', score: null, arcId: null },
                { id: generateId('ep'), number: 2, title: '', score: null, arcId: null },
                { id: generateId('ep'), number: 3, title: '', score: null, arcId: null }
              ]
            }
          ]
        }
      ]
    };
  }

  /**
   * Valida y repara cualquier estructura cargada desde servidor, caché o JSON importado.
   */
  function sanitizeState(raw) {
    if (!raw || !Array.isArray(raw.seriesList) || raw.seriesList.length === 0) {
      return createDefaultState();
    }

    const sanitizedSeries = raw.seriesList.map((s, sIdx) => {
      const src = s && typeof s === 'object' ? s : {};
      const seriesId = typeof src.id === 'string' && src.id ? src.id : generateId('series');
      const title = typeof src.title === 'string' ? src.title : `Serie ${sIdx + 1}`;
      const rawSeasons = Array.isArray(src.seasons) && src.seasons.length > 0
        ? src.seasons
        : [{ id: generateId('season'), number: 1, name: '', color: '', arcs: [], episodes: [] }];

      const seasons = rawSeasons.map((sea, seaIdx) => {
        const seaSrc = sea && typeof sea === 'object' ? sea : {};
        const seasonId = typeof seaSrc.id === 'string' && seaSrc.id ? seaSrc.id : generateId('season');
        const seasonNum = Number.isFinite(Number(seaSrc.number)) && Number(seaSrc.number) > 0
          ? Math.floor(Number(seaSrc.number))
          : seaIdx + 1;
        const seasonName = typeof seaSrc.name === 'string'
          ? seaSrc.name.trim().slice(0, 60)
          : '';
        const seasonColor = sanitizeHexColor(seaSrc.color);

        const seenArcIds = new Set();
        const rawArcs = Array.isArray(seaSrc.arcs) ? seaSrc.arcs.slice(0, MAX_ARCS_PER_SEASON) : [];
        const arcs = [];
        rawArcs.forEach((arc, arcIdx) => {
          const arcSrc = arc && typeof arc === 'object' ? arc : {};
          let arcId = typeof arcSrc.id === 'string' && arcSrc.id.trim()
            ? arcSrc.id.trim().slice(0, 64)
            : generateId('arc');
          if (seenArcIds.has(arcId)) {
            arcId = generateId('arc');
          }
          seenArcIds.add(arcId);

          const rawArcName = typeof arcSrc.name === 'string' ? arcSrc.name.trim().slice(0, 60) : '';
          const arcName = rawArcName || `Arco ${arcIdx + 1}`;
          const arcColor = sanitizeHexColor(arcSrc.color) || SEGMENT_PALETTE[arcIdx % SEGMENT_PALETTE.length];
          arcs.push({ id: arcId, name: arcName, color: arcColor });
        });

        const validArcIds = new Set(arcs.map((a) => a.id));
        const rawEps = Array.isArray(seaSrc.episodes) ? seaSrc.episodes : [];
        const episodes = rawEps.map((ep, epIdx) => {
          const epSrc = ep && typeof ep === 'object' ? ep : {};
          const arcId = typeof epSrc.arcId === 'string' && validArcIds.has(epSrc.arcId)
            ? epSrc.arcId
            : null;
          return {
            id: typeof epSrc.id === 'string' && epSrc.id ? epSrc.id : generateId('ep'),
            number: Number.isFinite(Number(epSrc.number)) && Number(epSrc.number) > 0
              ? Math.floor(Number(epSrc.number))
              : epIdx + 1,
            title: typeof epSrc.title === 'string' ? epSrc.title : '',
            score: normalizeScore(epSrc.score),
            arcId
          };
        });

        return { id: seasonId, number: seasonNum, name: seasonName, color: seasonColor, arcs, episodes };
      });

      const hasActiveSeason = seasons.some((sea) => sea.id === src.activeSeasonId);
      return {
        id: seriesId,
        title,
        activeSeasonId: hasActiveSeason ? src.activeSeasonId : seasons[0].id,
        seasons
      };
    });

    const hasActiveSeries = sanitizedSeries.some((s) => s.id === raw.activeSeriesId);
    const chartScope = ['season', 'series', 'compare'].includes(raw.chartScope) ? raw.chartScope : 'season';
    const episodeFilter = ['all', 'rated', 'unrated'].includes(raw.episodeFilter)
      ? raw.episodeFilter
      : 'all';

    return {
      activeSeriesId: hasActiveSeries ? raw.activeSeriesId : sanitizedSeries[0].id,
      chartScope,
      episodeFilter,
      seriesList: sanitizedSeries
    };
  }

  /**
   * Calcula resumen estadístico compacto de un perfil (equivalente al backend).
   */
  function computeProfileSummaryClient(slug, displayName, data, createdAt, updatedAt) {
    const seriesList = Array.isArray(data?.seriesList) ? data.seriesList : [];
    let ratedCount = 0;
    let totalEpisodes = 0;
    let scoreSum = 0;
    let topSeriesTitle = '';
    let topSeriesRatedCount = -1;

    for (const s of seriesList) {
      let sRated = 0;
      const seasons = Array.isArray(s?.seasons) ? s.seasons : [];
      for (const sea of seasons) {
        const eps = Array.isArray(sea?.episodes) ? sea.episodes : [];
        totalEpisodes += eps.length;
        for (const ep of eps) {
          if (isRated(ep?.score)) {
            ratedCount += 1;
            sRated += 1;
            scoreSum += ep.score;
          }
        }
      }
      const title = typeof s?.title === 'string' ? s.title.trim() : '';
      if (title && sRated > topSeriesRatedCount) {
        topSeriesRatedCount = sRated;
        topSeriesTitle = title;
      }
    }

    return {
      slug,
      displayName,
      seriesCount: seriesList.length,
      ratedCount,
      totalEpisodes,
      avgScore: ratedCount > 0 ? Math.round((scoreSum / ratedCount) * 100) / 100 : null,
      topSeriesTitle: topSeriesTitle.slice(0, 40),
      createdAt,
      updatedAt
    };
  }

  /**
   * Normaliza las preferencias visuales del gráfico garantizando valores válidos.
   */
  function sanitizeChartPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      showMax: typeof src.showMax === 'boolean' ? src.showMax : DEFAULT_CHART_PREFS.showMax,
      showMin: typeof src.showMin === 'boolean' ? src.showMin : DEFAULT_CHART_PREFS.showMin,
      showAverage: typeof src.showAverage === 'boolean' ? src.showAverage : DEFAULT_CHART_PREFS.showAverage,
      showTrend: typeof src.showTrend === 'boolean' ? src.showTrend : DEFAULT_CHART_PREFS.showTrend,
      showMovingAvg: typeof src.showMovingAvg === 'boolean' ? src.showMovingAvg : DEFAULT_CHART_PREFS.showMovingAvg,
      showValues: typeof src.showValues === 'boolean' ? src.showValues : DEFAULT_CHART_PREFS.showValues,
      showSegments: typeof src.showSegments === 'boolean' ? src.showSegments : DEFAULT_CHART_PREFS.showSegments,
      chartType: ['smooth', 'line', 'bar'].includes(src.chartType) ? src.chartType : DEFAULT_CHART_PREFS.chartType,
      yScaleMode: ['fixed', 'auto'].includes(src.yScaleMode) ? src.yScaleMode : DEFAULT_CHART_PREFS.yScaleMode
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
  function buildSeasonArcSummaries(season, seasonIdx, seasonRatedPoints) {
    const arcs = Array.isArray(season?.arcs) ? season.arcs : [];
    return arcs.map((arc) => {
      const range = getArcEpisodeRange(season, arc.id);
      const ratedPoints = seasonRatedPoints.filter((p) => p.arcId === arc.id);
      return {
        id: arc.id,
        seasonId: season.id,
        seasonNumber: season.number,
        seasonLabel: getSeasonLabel(season, true),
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
    const activeSeasonColor = getSeasonColor(activeSeason, activeSeasonIdx);
    const activeSeasonName = activeSeason.name || '';
    const activeArcMap = new Map((activeSeason.arcs || []).map((arc) => [arc.id, arc]));

    const seasonRated = [];
    activeSeason.episodes.forEach((ep) => {
      if (isRated(ep.score)) {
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

    series.seasons.forEach((sea, seaIdx) => {
      totalSeriesEpisodes += sea.episodes.length;
      const seaColor = getSeasonColor(sea, seaIdx);
      const seaName = sea.name || '';
      const arcMap = new Map((sea.arcs || []).map((arc) => [arc.id, arc]));
      const seaRatedPoints = [];

      sea.episodes.forEach((ep) => {
        if (isRated(ep.score)) {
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
            title: ep.title,
            score: ep.score
          };
          seaRatedPoints.push(pt);
          allRated.push(pt);
        }
      });

      if (seaRatedPoints.length > 0) seasonsWithRatings += 1;

      const seaScores = seaRatedPoints.map((p) => p.score);
      const seaAvg = seaScores.length > 0
        ? Math.round((seaScores.reduce((acc, v) => acc + v, 0) / seaScores.length) * 100) / 100
        : null;

      allSeasonSummaries.push({
        id: sea.id,
        number: sea.number,
        name: seaName,
        label: getSeasonLabel(sea, false),
        shortLabel: getSeasonLabel(sea, true),
        color: seaColor,
        totalEpisodes: sea.episodes.length,
        ratedCount: seaRatedPoints.length,
        avgScore: seaAvg,
        maxScore: seaScores.length > 0 ? Math.max(...seaScores) : null,
        minScore: seaScores.length > 0 ? Math.min(...seaScores) : null,
        ratedPoints: seaRatedPoints
      });

      allArcSummaries.push(...buildSeasonArcSummaries(sea, seaIdx, seaRatedPoints));
    });

    const seasonArcSummaries = buildSeasonArcSummaries(activeSeason, activeSeasonIdx, seasonRated);

    const seasonAvg = seasonRated.length
      ? seasonRated.reduce((acc, item) => acc + item.score, 0) / seasonRated.length
      : null;

    const seriesAvg = allRated.length
      ? allRated.reduce((acc, item) => acc + item.score, 0) / allRated.length
      : null;

    const useSeriesData = chartScope === 'series' || (chartScope === 'compare' && series.seasons.length > 1);
    const scopeRated = useSeriesData ? allRated : seasonRated;
    const scopeTotalEpisodes = useSeriesData
      ? totalSeriesEpisodes
      : activeSeason.episodes.length;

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
      seasonAvg,
      seriesAvg,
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

    if (chartScope === 'season') {
      const hasArcs = Array.isArray(activeSeason?.arcs) && activeSeason.arcs.length > 0;
      if (!hasArcs) return [];
    } else if (chartScope === 'series') {
      const hasAnyArc = pointsData.some((p) => Boolean(p.arcId));
      if (!hasAnyArc && seasons.length <= 1) return [];
    } else {
      return [];
    }

    const hasAnyArcInScope = pointsData.some((p) => Boolean(p.arcId));
    const seasonById = new Map(seasons.map((sea) => [sea.id, sea]));
    const segments = [];

    pointsData.forEach((item, idx) => {
      let key;
      let kind;
      let id;
      let name;
      let color;

      if (chartScope === 'season') {
        if (item.arcId) {
          key = `arc:${item.arcId}`;
          kind = 'arc';
          id = item.arcId;
          name = item.arcName || 'Arco';
          color = item.arcColor || SEGMENT_PALETTE[0];
        } else {
          key = '__none__';
          kind = 'unassigned';
          id = null;
          name = 'Sin arco';
          color = null;
        }
      } else if (hasAnyArcInScope) {
        if (item.arcId) {
          key = `arc:${item.seasonId}:${item.arcId}`;
          kind = 'arc';
          id = item.arcId;
          name = item.arcName || 'Arco';
          color = item.arcColor || item.seasonColor || SEGMENT_PALETTE[0];
        } else if (seasons.length > 1) {
          const seaObj = seasonById.get(item.seasonId);
          key = `season:${item.seasonId}`;
          kind = 'season';
          id = item.seasonId;
          name = seaObj ? getSeasonLabel(seaObj, true) : `T${item.seasonNumber}`;
          color = item.seasonColor || SEGMENT_PALETTE[0];
        } else {
          key = '__none__';
          kind = 'unassigned';
          id = null;
          name = 'Sin arco';
          color = null;
        }
      } else {
        const seaObj = seasonById.get(item.seasonId);
        key = `season:${item.seasonId}`;
        kind = 'season';
        id = item.seasonId;
        name = seaObj ? getSeasonLabel(seaObj, true) : `T${item.seasonNumber}`;
        color = item.seasonColor || SEGMENT_PALETTE[0];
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
   * Formatea la lista de capítulos que obtuvieron el máximo o mínimo.
   */
  function formatExtremumLabels(items, includeSeason) {
    if (!items || items.length === 0) return 'Sin puntuaciones';
    const labels = items.slice(0, 3).map((item) =>
      includeSeason ? `T${item.seasonNumber} Cap ${item.number}` : `Cap ${item.number}`
    );
    if (items.length > 3) {
      labels.push(`+${items.length - 3} más`);
    }
    return labels.join(', ');
  }

  /**
   * Normaliza el título de una serie para detectar coincidencias entre usuarios.
   */
  function normalizeSeriesTitle(title) {
    return String(title || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  /**
   * Construye un catálogo plano de todas las series subidas por los usuarios
   * con sus estadísticas completas para el comparador y ranking global.
   */
  function buildSeriesCatalog(profiles) {
    if (!Array.isArray(profiles)) return [];
    const entries = [];

    profiles.forEach((profile) => {
      if (!profile || typeof profile.slug !== 'string' || !profile.slug) return;
      const sanitized = sanitizeState(profile.data);

      sanitized.seriesList.forEach((series) => {
        const seasons = Array.isArray(series.seasons) ? series.seasons : [];
        const ratedPoints = [];
        const seasonSummaries = [];
        const arcSummaries = [];
        let totalEpisodes = 0;

        seasons.forEach((sea, seaIdx) => {
          const episodes = Array.isArray(sea.episodes) ? sea.episodes : [];
          totalEpisodes += episodes.length;
          const seaColor = getSeasonColor(sea, seaIdx);
          const arcMap = new Map((sea.arcs || []).map((arc) => [arc.id, arc]));
          const seaRatedPoints = [];

          episodes.forEach((ep) => {
            if (isRated(ep.score)) {
              const arc = ep.arcId ? arcMap.get(ep.arcId) : null;
              const pointObj = {
                seasonId: sea.id,
                seasonNumber: sea.number,
                seasonColor: seaColor,
                arcId: arc ? arc.id : null,
                arcName: arc ? arc.name : '',
                arcColor: arc ? arc.color : '',
                number: ep.number,
                title: ep.title || '',
                score: ep.score,
                globalIndex: ratedPoints.length + 1
              };
              seaRatedPoints.push(pointObj);
              ratedPoints.push(pointObj);
            }
          });

          const seaScores = seaRatedPoints.map((p) => p.score);
          const seaAvg = seaScores.length > 0
            ? Math.round((seaScores.reduce((acc, v) => acc + v, 0) / seaScores.length) * 100) / 100
            : null;

          seasonSummaries.push({
            id: sea.id,
            number: sea.number,
            name: sea.name || '',
            label: getSeasonLabel(sea, false),
            shortLabel: getSeasonLabel(sea, true),
            color: seaColor,
            ratedCount: seaRatedPoints.length,
            totalEpisodes: episodes.length,
            avgScore: seaAvg,
            maxScore: seaScores.length > 0 ? Math.max(...seaScores) : null,
            minScore: seaScores.length > 0 ? Math.min(...seaScores) : null,
            ratedPoints: seaRatedPoints
          });

          arcSummaries.push(...buildSeasonArcSummaries(sea, seaIdx, seaRatedPoints));
        });

        const ratedCount = ratedPoints.length;
        const avgScore = ratedCount > 0
          ? Math.round((ratedPoints.reduce((acc, p) => acc + p.score, 0) / ratedCount) * 100) / 100
          : null;

        let maxScore = null;
        let minScore = null;
        let maxEpisodes = [];
        let minEpisodes = [];
        if (ratedCount > 0) {
          const scores = ratedPoints.map((p) => p.score);
          maxScore = Math.max(...scores);
          minScore = Math.min(...scores);
          maxEpisodes = ratedPoints.filter((p) => p.score === maxScore);
          minEpisodes = ratedPoints.filter((p) => p.score === minScore);
        }

        const analytics = computeAnalytics(ratedPoints);
        const includeSeason = seasons.length > 1;
        const cleanTitle = (series.title || '').trim() || 'Serie sin título';

        entries.push({
          key: `${profile.slug}::${series.id}`,
          userSlug: profile.slug,
          userDisplayName: profile.displayName || profile.slug,
          updatedAt: profile.updatedAt || null,
          seriesId: series.id,
          title: cleanTitle,
          normalizedTitle: normalizeSeriesTitle(cleanTitle),
          seasonsCount: seasons.length,
          totalEpisodes,
          ratedCount,
          avgScore,
          maxScore,
          minScore,
          maxLabel: formatExtremumLabels(maxEpisodes, includeSeason),
          minLabel: formatExtremumLabels(minEpisodes, includeSeason),
          median: analytics.median,
          stdDev: analytics.stdDev,
          spread: analytics.spread,
          consistencyLabel: analytics.consistencyLabel,
          trend: analytics.trend,
          seasonSummaries,
          arcSummaries,
          ratedPoints
        });
      });
    });

    entries.sort((a, b) => {
      const aRated = a.ratedCount > 0 ? 1 : 0;
      const bRated = b.ratedCount > 0 ? 1 : 0;
      if (aRated !== bRated) return bRated - aRated;
      if (a.avgScore !== null && b.avgScore !== null && a.avgScore !== b.avgScore) {
        return b.avgScore - a.avgScore;
      }
      if (a.ratedCount !== b.ratedCount) return b.ratedCount - a.ratedCount;
      return a.title.localeCompare(b.title, 'es');
    });

    return entries;
  }

  /**
   * Construye un catálogo ampliado de series completas, temporadas individuales y arcos
   * comparables entre sí en el Comparador Global.
   */
  function buildCompareItemsCatalog(seriesCatalog) {
    const seriesItems = [];
    const seasonItems = [];
    const arcItems = [];
    const byKey = new Map();

    const registerItem = (bucket, item) => {
      bucket.push(item);
      byKey.set(item.key, item);
    };

    (Array.isArray(seriesCatalog) ? seriesCatalog : []).forEach((entry) => {
      const seriesItem = {
        ...entry,
        itemType: 'series',
        parentKey: entry.key,
        seriesTitle: entry.title,
        shortTitle: entry.title,
        badgeLabel: 'Serie completa',
        preferredColor: null
      };
      registerItem(seriesItems, seriesItem);

      const seasons = Array.isArray(entry.seasonSummaries) ? entry.seasonSummaries : [];
      seasons.forEach((sea) => {
        const seaRatedPoints = Array.isArray(sea.ratedPoints) ? sea.ratedPoints : [];
        const seaAnalytics = computeAnalytics(seaRatedPoints);
        const maxEps = sea.maxScore !== null ? seaRatedPoints.filter((p) => p.score === sea.maxScore) : [];
        const minEps = sea.minScore !== null ? seaRatedPoints.filter((p) => p.score === sea.minScore) : [];
        const seaKey = `${entry.userSlug}::${entry.seriesId}::season::${sea.id}`;

        registerItem(seasonItems, {
          key: seaKey,
          parentKey: entry.key,
          itemType: 'season',
          userSlug: entry.userSlug,
          userDisplayName: entry.userDisplayName,
          updatedAt: entry.updatedAt,
          seriesId: entry.seriesId,
          seasonId: sea.id,
          seasonNumber: sea.number,
          title: `${entry.title} · ${sea.shortLabel}`,
          shortTitle: sea.shortLabel,
          seriesTitle: entry.title,
          badgeLabel: sea.shortLabel,
          normalizedTitle: entry.normalizedTitle,
          preferredColor: sea.color || null,
          seasonsCount: 1,
          totalEpisodes: sea.totalEpisodes,
          ratedCount: sea.ratedCount,
          avgScore: sea.avgScore,
          maxScore: sea.maxScore,
          minScore: sea.minScore,
          maxLabel: formatExtremumLabels(maxEps, false),
          minLabel: formatExtremumLabels(minEps, false),
          median: seaAnalytics.median,
          stdDev: seaAnalytics.stdDev,
          spread: seaAnalytics.spread,
          consistencyLabel: seaAnalytics.consistencyLabel,
          trend: seaAnalytics.trend,
          seasonSummaries: [sea],
          arcSummaries: [],
          ratedPoints: seaRatedPoints
        });
      });

      const arcs = Array.isArray(entry.arcSummaries) ? entry.arcSummaries : [];
      arcs.forEach((arc) => {
        const arcRatedPoints = Array.isArray(arc.ratedPoints) ? arc.ratedPoints : [];
        const arcAnalytics = computeAnalytics(arcRatedPoints);
        const maxEps = arc.maxScore !== null ? arcRatedPoints.filter((p) => p.score === arc.maxScore) : [];
        const minEps = arc.minScore !== null ? arcRatedPoints.filter((p) => p.score === arc.minScore) : [];
        const arcKey = `${entry.userSlug}::${entry.seriesId}::arc::${arc.seasonId}::${arc.id}`;

        registerItem(arcItems, {
          key: arcKey,
          parentKey: entry.key,
          itemType: 'arc',
          userSlug: entry.userSlug,
          userDisplayName: entry.userDisplayName,
          updatedAt: entry.updatedAt,
          seriesId: entry.seriesId,
          seasonId: arc.seasonId,
          seasonNumber: arc.seasonNumber,
          arcId: arc.id,
          title: `${entry.title} · ${arc.name}`,
          shortTitle: arc.name,
          seriesTitle: entry.title,
          badgeLabel: `Arco · T${arc.seasonNumber}`,
          normalizedTitle: entry.normalizedTitle,
          preferredColor: arc.color || null,
          seasonsCount: 1,
          totalEpisodes: arc.totalEpisodes,
          ratedCount: arc.ratedCount,
          avgScore: arc.avgScore,
          maxScore: arc.maxScore,
          minScore: arc.minScore,
          maxLabel: formatExtremumLabels(maxEps, false),
          minLabel: formatExtremumLabels(minEps, false),
          median: arcAnalytics.median,
          stdDev: arcAnalytics.stdDev,
          spread: arcAnalytics.spread,
          consistencyLabel: arcAnalytics.consistencyLabel,
          trend: arcAnalytics.trend,
          seasonSummaries: [{
            id: arc.seasonId,
            number: arc.seasonNumber,
            name: arc.name,
            label: arc.name,
            shortLabel: arc.name,
            color: arc.color,
            ratedCount: arc.ratedCount,
            totalEpisodes: arc.totalEpisodes,
            avgScore: arc.avgScore,
            maxScore: arc.maxScore,
            minScore: arc.minScore,
            ratedPoints: arcRatedPoints
          }],
          arcSummaries: [arc],
          ratedPoints: arcRatedPoints
        });
      });
    });

    const sortBucket = (arr) => arr.sort((a, b) => {
      const aRated = a.ratedCount > 0 ? 1 : 0;
      const bRated = b.ratedCount > 0 ? 1 : 0;
      if (aRated !== bRated) return bRated - aRated;
      if (a.avgScore !== null && b.avgScore !== null && a.avgScore !== b.avgScore) {
        return b.avgScore - a.avgScore;
      }
      if (a.ratedCount !== b.ratedCount) return b.ratedCount - a.ratedCount;
      return a.title.localeCompare(b.title, 'es');
    });

    sortBucket(seasonItems);
    sortBucket(arcItems);
    const allItems = [...seriesItems, ...seasonItems, ...arcItems];
    sortBucket(allItems);

    return {
      seriesItems,
      seasonItems,
      arcItems,
      allItems,
      byKey
    };
  }

  /**
   * Agrupa series con el mismo título normalizado puntuadas por al menos 2 usuarios distintos.
   */
  function groupSharedSeries(entries) {
    if (!Array.isArray(entries)) return [];
    const groupsMap = new Map();

    entries.forEach((entry) => {
      if (!entry || entry.ratedCount <= 0) return;
      const norm = entry.normalizedTitle;
      if (!norm || norm.length < 2 || norm === 'mi primera serie') return;
      if (!groupsMap.has(norm)) {
        groupsMap.set(norm, []);
      }
      groupsMap.get(norm).push(entry);
    });

    const groups = [];
    groupsMap.forEach((groupEntries, normalizedTitle) => {
      const distinctUsers = new Set(groupEntries.map((e) => e.userSlug));
      if (distinctUsers.size < 2) return;
      const avgScore = Math.round(
        (groupEntries.reduce((acc, e) => acc + (e.avgScore || 0), 0) / groupEntries.length) * 100
      ) / 100;
      groups.push({
        normalizedTitle,
        displayTitle: groupEntries[0].title,
        entries: groupEntries,
        userCount: distinctUsers.size,
        avgScore
      });
    });

    groups.sort((a, b) => {
      if (a.userCount !== b.userCount) return b.userCount - a.userCount;
      return (b.avgScore || 0) - (a.avgScore || 0);
    });

    return groups;
  }

  /**
   * Calcula una comparativa directa cara a cara entre exactamente 2 series puntuadas.
   */
  function computeHeadToHead(entryA, entryB) {
    if (!entryA || !entryB || entryA.ratedCount === 0 || entryB.ratedCount === 0) {
      return null;
    }

    const avgDiff = Math.round((entryA.avgScore - entryB.avgScore) * 100) / 100;
    const commonCount = Math.min(entryA.ratedPoints.length, entryB.ratedPoints.length);
    let winsA = 0;
    let winsB = 0;
    let ties = 0;

    for (let i = 0; i < commonCount; i += 1) {
      const diff = entryA.ratedPoints[i].score - entryB.ratedPoints[i].score;
      if (diff > 0.001) winsA += 1;
      else if (diff < -0.001) winsB += 1;
      else ties += 1;
    }

    return {
      avgDiff,
      commonCount,
      winsA,
      winsB,
      ties,
      sameTitle: Boolean(entryA.normalizedTitle && entryA.normalizedTitle === entryB.normalizedTitle)
    };
  }

  const modelExports = {
    LEGACY_STORAGE_KEY,
    SESSION_STORAGE_KEY,
    LOCAL_DB_KEY,
    CACHE_PREFIX,
    CHART_PREFS_STORAGE_KEY,
    DEFAULT_CHART_PREFS,
    MAX_ARCS_PER_SEASON,
    SEGMENT_PALETTE,
    COMPARE_PALETTE,
    MAX_COMPARE_ITEMS,
    RESERVED_SLUGS,
    generateId,
    escapeHtml,
    normalizeUsernameClient,
    isRated,
    normalizeScore,
    formatScore,
    getScoreColorClass,
    getScoreHexColor,
    isValidHexColor,
    sanitizeHexColor,
    getSeasonColor,
    getSeasonLabel,
    getArcById,
    getArcEpisodeRange,
    assignArcRange,
    createDefaultState,
    sanitizeState,
    sanitizeChartPrefs,
    computeLinearTrend,
    computeMovingAverage,
    computeAnalytics,
    computeProfileSummaryClient,
    computeStats,
    buildChartSegments,
    formatExtremumLabels,
    normalizeSeriesTitle,
    buildSeriesCatalog,
    buildCompareItemsCatalog,
    groupSharedSeries,
    computeHeadToHead
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = modelExports;
  }

  if (globalScope) {
    globalScope.SeriesTracker = globalScope.SeriesTracker || {};
    globalScope.SeriesTracker.model = modelExports;
  }
})(typeof window !== 'undefined' ? window : globalThis);
