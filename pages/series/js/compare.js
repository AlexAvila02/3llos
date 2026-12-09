/**
 * Controlador de la vista de Comparador de Series:
 * estado, carga del catálogo multiusuario, selección y eventos del comparador.
 */
(function (global) {
  const { model, compareChart, compareRender } = global.SeriesTracker;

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
      compareMediaFilter: document.getElementById('compare-media-filter'),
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
    let baseList;
    if (cmp.typeFilter === 'season') baseList = cmp.itemsCatalog.seasonItems;
    else if (cmp.typeFilter === 'arc') baseList = cmp.itemsCatalog.arcItems;
    else if (cmp.typeFilter === 'all') baseList = cmp.itemsCatalog.allItems;
    else baseList = cmp.itemsCatalog.seriesItems;

    if (cmp.mediaFilter === 'series' || cmp.mediaFilter === 'game') {
      return baseList.filter((item) => (item.mediaType || 'series') === cmp.mediaFilter);
    }
    return baseList;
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

  const compareActions = {
    getActiveCatalogSource,
    renderCompareAll,
    toggleSeriesSelection
  };

  /**
   * Renderiza por completo la vista del comparador.
   */
  function renderCompareAll(ctx) {
    const cmp = ctx.compare;
    if (!cmp || !cmp.open) return;

    const selectedEntries = getSelectedEntries(ctx);
    compareRender.syncCompareControlsUi(ctx);
    compareRender.renderSelectionPanel(ctx, selectedEntries, compareActions);
    drawChartOnly(ctx);
    compareRender.renderChartLegend(ctx, selectedEntries);
    compareRender.renderHeadToHead(ctx, selectedEntries);
    compareRender.renderCompareTable(ctx, selectedEntries);
    compareRender.renderCatalog(ctx, selectedEntries, compareActions);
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
        ctx.showToast(`Puedes comparar hasta ${model.MAX_COMPARE_ITEMS} títulos a la vez. Quita uno primero.`);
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
    if (options.mediaFilter && ['all', 'series', 'game'].includes(options.mediaFilter)) {
      cmp.mediaFilter = options.mediaFilter;
      if (cmp.dom.compareMediaFilter) {
        cmp.dom.compareMediaFilter.value = cmp.mediaFilter;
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

    compareRender.syncUserFilterOptions(ctx);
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
      mediaFilter: 'all',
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
        ctx.showToast('Catálogo actualizado para comparar');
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

    const refreshCatalogList = () => compareRender.renderCatalog(ctx, getSelectedEntries(ctx), compareActions);

    if (dom.compareSearchInput) {
      dom.compareSearchInput.addEventListener('input', (e) => {
        ctx.compare.searchQuery = e.target.value;
        refreshCatalogList();
      });
    }

    if (dom.compareMediaFilter) {
      dom.compareMediaFilter.addEventListener('change', (e) => {
        ctx.playUiPop();
        ctx.compare.mediaFilter = e.target.value;
        refreshCatalogList();
      });
    }

    if (dom.compareTypeFilter) {
      dom.compareTypeFilter.addEventListener('change', (e) => {
        ctx.playUiPop();
        ctx.compare.typeFilter = e.target.value;
        refreshCatalogList();
      });
    }

    if (dom.compareUserFilter) {
      dom.compareUserFilter.addEventListener('change', (e) => {
        ctx.compare.userFilter = e.target.value;
        refreshCatalogList();
      });
    }

    if (dom.compareSortSelect) {
      dom.compareSortSelect.addEventListener('change', (e) => {
        ctx.compare.sortBy = e.target.value;
        refreshCatalogList();
      });
    }

    if (dom.compareOnlyRated) {
      dom.compareOnlyRated.addEventListener('change', (e) => {
        ctx.compare.onlyRated = Boolean(e.target.checked);
        refreshCatalogList();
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
