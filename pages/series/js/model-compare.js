/**
 * Catálogo global, agrupación de coincidencias entre usuarios y cálculo cara a cara
 * para el Comparador de Series Tracker.
 * Requiere cargar model-core.js y model-stats.js previamente.
 */
(function (globalScope) {
  const base = (typeof module !== 'undefined' && module.exports)
    ? Object.assign({}, require('./model-core.js'), require('./model-stats.js'))
    : globalScope.SeriesTracker.model;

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
      const sanitized = base.sanitizeState(profile.data);

      sanitized.seriesList.forEach((series) => {
        const seasons = Array.isArray(series.seasons) ? series.seasons : [];
        const ratedPoints = [];
        const seasonSummaries = [];
        const arcSummaries = [];
        let totalEpisodes = 0;

        seasons.forEach((sea, seaIdx) => {
          const episodes = Array.isArray(sea.episodes) ? sea.episodes : [];
          totalEpisodes += episodes.length;
          const seaColor = base.getSeasonColor(sea, seaIdx);
          const arcMap = new Map((sea.arcs || []).map((arc) => [arc.id, arc]));
          const seaRatedPoints = [];

          episodes.forEach((ep) => {
            if (base.isRated(ep.score)) {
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
            label: base.getSeasonLabel(sea, false, series),
            shortLabel: base.getSeasonLabel(sea, true, series),
            color: seaColor,
            ratedCount: seaRatedPoints.length,
            totalEpisodes: episodes.length,
            avgScore: seaAvg,
            maxScore: seaScores.length > 0 ? Math.max(...seaScores) : null,
            minScore: seaScores.length > 0 ? Math.min(...seaScores) : null,
            ratedPoints: seaRatedPoints
          });

          arcSummaries.push(...base.buildSeasonArcSummaries(sea, seaIdx, seaRatedPoints, series));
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

        const analytics = base.computeAnalytics(ratedPoints);
        const includeSeason = seasons.length > 1;
        const labels = base.getMediaLabels(series);
        const cleanTitle = (series.title || '').trim() || labels.untitled;

        entries.push({
          key: `${profile.slug}::${series.id}`,
          userSlug: profile.slug,
          userDisplayName: profile.displayName || profile.slug,
          updatedAt: profile.updatedAt || null,
          seriesId: series.id,
          mediaType: labels.mediaType,
          ratingMode: labels.ratingMode,
          title: cleanTitle,
          normalizedTitle: normalizeSeriesTitle(cleanTitle),
          seasonsCount: seasons.length,
          totalEpisodes,
          ratedCount,
          avgScore,
          maxScore,
          minScore,
          maxLabel: base.formatExtremumLabels(maxEpisodes, includeSeason, series),
          minLabel: base.formatExtremumLabels(minEpisodes, includeSeason, series),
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
      const labels = base.getMediaLabels(entry.mediaType, entry.ratingMode);
      const seriesItem = {
        ...entry,
        mediaType: labels.mediaType,
        ratingMode: labels.ratingMode,
        itemType: 'series',
        parentKey: entry.key,
        seriesTitle: entry.title,
        shortTitle: entry.title,
        badgeLabel: labels.mediaType === 'game' ? 'Juego' : 'Serie completa',
        preferredColor: null
      };
      registerItem(seriesItems, seriesItem);

      const seasons = Array.isArray(entry.seasonSummaries) ? entry.seasonSummaries : [];
      seasons.forEach((sea) => {
        const seaRatedPoints = Array.isArray(sea.ratedPoints) ? sea.ratedPoints : [];
        const seaAnalytics = base.computeAnalytics(seaRatedPoints);
        const maxEps = sea.maxScore !== null ? seaRatedPoints.filter((p) => p.score === sea.maxScore) : [];
        const minEps = sea.minScore !== null ? seaRatedPoints.filter((p) => p.score === sea.minScore) : [];
        const seaKey = `${entry.userSlug}::${entry.seriesId}::season::${sea.id}`;

        registerItem(seasonItems, {
          key: seaKey,
          parentKey: entry.key,
          itemType: 'season',
          mediaType: labels.mediaType,
          ratingMode: labels.ratingMode,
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
          maxLabel: base.formatExtremumLabels(maxEps, false, entry),
          minLabel: base.formatExtremumLabels(minEps, false, entry),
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
        const arcAnalytics = base.computeAnalytics(arcRatedPoints);
        const maxEps = arc.maxScore !== null ? arcRatedPoints.filter((p) => p.score === arc.maxScore) : [];
        const minEps = arc.minScore !== null ? arcRatedPoints.filter((p) => p.score === arc.minScore) : [];
        const arcKey = `${entry.userSlug}::${entry.seriesId}::arc::${arc.seasonId}::${arc.id}`;

        registerItem(arcItems, {
          key: arcKey,
          parentKey: entry.key,
          itemType: 'arc',
          mediaType: labels.mediaType,
          ratingMode: labels.ratingMode,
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
          badgeLabel: `${labels.groupSingularCap} · ${labels.sectionPrefix}${arc.seasonNumber}`,
          normalizedTitle: entry.normalizedTitle,
          preferredColor: arc.color || null,
          seasonsCount: 1,
          totalEpisodes: arc.totalEpisodes,
          ratedCount: arc.ratedCount,
          avgScore: arc.avgScore,
          maxScore: arc.maxScore,
          minScore: arc.minScore,
          maxLabel: base.formatExtremumLabels(maxEps, false, entry),
          minLabel: base.formatExtremumLabels(minEps, false, entry),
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
   * Agrupa series o juegos con el mismo título normalizado puntuados por al menos 2 usuarios distintos.
   */
  function groupSharedSeries(entries) {
    if (!Array.isArray(entries)) return [];
    const groupsMap = new Map();

    entries.forEach((entry) => {
      if (!entry || entry.ratedCount <= 0) return;
      const norm = entry.normalizedTitle;
      if (!norm || norm.length < 2 || norm === 'mi primera serie' || norm === 'mi primer juego') return;
      const mediaType = entry.mediaType === 'game' ? 'game' : 'series';
      const groupKey = `${mediaType}::${norm}`;
      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, []);
      }
      groupsMap.get(groupKey).push(entry);
    });

    const groups = [];
    groupsMap.forEach((groupEntries) => {
      const distinctUsers = new Set(groupEntries.map((e) => e.userSlug));
      if (distinctUsers.size < 2) return;
      const avgScore = Math.round(
        (groupEntries.reduce((acc, e) => acc + (e.avgScore || 0), 0) / groupEntries.length) * 100
      ) / 100;
      groups.push({
        normalizedTitle: groupEntries[0].normalizedTitle,
        mediaType: groupEntries[0].mediaType === 'game' ? 'game' : 'series',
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

  const compareExports = {
    normalizeSeriesTitle,
    buildSeriesCatalog,
    buildCompareItemsCatalog,
    groupSharedSeries,
    computeHeadToHead
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = compareExports;
  }

  if (globalScope) {
    globalScope.SeriesTracker = globalScope.SeriesTracker || {};
    globalScope.SeriesTracker.model = Object.assign(globalScope.SeriesTracker.model || {}, compareExports);
  }
})(typeof window !== 'undefined' ? window : globalThis);
