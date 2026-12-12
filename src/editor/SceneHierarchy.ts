import { Entity } from '../entities/Entity';
import { LightEmitterComponent, TransformComponent } from '../entities/components';
import { RenderLayerId } from '../rendering/RenderLayers';
import { serializeEntity } from '../world/SceneSerializer';
import { EditorStore, EntityTemplateKind } from './EditorStore';
import { ICONS } from './icons';

export class SceneHierarchy {
  private root: HTMLElement | null = null;
  private searchQuery = '';
  private collapsedFolders = new Set<string>();
  private renamingId: number | null = null;
  private draggedEntityId: number | null = null;
  private createMenuOpen = false;
  private unsub: (() => void) | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.root = parent;
    this.unsub = this.store.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.root = null;
  }

  private render(): void {
    if (!this.root) return;
    const entities = this.store.services.entities.getAll();
    const selectedId = this.store.getSelectedEntityId();
    const q = this.searchQuery.trim().toLowerCase();

    const grouped = new Map<string, Entity[]>();
    for (const ent of entities) {
      if (q && !ent.name.toLowerCase().includes(q) && !ent.tag.toLowerCase().includes(q)) {
        continue;
      }
      const folder = ent.folder || 'Scene';
      const list = grouped.get(folder) ?? [];
      list.push(ent);
      grouped.set(folder, list);
    }

    const layers: Array<{ id: RenderLayerId; label: string }> = [
      { id: 'skybox', label: 'Skybox' },
      { id: 'parallaxFar', label: 'Parallax Far' },
      { id: 'parallaxMid', label: 'Parallax Mid' },
      { id: 'ground', label: 'Ground Tiles' },
      { id: 'shadows', label: 'Shadows' },
      { id: 'world25D', label: 'World 2.5D' },
      { id: 'foreground', label: 'Foreground' },
      { id: 'lighting', label: 'Lighting' },
    ];

    const isolated = this.store.getIsolatedLayer();

    this.root.innerHTML = `
      <div class="pf-panel-header">
        <span>Scene Hierarchy</span>
        <div class="relative flex items-center gap-1">
          <button class="pf-icon-btn" data-sh-add title="Create Entity">${ICONS.plus}</button>
          ${
            this.createMenuOpen
              ? `<div class="pf-dropdown-menu !left-auto !right-0 !top-[24px]">
                  ${this.createMenuItem('sprite', 'Sprite Prop')}
                  ${this.createMenuItem('light', 'Point Lantern Light')}
                  ${this.createMenuItem('shrine', 'Interactive Shrine')}
                  ${this.createMenuItem('tree', 'Elder Tree')}
                  ${this.createMenuItem('pillar', 'Stone Pillar')}
                  ${this.createMenuItem('collider', 'Collider Zone')}
                  ${this.createMenuItem('empty', 'Empty Node')}
                </div>`
              : ''
          }
        </div>
      </div>

      <div class="p-2 border-b border-[var(--pf-border)]">
        <input class="pf-input" type="text" placeholder="Search entities or tags..." value="${escapeAttr(this.searchQuery)}" data-sh-search />
      </div>

      <div class="pf-panel-body space-y-1">
        ${
          grouped.size === 0
            ? '<div class="text-[var(--pf-text-muted)] text-[11px] px-2 py-3">No matching scene objects.</div>'
            : Array.from(grouped.entries())
                .map(([folder, list]) => {
                  const collapsed = this.collapsedFolders.has(folder);
                  return `
                    <div class="mb-1" data-folder-drop="${escapeAttr(folder)}">
                      <div class="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-[var(--pf-text-dim)] hover:bg-[var(--pf-hover)] rounded cursor-pointer" data-folder-toggle="${escapeAttr(folder)}">
                        <div class="flex items-center gap-1.5">
                          ${collapsed ? ICONS.chevronRight : ICONS.chevronDown}
                          ${ICONS.folder}
                          <span>${escapeHtml(folder)}</span>
                        </div>
                        <span class="pf-num text-[10px] text-[var(--pf-text-muted)]">${list.length}</span>
                      </div>
                      ${
                        collapsed
                          ? ''
                          : `<div class="pl-2 space-y-0.5 mt-0.5">
                              ${list.map((ent) => this.renderEntityRow(ent, selectedId === ent.id)).join('')}
                            </div>`
                      }
                    </div>
                  `;
                })
                .join('')
        }
      </div>

      <div class="border-t border-[var(--pf-border)] bg-[var(--pf-shell)] max-h-[168px] overflow-y-auto">
        <div class="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">
          <span>Render Layers</span>
          ${
            isolated
              ? `<button class="text-[10px] text-blue-400 hover:underline" data-clear-isolate>Show All</button>`
              : ''
          }
        </div>
        <div class="px-1.5 pb-1.5 space-y-0.5">
          ${layers
            .map((layer) => {
              const r = this.store.services.renderer;
              const vis = r.hasLayer(layer.id) ? r.getLayer(layer.id).visible : true;
              const isIso = isolated === layer.id;
              return `
                <div class="flex items-center justify-between px-1.5 py-0.5 rounded text-[11px] hover:bg-[var(--pf-hover)] ${
                  isIso ? 'bg-[var(--pf-accent-muted)] text-blue-300' : 'text-[var(--pf-text-dim)]'
                }">
                  <button class="text-left flex-1 truncate" data-layer-isolate="${layer.id}" title="Click to isolate layer">${layer.label}</button>
                  <button class="pf-icon-btn" data-layer-vis="${layer.id}" title="Toggle layer visibility">
                    ${vis ? ICONS.eye : ICONS.eyeOff}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    const searchInput = this.root.querySelector<HTMLInputElement>('[data-sh-search]');
    searchInput?.addEventListener('input', () => {
      this.searchQuery = searchInput.value;
      const caret = searchInput.selectionStart ?? this.searchQuery.length;
      this.render();
      const refreshed = this.root?.querySelector<HTMLInputElement>('[data-sh-search]');
      refreshed?.focus();
      refreshed?.setSelectionRange(caret, caret);
    });

    this.root.querySelector('[data-sh-add]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.createMenuOpen = !this.createMenuOpen;
      this.render();
    });

    this.root.querySelectorAll('[data-create-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.getAttribute('data-create-kind') as EntityTemplateKind;
        this.createMenuOpen = false;
        const cam = this.store.services.world.camera;
        const pos =
          this.store.services.world.getProjectionMode() === 'isometric'
            ? this.store.services.world.coordinates.isoToWorld(cam.x, cam.y)
            : { x: cam.x, y: cam.y };
        this.store.createEntityFromTemplate(kind, pos.x, pos.y);
      });
    });

    this.root.querySelectorAll('[data-folder-toggle]').forEach((el) => {
      el.addEventListener('click', () => {
        const name = el.getAttribute('data-folder-toggle') ?? '';
        if (this.collapsedFolders.has(name)) this.collapsedFolders.delete(name);
        else this.collapsedFolders.add(name);
        this.render();
      });
    });

    // Folder drag-drop reparenting
    this.root.querySelectorAll<HTMLElement>('[data-folder-drop]').forEach((folderEl) => {
      folderEl.addEventListener('dragover', (ev) => ev.preventDefault());
      folderEl.addEventListener('drop', (ev) => {
        ev.preventDefault();
        const targetFolder = folderEl.getAttribute('data-folder-drop');
        if (!targetFolder || this.draggedEntityId === null) return;
        const ent = this.store.services.entities.getEntity(this.draggedEntityId);
        if (ent && ent.folder !== targetFolder) {
          const before = serializeEntity(ent);
          this.store.commitEntitySnapshotChange(ent.id, `Move ${ent.name} to ${targetFolder}`, before, (e) => {
            e.folder = targetFolder;
          });
        }
        this.draggedEntityId = null;
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-ent-row]').forEach((row) => {
      const id = Number(row.getAttribute('data-ent-row'));
      row.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('button, input')) return;
        this.store.selectEntity(id);
      });
      row.addEventListener('dblclick', () => {
        this.renamingId = id;
        this.render();
        const input = this.root?.querySelector<HTMLInputElement>('[data-rename-input]');
        input?.focus();
        input?.select();
      });
      row.addEventListener('dragstart', () => {
        this.draggedEntityId = id;
      });
      row.addEventListener('dragover', (ev) => ev.preventDefault());
      row.addEventListener('drop', (ev) => {
        ev.preventDefault();
        if (this.draggedEntityId !== null && this.draggedEntityId !== id) {
          const dragged = this.store.services.entities.getEntity(this.draggedEntityId);
          const target = this.store.services.entities.getEntity(id);
          if (dragged && target) {
            const before = serializeEntity(dragged);
            this.store.commitEntitySnapshotChange(dragged.id, `Parent ${dragged.name}`, before, (e) => {
              e.parentId = target.id;
              e.folder = target.folder;
            });
          }
        }
        this.draggedEntityId = null;
      });
    });

    const renameInput = this.root.querySelector<HTMLInputElement>('[data-rename-input]');
    if (renameInput && this.renamingId !== null) {
      const targetId = this.renamingId;
      const commitRename = (): void => {
        const nextName = renameInput.value.trim();
        this.renamingId = null;
        const ent = this.store.services.entities.getEntity(targetId);
        if (ent && nextName && nextName !== ent.name) {
          const before = serializeEntity(ent);
          this.store.commitEntitySnapshotChange(targetId, `Rename ${ent.name}`, before, (e) => {
            e.name = nextName;
          });
        } else {
          this.render();
        }
      };
      renameInput.addEventListener('blur', commitRename);
      renameInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') commitRename();
        if (ev.key === 'Escape') {
          this.renamingId = null;
          this.render();
        }
      });
    }

    this.root.querySelectorAll('[data-ent-vis]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-ent-vis'));
        const ent = this.store.services.entities.getEntity(id);
        if (!ent) return;
        const before = serializeEntity(ent);
        this.store.commitEntitySnapshotChange(id, `Toggle Visibility (${ent.name})`, before, (target) => {
          target.visible = !target.visible;
        });
      });
    });

    this.root.querySelectorAll('[data-ent-lock]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-ent-lock'));
        const ent = this.store.services.entities.getEntity(id);
        if (!ent) return;
        const before = serializeEntity(ent);
        this.store.commitEntitySnapshotChange(id, `Toggle Lock (${ent.name})`, before, (target) => {
          target.locked = !target.locked;
        });
      });
    });

    this.root.querySelectorAll('[data-ent-dup]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-ent-dup'));
        this.store.duplicateEntity(id);
      });
    });

    this.root.querySelectorAll('[data-ent-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-ent-del'));
        this.store.deleteEntity(id);
      });
    });

    this.root.querySelectorAll('[data-layer-vis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-layer-vis') as RenderLayerId;
        const layer = this.store.services.renderer.getLayer(id);
        layer.visible = !layer.visible;
        this.render();
      });
    });

    this.root.querySelectorAll('[data-layer-isolate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-layer-isolate') as RenderLayerId;
        this.store.setIsolatedLayer(this.store.getIsolatedLayer() === id ? null : id);
      });
    });

    this.root.querySelector('[data-clear-isolate]')?.addEventListener('click', () => {
      this.store.setIsolatedLayer(null);
    });
  }

  private renderEntityRow(ent: Entity, selected: boolean): string {
    const hasLight = ent.hasComponent('lightEmitter');
    const icon = hasLight ? ICONS.light : ICONS.entity;
    const isRenaming = this.renamingId === ent.id;
    const tr = ent.getComponent<TransformComponent>('transform');
    const light = ent.getComponent<LightEmitterComponent>('lightEmitter');
    const indent = ent.parentId ? 'pl-4' : '';

    return `
      <div class="pf-tree-row group ${selected ? 'selected' : ''} ${indent}" draggable="true" data-ent-row="${ent.id}" title="${
      tr ? `x:${tr.x.toFixed(0)} y:${tr.y.toFixed(0)}` : ent.tag
    }">
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          <span class="${light ? 'text-amber-400' : 'text-blue-400'} shrink-0">${icon}</span>
          ${
            isRenaming
              ? `<input class="pf-input !h-[19px]" type="text" value="${escapeAttr(ent.name)}" data-rename-input />`
              : `<span class="truncate ${!ent.visible ? 'opacity-45 line-through' : ''}">${escapeHtml(ent.name)}</span>`
          }
        </div>
        <div class="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100">
          <button class="pf-icon-btn" data-ent-dup="${ent.id}" title="Duplicate">${ICONS.duplicate}</button>
          <button class="pf-icon-btn" data-ent-lock="${ent.id}" title="${ent.locked ? 'Unlock' : 'Lock'}">${
      ent.locked ? ICONS.lock : ICONS.unlock
    }</button>
          <button class="pf-icon-btn" data-ent-vis="${ent.id}" title="${ent.visible ? 'Hide' : 'Show'}">${
      ent.visible ? ICONS.eye : ICONS.eyeOff
    }</button>
          <button class="pf-icon-btn hover:!text-red-400" data-ent-del="${ent.id}" title="Delete">${ICONS.trash}</button>
        </div>
      </div>
    `;
  }

  private createMenuItem(kind: EntityTemplateKind, label: string): string {
    return `<button class="pf-dropdown-item" data-create-kind="${kind}">${label}</button>`;
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
