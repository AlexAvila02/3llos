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
    aspectsChartType: 'bar', // 'smooth' | 'line' | 'bar'
    yScaleMode: 'fixed'  // 'fixed' (0-10) | 'auto'
  });

  const MEDIA_TYPES = Object.freeze(['series', 'game']);
  const GAME_RATING_MODES = Object.freeze(['progress', 'aspects']);
  const DEFAULT_GAME_ASPECTS = Object.freeze([
    'Jugabilidad',
    'Historia / Narrativa',
    'Gráficos / Arte',
    'Banda sonora / Audio',
    'Diseño de niveles',
    'Rendimiento / Pulido'
  ]);
  const EXTRA_GAME_ASPECTS = Object.freeze([
    'Rejugabilidad',
    'Dirección artística',
    'Dificultad / Balance',
    'Multijugador',
    'Exploración',
    'Contenido / Duración'
  ]);
  const EXTRA_RATING_FIELDS = Object.freeze([
    Object.freeze({ key: 'soundtrack', label: 'Banda sonora', icon: '🎵' }),
    Object.freeze({ key: 'opening', label: 'Opening', icon: '🎬' }),
    Object.freeze({ key: 'animation', label: 'Animación', icon: '✨' })
  ]);

  const MAX_ARCS_PER_SEASON = 40;
  const MAX_OPENINGS = 50;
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
   * Crea un objeto vacío de puntuaciones extra (banda sonora, opening(s), animación).
   */
  function createEmptyExtraScores() {
    return {
      soundtrack: null,
      opening: null,
      openings: [],
      animation: null
    };
  }

  /**
   * Sanea la lista de openings puntuados (Opening 1..MAX_OPENINGS) o migra el campo legado `opening`.
   */
  function sanitizeOpeningsList(rawOpenings, legacyOpening) {
    if (Array.isArray(rawOpenings)) {
      const byNumber = new Map();
      const limit = MAX_OPENINGS * 2;
      for (let i = 0; i < rawOpenings.length && i < limit; i += 1) {
        const item = rawOpenings[i];
        const num = Math.floor(Number(item?.number));
        const score = normalizeScore(item?.score);
        if (!Number.isFinite(num) || num < 1 || num > MAX_OPENINGS || score === null) continue;
        byNumber.set(num, score);
      }
      return Array.from(byNumber.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([number, score]) => ({ number, score }));
    }

    const legacyScore = normalizeScore(legacyOpening);
    return legacyScore !== null ? [{ number: 1, score: legacyScore }] : [];
  }

  /**
   * Sanea un objeto de puntuaciones extra manteniendo valores válidos en [0, 10] o null.
   */
  function sanitizeExtraScores(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const openings = sanitizeOpeningsList(src.openings, src.opening);
    const primaryOpening = openings.find((op) => op.number === 1) || openings[0] || null;
    return {
      soundtrack: normalizeScore(src.soundtrack),
      opening: primaryOpening ? primaryOpening.score : null,
      openings,
      animation: normalizeScore(src.animation)
    };
  }

  /**
   * Devuelve los openings puntuados ordenados ascendentemente por número.
   */
  function getRatedOpenings(extraScores) {
    return sanitizeExtraScores(extraScores).openings;
  }

  /**
   * Obtiene la puntuación de un número de opening concreto (o null si no está puntuado).
   */
  function getOpeningScore(extraScores, openingNumber = 1) {
    const num = Math.floor(Number(openingNumber));
    if (!Number.isFinite(num) || num < 1 || num > MAX_OPENINGS) return null;
    const found = getRatedOpenings(extraScores).find((op) => op.number === num);
    return found ? found.score : null;
  }

  /**
   * Actualiza o elimina la puntuación de un opening concreto y devuelve extraScores saneado.
   */
  function setOpeningScore(extraScores, openingNumber = 1, rawScore = null) {
    const base = sanitizeExtraScores(extraScores);
    const num = Math.min(MAX_OPENINGS, Math.max(1, Math.floor(Number(openingNumber) || 1)));
    const score = normalizeScore(rawScore);
    const nextOpenings = base.openings.filter((op) => op.number !== num);
    if (score !== null) {
      nextOpenings.push({ number: num, score });
      nextOpenings.sort((a, b) => a.number - b.number);
    }
    return sanitizeExtraScores({
      ...base,
      openings: nextOpenings
    });
  }

  /**
   * Resuelve qué número de opening debe mostrarse activo según preferencia y modo de lectura.
   */
  function resolveActiveOpeningNumber(extraScores, preferredNumber = null, isReadOnly = false) {
    const rated = getRatedOpenings(extraScores);
    const pref = Math.floor(Number(preferredNumber));
    if (Number.isFinite(pref) && pref >= 1 && pref <= MAX_OPENINGS) {
      if (!isReadOnly) return pref;
      if (rated.length === 0 || rated.some((op) => op.number === pref)) return pref;
    }
    return rated.length > 0 ? rated[0].number : 1;
  }

  /**
   * Indica si existe al menos una puntuación extra válida en el objeto dado.
   */
  function hasAnyExtraScores(extraScores) {
    if (!extraScores || typeof extraScores !== 'object') return false;
    return isRated(extraScores.soundtrack)
      || isRated(extraScores.animation)
      || isRated(extraScores.opening)
      || (Array.isArray(extraScores.openings) && extraScores.openings.some((op) => isRated(op?.score)));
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
   * Normaliza el tipo de medio ('series' | 'game').
   */
  function normalizeMediaType(raw) {
    return raw === 'game' ? 'game' : 'series';
  }

  /**
   * Normaliza el modo de puntuación ('progress' | 'aspects'); solo los juegos admiten 'aspects'.
   */
  function normalizeRatingMode(raw, mediaType = 'series') {
    return normalizeMediaType(mediaType) === 'game' && raw === 'aspects' ? 'aspects' : 'progress';
  }

  const MEDIA_LABELS_BY_KIND = Object.freeze({
    series: Object.freeze({
      mediaType: 'series',
      ratingMode: 'progress',
      icon: '📺',
      entitySingular: 'serie',
      entitySingularCap: 'Serie',
      entityPlural: 'series',
      entityPluralCap: 'Series',
      wholeLabel: 'Toda la serie',
      wholeScopeShort: 'Serie',
      untitled: 'Serie sin título',
      sectionSingular: 'temporada',
      sectionSingularCap: 'Temporada',
      sectionPlural: 'temporadas',
      sectionPluralCap: 'Temporadas',
      sectionShort: 'Temp',
      sectionShortPlural: 'temps.',
      sectionPrefix: 'T',
      groupSingular: 'arco',
      groupSingularCap: 'Arco',
      groupPlural: 'arcos',
      groupPluralCap: 'Arcos',
      unitSingular: 'capítulo',
      unitSingularCap: 'Capítulo',
      unitPlural: 'capítulos',
      unitPluralCap: 'Capítulos',
      unitShort: 'Cap',
      unitShortPlural: 'caps',
      unitShortPrefix: 'C',
      unitPer: '/cap',
      unratedText: 'Sin ver',
      titlePlaceholder: 'Nombre de la serie...',
      itemTitlePlaceholder: 'Título o comentario del cap (opcional)',
      bestUnitLabel: 'Máximo (Mejor Cap)',
      worstUnitLabel: 'Mínimo (Peor Cap)',
      sectionAvgLabel: 'Promedio Temporada',
      entityAvgLabel: 'Promedio Serie',
      legendSectionAvg: 'Prom. Temporada',
      legendEntityAvg: 'Prom. Serie',
      chartSectionAvg: 'Prom. Temp',
      chartEntityAvg: 'Prom. Serie',
      sectionIcon: '🎬'
    }),
    gameProgress: Object.freeze({
      mediaType: 'game',
      ratingMode: 'progress',
      icon: '🎮',
      entitySingular: 'juego',
      entitySingularCap: 'Juego',
      entityPlural: 'juegos',
      entityPluralCap: 'Juegos',
      wholeLabel: 'Todo el juego',
      wholeScopeShort: 'Juego',
      untitled: 'Juego sin título',
      sectionSingular: 'parte',
      sectionSingularCap: 'Parte',
      sectionPlural: 'partes',
      sectionPluralCap: 'Partes',
      sectionShort: 'Parte',
      sectionShortPlural: 'partes',
      sectionPrefix: 'P',
      groupSingular: 'zona',
      groupSingularCap: 'Zona',
      groupPlural: 'zonas',
      groupPluralCap: 'Zonas',
      unitSingular: 'misión',
      unitSingularCap: 'Misión',
      unitPlural: 'misiones',
      unitPluralCap: 'Misiones',
      unitShort: 'Misión',
      unitShortPlural: 'misiones',
      unitShortPrefix: 'M',
      unitPer: '/misión',
      unratedText: 'Sin jugar',
      titlePlaceholder: 'Nombre del juego...',
      itemTitlePlaceholder: 'Nombre de misión, jefe o capítulo (opcional)',
      bestUnitLabel: 'Máximo (Mejor Misión)',
      worstUnitLabel: 'Mínimo (Peor Misión)',
      sectionAvgLabel: 'Promedio Parte',
      entityAvgLabel: 'Promedio Juego',
      legendSectionAvg: 'Prom. Parte',
      legendEntityAvg: 'Prom. Juego',
      chartSectionAvg: 'Prom. Parte',
      chartEntityAvg: 'Prom. Juego',
      sectionIcon: '🎮'
    }),
    gameAspects: Object.freeze({
      mediaType: 'game',
      ratingMode: 'aspects',
      icon: '🎮',
      entitySingular: 'juego',
      entitySingularCap: 'Juego',
      entityPlural: 'juegos',
      entityPluralCap: 'Juegos',
      wholeLabel: 'Todo el juego',
      wholeScopeShort: 'Juego',
      untitled: 'Juego sin título',
      sectionSingular: 'evaluación',
      sectionSingularCap: 'Evaluación',
      sectionPlural: 'evaluaciones',
      sectionPluralCap: 'Evaluaciones',
      sectionShort: 'Eval',
      sectionShortPlural: 'evals.',
      sectionPrefix: 'E',
      groupSingular: 'categoría',
      groupSingularCap: 'Categoría',
      groupPlural: 'categorías',
      groupPluralCap: 'Categorías',
      unitSingular: 'aspecto',
      unitSingularCap: 'Aspecto',
      unitPlural: 'aspectos',
      unitPluralCap: 'Aspectos',
      unitShort: 'Asp',
      unitShortPlural: 'aspectos',
      unitShortPrefix: 'A',
      unitPer: '/asp',
      unratedText: 'Sin puntuar',
      titlePlaceholder: 'Nombre del juego...',
      itemTitlePlaceholder: 'Nombre del aspecto (ej: Jugabilidad, Historia, Audio...)',
      bestUnitLabel: 'Punto Fuerte',
      worstUnitLabel: 'Punto Débil',
      sectionAvgLabel: 'Promedio Evaluación',
      entityAvgLabel: 'Promedio Juego',
      legendSectionAvg: 'Prom. Evaluación',
      legendEntityAvg: 'Prom. Juego',
      chartSectionAvg: 'Prom. Eval',
      chartEntityAvg: 'Prom. Juego',
      sectionIcon: '🎯'
    })
  });

  /**
   * Devuelve el diccionario de textos adaptado al tipo de obra y modo de puntuación.
   */
  function getMediaLabels(itemOrType = 'series', maybeMode = 'progress') {
    let mediaType = 'series';
    let ratingMode = 'progress';
    if (itemOrType && typeof itemOrType === 'object') {
      mediaType = normalizeMediaType(itemOrType.mediaType);
      ratingMode = normalizeRatingMode(itemOrType.ratingMode, mediaType);
    } else {
      mediaType = normalizeMediaType(itemOrType);
      ratingMode = normalizeRatingMode(maybeMode, mediaType);
    }
    if (mediaType === 'game') {
      return ratingMode === 'aspects' ? MEDIA_LABELS_BY_KIND.gameAspects : MEDIA_LABELS_BY_KIND.gameProgress;
    }
    return MEDIA_LABELS_BY_KIND.series;
  }

  /**
   * Crea una nueva obra (serie o juego) limpia y lista para añadir al estado.
   */
  function createMediaItem(options = {}) {
    const mediaType = normalizeMediaType(options.mediaType);
    const ratingMode = normalizeRatingMode(options.ratingMode, mediaType);
    const titleRaw = typeof options.title === 'string' ? options.title.trim().slice(0, 80) : '';
    const title = titleRaw || (mediaType === 'game' ? 'Nuevo Juego' : 'Nueva Serie');
    const seasonId = generateId('season');
    const itemId = generateId('series');

    let episodes;
    let sectionName = '';
    if (mediaType === 'game' && ratingMode === 'aspects') {
      sectionName = 'Juego base';
      const rawNames = Array.isArray(options.aspectNames)
        ? options.aspectNames.map((n) => String(n || '').trim().slice(0, 100)).filter(Boolean)
        : [];
      const names = rawNames.length > 0 ? rawNames : [...DEFAULT_GAME_ASPECTS];
      episodes = names.map((name, idx) => ({
        id: generateId('ep'),
        number: idx + 1,
        title: name,
        score: null,
        arcId: null
      }));
    } else {
      episodes = [
        { id: generateId('ep'), number: 1, title: '', score: null, arcId: null },
        { id: generateId('ep'), number: 2, title: '', score: null, arcId: null },
        { id: generateId('ep'), number: 3, title: '', score: null, arcId: null }
      ];
    }

    return {
      id: itemId,
      mediaType,
      ratingMode,
      title,
      finalScore: null,
      extraScores: createEmptyExtraScores(),
      activeSeasonId: seasonId,
      selectedSeasonIds: [seasonId],
      seasons: [
        {
          id: seasonId,
          number: 1,
          name: sectionName,
          color: '',
          finalScore: null,
          extraScores: createEmptyExtraScores(),
          arcs: [],
          episodes
        }
      ]
    };
  }

  /**
   * Devuelve la etiqueta legible de una temporada, parte o evaluación.
   */
  function getSeasonLabel(season, short = false, seriesOrMedia = null) {
    const num = season && Number.isFinite(Number(season.number)) ? Number(season.number) : 1;
    const customName = season && typeof season.name === 'string' ? season.name.trim() : '';
    const labels = getMediaLabels(seriesOrMedia);

    if (labels.mediaType === 'game' && labels.ratingMode === 'aspects') {
      if (customName) return customName;
      return short ? `${labels.sectionShort} ${num}` : `${labels.sectionSingularCap} ${num}`;
    }

    if (customName) {
      return short
        ? `${labels.sectionPrefix}${num} · ${customName}`
        : `${labels.sectionPrefix}${num}: ${customName}`;
    }
    return short ? `${labels.sectionPrefix}${num}` : `${labels.sectionSingularCap} ${num}`;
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
          mediaType: 'series',
          ratingMode: 'progress',
          title: 'Mi primera serie',
          finalScore: null,
          extraScores: createEmptyExtraScores(),
          activeSeasonId: season1Id,
          selectedSeasonIds: [season1Id],
          seasons: [
            {
              id: season1Id,
              number: 1,
              name: '',
              color: '',
              finalScore: null,
              extraScores: createEmptyExtraScores(),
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
      const mediaType = normalizeMediaType(src.mediaType);
      const ratingMode = normalizeRatingMode(src.ratingMode, mediaType);
      const defaultTitle = mediaType === 'game' ? `Juego ${sIdx + 1}` : `Serie ${sIdx + 1}`;
      const title = typeof src.title === 'string' ? src.title : defaultTitle;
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
          extraScores: sanitizeExtraScores(seaSrc.extraScores),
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
        mediaType,
        ratingMode,
        title,
        finalScore: normalizeScore(src.finalScore),
        extraScores: sanitizeExtraScores(src.extraScores),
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
   * Formatea una descripción clara y concisa de la(s) temporada(s)/parte(s) o alcance representado.
   */
  function formatSeasonsScopeLabel(series, activeSeason, chartScope, selectedSeasonsArg = null) {
    const labels = getMediaLabels(series);
    if (chartScope === 'series') {
      return labels.wholeLabel;
    }
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const list = Array.isArray(selectedSeasonsArg) && selectedSeasonsArg.length > 0
      ? selectedSeasonsArg
      : getSelectedSeasons(series, activeSeason, chartScope);

    if (list.length <= 1) {
      return getSeasonLabel(list[0] || activeSeason, false, series);
    }
    if (seasons.length > 1 && list.length >= seasons.length) {
      return labels.wholeLabel;
    }

    const nums = list
      .map((s) => Number(s.number))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return `${labels.sectionPluralCap} seleccionadas`;
    if (nums.length === 2) {
      return `${labels.sectionPluralCap} ${nums[0]} y ${nums[1]}`;
    }

    let isConsecutive = true;
    for (let i = 1; i < nums.length; i += 1) {
      if (nums[i] !== nums[i - 1] + 1) {
        isConsecutive = false;
        break;
      }
    }
    if (isConsecutive) {
      return `${labels.sectionPluralCap} ${nums[0]}–${nums[nums.length - 1]}`;
    }
    return `${labels.sectionPluralCap} ${nums.slice(0, -1).join(', ')} y ${nums[nums.length - 1]}`;
  }

  /**
   * Resuelve qué nota final corresponde editar y mostrar según el alcance activo
   * o la selección explícita del usuario ('auto', 'season', 'series').
   */
  function getEffectiveFinalScore(series, activeSeason, chartScope, targetOverride = 'auto') {
    const labels = getMediaLabels(series);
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
      const customName = targetSeason && typeof targetSeason.name === 'string' ? targetSeason.name.trim() : '';
      const badge = targetSeason
        ? (labels.mediaType === 'game' && labels.ratingMode === 'aspects'
          ? (customName ? customName.slice(0, 12) : `${labels.sectionShort} ${targetSeason.number}`)
          : `${labels.sectionPrefix}${targetSeason.number}`)
        : labels.sectionShort;
      return {
        score: isRated(rawScore) ? rawScore : null,
        targetType: 'season',
        season: targetSeason || null,
        badge
      };
    }

    return {
      score: isRated(series?.finalScore) ? series.finalScore : null,
      targetType: 'series',
      season: null,
      badge: labels.wholeScopeShort
    };
  }

  /**
   * Resuelve qué conjunto de puntuaciones extra (banda sonora, opening, animación) corresponde
   * editar y mostrar según el alcance activo o la selección manual ('auto', 'season', 'series').
   */
  function getEffectiveExtraScores(series, activeSeason, chartScope, targetOverride = 'auto') {
    const labels = getMediaLabels(series);
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    const selected = getSelectedSeasons(series, activeSeason, chartScope);
    const autoSingleSeason = chartScope === 'season' || (chartScope === 'seasons' && selected.length === 1);
    const useSeasonTarget = targetOverride === 'season'
      ? true
      : (targetOverride === 'series' ? false : autoSingleSeason);

    if (useSeasonTarget) {
      const singleSelectedSeason = chartScope === 'seasons' && selected.length === 1 ? selected[0] : null;
      const targetSeason = singleSelectedSeason || activeSeason || selected[0] || seasons[0];
      const scores = sanitizeExtraScores(targetSeason?.extraScores);
      const customName = targetSeason && typeof targetSeason.name === 'string' ? targetSeason.name.trim() : '';
      const badge = targetSeason
        ? (labels.mediaType === 'game' && labels.ratingMode === 'aspects'
          ? (customName ? customName.slice(0, 12) : `${labels.sectionShort} ${targetSeason.number}`)
          : `${labels.sectionPrefix}${targetSeason.number}`)
        : labels.sectionShort;
      return {
        scores,
        targetType: 'season',
        season: targetSeason || null,
        badge,
        hasAny: hasAnyExtraScores(scores)
      };
    }

    const scores = sanitizeExtraScores(series?.extraScores);
    return {
      scores,
      targetType: 'series',
      season: null,
      badge: labels.wholeScopeShort,
      hasAny: hasAnyExtraScores(scores)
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
    let gamesCount = 0;
    let onlySeriesCount = 0;
    let topSeriesTitle = '';
    let topSeriesMediaType = 'series';
    let topSeriesRatedCount = -1;

    for (const s of seriesList) {
      const itemMediaType = normalizeMediaType(s?.mediaType);
      if (itemMediaType === 'game') gamesCount += 1;
      else onlySeriesCount += 1;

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
        topSeriesMediaType = itemMediaType;
      }
    }

    return {
      slug,
      displayName,
      seriesCount: seriesList.length,
      onlySeriesCount,
      gamesCount,
      ratedCount,
      totalEpisodes,
      avgScore: ratedCount > 0 ? Math.round((scoreSum / ratedCount) * 100) / 100 : null,
      topSeriesTitle: topSeriesTitle.slice(0, 40),
      topSeriesMediaType,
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
    MEDIA_TYPES,
    GAME_RATING_MODES,
    DEFAULT_GAME_ASPECTS,
    EXTRA_GAME_ASPECTS,
    EXTRA_RATING_FIELDS,
    MAX_ARCS_PER_SEASON,
    MAX_OPENINGS,
    SEGMENT_PALETTE,
    COMPARE_PALETTE,
    MAX_COMPARE_ITEMS,
    RESERVED_SLUGS,
    generateId,
    escapeHtml,
    normalizeUsernameClient,
    normalizeMediaType,
    normalizeRatingMode,
    getMediaLabels,
    createMediaItem,
    createEmptyExtraScores,
    sanitizeExtraScores,
    getRatedOpenings,
    getOpeningScore,
    setOpeningScore,
    resolveActiveOpeningNumber,
    hasAnyExtraScores,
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
    getEffectiveExtraScores,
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
