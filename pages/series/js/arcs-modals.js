/**
 * Modales y eventos de arcos, personalización de temporadas
 * y controles de la barra de comparación interna de Series Tracker.
 */
(function (global) {
  const model = global.SeriesTracker.model;
  const arcsUi = global.SeriesTracker.arcsUi;

  /**
   * Abre el modal para crear o editar un arco en la temporada actual.
   */
  function openArcModal(ctx, arcToEdit = null) {
    if (ctx.isReadOnly()) return;
    const { el } = ctx;
    const { series, season } = ctx.getActiveContext();
    const labels = model.getMediaLabels(series);
    const isEdit = Boolean(arcToEdit);

    ctx.editingArcId = isEdit ? arcToEdit.id : null;
    if (el.arcError) el.arcError.hidden = true;

    if (el.arcModalTitle) {
      el.arcModalTitle.textContent = isEdit
        ? `✏️ Editar ${labels.groupSingularCap}`
        : `🎨 Nuevo ${labels.groupSingularCap}`;
    }
    if (el.arcModalSubtitle) {
      el.arcModalSubtitle.textContent = `Divide esta ${labels.sectionSingular} en ${labels.groupPlural} con nombre, color y rango de ${labels.unitPlural}.`;
    }
    if (el.arcNameLabel) {
      el.arcNameLabel.textContent = `Nombre de ${labels.groupSingular === 'zona' || labels.groupSingular === 'categoría' ? 'la' : 'del'} ${labels.groupSingular}`;
    }
    if (el.arcNameInput) {
      el.arcNameInput.placeholder = labels.mediaType === 'game'
        ? (labels.ratingMode === 'aspects' ? 'Ej: Jugabilidad base, Audio y Arte...' : 'Ej: Prólogo, Limgrave, Acto II...')
        : 'Ej: Arco de Shibuya, East Blue, Examen...';
      el.arcNameInput.value = isEdit ? arcToEdit.name : '';
    }
    if (el.arcRangeLabel) el.arcRangeLabel.textContent = `Rango de ${labels.unitPlural} (opcional)`;
    if (el.arcStartLabel) el.arcStartLabel.textContent = `Desde ${labels.unitShort.toLowerCase()}.`;
    if (el.arcEndLabel) el.arcEndLabel.textContent = `Hasta ${labels.unitShort.toLowerCase()}.`;
    if (el.arcDeleteBtn) {
      el.arcDeleteBtn.hidden = !isEdit;
      el.arcDeleteBtn.textContent = `Eliminar ${labels.groupSingular}`;
    }
    if (el.arcSaveBtn) {
      el.arcSaveBtn.textContent = `Guardar ${labels.groupSingularCap}`;
    }

    const usedColors = new Set((season.arcs || []).map((a) => a.color));
    const fallbackColor = model.SEGMENT_PALETTE.find((c) => !usedColors.has(c))
      || model.SEGMENT_PALETTE[(season.arcs || []).length % model.SEGMENT_PALETTE.length];
    ctx.arcModalSelectedColor = isEdit ? arcToEdit.color : fallbackColor;

    const maxEpNum = season.episodes.length > 0
      ? Math.max(...season.episodes.map((ep) => ep.number))
      : 1;

    if (isEdit) {
      const range = model.getArcEpisodeRange(season, arcToEdit.id);
      el.arcStartEp.value = range.startEp !== null ? String(range.startEp) : '';
      el.arcEndEp.value = range.endEp !== null ? String(range.endEp) : '';
      if (el.arcRangeHint) {
        el.arcRangeHint.textContent = range.count > 0
          ? `Actualmente tiene ${range.count} ${range.count === 1 ? labels.unitSingular : labels.unitPlural} asignados.`
          : `Sin ${labels.unitPlural} asignados todavía.`;
      }
    } else {
      const unassigned = season.episodes.filter((ep) => !ep.arcId);
      const firstFree = unassigned.length > 0 ? unassigned[0].number : 1;
      el.arcStartEp.value = season.episodes.length > 0 ? String(firstFree) : '';
      el.arcEndEp.value = season.episodes.length > 0 ? String(maxEpNum) : '';
      if (el.arcRangeHint) {
        el.arcRangeHint.textContent = `También puedes asignar ${labels.groupPlural} uno por uno en la lista inferior.`;
      }
    }

    const refreshPalette = (nextHex) => {
      ctx.arcModalSelectedColor = model.sanitizeHexColor(nextHex) || model.SEGMENT_PALETTE[0];
      arcsUi.renderColorPalette(el.arcColorPalette, el.arcColorCustom, ctx.arcModalSelectedColor, refreshPalette);
    };
    refreshPalette(ctx.arcModalSelectedColor);

    el.arcModal.hidden = false;
    setTimeout(() => {
      if (el.arcNameInput) {
        el.arcNameInput.focus();
        if (isEdit) el.arcNameInput.select();
      }
    }, 30);
  }

  /**
   * Cierra el modal de arco.
   */
  function closeArcModal(ctx) {
    if (ctx.el.arcModal) ctx.el.arcModal.hidden = true;
    ctx.editingArcId = null;
  }

  /**
   * Abre el modal para personalizar nombre y color de la temporada actual.
   */
  function openSeasonModal(ctx) {
    if (ctx.isReadOnly()) return;
    const { el } = ctx;
    const { series, season } = ctx.getActiveContext();
    const labels = model.getMediaLabels(series);
    const seaIdx = Math.max(0, series.seasons.findIndex((s) => s.id === season.id));

    if (el.seasonModalTitle) {
      el.seasonModalTitle.textContent = `🎨 Editar ${model.getSeasonLabel(season, false, series)}`;
    }
    if (el.seasonModalSubtitle) {
      el.seasonModalSubtitle.textContent = `Personaliza el nombre y el color de esta ${labels.sectionSingular} en gráficos y comparativas.`;
    }
    if (el.seasonNameInput) {
      el.seasonNameInput.placeholder = labels.mediaType === 'game'
        ? 'Ej: Juego base, DLC Shadow of the Erdtree, Acto I...'
        : 'Ej: East Blue, Parte 1... (vacío = Temporada N)';
      el.seasonNameInput.value = season.name || '';
    }
    if (el.seasonSaveBtn) {
      el.seasonSaveBtn.textContent = `Guardar ${labels.sectionSingularCap}`;
    }

    ctx.seasonModalSelectedColor = model.sanitizeHexColor(season.color);
    const previewColor = ctx.seasonModalSelectedColor || model.getSeasonColor(season, seaIdx);

    const refreshPalette = (nextHex) => {
      ctx.seasonModalSelectedColor = model.sanitizeHexColor(nextHex);
      const displayHex = ctx.seasonModalSelectedColor || model.getSeasonColor(season, seaIdx);
      arcsUi.renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, displayHex, refreshPalette);
    };
    refreshPalette(ctx.seasonModalSelectedColor || previewColor);
    // Si venía en automático (''), mantener el estado automático
    if (!model.sanitizeHexColor(season.color)) {
      ctx.seasonModalSelectedColor = '';
    }

    el.seasonModal.hidden = false;
    setTimeout(() => {
      if (el.seasonNameInput) {
        el.seasonNameInput.focus();
      }
    }, 30);
  }

  /**
   * Cierra el modal de temporada.
   */
  function closeSeasonModal(ctx) {
    if (ctx.el.seasonModal) ctx.el.seasonModal.hidden = true;
  }

  /**
   * Conecta todos los eventos de arcos, edición de temporada y comparación interna.
   */
  function bindArcEvents(ctx) {
    const { el } = ctx;

    if (el.arcsDropdownBtn && el.arcsDropdownMenu) {
      el.arcsDropdownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ctx.playUiPop();
        arcsUi.setArcsDropdownOpen(ctx, el.arcsDropdownMenu.hidden);
      });

      document.addEventListener('click', (e) => {
        if (el.arcsDropdown && !el.arcsDropdown.contains(e.target)) {
          arcsUi.setArcsDropdownOpen(ctx, false);
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !el.arcsDropdownMenu.hidden) {
          arcsUi.setArcsDropdownOpen(ctx, false);
        }
      });
    }

    if (el.addArcBtn) {
      el.addArcBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        arcsUi.setArcsDropdownOpen(ctx, false);
        ctx.playUiPop();
        openArcModal(ctx, null);
      });
    }

    if (el.editSeasonBtn) {
      el.editSeasonBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
        ctx.playUiPop();
        openSeasonModal(ctx);
      });
    }

    if (el.arcCloseBtn) {
      el.arcCloseBtn.addEventListener('click', () => closeArcModal(ctx));
    }
    if (el.arcModal) {
      el.arcModal.addEventListener('click', (e) => {
        if (e.target === el.arcModal) closeArcModal(ctx);
      });
    }

    if (el.arcColorCustom) {
      el.arcColorCustom.addEventListener('input', (e) => {
        const val = model.sanitizeHexColor(e.target.value);
        if (!val) return;
        ctx.arcModalSelectedColor = val;
        arcsUi.renderColorPalette(el.arcColorPalette, null, val, (picked) => {
          ctx.arcModalSelectedColor = picked;
          el.arcColorCustom.value = picked;
          arcsUi.renderColorPalette(el.arcColorPalette, null, picked, () => {});
        });
      });
    }

    if (el.arcForm) {
      el.arcForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (ctx.isReadOnly()) return;
        if (el.arcError) el.arcError.hidden = true;

        const name = (el.arcNameInput?.value || '').trim().slice(0, 60);
        if (!name) {
          if (el.arcError) {
            el.arcError.textContent = 'Escribe un nombre para identificar el arco.';
            el.arcError.hidden = false;
          }
          return;
        }

        const color = model.sanitizeHexColor(ctx.arcModalSelectedColor)
          || model.sanitizeHexColor(el.arcColorCustom?.value)
          || model.SEGMENT_PALETTE[0];

        const rawStart = (el.arcStartEp?.value || '').trim();
        const rawEnd = (el.arcEndEp?.value || '').trim();
        const hasRange = rawStart !== '' && rawEnd !== '';
        const startNum = hasRange ? Math.floor(Number(rawStart)) : null;
        const endNum = hasRange ? Math.floor(Number(rawEnd)) : null;

        if ((rawStart !== '' || rawEnd !== '') && (!hasRange || !Number.isFinite(startNum) || !Number.isFinite(endNum) || startNum < 1 || endNum < 1)) {
          if (el.arcError) {
            el.arcError.textContent = 'Indica un rango válido (Desde y Hasta capítulo) o déjalos vacíos.';
            el.arcError.hidden = false;
          }
          return;
        }

        const { series, season } = ctx.getActiveContext();
        const labels = model.getMediaLabels(series);
        season.arcs = Array.isArray(season.arcs) ? season.arcs : [];

        if (ctx.editingArcId) {
          const targetArc = season.arcs.find((a) => a.id === ctx.editingArcId);
          if (targetArc) {
            targetArc.name = name;
            targetArc.color = color;
            if (hasRange) {
              const minEp = Math.min(startNum, endNum);
              const maxEp = Math.max(startNum, endNum);
              season.episodes.forEach((ep) => {
                if (ep.arcId === targetArc.id && (ep.number < minEp || ep.number > maxEp)) {
                  ep.arcId = null;
                }
              });
              model.assignArcRange(season, targetArc.id, minEp, maxEp);
            }
          }
          ctx.showToast(`${labels.groupSingularCap} actualizado`);
        } else {
          if (season.arcs.length >= model.MAX_ARCS_PER_SEASON) {
            if (el.arcError) {
              el.arcError.textContent = `Alcanzaste el máximo de ${model.MAX_ARCS_PER_SEASON} ${labels.groupPlural} en esta ${labels.sectionSingular}.`;
              el.arcError.hidden = false;
            }
            return;
          }
          const newArc = {
            id: model.generateId('arc'),
            name,
            color
          };
          season.arcs.push(newArc);
          if (hasRange) {
            model.assignArcRange(season, newArc.id, startNum, endNum);
          }
          ctx.showToast(`${labels.groupSingularCap} "${name}" creado`);
        }

        closeArcModal(ctx);
        ctx.saveState();
        ctx.renderAll();
      });
    }

    if (el.arcDeleteBtn) {
      el.arcDeleteBtn.addEventListener('click', () => {
        if (ctx.isReadOnly() || !ctx.editingArcId) return;
        const { series, season } = ctx.getActiveContext();
        const labels = model.getMediaLabels(series);
        const targetArc = (season.arcs || []).find((a) => a.id === ctx.editingArcId);
        if (!targetArc) return;
        if (!window.confirm(`¿Eliminar "${targetArc.name}"? Los ${labels.unitPlural} y sus notas se conservarán.`)) {
          return;
        }

        season.arcs = season.arcs.filter((a) => a.id !== targetArc.id);
        season.episodes.forEach((ep) => {
          if (ep.arcId === targetArc.id) ep.arcId = null;
        });
        if (ctx.activeArcFilter === targetArc.id) {
          ctx.activeArcFilter = null;
        }

        closeArcModal(ctx);
        ctx.hoveredPointIndex = -1;
        ctx.saveState();
        ctx.renderAll();
        ctx.showToast(`${labels.groupSingularCap} eliminado`);
      });
    }

    if (el.seasonCloseBtn) {
      el.seasonCloseBtn.addEventListener('click', () => closeSeasonModal(ctx));
    }
    if (el.seasonModal) {
      el.seasonModal.addEventListener('click', (e) => {
        if (e.target === el.seasonModal) closeSeasonModal(ctx);
      });
    }

    if (el.seasonColorAutoBtn) {
      el.seasonColorAutoBtn.addEventListener('click', () => {
        ctx.playUiPop();
        const { series, season } = ctx.getActiveContext();
        const seaIdx = Math.max(0, series.seasons.findIndex((s) => s.id === season.id));
        const autoHex = model.SEGMENT_PALETTE[seaIdx % model.SEGMENT_PALETTE.length];
        ctx.seasonModalSelectedColor = '';
        arcsUi.renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, autoHex, (picked) => {
          ctx.seasonModalSelectedColor = picked;
          if (el.seasonColorCustom) el.seasonColorCustom.value = picked;
          arcsUi.renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, picked, () => {});
        });
        ctx.showToast('Color automático seleccionado');
      });
    }

    if (el.seasonColorCustom) {
      el.seasonColorCustom.addEventListener('input', (e) => {
        const val = model.sanitizeHexColor(e.target.value);
        if (!val) return;
        ctx.seasonModalSelectedColor = val;
        arcsUi.renderColorPalette(el.seasonColorPalette, null, val, (picked) => {
          ctx.seasonModalSelectedColor = picked;
          el.seasonColorCustom.value = picked;
          arcsUi.renderColorPalette(el.seasonColorPalette, null, picked, () => {});
        });
      });
    }

    if (el.seasonForm) {
      el.seasonForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (ctx.isReadOnly()) return;
        const { series, season } = ctx.getActiveContext();
        const labels = model.getMediaLabels(series);
        season.name = (el.seasonNameInput?.value || '').trim().slice(0, 60);
        season.color = model.sanitizeHexColor(ctx.seasonModalSelectedColor);

        closeSeasonModal(ctx);
        ctx.saveState();
        ctx.renderAll();
        ctx.showToast(`${labels.sectionSingularCap} actualizada`);
      });
    }

    // Controles de la barra de comparación interna
    if (el.internalCompareTargetGroup) {
      el.internalCompareTargetGroup.querySelectorAll('[data-internal-compare]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextMode = btn.dataset.internalCompare;
          if (!nextMode || ctx.compareInternalMode === nextMode) return;
          ctx.playUiPop();
          ctx.compareInternalMode = nextMode;
          ctx.hiddenCompareSegments.clear();
          ctx.internalCompareHover = null;
          if (el.chartTooltip) el.chartTooltip.hidden = true;
          ctx.refreshAnalyticsAndVisuals();
        });
      });
    }

    if (el.internalCompareAlignGroup) {
      el.internalCompareAlignGroup.querySelectorAll('[data-internal-align]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextAlign = btn.dataset.internalAlign;
          if (!nextAlign || ctx.compareInternalAlign === nextAlign) return;
          ctx.playUiPop();
          ctx.compareInternalAlign = nextAlign;
          ctx.internalCompareHover = null;
          if (el.chartTooltip) el.chartTooltip.hidden = true;
          ctx.refreshAnalyticsAndVisuals();
        });
      });
    }

    if (el.internalOpenGlobalCompareBtn) {
      el.internalOpenGlobalCompareBtn.addEventListener('click', () => {
        if (!ctx.viewedProfile || !global.SeriesTracker.compare) return;
        ctx.playUiPop();
        const { series, season } = ctx.getActiveContext();
        const stats = model.computeStats(series, season, ctx.state.chartScope);
        const resolved = arcsUi.resolveInternalCompareItems(stats, series, season, ctx.compareInternalMode);
        const visibleItems = resolved.ratedItems.filter((it) => !ctx.hiddenCompareSegments.has(it.id));
        const slug = ctx.viewedProfile.slug;

        const preselectKeys = visibleItems
          .slice(0, model.MAX_COMPARE_ITEMS)
          .map((item) => (
            item.itemType === 'arc'
              ? `${slug}::${series.id}::arc::${item.seasonId}::${item.arcId}`
              : `${slug}::${series.id}::season::${item.seasonId}`
          ));

        global.SeriesTracker.compare.openCompareView(ctx, {
          preselectKeys,
          typeFilter: resolved.effectiveMode === 'arcs' ? 'arc' : 'season'
        });
      });
    }
  }

  global.SeriesTracker = global.SeriesTracker || {};
  global.SeriesTracker.arcsUi = Object.assign(global.SeriesTracker.arcsUi || {}, {
    openArcModal,
    closeArcModal,
    openSeasonModal,
    closeSeasonModal,
    bindArcEvents
  });
})(window);
