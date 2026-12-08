/**
 * Controlador de la vista de Comparador de Series:
 * carga el catálogo multiusuario, administra las series seleccionadas (hasta 6),
 * el gráfico comparativo, el cara a cara (2 series), la tabla comparativa y el ranking global.
 */
(function (global) {
  const { model, compareChart } = global.SeriesTracker;

  /**
   * Recolecta las referencias DOM exclusivas del comparador.
   */
  function collectCompareDom() {
    return {
      trackerView: document.getElementById('tracker-view'),
      compareView: document.getElementById('compare-view'),
      openCompareBtn: document.getElementById('open-compare-btn'),
      bannerCompareBtn: document.getElementById('banner-compare-btn'),
      compareCurrentSeriesBtn: document.getElementById('compare-current-series-btn'),
      authCompareBtn: document.getElementById('auth-compare-btn'),

      compareBackBtn: document.getElementById('compare-back-btn'),
      compareRefreshBtn: document.getElementById('compare-refresh-btn'),
      compareMetaPill: document.getElementById('compare-meta-pill'),
      compareCountLabel: document.getElementById('compare-count-label'),
      compareTop4Btn: document.getElementById('compare-top4-btn'),
      compareClearBtn: document.getElementById('compare-clear-btn'),
      compareSelectedChips: document.getElementById('compare-selected-chips'),
      compareSharedWrap: document.getElementById('compare-shared-wrap'),
      compareSharedList: document.getElementById('compare-shared-list'),

      compareModeBtns: document.querySelectorAll('[data-compare-mode]'),
      compareLineBtns: document.querySelectorAll('[data-compare-line]'),
      compareLineGroup: document.getElementById('compare-line-group'),
      compareScaleBtns: document.querySelectorAll('[data-compare-scale]'),
      compareAvgToggleBtn: document.getElementById('compare-avg-toggle-btn'),
      compareExportPngBtn: document.getElementById('compare-export-png-btn'),
      compareChartSubtitle: document.getElementById('compare-chart-subtitle'),
      compareChartContainer: document.getElementById('compare-chart-container'),
      compareChartCanvas: document.getElementById('compare-chart'),
      compareChartTooltip: document.getElementById('compare-chart-tooltip'),
      compareChartEmpty: document.getElementById('compare-chart-empty'),
      compareChartLegend: document.getElementById('compare-chart-legend'),

      compareH2hCard: document.getElementById('compare-h2h-card'),
      compareH2hBody: document.getElementById('compare-h2h-body'),
      compareTableCard: document.getElementById('compare-table-card'),
      compareTableWrap: document.getElementById('compare-table-wrap'),

      compareSearchInput: document.getElementById('compare-search-input'),
      compareTypeFilter: document.getElementById('compare-type-filter'),
      compareUserFilter: document.getElementById('compare-user-filter'),
      compareSortSelect: document.getElementById('compare-sort-select'),
      compareOnlyRated: document.getElementById('compare-only-rated'),
      compareCatalogCount: document.getElementById('compare-catalog-count'),
      compareCatalogList: document.getElementById('compare-catalog-list'),
      compareCatalogEmpty: document.getElementById('compare-catalog-empty')
    };
  }

  /**
   * Devuelve las entradas seleccionadas (series, temporadas o arcos) con su color asignado.
   */
  function getSelectedEntries(ctx) {
    const cmp = ctx.compare;
    if (!cmp) return [];
    const byKey = cmp.itemsCatalog && cmp.itemsCatalog.byKey
      ? cmp.itemsCatalog.byKey
      : new Map(cmp.catalog.map((entry) => [entry.key, entry]));
    const selected = [];
    cmp.selectedKeys.forEach((key, idx) => {
      const entry = byKey.get(key);
      if (entry) {
        selected.push({
          ...entry,
          color: model.COMPARE_PALETTE[idx % model.COMPARE_PALETTE.length]
        });
      }
    });
    return selected;
  }

  /**
   * Devuelve el conjunto de elementos del catálogo correspondiente al filtro de tipo activo.
   */
  function getActiveCatalogSource(ctx) {
    const cmp = ctx.compare;
    if (!cmp || !cmp.itemsCatalog) return cmp?.catalog || [];
    if (cmp.typeFilter === 'season') return cmp.itemsCatalog.seasonItems;
    if (cmp.typeFilter === 'arc') return cmp.itemsCatalog.arcItems;
    if (cmp.typeFilter === 'all') return cmp.itemsCatalog.allItems;
    return cmp.itemsCatalog.seriesItems;
  }

  /**
   * Actualiza la URL del navegador con ?view=compare o ?user=<slug>.
   */
  function syncCompareUrl(ctx, isCompareOpen) {
    try {
      const url = new URL(window.location.href);
      if (isCompareOpen) {
        url.searchParams.set('view', 'compare');
        url.searchParams.delete('user');
      } else {
        url.searchParams.delete('view');
        if (ctx.viewedProfile && ctx.viewedProfile.slug) {
          url.searchParams.set('user', ctx.viewedProfile.slug);
        }
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignorar en file:// si el navegador restringe history.replaceState
    }
  }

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
      episode: 'Puntuación capítulo a capítulo en orden de emisión',
      progress: 'Evolución normalizada del 0% al 100% de cada serie (ideal para comparar series de distinta duración)',
      season: 'Promedio por temporada de las series seleccionadas',
      summary: 'Promedio general y rango mínimo–máximo de cada serie'
    };
    if (dom.compareChartSubtitle) {
      const scaleDesc = cmp.yScaleMode === 'auto' ? 'escala automática' : 'escala 0–10';
      dom.compareChartSubtitle.textContent = `${modeSubtitles[cmp.mode] || ''} (${scaleDesc})`;
    }
  }

  /**
   * Renderiza las píldoras de series seleccionadas y las sugerencias compartidas entre usuarios.
   */
  function renderSelectionPanel(ctx, selectedEntries) {
    const cmp = ctx.compare;
    const dom = cmp.dom;
    const uniqueUsers = new Set(cmp.catalog.map((e) => e.userSlug));

    if (dom.compareMetaPill) {
      dom.compareMetaPill.textContent = `${cmp.catalog.length} ${cmp.catalog.length === 1 ? 'serie' : 'series'} · ${uniqueUsers.size} ${uniqueUsers.size === 1 ? 'usuario' : 'usuarios'}`;
    }
    if (dom.compareCountLabel) {
      dom.compareCountLabel.textContent = `${selectedEntries.length} / ${model.MAX_COMPARE_ITEMS} seleccionadas`;
    }
    if (dom.compareClearBtn) {
      dom.compareClearBtn.disabled = selectedEntries.length === 0;
    }

    if (dom.compareSelectedChips) {
      dom.compareSelectedChips.innerHTML = '';
      if (selectedEntries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'compare-empty-selection';
        empty.textContent = 'Elige hasta 6 series del catálogo de abajo (o pulsa "Top 4 mejores") para compararlas en el gráfico.';
        dom.compareSelectedChips.appendChild(empty);
      } else {
        selectedEntries.forEach((entry) => {
          const chip = document.createElement('div');
          chip.className = 'compare-chip';
          chip.style.setProperty('--series-color', entry.color);

          const avgText = model.isRated(entry.avgScore) ? entry.avgScore.toFixed(2) : '—';
          const typeTagHtml = entry.itemType && entry.itemType !== 'series'
            ? `<span class="compare-type-badge">${entry.itemType === 'arc' ? 'Arco' : 'Temp'}</span>`
            : '';
          chip.innerHTML = `
            <span class="compare-chip-dot"></span>
            ${typeTagHtml}
            <span>${model.escapeHtml(entry.title)}</span>
            <span class="compare-chip-user">@${model.escapeHtml(entry.userSlug)}</span>
            <span class="compare-chip-avg">${avgText}</span>
            <button type="button" class="compare-chip-remove" aria-label="Quitar ${model.escapeHtml(entry.title)}">×</button>
          `;

          chip.querySelector('.compare-chip-remove').addEventListener('click', () => {
            ctx.playUiPop();
            toggleSeriesSelection(ctx, entry.key);
          });

          dom.compareSelectedChips.appendChild(chip);
        });
      }
    }

    // Coincidencias de la misma serie puntuada por múltiples usuarios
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
          btn.textContent = `⚡ ${group.displayTitle} (${group.userCount} usuarios)`;
          btn.title = 'Comparar las notas de todos los usuarios para esta serie';
          btn.addEventListener('click', () => {
            ctx.playUiPop();
            cmp.selectedKeys = group.entries.slice(0, model.MAX_COMPARE_ITEMS).map((e) => e.key);
            cmp.hoverState = null;
            renderCompareAll(ctx);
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

    const sameBadgeHtml = h2h.sameTitle
      ? '<span class="h2h-same-badge">Misma serie · Opiniones enfrentadas</span>'
      : '';

    dom.compareH2hBody.innerHTML = `
      <div class="h2h-head">
        <h2 class="section-title">⚔️ Cara a Cara</h2>
        ${sameBadgeHtml}
      </div>
      <div class="h2h-grid">
        <div class="h2h-side" style="--series-color:${entryA.color}">
          <span class="h2h-series-name">${model.escapeHtml(entryA.title)}</span>
          <span class="h2h-user">@${model.escapeHtml(entryA.userDisplayName)} · ${entryA.ratedCount} caps</span>
          <strong class="h2h-score">${entryA.avgScore.toFixed(2)}</strong>
        </div>
        <div class="h2h-center">
          <span class="h2h-diff-pill">${model.escapeHtml(diffHeadline)}</span>
          <span class="h2h-sub">En ${h2h.commonCount} ${h2h.commonCount === 1 ? 'capítulo comparable' : 'capítulos comparables'}</span>
        </div>
        <div class="h2h-side is-right" style="--series-color:${entryB.color}">
          <span class="h2h-series-name">${model.escapeHtml(entryB.title)}</span>
          <span class="h2h-user">@${model.escapeHtml(entryB.userDisplayName)} · ${entryB.ratedCount} caps</span>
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
      const avgCellClass = canHighlightBest && entry.avgScore === bestAvg ? ' class="is-best"' : '';
      const medianCellClass = canHighlightBest && entry.median === bestMedian ? ' class="is-best"' : '';
      const maxCellClass = canHighlightBest && entry.maxScore === bestMax ? ' class="is-best"' : '';
      const minCellClass = canHighlightBest && entry.minScore === bestMin ? ' class="is-best"' : '';

      let trendText = '—';
      if (entry.trend) {
        const arrow = entry.trend.direction === 'up' ? '↗' : (entry.trend.direction === 'down' ? '↘' : '→');
        const sign = entry.trend.slope >= 0 ? '+' : '';
        trendText = `${arrow} ${sign}${entry.trend.slope.toFixed(2)}/cap`;
      }

      const consistencyText = entry.ratedCount >= 2 && entry.stdDev !== null
        ? `${entry.consistencyLabel} (σ ${entry.stdDev.toFixed(2)})`
        : entry.consistencyLabel;

      const typeNote = entry.itemType && entry.itemType !== 'series'
        ? ` · ${entry.itemType === 'arc' ? 'Arco' : 'Temporada'}`
        : '';

      return `
        <tr>
          <td>
            <div class="compare-table-series">
              <span class="compare-table-dot" style="background:${entry.color}"></span>
              <div>
                <div class="compare-table-title">${model.escapeHtml(entry.title)}</div>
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
          <td>${entry.ratedCount} / ${entry.totalEpisodes} caps · ${entry.seasonsCount} temp.</td>
        </tr>
      `;
    }).join('');

    dom.compareTableWrap.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Serie / Usuario</th>
            <th>Promedio</th>
            <th>Mediana</th>
            <th>Mejor Cap</th>
            <th>Peor Cap</th>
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
  function renderCatalog(ctx, selectedEntries) {
    const cmp = ctx.compare;
    const dom = cmp.dom;
    if (!dom.compareCatalogList) return;

    const colorByKey = new Map(selectedEntries.map((e) => [e.key, e.color]));
    const query = (cmp.searchQuery || '').trim().toLowerCase();
    const sourceItems = getActiveCatalogSource(ctx);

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
        // 'avg_desc' por defecto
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

      const scoreClass = model.getScoreColorClass(entry.avgScore);
      const avgLabel = entry.avgScore !== null ? entry.avgScore.toFixed(2) : '—';
      const maxPill = entry.maxScore !== null ? `Máx ${model.formatScore(entry.maxScore)}` : 'Sin notas';
      const minPill = entry.minScore !== null ? `Mín ${model.formatScore(entry.minScore)}` : 'Sin mín';
      const typePillHtml = entry.itemType && entry.itemType !== 'series'
        ? `<span class="compare-type-badge">${model.escapeHtml(entry.badgeLabel || (entry.itemType === 'arc' ? 'Arco' : 'Temp'))}</span>`
        : '';
      const seasonCountMetric = entry.itemType === 'series'
        ? `<span class="catalog-metric-pill">${entry.seasonsCount} ${entry.seasonsCount === 1 ? 'temp.' : 'temps.'}</span>`
        : '';

      card.innerHTML = `
        <div class="catalog-card-top">
          <div class="catalog-rank-title">
            <div class="catalog-rank-row">
              <span class="catalog-rank-badge${rankClass}">#${idx + 1}</span>
              ${typePillHtml}
              <span class="catalog-user-link">@${model.escapeHtml(entry.userDisplayName)}</span>
            </div>
            <h3 class="catalog-series-title" title="${model.escapeHtml(entry.title)}">${model.escapeHtml(entry.title)}</h3>
          </div>
          <span class="catalog-avg-pill ${scoreClass}">${avgLabel}</span>
        </div>

        <div class="catalog-metrics-row">
          <span class="catalog-metric-pill">${entry.ratedCount} / ${entry.totalEpisodes} caps</span>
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
          <button type="button" class="btn-pill catalog-open-profile-btn" title="Abrir esta serie en el perfil de @${model.escapeHtml(entry.userSlug)}">
            Ver serie →
          </button>
        </div>
      `;

      // En tarjetas de serie completa, permitir añadir/comparar rápidamente sus temporadas y arcos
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
            compareSeasonsBtn.textContent = '⚖️ Sus temps';
            compareSeasonsBtn.title = 'Comparar todas las temporadas de esta serie';
            compareSeasonsBtn.addEventListener('click', () => {
              ctx.playUiPop();
              cmp.selectedKeys = ratedSeasons
                .slice(0, model.MAX_COMPARE_ITEMS)
                .map((s) => `${entry.userSlug}::${entry.seriesId}::season::${s.id}`);
              cmp.hoverState = null;
              renderCompareAll(ctx);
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
                toggleSeriesSelection(ctx, seaKey);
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
                toggleSeriesSelection(ctx, arcKey);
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
        toggleSeriesSelection(ctx, entry.key);
      });

      card.querySelector('.catalog-open-profile-btn').addEventListener('click', async () => {
        ctx.playUiPop();
        await ctx.openProfile(entry.userSlug, { seriesId: entry.seriesId });
      });

      fragment.appendChild(card);
    });

    dom.compareCatalogList.appendChild(fragment);
  }

  /**
   * Redibuja únicamente el gráfico comparativo.
   */
  function drawChartOnly(ctx) {
    const cmp = ctx.compare;
    if (!cmp || !cmp.open) return;
    const dom = cmp.dom;
    const selectedEntries = getSelectedEntries(ctx);
    cmp.hitData = compareChart.renderCompareChart(
      dom.compareChartCanvas,
      dom.compareChartContainer,
      dom.compareChartEmpty,
      dom.compareChartTooltip,
      selectedEntries,
      {
        mode: cmp.mode,
        lineStyle: cmp.lineStyle,
        yScaleMode: cmp.yScaleMode,
        showAverages: cmp.showAverages,
        hoverState: cmp.hoverState
      }
    );
  }

  /**
   * Renderiza por completo la vista del comparador.
   */
  function renderCompareAll(ctx) {
    const cmp = ctx.compare;
    if (!cmp || !cmp.open) return;

    const selectedEntries = getSelectedEntries(ctx);
    syncCompareControlsUi(ctx);
    renderSelectionPanel(ctx, selectedEntries);
    drawChartOnly(ctx);
    renderChartLegend(ctx, selectedEntries);
    renderHeadToHead(ctx, selectedEntries);
    renderCompareTable(ctx, selectedEntries);
    renderCatalog(ctx, selectedEntries);
  }

  /**
   * Añade o quita una serie de la selección comparativa respetando el máximo de 6.
   */
  function toggleSeriesSelection(ctx, key) {
    const cmp = ctx.compare;
    const existsIdx = cmp.selectedKeys.indexOf(key);
    if (existsIdx >= 0) {
      cmp.selectedKeys.splice(existsIdx, 1);
    } else {
      if (cmp.selectedKeys.length >= model.MAX_COMPARE_ITEMS) {
        ctx.showToast(`Puedes comparar hasta ${model.MAX_COMPARE_ITEMS} series a la vez. Quita una primero.`);
        return;
      }
      cmp.selectedKeys.push(key);
    }
    cmp.hoverState = null;
    if (cmp.dom.compareChartTooltip) cmp.dom.compareChartTooltip.hidden = true;
    renderCompareAll(ctx);
  }

  /**
   * Carga todos los perfiles públicos desde el servidor (o localDbApi) y construye el catálogo.
   */
  async function refreshCatalog(ctx, options = {}) {
    const cmp = ctx.compare;
    if (!ctx.isReadOnly() && ctx.pendingSync) {
      await ctx.flushPendingSave();
    }

    let profiles = [];
    try {
      profiles = await ctx.api.apiListCompareProfiles();
    } catch (err) {
      ctx.showToast(err.message || 'No se pudieron cargar las series para comparar.');
      profiles = [];
    }

    // Superponer el estado actual en memoria del perfil abierto para reflejar ediciones recientes
    if (ctx.viewedProfile && ctx.state) {
      const idx = profiles.findIndex((p) => p && p.slug === ctx.viewedProfile.slug);
      const liveProfile = {
        slug: ctx.viewedProfile.slug,
        displayName: ctx.viewedProfile.displayName,
        updatedAt: ctx.viewedProfile.updatedAt || new Date().toISOString(),
        data: model.sanitizeState(ctx.state)
      };
      if (idx >= 0) {
        profiles[idx] = { ...profiles[idx], ...liveProfile };
      } else if (ctx.session && ctx.session.slug === ctx.viewedProfile.slug) {
        profiles.unshift(liveProfile);
      }
    }

    cmp.catalog = model.buildSeriesCatalog(profiles);
    cmp.itemsCatalog = model.buildCompareItemsCatalog(cmp.catalog);
    cmp.sharedGroups = model.groupSharedSeries(cmp.catalog);

    if (options.typeFilter && ['series', 'season', 'arc', 'all'].includes(options.typeFilter)) {
      cmp.typeFilter = options.typeFilter;
      if (cmp.dom.compareTypeFilter) {
        cmp.dom.compareTypeFilter.value = cmp.typeFilter;
      }
    }

    // Conservar solo claves existentes tras recargar
    const validKeys = cmp.itemsCatalog.byKey;
    cmp.selectedKeys = cmp.selectedKeys.filter((k) => validKeys.has(k));

    if (Array.isArray(options.preselectKeys) && options.preselectKeys.length > 0) {
      const nextPreselected = options.preselectKeys
        .filter((k) => validKeys.has(k))
        .slice(0, model.MAX_COMPARE_ITEMS);
      if (nextPreselected.length > 0) {
        cmp.selectedKeys = nextPreselected;
      }
    } else if (options.preselectKey && validKeys.has(options.preselectKey)) {
      const targetEntry = validKeys.get(options.preselectKey);
      const nextKeys = [options.preselectKey];
      if (options.includeSameTitle && targetEntry && targetEntry.normalizedTitle) {
        cmp.catalog.forEach((entry) => {
          if (
            entry.key !== options.preselectKey &&
            entry.normalizedTitle === targetEntry.normalizedTitle &&
            nextKeys.length < model.MAX_COMPARE_ITEMS
          ) {
            nextKeys.push(entry.key);
          }
        });
      }
      cmp.selectedKeys = nextKeys;
    } else if (cmp.selectedKeys.length === 0) {
      const ratedCatalog = cmp.catalog.filter((e) => e.ratedCount > 0);
      if (cmp.sharedGroups.length > 0) {
        cmp.selectedKeys = cmp.sharedGroups[0].entries.slice(0, model.MAX_COMPARE_ITEMS).map((e) => e.key);
      } else if (ratedCatalog.length > 0) {
        cmp.selectedKeys = ratedCatalog.slice(0, 3).map((e) => e.key);
      }
    }

    syncUserFilterOptions(ctx);
  }

  /**
   * Abre la vista del comparador y actualiza el catálogo de series.
   */
  async function openCompareView(ctx, options = {}) {
    const cmp = ctx.compare;
    if (!cmp) return;

    cmp.open = true;
    cmp.hoverState = null;
    if (cmp.dom.trackerView) cmp.dom.trackerView.hidden = true;
    if (cmp.dom.compareView) cmp.dom.compareView.hidden = false;
    if (cmp.dom.openCompareBtn) cmp.dom.openCompareBtn.classList.add('is-active');
    syncCompareUrl(ctx, true);

    await refreshCatalog(ctx, options);
    renderCompareAll(ctx);
  }

  /**
   * Cierra la vista del comparador y regresa al Series Tracker individual.
   */
  function closeCompareView(ctx, options = {}) {
    const cmp = ctx.compare;
    if (!cmp) return;

    cmp.open = false;
    cmp.hoverState = null;
    if (cmp.dom.compareChartTooltip) cmp.dom.compareChartTooltip.hidden = true;
    if (cmp.dom.compareView) cmp.dom.compareView.hidden = true;
    if (cmp.dom.trackerView) cmp.dom.trackerView.hidden = false;
    if (cmp.dom.openCompareBtn) cmp.dom.openCompareBtn.classList.remove('is-active');

    if (!options.skipUrl) {
      syncCompareUrl(ctx, false);
    }
    if (!options.skipRender) {
      ctx.renderAll();
    }
  }

  /**
   * Redibuja el gráfico comparativo al cambiar el tamaño de la ventana.
   */
  function handleResize(ctx) {
    if (ctx.compare && ctx.compare.open) {
      drawChartOnly(ctx);
    }
  }

  /**
   * Inicializa el estado y los listeners de eventos del comparador.
   */
  function initCompare(ctx) {
    const dom = collectCompareDom();
    ctx.compare = {
      open: false,
      catalog: [],
      itemsCatalog: null,
      sharedGroups: [],
      selectedKeys: [],
      mode: 'episode',
      lineStyle: 'smooth',
      yScaleMode: 'fixed',
      showAverages: false,
      searchQuery: '',
      typeFilter: 'series',
      userFilter: 'all',
      sortBy: 'avg_desc',
      onlyRated: true,
      hitData: null,
      hoverState: null,
      dom
    };

    if (dom.compareBackBtn) {
      dom.compareBackBtn.addEventListener('click', () => {
        ctx.playUiPop();
        closeCompareView(ctx);
      });
    }

    if (dom.compareRefreshBtn) {
      dom.compareRefreshBtn.addEventListener('click', async () => {
        ctx.playUiPop();
        await refreshCatalog(ctx);
        renderCompareAll(ctx);
        ctx.showToast('Series actualizadas para comparar');
      });
    }

    if (dom.compareTop4Btn) {
      dom.compareTop4Btn.addEventListener('click', () => {
        ctx.playUiPop();
        const source = getActiveCatalogSource(ctx);
        const topRated = source.filter((e) => e.ratedCount > 0).slice(0, 4);
        ctx.compare.selectedKeys = topRated.map((e) => e.key);
        ctx.compare.hoverState = null;
        renderCompareAll(ctx);
      });
    }

    if (dom.compareClearBtn) {
      dom.compareClearBtn.addEventListener('click', () => {
        ctx.playUiPop();
        ctx.compare.selectedKeys = [];
        ctx.compare.hoverState = null;
        renderCompareAll(ctx);
      });
    }

    dom.compareModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.compareMode;
        if (!nextMode || ctx.compare.mode === nextMode) return;
        ctx.playUiPop();
        ctx.compare.mode = nextMode;
        ctx.compare.hoverState = null;
        renderCompareAll(ctx);
      });
    });

    dom.compareLineBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLine = btn.dataset.compareLine;
        if (!nextLine || ctx.compare.lineStyle === nextLine) return;
        ctx.playUiPop();
        ctx.compare.lineStyle = nextLine;
        renderCompareAll(ctx);
      });
    });

    dom.compareScaleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextScale = btn.dataset.compareScale;
        if (!nextScale || ctx.compare.yScaleMode === nextScale) return;
        ctx.playUiPop();
        ctx.compare.yScaleMode = nextScale;
        ctx.compare.hoverState = null;
        renderCompareAll(ctx);
      });
    });

    if (dom.compareAvgToggleBtn) {
      dom.compareAvgToggleBtn.addEventListener('click', () => {
        ctx.playUiPop();
        ctx.compare.showAverages = !ctx.compare.showAverages;
        renderCompareAll(ctx);
      });
    }

    if (dom.compareExportPngBtn) {
      dom.compareExportPngBtn.addEventListener('click', () => {
        ctx.playUiPop();
        compareChart.exportComparePng(
          getSelectedEntries(ctx),
          {
            mode: ctx.compare.mode,
            lineStyle: ctx.compare.lineStyle,
            yScaleMode: ctx.compare.yScaleMode,
            showAverages: ctx.compare.showAverages
          },
          ctx.showToast
        );
      });
    }

    if (dom.compareSearchInput) {
      dom.compareSearchInput.addEventListener('input', (e) => {
        ctx.compare.searchQuery = e.target.value;
        renderCatalog(ctx, getSelectedEntries(ctx));
      });
    }

    if (dom.compareTypeFilter) {
      dom.compareTypeFilter.addEventListener('change', (e) => {
        ctx.playUiPop();
        ctx.compare.typeFilter = e.target.value;
        renderCatalog(ctx, getSelectedEntries(ctx));
      });
    }

    if (dom.compareUserFilter) {
      dom.compareUserFilter.addEventListener('change', (e) => {
        ctx.compare.userFilter = e.target.value;
        renderCatalog(ctx, getSelectedEntries(ctx));
      });
    }

    if (dom.compareSortSelect) {
      dom.compareSortSelect.addEventListener('change', (e) => {
        ctx.compare.sortBy = e.target.value;
        renderCatalog(ctx, getSelectedEntries(ctx));
      });
    }

    if (dom.compareOnlyRated) {
      dom.compareOnlyRated.addEventListener('change', (e) => {
        ctx.compare.onlyRated = Boolean(e.target.checked);
        renderCatalog(ctx, getSelectedEntries(ctx));
      });
    }

    // Hover y toque en el gráfico comparativo
    const handlePointerMove = (clientX, clientY) => {
      const cmp = ctx.compare;
      if (!cmp.open || !cmp.hitData || !dom.compareChartCanvas) return;
      const rect = dom.compareChartCanvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      const nextHover = compareChart.resolveHover(cmp.hitData, px, py);
      const prevKey = cmp.hoverState ? cmp.hoverState.key : null;
      const nextKey = nextHover ? nextHover.key : null;

      if (prevKey !== nextKey) {
        cmp.hoverState = nextHover;
        drawChartOnly(ctx);
      }

      if (nextHover) {
        compareChart.renderTooltip(dom.compareChartTooltip, dom.compareChartContainer, cmp.hitData, nextHover);
      } else if (dom.compareChartTooltip) {
        dom.compareChartTooltip.hidden = true;
      }
    };

    if (dom.compareChartCanvas) {
      dom.compareChartCanvas.addEventListener('mousemove', (e) => {
        handlePointerMove(e.clientX, e.clientY);
      });

      dom.compareChartCanvas.addEventListener('mouseleave', () => {
        if (ctx.compare.hoverState) {
          ctx.compare.hoverState = null;
          drawChartOnly(ctx);
        }
        if (dom.compareChartTooltip) dom.compareChartTooltip.hidden = true;
      });

      dom.compareChartCanvas.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches[0]) {
          handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      }, { passive: true });
    }
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.compare = {
    initCompare,
    openCompareView,
    closeCompareView,
    refreshCatalog,
    renderCompareAll,
    handleResize
  };
})(window);
