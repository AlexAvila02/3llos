/**
 * Gestión de tipo de obra (Series / Juegos), filtro de vista, vocabulario dinámico
 * y modal nativo <dialog> para crear juegos por aspectos o por avance.
 */
(function (global) {
  const model = global.SeriesTracker.model;

  /**
   * Devuelve las obras del perfil filtradas según el selector activo ('all' | 'series' | 'game').
   */
  function getFilteredItems(ctx) {
    const list = Array.isArray(ctx?.state?.seriesList) ? ctx.state.seriesList : [];
    const filter = ctx?.mediaFilter || 'all';
    if (filter === 'all') return list;
    return list.filter((item) => model.normalizeMediaType(item.mediaType) === filter);
  }

  /**
   * Actualiza los contadores y el estado activo de la barra de filtro Series / Juegos.
   */
  function renderMediaFilterBar(ctx) {
    const { el, state } = ctx;
    const list = Array.isArray(state?.seriesList) ? state.seriesList : [];
    const seriesCount = list.filter((it) => model.normalizeMediaType(it.mediaType) === 'series').length;
    const gameCount = list.filter((it) => model.normalizeMediaType(it.mediaType) === 'game').length;

    if (el.mediaCountAll) el.mediaCountAll.textContent = String(list.length);
    if (el.mediaCountSeries) el.mediaCountSeries.textContent = String(seriesCount);
    if (el.mediaCountGame) el.mediaCountGame.textContent = String(gameCount);

    const activeFilter = ctx.mediaFilter || 'all';
    if (el.mediaFilterBtns) {
      el.mediaFilterBtns.forEach((btn) => {
        const isActive = btn.dataset.mediaFilter === activeFilter;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }
  }

  /**
   * Adapta todas las etiquetas visibles de la interfaz al tipo de obra activo (Serie, Juego por avance o Juego por aspectos).
   */
  function syncMediaVocabularyUi(ctx, series, season) {
    const { el, state } = ctx;
    const labels = model.getMediaLabels(series);
    const isGame = labels.mediaType === 'game';
    const isAspects = labels.ratingMode === 'aspects';

    if (el.activeMediaBadge) {
      el.activeMediaBadge.className = `active-media-badge ${isGame ? 'is-game' : 'is-series'}`;
      if (isGame) {
        el.activeMediaBadge.textContent = isAspects ? '🎮 Juego · Aspectos' : '🎮 Juego · Avance';
      } else {
        el.activeMediaBadge.textContent = '📺 Serie';
      }
    }

    if (el.seriesTitleInput) {
      el.seriesTitleInput.placeholder = labels.titlePlaceholder;
    }

    if (el.compareCurrentSeriesText) {
      el.compareCurrentSeriesText.textContent = `Comparar este ${labels.entitySingular}`;
    }

    if (el.toggleMediaTypeText && el.toggleMediaTypeSub) {
      el.toggleMediaTypeText.textContent = isGame ? 'Convertir a Serie' : 'Convertir a Juego';
      el.toggleMediaTypeSub.textContent = 'Conserva tus secciones y notas';
    }

    if (el.toggleGameModeBtn) {
      el.toggleGameModeBtn.hidden = !isGame;
      if (el.toggleGameModeText && el.toggleGameModeSub) {
        el.toggleGameModeText.textContent = isAspects ? 'Puntuar por avance' : 'Puntuar por aspectos';
        el.toggleGameModeSub.textContent = isAspects
          ? 'Cambiar etiquetas a Partes y Misiones'
          : 'Cambiar etiquetas a Evaluación y Aspectos';
      }
    }

    if (el.deleteSeriesText) {
      el.deleteSeriesText.textContent = `Eliminar ${labels.entitySingular}`;
    }

    if (el.seasonDdCurrent) el.seasonDdCurrent.textContent = labels.sectionSingularCap;
    if (el.addSeasonText) {
      el.addSeasonText.textContent = isAspects ? 'Nueva evaluación / DLC' : `Nueva ${labels.sectionSingular}`;
    }
    if (el.deleteSeasonText) {
      el.deleteSeasonText.textContent = `Eliminar ${labels.sectionSingular}`;
    }

    // Etiquetas del desplegable de alcance del gráfico
    const scopeSeasonLabel = `${labels.sectionSingularCap} actual`;
    const scopeSeasonsLabel = `Elegir ${labels.sectionPlural}`;
    const scopeSeriesLabel = labels.wholeLabel;
    const hasArcsInSeason = Array.isArray(season?.arcs) && season.arcs.length >= 2;
    const scopeCompareLabel = series.seasons.length <= 1 && hasArcsInSeason
      ? `Comparar ${labels.groupPlural}`
      : `Comparar ${labels.sectionPlural}`;

    if (el.scopeSeasonTitle) el.scopeSeasonTitle.textContent = scopeSeasonLabel;
    if (el.scopeSeasonSub) el.scopeSeasonSub.textContent = `Solo la ${labels.sectionSingular} seleccionada`;
    if (el.scopeSeasonBtn) el.scopeSeasonBtn.dataset.ddLabel = scopeSeasonLabel;

    if (el.scopeSeasonsTitle) el.scopeSeasonsTitle.textContent = scopeSeasonsLabel;
    if (el.scopeSeasonsSub) el.scopeSeasonsSub.textContent = 'Una o varias, para ver y exportar';
    if (el.scopeSeasonsBtn) el.scopeSeasonsBtn.dataset.ddLabel = scopeSeasonsLabel;

    if (el.scopeSeriesTitle) el.scopeSeriesTitle.textContent = scopeSeriesLabel;
    if (el.scopeSeriesSub) el.scopeSeriesSub.textContent = `Todas las ${labels.sectionPlural} seguidas`;
    if (el.scopeSeriesBtn) el.scopeSeriesBtn.dataset.ddLabel = scopeSeriesLabel;

    if (el.scopeCompareSub) {
      el.scopeCompareSub.textContent = `${labels.sectionPluralCap} o ${labels.groupPlural} superpuestos`;
    }
    if (el.scopeCompareBtn) {
      el.scopeCompareBtn.dataset.ddLabel = scopeCompareLabel;
    }

    if (el.scopeDdBtn) {
      const ddCurrent = el.scopeDdBtn.querySelector('[data-dd-current]');
      if (ddCurrent) {
        const activeMap = {
          season: scopeSeasonLabel,
          seasons: scopeSeasonsLabel,
          series: scopeSeriesLabel,
          compare: scopeCompareLabel
        };
        const nextText = activeMap[state.chartScope] || scopeSeasonLabel;
        if (ddCurrent.textContent !== nextText) ddCurrent.textContent = nextText;
      }
    }

    if (el.arcsBarLabel) el.arcsBarLabel.textContent = `${labels.groupPluralCap}:`;
    if (el.arcsEmptyHint) {
      el.arcsEmptyHint.textContent = `Sin ${labels.groupPlural} definidos en esta ${labels.sectionSingular}`;
    }

    if (el.kpiLabelSeason) el.kpiLabelSeason.textContent = labels.sectionAvgLabel;
    if (el.kpiLabelSeries) el.kpiLabelSeries.textContent = labels.entityAvgLabel;
    if (el.kpiLabelMax) el.kpiLabelMax.textContent = labels.bestUnitLabel;
    if (el.kpiLabelMin) el.kpiLabelMin.textContent = labels.worstUnitLabel;

    if (el.seasonsFilterLabel) el.seasonsFilterLabel.textContent = labels.sectionPluralCap;
    if (el.internalCompareSeasonsBtn) el.internalCompareSeasonsBtn.textContent = labels.sectionPluralCap;
    if (el.internalCompareArcsBtn) el.internalCompareArcsBtn.textContent = labels.groupPluralCap;
    if (el.internalAlignUnitBtn) el.internalAlignUnitBtn.textContent = labels.unitPluralCap;

    if (el.legendSeasonAvgText) el.legendSeasonAvgText.textContent = labels.legendSectionAvg;
    if (el.legendSeriesAvgText) el.legendSeriesAvgText.textContent = labels.legendEntityAvg;

    if (el.chartEmptyTitle) {
      el.chartEmptyTitle.textContent = `Aún no hay ${labels.unitPlural} puntuados en esta vista.`;
    }

    if (el.batchPanelTitle) el.batchPanelTitle.textContent = `Generar ${labels.unitPlural} en lote`;
    if (el.batchFormLabel) el.batchFormLabel.textContent = `Cantidad de ${labels.unitPlural}`;
    if (el.batchAddBtn) el.batchAddBtn.textContent = `Generar N ${labels.unitPlural}`;
    if (el.addEpisodeBtn) el.addEpisodeBtn.textContent = `+ Añadir ${labels.unitSingularCap}`;
  }

  /**
   * Construye la lista seleccionable de aspectos iniciales dentro del modal de Nuevo Juego.
   */
  function renderNewGameAspectChips(ctx) {
    const { el } = ctx;
    if (!el.newGameAspectsGrid) return;

    el.newGameAspectsGrid.innerHTML = '';
    const defaultsSet = new Set(model.DEFAULT_GAME_ASPECTS);
    const allPresets = [...model.DEFAULT_GAME_ASPECTS, ...model.EXTRA_GAME_ASPECTS];

    const syncCount = () => {
      if (!el.newGameAspectsCount) return;
      const checked = el.newGameAspectsGrid.querySelectorAll('input[type="checkbox"]:checked').length;
      el.newGameAspectsCount.textContent = `${checked} ${checked === 1 ? 'seleccionado' : 'seleccionados'}`;
    };

    allPresets.forEach((name) => {
      const label = document.createElement('label');
      label.className = 'aspect-preset-chip';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = name;
      cb.checked = defaultsSet.has(name);
      cb.addEventListener('change', syncCount);

      const text = document.createElement('span');
      text.textContent = name;

      label.appendChild(cb);
      label.appendChild(text);
      el.newGameAspectsGrid.appendChild(label);
    });

    syncCount();
  }

  /**
   * Sincroniza la visibilidad del selector de aspectos según el modo elegido en el diálogo de Nuevo Juego.
   */
  function syncNewGameModeUi(ctx) {
    const { el } = ctx;
    if (!el.newGameModal) return;
    const selectedRadio = el.newGameModal.querySelector('input[name="game-rating-mode"]:checked');
    const mode = selectedRadio ? selectedRadio.value : 'aspects';

    el.newGameModal.querySelectorAll('[data-game-mode-card]').forEach((card) => {
      card.classList.toggle('is-selected', card.dataset.gameModeCard === mode);
    });
    if (el.newGameAspectsPicker) {
      el.newGameAspectsPicker.hidden = mode !== 'aspects';
    }
  }

  /**
   * Abre el diálogo nativo para crear un nuevo Juego eligiendo modo y plantilla.
   */
  function openNewGameModal(ctx) {
    if (ctx.isReadOnly()) return;
    const { el } = ctx;
    if (!el.newGameModal) return;

    const list = Array.isArray(ctx.state?.seriesList) ? ctx.state.seriesList : [];
    const nextGameNum = list.filter((it) => model.normalizeMediaType(it.mediaType) === 'game').length + 1;

    if (el.newGameTitleInput) {
      el.newGameTitleInput.value = '';
      el.newGameTitleInput.placeholder = `Ej: Nuevo Juego ${nextGameNum} (Elden Ring, Hollow Knight...)`;
    }

    const aspectsRadio = el.newGameModal.querySelector('input[name="game-rating-mode"][value="aspects"]');
    if (aspectsRadio) aspectsRadio.checked = true;

    renderNewGameAspectChips(ctx);
    syncNewGameModeUi(ctx);

    if (typeof el.newGameModal.showModal === 'function') {
      if (!el.newGameModal.open) el.newGameModal.showModal();
    } else {
      el.newGameModal.setAttribute('open', '');
    }

    if (el.newGameTitleInput) {
      setTimeout(() => el.newGameTitleInput.focus(), 20);
    }
  }

  /**
   * Cierra el diálogo nativo de Nuevo Juego.
   */
  function closeNewGameModal(ctx) {
    const { el } = ctx;
    if (!el.newGameModal) return;
    if (typeof el.newGameModal.close === 'function' && el.newGameModal.open) {
      el.newGameModal.close();
    } else {
      el.newGameModal.removeAttribute('open');
    }
  }

  /**
   * Respaldo de cierre por clic fuera del <dialog> en navegadores sin `closedby="any"` (Safari).
   */
  function installDialogClosedByFallback(dialog) {
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    });
  }

  /**
   * Conecta los eventos de filtro Series/Juegos, creación de juego y conversión de tipo/modo.
   */
  function bindMediaEvents(ctx) {
    const { el } = ctx;

    if (el.mediaFilterBtns) {
      el.mediaFilterBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextFilter = btn.dataset.mediaFilter || 'all';
          if (ctx.mediaFilter === nextFilter) return;
          ctx.playUiPop();
          ctx.mediaFilter = nextFilter;

          const filtered = getFilteredItems(ctx);
          if (filtered.length > 0 && !filtered.some((it) => it.id === ctx.state.activeSeriesId)) {
            ctx.state.activeSeriesId = filtered[0].id;
            ctx.activeArcFilter = null;
            ctx.finalScoreTarget = 'auto';
            if (ctx.hiddenCompareSegments) ctx.hiddenCompareSegments.clear();
            ctx.internalCompareHover = null;
            ctx.hoveredPointIndex = -1;
            if (!ctx.isReadOnly()) ctx.saveState();
          }

          ctx.syncChartControlsUi();
          ctx.renderAll();
        });
      });
    }

    if (el.addGameBtn) {
      el.addGameBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        openNewGameModal(ctx);
      });
    }

    if (el.newGameModal) {
      installDialogClosedByFallback(el.newGameModal);
      el.newGameModal.querySelectorAll('input[name="game-rating-mode"]').forEach((radio) => {
        radio.addEventListener('change', () => {
          ctx.playUiPop();
          syncNewGameModeUi(ctx);
        });
      });
    }

    if (el.newGameCloseBtn) {
      el.newGameCloseBtn.addEventListener('click', () => closeNewGameModal(ctx));
    }
    if (el.newGameCancelBtn) {
      el.newGameCancelBtn.addEventListener('click', () => closeNewGameModal(ctx));
    }

    if (el.newGameForm) {
      el.newGameForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();

        const selectedRadio = el.newGameModal.querySelector('input[name="game-rating-mode"]:checked');
        const ratingMode = selectedRadio && selectedRadio.value === 'progress' ? 'progress' : 'aspects';

        const list = ctx.state.seriesList;
        const gameCount = list.filter((it) => model.normalizeMediaType(it.mediaType) === 'game').length + 1;
        const rawTitle = (el.newGameTitleInput?.value || '').trim();
        const title = rawTitle || `Nuevo Juego ${gameCount}`;

        let aspectNames = null;
        if (ratingMode === 'aspects' && el.newGameAspectsGrid) {
          aspectNames = Array.from(el.newGameAspectsGrid.querySelectorAll('input[type="checkbox"]:checked'))
            .map((cb) => cb.value);
          if (aspectNames.length === 0) {
            aspectNames = [...model.DEFAULT_GAME_ASPECTS];
          }
        }

        const newGame = model.createMediaItem({
          title,
          mediaType: 'game',
          ratingMode,
          aspectNames
        });

        ctx.state.seriesList.push(newGame);
        ctx.state.activeSeriesId = newGame.id;
        if (ctx.mediaFilter === 'series') {
          ctx.mediaFilter = 'all';
        }
        ctx.activeArcFilter = null;
        ctx.finalScoreTarget = 'auto';
        if (ctx.hiddenCompareSegments) ctx.hiddenCompareSegments.clear();
        ctx.internalCompareHover = null;
        ctx.hoveredPointIndex = -1;

        closeNewGameModal(ctx);
        ctx.saveState();
        ctx.syncChartControlsUi();
        ctx.renderAll();

        if (!rawTitle && el.seriesTitleInput) {
          el.seriesTitleInput.focus();
          el.seriesTitleInput.select();
        }
        ctx.showToast(ratingMode === 'aspects'
          ? `Juego "${newGame.title}" creado por aspectos`
          : `Juego "${newGame.title}" creado por avance`);
      });
    }

    if (el.toggleMediaTypeBtn) {
      el.toggleMediaTypeBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        const { series } = ctx.getActiveContext();
        const currentType = model.normalizeMediaType(series.mediaType);
        if (currentType === 'series') {
          series.mediaType = 'game';
          series.ratingMode = 'progress';
          if (ctx.mediaFilter === 'series') ctx.mediaFilter = 'all';
          ctx.showToast('Convertido a Juego (por avance)');
        } else {
          series.mediaType = 'series';
          series.ratingMode = 'progress';
          if (ctx.mediaFilter === 'game') ctx.mediaFilter = 'all';
          ctx.showToast('Convertido a Serie');
        }
        ctx.saveState();
        ctx.syncChartControlsUi();
        ctx.renderAll();
      });
    }

    if (el.toggleGameModeBtn) {
      el.toggleGameModeBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        const { series, season } = ctx.getActiveContext();
        if (model.normalizeMediaType(series.mediaType) !== 'game') return;

        ctx.playUiPop();
        const nextMode = model.normalizeRatingMode(series.ratingMode, 'game') === 'aspects'
          ? 'progress'
          : 'aspects';
        series.ratingMode = nextMode;

        // Si pasa a modo aspectos y la sección actual tiene filas vacías sin notas ni títulos, sugerimos plantilla base
        if (nextMode === 'aspects' && season && Array.isArray(season.episodes)) {
          const allEmpty = season.episodes.every((ep) => !ep.title?.trim() && !model.isRated(ep.score));
          if (allEmpty && window.confirm('¿Querés cargar los aspectos base (Jugabilidad, Historia, Gráficos, Audio, Niveles, Pulido)?')) {
            if (!season.name) season.name = 'Juego base';
            season.episodes = model.DEFAULT_GAME_ASPECTS.map((name, idx) => ({
              id: model.generateId('ep'),
              number: idx + 1,
              title: name,
              score: null,
              arcId: null
            }));
          }
        }

        ctx.saveState();
        ctx.syncChartControlsUi();
        ctx.renderAll();
        ctx.showToast(nextMode === 'aspects'
          ? 'Modo cambiado a evaluación por aspectos'
          : 'Modo cambiado a puntuación por avance');
      });
    }
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.mediaUi = {
    getFilteredItems,
    renderMediaFilterBar,
    syncMediaVocabularyUi,
    openNewGameModal,
    closeNewGameModal,
    bindMediaEvents
  };
})(window);
