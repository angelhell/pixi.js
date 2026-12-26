import { formatByteSize, SceneSaveSlotMeta } from '../storage/SceneSlotManager';
import { EditorStore } from './EditorStore';
import { captureSceneThumbnail, generateProceduralSceneThumbnail } from './SceneThumbnail';

export class SaveSlotsModal {
  private searchQuery = '';
  private renamingId: string | null = null;
  private confirmDeleteId: string | null = null;
  private confirmOverwriteId: string | null = null;
  private bannerMessage: { kind: 'info' | 'error'; text: string } | null = null;
  private draftName = '';
  private livePreviewUrl = '';

  constructor(
    private readonly modalHost: HTMLElement,
    private readonly store: EditorStore,
    private readonly onClose: () => void
  ) {}

  open(): void {
    this.store.syncCurrentSceneIntoProject();
    const active = this.store.runtimeScene.exportSnapshot(this.store.services);
    this.draftName = active ? `${active.name}` : 'Saved Scene';
    this.livePreviewUrl = active
      ? captureSceneThumbnail(this.store.services.renderer, active, 320, 180)
      : '';
    this.renamingId = null;
    this.confirmDeleteId = null;
    this.confirmOverwriteId = null;
    this.bannerMessage = null;
    this.render();
    this.modalHost.classList.remove('hidden');
  }

  private render(): void {
    const active = this.store.runtimeScene.exportSnapshot(this.store.services);
    const allSlots = this.store.sceneSlots.listSlots();
    const stats = this.store.sceneSlots.getStorageStats();
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = q
      ? allSlots.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.sceneName.toLowerCase().includes(q) ||
            s.projectionMode.toLowerCase().includes(q)
        )
      : allSlots;

    const quotaPct = Math.min(100, Math.round((stats.totalBytes / Math.max(1, stats.quotaBytes)) * 100));

    this.modalHost.innerHTML = `
      <div class="pf-modal pf-slots-modal" role="dialog" aria-modal="true" aria-labelledby="pf-slots-title">
        <div class="pf-modal-header">
          <div class="flex items-center gap-2.5 min-w-0">
            <span id="pf-slots-title" class="font-semibold text-[13px] text-[var(--pf-text)]">Scene Save Slots</span>
            <span class="pf-slots-meta-text pf-num">${stats.slotCount} slot${stats.slotCount === 1 ? '' : 's'} &middot; ${formatByteSize(stats.totalBytes)}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <input type="file" accept=".json,application/json" class="hidden" data-slots-file />
            <button type="button" class="pf-btn pf-btn-surface !h-[24px]" data-slots-import aria-label="Import scene JSON file">Import JSON</button>
            <button type="button" class="pf-btn pf-btn-surface !h-[24px]" data-slots-close aria-label="Close save slots manager">Close</button>
          </div>
        </div>

        <div class="pf-slots-body">
          ${
            this.bannerMessage
              ? `<div class="pf-slots-banner ${this.bannerMessage.kind === 'error' ? 'error' : 'info'}" role="${
                  this.bannerMessage.kind === 'error' ? 'alert' : 'status'
                }">
                  <span>${escapeHtml(this.bannerMessage.text)}</span>
                  <button type="button" class="pf-icon-btn" data-slots-dismiss-banner aria-label="Dismiss message">&times;</button>
                </div>`
              : ''
          }

          ${
            active
              ? `<div class="pf-slots-capture-card">
                  <div class="pf-slots-preview-wrap">
                    <img src="${escapeAttr(this.livePreviewUrl)}" alt="Preview of ${escapeAttr(active.name)}" class="pf-slots-preview-img" />
                    <span class="pf-slots-proj-tag">${active.projectionMode === 'isometric' ? 'ISO' : '2.5D'}</span>
                  </div>
                  <div class="pf-slots-capture-form">
                    <div class="flex items-center justify-between gap-2">
                      <label for="pf-slot-name-input" class="text-[11px] font-semibold text-[var(--pf-text)]">Save Active Scene Snapshot</label>
                      <span class="text-[10px] text-[var(--pf-text-muted)] pf-num">${active.entities.length} entities &middot; ${active.tileLayer.width}&times;${active.tileLayer.height} tiles</span>
                    </div>
                    <div class="flex items-center gap-2 mt-1.5">
                      <input id="pf-slot-name-input" type="text" class="pf-input !h-[28px]" placeholder="Enter slot name..." value="${escapeAttr(this.draftName)}" data-slots-name />
                      <button type="button" class="pf-btn pf-btn-active !h-[28px] !px-3 shrink-0" data-slots-save-new>Save New Slot</button>
                    </div>
                    <div class="text-[10px] text-[var(--pf-text-muted)] mt-1.5">Stored locally in your browser with full scene JSON, entities, triggers, inventory, quests, and thumbnail preview.</div>
                  </div>
                </div>`
              : ''
          }

          <div class="pf-slots-toolbar">
            <div class="flex-1 min-w-0 max-w-[260px]">
              <input type="search" class="pf-input !h-[26px]" placeholder="Filter slots by name or projection..." value="${escapeAttr(this.searchQuery)}" data-slots-search aria-label="Filter save slots" />
            </div>
            <div class="flex items-center gap-2">
              <span class="text-[10px] text-[var(--pf-text-muted)] pf-num">Storage ${quotaPct}%</span>
              <div class="pf-slots-quota-bar" aria-hidden="true">
                <div class="pf-slots-quota-fill ${quotaPct >= 85 ? 'warn' : ''}" style="width:${quotaPct}%"></div>
              </div>
            </div>
          </div>

          ${
            filtered.length === 0
              ? `<div class="pf-slots-empty">
                  <div class="text-[12px] font-semibold text-[var(--pf-text-dim)]">${
                    allSlots.length === 0 ? 'No saved scene slots yet' : 'No save slots match your filter'
                  }</div>
                  <div class="text-[11px] text-[var(--pf-text-muted)] mt-1">${
                    allSlots.length === 0
                      ? 'Save your active 2.5D scene above or import a scene JSON file to build a library of snapshots.'
                      : 'Try clearing the search query to see all saved slots.'
                  }</div>
                </div>`
              : `<div class="pf-slots-grid" data-slots-grid>
                  ${filtered.map((slot) => this.renderSlotCard(slot, active?.id)).join('')}
                </div>`
          }
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private renderSlotCard(slot: SceneSaveSlotMeta, activeSceneId?: string): string {
    const isRenaming = this.renamingId === slot.id;
    const isConfirmDelete = this.confirmDeleteId === slot.id;
    const isConfirmOverwrite = this.confirmOverwriteId === slot.id;
    const isActiveMatch = activeSceneId === slot.sceneId;
    const savedLabel = formatTimestamp(slot.updatedAt);

    return `
      <article class="pf-slot-card ${isActiveMatch ? 'is-current' : ''}" data-slot-id="${escapeAttr(slot.id)}">
        <div class="pf-slot-thumb-wrap">
          <img src="${escapeAttr(slot.thumbnailDataUrl)}" alt="Thumbnail for ${escapeAttr(slot.name)}" class="pf-slot-thumb" loading="lazy" />
          <span class="pf-slots-proj-tag">${slot.projectionMode === 'isometric' ? 'ISO' : '2.5D'}</span>
          <span class="pf-slot-size-tag pf-num">${formatByteSize(slot.sizeBytes)}</span>
        </div>

        <div class="pf-slot-content">
          ${
            isRenaming
              ? `<div class="flex items-center gap-1 mb-1">
                  <input type="text" class="pf-input !h-[24px]" value="${escapeAttr(slot.name)}" data-slot-rename-input="${escapeAttr(slot.id)}" aria-label="New name for ${escapeAttr(slot.name)}" />
                  <button type="button" class="pf-btn pf-btn-active !h-[24px] !px-2 shrink-0" data-slot-rename-save="${escapeAttr(slot.id)}" aria-label="Save renamed slot">Save</button>
                  <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2 shrink-0" data-slot-rename-cancel aria-label="Cancel rename">Cancel</button>
                </div>`
              : `<div class="pf-slot-title-row">
                  <h3 class="pf-slot-title" title="${escapeAttr(slot.name)}">${escapeHtml(slot.name)}</h3>
                  ${isActiveMatch ? '<span class="pf-slot-current-mark">Current Scene</span>' : ''}
                </div>`
          }

          <div class="pf-slot-sub">
            <span class="truncate" title="${escapeAttr(slot.sceneName)}">${escapeHtml(slot.sceneName)}</span>
            <span class="pf-num shrink-0">${slot.entityCount} ent &middot; ${slot.tileCols}&times;${slot.tileRows}</span>
          </div>
          <div class="pf-slot-time pf-num">Updated ${escapeHtml(savedLabel)}</div>

          <div class="pf-slot-actions">
            ${
              isConfirmDelete
                ? `<span class="text-[10px] text-red-300 mr-auto">Delete slot?</span>
                   <button type="button" class="pf-btn pf-btn-stop !h-[24px] !px-2" data-slot-delete-confirm="${escapeAttr(slot.id)}" aria-label="Confirm delete ${escapeAttr(slot.name)}">Confirm</button>
                   <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2" data-slot-cancel-confirm>Cancel</button>`
                : isConfirmOverwrite
                ? `<span class="text-[10px] text-amber-200 mr-auto">Replace with active scene?</span>
                   <button type="button" class="pf-btn pf-btn-active !h-[24px] !px-2" data-slot-overwrite-confirm="${escapeAttr(slot.id)}" aria-label="Confirm overwrite ${escapeAttr(slot.name)}">Replace</button>
                   <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2" data-slot-cancel-confirm>Cancel</button>`
                : `<button type="button" class="pf-btn pf-btn-active !h-[24px] !px-2.5" data-slot-load="${escapeAttr(slot.id)}" aria-label="Load slot ${escapeAttr(slot.name)}">Load</button>
                   <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2" data-slot-overwrite="${escapeAttr(slot.id)}" aria-label="Overwrite slot ${escapeAttr(slot.name)}">Overwrite</button>
                   <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2" data-slot-rename="${escapeAttr(slot.id)}" aria-label="Rename slot ${escapeAttr(slot.name)}">Rename</button>
                   <button type="button" class="pf-btn pf-btn-surface !h-[24px] !px-2" data-slot-export="${escapeAttr(slot.id)}" aria-label="Export JSON for ${escapeAttr(slot.name)}">JSON</button>
                   <button type="button" class="pf-btn !h-[24px] !px-2 ml-auto text-red-400 hover:!bg-red-500/15" data-slot-delete="${escapeAttr(slot.id)}" aria-label="Delete slot ${escapeAttr(slot.name)}">Delete</button>`
            }
          </div>
        </div>
      </article>
    `;
  }

  private bindEvents(): void {
    this.modalHost.querySelector('[data-slots-close]')?.addEventListener('click', () => this.onClose());
    this.modalHost.querySelector('[data-slots-dismiss-banner]')?.addEventListener('click', () => {
      this.bannerMessage = null;
      this.render();
    });

    const nameInput = this.modalHost.querySelector<HTMLInputElement>('[data-slots-name]');
    nameInput?.addEventListener('input', () => {
      this.draftName = nameInput.value;
    });
    nameInput?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        this.saveCurrentAsNewSlot();
      }
    });

    this.modalHost.querySelector('[data-slots-save-new]')?.addEventListener('click', () => {
      this.saveCurrentAsNewSlot();
    });

    const searchInput = this.modalHost.querySelector<HTMLInputElement>('[data-slots-search]');
    searchInput?.addEventListener('input', () => {
      const caret = searchInput.selectionStart ?? searchInput.value.length;
      this.searchQuery = searchInput.value;
      this.render();
      const restored = this.modalHost.querySelector<HTMLInputElement>('[data-slots-search]');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(caret, caret);
      }
    });

    const fileInput = this.modalHost.querySelector<HTMLInputElement>('[data-slots-file]');
    this.modalHost.querySelector('[data-slots-import]')?.addEventListener('click', () => {
      fileInput?.click();
    });
    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const fallbackName = file.name.replace(/\.json$/i, '').replace(/\.scene$/i, '');
        const imported = this.store.sceneSlots.importSlotJSON(
          text,
          (sc) => generateProceduralSceneThumbnail(sc, 320, 180),
          fallbackName || undefined
        );
        this.bannerMessage = { kind: 'info', text: `Imported "${imported.meta.name}" into local save slots.` };
      } catch (err) {
        this.bannerMessage = {
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to import JSON file.',
        };
      }
      this.render();
    });

    this.modalHost.querySelectorAll('[data-slot-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-load') ?? '';
        const rec = this.store.sceneSlots.loadSlot(id);
        if (!rec) {
          this.bannerMessage = { kind: 'error', text: 'Could not read save slot data from local storage.' };
          this.render();
          return;
        }
        this.store.loadSerializedScene(rec.scene, rec.meta.name);
        this.onClose();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-overwrite]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.confirmOverwriteId = btn.getAttribute('data-slot-overwrite');
        this.confirmDeleteId = null;
        this.renamingId = null;
        this.render();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-overwrite-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-overwrite-confirm') ?? '';
        this.overwriteSlotWithCurrent(id);
      });
    });

    this.modalHost.querySelectorAll('[data-slot-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-rename');
        this.renamingId = id;
        this.confirmDeleteId = null;
        this.confirmOverwriteId = null;
        this.render();
        const input = this.modalHost.querySelector<HTMLInputElement>(`[data-slot-rename-input="${id}"]`);
        input?.focus();
        input?.select();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-rename-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.renamingId = null;
        this.render();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-rename-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-rename-save') ?? '';
        this.commitRename(id);
      });
    });

    this.modalHost.querySelectorAll<HTMLInputElement>('[data-slot-rename-input]').forEach((input) => {
      input.addEventListener('keydown', (ev) => {
        const id = input.getAttribute('data-slot-rename-input') ?? '';
        if (ev.key === 'Enter') {
          ev.preventDefault();
          this.commitRename(id);
        } else if (ev.key === 'Escape') {
          this.renamingId = null;
          this.render();
        }
      });
    });

    this.modalHost.querySelectorAll('[data-slot-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-export') ?? '';
        const rec = this.store.sceneSlots.loadSlot(id);
        const json = this.store.sceneSlots.exportSlotJSON(id);
        if (!rec || !json) {
          this.bannerMessage = { kind: 'error', text: 'Failed to export save slot JSON.' };
          this.render();
          return;
        }
        const safeName = rec.meta.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '_').replace(/^_|_$/g, '') || 'scene_slot';
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}.scene.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.bannerMessage = { kind: 'info', text: `Exported "${rec.meta.name}" as JSON.` };
        this.render();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.confirmDeleteId = btn.getAttribute('data-slot-delete');
        this.confirmOverwriteId = null;
        this.renamingId = null;
        this.render();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-delete-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-slot-delete-confirm') ?? '';
        const meta = this.store.sceneSlots.listSlots().find((s) => s.id === id);
        this.store.sceneSlots.deleteSlot(id);
        this.confirmDeleteId = null;
        this.bannerMessage = {
          kind: 'info',
          text: meta ? `Deleted slot "${meta.name}".` : 'Deleted save slot.',
        };
        this.render();
      });
    });

    this.modalHost.querySelectorAll('[data-slot-cancel-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.confirmDeleteId = null;
        this.confirmOverwriteId = null;
        this.render();
      });
    });
  }

  private saveCurrentAsNewSlot(): void {
    const trimmed = this.draftName.trim();
    if (!trimmed) {
      this.bannerMessage = { kind: 'error', text: 'Please enter a name for the save slot.' };
      this.render();
      this.modalHost.querySelector<HTMLInputElement>('[data-slots-name]')?.focus();
      return;
    }

    const active = this.store.runtimeScene.exportSnapshot(this.store.services);
    if (!active) {
      this.bannerMessage = { kind: 'error', text: 'No active scene available to save.' };
      this.render();
      return;
    }

    try {
      const thumb = captureSceneThumbnail(this.store.services.renderer, active, 320, 180);
      this.livePreviewUrl = thumb;
      const saved = this.store.sceneSlots.saveSlot(trimmed, active, thumb);
      this.bannerMessage = { kind: 'info', text: `Saved "${saved.meta.name}" to local storage.` };
      this.store.setStatusMessage(`Saved slot: ${saved.meta.name}`);
      this.store.console.push('info', 'SaveSlots', `Saved slot "${saved.meta.name}" (${formatByteSize(saved.meta.sizeBytes)})`);
    } catch (err) {
      this.bannerMessage = {
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save scene slot.',
      };
    }
    this.render();
  }

  private overwriteSlotWithCurrent(id: string): void {
    const active = this.store.runtimeScene.exportSnapshot(this.store.services);
    if (!active) return;

    try {
      const thumb = captureSceneThumbnail(this.store.services.renderer, active, 320, 180);
      this.livePreviewUrl = thumb;
      const updated = this.store.sceneSlots.overwriteSlot(id, active, thumb);
      this.confirmOverwriteId = null;
      if (updated) {
        this.bannerMessage = { kind: 'info', text: `Overwrote "${updated.meta.name}" with the active scene.` };
        this.store.setStatusMessage(`Updated slot: ${updated.meta.name}`);
      }
    } catch (err) {
      this.bannerMessage = {
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to overwrite save slot.',
      };
    }
    this.render();
  }

  private commitRename(id: string): void {
    const input = this.modalHost.querySelector<HTMLInputElement>(`[data-slot-rename-input="${id}"]`);
    const nextName = input?.value.trim() ?? '';
    if (!nextName) {
      this.bannerMessage = { kind: 'error', text: 'Slot name cannot be empty.' };
      this.render();
      return;
    }
    const updated = this.store.sceneSlots.renameSlot(id, nextName);
    this.renamingId = null;
    if (updated) {
      this.bannerMessage = { kind: 'info', text: `Renamed slot to "${updated.name}".` };
    }
    this.render();
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
