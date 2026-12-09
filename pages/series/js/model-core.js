/**
 * Núcleo del modelo de datos del Series Tracker: constantes, formateo, validación,
 * saneamiento de estado y manejo de arcos/temporadas.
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
    showSeasonPrefix: false,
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
          finalScore: null,
          activeSeasonId: season1Id,
          selectedSeasonIds: [season1Id],
          seasons: [
            {
              id: season1Id,
              number: 1,
              name: '',
              color: '',
              finalScore: null,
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

        return {
          id: seasonId,
          number: seasonNum,
          name: seasonName,
          color: seasonColor,
          finalScore: normalizeScore(seaSrc.finalScore),
          arcs,
          episodes
        };
      });

      const hasActiveSeason = seasons.some((sea) => sea.id === src.activeSeasonId);
      const activeSeasonId = hasActiveSeason ? src.activeSeasonId : seasons[0].id;
      const validSeasonIds = new Set(seasons.map((sea) => sea.id));
      const seenSelectedIds = new Set();
      const rawSelected = Array.isArray(src.selectedSeasonIds) ? src.selectedSeasonIds : [];
      const selectedSeasonIds = [];
      rawSelected.forEach((id) => {
        if (typeof id === 'string' && validSeasonIds.has(id) && !seenSelectedIds.has(id)) {
          seenSelectedIds.add(id);
          selectedSeasonIds.push(id);
        }
      });
      if (selectedSeasonIds.length === 0) {
        selectedSeasonIds.push(activeSeasonId);
      }

      return {
        id: seriesId,
        title,
        finalScore: normalizeScore(src.finalScore),
        activeSeasonId,
        selectedSeasonIds,
        seasons
      };
    });

    const hasActiveSeries = sanitizedSeries.some((s) => s.id === raw.activeSeriesId);
    const chartScope = ['season', 'seasons', 'series', 'compare'].includes(raw.chartScope) ? raw.chartScope : 'season';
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
   * Devuelve las temporadas activas según el alcance seleccionado ('season', 'seasons', 'series', 'compare').
   */
  function getSelectedSeasons(series, activeSeason, chartScope) {
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    if (seasons.length === 0) return [];
    const fallback = activeSeason && seasons.some((s) => s.id === activeSeason.id)
      ? activeSeason
      : seasons[0];

    if (chartScope === 'season') {
      return [fallback];
    }
    if (chartScope === 'seasons') {
      const selectedSet = new Set(Array.isArray(series?.selectedSeasonIds) ? series.selectedSeasonIds : []);
      const matching = seasons.filter((s) => selectedSet.has(s.id));
      return matching.length > 0 ? matching : [fallback];
    }
    return [...seasons];
  }

  /**
   * Formatea una descripción clara y concisa de la(s) temporada(s) o alcance representado.
   */
  function formatSeasonsScopeLabel(series, activeSeason, chartScope, selectedSeasonsArg = null) {
    if (chartScope === 'series') {
      return 'Toda la serie';
    }
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const list = Array.isArray(selectedSeasonsArg) && selectedSeasonsArg.length > 0
      ? selectedSeasonsArg
      : getSelectedSeasons(series, activeSeason, chartScope);

    if (list.length <= 1) {
      return getSeasonLabel(list[0] || activeSeason, false);
    }
    if (seasons.length > 1 && list.length >= seasons.length) {
      return 'Toda la serie';
    }

    const nums = list
      .map((s) => Number(s.number))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return 'Temporadas seleccionadas';
    if (nums.length === 2) {
      return `Temporadas ${nums[0]} y ${nums[1]}`;
    }

    let isConsecutive = true;
    for (let i = 1; i < nums.length; i += 1) {
      if (nums[i] !== nums[i - 1] + 1) {
        isConsecutive = false;
        break;
      }
    }
    if (isConsecutive) {
      return `Temporadas ${nums[0]}–${nums[nums.length - 1]}`;
    }
    return `Temporadas ${nums.slice(0, -1).join(', ')} y ${nums[nums.length - 1]}`;
  }

  /**
   * Resuelve qué nota final corresponde editar y mostrar según el alcance activo
   * o la selección explícita del usuario ('auto', 'season', 'series').
   */
  function getEffectiveFinalScore(series, activeSeason, chartScope, targetOverride = 'auto') {
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const selected = getSelectedSeasons(series, activeSeason, chartScope);
    const autoSingleSeason = chartScope === 'season' || (chartScope === 'seasons' && selected.length === 1);
    const useSeasonTarget = targetOverride === 'season'
      ? true
      : (targetOverride === 'series' ? false : autoSingleSeason);

    if (useSeasonTarget) {
      const singleSelectedSeason = chartScope === 'seasons' && selected.length === 1 ? selected[0] : null;
      const targetSeason = singleSelectedSeason || activeSeason || selected[0] || seasons[0];
      const rawScore = targetSeason ? targetSeason.finalScore : null;
      return {
        score: isRated(rawScore) ? rawScore : null,
        targetType: 'season',
        season: targetSeason || null,
        badge: targetSeason ? `T${targetSeason.number}` : 'Temp'
      };
    }

    return {
      score: isRated(series?.finalScore) ? series.finalScore : null,
      targetType: 'series',
      season: null,
      badge: 'Serie'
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

  const coreExports = {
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
    getSelectedSeasons,
    formatSeasonsScopeLabel,
    getEffectiveFinalScore,
    getArcById,
    getArcEpisodeRange,
    assignArcRange,
    createDefaultState,
    sanitizeState,
    computeProfileSummaryClient
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreExports;
  }

  if (globalScope) {
    globalScope.SeriesTracker = globalScope.SeriesTracker || {};
    globalScope.SeriesTracker.model = Object.assign(globalScope.SeriesTracker.model || {}, coreExports);
  }
})(typeof window !== 'undefined' ? window : globalThis);
