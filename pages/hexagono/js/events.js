/**
 * Enlace de eventos de interfaz del Hexágono de Arquetipos:
 * barra superior, filtros/directorio, estudio de edición (@alex), modal auth y teclado.
 */
(function (global) {
  const { model, storage, editorUi } = global.HexagonoApp;

  /**
   * Conecta eventos de la barra superior, filtros, inspector y directorio.
   */
  function bindNavigationAndDirectoryEvents(ctx) {
    const { el } = ctx;

    if (el.backHomeBtn) {
      el.backHomeBtn.addEventListener('click', (e) => {
        if (typeof global.navigateWithCloseSound === 'function') {
          global.navigateWithCloseSound(e, el.backHomeBtn.href, 160);
        }
      });
    }

    if (el.storageNoticeClose) {
      el.storageNoticeClose.addEventListener('click', () => {
        el.storageNotice.hidden = true;
      });
    }

    if (el.soundToggleBtn) {
      el.soundToggleBtn.addEventListener('click', () => {
        ctx.soundEnabled = !ctx.soundEnabled;
        try {
          localStorage.setItem(model.SOUND_PREF_KEY, ctx.soundEnabled ? 'on' : 'off');
        } catch {
          // Ignorar error de almacenamiento
        }
        editorUi.renderTopbar(ctx);
        if (ctx.soundEnabled) ctx.playPop();
      });
    }

    if (el.avgToggleBtn) {
      el.avgToggleBtn.addEventListener('click', () => {
        ctx.playPop();
        ctx.showGroupAverage = !ctx.showGroupAverage;
        editorUi.renderTopbar(ctx);
        ctx.hexView.renderGroupAveragePolygon();
      });
    }

    if (el.alexLoginBtn) {
      el.alexLoginBtn.addEventListener('click', () => {
        ctx.playPop();
        editorUi.openAlexModal(ctx);
      });
    }

    if (el.editModeBtn) {
      el.editModeBtn.addEventListener('click', () => {
        if (!ctx.isAlex) return;
        ctx.playPop();
        ctx.editMode = !ctx.editMode;
        if (ctx.editMode && !ctx.editingPersonId && ctx.board.people.length) {
          ctx.editingPersonId = ctx.selectedPersonId || ctx.board.people[0].id;
        }
        ctx.renderAll();
      });
    }

    if (el.saveNowBtn) {
      el.saveNowBtn.addEventListener('click', async () => {
        if (!ctx.isAlex) return;
        ctx.playPop();
        ctx.pendingSync = true;
        await ctx.flushSave(false);
        ctx.showToast('Tablero guardado');
      });
    }

    if (el.alexLogoutBtn) {
      el.alexLogoutBtn.addEventListener('click', async () => {
        ctx.playPop();
        await ctx.flushSave(false);
        const oldToken = ctx.alexSession?.token;
        storage.persistAlexSession(null);
        ctx.alexSession = null;
        ctx.isAlex = false;
        ctx.editMode = false;
        ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : 'readonly';
        if (oldToken) {
          ctx.api.logoutAlex(oldToken);
        }
        ctx.renderAll();
        ctx.showToast('Sesión de @alex cerrada');
      });
    }

    // Filtros por arquetipo
    if (el.archetypeFilterBar) {
      el.archetypeFilterBar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-filter]');
        if (!btn) return;
        ctx.playPop();
        ctx.filterArchetype = btn.dataset.filter || 'all';
        editorUi.renderBoardHeader(ctx);
        ctx.hexView.updateVisualHighlights();
        editorUi.renderDirectory(ctx);
      });
    }

    // Inspector y directorio
    if (el.inspectorCard) {
      el.inspectorCard.addEventListener('click', (e) => {
        const clearBtn = e.target.closest('[data-action="clear-selection"]');
        if (clearBtn) {
          ctx.playPop();
          ctx.clearSelection();
          return;
        }
        const memberBtn = e.target.closest('[data-person-id]');
        if (memberBtn) {
          ctx.selectPerson(memberBtn.dataset.personId);
        }
      });
    }

    if (el.directorySearchInput) {
      el.directorySearchInput.addEventListener('input', (e) => {
        ctx.searchQuery = e.target.value;
        ctx.hexView.updateVisualHighlights();
        editorUi.renderDirectory(ctx);
      });
    }

    if (el.peopleDirectoryList) {
      el.peopleDirectoryList.addEventListener('mouseover', (e) => {
        const row = e.target.closest('[data-person-id]');
        if (row) ctx.setHoveredPerson(row.dataset.personId);
      });
      el.peopleDirectoryList.addEventListener('mouseleave', () => {
        ctx.setHoveredPerson(null);
      });
      el.peopleDirectoryList.addEventListener('click', (e) => {
        const row = e.target.closest('[data-person-id]');
        if (row) ctx.selectPerson(row.dataset.personId);
      });
    }
  }

  /**
   * Conecta eventos del estudio de edición (@alex): personas, arquetipos y tablero.
   */
  function bindEditorEvents(ctx) {
    const { el } = ctx;

    el.editorTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playPop();
        ctx.editorTab = btn.dataset.editorTab;
        editorUi.renderEditorPanel(ctx);
      });
    });

    // Editor de personas
    if (el.addPersonBtn) {
      el.addPersonBtn.addEventListener('click', () => {
        if (!ctx.isAlex) return;
        if (ctx.board.people.length >= model.MAX_PEOPLE) {
          ctx.showToast(`Máximo de ${model.MAX_PEOPLE} personas alcanzado.`);
          return;
        }
        ctx.playPop();
        const key = ctx.board.archetypes[ctx.editingArchetypeIndex]?.key || 'O';
        const nextPerson = model.createPersonFromArchetype(key, ctx.board.archetypes);
        ctx.board.people.push(nextPerson);
        ctx.editingPersonId = nextPerson.id;
        ctx.selectedPersonId = nextPerson.id;
        ctx.scheduleSave();
        ctx.renderAll();
        if (el.editPersonName) {
          el.editPersonName.focus();
          el.editPersonName.select();
        }
      });
    }

    if (el.personSelect) {
      el.personSelect.addEventListener('change', (e) => {
        ctx.editingPersonId = e.target.value;
        ctx.selectedPersonId = e.target.value;
        ctx.hexView.updateVisualHighlights();
        editorUi.renderEditorPanel(ctx);
        editorUi.renderDirectory(ctx);
      });
    }

    const getEditingPerson = () => ctx.board.people.find((p) => p.id === ctx.editingPersonId) || null;
    const refreshPersonVisuals = () => {
      ctx.scheduleSave();
      ctx.hexView.renderBoard();
      editorUi.renderBoardHeader(ctx);
      editorUi.renderDirectory(ctx);
    };

    if (el.editPersonName) {
      el.editPersonName.addEventListener('input', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        person.name = e.target.value.slice(0, 40) || 'Sin nombre';
        refreshPersonVisuals();
      });
    }

    if (el.editPersonAlias) {
      el.editPersonAlias.addEventListener('input', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        person.alias = e.target.value.slice(0, 40);
        ctx.scheduleSave();
      });
    }

    if (el.editPersonEmoji) {
      el.editPersonEmoji.addEventListener('input', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        person.emoji = e.target.value.trim().slice(0, 8) || '✨';
        refreshPersonVisuals();
      });
    }

    if (el.emojiPresetsRow) {
      el.emojiPresetsRow.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-emoji]');
        const person = getEditingPerson();
        if (!btn || !person) return;
        ctx.playPop();
        person.emoji = btn.dataset.emoji;
        el.editPersonEmoji.value = person.emoji;
        refreshPersonVisuals();
        editorUi.renderEditorPanel(ctx);
      });
    }

    if (el.editPersonAvatar) {
      el.editPersonAvatar.addEventListener('change', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        const clean = model.sanitizeAvatarUrl(e.target.value);
        if (e.target.value.trim() && !clean) {
          ctx.showToast('URL no válida. Usa https://... o una ruta de assets.');
        }
        person.avatarUrl = clean;
        e.target.value = clean;
        refreshPersonVisuals();
      });
    }

    if (el.editPersonColor) {
      el.editPersonColor.addEventListener('input', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        person.color = model.isValidHexColor(e.target.value) ? e.target.value : '';
        refreshPersonVisuals();
      });
    }

    if (el.personColorPresets) {
      el.personColorPresets.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-color]');
        const person = getEditingPerson();
        if (!btn || !person) return;
        ctx.playPop();
        person.color = btn.dataset.color;
        refreshPersonVisuals();
        editorUi.renderEditorPanel(ctx);
      });
    }

    if (el.editPersonColorClear) {
      el.editPersonColorClear.addEventListener('click', () => {
        const person = getEditingPerson();
        if (!person) return;
        ctx.playPop();
        person.color = '';
        refreshPersonVisuals();
        editorUi.renderEditorPanel(ctx);
      });
    }

    if (el.editPersonBio) {
      el.editPersonBio.addEventListener('input', (e) => {
        const person = getEditingPerson();
        if (!person) return;
        person.bio = e.target.value.slice(0, 260);
        ctx.scheduleSave();
      });
    }

    if (el.personArchetypePresets) {
      el.personArchetypePresets.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-preset-key]');
        const person = getEditingPerson();
        if (!btn || !person) return;
        ctx.playPop();
        const key = btn.dataset.presetKey;
        model.ARCHETYPE_KEYS.forEach((k) => {
          person.scores[k] = k === key ? 90 : 48;
        });
        person.pos = model.scoresToHexPosition(person.scores);
        person.manualPos = false;
        ctx.scheduleSave();
        ctx.renderAll();
      });
    }

    if (el.personScoresSliders) {
      el.personScoresSliders.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-score-key]');
        const person = getEditingPerson();
        if (!input || !person) return;
        const key = input.dataset.scoreKey;
        const val = Math.min(100, Math.max(0, Math.round(Number(input.value) || 0)));
        person.scores[key] = val;
        const readout = el.personScoresSliders.querySelector(`[data-score-readout="${key}"]`);
        if (readout) readout.textContent = `${val}%`;
        ctx.scheduleSave();
        ctx.hexView.updateVisualHighlights();
        ctx.hexView.renderGroupAveragePolygon();
        editorUi.renderBoardHeader(ctx);
        editorUi.renderDirectory(ctx);
      });
    }

    if (el.recalcPosBtn) {
      el.recalcPosBtn.addEventListener('click', () => {
        const person = getEditingPerson();
        if (!person) return;
        ctx.playPop();
        person.pos = model.scoresToHexPosition(person.scores);
        person.manualPos = false;
        ctx.scheduleSave();
        ctx.renderAll();
        ctx.showToast('Posición calculada según sus puntajes HEXACO');
      });
    }

    if (el.deletePersonBtn) {
      el.deletePersonBtn.addEventListener('click', () => {
        const person = getEditingPerson();
        if (!person) return;
        if (!global.confirm(`¿Eliminar a "${person.name}" del hexágono?`)) return;
        ctx.playPop();
        ctx.board.people = ctx.board.people.filter((p) => p.id !== person.id);
        ctx.editingPersonId = ctx.board.people[0]?.id || null;
        if (ctx.selectedPersonId === person.id) ctx.selectedPersonId = null;
        if (ctx.hoveredPersonId === person.id) ctx.hoveredPersonId = null;
        ctx.scheduleSave();
        ctx.renderAll();
        ctx.showToast('Persona eliminada');
      });
    }

    // Editor de arquetipos
    if (el.archetypeSelectorPills) {
      el.archetypeSelectorPills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-edit-arch-idx]');
        if (!btn) return;
        ctx.playPop();
        ctx.editingArchetypeIndex = Number(btn.dataset.editArchIdx) || 0;
        ctx.selectedArchetypeIndex = ctx.editingArchetypeIndex;
        ctx.hexView.updateVisualHighlights();
        editorUi.renderEditorPanel(ctx);
      });
    }

    const getEditingArch = () => ctx.board.archetypes[ctx.editingArchetypeIndex] || ctx.board.archetypes[0];
    const refreshArchVisuals = () => {
      ctx.scheduleSave();
      ctx.hexView.renderBoard();
      editorUi.renderBoardHeader(ctx);
      editorUi.renderDirectory(ctx);
    };

    if (el.editArchName) {
      el.editArchName.addEventListener('input', (e) => {
        const arch = getEditingArch();
        arch.name = e.target.value.slice(0, 40) || arch.key;
        refreshArchVisuals();
      });
    }

    if (el.editArchDimension) {
      el.editArchDimension.addEventListener('input', (e) => {
        const arch = getEditingArch();
        arch.dimension = e.target.value.slice(0, 50);
        refreshArchVisuals();
      });
    }

    if (el.editArchEmoji) {
      el.editArchEmoji.addEventListener('input', (e) => {
        const arch = getEditingArch();
        arch.emoji = e.target.value.trim().slice(0, 8) || '⬡';
        refreshArchVisuals();
      });
    }

    if (el.editArchColor) {
      el.editArchColor.addEventListener('input', (e) => {
        const arch = getEditingArch();
        if (model.isValidHexColor(e.target.value)) {
          arch.color = e.target.value;
          refreshArchVisuals();
        }
      });
    }

    if (el.archColorPresets) {
      el.archColorPresets.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-arch-color]');
        if (!btn) return;
        ctx.playPop();
        const arch = getEditingArch();
        arch.color = btn.dataset.archColor;
        refreshArchVisuals();
        editorUi.renderEditorPanel(ctx);
      });
    }

    if (el.editArchDescription) {
      el.editArchDescription.addEventListener('input', (e) => {
        const arch = getEditingArch();
        arch.description = e.target.value.slice(0, 280);
        ctx.scheduleSave();
      });
    }

    if (el.editArchTraits) {
      el.editArchTraits.addEventListener('input', (e) => {
        const arch = getEditingArch();
        const traits = e.target.value
          .split(',')
          .map((t) => t.trim().slice(0, 24))
          .filter(Boolean)
          .slice(0, 6);
        arch.traits = traits.length ? traits : ['Rasgo'];
        ctx.scheduleSave();
      });
    }

    if (el.resetArchetypesBtn) {
      el.resetArchetypesBtn.addEventListener('click', () => {
        if (!global.confirm('¿Restaurar los nombres y descripciones originales del modelo HEXACO?')) return;
        ctx.playPop();
        ctx.board.archetypes = model.createDefaultArchetypes();
        ctx.scheduleSave();
        ctx.renderAll();
        ctx.showToast('Arquetipos HEXACO restaurados');
      });
    }

    // Editor del tablero (título, JSON, reset)
    if (el.editBoardTitle) {
      el.editBoardTitle.addEventListener('input', (e) => {
        ctx.board.title = e.target.value.slice(0, 80) || 'Hexágono de Arquetipos';
        ctx.scheduleSave();
        editorUi.renderBoardHeader(ctx);
      });
    }

    if (el.editBoardSubtitle) {
      el.editBoardSubtitle.addEventListener('input', (e) => {
        ctx.board.subtitle = e.target.value.slice(0, 200);
        ctx.scheduleSave();
        editorUi.renderBoardHeader(ctx);
      });
    }

    if (el.exportJsonBtn) {
      el.exportJsonBtn.addEventListener('click', () => {
        ctx.playPop();
        const blob = new Blob([JSON.stringify(ctx.board, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'hexagono-arquetipos.json';
        a.click();
        URL.revokeObjectURL(url);
        ctx.showToast('JSON exportado');
      });
    }

    if (el.importJsonBtn && el.importJsonInput) {
      el.importJsonBtn.addEventListener('click', () => {
        ctx.playPop();
        el.importJsonInput.value = '';
        el.importJsonInput.click();
      });
      el.importJsonInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          ctx.board = model.sanitizeBoard(parsed);
          ctx.editingPersonId = ctx.board.people[0]?.id || null;
          ctx.scheduleSave(true);
          ctx.renderAll();
          ctx.showToast('Tablero importado y guardado');
        } catch {
          ctx.showToast('Archivo JSON inválido');
        }
      });
    }

    if (el.resetBoardBtn) {
      el.resetBoardBtn.addEventListener('click', () => {
        if (!global.confirm('¿Restaurar todo el tablero (arquetipos y miembros iniciales) a la plantilla base?')) return;
        ctx.playPop();
        ctx.board = model.createDefaultBoard();
        ctx.editingPersonId = ctx.board.people[0]?.id || null;
        ctx.selectedPersonId = null;
        ctx.scheduleSave(true);
        ctx.renderAll();
        ctx.showToast('Tablero restaurado');
      });
    }
  }

  /**
   * Conecta el modal de acceso exclusivo de @alex y los eventos globales de teclado/ciclo de vida.
   */
  function bindAuthAndLifecycleEvents(ctx) {
    const { el } = ctx;

    if (el.alexAuthCloseBtn) {
      el.alexAuthCloseBtn.addEventListener('click', () => editorUi.closeAlexModal(ctx));
    }
    if (el.alexAuthModal) {
      el.alexAuthModal.addEventListener('click', (e) => {
        if (e.target === el.alexAuthModal) editorUi.closeAlexModal(ctx);
      });
    }
    if (el.togglePinBtn && el.alexPinInput) {
      el.togglePinBtn.addEventListener('click', () => {
        el.alexPinInput.type = el.alexPinInput.type === 'password' ? 'text' : 'password';
      });
    }
    if (el.alexAuthForm) {
      el.alexAuthForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        el.alexAuthError.hidden = true;
        const pin = el.alexPinInput.value.trim();
        if (pin.length < 4) {
          el.alexAuthError.textContent = 'Ingresa tu clave de al menos 4 caracteres.';
          el.alexAuthError.hidden = false;
          return;
        }

        el.alexAuthSubmitBtn.disabled = true;
        el.alexAuthSubmitBtn.textContent = 'Verificando...';
        try {
          const session = await ctx.api.loginAsAlex(pin);
          ctx.alexSession = session;
          storage.persistAlexSession(session);
          ctx.isAlex = true;
          ctx.editMode = true;
          ctx.editingPersonId = ctx.selectedPersonId || ctx.board.people[0]?.id || null;
          ctx.syncStatus = ctx.storageMode === 'local' ? 'local' : 'saved';
          editorUi.closeAlexModal(ctx);
          ctx.renderAll();
          ctx.showToast('Bienvenido @alex · Modo edición activado');
        } catch (err) {
          el.alexAuthError.textContent = err.message || 'No se pudo iniciar sesión como @alex.';
          el.alexAuthError.hidden = false;
        } finally {
          el.alexAuthSubmitBtn.disabled = false;
          el.alexAuthSubmitBtn.textContent = 'Desbloquear edición';
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.alexAuthModal && !el.alexAuthModal.hidden) {
          editorUi.closeAlexModal(ctx);
        } else {
          ctx.clearSelection();
        }
      }
    });

    global.addEventListener('beforeunload', () => {
      if (ctx.pendingSync && ctx.isAlex && ctx.alexSession) {
        ctx.flushSave(true);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && ctx.pendingSync && ctx.isAlex && ctx.alexSession) {
        ctx.flushSave(true);
      }
    });
  }

  function bindEvents(ctx) {
    bindNavigationAndDirectoryEvents(ctx);
    bindEditorEvents(ctx);
    bindAuthAndLifecycleEvents(ctx);
  }

  global.HexagonoApp = global.HexagonoApp || {};
  global.HexagonoApp.events = {
    bindEvents
  };
})(window);
