/**
 * Validación, saneamiento y cálculo de resúmenes de datos del Series Tracker
 * para su almacenamiento en Cloudflare KV.
 */

const MAX_SERIES = 200;
const MAX_SEASONS_PER_SERIES = 50;
const MAX_EPISODES_PER_SEASON = 500;
const MAX_ARCS_PER_SEASON = 40;
const MAX_OPENINGS = 50;
const SEGMENT_PALETTE = [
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
];

/**
 * Genera un identificador breve para entidades de seguimiento.
 */
function generateId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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
 * Normaliza una puntuación numérica al rango [0, 10] con hasta 2 decimales.
 */
function normalizeScore(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') return null;
  const normalizedText = String(rawValue).trim().replace(',', '.');
  if (normalizedText === '') return null;
  const parsed = Number(normalizedText);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed)) return null;
  const clamped = Math.min(10, Math.max(0, parsed));
  return Math.round(clamped * 100) / 100;
}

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
 * Sanea puntuaciones extra (banda sonora, opening(s), animación) en [0, 10] o null.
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
 * Crea un estado inicial limpio sin calificaciones pre-cargadas.
 */
export function createEmptyTrackerData() {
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
 * Valida, acota y limpia la estructura de series de un usuario.
 */
export function sanitizeTrackerData(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.seriesList) || raw.seriesList.length === 0) {
    return createEmptyTrackerData();
  }

  const sanitizedSeries = raw.seriesList.slice(0, MAX_SERIES).map((s, sIdx) => {
    const src = s && typeof s === 'object' ? s : {};
    const seriesId = typeof src.id === 'string' && src.id.trim()
      ? src.id.trim().slice(0, 64)
      : generateId('series');
    const mediaType = src.mediaType === 'game' ? 'game' : 'series';
    const ratingMode = mediaType === 'game' && src.ratingMode === 'aspects' ? 'aspects' : 'progress';
    const defaultTitle = mediaType === 'game' ? `Juego ${sIdx + 1}` : `Serie ${sIdx + 1}`;
    const title = typeof src.title === 'string'
      ? src.title.slice(0, 80)
      : defaultTitle;

    const rawSeasons = Array.isArray(src.seasons) && src.seasons.length > 0
      ? src.seasons.slice(0, MAX_SEASONS_PER_SERIES)
      : [{ id: generateId('season'), number: 1, episodes: [] }];

    const seasons = rawSeasons.map((sea, seaIdx) => {
      const seaSrc = sea && typeof sea === 'object' ? sea : {};
      const seasonId = typeof seaSrc.id === 'string' && seaSrc.id.trim()
        ? seaSrc.id.trim().slice(0, 64)
        : generateId('season');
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
      const rawEps = Array.isArray(seaSrc.episodes)
        ? seaSrc.episodes.slice(0, MAX_EPISODES_PER_SEASON)
        : [];

      const episodes = rawEps.map((ep, epIdx) => {
        const epSrc = ep && typeof ep === 'object' ? ep : {};
        const arcId = typeof epSrc.arcId === 'string' && validArcIds.has(epSrc.arcId)
          ? epSrc.arcId
          : null;
        return {
          id: typeof epSrc.id === 'string' && epSrc.id.trim()
            ? epSrc.id.trim().slice(0, 64)
            : generateId('ep'),
          number: Number.isFinite(Number(epSrc.number)) && Number(epSrc.number) > 0
            ? Math.floor(Number(epSrc.number))
            : epIdx + 1,
          title: typeof epSrc.title === 'string' ? epSrc.title.slice(0, 120) : '',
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
 * Calcula un resumen compacto del perfil para el listado y metadatos de KV (< 1024 bytes).
 */
export function computeProfileSummary(slug, displayName, data, createdAt, updatedAt) {
  const seriesList = Array.isArray(data?.seriesList) ? data.seriesList : [];
  let ratedCount = 0;
  let totalEpisodes = 0;
  let scoreSum = 0;
  let gamesCount = 0;
  let onlySeriesCount = 0;
  let topSeriesTitle = '';
  let topSeriesMediaType = 'series';
  let topSeriesRatedCount = -1;

  for (const series of seriesList) {
    const itemMediaType = series?.mediaType === 'game' ? 'game' : 'series';
    if (itemMediaType === 'game') gamesCount += 1;
    else onlySeriesCount += 1;

    let seriesRated = 0;
    const seasons = Array.isArray(series?.seasons) ? series.seasons : [];
    for (const season of seasons) {
      const episodes = Array.isArray(season?.episodes) ? season.episodes : [];
      totalEpisodes += episodes.length;
      for (const ep of episodes) {
        if (typeof ep?.score === 'number' && Number.isFinite(ep.score) && ep.score >= 0 && ep.score <= 10) {
          ratedCount += 1;
          seriesRated += 1;
          scoreSum += ep.score;
        }
      }
    }
    const candidateTitle = typeof series?.title === 'string' ? series.title.trim() : '';
    if (candidateTitle && seriesRated > topSeriesRatedCount) {
      topSeriesRatedCount = seriesRated;
      topSeriesTitle = candidateTitle;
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

/**
 * Construye la representación pública del perfil sin exponer credenciales ni sesiones.
 */
export function toPublicUserPayload(record) {
  const summary = computeProfileSummary(
    record.slug,
    record.displayName,
    record.data,
    record.createdAt,
    record.updatedAt
  );
  return {
    slug: record.slug,
    displayName: record.displayName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    summary,
    data: record.data
  };
}
