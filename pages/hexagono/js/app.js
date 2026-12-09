/**
 * Orquestador principal del Hexágono de Arquetipos: estado compartido,
 * autenticación exclusiva de @alex, sincronización en la nube e inicialización.
 */
(function (global) {
  const { model, storage, view, editorUi, events } = global.HexagonoApp;

  function collectDom() {
    return {
      backHomeBtn: document.getElementById('back-home-btn'),
      syncStatusBadge: document.getElementById('sync-status-badge'),
      soundToggleBtn: document.getElementById('sound-toggle-btn'),
      avgToggleBtn: document.getElementById('avg-toggle-btn'),
      alexLoginBtn: document.getElementById('alex-login-btn'),
      editModeBtn: document.getElementById('edit-mode-btn'),
      saveNowBtn: document.getElementById('save-now-btn'),
      alexLogoutBtn: document.getElementById('alex-logout-btn'),

      storageNotice: document.getElementById('storage-notice'),
      storageNoticeText: document.getElementById('storage-notice-text'),
      storageNoticeClose: document.getElementById('storage-notice-close'),

      boardTitle: document.getElementById('board-title'),
      boardSubtitle: document.getElementById('board-subtitle'),
      boardUpdatedMeta: document.getElementById('board-updated-meta'),
      archetypeFilterBar: document.getElementById('archetype-filter-bar'),

      hexStage: document.getElementById('hex-stage'),
      hexTiltLayer: document.getElementById('hex-tilt-layer'),
      hexFxCanvas: document.getElementById('hex-fx-canvas'),
      hexSvg: document.getElementById('hex-svg'),
      hexTooltip: document.getElementById('hex-tooltip'),

      inspectorSection: document.getElementById('inspector-section'),
      inspectorCard: document.getElementById('inspector-card'),
      directorySearchInput: document.getElementById('directory-search-input'),
      directoryCountBadge: document.getElementById('directory-count-badge'),
      peopleDirectoryList: document.getElementById('people-directory-list'),

      editorPanel: document.getElementById('editor-panel'),
      editorTabBtns: document.querySelectorAll('[data-editor-tab]'),
      editorPanePeople: document.getElementById('editor-pane-people'),
      editorPaneArchetypes: document.getElementById('editor-pane-archetypes'),
      editorPaneBoard: document.getElementById('editor-pane-board'),

      addPersonBtn: document.getElementById('add-person-btn'),
      personSelect: document.getElementById('person-select'),
      personFormWrap: document.getElementById('person-form-wrap'),
      editPersonName: document.getElementById('edit-person-name'),
      editPersonAlias: document.getElementById('edit-person-alias'),
      editPersonEmoji: document.getElementById('edit-person-emoji'),
      emojiPresetsRow: document.getElementById('emoji-presets-row'),
      editPersonAvatar: document.getElementById('edit-person-avatar'),
      editPersonColor: document.getElementById('edit-person-color'),
      personColorPresets: document.getElementById('person-color-presets'),
      editPersonColorClear: document.getElementById('edit-person-color-clear'),
      editPersonBio: document.getElementById('edit-person-bio'),
      personArchetypePresets: document.getElementById('person-archetype-presets'),
      personScoresSliders: document.getElementById('person-scores-sliders'),
      recalcPosBtn: document.getElementById('recalc-pos-btn'),
      deletePersonBtn: document.getElementById('delete-person-btn'),

      archetypeSelectorPills: document.getElementById('archetype-selector-pills'),
      editArchName: document.getElementById('edit-arch-name'),
      editArchDimension: document.getElementById('edit-arch-dimension'),
      editArchEmoji: document.getElementById('edit-arch-emoji'),
      editArchColor: document.getElementById('edit-arch-color'),
      archColorPresets: document.getElementById('arch-color-presets'),
      editArchDescription: document.getElementById('edit-arch-description'),
      editArchTraits: document.getElementById('edit-arch-traits'),
      resetArchetypesBtn: document.getElementById('reset-archetypes-btn'),

      editBoardTitle: document.getElementById('edit-board-title'),
      editBoardSubtitle: document.getElementById('edit-board-subtitle'),
      exportJsonBtn: document.getElementById('export-json-btn'),
      importJsonBtn: document.getElementById('import-json-btn'),
      importJsonInput: document.getElementById('import-json-input'),
      resetBoardBtn: document.getElementById('reset-board-btn'),

      alexAuthModal: document.getElementById('alex-auth-modal'),
      alexAuthCloseBtn: document.getElementById('alex-auth-close-btn'),
      alexAuthForm: document.getElementById('alex-auth-form'),
      alexPinInput: document.getElementById('alex-pin-input'),
      togglePinBtn: document.getElementById('toggle-pin-btn'),
      alexAuthError: document.getElementById('alex-auth-error'),
      alexAuthSubmitBtn: document.getElementById('alex-auth-submit-btn'),
      alexAuthHint: document.getElementById('alex-auth-hint'),

      toast: document.getElementById('toast')
    };
  }

  function loadSoundPreference() {
    try {
      const saved = localStorage.getItem(model.SOUND_PREF_KEY);
      return saved !== 'off';
    } catch {
      return true;
    }
  }

  function createAppContext() {
    const ctx = {
      board: model.createDefaultBoard(),
      alexSession: storage.loadAlexSession(),
      isAlex: false,
      editMode: false,
      editorTab: 'people',
      storageMode: 'cloud',
      kvUnconfigured: false,
      syncStatus: 'readonly',
      updatedAt: null,
      saveDebounceTimer: null,
      syncInFlight: false,
      pendingSync: false,
      selectedPersonId: null,
      hoveredPersonId: null,
      selectedArchetypeIndex: -1,
      hoveredArchetypeIndex: -1,
      editingPersonId: null,
      editingArchetypeIndex: 0,
      filterArchetype: 'all',
      searchQuery: '',
      showGroupAverage: false,
      soundEnabled: loadSoundPreference(),
      toastTimeout: null,
      lastTickAt: 0,
      el: collectDom(),
      api: null,
      hexView: null
    };

    ctx.showToast = function showToast(msg) {
      if (!ctx.el.toast) return;
      ctx.el.toast.textContent = msg;
      ctx.el.toast.hidden = false;
      if (ctx.toastTimeout) clearTimeout(ctx.toastTimeout);
      ctx.toastTimeout = setTimeout(() => {
        ctx.el.toast.hidden = true;
      }, 3000);
    };

    ctx.showNotice = function showNotice(htmlText) {
      if (!ctx.el.storageNotice || !ctx.el.storageNoticeText) return;
      ctx.el.storageNoticeText.innerHTML = htmlText;
      ctx.el.storageNotice.hidden = false;
    };

    ctx.playPop = function playPop() {
      if (ctx.soundEnabled && typeof global.playPopSound === 'function') {
        global.playPopSound();
      }
    };

    ctx.playHoverTick = function playHoverTick(index) {
      if (!ctx.soundEnabled || typeof global.playTone !== 'function') return;
      const now = Date.now();
      if (now - ctx.lastTickAt < 90) return;
      ctx.lastTickAt = now;
      const freqs = [392, 440, 493.88, 523.25, 587.33, 659.25];
      const base = freqs[index % freqs.length] || 440;
      global.playTone({ startFreq: base, endFreq: base * 1.12, duration: 0.08, volume: 0.06, ramp: 'exponential' });
    };

    ctx.playPersonHoverSound = function playPersonHoverSound() {
      if (!ctx.soundEnabled || typeof global.playTone !== 'function') return;
      const now = Date.now();
      if (now - ctx.lastTickAt < 90) return;
      ctx.lastTickAt = now;
      global.playTone({ startFreq: 540, endFreq: 720, duration: 0.07, volume: 0.05, ramp: 'exponential' });
    };

    ctx.setHoveredPerson = function setHoveredPerson(personId) {
      if (ctx.hoveredPersonId === personId) return;
      ctx.hoveredPersonId = personId;
      ctx.hexView.updateVisualHighlights();
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
    };

    ctx.setHoveredArchetype = function setHoveredArchetype(idx) {
      if (ctx.hoveredArchetypeIndex === idx) return;
      ctx.hoveredArchetypeIndex = idx;
      ctx.hexView.updateVisualHighlights();
      editorUi.renderInspectorCard(ctx);
    };

    ctx.selectPerson = function selectPerson(personId, options = {}) {
      const toggleOff = !options.silent && ctx.selectedPersonId === personId && !ctx.editMode;
      ctx.selectedPersonId = toggleOff ? null : personId;
      if (ctx.selectedPersonId) {
        ctx.selectedArchetypeIndex = -1;
        ctx.editingPersonId = ctx.selectedPersonId;
      }
      if (!options.silent) ctx.playPop();
      ctx.hexView.updateVisualHighlights();
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
      if (ctx.editMode && ctx.isAlex) {
        editorUi.renderEditorPanel(ctx);
      }
    };

    ctx.toggleArchetypeSelection = function toggleArchetypeSelection(idx) {
      ctx.playPop();
      ctx.selectedPersonId = null;
      ctx.selectedArchetypeIndex = ctx.selectedArchetypeIndex === idx ? -1 : idx;
      ctx.editingArchetypeIndex = idx;
      ctx.hexView.updateVisualHighlights();
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
      if (ctx.editMode && ctx.isAlex) {
        editorUi.renderEditorPanel(ctx);
      }
    };

    ctx.clearSelection = function clearSelection() {
      ctx.selectedPersonId = null;
      ctx.selectedArchetypeIndex = -1;
      ctx.hexView.updateVisualHighlights();
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
    };

    ctx.onPersonDragged = function onPersonDragged(personId) {
      ctx.selectedPersonId = personId;
      ctx.editingPersonId = personId;
      ctx.playPop();
      ctx.scheduleSave();
      ctx.hexView.updateVisualHighlights();
      editorUi.renderBoardHeader(ctx);
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
      editorUi.renderEditorPanel(ctx);
    };

    ctx.performSave = async function performSave(useKeepalive = false) {
      if (!ctx.isAlex || !ctx.alexSession) return;
      if (ctx.syncInFlight || !ctx.pendingSync) return;

      ctx.syncInFlight = true;
      try {
        while (ctx.pendingSync && ctx.isAlex && ctx.alexSession) {
          const snapshot = model.sanitizeBoard(ctx.board);
          ctx.pendingSync = false;
          const res = await ctx.api.saveBoard(ctx.alexSession.token, snapshot, useKeepalive);
          if (res.updatedAt) ctx.updatedAt = res.updatedAt;
        }
        if (!ctx.pendingSync) {
          ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : 'saved';
          editorUi.renderTopbar(ctx);
          editorUi.renderBoardHeader(ctx);
        }
      } catch (err) {
        if (err.status === 401 || err.status === 403) {
          storage.persistAlexSession(null);
          ctx.alexSession = null;
          ctx.isAlex = false;
          ctx.editMode = false;
          ctx.pendingSync = false;
          ctx.syncStatus = 'error';
          ctx.renderAll();
          editorUi.openAlexModal(ctx, 'Tu sesión de @alex venció. Ingresa tu clave para guardar cambios.');
        } else {
          ctx.syncStatus = 'error';
          editorUi.renderTopbar(ctx);
          ctx.showToast(err.message || 'No se pudieron guardar los cambios.');
        }
      } finally {
        ctx.syncInFlight = false;
        if (ctx.pendingSync && ctx.isAlex && ctx.alexSession) {
          ctx.performSave(useKeepalive);
        }
      }
    };

    ctx.scheduleSave = function scheduleSave(immediate = false) {
      if (!ctx.isAlex || !ctx.alexSession) return;
      ctx.pendingSync = true;
      ctx.syncStatus = 'saving';
      editorUi.renderTopbar(ctx);

      if (ctx.saveDebounceTimer) clearTimeout(ctx.saveDebounceTimer);
      ctx.saveDebounceTimer = setTimeout(() => {
        ctx.saveDebounceTimer = null;
        ctx.performSave(false);
      }, immediate ? 0 : 650);
    };

    ctx.flushSave = async function flushSave(useKeepalive = false) {
      if (ctx.saveDebounceTimer) {
        clearTimeout(ctx.saveDebounceTimer);
        ctx.saveDebounceTimer = null;
      }
      if (!ctx.pendingSync || !ctx.isAlex || !ctx.alexSession) return;
      await ctx.performSave(useKeepalive);
    };

    ctx.renderAll = function renderAll() {
      editorUi.renderTopbar(ctx);
      editorUi.renderBoardHeader(ctx);
      ctx.hexView.renderBoard();
      editorUi.renderInspectorCard(ctx);
      editorUi.renderDirectory(ctx);
      editorUi.renderEditorPanel(ctx);
    };

    ctx.api = storage.createBackendClient(ctx);
    ctx.hexView = view.createHexagonView(ctx);
    return ctx;
  }

  async function init() {
    const ctx = createAppContext();
    events.bindEvents(ctx);
    ctx.hexView.start();

    try {
      const loaded = await ctx.api.loadBoard(ctx.alexSession?.token || null);
      ctx.board = loaded.board;
      ctx.updatedAt = loaded.updatedAt;
      ctx.isAlex = Boolean(ctx.alexSession && loaded.canEdit);
      if (ctx.alexSession && !loaded.canEdit && ctx.storageMode === 'cloud') {
        storage.persistAlexSession(null);
        ctx.alexSession = null;
      }
      ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : (ctx.isAlex ? 'saved' : 'readonly');
    } catch (err) {
      ctx.showNotice(
        `<strong>No se pudo conectar con la nube:</strong> ${model.escapeHtml(err.message)}. Mostrando plantilla base.`
      );
      ctx.isAlex = false;
      ctx.syncStatus = 'error';
    }

    ctx.editingPersonId = ctx.board.people[0]?.id || null;
    ctx.renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
