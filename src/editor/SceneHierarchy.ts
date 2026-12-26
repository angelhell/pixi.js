import { Entity } from '../entities/Entity';
import {
  LightEmitterComponent,
  NpcAgentComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../entities/components';
import { RenderLayerId } from '../rendering/RenderLayers';
import { serializeEntity } from '../world/SceneSerializer';
import { EditorStore, EntityTemplateKind } from './EditorStore';
import { ICONS } from './icons';

export class SceneHierarchy {
  private root: HTMLElement | null = null;
  private searchQuery = '';
  private collapsedFolders = new Set<string>();
  private collapsedEntities = new Set<number>();
  private renamingId: number | null = null;
  private draggedEntityId: number | null = null;
  private createMenuOpen = false;
  private contextMenu: { entityId: number; x: number; y: number } | null = null;
  private unsub: (() => void) | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.root = parent;
    this.unsub = this.store.subscribe(() => this.render());
    document.addEventListener('click', this.handleDocClick);
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    document.removeEventListener('click', this.handleDocClick);
    this.root = null;
  }

  startRenameSelected(): void {
    const id = this.store.getSelectedEntityId();
    if (id === null) return;
    this.renamingId = id;
    this.render();
    const input = this.root?.querySelector<HTMLInputElement>('[data-rename-input]');
    input?.focus();
    input?.select();
  }

  private handleDocClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target?.closest('[data-sh-ctx]') && !target?.closest('[data-sh-add]')) {
      if (this.contextMenu || this.createMenuOpen) {
        this.contextMenu = null;
        this.createMenuOpen = false;
        this.render();
      }
    }
  };

  private render(): void {
    if (!this.root) return;
    const entities = this.store.services.entities.getAll();
    const selectedId = this.store.getSelectedEntityId();
    const q = this.searchQuery.trim().toLowerCase();

    const entityMap = new Map<number, Entity>();
    for (const ent of entities) entityMap.set(ent.id, ent);

    // Group root entities by folder when not filtering
    const rootGrouped = new Map<string, Entity[]>();
    const filteredList: Entity[] = [];

    for (const ent of entities) {
      if (q) {
        if (ent.name.toLowerCase().includes(q) || ent.tag.toLowerCase().includes(q)) {
          filteredList.push(ent);
        }
        continue;
      }
      const hasValidParent = ent.parentId !== null && entityMap.has(ent.parentId);
      if (!hasValidParent) {
        const folder = ent.folder || 'Scene';
        const list = rootGrouped.get(folder) ?? [];
        list.push(ent);
        rootGrouped.set(folder, list);
      }
    }

    const layers: Array<{ id: RenderLayerId; label: string }> = [
      { id: 'skybox', label: 'Skybox' },
      { id: 'parallaxFar', label: 'Parallax Far' },
      { id: 'parallaxMid', label: 'Parallax Mid' },
      { id: 'ground', label: 'Ground Tiles' },
      { id: 'decals', label: 'Decals / Water' },
      { id: 'shadows', label: 'Shadows' },
      { id: 'world25D', label: 'World 2.5D' },
      { id: 'foreground', label: 'Foreground' },
      { id: 'lighting', label: 'Lighting' },
    ];

    const isolated = this.store.getIsolatedLayer();
    const ctxEntity = this.contextMenu ? entityMap.get(this.contextMenu.entityId) : undefined;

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
                  ${this.createMenuItem('emitter', 'Particle FX Emitter')}
                  ${this.createMenuItem('trigger', 'Trigger Volume')}
                  ${this.createMenuItem('portal', 'Portal Teleporter')}
                  ${this.createMenuItem('door', 'Interactive Door')}
                  ${this.createMenuItem('item', 'Pickup Item')}
                  ${this.createMenuItem('npc', 'NPC Character')}
                  ${this.createMenuItem('enemy', 'Enemy AI Guard')}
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
          q
            ? filteredList.length === 0
              ? '<div class="text-[var(--pf-text-muted)] text-[11px] px-2 py-3">No matching scene objects.</div>'
              : filteredList.map((ent) => this.renderEntityRow(ent, selectedId === ent.id, 0, false)).join('')
            : rootGrouped.size === 0
            ? '<div class="text-[var(--pf-text-muted)] text-[11px] px-2 py-3">Empty scene. Click + to add entities.</div>'
            : Array.from(rootGrouped.entries())
                .map(([folder, list]) => {
                  const collapsed = this.collapsedFolders.has(folder);
                  const totalInFolder = countSubtreeSize(list, (id) => this.store.services.entities.getChildren(id));
                  return `
                    <div class="mb-1" data-folder-drop="${escapeAttr(folder)}">
                      <div class="flex items-center justify-between px-1.5 py-1 text-[11px] font-semibold text-[var(--pf-text-dim)] hover:bg-[var(--pf-hover)] rounded cursor-pointer" data-folder-toggle="${escapeAttr(folder)}">
                        <div class="flex items-center gap-1.5">
                          ${collapsed ? ICONS.chevronRight : ICONS.chevronDown}
                          ${ICONS.folder}
                          <span>${escapeHtml(folder)}</span>
                        </div>
                        <span class="pf-num text-[10px] text-[var(--pf-text-muted)]">${totalInFolder}</span>
                      </div>
                      ${
                        collapsed
                          ? ''
                          : `<div class="pl-1 space-y-0.5 mt-0.5">
                              ${list.map((ent) => this.renderEntityTree(ent, selectedId, 0)).join('')}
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

      ${
        ctxEntity && this.contextMenu
          ? `<div class="pf-context-menu" style="left:${this.contextMenu.x}px; top:${this.contextMenu.y}px" data-sh-ctx>
               <button class="pf-dropdown-item" data-ctx-act="focus"><span>Focus Camera</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">F</span></button>
               <button class="pf-dropdown-item" data-ctx-act="rename"><span>Rename</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">F2</span></button>
               <button class="pf-dropdown-item" data-ctx-act="dup"><span>Duplicate</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">Ctrl+D</span></button>
               ${
                 ctxEntity.parentId !== null
                   ? `<button class="pf-dropdown-item" data-ctx-act="unparent"><span>Unparent to Root</span></button>`
                   : ''
               }
               <div class="pf-dropdown-sep"></div>
               <button class="pf-dropdown-item" data-ctx-act="lock"><span>${ctxEntity.locked ? 'Unlock' : 'Lock'}</span></button>
               <button class="pf-dropdown-item" data-ctx-act="vis"><span>${ctxEntity.visible ? 'Hide' : 'Show'}</span></button>
               <div class="pf-dropdown-sep"></div>
               <button class="pf-dropdown-item !text-red-400" data-ctx-act="del"><span>Delete</span><span class="font-mono text-[10px]">Del</span></button>
             </div>`
          : ''
      }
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

    this.root.querySelectorAll('[data-ent-collapse]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute('data-ent-collapse'));
        if (this.collapsedEntities.has(id)) this.collapsedEntities.delete(id);
        else this.collapsedEntities.add(id);
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-folder-drop]').forEach((folderEl) => {
      folderEl.addEventListener('dragover', (ev) => ev.preventDefault());
      folderEl.addEventListener('drop', (ev) => {
        ev.preventDefault();
        const targetFolder = folderEl.getAttribute('data-folder-drop');
        if (!targetFolder || this.draggedEntityId === null) return;
        const ent = this.store.services.entities.getEntity(this.draggedEntityId);
        if (ent && (ent.folder !== targetFolder || ent.parentId !== null)) {
          const before = serializeEntity(ent);
          const wt = this.store.services.entities.getWorldTransform(ent);
          this.store.commitEntitySnapshotChange(ent.id, `Move ${ent.name} to ${targetFolder}`, before, (e) => {
            e.parentId = null;
            e.folder = targetFolder;
            const tr = e.getComponent<TransformComponent>('transform');
            if (tr) {
              tr.x = wt.x;
              tr.y = wt.y;
              tr.z = wt.z;
            }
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
      row.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.store.selectEntity(id);
        this.contextMenu = {
          entityId: id,
          x: Math.min(ev.clientX, window.innerWidth - 196),
          y: Math.min(ev.clientY, window.innerHeight - 220),
        };
        this.render();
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
        ev.stopPropagation();
        if (this.draggedEntityId !== null && this.draggedEntityId !== id) {
          const dragged = this.store.services.entities.getEntity(this.draggedEntityId);
          const target = this.store.services.entities.getEntity(id);
          if (
            dragged &&
            target &&
            !this.store.services.entities.isDescendantOf(target.id, dragged.id)
          ) {
            const before = serializeEntity(dragged);
            const childWorld = this.store.services.entities.getWorldTransform(dragged);
            const parentWorld = this.store.services.entities.getWorldTransform(target);
            this.store.commitEntitySnapshotChange(dragged.id, `Parent ${dragged.name}`, before, (e) => {
              e.parentId = target.id;
              e.folder = target.folder;
              const tr = e.getComponent<TransformComponent>('transform');
              if (tr) {
                tr.x = Number((childWorld.x - parentWorld.x).toFixed(2));
                tr.y = Number((childWorld.y - parentWorld.y).toFixed(2));
                tr.z = Number((childWorld.z - parentWorld.z).toFixed(2));
              }
            });
          }
        }
        this.draggedEntityId = null;
      });
    });

    this.root.querySelectorAll('[data-ctx-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-ctx-act');
        const id = this.contextMenu?.entityId ?? null;
        this.contextMenu = null;
        if (id === null) return;
        const ent = this.store.services.entities.getEntity(id);
        if (!ent) return;

        if (act === 'focus') {
          this.store.focusSelectedEntity();
        } else if (act === 'rename') {
          this.renamingId = id;
          this.render();
          const input = this.root?.querySelector<HTMLInputElement>('[data-rename-input]');
          input?.focus();
          input?.select();
          return;
        } else if (act === 'dup') {
          this.store.duplicateEntity(id);
        } else if (act === 'unparent') {
          const before = serializeEntity(ent);
          const wt = this.store.services.entities.getWorldTransform(ent);
          this.store.commitEntitySnapshotChange(id, `Unparent ${ent.name}`, before, (t) => {
            t.parentId = null;
            const tr = t.getComponent<TransformComponent>('transform');
            if (tr) {
              tr.x = wt.x;
              tr.y = wt.y;
              tr.z = wt.z;
            }
          });
        } else if (act === 'lock') {
          const before = serializeEntity(ent);
          this.store.commitEntitySnapshotChange(id, `Toggle Lock`, before, (t) => {
            t.locked = !t.locked;
          });
        } else if (act === 'vis') {
          const before = serializeEntity(ent);
          this.store.commitEntitySnapshotChange(id, `Toggle Visibility`, before, (t) => {
            t.visible = !t.visible;
          });
        } else if (act === 'del') {
          this.store.deleteEntity(id);
        }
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

  private renderEntityTree(ent: Entity, selectedId: number | null, depth: number): string {
    const children = this.store.services.entities.getChildren(ent.id);
    const hasChildren = children.length > 0;
    const isCollapsed = this.collapsedEntities.has(ent.id);

    const rowHtml = this.renderEntityRow(ent, selectedId === ent.id, depth, hasChildren, isCollapsed);
    if (!hasChildren || isCollapsed) return rowHtml;

    return rowHtml + children.map((child) => this.renderEntityTree(child, selectedId, depth + 1)).join('');
  }

  private renderEntityRow(
    ent: Entity,
    selected: boolean,
    depth: number,
    hasChildren: boolean,
    isCollapsed = false
  ): string {
    const hasLight = ent.hasComponent('lightEmitter');
    const hasFx = ent.hasComponent('particleEmitter');
    const hasTrigger = ent.hasComponent('triggerVolume');
    const isPortal = ent.getComponent<TriggerVolumeComponent>('triggerVolume')?.action === 'teleport';
    const hasDoor = ent.hasComponent('door');
    const hasItem = ent.hasComponent('itemPickup');
    const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
    const icon = hasLight ? ICONS.light : ICONS.entity;
    const isRenaming = this.renamingId === ent.id;
    const tr = ent.getComponent<TransformComponent>('transform');
    const light = ent.getComponent<LightEmitterComponent>('lightEmitter');
    const padLeft = 6 + depth * 14;

    return `
      <div class="pf-tree-row group ${selected ? 'selected' : ''}" style="padding-left:${padLeft}px" draggable="true" data-ent-row="${ent.id}" title="${
      tr ? `x:${tr.x.toFixed(0)} y:${tr.y.toFixed(0)}` : ent.tag
    }">
        <div class="flex items-center gap-1 min-w-0 flex-1">
          ${
            hasChildren
              ? `<button class="pf-icon-btn !w-4 !h-4 shrink-0" data-ent-collapse="${ent.id}">${
                  isCollapsed ? ICONS.chevronRight : ICONS.chevronDown
                }</button>`
              : `<span class="w-3 shrink-0"></span>`
          }
          <span class="${npc?.role === 'enemy' ? 'text-rose-400' : npc ? 'text-sky-300' : isPortal ? 'text-purple-400' : hasItem ? 'text-emerald-400' : light ? 'text-amber-400' : hasFx ? 'text-teal-400' : hasTrigger ? 'text-sky-400' : hasDoor ? 'text-amber-300' : 'text-blue-400'} shrink-0">${icon}</span>
          ${
            isRenaming
              ? `<input class="pf-input !h-[19px]" type="text" value="${escapeAttr(ent.name)}" data-rename-input />`
              : `<span class="truncate ${!ent.visible ? 'opacity-45 line-through' : ''}">${escapeHtml(ent.name)}</span>`
          }
          ${
            hasFx
              ? `<span class="text-[9px] font-mono text-teal-400/90 shrink-0 ml-0.5" title="Has Particle Emitter">FX</span>`
              : ''
          }
          ${
            isPortal
              ? `<span class="text-[9px] font-mono text-purple-400/90 shrink-0 ml-0.5" title="Portal Teleporter">PRT</span>`
              : hasTrigger
              ? `<span class="text-[9px] font-mono text-sky-400/90 shrink-0 ml-0.5" title="Has Trigger Volume">TRG</span>`
              : ''
          }
          ${
            hasDoor
              ? `<span class="text-[9px] font-mono text-amber-400/90 shrink-0 ml-0.5" title="Interactive Door">DOOR</span>`
              : ''
          }
          ${
            hasItem
              ? `<span class="text-[9px] font-mono text-emerald-400/90 shrink-0 ml-0.5" title="Collectible Inventory Item">ITEM</span>`
              : ''
          }
          ${
            npc
              ? npc.role === 'enemy'
                ? `<span class="text-[9px] font-mono text-rose-400/95 shrink-0 ml-0.5" title="Enemy AI Agent">AI</span>`
                : `<span class="text-[9px] font-mono text-sky-300/95 shrink-0 ml-0.5" title="NPC Agent">NPC</span>`
              : ''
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

function countSubtreeSize(roots: Entity[], getChildren: (id: number) => Entity[]): number {
  let count = 0;
  for (const r of roots) {
    count += 1 + countSubtreeSize(getChildren(r.id), getChildren);
  }
  return count;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
