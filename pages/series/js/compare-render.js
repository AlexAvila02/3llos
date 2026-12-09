/**
 * Renderizado de la interfaz del Comparador de Series:
 * controles, píldoras de selección, leyenda, duelo cara a cara, tabla y catálogo global.
 */
(function (global) {
  const { model } = global.SeriesTracker;

  /**
   * Sincroniza los botones segmentados y toggles del gráfico comparativo.
   */
  function syncCompareControlsUi(ctx) {
    const cmp = ctx.compare;
    const dom = cmp.dom;

    dom.compareModeBtns.forEach((btn) => {
      const active = btn.dataset.compareMode === cmp.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    dom.compareLineBtns.forEach((btn) => {
      const active = btn.dataset.compareLine === cmp.lineStyle;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    dom.compareScaleBtns.forEach((btn) => {
      const active = btn.dataset.compareScale === cmp.yScaleMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (dom.compareLineGroup) {
      dom.compareLineGroup.hidden = cmp.mode === 'summary';
    }
    if (dom.compareAvgToggleBtn) {
      dom.compareAvgToggleBtn.hidden = cmp.mode === 'summary';
      dom.compareAvgToggleBtn.classList.toggle('active', cmp.showAverages);
      dom.compareAvgToggleBtn.setAttribute('aria-pressed', String(cmp.showAverages));
    }

    const modeSubtitles = {
      episode: 'Puntuación elemento a elemento en orden',
      progress: 'Evolución normalizada del 0% al 100% (ideal para comparar títulos de distinta duración)',
      season: 'Promedio por temporada o parte de los títulos seleccionados',
      summary: 'Promedio general y rango mínimo–máximo de cada título'
    };
    if (dom.compareChartSubtitle) {
      const scaleDesc = cmp.yScaleMode === 'auto' ? 'escala automática' : 'escala 0–10';
      dom.compareChartSubtitle.textContent = `${modeSubtitles[cmp.mode] || ''} (${scaleDesc})`;
    }
  }

  /**
   * Renderiza las píldoras de series seleccionadas y las sugerencias compartidas entre usuarios.
   */
  function renderSelectionPanel(ctx, selectedEntries, actions) {
    const cmp = ctx.compare;
    const dom = cmp.dom;
    const uniqueUsers = new Set(cmp.catalog.map((e) => e.userSlug));
    const seriesTotal = cmp.catalog.filter((e) => (e.mediaType || 'series') !== 'game').length;
    const gamesTotal = cmp.catalog.filter((e) => e.mediaType === 'game').length;

    if (dom.compareMetaPill) {
      const parts = [`${seriesTotal} ${seriesTotal === 1 ? 'serie' : 'series'}`];
      if (gamesTotal > 0) {
        parts.push(`${gamesTotal} ${gamesTotal === 1 ? 'juego' : 'juegos'}`);
      }
      parts.push(`${uniqueUsers.size} ${uniqueUsers.size === 1 ? 'usuario' : 'usuarios'}`);
      dom.compareMetaPill.textContent = parts.join(' · ');
    }
    if (dom.compareCountLabel) {
      dom.compareCountLabel.textContent = `${selectedEntries.length} / ${model.MAX_COMPARE_ITEMS} seleccionados`;
    }
    if (dom.compareClearBtn) {
      dom.compareClearBtn.disabled = selectedEntries.length === 0;
    }

    if (dom.compareSelectedChips) {
      dom.compareSelectedChips.innerHTML = '';
      if (selectedEntries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'compare-empty-selection';
        empty.textContent = 'Elige hasta 6 series o juegos del catálogo de abajo (o pulsa "Top 4 mejores") para compararlos en el gráfico.';
        dom.compareSelectedChips.appendChild(empty);
      } else {
        selectedEntries.forEach((entry) => {
          const chip = document.createElement('div');
          chip.className = 'compare-chip';
          chip.style.setProperty('--series-color', entry.color);

          const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
          const avgText = model.isRated(entry.avgScore) ? entry.avgScore.toFixed(2) : '—';
          const mediaTagHtml = `<span class="compare-media-badge ${labels.mediaType === 'game' ? 'is-game' : 'is-series'}">${labels.icon}</span>`;
          const typeTagHtml = entry.itemType && entry.itemType !== 'series'
            ? `<span class="compare-type-badge">${entry.itemType === 'arc' ? labels.groupSingularCap : labels.sectionShort}</span>`
            : '';
          chip.innerHTML = `
            <span class="compare-chip-dot"></span>
            ${mediaTagHtml}
            ${typeTagHtml}
            <span>${model.escapeHtml(entry.title)}</span>
            <span class="compare-chip-user">@${model.escapeHtml(entry.userSlug)}</span>
            <span class="compare-chip-avg">${avgText}</span>
            <button type="button" class="compare-chip-remove" aria-label="Quitar ${model.escapeHtml(entry.title)}">×</button>
          `;

          chip.querySelector('.compare-chip-remove').addEventListener('click', () => {
            ctx.playUiPop();
            actions.toggleSeriesSelection(ctx, entry.key);
          });

          dom.compareSelectedChips.appendChild(chip);
        });
      }
    }

    // Coincidencias de la misma serie o juego puntuado por múltiples usuarios
    if (dom.compareSharedWrap && dom.compareSharedList) {
      if (cmp.sharedGroups.length === 0) {
        dom.compareSharedWrap.hidden = true;
        dom.compareSharedList.innerHTML = '';
      } else {
        dom.compareSharedWrap.hidden = false;
        dom.compareSharedList.innerHTML = '';
        cmp.sharedGroups.slice(0, 8).forEach((group) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'compare-shared-btn';
          const icon = group.mediaType === 'game' ? '🎮' : '📺';
          btn.textContent = `${icon} ${group.displayTitle} (${group.userCount} usuarios)`;
          btn.title = 'Comparar las notas de todos los usuarios para este título';
          btn.addEventListener('click', () => {
            ctx.playUiPop();
            cmp.selectedKeys = group.entries.slice(0, model.MAX_COMPARE_ITEMS).map((e) => e.key);
            cmp.hoverState = null;
            actions.renderCompareAll(ctx);
          });
          dom.compareSharedList.appendChild(btn);
        });
      }
    }
  }

  /**
   * Renderiza la leyenda del gráfico comparativo debajo del canvas.
   */
  function renderChartLegend(ctx, selectedEntries) {
    const dom = ctx.compare.dom;
    if (!dom.compareChartLegend) return;
    dom.compareChartLegend.innerHTML = '';

    const rated = selectedEntries.filter((e) => e.ratedCount > 0);
    if (rated.length === 0) {
      dom.compareChartLegend.hidden = true;
      return;
    }

    dom.compareChartLegend.hidden = false;
    rated.forEach((entry) => {
      const item = document.createElement('span');
      item.className = 'compare-legend-item';
      item.style.setProperty('--series-color', entry.color);
      item.innerHTML = `
        <i class="compare-legend-swatch"></i>
        <span>${model.escapeHtml(entry.title)}</span>
        <span class="compare-legend-user">@${model.escapeHtml(entry.userSlug)} · ${entry.avgScore.toFixed(2)}</span>
      `;
      dom.compareChartLegend.appendChild(item);
    });
  }

  /**
   * Renderiza la tarjeta de duelo cara a cara cuando hay exactamente 2 series con notas seleccionadas.
   */
  function renderHeadToHead(ctx, selectedEntries) {
    const dom = ctx.compare.dom;
    if (!dom.compareH2hCard || !dom.compareH2hBody) return;

    const rated = selectedEntries.filter((e) => e.ratedCount > 0);
    if (rated.length !== 2) {
      dom.compareH2hCard.hidden = true;
      return;
    }

    const [entryA, entryB] = rated;
    const h2h = model.computeHeadToHead(entryA, entryB);
    if (!h2h) {
      dom.compareH2hCard.hidden = true;
      return;
    }

    dom.compareH2hCard.hidden = false;
    const absDiff = Math.abs(h2h.avgDiff).toFixed(2);
    let diffHeadline = 'Empate exacto en promedio';
    if (h2h.avgDiff > 0) {
      diffHeadline = `+${absDiff} a favor de ${entryA.title}`;
    } else if (h2h.avgDiff < 0) {
      diffHeadline = `+${absDiff} a favor de ${entryB.title}`;
    }

    const totalCommon = Math.max(1, h2h.commonCount);
    const pctA = Math.round((h2h.winsA / totalCommon) * 100);
    const pctB = Math.round((h2h.winsB / totalCommon) * 100);
    const pctTie = Math.max(0, 100 - pctA - pctB);

    const labelsA = model.getMediaLabels(entryA.mediaType, entryA.ratingMode);
    const labelsB = model.getMediaLabels(entryB.mediaType, entryB.ratingMode);
    const sameMedia = labelsA.mediaType === labelsB.mediaType;
    const sameBadgeHtml = h2h.sameTitle
      ? `<span class="h2h-same-badge">${sameMedia && labelsA.mediaType === 'game' ? 'Mismo juego' : 'Misma obra'} · Opiniones enfrentadas</span>`
      : '';

    dom.compareH2hBody.innerHTML = `
      <div class="h2h-head">
        <h2 class="section-title">⚔️ Cara a Cara</h2>
        ${sameBadgeHtml}
      </div>
      <div class="h2h-grid">
        <div class="h2h-side" style="--series-color:${entryA.color}">
          <span class="h2h-series-name">${labelsA.icon} ${model.escapeHtml(entryA.title)}</span>
          <span class="h2h-user">@${model.escapeHtml(entryA.userDisplayName)} · ${entryA.ratedCount} ${labelsA.unitShortPlural}</span>
          <strong class="h2h-score">${entryA.avgScore.toFixed(2)}</strong>
        </div>
        <div class="h2h-center">
          <span class="h2h-diff-pill">${model.escapeHtml(diffHeadline)}</span>
          <span class="h2h-sub">En ${h2h.commonCount} ${h2h.commonCount === 1 ? 'elemento comparable' : 'elementos comparables'}</span>
        </div>
        <div class="h2h-side is-right" style="--series-color:${entryB.color}">
          <span class="h2h-series-name">${labelsB.icon} ${model.escapeHtml(entryB.title)}</span>
          <span class="h2h-user">@${model.escapeHtml(entryB.userDisplayName)} · ${entryB.ratedCount} ${labelsB.unitShortPlural}</span>
          <strong class="h2h-score">${entryB.avgScore.toFixed(2)}</strong>
        </div>
      </div>
      <div class="h2h-duel-bar-wrap">
        <div class="h2h-duel-labels">
          <span style="color:${entryA.color}">Gana A: ${h2h.winsA}</span>
          <span>Empates: ${h2h.ties}</span>
          <span style="color:${entryB.color}">Gana B: ${h2h.winsB}</span>
        </div>
        <div class="h2h-duel-bar" aria-hidden="true">
          <div class="h2h-seg-a" style="width:${pctA}%; background:${entryA.color};"></div>
          <div class="h2h-seg-tie" style="width:${pctTie}%;"></div>
          <div class="h2h-seg-b" style="width:${pctB}%; background:${entryB.color};"></div>
        </div>
      </div>
    `;
  }

  /**
   * Renderiza la tabla comparativa detallada lado a lado.
   */
  function renderCompareTable(ctx, selectedEntries) {
    const dom = ctx.compare.dom;
    if (!dom.compareTableCard || !dom.compareTableWrap) return;

    if (selectedEntries.length === 0) {
      dom.compareTableCard.hidden = true;
      dom.compareTableWrap.innerHTML = '';
      return;
    }

    dom.compareTableCard.hidden = false;
    const rated = selectedEntries.filter((e) => e.ratedCount > 0);
    const canHighlightBest = rated.length >= 2;
    const bestAvg = canHighlightBest ? Math.max(...rated.map((e) => e.avgScore)) : null;
    const bestMedian = canHighlightBest ? Math.max(...rated.map((e) => e.median)) : null;
    const bestMax = canHighlightBest ? Math.max(...rated.map((e) => e.maxScore)) : null;
    const bestMin = canHighlightBest ? Math.max(...rated.map((e) => e.minScore)) : null;

    const rowsHtml = selectedEntries.map((entry) => {
      const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
      const avgCellClass = canHighlightBest && entry.avgScore === bestAvg ? ' class="is-best"' : '';
      const medianCellClass = canHighlightBest && entry.median === bestMedian ? ' class="is-best"' : '';
      const maxCellClass = canHighlightBest && entry.maxScore === bestMax ? ' class="is-best"' : '';
      const minCellClass = canHighlightBest && entry.minScore === bestMin ? ' class="is-best"' : '';

      let trendText = '—';
      if (entry.trend) {
        const arrow = entry.trend.direction === 'up' ? '↗' : (entry.trend.direction === 'down' ? '↘' : '→');
        const sign = entry.trend.slope >= 0 ? '+' : '';
        trendText = `${arrow} ${sign}${entry.trend.slope.toFixed(2)}${labels.unitPer}`;
      }

      const consistencyText = entry.ratedCount >= 2 && entry.stdDev !== null
        ? `${entry.consistencyLabel} (σ ${entry.stdDev.toFixed(2)})`
        : entry.consistencyLabel;

      const typeNote = entry.itemType && entry.itemType !== 'series'
        ? ` · ${entry.itemType === 'arc' ? labels.groupSingularCap : labels.sectionSingularCap}`
        : ` · ${labels.entitySingularCap}`;

      return `
        <tr>
          <td>
            <div class="compare-table-series">
              <span class="compare-table-dot" style="background:${entry.color}"></span>
              <div>
                <div class="compare-table-title">${labels.icon} ${model.escapeHtml(entry.title)}</div>
                <div class="compare-table-user">@${model.escapeHtml(entry.userDisplayName)}${typeNote}</div>
              </div>
            </div>
          </td>
          <td${avgCellClass}>${entry.avgScore !== null ? entry.avgScore.toFixed(2) : '—'}</td>
          <td${medianCellClass}>${entry.median !== null ? model.formatScore(entry.median) : '—'}</td>
          <td${maxCellClass}>${entry.maxScore !== null ? `${model.formatScore(entry.maxScore)} (${model.escapeHtml(entry.maxLabel)})` : '—'}</td>
          <td${minCellClass}>${entry.minScore !== null ? `${model.formatScore(entry.minScore)} (${model.escapeHtml(entry.minLabel)})` : '—'}</td>
          <td>${model.escapeHtml(consistencyText)}</td>
          <td>${model.escapeHtml(trendText)}</td>
          <td>${entry.ratedCount} / ${entry.totalEpisodes} ${labels.unitShortPlural} · ${entry.seasonsCount} ${entry.seasonsCount === 1 ? labels.sectionShort.toLowerCase() : labels.sectionShortPlural}</td>
        </tr>
      `;
    }).join('');

    dom.compareTableWrap.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Título / Usuario</th>
            <th>Promedio</th>
            <th>Mediana</th>
            <th>Mejor Nota</th>
            <th>Peor Nota</th>
            <th>Consistencia</th>
            <th>Tendencia</th>
            <th>Avance</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  /**
   * Actualiza las opciones del filtro por usuario en el catálogo global.
   */
  function syncUserFilterOptions(ctx) {
    const cmp = ctx.compare;
    const select = cmp.dom.compareUserFilter;
    if (!select) return;

    const currentVal = cmp.userFilter || 'all';
    const userMap = new Map();
    cmp.catalog.forEach((entry) => {
      if (!userMap.has(entry.userSlug)) {
        userMap.set(entry.userSlug, entry.userDisplayName);
      }
    });

    const sortedUsers = Array.from(userMap.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
    select.innerHTML = '<option value="all">Todos los usuarios</option>';
    sortedUsers.forEach(([slug, displayName]) => {
      const opt = document.createElement('option');
      opt.value = slug;
      opt.textContent = `${displayName} (@${slug})`;
      select.appendChild(opt);
    });

    select.value = userMap.has(currentVal) ? currentVal : 'all';
    cmp.userFilter = select.value;
  }

  /**
   * Renderiza el catálogo/ranking completo de series subidas con búsqueda, filtros y selección.
   */
  function renderCatalog(ctx, selectedEntries, actions) {
    const cmp = ctx.compare;
    const dom = cmp.dom;
    if (!dom.compareCatalogList) return;

    const colorByKey = new Map(selectedEntries.map((e) => [e.key, e.color]));
    const query = (cmp.searchQuery || '').trim().toLowerCase();
    const sourceItems = actions.getActiveCatalogSource(ctx);

    const filtered = sourceItems.filter((entry) => {
      if (cmp.onlyRated && entry.ratedCount === 0) return false;
      if (cmp.userFilter !== 'all' && entry.userSlug !== cmp.userFilter) return false;
      if (query) {
        const matches =
          entry.title.toLowerCase().includes(query) ||
          (entry.seriesTitle && entry.seriesTitle.toLowerCase().includes(query)) ||
          entry.userDisplayName.toLowerCase().includes(query) ||
          entry.userSlug.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (cmp.sortBy === 'avg_asc') {
        const av = a.avgScore ?? Infinity;
        const bv = b.avgScore ?? Infinity;
        if (av !== bv) return av - bv;
      } else if (cmp.sortBy === 'rated_desc') {
        if (a.ratedCount !== b.ratedCount) return b.ratedCount - a.ratedCount;
      } else if (cmp.sortBy === 'max_desc') {
        const am = a.maxScore ?? -1;
        const bm = b.maxScore ?? -1;
        if (am !== bm) return bm - am;
      } else if (cmp.sortBy === 'title_asc') {
        return a.title.localeCompare(b.title, 'es');
      } else {
        const aHas = a.avgScore !== null ? 1 : 0;
        const bHas = b.avgScore !== null ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        if (a.avgScore !== null && b.avgScore !== null && a.avgScore !== b.avgScore) {
          return b.avgScore - a.avgScore;
        }
      }
      return b.ratedCount - a.ratedCount || a.title.localeCompare(b.title, 'es');
    });

    if (dom.compareCatalogCount) {
      dom.compareCatalogCount.textContent = `${sorted.length} ${sorted.length === 1 ? 'resultado' : 'resultados'}`;
    }

    dom.compareCatalogList.innerHTML = '';
    if (sorted.length === 0) {
      if (dom.compareCatalogEmpty) dom.compareCatalogEmpty.hidden = false;
      return;
    }
    if (dom.compareCatalogEmpty) dom.compareCatalogEmpty.hidden = true;

    const fragment = document.createDocumentFragment();
    sorted.forEach((entry, idx) => {
      const isSelected = colorByKey.has(entry.key);
      const assignedColor = colorByKey.get(entry.key) || '#38bdf8';

      const card = document.createElement('article');
      card.className = `catalog-card${isSelected ? ' is-selected' : ''}`;
      if (isSelected) {
        card.style.setProperty('--series-color', assignedColor);
      }

      const rankClass = idx === 0 && cmp.sortBy === 'avg_desc' && entry.ratedCount > 0
        ? ' is-top1'
        : (idx === 1 && cmp.sortBy === 'avg_desc' && entry.ratedCount > 0
          ? ' is-top2'
          : (idx === 2 && cmp.sortBy === 'avg_desc' && entry.ratedCount > 0 ? ' is-top3' : ''));

      const labels = model.getMediaLabels(entry.mediaType, entry.ratingMode);
      const scoreClass = model.getScoreColorClass(entry.avgScore);
      const avgLabel = entry.avgScore !== null ? entry.avgScore.toFixed(2) : '—';
      const maxPill = entry.maxScore !== null ? `Máx ${model.formatScore(entry.maxScore)}` : 'Sin notas';
      const minPill = entry.minScore !== null ? `Mín ${model.formatScore(entry.minScore)}` : 'Sin mín';
      const mediaBadgeHtml = `<span class="compare-media-badge ${labels.mediaType === 'game' ? 'is-game' : 'is-series'}">${labels.icon} ${labels.entitySingularCap}</span>`;
      const typePillHtml = entry.itemType && entry.itemType !== 'series'
        ? `<span class="compare-type-badge">${model.escapeHtml(entry.badgeLabel || (entry.itemType === 'arc' ? labels.groupSingularCap : labels.sectionShort))}</span>`
        : '';
      const seasonCountMetric = entry.itemType === 'series'
        ? `<span class="catalog-metric-pill">${entry.seasonsCount} ${entry.seasonsCount === 1 ? labels.sectionShort.toLowerCase() : labels.sectionShortPlural}</span>`
        : '';

      card.innerHTML = `
        <div class="catalog-card-top">
          <div class="catalog-rank-title">
            <div class="catalog-rank-row">
              <span class="catalog-rank-badge${rankClass}">#${idx + 1}</span>
              ${mediaBadgeHtml}
              ${typePillHtml}
              <span class="catalog-user-link">@${model.escapeHtml(entry.userDisplayName)}</span>
            </div>
            <h3 class="catalog-series-title" title="${model.escapeHtml(entry.title)}">${model.escapeHtml(entry.title)}</h3>
          </div>
          <span class="catalog-avg-pill ${scoreClass}">${avgLabel}</span>
        </div>

        <div class="catalog-metrics-row">
          <span class="catalog-metric-pill">${entry.ratedCount} / ${entry.totalEpisodes} ${labels.unitShortPlural}</span>
          ${seasonCountMetric}
          <span class="catalog-metric-pill">${model.escapeHtml(maxPill)}</span>
          <span class="catalog-metric-pill">${model.escapeHtml(minPill)}</span>
        </div>

        <div class="catalog-subitems-row" hidden></div>

        <div class="catalog-card-actions">
          <button
            type="button"
            class="btn-secondary catalog-compare-btn${isSelected ? ' is-active' : ''}"
            ${isSelected ? `style="--series-color:${assignedColor}"` : ''}
          >
            ${isSelected ? '✓ En comparativa' : '+ Comparar'}
          </button>
          <button type="button" class="btn-pill catalog-open-profile-btn" title="Abrir este ${labels.entitySingular} en el perfil de @${model.escapeHtml(entry.userSlug)}">
            Ver ${labels.entitySingular} →
          </button>
        </div>
      `;

      // En tarjetas principales, permitir añadir/comparar rápidamente sus secciones y grupos
      const subRow = card.querySelector('.catalog-subitems-row');
      if (subRow && (!entry.itemType || entry.itemType === 'series')) {
        const seaSummaries = Array.isArray(entry.seasonSummaries) ? entry.seasonSummaries : [];
        const arcSummaries = Array.isArray(entry.arcSummaries) ? entry.arcSummaries : [];
        const hasMultipleSeasons = seaSummaries.length > 1;
        const hasArcs = arcSummaries.length > 0;

        if (hasMultipleSeasons || hasArcs) {
          subRow.hidden = false;
          const ratedSeasons = seaSummaries.filter((s) => s.ratedCount > 0);
          if (ratedSeasons.length >= 2) {
            const compareSeasonsBtn = document.createElement('button');
            compareSeasonsBtn.type = 'button';
            compareSeasonsBtn.className = 'catalog-subitem-btn is-bulk';
            compareSeasonsBtn.textContent = `⚖️ Sus ${labels.sectionPlural}`;
            compareSeasonsBtn.title = `Comparar todas las ${labels.sectionPlural} de este ${labels.entitySingular}`;
            compareSeasonsBtn.addEventListener('click', () => {
              ctx.playUiPop();
              cmp.selectedKeys = ratedSeasons
                .slice(0, model.MAX_COMPARE_ITEMS)
                .map((s) => `${entry.userSlug}::${entry.seriesId}::season::${s.id}`);
              cmp.hoverState = null;
              actions.renderCompareAll(ctx);
            });
            subRow.appendChild(compareSeasonsBtn);
          }

          if (hasMultipleSeasons) {
            seaSummaries.forEach((sea) => {
              if (sea.ratedCount === 0) return;
              const seaKey = `${entry.userSlug}::${entry.seriesId}::season::${sea.id}`;
              const seaSelected = colorByKey.has(seaKey);
              const subBtn = document.createElement('button');
              subBtn.type = 'button';
              subBtn.className = `catalog-subitem-btn${seaSelected ? ' is-active' : ''}`;
              subBtn.style.setProperty('--sub-color', seaSelected ? colorByKey.get(seaKey) : (sea.color || '#38bdf8'));
              subBtn.innerHTML = `<i class="catalog-subitem-dot"></i><span>${model.escapeHtml(sea.shortLabel)} · ${sea.avgScore.toFixed(1)}</span>`;
              subBtn.title = `${seaSelected ? 'Quitar' : 'Comparar'} ${sea.label}`;
              subBtn.addEventListener('click', () => {
                ctx.playUiPop();
                actions.toggleSeriesSelection(ctx, seaKey);
              });
              subRow.appendChild(subBtn);
            });
          }

          if (hasArcs) {
            arcSummaries.forEach((arc) => {
              if (arc.ratedCount === 0) return;
              const arcKey = `${entry.userSlug}::${entry.seriesId}::arc::${arc.seasonId}::${arc.id}`;
              const arcSelected = colorByKey.has(arcKey);
              const subBtn = document.createElement('button');
              subBtn.type = 'button';
              subBtn.className = `catalog-subitem-btn is-arc${arcSelected ? ' is-active' : ''}`;
              subBtn.style.setProperty('--sub-color', arcSelected ? colorByKey.get(arcKey) : (arc.color || '#f472b6'));
              subBtn.innerHTML = `<i class="catalog-subitem-dot"></i><span>${model.escapeHtml(arc.name)} · ${arc.avgScore.toFixed(1)}</span>`;
              subBtn.title = `${arcSelected ? 'Quitar' : 'Comparar'} arco ${arc.name}`;
              subBtn.addEventListener('click', () => {
                ctx.playUiPop();
                actions.toggleSeriesSelection(ctx, arcKey);
              });
              subRow.appendChild(subBtn);
            });
          }

          if (subRow.children.length === 0) {
            subRow.hidden = true;
          }
        }
      }

      card.querySelector('.catalog-compare-btn').addEventListener('click', () => {
        ctx.playUiPop();
        actions.toggleSeriesSelection(ctx, entry.key);
      });

      card.querySelector('.catalog-open-profile-btn').addEventListener('click', async () => {
        ctx.playUiPop();
        await ctx.openProfile(entry.userSlug, { seriesId: entry.seriesId });
      });

      fragment.appendChild(card);
    });

    dom.compareCatalogList.appendChild(fragment);
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.compareRender = {
    syncCompareControlsUi,
    renderSelectionPanel,
    renderChartLegend,
    renderHeadToHead,
    renderCompareTable,
    syncUserFilterOptions,
    renderCatalog
  };
})(window);
