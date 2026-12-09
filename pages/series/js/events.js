/**
 * Enlace de eventos de interfaz del Series Tracker:
 * navegación, cuenta y autenticación, directorio, edición de series/temporadas/capítulos,
 * exportación/importación JSON e interactividad del gráfico.
 */
(function (global) {
  const { model, storage, chart, arcsUi, episodesUi, modalsUi, compare } = global.SeriesTracker;

  /**
   * Conecta eventos de la barra superior, menú de cuenta, accesos al comparador y directorio.
   */
  function bindNavigationAndAccountEvents(ctx) {
    const { el } = ctx;

    if (el.backHomeBtn) {
      el.backHomeBtn.addEventListener('click', (e) => {
        if (typeof global.playCloseSound === 'function') {
          e.preventDefault();
          global.playCloseSound();
          setTimeout(() => {
            window.location.href = el.backHomeBtn.href;
          }, 160);
        }
      });
    }

    if (el.storageNoticeClose) {
      el.storageNoticeClose.addEventListener('click', () => {
        el.storageNotice.hidden = true;
      });
    }

    // Menú desplegable de cuenta
    el.accountBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      modalsUi.setAccountMenuOpen(ctx, el.accountMenu.hidden);
    });

    document.addEventListener('click', (e) => {
      if (el.accountDropdown && !el.accountDropdown.contains(e.target)) {
        modalsUi.setAccountMenuOpen(ctx, false);
      }
    });

    compare.initCompare(ctx);

    const openCompareBtn = document.getElementById('open-compare-btn');
    if (openCompareBtn) {
      openCompareBtn.addEventListener('click', () => {
        ctx.playUiPop();
        if (ctx.compare && ctx.compare.open) {
          compare.closeCompareView(ctx);
        } else {
          compare.openCompareView(ctx);
        }
      });
    }

    const bannerCompareBtn = document.getElementById('banner-compare-btn');
    if (bannerCompareBtn) {
      bannerCompareBtn.addEventListener('click', () => {
        ctx.playUiPop();
        compare.openCompareView(ctx);
      });
    }

    const compareCurrentSeriesBtn = document.getElementById('compare-current-series-btn');
    if (compareCurrentSeriesBtn) {
      compareCurrentSeriesBtn.addEventListener('click', () => {
        ctx.playUiPop();
        const { series } = ctx.getActiveContext();
        const preselectKey = ctx.viewedProfile && series
          ? `${ctx.viewedProfile.slug}::${series.id}`
          : null;
        compare.openCompareView(ctx, {
          preselectKey,
          includeSameTitle: true
        });
      });
    }

    const authCompareBtn = document.getElementById('auth-compare-btn');
    if (authCompareBtn) {
      authCompareBtn.addEventListener('click', () => {
        ctx.playUiPop();
        modalsUi.closeAuthModal(ctx);
        compare.openCompareView(ctx);
      });
    }

    el.openUsersBtn.addEventListener('click', () => {
      ctx.playUiPop();
      modalsUi.openUsersModal(ctx);
    });

    el.bannerUsersBtn.addEventListener('click', () => {
      ctx.playUiPop();
      modalsUi.openUsersModal(ctx);
    });

    el.shareProfileBtn.addEventListener('click', () => {
      ctx.playUiPop();
      ctx.copyProfileShareLink();
    });

    el.bannerShareBtn.addEventListener('click', () => {
      ctx.playUiPop();
      ctx.copyProfileShareLink();
    });

    const goToOwnTracker = async () => {
      if (!ctx.session) return;
      ctx.playUiPop();
      modalsUi.setAccountMenuOpen(ctx, false);
      await ctx.openProfile(ctx.session.slug);
    };

    el.goMyTrackerBtn.addEventListener('click', goToOwnTracker);
    el.bannerMyTrackerBtn.addEventListener('click', goToOwnTracker);

    el.openAuthBtn.addEventListener('click', () => {
      ctx.playUiPop();
      modalsUi.openAuthModal(ctx, ctx.session ? 'login' : 'register');
    });

    el.bannerAuthBtn.addEventListener('click', () => {
      ctx.playUiPop();
      modalsUi.openAuthModal(ctx, 'register');
    });

    el.logoutBtn.addEventListener('click', async () => {
      ctx.playUiPop();
      modalsUi.setAccountMenuOpen(ctx, false);
      await ctx.flushPendingSave();
      const prevSession = ctx.session;
      storage.persistSession(ctx, null);
      if (prevSession) {
        ctx.api.apiLogout(prevSession.slug, prevSession.token).catch(() => {});
      }
      ctx.syncStatus = 'readonly';
      ctx.renderAll();
      ctx.showToast('Sesión cerrada. El tracker quedó en modo solo lectura.');
    });
  }

  /**
   * Conecta eventos de los modales de autenticación (registro/login), directorio y tecla Escape.
   */
  function bindAuthAndUsersModals(ctx) {
    const { el } = ctx;

    el.authCloseBtn.addEventListener('click', () => modalsUi.closeAuthModal(ctx));
    el.authModal.addEventListener('click', (e) => {
      if (e.target === el.authModal) modalsUi.closeAuthModal(ctx);
    });

    el.authTabRegister.addEventListener('click', () => modalsUi.setAuthTab(ctx, 'register'));
    el.authTabLogin.addEventListener('click', () => modalsUi.setAuthTab(ctx, 'login'));
    el.regUsername.addEventListener('input', () => modalsUi.updateRegisterSlugPreview(ctx));

    document.querySelectorAll('.toggle-pin-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
      });
    });

    el.browseOthersBtn.addEventListener('click', () => {
      ctx.playUiPop();
      modalsUi.closeAuthModal(ctx);
      modalsUi.openUsersModal(ctx);
    });

    el.registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.regError.hidden = true;

      const userCheck = model.normalizeUsernameClient(el.regUsername.value);
      if (!userCheck.ok) {
        el.regError.textContent = userCheck.error;
        el.regError.hidden = false;
        return;
      }

      const pin = el.regPin.value.trim();
      const confirmPin = el.regPinConfirm.value.trim();
      if (pin.length < 4 || pin.length > 64) {
        el.regError.textContent = 'La clave o PIN debe tener entre 4 y 64 caracteres.';
        el.regError.hidden = false;
        return;
      }
      if (pin !== confirmPin) {
        el.regError.textContent = 'Las claves no coinciden.';
        el.regError.hidden = false;
        return;
      }

      const shouldMigrate = Boolean(el.regMigrateWrap && !el.regMigrateWrap.hidden && el.regMigrateCheckbox.checked);
      const initialData = shouldMigrate
        ? (storage.getLegacyLocalData() || model.createDefaultState())
        : model.createDefaultState();

      el.regSubmitBtn.disabled = true;
      el.regSubmitBtn.textContent = 'Creando usuario...';
      try {
        const result = await ctx.api.apiRegister(userCheck.displayName, pin, initialData);
        const profile = result.profile;
        storage.persistSession(ctx, {
          slug: profile.slug,
          displayName: profile.displayName,
          token: result.token
        });

        ctx.viewedProfile = {
          slug: profile.slug,
          displayName: profile.displayName,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
          summary: profile.summary
        };
        ctx.state = model.sanitizeState(profile.data);
        ctx.hoveredPointIndex = -1;
        ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : 'saved';

        ctx.updateSummaryInDirectory(profile.summary);
        storage.saveLocalCacheForSlug(profile.slug, ctx.state);
        ctx.updateUrlForUser(profile.slug);
        modalsUi.closeAuthModal(ctx);
        ctx.renderAll();
        ctx.showToast(`¡Bienvenido @${profile.slug}! Ya puedes puntuar tus series y juegos.`);
      } catch (err) {
        el.regError.textContent = err.message || 'No se pudo crear el usuario.';
        el.regError.hidden = false;
      } finally {
        el.regSubmitBtn.disabled = false;
        el.regSubmitBtn.textContent = 'Crear mi Series Tracker';
      }
    });

    el.loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.loginError.hidden = true;

      const rawUser = el.loginUsername.value.trim().replace(/^@+/, '');
      const pin = el.loginPin.value.trim();
      if (!rawUser || pin.length < 4) {
        el.loginError.textContent = 'Ingresa tu usuario y tu clave (mínimo 4 caracteres).';
        el.loginError.hidden = false;
        return;
      }

      el.loginSubmitBtn.disabled = true;
      el.loginSubmitBtn.textContent = 'Verificando...';
      try {
        const result = await ctx.api.apiLogin(rawUser, pin);
        const profile = result.profile;
        storage.persistSession(ctx, {
          slug: profile.slug,
          displayName: profile.displayName,
          token: result.token
        });

        ctx.viewedProfile = {
          slug: profile.slug,
          displayName: profile.displayName,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
          summary: profile.summary
        };

        const hasRecovery = Boolean(ctx.unsavedRecovery && ctx.unsavedRecovery.slug === profile.slug);
        ctx.state = hasRecovery ? ctx.unsavedRecovery.data : model.sanitizeState(profile.data);
        ctx.unsavedRecovery = null;

        ctx.hoveredPointIndex = -1;
        ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : 'saved';
        ctx.updateSummaryInDirectory(profile.summary);
        ctx.updateUrlForUser(profile.slug);
        modalsUi.closeAuthModal(ctx);
        ctx.renderAll();

        if (hasRecovery) {
          ctx.saveState({ immediate: true });
          ctx.showToast(`Sesión iniciada como @${profile.slug}. Guardando cambios pendientes...`);
        } else {
          ctx.showToast(`Sesión iniciada como ${profile.displayName}`);
        }
      } catch (err) {
        el.loginError.textContent = err.message || 'Usuario o clave incorrectos.';
        el.loginError.hidden = false;
      } finally {
        el.loginSubmitBtn.disabled = false;
        el.loginSubmitBtn.textContent = 'Entrar y editar mi Tracker';
      }
    });

    // Modal de directorio de usuarios
    el.usersCloseBtn.addEventListener('click', () => modalsUi.closeUsersModal(ctx));
    el.usersModal.addEventListener('click', (e) => {
      if (e.target === el.usersModal) modalsUi.closeUsersModal(ctx);
    });
    el.usersSearchInput.addEventListener('input', () => modalsUi.renderUsersDirectory(ctx));
    el.usersRefreshBtn.addEventListener('click', async () => {
      ctx.playUiPop();
      try {
        await ctx.api.apiListUsers();
        modalsUi.renderTopbarAccount(ctx);
        modalsUi.renderUsersDirectory(ctx);
        ctx.showToast('Lista de usuarios actualizada');
      } catch (err) {
        ctx.showToast(err.message || 'Error al actualizar la lista.');
      }
    });
    el.usersCreateCtaBtn.addEventListener('click', () => {
      modalsUi.closeUsersModal(ctx);
      modalsUi.openAuthModal(ctx, 'register');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.arcModal && !el.arcModal.hidden) arcsUi.closeArcModal(ctx);
        else if (el.seasonModal && !el.seasonModal.hidden) arcsUi.closeSeasonModal(ctx);
        else if (!el.usersModal.hidden) modalsUi.closeUsersModal(ctx);
        else if (!el.authModal.hidden) modalsUi.closeAuthModal(ctx);
        modalsUi.setAccountMenuOpen(ctx, false);
      }
    });
  }

  /**
   * Conecta eventos de edición de series, temporadas, capítulos, exportación e importación JSON.
   */
  function bindTrackerCrudEvents(ctx) {
    const { el } = ctx;

    el.seriesTitleInput.addEventListener('input', (e) => {
      if (ctx.isReadOnly()) return;
      const { series } = ctx.getActiveContext();
      const labels = model.getMediaLabels(series);
      series.title = e.target.value;
      ctx.saveState();
      const activeTabTitle = el.seriesTabs.querySelector('.series-tab-btn.active .tab-title-text');
      if (activeTabTitle) {
        activeTabTitle.textContent = series.title.trim() || labels.untitled;
      }
    });

    const applyEffectiveFinalScore = (nextVal) => {
      const { series, season } = ctx.getActiveContext();
      const resolved = model.getEffectiveFinalScore(series, season, ctx.state.chartScope, ctx.finalScoreTarget);
      if (resolved.targetType === 'season' && resolved.season) {
        resolved.season.finalScore = nextVal;
      } else {
        series.finalScore = nextVal;
      }
      episodesUi.syncSeriesFinalScoreUi(el, series, season, ctx.state.chartScope, ctx.finalScoreTarget);
      ctx.saveState();
    };

    const setFinalScoreTarget = (target) => {
      const { series, season } = ctx.getActiveContext();
      const current = model.getEffectiveFinalScore(series, season, ctx.state.chartScope, ctx.finalScoreTarget);
      if (current.targetType === target && ctx.finalScoreTarget === target) return;
      ctx.playUiPop();
      ctx.finalScoreTarget = target;
      episodesUi.syncSeriesFinalScoreUi(el, series, season, ctx.state.chartScope, ctx.finalScoreTarget);
    };

    if (el.seriesFinalScoreSeasonBtn) {
      el.seriesFinalScoreSeasonBtn.addEventListener('click', () => setFinalScoreTarget('season'));
    }

    if (el.seriesFinalScoreSeriesBtn) {
      el.seriesFinalScoreSeriesBtn.addEventListener('click', () => setFinalScoreTarget('series'));
    }

    if (el.seriesFinalScoreInput) {
      el.seriesFinalScoreInput.addEventListener('input', (e) => {
        if (ctx.isReadOnly()) return;
        const raw = e.target.value.trim();
        if (raw === '') {
          applyEffectiveFinalScore(null);
          return;
        }
        const normalizedText = raw.replace(',', '.');
        if (normalizedText === '.') return;
        const val = model.normalizeScore(normalizedText);
        if (val !== null) {
          applyEffectiveFinalScore(val);
        }
      });

      el.seriesFinalScoreInput.addEventListener('blur', () => {
        const { series, season } = ctx.getActiveContext();
        const resolved = model.getEffectiveFinalScore(series, season, ctx.state.chartScope, ctx.finalScoreTarget);
        el.seriesFinalScoreInput.value = model.isRated(resolved.score) ? String(resolved.score) : '';
        episodesUi.syncSeriesFinalScoreUi(el, series, season, ctx.state.chartScope, ctx.finalScoreTarget);
      });
    }

    if (el.seriesFinalScoreClearBtn) {
      el.seriesFinalScoreClearBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        el.seriesFinalScoreInput.value = '';
        applyEffectiveFinalScore(null);
      });
    }

    const applyEffectiveExtraScore = (key, nextVal) => {
      if (!key) return;
      const { series, season } = ctx.getActiveContext();
      const resolved = model.getEffectiveExtraScores(series, season, ctx.state.chartScope, ctx.extraScoresTarget);
      const targetObj = resolved.targetType === 'season' && resolved.season ? resolved.season : series;
      if (key === 'opening') {
        const opNum = model.resolveActiveOpeningNumber(resolved.scores, ctx.activeOpeningNumber, false);
        ctx.activeOpeningNumber = opNum;
        targetObj.extraScores = model.setOpeningScore(targetObj.extraScores, opNum, nextVal);
      } else {
        targetObj.extraScores = model.sanitizeExtraScores(targetObj.extraScores);
        targetObj.extraScores[key] = nextVal;
      }
      episodesUi.syncExtraScoresUi(
        el,
        series,
        season,
        ctx.state.chartScope,
        ctx.extraScoresTarget,
        ctx.isReadOnly(),
        ctx.activeOpeningNumber
      );
      ctx.saveState();
    };

    const selectOpeningNumber = (rawNum) => {
      const parsed = Math.floor(Number(rawNum));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > model.MAX_OPENINGS) return;
      const { series, season } = ctx.getActiveContext();
      ctx.playUiPop();
      ctx.activeOpeningNumber = parsed;
      episodesUi.syncExtraScoresUi(
        el,
        series,
        season,
        ctx.state.chartScope,
        ctx.extraScoresTarget,
        ctx.isReadOnly(),
        ctx.activeOpeningNumber
      );
    };

    const setExtraScoresTarget = (target) => {
      const { series, season } = ctx.getActiveContext();
      const current = model.getEffectiveExtraScores(series, season, ctx.state.chartScope, ctx.extraScoresTarget);
      if (current.targetType === target && ctx.extraScoresTarget === target) return;
      ctx.playUiPop();
      ctx.extraScoresTarget = target;
      ctx.activeOpeningNumber = null;
      episodesUi.syncExtraScoresUi(
        el,
        series,
        season,
        ctx.state.chartScope,
        ctx.extraScoresTarget,
        ctx.isReadOnly(),
        ctx.activeOpeningNumber
      );
    };

    if (el.extraScoresSeasonBtn) {
      el.extraScoresSeasonBtn.addEventListener('click', () => setExtraScoresTarget('season'));
    }

    if (el.extraScoresSeriesBtn) {
      el.extraScoresSeriesBtn.addEventListener('click', () => setExtraScoresTarget('series'));
    }

    if (el.extraScoreOpeningSelect) {
      el.extraScoreOpeningSelect.addEventListener('change', (e) => {
        selectOpeningNumber(e.target.value);
      });
    }

    if (el.extraOpeningsChips) {
      el.extraOpeningsChips.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-opening-number]');
        if (!chip) return;
        selectOpeningNumber(chip.dataset.openingNumber);
      });
    }

    if (el.extraScoreInputs) {
      el.extraScoreInputs.forEach((input) => {
        const key = input.dataset.extraKey;
        input.addEventListener('input', (e) => {
          if (ctx.isReadOnly()) return;
          const raw = e.target.value.trim();
          if (raw === '') {
            applyEffectiveExtraScore(key, null);
            return;
          }
          const normalizedText = raw.replace(',', '.');
          if (normalizedText === '.') return;
          const val = model.normalizeScore(normalizedText);
          if (val !== null) {
            applyEffectiveExtraScore(key, val);
          }
        });

        input.addEventListener('blur', () => {
          const { series, season } = ctx.getActiveContext();
          const resolved = model.getEffectiveExtraScores(series, season, ctx.state.chartScope, ctx.extraScoresTarget);
          const isRo = ctx.isReadOnly();
          let val = key ? resolved.scores[key] : null;
          if (key === 'opening') {
            const opNum = model.resolveActiveOpeningNumber(resolved.scores, ctx.activeOpeningNumber, isRo);
            val = model.getOpeningScore(resolved.scores, opNum);
          }
          input.value = model.isRated(val) ? String(val) : '';
          episodesUi.syncExtraScoresUi(
            el,
            series,
            season,
            ctx.state.chartScope,
            ctx.extraScoresTarget,
            isRo,
            ctx.activeOpeningNumber
          );
        });
      });
    }

    if (el.extraScoreClearBtns) {
      el.extraScoreClearBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (ctx.isReadOnly()) return;
          const key = btn.dataset.extraClear;
          if (!key) return;
          ctx.playUiPop();
          const matchingInput = Array.from(el.extraScoreInputs || []).find((inp) => inp.dataset.extraKey === key);
          if (matchingInput) matchingInput.value = '';
          applyEffectiveExtraScore(key, null);
        });
      });
    }

    el.addSeriesBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      ctx.playUiPop();
      const seriesOnlyCount = ctx.state.seriesList.filter(
        (it) => model.normalizeMediaType(it.mediaType) === 'series'
      ).length + 1;
      const newSeries = model.createMediaItem({
        title: `Nueva Serie ${seriesOnlyCount}`,
        mediaType: 'series',
        ratingMode: 'progress'
      });
      ctx.state.seriesList.push(newSeries);
      ctx.state.activeSeriesId = newSeries.id;
      if (ctx.mediaFilter === 'game') {
        ctx.mediaFilter = 'all';
      }
      ctx.activeArcFilter = null;
      ctx.finalScoreTarget = 'auto';
      ctx.extraScoresTarget = 'auto';
      ctx.activeOpeningNumber = null;
      ctx.hiddenCompareSegments.clear();
      ctx.internalCompareHover = null;
      ctx.hoveredPointIndex = -1;
      ctx.saveState();
      ctx.renderAll();
      el.seriesTitleInput.focus();
      el.seriesTitleInput.select();
    });

    if (global.SeriesTracker.mediaUi) {
      global.SeriesTracker.mediaUi.bindMediaEvents(ctx);
    }

    el.deleteSeriesBtn.addEventListener('click', () => {
      if (ctx.isReadOnly() || ctx.state.seriesList.length <= 1) return;
      const { series } = ctx.getActiveContext();
      const labels = model.getMediaLabels(series);
      const name = series.title.trim() || `este ${labels.entitySingular}`;
      if (!window.confirm(`¿Eliminar "${name}" y todas sus puntuaciones?`)) return;

      ctx.state.seriesList = ctx.state.seriesList.filter((item) => item.id !== series.id);
      const matchingFilter = global.SeriesTracker.mediaUi
        ? global.SeriesTracker.mediaUi.getFilteredItems(ctx)
        : ctx.state.seriesList;
      if (matchingFilter.length > 0) {
        ctx.state.activeSeriesId = matchingFilter[0].id;
      } else {
        ctx.mediaFilter = 'all';
        ctx.state.activeSeriesId = ctx.state.seriesList[0].id;
      }
      ctx.activeArcFilter = null;
      ctx.finalScoreTarget = 'auto';
      ctx.extraScoresTarget = 'auto';
      ctx.activeOpeningNumber = null;
      ctx.hiddenCompareSegments.clear();
      ctx.internalCompareHover = null;
      ctx.hoveredPointIndex = -1;
      ctx.saveState();
      ctx.renderAll();
      ctx.showToast(`${labels.entitySingularCap} eliminado`);
    });

    el.addSeasonBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      ctx.playUiPop();
      const { series } = ctx.getActiveContext();
      const labels = model.getMediaLabels(series);
      const nextNum = series.seasons.length > 0
        ? Math.max(...series.seasons.map((sea) => sea.number)) + 1
        : 1;
      const newSeasonId = model.generateId('season');
      const initialEpisodes = labels.ratingMode === 'aspects'
        ? model.DEFAULT_GAME_ASPECTS.map((name, idx) => ({
          id: model.generateId('ep'),
          number: idx + 1,
          title: name,
          score: null,
          arcId: null
        }))
        : [
          { id: model.generateId('ep'), number: 1, title: '', score: null, arcId: null },
          { id: model.generateId('ep'), number: 2, title: '', score: null, arcId: null },
          { id: model.generateId('ep'), number: 3, title: '', score: null, arcId: null }
        ];
      series.seasons.push({
        id: newSeasonId,
        number: nextNum,
        name: labels.ratingMode === 'aspects' ? `DLC / Parte ${nextNum}` : '',
        color: '',
        finalScore: null,
        extraScores: model.createEmptyExtraScores(),
        arcs: [],
        episodes: initialEpisodes
      });
      series.activeSeasonId = newSeasonId;
      ctx.activeArcFilter = null;
      ctx.hoveredPointIndex = -1;
      ctx.saveState();
      ctx.renderAll();
      ctx.showToast(`${labels.sectionSingularCap} ${nextNum} creada`);
    });

    el.deleteSeasonBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      const { series, season } = ctx.getActiveContext();
      if (series.seasons.length <= 1) return;
      const labels = model.getMediaLabels(series);
      const secTitle = model.getSeasonLabel(season, false, series);
      if (!window.confirm(`¿Eliminar "${secTitle}" y sus ${labels.unitPlural}?`)) return;

      series.seasons = series.seasons.filter((item) => item.id !== season.id);
      series.seasons.forEach((item, idx) => {
        item.number = idx + 1;
      });
      series.activeSeasonId = series.seasons[0].id;
      if (Array.isArray(series.selectedSeasonIds)) {
        series.selectedSeasonIds = series.selectedSeasonIds.filter((id) => id !== season.id);
        if (series.selectedSeasonIds.length === 0) {
          series.selectedSeasonIds = [series.activeSeasonId];
        }
      }
      ctx.activeArcFilter = null;
      ctx.hoveredPointIndex = -1;
      ctx.saveState();
      ctx.renderAll();
      ctx.showToast(`${labels.sectionSingularCap} eliminada`);
    });

    if (arcsUi) {
      arcsUi.bindArcEvents(ctx);
    }

    el.filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playUiPop();
        ctx.state.episodeFilter = btn.dataset.filter;
        if (!ctx.isReadOnly()) ctx.saveState();
        episodesUi.renderEpisodesList(ctx);
      });
    });

    el.addEpisodeBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      ctx.playUiPop();
      ctx.addEpisodes(1);
    });

    el.batchAddBtn.addEventListener('click', () => {
      if (ctx.isReadOnly()) return;
      ctx.playUiPop();
      ctx.addEpisodes(el.batchCountInput.value);
    });

    // Exportar JSON (permitido incluso en solo lectura para respaldo de lo visualizado)
    el.exportBtn.addEventListener('click', () => {
      modalsUi.setAccountMenuOpen(ctx, false);
      const blob = new Blob([JSON.stringify(ctx.state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      const prefix = ctx.viewedProfile ? ctx.viewedProfile.slug : 'series';
      a.href = url;
      a.download = `series-${prefix}-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      ctx.showToast('Respaldo JSON exportado');
    });

    // Importar JSON (exclusivo del propietario)
    el.importBtn.addEventListener('click', () => {
      modalsUi.setAccountMenuOpen(ctx, false);
      if (ctx.isReadOnly()) return;
      el.importFileInput.click();
    });

    el.importFileInput.addEventListener('change', (e) => {
      if (ctx.isReadOnly()) {
        el.importFileInput.value = '';
        return;
      }
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.seriesList) || parsed.seriesList.length === 0) {
            throw new Error('Formato JSON inválido');
          }
          ctx.state = model.sanitizeState(parsed);
          ctx.activeArcFilter = null;
          ctx.finalScoreTarget = 'auto';
          ctx.extraScoresTarget = 'auto';
          ctx.activeOpeningNumber = null;
          ctx.hiddenCompareSegments.clear();
          ctx.internalCompareHover = null;
          ctx.hoveredPointIndex = -1;
          ctx.saveState({ immediate: true });
          ctx.renderAll();
          ctx.showToast('Series y juegos importados correctamente');
        } catch (err) {
          console.error('Error al importar JSON:', err);
          ctx.showToast('Archivo JSON inválido o dañado');
        } finally {
          el.importFileInput.value = '';
        }
      };
      reader.readAsText(file);
    });
  }

  /**
   * Conecta controles del gráfico principal, hover/touch, resize y guardado al salir.
   */
  function bindChartAndLifecycleEvents(ctx) {
    const { el } = ctx;

    const setScope = (scope) => {
      if (ctx.state.chartScope === scope) return;
      ctx.playUiPop();
      ctx.state.chartScope = scope;
      ctx.finalScoreTarget = 'auto';
      ctx.extraScoresTarget = 'auto';
      ctx.activeOpeningNumber = null;
      ctx.hoveredPointIndex = -1;
      ctx.internalCompareHover = null;
      if (el.chartTooltip) el.chartTooltip.hidden = true;
      if (!ctx.isReadOnly()) ctx.saveState();
      ctx.renderAll();
    };

    el.scopeSeasonBtn.addEventListener('click', () => setScope('season'));
    if (el.scopeSeasonsBtn) {
      el.scopeSeasonsBtn.addEventListener('click', () => setScope('seasons'));
    }
    el.scopeSeriesBtn.addEventListener('click', () => setScope('series'));
    if (el.scopeCompareBtn) {
      el.scopeCompareBtn.addEventListener('click', () => setScope('compare'));
    }

    if (el.seasonsSelectAllBtn) {
      el.seasonsSelectAllBtn.addEventListener('click', () => {
        ctx.playUiPop();
        const { series } = ctx.getActiveContext();
        series.selectedSeasonIds = series.seasons.map((sea) => sea.id);
        ctx.hoveredPointIndex = -1;
        if (el.chartTooltip) el.chartTooltip.hidden = true;
        if (!ctx.isReadOnly()) ctx.saveState();
        ctx.refreshAnalyticsAndVisuals();
      });
    }

    if (el.seasonsSelectActiveBtn) {
      el.seasonsSelectActiveBtn.addEventListener('click', () => {
        ctx.playUiPop();
        const { series, season } = ctx.getActiveContext();
        series.selectedSeasonIds = [season.id];
        ctx.hoveredPointIndex = -1;
        if (el.chartTooltip) el.chartTooltip.hidden = true;
        if (!ctx.isReadOnly()) ctx.saveState();
        ctx.refreshAnalyticsAndVisuals();
      });
    }

    if (el.chartToggleBtns) {
      el.chartToggleBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.chartToggle;
          if (!key) return;
          ctx.playUiPop();
          ctx.updateChartPref({ [key]: !ctx.chartPrefs[key] });
        });
      });
    }

    if (el.chartTypeBtns) {
      el.chartTypeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextType = btn.dataset.chartType;
          if (!nextType || ctx.chartPrefs.chartType === nextType) return;
          ctx.playUiPop();
          ctx.updateChartPref({ chartType: nextType });
        });
      });
    }

    if (el.chartScaleBtns) {
      el.chartScaleBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextScale = btn.dataset.chartScale;
          if (!nextScale || ctx.chartPrefs.yScaleMode === nextScale) return;
          ctx.playUiPop();
          ctx.updateChartPref({ yScaleMode: nextScale });
        });
      });
    }

    if (el.chartExportPngBtn) {
      el.chartExportPngBtn.addEventListener('click', () => {
        ctx.playUiPop();
        const { series, season } = ctx.getActiveContext();
        const stats = model.computeStats(series, season, ctx.state.chartScope);
        chart.exportChartPng(ctx, stats, series, season);
      });
    }

    // Interactividad del gráfico (hover y toque)
    const handlePointerMove = (clientX, clientY) => {
      if (ctx.state.chartScope === 'compare') {
        if (!ctx.internalCompareHitData) return;
        const rect = el.chartCanvas.getBoundingClientRect();
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const nextHover = chart.resolveInternalCompareHover(ctx.internalCompareHitData, px, py);
        const prevKey = ctx.internalCompareHover ? ctx.internalCompareHover.key : null;
        const nextKey = nextHover ? nextHover.key : null;
        if (prevKey !== nextKey) {
          ctx.internalCompareHover = nextHover;
          const { series, season } = ctx.getActiveContext();
          const stats = model.computeStats(series, season, ctx.state.chartScope);
          chart.renderChart(ctx, stats, series, season);
        }
        if (nextHover) {
          chart.showInternalCompareTooltip(ctx, nextHover);
        } else {
          el.chartTooltip.hidden = true;
        }
        return;
      }

      if (ctx.chartPoints.length === 0) return;
      const rect = el.chartCanvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      let closestIdx = -1;
      if (ctx.chartPrefs && ctx.chartPrefs.chartType === 'bar') {
        const slotTolerance = Math.max(24, rect.width / Math.max(1, ctx.chartPoints.length) * 0.55);
        let bestDx = slotTolerance;
        ctx.chartPoints.forEach((pt, idx) => {
          const dx = Math.abs(pt.x - px);
          if (dx <= bestDx) {
            bestDx = dx;
            closestIdx = idx;
          }
        });
      } else {
        closestIdx = chart.findClosestChartPoint(ctx.chartPoints, px, py, 32);
      }

      const { series, season } = ctx.getActiveContext();
      const stats = model.computeStats(series, season, ctx.state.chartScope);

      if (closestIdx !== ctx.hoveredPointIndex) {
        ctx.hoveredPointIndex = closestIdx;
        chart.renderChart(ctx, stats, series, season);
      }

      if (closestIdx !== -1 && ctx.chartPoints[closestIdx]) {
        chart.showChartTooltip(ctx, ctx.chartPoints[closestIdx], stats);
      } else {
        el.chartTooltip.hidden = true;
      }
    };

    el.chartCanvas.addEventListener('mousemove', (e) => {
      handlePointerMove(e.clientX, e.clientY);
    });

    el.chartCanvas.addEventListener('mouseleave', () => {
      if (ctx.state.chartScope === 'compare') {
        if (ctx.internalCompareHover) {
          ctx.internalCompareHover = null;
          const { series, season } = ctx.getActiveContext();
          const stats = model.computeStats(series, season, ctx.state.chartScope);
          chart.renderChart(ctx, stats, series, season);
        }
        el.chartTooltip.hidden = true;
        return;
      }
      if (ctx.hoveredPointIndex !== -1) {
        ctx.hoveredPointIndex = -1;
        const { series, season } = ctx.getActiveContext();
        const stats = model.computeStats(series, season, ctx.state.chartScope);
        chart.renderChart(ctx, stats, series, season);
      }
      el.chartTooltip.hidden = true;
    });

    el.chartCanvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (!ctx.state) return;
      if (ctx.compare && ctx.compare.open) {
        compare.handleResize(ctx);
        return;
      }
      const { series, season } = ctx.getActiveContext();
      const stats = model.computeStats(series, season, ctx.state.chartScope);
      chart.renderChart(ctx, stats, series, season);
    });

    window.addEventListener('beforeunload', () => {
      if (ctx.pendingSync && !ctx.isReadOnly() && ctx.session && ctx.storageMode === 'cloud') {
        ctx.flushPendingSave(true);
      }
    });
  }

  /**
   * Conecta todos los eventos de interfaz del Series Tracker.
   */
  function bindEvents(ctx) {
    bindNavigationAndAccountEvents(ctx);
    bindAuthAndUsersModals(ctx);
    bindTrackerCrudEvents(ctx);
    bindChartAndLifecycleEvents(ctx);
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.events = {
    bindEvents
  };
})(window);
