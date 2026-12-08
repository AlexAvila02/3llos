/**
 * Gestión visual de arcos, personalización de temporadas, leyenda de filtros de color
 * y barra de comparación interna de temporadas/arcos.
 */
(function (global) {
  const model = global.SeriesTracker.model;

  /**
   * Renderiza una paleta de colores seleccionable sincronizada con un input <input type="color">.
   */
  function renderColorPalette(container, customInput, selectedColor, onSelect) {
    if (!container) return;
    const normalized = model.sanitizeHexColor(selectedColor);
    container.innerHTML = '';

    model.SEGMENT_PALETTE.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-swatch-btn${normalized === hex ? ' active' : ''}`;
      btn.style.setProperty('--swatch-color', hex);
      btn.title = hex;
      btn.setAttribute('aria-label', `Color ${hex}`);
      btn.addEventListener('click', () => {
        onSelect(hex);
      });
      container.appendChild(btn);
    });

    if (customInput) {
      customInput.value = normalized || model.SEGMENT_PALETTE[0];
    }
  }

  /**
   * Resuelve qué elementos (temporadas o arcos) están disponibles para la comparación interna.
   */
  function resolveInternalCompareItems(stats, series, season, requestedMode) {
    const seasonsList = Array.isArray(stats?.allSeasonSummaries) ? stats.allSeasonSummaries : [];
    const seasonArcs = Array.isArray(stats?.seasonArcSummaries) ? stats.seasonArcSummaries : [];
    const allArcs = Array.isArray(stats?.allArcSummaries) ? stats.allArcSummaries : [];

    // Si la temporada activa tiene arcos, en modo arcos priorizamos los de la temporada activa salvo que haya más en toda la serie
    const rawArcs = seasonArcs.length >= 2 || allArcs.length <= seasonArcs.length
      ? seasonArcs
      : allArcs;

    let effectiveMode = requestedMode === 'arcs' ? 'arcs' : 'seasons';
    if (effectiveMode === 'seasons' && seasonsList.length <= 1 && rawArcs.length >= 2) {
      effectiveMode = 'arcs';
    }

    const sourceList = effectiveMode === 'arcs'
      ? rawArcs.map((arc, idx) => ({
        id: `arc:${arc.seasonId}:${arc.id}`,
        itemType: 'arc',
        seasonId: arc.seasonId,
        seasonNumber: arc.seasonNumber,
        arcId: arc.id,
        label: seasonsList.length > 1 && seasonArcs.length < 2
          ? `${arc.name} (T${arc.seasonNumber})`
          : arc.name,
        shortLabel: arc.name,
        color: arc.color || model.SEGMENT_PALETTE[idx % model.SEGMENT_PALETTE.length],
        avgScore: arc.avgScore,
        maxScore: arc.maxScore,
        minScore: arc.minScore,
        ratedCount: arc.ratedCount,
        totalEpisodes: arc.totalEpisodes,
        ratedPoints: arc.ratedPoints || []
      }))
      : seasonsList.map((sea) => ({
        id: `season:${sea.id}`,
        itemType: 'season',
        seasonId: sea.id,
        seasonNumber: sea.number,
        arcId: null,
        label: sea.shortLabel,
        shortLabel: sea.shortLabel,
        color: sea.color,
        avgScore: sea.avgScore,
        maxScore: sea.maxScore,
        minScore: sea.minScore,
        ratedCount: sea.ratedCount,
        totalEpisodes: sea.totalEpisodes,
        ratedPoints: sea.ratedPoints || []
      }));

    return {
      effectiveMode,
      items: sourceList,
      ratedItems: sourceList.filter((item) => item.ratedCount > 0),
      hasMultipleSeasons: seasonsList.length > 1,
      hasArcs: rawArcs.length > 0
    };
  }

  /**
   * Renderiza la barra superior de arcos de la temporada actual.
   */
  function renderArcsBar(ctx, stats, series, season) {
    const { el } = ctx;
    if (!el.arcsBar || !el.arcsChips) return;

    const ro = ctx.isReadOnly();
    const arcs = Array.isArray(season?.arcs) ? season.arcs : [];

    if (arcs.length === 0) {
      if (ro) {
        el.arcsBar.hidden = true;
        return;
      }
      el.arcsBar.hidden = false;
      el.arcsChips.innerHTML = '<span class="arcs-empty-hint">Sin arcos definidos en esta temporada</span>';
      if (el.addArcBtn) {
        el.addArcBtn.textContent = '+ Dividir en arcos';
      }
      return;
    }

    el.arcsBar.hidden = false;
    if (el.addArcBtn) {
      el.addArcBtn.textContent = '+ Arco';
    }

    if (ctx.activeArcFilter && !arcs.some((arc) => arc.id === ctx.activeArcFilter)) {
      ctx.activeArcFilter = null;
    }

    el.arcsChips.innerHTML = '';
    const summaryById = new Map((stats?.seasonArcSummaries || []).map((s) => [s.id, s]));

    // Chip "Todos"
    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = `arc-chip arc-chip-all${ctx.activeArcFilter === null ? ' active' : ''}`;
    allChip.textContent = 'Todos';
    allChip.title = 'Ver todos los capítulos de la temporada';
    allChip.addEventListener('click', () => {
      if (ctx.activeArcFilter === null) return;
      ctx.playUiPop();
      ctx.activeArcFilter = null;
      ctx.hoveredPointIndex = -1;
      ctx.renderAll();
    });
    el.arcsChips.appendChild(allChip);

    arcs.forEach((arc) => {
      const summary = summaryById.get(arc.id);
      const isSelected = ctx.activeArcFilter === arc.id;

      const wrap = document.createElement('div');
      wrap.className = `arc-chip${isSelected ? ' active' : ''}`;
      wrap.style.setProperty('--arc-color', arc.color);

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'arc-chip-main';
      mainBtn.title = isSelected ? 'Quitar filtro de este arco' : `Filtrar y destacar ${arc.name}`;

      const dot = document.createElement('span');
      dot.className = 'arc-chip-dot';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'arc-chip-name';
      nameSpan.textContent = arc.name;

      mainBtn.appendChild(dot);
      mainBtn.appendChild(nameSpan);

      if (summary && summary.startEp !== null && summary.endEp !== null) {
        const rangeSpan = document.createElement('span');
        rangeSpan.className = 'arc-chip-meta';
        rangeSpan.textContent = summary.startEp === summary.endEp
          ? `C${summary.startEp}`
          : `C${summary.startEp}–${summary.endEp}`;
        mainBtn.appendChild(rangeSpan);
      }

      if (summary && model.isRated(summary.avgScore)) {
        const avgSpan = document.createElement('span');
        avgSpan.className = 'arc-chip-avg';
        avgSpan.textContent = summary.avgScore.toFixed(2);
        mainBtn.appendChild(avgSpan);
      }

      mainBtn.addEventListener('click', () => {
        ctx.playUiPop();
        ctx.activeArcFilter = isSelected ? null : arc.id;
        ctx.hoveredPointIndex = -1;
        ctx.renderAll();
      });

      wrap.appendChild(mainBtn);

      if (!ro) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'arc-chip-edit edit-only';
        editBtn.textContent = '✎';
        editBtn.title = `Editar arco "${arc.name}"`;
        editBtn.setAttribute('aria-label', `Editar arco ${arc.name}`);
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          ctx.playUiPop();
          openArcModal(ctx, arc);
        });
        wrap.appendChild(editBtn);
      }

      el.arcsChips.appendChild(wrap);
    });
  }

  /**
   * Renderiza la leyenda interactiva de arcos/temporadas debajo del gráfico.
   */
  function renderChartSegmentsLegend(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.chartSegmentsLegend) return;

    const prefs = ctx.chartPrefs || model.DEFAULT_CHART_PREFS;
    if (state.chartScope === 'compare' || !prefs.showSegments || !stats?.scopeRated?.length) {
      el.chartSegmentsLegend.hidden = true;
      el.chartSegmentsLegend.innerHTML = '';
      return;
    }

    const segments = model.buildChartSegments(stats.scopeRated, series, season, state.chartScope);
    const colored = segments.filter((seg) => Boolean(seg.color));
    if (colored.length === 0) {
      el.chartSegmentsLegend.hidden = true;
      el.chartSegmentsLegend.innerHTML = '';
      return;
    }

    // Agrupar segmentos repetidos por clave para mostrar una ficha limpia por cada arco/temporada
    const groupedMap = new Map();
    colored.forEach((seg) => {
      const existing = groupedMap.get(seg.key);
      if (existing) {
        existing.count += seg.count;
        existing.scoreSum += seg.scoreSum;
        existing.avgScore = Math.round((existing.scoreSum / existing.count) * 100) / 100;
      } else {
        groupedMap.set(seg.key, { ...seg });
      }
    });

    const isSeasonScope = state.chartScope === 'season';
    el.chartSegmentsLegend.hidden = false;
    el.chartSegmentsLegend.innerHTML = '';

    const prefix = document.createElement('span');
    prefix.className = 'segments-legend-title';
    prefix.textContent = isSeasonScope ? 'Filtro por arco:' : 'Segmentos:';
    el.chartSegmentsLegend.appendChild(prefix);

    groupedMap.forEach((seg) => {
      const canFilter = isSeasonScope && seg.kind === 'arc';
      const isActive = canFilter && ctx.activeArcFilter === seg.id;
      const isDimmed = canFilter && ctx.activeArcFilter && ctx.activeArcFilter !== seg.id;

      const chip = document.createElement(canFilter ? 'button' : 'span');
      if (canFilter) chip.type = 'button';
      chip.className = `segment-legend-chip${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`;
      chip.style.setProperty('--seg-color', seg.color);

      const dot = document.createElement('i');
      dot.className = 'segment-legend-dot';

      const name = document.createElement('span');
      name.textContent = seg.name;

      const meta = document.createElement('small');
      meta.textContent = `${seg.avgScore.toFixed(2)} · ${seg.count}c`;

      chip.appendChild(dot);
      chip.appendChild(name);
      chip.appendChild(meta);

      if (canFilter) {
        chip.title = isActive ? 'Mostrar todos los arcos' : `Filtrar capítulos y destacar ${seg.name}`;
        chip.addEventListener('click', () => {
          ctx.playUiPop();
          ctx.activeArcFilter = isActive ? null : seg.id;
          ctx.hoveredPointIndex = -1;
          ctx.renderAll();
        });
      }

      el.chartSegmentsLegend.appendChild(chip);
    });
  }

  /**
   * Renderiza la barra de configuración cuando el alcance del gráfico es "Comparar Temps".
   */
  function renderInternalCompareBar(ctx, stats, series, season) {
    const { el, state } = ctx;
    if (!el.internalCompareBar) return;

    if (state.chartScope !== 'compare') {
      el.internalCompareBar.hidden = true;
      return;
    }

    el.internalCompareBar.hidden = false;
    const resolved = resolveInternalCompareItems(stats, series, season, ctx.compareInternalMode);
    ctx.compareInternalMode = resolved.effectiveMode;

    if (el.internalCompareTargetGroup) {
      el.internalCompareTargetGroup.querySelectorAll('[data-internal-compare]').forEach((btn) => {
        const modeVal = btn.dataset.internalCompare;
        const active = modeVal === resolved.effectiveMode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
        if (modeVal === 'arcs') {
          btn.disabled = !resolved.hasArcs;
          btn.title = resolved.hasArcs ? 'Comparar arcos con notas' : 'Crea al menos un arco para comparar arcos';
        } else {
          btn.disabled = false;
        }
      });
    }

    const prefs = ctx.chartPrefs || model.DEFAULT_CHART_PREFS;
    if (el.internalCompareAlignGroup) {
      el.internalCompareAlignGroup.hidden = prefs.chartType === 'bar';
      el.internalCompareAlignGroup.querySelectorAll('[data-internal-align]').forEach((btn) => {
        const active = btn.dataset.internalAlign === ctx.compareInternalAlign;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    if (el.internalCompareChips) {
      el.internalCompareChips.innerHTML = '';
      if (resolved.ratedItems.length === 0) {
        const emptyHint = document.createElement('span');
        emptyHint.className = 'arcs-empty-hint';
        emptyHint.textContent = resolved.effectiveMode === 'arcs'
          ? 'Asigna capítulos puntuados a tus arcos para compararlos aquí.'
          : 'Puntúa capítulos en tus temporadas para compararlas.';
        el.internalCompareChips.appendChild(emptyHint);
      } else {
        resolved.ratedItems.forEach((item) => {
          const isHidden = ctx.hiddenCompareSegments.has(item.id);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `internal-compare-chip${isHidden ? ' is-hidden' : ''}`;
          chip.style.setProperty('--seg-color', item.color);
          chip.title = isHidden ? `Mostrar ${item.label}` : `Ocultar ${item.label}`;

          const dot = document.createElement('i');
          dot.className = 'segment-legend-dot';

          const text = document.createElement('span');
          text.textContent = item.label;

          const avg = document.createElement('small');
          avg.textContent = item.avgScore !== null ? item.avgScore.toFixed(2) : '—';

          chip.appendChild(dot);
          chip.appendChild(text);
          chip.appendChild(avg);

          chip.addEventListener('click', () => {
            ctx.playUiPop();
            if (isHidden) {
              ctx.hiddenCompareSegments.delete(item.id);
            } else {
              const visibleCount = resolved.ratedItems.filter((it) => !ctx.hiddenCompareSegments.has(it.id)).length;
              if (visibleCount <= 1) {
                ctx.showToast('Deja al menos un elemento visible en la comparativa.');
                return;
              }
              ctx.hiddenCompareSegments.add(item.id);
            }
            ctx.internalCompareHover = null;
            ctx.refreshAnalyticsAndVisuals();
          });

          el.internalCompareChips.appendChild(chip);
        });
      }
    }

    if (el.internalOpenGlobalCompareBtn) {
      el.internalOpenGlobalCompareBtn.disabled = resolved.ratedItems.length === 0;
    }
  }

  /**
   * Abre el modal para crear o editar un arco en la temporada actual.
   */
  function openArcModal(ctx, arcToEdit = null) {
    if (ctx.isReadOnly()) return;
    const { el } = ctx;
    const { season } = ctx.getActiveContext();
    const isEdit = Boolean(arcToEdit);

    ctx.editingArcId = isEdit ? arcToEdit.id : null;
    if (el.arcError) el.arcError.hidden = true;

    if (el.arcModalTitle) {
      el.arcModalTitle.textContent = isEdit ? `✏️ Editar Arco` : '🎨 Nuevo Arco';
    }
    if (el.arcDeleteBtn) {
      el.arcDeleteBtn.hidden = !isEdit;
    }

    const usedColors = new Set((season.arcs || []).map((a) => a.color));
    const fallbackColor = model.SEGMENT_PALETTE.find((c) => !usedColors.has(c))
      || model.SEGMENT_PALETTE[(season.arcs || []).length % model.SEGMENT_PALETTE.length];
    ctx.arcModalSelectedColor = isEdit ? arcToEdit.color : fallbackColor;

    if (el.arcNameInput) {
      el.arcNameInput.value = isEdit ? arcToEdit.name : '';
    }

    const maxEpNum = season.episodes.length > 0
      ? Math.max(...season.episodes.map((ep) => ep.number))
      : 1;

    if (isEdit) {
      const range = model.getArcEpisodeRange(season, arcToEdit.id);
      el.arcStartEp.value = range.startEp !== null ? String(range.startEp) : '';
      el.arcEndEp.value = range.endEp !== null ? String(range.endEp) : '';
      if (el.arcRangeHint) {
        el.arcRangeHint.textContent = range.count > 0
          ? `Actualmente tiene ${range.count} ${range.count === 1 ? 'capítulo' : 'capítulos'} asignados.`
          : 'Este arco aún no tiene capítulos asignados.';
      }
    } else {
      const unassigned = season.episodes.filter((ep) => !ep.arcId);
      const firstFree = unassigned.length > 0 ? unassigned[0].number : 1;
      el.arcStartEp.value = season.episodes.length > 0 ? String(firstFree) : '';
      el.arcEndEp.value = season.episodes.length > 0 ? String(maxEpNum) : '';
      if (el.arcRangeHint) {
        el.arcRangeHint.textContent = 'También puedes ajustar capítulos individualmente en la lista inferior.';
      }
    }

    const refreshPalette = (nextHex) => {
      ctx.arcModalSelectedColor = model.sanitizeHexColor(nextHex) || model.SEGMENT_PALETTE[0];
      renderColorPalette(el.arcColorPalette, el.arcColorCustom, ctx.arcModalSelectedColor, refreshPalette);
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
    const seaIdx = Math.max(0, series.seasons.findIndex((s) => s.id === season.id));

    if (el.seasonModalTitle) {
      el.seasonModalTitle.textContent = `🎨 Editar Temporada ${season.number}`;
    }
    if (el.seasonNameInput) {
      el.seasonNameInput.value = season.name || '';
    }

    ctx.seasonModalSelectedColor = model.sanitizeHexColor(season.color);
    const previewColor = ctx.seasonModalSelectedColor || model.getSeasonColor(season, seaIdx);

    const refreshPalette = (nextHex) => {
      ctx.seasonModalSelectedColor = model.sanitizeHexColor(nextHex);
      const displayHex = ctx.seasonModalSelectedColor || model.getSeasonColor(season, seaIdx);
      renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, displayHex, refreshPalette);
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

    if (el.addArcBtn) {
      el.addArcBtn.addEventListener('click', () => {
        if (ctx.isReadOnly()) return;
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
        renderColorPalette(el.arcColorPalette, null, val, (picked) => {
          ctx.arcModalSelectedColor = picked;
          el.arcColorCustom.value = picked;
          renderColorPalette(el.arcColorPalette, null, picked, () => {});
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

        const { season } = ctx.getActiveContext();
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
          ctx.showToast('Arco actualizado');
        } else {
          if (season.arcs.length >= model.MAX_ARCS_PER_SEASON) {
            if (el.arcError) {
              el.arcError.textContent = `Alcanzaste el máximo de ${model.MAX_ARCS_PER_SEASON} arcos en esta temporada.`;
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
          ctx.showToast(`Arco "${name}" creado`);
        }

        closeArcModal(ctx);
        ctx.saveState();
        ctx.renderAll();
      });
    }

    if (el.arcDeleteBtn) {
      el.arcDeleteBtn.addEventListener('click', () => {
        if (ctx.isReadOnly() || !ctx.editingArcId) return;
        const { season } = ctx.getActiveContext();
        const targetArc = (season.arcs || []).find((a) => a.id === ctx.editingArcId);
        if (!targetArc) return;
        if (!window.confirm(`¿Eliminar el arco "${targetArc.name}"? Los capítulos y sus notas se conservarán.`)) {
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
        ctx.showToast('Arco eliminado');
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
        renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, autoHex, (picked) => {
          ctx.seasonModalSelectedColor = picked;
          if (el.seasonColorCustom) el.seasonColorCustom.value = picked;
          renderColorPalette(el.seasonColorPalette, el.seasonColorCustom, picked, () => {});
        });
        ctx.showToast('Color automático seleccionado');
      });
    }

    if (el.seasonColorCustom) {
      el.seasonColorCustom.addEventListener('input', (e) => {
        const val = model.sanitizeHexColor(e.target.value);
        if (!val) return;
        ctx.seasonModalSelectedColor = val;
        renderColorPalette(el.seasonColorPalette, null, val, (picked) => {
          ctx.seasonModalSelectedColor = picked;
          el.seasonColorCustom.value = picked;
          renderColorPalette(el.seasonColorPalette, null, picked, () => {});
        });
      });
    }

    if (el.seasonForm) {
      el.seasonForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (ctx.isReadOnly()) return;
        const { season } = ctx.getActiveContext();
        season.name = (el.seasonNameInput?.value || '').trim().slice(0, 60);
        season.color = model.sanitizeHexColor(ctx.seasonModalSelectedColor);

        closeSeasonModal(ctx);
        ctx.saveState();
        ctx.renderAll();
        ctx.showToast('Temporada actualizada');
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
        const resolved = resolveInternalCompareItems(stats, series, season, ctx.compareInternalMode);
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
  global.SeriesTracker.arcsUi = {
    resolveInternalCompareItems,
    renderArcsBar,
    renderChartSegmentsLegend,
    renderInternalCompareBar,
    openArcModal,
    closeArcModal,
    openSeasonModal,
    closeSeasonModal,
    bindArcEvents
  };
})(window);
