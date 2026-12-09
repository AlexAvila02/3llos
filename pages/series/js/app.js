/**
 * Orquestador principal de Series Tracker: estado compartido, sincronización en la nube
 * e inicialización de la aplicación.
 */
(function (global) {
  const { model, storage, chart, episodesUi, modalsUi, compare, dom, events } = global.SeriesTracker;

  /**
   * Lee las preferencias visuales del gráfico guardadas en localStorage.
   */
  function loadChartPrefs() {
    try {
      const raw = global.localStorage.getItem(model.CHART_PREFS_STORAGE_KEY);
      if (!raw) return model.sanitizeChartPrefs(null);
      return model.sanitizeChartPrefs(JSON.parse(raw));
    } catch {
      return model.sanitizeChartPrefs(null);
    }
  }

  /**
   * Guarda las preferencias visuales del gráfico en localStorage.
   */
  function saveChartPrefs(prefs) {
    try {
      global.localStorage.setItem(model.CHART_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }

  /**
   * Construye el contexto compartido entre todos los módulos de la vista.
   */
  function createAppContext() {
    const ctx = {
      state: null,
      session: null,
      viewedProfile: null,
      directoryUsers: [],
      storageMode: 'cloud',
      kvUnconfigured: false,
      syncStatus: 'local',
      mediaFilter: 'all',
      saveDebounceTimer: null,
      syncInFlight: false,
      pendingSync: false,
      unsavedRecovery: null,
      chartPoints: [],
      hoveredPointIndex: -1,
      activeArcFilter: null,
      finalScoreTarget: 'auto',
      extraScoresTarget: 'auto',
      activeOpeningNumber: null,
      compareInternalMode: 'seasons',
      compareInternalAlign: 'episode',
      hiddenCompareSegments: new Set(),
      internalCompareHitData: null,
      internalCompareHover: null,
      editingArcId: null,
      arcModalSelectedColor: '#38bdf8',
      seasonModalSelectedColor: '',
      chartPrefs: loadChartPrefs(),
      toastTimeout: null,
      el: dom.collectDom(),
      api: null
    };

    ctx.getEffectiveChartPrefs = function getEffectiveChartPrefs(seriesOverride = null) {
      const prefs = ctx.chartPrefs || model.DEFAULT_CHART_PREFS;
      const targetSeries = seriesOverride || (ctx.state ? ctx.getActiveContext().series : null);
      if (targetSeries && model.normalizeRatingMode(targetSeries.ratingMode, targetSeries.mediaType) === 'aspects') {
        return {
          ...prefs,
          chartType: prefs.aspectsChartType || 'bar'
        };
      }
      return prefs;
    };

    ctx.syncChartControlsUi = function syncChartControlsUi() {
      const prefs = ctx.getEffectiveChartPrefs();
      if (ctx.el.chartToggleBtns) {
        ctx.el.chartToggleBtns.forEach((btn) => {
          const key = btn.dataset.chartToggle;
          const active = Boolean(prefs[key]);
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', String(active));
        });
      }
      if (ctx.el.chartTypeBtns) {
        ctx.el.chartTypeBtns.forEach((btn) => {
          const active = btn.dataset.chartType === prefs.chartType;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', String(active));
        });
      }
      if (ctx.el.chartScaleBtns) {
        ctx.el.chartScaleBtns.forEach((btn) => {
          const active = btn.dataset.chartScale === prefs.yScaleMode;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', String(active));
        });
      }
    };

    ctx.updateChartPref = function updateChartPref(patch) {
      const nextPatch = { ...patch };
      const { series } = ctx.state ? ctx.getActiveContext() : { series: null };
      if (
        Object.prototype.hasOwnProperty.call(nextPatch, 'chartType') &&
        series &&
        model.normalizeRatingMode(series.ratingMode, series.mediaType) === 'aspects'
      ) {
        nextPatch.aspectsChartType = nextPatch.chartType;
        delete nextPatch.chartType;
      }
      ctx.chartPrefs = model.sanitizeChartPrefs({ ...ctx.chartPrefs, ...nextPatch });
      saveChartPrefs(ctx.chartPrefs);
      ctx.hoveredPointIndex = -1;
      if (ctx.el.chartTooltip) ctx.el.chartTooltip.hidden = true;
      ctx.syncChartControlsUi();
      ctx.refreshAnalyticsAndVisuals();
    };

    ctx.playUiPop = function playUiPop() {
      if (typeof global.playPopSound === 'function') {
        global.playPopSound();
      }
    };

    ctx.showToast = function showToast(message) {
      if (!ctx.el.toast) return;
      ctx.el.toast.textContent = message;
      ctx.el.toast.hidden = false;
      if (ctx.toastTimeout) clearTimeout(ctx.toastTimeout);
      ctx.toastTimeout = setTimeout(() => {
        ctx.el.toast.hidden = true;
      }, 3000);
    };

    ctx.showStorageNotice = function showStorageNotice(htmlText) {
      if (!ctx.el.storageNotice || !ctx.el.storageNoticeText) return;
      ctx.el.storageNoticeText.innerHTML = htmlText;
      ctx.el.storageNotice.hidden = false;
    };

    ctx.isReadOnly = function isReadOnly() {
      return !ctx.session || !ctx.viewedProfile || ctx.viewedProfile.slug !== ctx.session.slug;
    };

    ctx.getActiveContext = function getActiveContext() {
      const series = ctx.state.seriesList.find((s) => s.id === ctx.state.activeSeriesId) || ctx.state.seriesList[0];
      const season = series.seasons.find((sea) => sea.id === series.activeSeasonId) || series.seasons[0];
      return { series, season };
    };

    ctx.updateSummaryInDirectory = function updateSummaryInDirectory(summary) {
      if (!summary || !summary.slug) return;
      const idx = ctx.directoryUsers.findIndex((u) => u.slug === summary.slug);
      if (idx >= 0) {
        ctx.directoryUsers[idx] = summary;
      } else {
        ctx.directoryUsers.unshift(summary);
      }
      if (ctx.el.usersCountBadge) {
        ctx.el.usersCountBadge.textContent = String(ctx.directoryUsers.length);
      }
    };

    ctx.handleSessionExpiredDuringSave = function handleSessionExpiredDuringSave(slug, displayName, dataToRecover) {
      ctx.unsavedRecovery = { slug, data: model.sanitizeState(dataToRecover) };
      storage.persistSession(ctx, null);
      ctx.pendingSync = false;
      ctx.syncStatus = 'error';
      modalsUi.applyReadOnlyUi(ctx);
      modalsUi.renderProfileBanner(ctx);
      modalsUi.renderTopbarAccount(ctx);
      modalsUi.renderSyncBadge(ctx);
      episodesUi.renderEpisodesList(ctx);

      ctx.showToast('Tu sesión venció. Ingresa tu clave para guardar los últimos cambios.');
      modalsUi.openAuthModal(ctx, 'login', {
        prefillUsername: displayName || slug,
        errorMessage: 'Sesión vencida. Vuelve a ingresar tu clave para guardar tus cambios.'
      });
    };

    ctx.performCloudSync = async function performCloudSync(useKeepalive = false) {
      if (ctx.syncInFlight || !ctx.pendingSync || ctx.isReadOnly() || !ctx.session || ctx.storageMode !== 'cloud') {
        return;
      }

      ctx.syncInFlight = true;
      try {
        while (ctx.pendingSync && !ctx.isReadOnly() && ctx.session && ctx.storageMode === 'cloud') {
          const snapshot = model.sanitizeState(ctx.state);
          const targetSlug = ctx.session.slug;
          const token = ctx.session.token;
          ctx.pendingSync = false;

          const res = await ctx.api.apiUpdateProfile(targetSlug, token, snapshot, useKeepalive);
          if (res.summary) {
            ctx.updateSummaryInDirectory(res.summary);
            if (ctx.viewedProfile && ctx.viewedProfile.slug === targetSlug) {
              ctx.viewedProfile.summary = res.summary;
              ctx.viewedProfile.updatedAt = res.updatedAt || res.summary.updatedAt;
            }
          }
        }

        if (!ctx.pendingSync && !ctx.isReadOnly()) {
          ctx.syncStatus = 'saved';
          modalsUi.renderSyncBadge(ctx);
        }
      } catch (err) {
        if (err.status === 401 && ctx.session) {
          ctx.handleSessionExpiredDuringSave(ctx.session.slug, ctx.session.displayName, ctx.state);
        } else {
          ctx.syncStatus = 'error';
          modalsUi.renderSyncBadge(ctx);
          ctx.showToast('No se pudieron sincronizar los cambios con el servidor.');
        }
      } finally {
        ctx.syncInFlight = false;
        if (ctx.pendingSync && !ctx.isReadOnly() && ctx.session && ctx.storageMode === 'cloud') {
          ctx.performCloudSync(useKeepalive);
        }
      }
    };

    ctx.flushPendingSave = async function flushPendingSave(useKeepalive = false) {
      if (ctx.saveDebounceTimer) {
        clearTimeout(ctx.saveDebounceTimer);
        ctx.saveDebounceTimer = null;
      }
      if (ctx.isReadOnly() || !ctx.session || !ctx.pendingSync || ctx.storageMode !== 'cloud') return;
      await ctx.performCloudSync(useKeepalive);
    };

    ctx.saveState = function saveState(options = {}) {
      if (ctx.isReadOnly() || !ctx.session || !ctx.viewedProfile) return;

      storage.saveLocalCacheForSlug(ctx.session.slug, ctx.state);

      if (ctx.storageMode === 'local') {
        storage.localDbApi.updateProfile(ctx.session.slug, ctx.session.token, ctx.state)
          .then((res) => {
            if (res.summary) {
              ctx.updateSummaryInDirectory(res.summary);
              if (ctx.viewedProfile && ctx.viewedProfile.slug === ctx.session.slug) {
                ctx.viewedProfile.summary = res.summary;
                ctx.viewedProfile.updatedAt = res.updatedAt;
              }
            }
            ctx.syncStatus = 'local';
            modalsUi.renderSyncBadge(ctx);
          })
          .catch((err) => {
            console.error('Error al guardar en almacenamiento local:', err);
          });
        return;
      }

      ctx.pendingSync = true;
      ctx.syncStatus = 'saving';
      modalsUi.renderSyncBadge(ctx);

      if (ctx.saveDebounceTimer) clearTimeout(ctx.saveDebounceTimer);
      const delay = options.immediate ? 0 : 650;
      ctx.saveDebounceTimer = setTimeout(() => {
        ctx.saveDebounceTimer = null;
        ctx.performCloudSync(false);
      }, delay);
    };

    ctx.buildShareUrl = function buildShareUrl(slug) {
      const url = new URL(window.location.href);
      if (slug) {
        url.searchParams.set('user', slug);
      } else {
        url.searchParams.delete('user');
      }
      return url.toString();
    };

    ctx.updateUrlForUser = function updateUrlForUser(slug) {
      try {
        const nextUrl = ctx.buildShareUrl(slug);
        window.history.replaceState({}, '', nextUrl);
      } catch {
        // Ignorar en entornos restringidos (p. ej. file:// en algunos navegadores)
      }
    };

    ctx.copyProfileShareLink = async function copyProfileShareLink() {
      if (!ctx.viewedProfile) return;
      const shareUrl = ctx.buildShareUrl(ctx.viewedProfile.slug);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
        } else {
          const temp = document.createElement('textarea');
          temp.value = shareUrl;
          temp.setAttribute('readonly', '');
          temp.style.position = 'fixed';
          temp.style.opacity = '0';
          document.body.appendChild(temp);
          temp.select();
          document.execCommand('copy');
          document.body.removeChild(temp);
        }
        ctx.showToast(`Enlace copiado (?user=${ctx.viewedProfile.slug})`);
      } catch {
        ctx.showToast(`Comparte este usuario: ?user=${ctx.viewedProfile.slug}`);
      }
    };

    ctx.openProfile = async function openProfile(slug, options = {}) {
      await ctx.flushPendingSave();

      try {
        const res = await ctx.api.apiGetProfile(slug);
        const profile = res.profile;
        ctx.viewedProfile = {
          slug: profile.slug,
          displayName: profile.displayName,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
          summary: profile.summary
        };
        ctx.state = model.sanitizeState(profile.data);
        if (options.seriesId && ctx.state.seriesList.some((s) => s.id === options.seriesId)) {
          ctx.state.activeSeriesId = options.seriesId;
        }
        ctx.activeArcFilter = null;
        ctx.mediaFilter = 'all';
        ctx.finalScoreTarget = 'auto';
        ctx.extraScoresTarget = 'auto';
        ctx.activeOpeningNumber = null;
        ctx.hiddenCompareSegments.clear();
        ctx.internalCompareHover = null;
        ctx.hoveredPointIndex = -1;
        ctx.syncStatus = ctx.isReadOnly() ? 'readonly' : (ctx.storageMode === 'local' ? 'local' : 'saved');
        ctx.updateSummaryInDirectory(profile.summary);
        if (ctx.compare && ctx.compare.open) {
          compare.closeCompareView(ctx, { skipRender: true, skipUrl: true });
        }
        ctx.updateUrlForUser(profile.slug);
        ctx.renderAll();
        return true;
      } catch (err) {
        if (err.status === 404) {
          ctx.showToast('No encontramos ese usuario.');
        } else {
          ctx.showToast(err.message || 'No se pudo cargar el perfil.');
        }
        return false;
      }
    };

    ctx.addEpisodes = function addEpisodes(count) {
      if (ctx.isReadOnly()) return;
      const { series, season } = ctx.getActiveContext();
      const labels = model.getMediaLabels(series);
      const safeCount = Math.min(100, Math.max(1, Math.floor(Number(count) || 1)));
      let nextNumber = season.episodes.length > 0
        ? Math.max(...season.episodes.map((ep) => ep.number)) + 1
        : 1;

      const defaultArcId = ctx.activeArcFilter && model.getArcById(season, ctx.activeArcFilter)
        ? ctx.activeArcFilter
        : null;

      for (let i = 0; i < safeCount; i += 1) {
        season.episodes.push({
          id: model.generateId('ep'),
          number: nextNumber++,
          title: '',
          score: null,
          arcId: defaultArcId
        });
      }

      ctx.saveState();
      ctx.renderAll();
      ctx.showToast(safeCount === 1
        ? `${labels.unitSingularCap} añadido`
        : `Se añadieron ${safeCount} ${labels.unitPlural}`);
    };

    ctx.refreshAnalyticsAndVisuals = function refreshAnalyticsAndVisuals() {
      const { series, season } = ctx.getActiveContext();
      const stats = model.computeStats(series, season, ctx.state.chartScope);
      episodesUi.renderStats(ctx, stats, series, season);
      chart.renderChart(ctx, stats, series, season);
      episodesUi.syncEpisodeRowsVisualState(ctx, stats, season);
      if (!ctx.isReadOnly() && ctx.viewedProfile) {
        modalsUi.renderProfileBanner(ctx);
      }
    };

    ctx.renderAll = function renderAll() {
      const { series, season } = ctx.getActiveContext();
      const stats = model.computeStats(series, season, ctx.state.chartScope);
      const mediaUi = global.SeriesTracker.mediaUi;

      ctx.syncChartControlsUi();
      modalsUi.applyReadOnlyUi(ctx);
      modalsUi.renderTopbarAccount(ctx);
      modalsUi.renderSyncBadge(ctx);
      modalsUi.renderProfileBanner(ctx);
      if (mediaUi) {
        mediaUi.renderMediaFilterBar(ctx);
        mediaUi.syncMediaVocabularyUi(ctx, series, season);
      }
      episodesUi.renderSeriesAndSeasons(ctx, series, season);
      episodesUi.renderStats(ctx, stats, series, season);
      chart.renderChart(ctx, stats, series, season);
      episodesUi.renderEpisodesList(ctx);
    };

    ctx.api = storage.createBackendClient(ctx);
    return ctx;
  }

  /**
   * Inicializa la aplicación al cargar el documento.
   */
  async function init(ctx) {
    ctx.session = storage.loadSessionFromStorage();
    ctx.state = model.createDefaultState();
    ctx.syncChartControlsUi();
    events.bindEvents(ctx);
    ctx.renderAll();

    const params = new URLSearchParams(window.location.search);
    const requestedUser = (params.get('user') || '').trim().replace(/^@+/, '');
    const requestedView = (params.get('view') || '').trim().toLowerCase();

    await ctx.api.detectBackend();
    modalsUi.renderTopbarAccount(ctx);

    let opened = false;
    if (requestedUser) {
      const check = model.normalizeUsernameClient(requestedUser);
      if (check.ok) {
        opened = await ctx.openProfile(check.slug);
      } else {
        ctx.showToast('El usuario indicado en el enlace no es válido.');
      }
      if (!opened) {
        ctx.updateUrlForUser(null);
      }
    }

    if (!opened && ctx.session) {
      opened = await ctx.openProfile(ctx.session.slug);
      if (!opened) {
        storage.persistSession(ctx, null);
        ctx.updateUrlForUser(null);
      }
    }

    if (requestedView === 'compare') {
      await compare.openCompareView(ctx);
      return;
    }

    if (!opened) {
      ctx.viewedProfile = null;
      ctx.syncStatus = 'local';
      ctx.renderAll();
      modalsUi.openAuthModal(ctx, 'register');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const ctx = createAppContext();
    init(ctx);
  });
})(window);
