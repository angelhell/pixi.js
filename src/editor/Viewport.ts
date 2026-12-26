import {
  CombatStatsComponent,
  DepthComponent,
  DoorComponent,
  LightEmitterComponent,
  NpcAgentComponent,
  ParticleEmitterComponent,
  SpriteComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { serializeEntity, SerializedEntity } from '../world/SceneSerializer';
import { EditorStore, EditorTool, ViewportDisplayMode } from './EditorStore';
import { AlignmentGuide, resolveSnappedPosition, snapAngleRad, snapScale } from './GizmoSnap';

type GizmoHandle =
  | 'none'
  | 'move-xy'
  | 'move-x'
  | 'move-y'
  | 'rotate'
  | 'scale'
  | 'light-radius'
  | 'emitter-radius'
  | 'emitter-dir'
  | 'emitter-offset'
  | 'trigger-size'
  | 'trigger-offset'
  | 'portal-target'
  | 'npc-waypoint'
  | 'npc-radius'
  | 'combat-range';

export class Viewport {
  private root: HTMLElement | null = null;
  private canvasHost: HTMLElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private contextHost: HTMLElement | null = null;
  private statusCoordsEl: HTMLElement | null = null;
  private statusZoomEl: HTMLElement | null = null;
  private unsubStore: (() => void) | null = null;

  private panDragging = false;
  private panMovedPx = 0;
  private panRightButton = false;
  private spaceDown = false;
  private gizmoDragging: GizmoHandle = 'none';
  private dragStartWorld = { x: 0, y: 0 };
  private dragStartScreen = { x: 0, y: 0 };
  private dragInitialEntity: SerializedEntity | null = null;
  private dragInitialCam = { x: 0, y: 0 };
  private draggingWaypointIdx = -1;
  private hoveredWaypointIdx = -1;
  private tilePainting = false;
  private cursorWorld = { x: 0, y: 0 };
  private hoveredHandle: GizmoHandle = 'none';
  private activeGuides: AlignmentGuide[] = [];
  private lastSnapState: {
    x: number;
    y: number;
    z: number;
    gridX: boolean;
    gridY: boolean;
    mode: 'entity' | 'portal' | 'trigger' | 'npc';
  } | null = null;
  private lastSelectedId: number | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): HTMLElement {
    this.root = parent;
    parent.innerHTML = `
      <div class="pf-viewport-topbar">
        <div class="flex items-center gap-2">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Viewport</span>
          <select class="pf-select !w-[126px] !h-[22px]" data-vp-proj title="Scene Projection">
            <option value="topdown-25d">Top-Down 2.5D</option>
            <option value="isometric">Isometric 2:1</option>
          </select>
          <select class="pf-select !w-[104px] !h-[22px]" data-vp-mode title="Viewport Display Mode">
            <option value="shaded">Shaded</option>
            <option value="wireframe">Colliders</option>
            <option value="depth">Depth Sort</option>
          </select>
          <div class="hidden items-center gap-1" data-vp-tilepalette>
            <span class="text-[10px] text-[var(--pf-text-muted)]">Tile:</span>
            <button class="pf-btn pf-btn-surface !h-[21px] !px-2" data-tile-gid="1">Moss</button>
            <button class="pf-btn pf-btn-surface !h-[21px] !px-2" data-tile-gid="2">Cobble</button>
            <button class="pf-btn pf-btn-surface !h-[21px] !px-2" data-tile-gid="3">Runic</button>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-origin>Origin</button>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-zoomfit>Reset Cam</button>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-focus title="Focus Selected (F)">Focus</button>
        </div>
      </div>
      <div class="pf-viewport-stage" data-vp-stage>
        <div class="pf-viewport-canvas-host" data-vp-canvas-host></div>
        <canvas class="pf-viewport-overlay" data-vp-overlay></canvas>
        <div class="hidden" data-vp-ctx></div>
        <div class="pf-viewport-statusbar pf-num">
          <span data-vp-coords>X: 0.0  Y: 0.0</span>
          <span>|</span>
          <span data-vp-zoom>Zoom: 100%</span>
          <span>|</span>
          <span data-vp-sel>No selection</span>
        </div>
      </div>
    `;

    this.canvasHost = parent.querySelector('[data-vp-canvas-host]');
    this.overlayCanvas = parent.querySelector('[data-vp-overlay]');
    this.contextHost = parent.querySelector('[data-vp-ctx]');
    this.statusCoordsEl = parent.querySelector('[data-vp-coords]');
    this.statusZoomEl = parent.querySelector('[data-vp-zoom]');

    if (!this.canvasHost || !this.overlayCanvas) {
      throw new Error('Viewport failed to create mount containers.');
    }

    this.bindEvents();
    this.unsubStore = this.store.subscribe(() => {
      const selId = this.store.getSelectedEntityId();
      if (selId !== this.lastSelectedId) {
        this.lastSelectedId = selId;
        this.activeGuides = [];
        this.lastSnapState = null;
      }
      this.syncTopBarState();
    });
    this.store.playController.subscribe(() => this.syncTopBarState());
    document.addEventListener('click', this.closeContextMenuOnDocClick);
    this.syncTopBarState();
    return this.canvasHost;
  }

  private closeContextMenuOnDocClick = (ev: MouseEvent): void => {
    const t = ev.target as HTMLElement | null;
    if (!t?.closest('[data-vp-ctx]')) {
      this.closeContextMenu();
    }
  };

  private closeContextMenu(): void {
    if (this.contextHost) {
      this.contextHost.classList.add('hidden');
      this.contextHost.innerHTML = '';
    }
  }

  private openContextMenu(clientX: number, clientY: number, sx: number, sy: number): void {
    if (!this.contextHost) return;
    const picked = this.pickEntityAtScreen(sx, sy);
    if (picked) {
      this.store.selectEntity(picked.id);
    }
    const sel = picked ?? this.store.getSelectedEntity();
    const worldPt = this.store.services.world.coordinates.screenToWorld(
      sx,
      sy,
      this.store.services.world.camera
    );

    const x = Math.min(clientX, window.innerWidth - 200);
    const y = Math.min(clientY, window.innerHeight - 250);

    this.contextHost.innerHTML = sel
      ? `<div class="pf-context-menu" style="left:${x}px; top:${y}px">
           <div class="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] truncate">${escapeHtml(sel.name)}</div>
           <button class="pf-dropdown-item" data-vpctx="focus"><span>Focus Camera</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">F</span></button>
           <button class="pf-dropdown-item" data-vpctx="tool-move"><span>Move Tool</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">W</span></button>
           <button class="pf-dropdown-item" data-vpctx="tool-rotate"><span>Rotate Tool</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">E</span></button>
           <button class="pf-dropdown-item" data-vpctx="tool-scale"><span>Scale Tool</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">R</span></button>
           <div class="pf-dropdown-sep"></div>
           <button class="pf-dropdown-item" data-vpctx="dup"><span>Duplicate</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">Ctrl+D</span></button>
           <button class="pf-dropdown-item" data-vpctx="reset-tr"><span>Reset Transform</span></button>
           ${sel.parentId !== null ? `<button class="pf-dropdown-item" data-vpctx="unparent"><span>Unparent to Root</span></button>` : ''}
           <button class="pf-dropdown-item" data-vpctx="lock"><span>${sel.locked ? 'Unlock' : 'Lock'}</span></button>
           <button class="pf-dropdown-item" data-vpctx="vis"><span>${sel.visible ? 'Hide' : 'Show'}</span></button>
           <div class="pf-dropdown-sep"></div>
           <button class="pf-dropdown-item !text-red-400" data-vpctx="del"><span>Delete</span><span class="font-mono text-[10px]">Del</span></button>
         </div>`
      : `<div class="pf-context-menu" style="left:${x}px; top:${y}px">
           <div class="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)]">Place Here</div>
           <button class="pf-dropdown-item" data-vpctx="add-light"><span>Point Lantern Light</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-emitter"><span>Particle FX Emitter</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-trigger"><span>Trigger Volume</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-portal"><span>Portal Teleporter</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-door"><span>Interactive Door</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-shrine"><span>Interactive Shrine</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-pillar"><span>Stone Pillar</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-tree"><span>Elder Tree</span></button>
           <button class="pf-dropdown-item" data-vpctx="add-sprite"><span>Fern Prop</span></button>
           <div class="pf-dropdown-sep"></div>
           <button class="pf-dropdown-item" data-vpctx="toggle-grid"><span>Toggle Grid</span><span class="font-mono text-[10px] text-[var(--pf-text-muted)]">G</span></button>
           <button class="pf-dropdown-item" data-vpctx="reset-cam"><span>Reset Camera</span></button>
         </div>`;

    this.contextHost.classList.remove('hidden');

    this.contextHost.querySelectorAll('[data-vpctx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-vpctx') ?? '';
        this.closeContextMenu();
        this.executeContextAction(act, sel, worldPt);
      });
    });
  }

  private executeContextAction(act: string, sel: Entity | undefined, worldPt: { x: number; y: number }): void {
    switch (act) {
      case 'focus':
        this.store.focusSelectedEntity();
        break;
      case 'tool-move':
        this.store.setTool('move');
        break;
      case 'tool-rotate':
        this.store.setTool('rotate');
        break;
      case 'tool-scale':
        this.store.setTool('scale');
        break;
      case 'dup':
        if (sel) this.store.duplicateEntity(sel.id);
        break;
      case 'reset-tr':
        if (sel) {
          const before = serializeEntity(sel);
          this.store.commitEntitySnapshotChange(sel.id, `Reset ${sel.name} Transform`, before, (e) => {
            const tr = e.getComponent<TransformComponent>('transform');
            if (tr) {
              tr.z = 0;
              tr.rotation = 0;
              tr.scaleX = 1;
              tr.scaleY = 1;
            }
          });
        }
        break;
      case 'unparent':
        if (sel) {
          const before = serializeEntity(sel);
          const wt = this.store.services.entities.getWorldTransform(sel);
          this.store.commitEntitySnapshotChange(sel.id, `Unparent ${sel.name}`, before, (e) => {
            e.parentId = null;
            const tr = e.getComponent<TransformComponent>('transform');
            if (tr) {
              tr.x = wt.x;
              tr.y = wt.y;
              tr.z = wt.z;
            }
          });
        }
        break;
      case 'lock':
        if (sel) {
          const before = serializeEntity(sel);
          this.store.commitEntitySnapshotChange(sel.id, `Toggle Lock`, before, (e) => { e.locked = !e.locked; });
        }
        break;
      case 'vis':
        if (sel) {
          const before = serializeEntity(sel);
          this.store.commitEntitySnapshotChange(sel.id, `Toggle Visibility`, before, (e) => { e.visible = !e.visible; });
        }
        break;
      case 'del':
        if (sel) this.store.deleteEntity(sel.id);
        break;
      case 'add-light':
        this.store.createEntityFromTemplate('light', worldPt.x, worldPt.y);
        break;
      case 'add-emitter':
        this.store.createEntityFromTemplate('emitter', worldPt.x, worldPt.y);
        break;
      case 'add-trigger':
        this.store.createEntityFromTemplate('trigger', worldPt.x, worldPt.y);
        break;
      case 'add-portal':
        this.store.createEntityFromTemplate('portal', worldPt.x, worldPt.y);
        break;
      case 'add-door':
        this.store.createEntityFromTemplate('door', worldPt.x, worldPt.y);
        break;
      case 'add-shrine':
        this.store.createEntityFromTemplate('shrine', worldPt.x, worldPt.y);
        break;
      case 'add-pillar':
        this.store.createEntityFromTemplate('pillar', worldPt.x, worldPt.y);
        break;
      case 'add-tree':
        this.store.createEntityFromTemplate('tree', worldPt.x, worldPt.y);
        break;
      case 'add-sprite':
        this.store.createEntityFromTemplate('sprite', worldPt.x, worldPt.y);
        break;
      case 'toggle-grid':
        this.store.toggleGrid();
        break;
      case 'reset-cam':
        this.store.resetCameraView();
        break;
    }
  }

  private syncTopBarState(): void {
    if (!this.root) return;
    if (this.overlayCanvas) {
      this.overlayCanvas.style.pointerEvents =
        this.store.playController.getMode() === 'play' ? 'none' : 'auto';
    }
    const projSel = this.root.querySelector<HTMLSelectElement>('[data-vp-proj]');
    const modeSel = this.root.querySelector<HTMLSelectElement>('[data-vp-mode]');
    const tilePal = this.root.querySelector<HTMLElement>('[data-vp-tilepalette]');
    const selEl = this.root.querySelector<HTMLElement>('[data-vp-sel]');
    const originBtn = this.root.querySelector<HTMLElement>('[data-vp-origin]');

    if (projSel) projSel.value = this.store.services.world.getProjectionMode();
    if (modeSel) modeSel.value = this.store.getDisplayMode();
    if (originBtn) originBtn.classList.toggle('pf-btn-active', this.store.isOriginVisible());

    if (tilePal) {
      const isTile = this.store.getTool() === 'tile';
      tilePal.classList.toggle('hidden', !isTile);
      tilePal.classList.toggle('flex', isTile);
      tilePal.querySelectorAll('[data-tile-gid]').forEach((b) => {
        const gid = Number(b.getAttribute('data-tile-gid'));
        b.classList.toggle('pf-btn-active', gid === this.store.getActiveTileGid());
      });
    }

    if (selEl) {
      const ent = this.store.getSelectedEntity();
      selEl.textContent = ent ? `${ent.name}${ent.locked ? ' [Locked]' : ''}` : 'No selection';
    }
  }

  private bindEvents(): void {
    if (!this.root || !this.overlayCanvas) return;
    const overlay = this.overlayCanvas;

    this.root.querySelector<HTMLSelectElement>('[data-vp-proj]')?.addEventListener('change', (ev) => {
      const mode = (ev.target as HTMLSelectElement).value as 'topdown-25d' | 'isometric';
      this.store.updateSceneEnvironment((s) => {
        s.projectionMode = mode;
      }, `Switch Projection to ${mode}`);
      this.store.runtimeScene.rebuildTiles(
        this.store.runtimeScene.getActiveSceneData()!,
        this.store.services
      );
    });

    this.root.querySelector<HTMLSelectElement>('[data-vp-mode]')?.addEventListener('change', (ev) => {
      this.store.setDisplayMode((ev.target as HTMLSelectElement).value as ViewportDisplayMode);
    });

    this.root.querySelectorAll('[data-tile-gid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setActiveTileGid(Number(btn.getAttribute('data-tile-gid')));
      });
    });

    this.root.querySelector('[data-vp-origin]')?.addEventListener('click', () => {
      this.store.toggleOrigin();
    });

    this.root.querySelector('[data-vp-zoomfit]')?.addEventListener('click', () => {
      this.store.resetCameraView();
    });

    this.root.querySelector('[data-vp-focus]')?.addEventListener('click', () => {
      this.store.focusSelectedEntity();
    });

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    overlay.addEventListener('dragover', (ev) => {
      ev.preventDefault();
    });
    overlay.addEventListener('drop', (ev) => {
      ev.preventDefault();
      if (this.store.playController.getMode() === 'play') return;
      const raw = ev.dataTransfer?.getData('application/x-pixiforge-asset');
      if (!raw) return;
      try {
        const payload = JSON.parse(raw) as { id: string; kind: string };
        const rect = overlay.getBoundingClientRect();
        const worldPt = this.store.services.world.coordinates.screenToWorld(
          ev.clientX - rect.left,
          ev.clientY - rect.top,
          this.store.services.world.camera
        );
        const tpl =
          payload.id.includes('lantern') || payload.id.includes('brazier')
            ? 'light'
            : payload.id.includes('shrine')
            ? 'shrine'
            : payload.id.includes('tree')
            ? 'tree'
            : payload.id.includes('pillar')
            ? 'pillar'
            : 'sprite';
        const texKey = payload.kind === 'spritesheet' ? `${payload.id}:idle_0` : payload.id;
        this.store.createEntityFromTemplate(tpl, worldPt.x, worldPt.y, texKey);
      } catch {
        // Ignore malformed payload
      }
    });

    overlay.addEventListener('contextmenu', (ev) => ev.preventDefault());

    overlay.addEventListener('wheel', (ev) => {
      if (this.store.playController.getMode() === 'play') return;
      ev.preventDefault();
      const cam = this.store.services.world.camera;
      const factor = ev.deltaY < 0 ? 1.1 : 0.91;
      cam.setZoom(cam.zoom * factor);
    });

    overlay.addEventListener('pointerdown', (ev) => {
      if (this.store.playController.getMode() === 'play') return;
      this.closeContextMenu();
      const rect = overlay.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const world = this.store.services.world;
      const worldPt = world.coordinates.screenToWorld(sx, sy, world.camera);

      if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && this.spaceDown)) {
        this.panDragging = true;
        this.panMovedPx = 0;
        this.panRightButton = ev.button === 2;
        this.dragStartScreen = { x: ev.clientX, y: ev.clientY };
        this.dragInitialCam = { x: world.camera.x, y: world.camera.y };
        overlay.setPointerCapture(ev.pointerId);
        return;
      }

      if (ev.button !== 0) return;

      if (this.store.getTool() === 'tile') {
        this.tilePainting = true;
        this.paintAtWorld(worldPt.x, worldPt.y);
        overlay.setPointerCapture(ev.pointerId);
        return;
      }

      const selected = this.store.getSelectedEntity();
      if (selected && !selected.locked) {
        const handle = this.hitTestGizmo(selected, sx, sy);
        if (handle !== 'none') {
          this.gizmoDragging = handle;
          this.dragStartWorld = worldPt;
          this.dragStartScreen = { x: sx, y: sy };
          this.dragInitialEntity = serializeEntity(selected);
          overlay.setPointerCapture(ev.pointerId);
          return;
        }
      }

      const picked = this.pickEntityAtScreen(sx, sy);
      this.store.selectEntity(picked ? picked.id : null);

      if (picked && !picked.locked && this.store.getTool() === 'move') {
        this.gizmoDragging = 'move-xy';
        this.dragStartWorld = worldPt;
        this.dragStartScreen = { x: sx, y: sy };
        this.dragInitialEntity = serializeEntity(picked);
        overlay.setPointerCapture(ev.pointerId);
      }
    });

    overlay.addEventListener('pointermove', (ev) => {
      const rect = overlay.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const world = this.store.services.world;
      const worldPt = world.coordinates.screenToWorld(sx, sy, world.camera);
      this.cursorWorld = worldPt;

      if (this.panDragging) {
        const dxScreen = ev.clientX - this.dragStartScreen.x;
        const dyScreen = ev.clientY - this.dragStartScreen.y;
        this.panMovedPx = Math.max(this.panMovedPx, Math.hypot(dxScreen, dyScreen));
        const dx = dxScreen / world.camera.zoom;
        const dy = dyScreen / world.camera.zoom;
        world.camera.setPosition(this.dragInitialCam.x - dx, this.dragInitialCam.y - dy);
        return;
      }

      if (this.tilePainting && this.store.getTool() === 'tile') {
        this.paintAtWorld(worldPt.x, worldPt.y);
        return;
      }

      if (this.gizmoDragging !== 'none' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const tr = ent?.getComponent<TransformComponent>('transform');
        const initTr = this.dragInitialEntity.transform;
        if (!ent || !tr || !initTr) return;

        const dx = worldPt.x - this.dragStartWorld.x;
        const dy = worldPt.y - this.dragStartWorld.y;
        const projMode = world.getProjectionMode();
        const gridSize = this.store.getGridSize();
        const snapOn = this.store.isSnapEnabled();
        const guidesOn = this.store.isAlignGuidesEnabled();
        const bypass = ev.altKey;
        const parentEnt = ent.parentId !== null ? this.store.services.entities.getEntity(ent.parentId) : undefined;
        const parentWt = parentEnt
          ? this.store.services.entities.getWorldTransform(parentEnt)
          : { x: 0, y: 0, z: 0 };
        const ownTrg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
        const linkedId = ownTrg?.targetEntityId ?? null;

        this.activeGuides = [];
        this.lastSnapState = null;

        if (this.gizmoDragging === 'move-xy' || this.gizmoDragging === 'move-x' || this.gizmoDragging === 'move-y') {
          const lockX = this.gizmoDragging === 'move-y';
          const lockY = this.gizmoDragging === 'move-x';
          const rawWorldX = parentWt.x + (lockX ? tr.x : initTr.x + dx);
          const rawWorldY = parentWt.y + (lockY ? tr.y : initTr.y + dy);
          const candidates = this.store.getSnapCandidatesForEntity(ent.id, linkedId);
          const res = resolveSnappedPosition({
            rawX: rawWorldX,
            rawY: rawWorldY,
            projectionMode: projMode,
            gridSize,
            snapEnabled: snapOn,
            alignGuidesEnabled: guidesOn,
            bypass,
            lockX,
            lockY,
            zoom: world.camera.zoom,
            candidates,
            linkedTargetId: linkedId,
          });
          if (!lockX) tr.x = Math.round((res.x - parentWt.x) * 100) / 100;
          if (!lockY) tr.y = Math.round((res.y - parentWt.y) * 100) / 100;
          this.activeGuides = res.guides;
          if (res.snappedToGridX || res.snappedToGridY || res.guides.length > 0) {
            this.lastSnapState = {
              x: res.x,
              y: res.y,
              z: parentWt.z + tr.z,
              gridX: res.snappedToGridX,
              gridY: res.snappedToGridY,
              mode: 'entity',
            };
          }
        } else if (this.gizmoDragging === 'rotate') {
          const wt = this.store.services.entities.getWorldTransform(ent);
          const piv = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);
          const a0 = Math.atan2(this.dragStartScreen.y - piv.y, this.dragStartScreen.x - piv.x);
          const a1 = Math.atan2(sy - piv.y, sx - piv.x);
          const rawRot = initTr.rotation + (a1 - a0);
          tr.rotation = Number((snapOn && !bypass ? snapAngleRad(rawRot, 15) : rawRot).toFixed(3));
        } else if (this.gizmoDragging === 'scale') {
          const distDelta = (sx - this.dragStartScreen.x - (sy - this.dragStartScreen.y)) * 0.008;
          const rawScale = initTr.scaleX + distDelta;
          const nextS =
            snapOn && !bypass
              ? snapScale(rawScale, 0.1, 0.2, 4)
              : Math.max(0.2, Math.min(4, Number(rawScale.toFixed(2))));
          tr.scaleX = nextS;
          tr.scaleY = nextS;
        } else if (this.gizmoDragging === 'light-radius') {
          const light = ent.getComponent<LightEmitterComponent>('lightEmitter');
          if (light) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const lp = world.coordinates.worldToScreen(wt.x, wt.y + light.offsetY, world.camera, wt.z);
            const globalFalloff = Math.max(0.4, this.store.services.lighting.getShadowConfig().falloff);
            const rawRadius = Math.hypot(sx - lp.x, sy - lp.y) / Math.max(0.1, world.camera.zoom * globalFalloff);
            const snapped = this.store.isSnapEnabled() ? Math.round(rawRadius / 5) * 5 : Math.round(rawRadius);
            light.radius = Math.max(20, Math.min(600, snapped));
          }
        } else if (this.gizmoDragging === 'emitter-radius') {
          const em = ent.getComponent<ParticleEmitterComponent>('particleEmitter');
          if (em) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const ep = world.coordinates.worldToScreen(wt.x + em.offsetX, wt.y + em.offsetY, world.camera, wt.z);
            const rawRadius = Math.hypot(sx - ep.x, sy - ep.y) / Math.max(0.1, world.camera.zoom);
            const snapped = this.store.isSnapEnabled() ? Math.round(rawRadius / 2) * 2 : Math.round(rawRadius);
            em.radius = Math.max(0, Math.min(160, snapped));
          }
        } else if (this.gizmoDragging === 'emitter-dir') {
          const em = ent.getComponent<ParticleEmitterComponent>('particleEmitter');
          if (em) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const ep = world.coordinates.worldToScreen(wt.x + em.offsetX, wt.y + em.offsetY, world.camera, wt.z);
            em.direction = Number(Math.atan2(sy - ep.y, sx - ep.x).toFixed(3));
          }
        } else if (this.gizmoDragging === 'emitter-offset') {
          const em = ent.getComponent<ParticleEmitterComponent>('particleEmitter');
          const initEm = this.dragInitialEntity.particleEmitter;
          if (em && initEm) {
            const z = Math.max(0.1, world.camera.zoom);
            const dxScreen = (sx - this.dragStartScreen.x) / z;
            const dyScreen = (sy - this.dragStartScreen.y) / z;
            const wt = this.store.services.entities.getWorldTransform(ent);
            const rawWorldX = wt.x + initEm.offsetX + dxScreen;
            const rawWorldY = wt.y + initEm.offsetY + dyScreen;
            const candidates = this.store.getSnapCandidatesForEntity(ent.id, linkedId);
            const res = resolveSnappedPosition({
              rawX: rawWorldX,
              rawY: rawWorldY,
              projectionMode: projMode,
              gridSize: Math.max(8, Math.round(gridSize * 0.5)),
              snapEnabled: snapOn,
              alignGuidesEnabled: guidesOn,
              bypass,
              zoom: world.camera.zoom,
              candidates,
              linkedTargetId: linkedId,
            });
            em.offsetX = Math.max(-160, Math.min(160, Math.round(res.x - wt.x)));
            em.offsetY = Math.max(-200, Math.min(100, Math.round(res.y - wt.y)));
            this.activeGuides = res.guides;
            if (res.snappedToGridX || res.snappedToGridY || res.guides.length > 0) {
              this.lastSnapState = {
                x: wt.x + em.offsetX,
                y: wt.y + em.offsetY,
                z: wt.z,
                gridX: res.snappedToGridX,
                gridY: res.snappedToGridY,
                mode: 'trigger',
              };
            }
          }
        } else if (this.gizmoDragging === 'trigger-size') {
          const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
          if (trg) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const tp = world.coordinates.worldToScreen(wt.x + trg.offsetX, wt.y + trg.offsetY, world.camera, wt.z);
            const z = Math.max(0.1, world.camera.zoom);
            if (trg.shape === 'circle') {
              const rawR = Math.hypot(sx - tp.x, sy - tp.y) / z;
              const snapped = this.store.isSnapEnabled() ? Math.round(rawR / 4) * 4 : Math.round(rawR);
              trg.radius = Math.max(16, Math.min(320, snapped));
            } else {
              const rawW = (Math.abs(sx - tp.x) * 2) / z;
              const rawH = (Math.abs(sy - tp.y) * 2) / z;
              const snap = (v: number): number => (this.store.isSnapEnabled() ? Math.round(v / 8) * 8 : Math.round(v));
              trg.width = Math.max(16, Math.min(640, snap(rawW)));
              trg.height = Math.max(16, Math.min(640, snap(rawH)));
            }
          }
        } else if (this.gizmoDragging === 'trigger-offset') {
          const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
          const initTrg = this.dragInitialEntity.triggerVolume;
          if (trg && initTrg) {
            const z = Math.max(0.1, world.camera.zoom);
            const dxScreen = (sx - this.dragStartScreen.x) / z;
            const dyScreen = (sy - this.dragStartScreen.y) / z;
            const wt = this.store.services.entities.getWorldTransform(ent);
            const rawWorldX = wt.x + initTrg.offsetX + dxScreen;
            const rawWorldY = wt.y + initTrg.offsetY + dyScreen;
            const candidates = this.store.getSnapCandidatesForEntity(ent.id, trg.targetEntityId);
            const res = resolveSnappedPosition({
              rawX: rawWorldX,
              rawY: rawWorldY,
              projectionMode: projMode,
              gridSize: Math.max(8, Math.round(gridSize * 0.5)),
              snapEnabled: snapOn,
              alignGuidesEnabled: guidesOn,
              bypass,
              zoom: world.camera.zoom,
              candidates,
              linkedTargetId: trg.targetEntityId,
            });
            trg.offsetX = Math.max(-320, Math.min(320, Math.round(res.x - wt.x)));
            trg.offsetY = Math.max(-320, Math.min(320, Math.round(res.y - wt.y)));
            this.activeGuides = res.guides;
            if (res.snappedToGridX || res.snappedToGridY || res.guides.length > 0) {
              this.lastSnapState = {
                x: wt.x + trg.offsetX,
                y: wt.y + trg.offsetY,
                z: wt.z,
                gridX: res.snappedToGridX,
                gridY: res.snappedToGridY,
                mode: 'trigger',
              };
            }
          }
        } else if (this.gizmoDragging === 'portal-target') {
          const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
          if (trg) {
            const candidates = this.store.getSnapCandidatesForEntity(ent.id, trg.targetEntityId);
            const res = resolveSnappedPosition({
              rawX: worldPt.x,
              rawY: worldPt.y,
              projectionMode: projMode,
              gridSize,
              snapEnabled: snapOn,
              alignGuidesEnabled: guidesOn,
              bypass,
              zoom: world.camera.zoom,
              candidates,
              linkedTargetId: trg.targetEntityId,
            });
            trg.portalTargetX = res.x;
            trg.portalTargetY = res.y;
            this.activeGuides = res.guides;
            if (res.snappedToGridX || res.snappedToGridY || res.guides.length > 0) {
              this.lastSnapState = {
                x: res.x,
                y: res.y,
                z: 0,
                gridX: res.snappedToGridX,
                gridY: res.snappedToGridY,
                mode: 'portal',
              };
            }
          }
        } else if (this.gizmoDragging === 'npc-waypoint' && this.draggingWaypointIdx >= 0) {
          const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
          const wp = npc?.waypoints[this.draggingWaypointIdx];
          if (npc && wp) {
            const candidates = this.store.getSnapCandidatesForEntity(ent.id, null);
            const res = resolveSnappedPosition({
              rawX: worldPt.x,
              rawY: worldPt.y,
              projectionMode: projMode,
              gridSize,
              snapEnabled: snapOn,
              alignGuidesEnabled: guidesOn,
              bypass,
              zoom: world.camera.zoom,
              candidates,
            });
            wp.x = res.x;
            wp.y = res.y;
            this.activeGuides = res.guides;
            if (res.snappedToGridX || res.snappedToGridY || res.guides.length > 0) {
              this.lastSnapState = {
                x: res.x,
                y: res.y,
                z: 0,
                gridX: res.snappedToGridX,
                gridY: res.snappedToGridY,
                mode: 'npc',
              };
            }
          }
        } else if (this.gizmoDragging === 'npc-radius') {
          const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
          if (npc) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const ep = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);
            const rawDist = Math.abs(sx - ep.x) / Math.max(0.05, world.camera.zoom);
            const snapped = bypass ? Math.round(rawDist) : Math.max(30, Math.round(rawDist / 5) * 5);
            const nextRad = Math.max(30, Math.min(520, snapped));
            if (npc.role === 'enemy' || npc.role === 'guard') {
              npc.aggroRadius = nextRad;
            } else {
              npc.interactRadius = Math.min(260, nextRad);
            }
          }
        } else if (this.gizmoDragging === 'combat-range') {
          const cb = ent.getComponent<CombatStatsComponent>('combat');
          if (cb) {
            const wt = this.store.services.entities.getWorldTransform(ent);
            const ep = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);
            const rawDist = Math.hypot(sx - ep.x, sy - ep.y) / Math.max(0.05, world.camera.zoom);
            const snapped = bypass ? Math.round(rawDist) : Math.max(24, Math.round(rawDist / 4) * 4);
            cb.attackRange = Math.max(24, Math.min(360, snapped));
          }
        }
        this.store.services.renderSync.sync();
        this.store.services.physicsSync.syncBodiesFromEntities();
        return;
      }

      const sel = this.store.getSelectedEntity();
      this.hoveredHandle = sel && !sel.locked ? this.hitTestGizmo(sel, sx, sy) : 'none';
    });

    const finishDrag = (ev?: PointerEvent): void => {
      if (this.panDragging && this.panRightButton && this.panMovedPx < 5 && ev) {
        const rect = overlay.getBoundingClientRect();
        this.openContextMenu(ev.clientX, ev.clientY, ev.clientX - rect.left, ev.clientY - rect.top);
      }

      if (this.gizmoDragging === 'light-radius' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const light = ent?.getComponent<LightEmitterComponent>('lightEmitter');
        const initLight = this.dragInitialEntity.lightEmitter;
        if (ent && light && initLight && light.radius !== initLight.radius) {
          const nextRadius = light.radius;
          const before = this.dragInitialEntity;
          this.store.commitEntitySnapshotChange(ent.id, `Resize ${ent.name} Light Radius`, before, (target) => {
            const l = target.getComponent<LightEmitterComponent>('lightEmitter');
            if (l) l.radius = nextRadius;
          });
        }
      } else if (
        (this.gizmoDragging === 'emitter-radius' ||
          this.gizmoDragging === 'emitter-dir' ||
          this.gizmoDragging === 'emitter-offset') &&
        this.dragInitialEntity
      ) {
        const ent = this.store.getSelectedEntity();
        const em = ent?.getComponent<ParticleEmitterComponent>('particleEmitter');
        const initEm = this.dragInitialEntity.particleEmitter;
        if (
          ent &&
          em &&
          initEm &&
          (em.radius !== initEm.radius ||
            em.direction !== initEm.direction ||
            em.offsetX !== initEm.offsetX ||
            em.offsetY !== initEm.offsetY)
        ) {
          const finalEm = {
            radius: em.radius,
            direction: em.direction,
            offsetX: em.offsetX,
            offsetY: em.offsetY,
          };
          const before = this.dragInitialEntity;
          const label =
            this.gizmoDragging === 'emitter-radius'
              ? `Resize ${ent.name} Emitter Radius`
              : this.gizmoDragging === 'emitter-dir'
              ? `Aim ${ent.name} Emitter Direction`
              : `Move ${ent.name} Emitter Offset`;
          this.store.commitEntitySnapshotChange(ent.id, label, before, (target) => {
            const pe = target.getComponent<ParticleEmitterComponent>('particleEmitter');
            if (pe) {
              pe.radius = finalEm.radius;
              pe.direction = finalEm.direction;
              pe.offsetX = finalEm.offsetX;
              pe.offsetY = finalEm.offsetY;
            }
          });
        }
      } else if (
        (this.gizmoDragging === 'trigger-size' || this.gizmoDragging === 'trigger-offset') &&
        this.dragInitialEntity
      ) {
        const ent = this.store.getSelectedEntity();
        const trg = ent?.getComponent<TriggerVolumeComponent>('triggerVolume');
        const initTrg = this.dragInitialEntity.triggerVolume;
        if (
          ent &&
          trg &&
          initTrg &&
          (trg.width !== initTrg.width ||
            trg.height !== initTrg.height ||
            trg.radius !== initTrg.radius ||
            trg.offsetX !== initTrg.offsetX ||
            trg.offsetY !== initTrg.offsetY)
        ) {
          const finalTrg = {
            width: trg.width,
            height: trg.height,
            radius: trg.radius,
            offsetX: trg.offsetX,
            offsetY: trg.offsetY,
          };
          const before = this.dragInitialEntity;
          const label =
            this.gizmoDragging === 'trigger-size'
              ? `Resize ${ent.name} Trigger Bounds`
              : `Move ${ent.name} Trigger Offset`;
          this.store.commitEntitySnapshotChange(ent.id, label, before, (target) => {
            const tv = target.getComponent<TriggerVolumeComponent>('triggerVolume');
            if (tv) {
              tv.width = finalTrg.width;
              tv.height = finalTrg.height;
              tv.radius = finalTrg.radius;
              tv.offsetX = finalTrg.offsetX;
              tv.offsetY = finalTrg.offsetY;
            }
          });
        }
      } else if (this.gizmoDragging === 'portal-target' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const trg = ent?.getComponent<TriggerVolumeComponent>('triggerVolume');
        const initTrg = this.dragInitialEntity.triggerVolume;
        if (
          ent &&
          trg &&
          initTrg &&
          (trg.portalTargetX !== initTrg.portalTargetX || trg.portalTargetY !== initTrg.portalTargetY)
        ) {
          const finalX = trg.portalTargetX;
          const finalY = trg.portalTargetY;
          const before = this.dragInitialEntity;
          this.store.commitEntitySnapshotChange(ent.id, `Move ${ent.name} Portal Destination`, before, (target) => {
            const tv = target.getComponent<TriggerVolumeComponent>('triggerVolume');
            if (tv) {
              tv.portalTargetX = finalX;
              tv.portalTargetY = finalY;
            }
          });
        }
      } else if (this.gizmoDragging === 'npc-waypoint' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const npc = ent?.getComponent<NpcAgentComponent>('npcAgent');
        const initNpc = this.dragInitialEntity.npcAgent;
        const idx = this.draggingWaypointIdx;
        if (
          ent &&
          npc &&
          initNpc &&
          idx >= 0 &&
          npc.waypoints[idx] &&
          initNpc.waypoints[idx] &&
          (npc.waypoints[idx].x !== initNpc.waypoints[idx].x ||
            npc.waypoints[idx].y !== initNpc.waypoints[idx].y)
        ) {
          const finalX = npc.waypoints[idx].x;
          const finalY = npc.waypoints[idx].y;
          const before = this.dragInitialEntity;
          this.store.commitEntitySnapshotChange(ent.id, `Move ${ent.name} Waypoint ${idx + 1}`, before, (target) => {
            const agent = target.getComponent<NpcAgentComponent>('npcAgent');
            const w = agent?.waypoints[idx];
            if (w) {
              w.x = finalX;
              w.y = finalY;
            }
          });
        }
      } else if (this.gizmoDragging === 'npc-radius' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const npc = ent?.getComponent<NpcAgentComponent>('npcAgent');
        const initNpc = this.dragInitialEntity.npcAgent;
        if (
          ent &&
          npc &&
          initNpc &&
          (npc.aggroRadius !== initNpc.aggroRadius || npc.interactRadius !== initNpc.interactRadius)
        ) {
          const finalAggro = npc.aggroRadius;
          const finalInteract = npc.interactRadius;
          const before = this.dragInitialEntity;
          this.store.commitEntitySnapshotChange(ent.id, `Resize ${ent.name} AI Radius`, before, (target) => {
            const agent = target.getComponent<NpcAgentComponent>('npcAgent');
            if (agent) {
              agent.aggroRadius = finalAggro;
              agent.interactRadius = finalInteract;
            }
          });
        }
      } else if (this.gizmoDragging === 'combat-range' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const cb = ent?.getComponent<CombatStatsComponent>('combat');
        const initCb = this.dragInitialEntity.combat;
        if (ent && cb && initCb && cb.attackRange !== initCb.attackRange) {
          const finalRange = cb.attackRange;
          const before = this.dragInitialEntity;
          this.store.commitEntitySnapshotChange(ent.id, `Resize ${ent.name} Attack Range`, before, (target) => {
            const comp = target.getComponent<CombatStatsComponent>('combat');
            if (comp) comp.attackRange = finalRange;
          });
        }
      } else if (this.gizmoDragging !== 'none' && this.dragInitialEntity) {
        const ent = this.store.getSelectedEntity();
        const tr = ent?.getComponent<TransformComponent>('transform');
        const initTr = this.dragInitialEntity.transform;
        if (
          ent &&
          tr &&
          initTr &&
          (tr.x !== initTr.x ||
            tr.y !== initTr.y ||
            tr.rotation !== initTr.rotation ||
            tr.scaleX !== initTr.scaleX)
        ) {
          const finalSnap = {
            x: tr.x,
            y: tr.y,
            rotation: tr.rotation,
            scaleX: tr.scaleX,
            scaleY: tr.scaleY,
          };
          const before = this.dragInitialEntity;
          const modeLabel =
            this.gizmoDragging === 'rotate'
              ? `Rotate ${ent.name}`
              : this.gizmoDragging === 'scale'
              ? `Scale ${ent.name}`
              : `Move ${ent.name}`;
          this.store.commitEntitySnapshotChange(ent.id, modeLabel, before, (target) => {
            const t = target.getComponent<TransformComponent>('transform');
            if (t) {
              t.x = finalSnap.x;
              t.y = finalSnap.y;
              t.rotation = finalSnap.rotation;
              t.scaleX = finalSnap.scaleX;
              t.scaleY = finalSnap.scaleY;
            }
          });
        }
      }
      this.panDragging = false;
      this.panRightButton = false;
      this.tilePainting = false;
      this.gizmoDragging = 'none';
      this.draggingWaypointIdx = -1;
      this.dragInitialEntity = null;
      this.activeGuides = [];
      this.lastSnapState = null;
    };

    overlay.addEventListener('pointerup', (ev) => finishDrag(ev));
    overlay.addEventListener('pointercancel', () => finishDrag());
  }

  private handleKeyDown = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' && !isTypingInInput(ev)) {
      this.spaceDown = true;
    }
  };

  private handleKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space') {
      this.spaceDown = false;
    }
  };

  private paintAtWorld(wx: number, wy: number): void {
    const active = this.store.runtimeScene.getActiveSceneData();
    if (!active) return;
    const col =
      active.projectionMode === 'isometric'
        ? Math.floor(wx)
        : Math.floor(wx / active.tileLayer.tileWidth);
    const row =
      active.projectionMode === 'isometric'
        ? Math.floor(wy)
        : Math.floor(wy / active.tileLayer.tileHeight);
    this.store.paintTile(col, row, this.store.getActiveTileGid());
  }

  private pickEntityAtScreen(sx: number, sy: number): Entity | null {
    const world = this.store.services.world;
    const entities = this.store.services.entities.getAll();
    let best: { entity: Entity; z: number } | null = null;

    for (const ent of entities) {
      if (!ent.visible) continue;
      if (!ent.hasComponent('transform')) continue;
      const wt = this.store.services.entities.getWorldTransform(ent);
      const spr = ent.getComponent<SpriteComponent>('sprite');
      const screen = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);
      const pixiSpr = this.store.services.renderSync.getSpriteForEntity(ent.id);

      const w = (pixiSpr ? Math.abs(pixiSpr.width) : 44) * world.camera.zoom;
      const h = (pixiSpr ? Math.abs(pixiSpr.height) : 44) * world.camera.zoom;
      const ax = spr?.anchorX ?? 0.5;
      const ay = spr?.anchorY ?? 0.5;

      const left = screen.x - w * ax - 6;
      const right = left + w + 12;
      const top = screen.y - h * ay - 6;
      const bottom = top + h + 12;

      if (sx >= left && sx <= right && sy >= top && sy <= bottom) {
        const z = pixiSpr?.zIndex ?? wt.y;
        if (!best || z >= best.z) {
          best = { entity: ent, z };
        }
        continue;
      }

      const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
      if (trg && trg.enabled) {
        const tp = world.coordinates.worldToScreen(wt.x + trg.offsetX, wt.y + trg.offsetY, world.camera, wt.z);
        const insideTrg =
          trg.shape === 'circle'
            ? Math.hypot(sx - tp.x, sy - tp.y) <= Math.max(12, trg.radius * world.camera.zoom)
            : Math.abs(sx - tp.x) <= Math.max(12, trg.width * 0.5 * world.camera.zoom) &&
              Math.abs(sy - tp.y) <= Math.max(12, trg.height * 0.5 * world.camera.zoom);
        if (insideTrg) {
          const z = (pixiSpr?.zIndex ?? wt.y) - 10;
          if (!best || z >= best.z) {
            best = { entity: ent, z };
          }
        }
      }
    }
    return best?.entity ?? null;
  }

  private hitTestGizmo(entity: Entity, sx: number, sy: number): GizmoHandle {
    if (!entity.hasComponent('transform')) return 'none';
    const wt = this.store.services.entities.getWorldTransform(entity);
    const world = this.store.services.world;
    const p = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);

    const em = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
    if (em && em.enabled) {
      const ep = world.coordinates.worldToScreen(wt.x + em.offsetX, wt.y + em.offsetY, world.camera, wt.z);
      const er = Math.max(12, em.radius * world.camera.zoom);
      const arrowLen = Math.max(38, 28 + em.speed * 0.35) * Math.min(1.35, Math.max(0.75, world.camera.zoom));
      const tipX = ep.x + Math.cos(em.direction) * arrowLen;
      const tipY = ep.y + Math.sin(em.direction) * arrowLen;
      if (Math.hypot(sx - tipX, sy - tipY) <= 10) {
        return 'emitter-dir';
      }
      if (Math.hypot(sx - (ep.x + er), sy - ep.y) <= 10) {
        return 'emitter-radius';
      }
      if (Math.hypot(sx - ep.x, sy - ep.y) <= 9) {
        return 'emitter-offset';
      }
    }

    const light = entity.getComponent<LightEmitterComponent>('lightEmitter');
    if (light && light.enabled) {
      const lp = world.coordinates.worldToScreen(wt.x, wt.y + light.offsetY, world.camera, wt.z);
      const globalFalloff = this.store.services.lighting.getShadowConfig().falloff;
      const lr = light.radius * world.camera.zoom * globalFalloff;
      if (Math.hypot(sx - (lp.x + lr), sy - lp.y) <= 10) {
        return 'light-radius';
      }
    }

    const trg = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
    if (trg && trg.enabled) {
      if (trg.action === 'teleport' && !trg.portalUseEntityTarget) {
        const dp = world.coordinates.worldToScreen(trg.portalTargetX, trg.portalTargetY, world.camera, 0);
        if (Math.hypot(sx - dp.x, sy - dp.y) <= 13) {
          return 'portal-target';
        }
      }
      const tp = world.coordinates.worldToScreen(wt.x + trg.offsetX, wt.y + trg.offsetY, world.camera, wt.z);
      const z = world.camera.zoom;
      const hx = trg.shape === 'circle' ? tp.x + trg.radius * z : tp.x + trg.width * 0.5 * z;
      const hy = trg.shape === 'circle' ? tp.y : tp.y + trg.height * 0.5 * z;
      if (Math.hypot(sx - hx, sy - hy) <= 11) {
        return 'trigger-size';
      }
      if ((Math.abs(trg.offsetX) > 2 || Math.abs(trg.offsetY) > 2) && Math.hypot(sx - tp.x, sy - tp.y) <= 10) {
        return 'trigger-offset';
      }
    }

    const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
    if (npc && npc.enabled) {
      for (let i = 0; i < npc.waypoints.length; i++) {
        const wp = npc.waypoints[i];
        if (!wp) continue;
        const wpp = world.coordinates.worldToScreen(wp.x, wp.y, world.camera, 0);
        if (Math.hypot(sx - wpp.x, sy - wpp.y) <= 13) {
          this.hoveredWaypointIdx = i;
          if (this.gizmoDragging === 'none') {
            this.draggingWaypointIdx = i;
          }
          return 'npc-waypoint';
        }
      }
      const isHostile = npc.role === 'enemy' || npc.role === 'guard';
      const rWorld = isHostile ? npc.aggroRadius : npc.interactRadius;
      const rPx = rWorld * world.camera.zoom;
      if (Math.hypot(sx - (p.x + rPx), sy - p.y) <= 11) {
        return 'npc-radius';
      }
    }
    this.hoveredWaypointIdx = -1;

    const combat = entity.getComponent<CombatStatsComponent>('combat');
    if (combat && combat.enabled) {
      const crPx = combat.attackRange * world.camera.zoom;
      if (Math.hypot(sx - (p.x - crPx), sy - p.y) <= 11) {
        return 'combat-range';
      }
    }

    const tool: EditorTool = this.store.getTool();

    if (tool === 'move') {
      if (Math.hypot(sx - p.x, sy - p.y) <= 13) return 'move-xy';
      if (sx >= p.x + 12 && sx <= p.x + 62 && Math.abs(sy - p.y) <= 10) return 'move-x';
      if (sy >= p.y - 62 && sy <= p.y - 12 && Math.abs(sx - p.x) <= 10) return 'move-y';
    } else if (tool === 'rotate') {
      const dist = Math.hypot(sx - p.x, sy - p.y);
      if (dist >= 34 && dist <= 52) return 'rotate';
    } else if (tool === 'scale') {
      if (Math.hypot(sx - (p.x + 42), sy - (p.y - 42)) <= 12) return 'scale';
    }
    return 'none';
  }

  renderOverlay(): void {
    const canvas = this.overlayCanvas;
    if (!canvas) return;
    const isPlay = this.store.playController.getMode() === 'play';

    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const world = this.store.services.world;
    if (this.statusCoordsEl) {
      this.statusCoordsEl.textContent = `X: ${this.cursorWorld.x.toFixed(1)}  Y: ${this.cursorWorld.y.toFixed(1)}`;
    }
    if (this.statusZoomEl) {
      this.statusZoomEl.textContent = `Zoom: ${Math.round(world.camera.zoom * 100)}%`;
    }

    if (isPlay) {
      if (this.store.isCollidersVisible()) {
        this.drawTriggerVolumes(ctx, null);
        this.drawNpcRoutes(ctx, null);
        this.drawColliders(ctx);
      }
      return;
    }

    if (this.store.isGridEnabled()) {
      this.drawGrid(ctx, w, h);
    }
    if (this.store.isOriginVisible()) {
      this.drawOriginAndBounds(ctx);
    }
    if (this.store.isCollidersVisible()) {
      this.drawColliders(ctx);
    }
    if (this.store.isDepthOverlayVisible()) {
      this.drawDepthSortOverlay(ctx);
    }

    const selected = this.store.getSelectedEntity();
    this.drawTriggerVolumes(ctx, selected?.id ?? null);
    this.drawNpcRoutes(ctx, selected?.id ?? null);
    this.drawCombatOverlays(ctx, selected?.id ?? null);
    if (selected) {
      this.drawSelectionAndGizmo(ctx, selected);
    }
    if (this.activeGuides.length > 0 || this.lastSnapState) {
      this.drawAlignmentGuides(ctx, w, h);
    }
  }

  private drawCombatOverlays(ctx: CanvasRenderingContext2D, selectedId: number | null): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const z = cam.zoom;
    const combatants = this.store.services.entities.query('transform', 'combat');
    if (combatants.length === 0) return;

    ctx.save();
    for (const ent of combatants) {
      if (!ent.visible) continue;
      const combat = ent.getComponent<CombatStatsComponent>('combat');
      if (!combat || !combat.enabled) continue;
      const isSelected = ent.id === selectedId;
      if (!isSelected && combat.faction !== 'enemy') continue;

      const wt = this.store.services.entities.getWorldTransform(ent);
      const pivot = world.coordinates.worldToScreen(wt.x, wt.y, cam, wt.z);
      const color =
        combat.faction === 'enemy' ? '#fb7185' : combat.faction === 'player' ? '#38bdf8' : '#94a3b8';
      const rPx = Math.max(8, combat.attackRange * z);

      ctx.strokeStyle = color;
      ctx.globalAlpha = isSelected ? 0.68 : 0.28;
      ctx.lineWidth = isSelected ? 1.6 : 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(pivot.x, pivot.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      if (isSelected && !ent.locked) {
        const hx = pivot.x - rPx;
        const hy = pivot.y;
        const isHot = this.hoveredHandle === 'combat-range' || this.gizmoDragging === 'combat-range';
        ctx.fillStyle = isHot ? '#ffffff' : color;
        ctx.beginPath();
        ctx.arc(hx, hy, isHot ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (isHot) {
          const label = `ATK ${Math.round(combat.attackRange)}px · ${Math.round(combat.attackDamage)} DMG`;
          ctx.font = 'bold 10px JetBrains Mono, monospace';
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = 'rgba(13, 15, 19, 0.94)';
          ctx.fillRect(hx - tw - 10, hy - 8, tw, 16);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.strokeRect(hx - tw - 10, hy - 8, tw, 16);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(label, hx - tw - 5, hy + 3.5);
        }
      }
    }
    ctx.restore();
  }

  private drawNpcRoutes(ctx: CanvasRenderingContext2D, selectedId: number | null): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const z = cam.zoom;
    const npcs = this.store.services.entities.query('transform', 'npcAgent');
    if (npcs.length === 0) return;

    ctx.save();
    for (const ent of npcs) {
      if (!ent.visible) continue;
      const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
      if (!npc || !npc.enabled) continue;
      const wt = this.store.services.entities.getWorldTransform(ent);
      const pivot = world.coordinates.worldToScreen(wt.x, wt.y, cam, wt.z);
      const isSelected = ent.id === selectedId;
      const isHostile = npc.role === 'enemy' || npc.role === 'guard';
      const hex = `#${(npc.accentColor >>> 0).toString(16).padStart(6, '0').slice(-6)}`;

      // Aggro or Interact Radius ring
      const primaryRadius = isHostile ? npc.aggroRadius : npc.interactRadius;
      const rPx = Math.max(8, primaryRadius * z);
      ctx.save();
      ctx.strokeStyle = hex;
      ctx.globalAlpha = isSelected ? 0.55 : 0.24;
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.setLineDash(isHostile ? [6, 5] : [3, 4]);
      ctx.beginPath();
      ctx.arc(pivot.x, pivot.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner attack radius ring for enemies when selected
      if (isSelected && npc.role === 'enemy' && npc.attackRadius > 0) {
        ctx.strokeStyle = '#fb7185';
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(pivot.x, pivot.y, Math.max(6, npc.attackRadius * z), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // Draggable radius handle on selected unlocked entity
      if (isSelected && !ent.locked) {
        const hx = pivot.x + rPx;
        const hy = pivot.y;
        const isRadHot = this.hoveredHandle === 'npc-radius' || this.gizmoDragging === 'npc-radius';
        ctx.fillStyle = isRadHot ? '#ffffff' : hex;
        ctx.beginPath();
        ctx.arc(hx, hy, isRadHot ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        if (isRadHot) {
          const rLabel = `${isHostile ? 'AGGRO' : 'TALK'} ${Math.round(primaryRadius)}px`;
          ctx.font = 'bold 10px JetBrains Mono, monospace';
          const tw = ctx.measureText(rLabel).width + 10;
          ctx.fillStyle = 'rgba(13, 15, 19, 0.92)';
          ctx.fillRect(hx + 10, hy - 8, tw, 16);
          ctx.strokeStyle = hex;
          ctx.lineWidth = 1;
          ctx.strokeRect(hx + 10, hy - 8, tw, 16);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(rLabel, hx + 15, hy + 3.5);
        }
      }

      // Patrol route polyline & draggable waypoint nodes
      if (npc.waypoints.length > 0) {
        const pts = npc.waypoints.map((wp) => world.coordinates.worldToScreen(wp.x, wp.y, cam, 0));
        const firstPt = pts[0];

        if (firstPt) {
          // Tether from entity pivot to first waypoint
          ctx.strokeStyle = hex;
          ctx.globalAlpha = isSelected ? 0.55 : 0.25;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pivot.x, pivot.y);
          ctx.lineTo(firstPt.x, firstPt.y);
          ctx.stroke();

          // Route path segments
          ctx.globalAlpha = isSelected ? 0.92 : 0.55;
          ctx.lineWidth = isSelected ? 2 : 1.4;
          ctx.setLineDash(npc.routeMode === 'pingpong' ? [7, 4] : [5, 5]);
          ctx.beginPath();
          ctx.moveTo(firstPt.x, firstPt.y);
          for (let i = 1; i < pts.length; i++) {
            const p = pts[i];
            if (p) ctx.lineTo(p.x, p.y);
          }
          if (npc.routeMode === 'loop' && pts.length > 2) {
            ctx.lineTo(firstPt.x, firstPt.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }

        // Direction arrowhead between waypoints
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          if (!a || !b) continue;
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const hl = isSelected ? 6.5 : 5;
          ctx.fillStyle = hex;
          ctx.beginPath();
          ctx.moveTo(mx + Math.cos(ang) * hl, my + Math.sin(ang) * hl);
          ctx.lineTo(mx - Math.cos(ang - 0.55) * hl, my - Math.sin(ang - 0.55) * hl);
          ctx.lineTo(mx - Math.cos(ang + 0.55) * hl, my - Math.sin(ang + 0.55) * hl);
          ctx.closePath();
          ctx.fill();
        }

        // Numbered waypoint nodes
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          const wp = npc.waypoints[i];
          if (!pt) continue;
          const isHot =
            isSelected &&
            ((this.hoveredHandle === 'npc-waypoint' && this.hoveredWaypointIdx === i) ||
              (this.gizmoDragging === 'npc-waypoint' && this.draggingWaypointIdx === i));
          const rad = isSelected ? (isHot ? 11 : 9.5) : 7.5;

          ctx.fillStyle = isHot ? '#ffffff' : '#0f172a';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hex;
          ctx.lineWidth = isSelected ? 2 : 1.5;
          ctx.stroke();

          ctx.font = `bold ${isSelected ? 10 : 9}px JetBrains Mono, monospace`;
          ctx.fillStyle = isHot ? '#0f172a' : '#f8fafc';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), pt.x, pt.y + 0.5);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';

          if (isHot && wp) {
            const snapTag =
              this.gizmoDragging === 'npc-waypoint' && this.activeGuides.length > 0
                ? ' ALIGN'
                : this.gizmoDragging === 'npc-waypoint' &&
                  (this.lastSnapState?.gridX || this.lastSnapState?.gridY)
                ? ' SNAP'
                : '';
            const label = `WP#${i + 1} ${Math.round(wp.x)},${Math.round(wp.y)}${snapTag}`;
            ctx.font = 'bold 10px JetBrains Mono, monospace';
            const tw = ctx.measureText(label).width + 10;
            ctx.fillStyle = 'rgba(13, 15, 19, 0.94)';
            ctx.fillRect(pt.x + 14, pt.y - 9, tw, 16);
            ctx.strokeStyle = snapTag === ' ALIGN' ? 'rgba(34, 211, 238, 0.8)' : hex;
            ctx.lineWidth = 1;
            ctx.strokeRect(pt.x + 14, pt.y - 9, tw, 16);
            ctx.fillStyle = snapTag === ' ALIGN' ? '#67e8f9' : '#f8fafc';
            ctx.fillText(label, pt.x + 19, pt.y + 2.5);
          }
        }
      }

      // Custom interaction trigger target tether (e.g., NPC -> Door / Shrine)
      if (npc.interactTargetEntityId !== null) {
        const target = this.store.services.entities.getEntity(npc.interactTargetEntityId);
        if (target && target.hasComponent('transform')) {
          const tWt = this.store.services.entities.getWorldTransform(target);
          const tp = world.coordinates.worldToScreen(tWt.x, tWt.y - 16, cam, tWt.z);
          ctx.save();
          ctx.strokeStyle = '#34d399';
          ctx.globalAlpha = isSelected ? 0.9 : 0.45;
          ctx.lineWidth = isSelected ? 1.8 : 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pivot.x, pivot.y - 14);
          ctx.lineTo(tp.x, tp.y);
          ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(tp.y - (pivot.y - 14), tp.x - pivot.x);
          const hl = isSelected ? 8 : 6;
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.moveTo(tp.x, tp.y);
          ctx.lineTo(tp.x - Math.cos(ang - 0.45) * hl, tp.y - Math.sin(ang - 0.45) * hl);
          ctx.lineTo(tp.x - Math.cos(ang + 0.45) * hl, tp.y - Math.sin(ang + 0.45) * hl);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Role / AI state badge above entity
      const badgeLabel =
        npc.role === 'enemy'
          ? npc.aiState === 'chase'
            ? 'CHASE'
            : npc.aiState === 'alert'
            ? 'ALERT!'
            : npc.aiState === 'return_home'
            ? 'HOME'
            : 'ENEMY'
          : npc.aiState === 'flee'
          ? 'FLEE'
          : npc.role === 'quest_giver'
          ? 'QUEST'
          : npc.role === 'merchant'
          ? 'SHOP'
          : npc.role === 'guard'
          ? 'GUARD'
          : 'NPC';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      const bw = ctx.measureText(badgeLabel).width + 10;
      const bx = pivot.x - bw * 0.5;
      const by = pivot.y - 78 * Math.min(1.2, Math.max(0.75, z));
      ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
      ctx.fillRect(bx, by, bw, 14);
      ctx.strokeStyle = hex;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, 14);
      ctx.fillStyle = hex;
      ctx.fillText(badgeLabel, bx + 5, by + 10);
    }
    ctx.restore();
  }

  private drawTriggerVolumes(ctx: CanvasRenderingContext2D, selectedId: number | null): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const z = cam.zoom;
    const triggers = this.store.services.entities.query('transform', 'triggerVolume');
    if (triggers.length === 0) return;

    ctx.save();
    for (const ent of triggers) {
      if (!ent.visible) continue;
      const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
      if (!trg) continue;
      const wt = this.store.services.entities.getWorldTransform(ent);
      const center = world.coordinates.worldToScreen(wt.x + trg.offsetX, wt.y + trg.offsetY, cam, wt.z);
      const pivot = world.coordinates.worldToScreen(wt.x, wt.y, cam, wt.z);
      const isSelected = ent.id === selectedId;
      const hex = `#${(trg.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
      const rgb = hexToRgb(hex);

      ctx.globalAlpha = trg.enabled ? 1 : 0.45;
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isSelected ? 0.16 : 0.08})`;
      ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isSelected ? 0.92 : 0.55})`;
      ctx.lineWidth = isSelected ? 1.8 : 1.2;
      ctx.setLineDash(isSelected ? [6, 3] : [4, 4]);

      if (trg.shape === 'circle') {
        const r = Math.max(8, trg.radius * z);
        ctx.beginPath();
        ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const rw = Math.max(16, trg.width * z);
        const rh = Math.max(16, trg.height * z);
        ctx.fillRect(center.x - rw * 0.5, center.y - rh * 0.5, rw, rh);
        ctx.strokeRect(center.x - rw * 0.5, center.y - rh * 0.5, rw, rh);
      }
      ctx.setLineDash([]);

      // Inner swirl ring for portal triggers
      if (trg.action === 'teleport') {
        const innerR =
          trg.shape === 'circle'
            ? Math.max(6, trg.radius * z * 0.62)
            : Math.max(6, Math.min(trg.width, trg.height) * z * 0.3);
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isSelected ? 0.8 : 0.42})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(center.x, center.y, innerR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw tether from pivot to trigger center when offset is non-zero
      if (Math.abs(trg.offsetX) > 2 || Math.abs(trg.offsetY) > 2) {
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.45)`;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(pivot.x, pivot.y);
        ctx.lineTo(center.x, center.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw portal destination arc & beacon OR standard entity link arrow
      if (trg.action === 'teleport') {
        let destW: { x: number; y: number } | null = null;
        if (trg.portalUseEntityTarget) {
          if (trg.targetEntityId !== null) {
            const target = this.store.services.entities.getEntity(trg.targetEntityId);
            if (target && target.hasComponent('transform')) {
              const tWt = this.store.services.entities.getWorldTransform(target);
              destW = { x: tWt.x + trg.portalOffsetX, y: tWt.y + trg.portalOffsetY };
            }
          }
        } else {
          destW = { x: trg.portalTargetX, y: trg.portalTargetY };
        }

        if (destW) {
          const dp = world.coordinates.worldToScreen(destW.x, destW.y, cam, 0);
          const linkColor = isSelected ? '#c084fc' : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.55)`;
          const midX = (center.x + dp.x) * 0.5;
          const midY = (center.y + dp.y) * 0.5 - Math.min(72, Math.hypot(dp.x - center.x, dp.y - center.y) * 0.18);

          ctx.strokeStyle = linkColor;
          ctx.lineWidth = isSelected ? 2 : 1.25;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(center.x, center.y);
          ctx.quadraticCurveTo(midX, midY, dp.x, dp.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Arrowhead pointing along curve tangent at destination
          const angle = Math.atan2(dp.y - midY, dp.x - midX);
          const headLen = isSelected ? 9 : 7;
          ctx.fillStyle = linkColor;
          ctx.beginPath();
          ctx.moveTo(dp.x, dp.y);
          ctx.lineTo(dp.x - Math.cos(angle - 0.42) * headLen, dp.y - Math.sin(angle - 0.42) * headLen);
          ctx.lineTo(dp.x - Math.cos(angle + 0.42) * headLen, dp.y - Math.sin(angle + 0.42) * headLen);
          ctx.closePath();
          ctx.fill();

          // Arrival beacon ring + draggable handle for coordinate portals
          const isHot = this.hoveredHandle === 'portal-target' || this.gizmoDragging === 'portal-target';
          ctx.strokeStyle = isHot ? '#f3e8ff' : linkColor;
          ctx.lineWidth = isSelected ? 1.6 : 1.1;
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, isSelected ? 10 : 7, 0, Math.PI * 2);
          ctx.stroke();

          if (!trg.portalUseEntityTarget && isSelected && !ent.locked) {
            ctx.fillStyle = isHot ? '#f3e8ff' : '#a855f7';
            ctx.beginPath();
            ctx.arc(dp.x, dp.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0d0f13';
            ctx.lineWidth = 1;
            ctx.stroke();

            if (isHot) {
              const snapTag =
                this.gizmoDragging === 'portal-target' && this.activeGuides.length > 0
                  ? ' ALIGN'
                  : this.gizmoDragging === 'portal-target' &&
                    (this.lastSnapState?.gridX || this.lastSnapState?.gridY)
                  ? ' SNAP'
                  : '';
              const label = `DST:${Math.round(destW.x)},${Math.round(destW.y)}${snapTag}`;
              ctx.font = '10px JetBrains Mono, monospace';
              const tw = ctx.measureText(label).width;
              ctx.fillStyle = 'rgba(13, 15, 19, 0.92)';
              ctx.fillRect(dp.x + 12, dp.y - 10, tw + 10, 16);
              ctx.strokeStyle = snapTag === ' ALIGN' ? 'rgba(34, 211, 238, 0.7)' : 'rgba(192, 132, 252, 0.55)';
              ctx.lineWidth = 1;
              ctx.strokeRect(dp.x + 12, dp.y - 10, tw + 10, 16);
              ctx.fillStyle = snapTag === ' ALIGN' ? '#67e8f9' : '#e9d5ff';
              ctx.fillText(label, dp.x + 17, dp.y + 2);
            }
          }
        }
      } else if (trg.targetEntityId !== null) {
        const target = this.store.services.entities.getEntity(trg.targetEntityId);
        if (target && target.hasComponent('transform')) {
          const tWt = this.store.services.entities.getWorldTransform(target);
          const tp = world.coordinates.worldToScreen(tWt.x, tWt.y - 18, cam, tWt.z);
          const isDoorTarget = target.hasComponent('door');
          const doorOpen = target.getComponent<DoorComponent>('door')?.open ?? false;
          const linkColor = isDoorTarget && doorOpen ? '#38bdf8' : '#f59e0b';

          ctx.strokeStyle = linkColor;
          ctx.lineWidth = isSelected ? 2 : 1.3;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(center.x, center.y);
          ctx.lineTo(tp.x, tp.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Arrowhead pointing at target
          const angle = Math.atan2(tp.y - center.y, tp.x - center.x);
          const headLen = isSelected ? 9 : 7;
          ctx.fillStyle = linkColor;
          ctx.beginPath();
          ctx.moveTo(tp.x, tp.y);
          ctx.lineTo(tp.x - Math.cos(angle - 0.42) * headLen, tp.y - Math.sin(angle - 0.42) * headLen);
          ctx.lineTo(tp.x - Math.cos(angle + 0.42) * headLen, tp.y - Math.sin(angle + 0.42) * headLen);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Tiny mode tag label inside top edge of volume
      const modeTag =
        trg.action === 'teleport'
          ? trg.mode === 'interact'
            ? '[E] PORTAL'
            : 'PORTAL'
          : trg.mode === 'stay'
          ? 'PLATE'
          : trg.mode === 'interact'
          ? '[E]'
          : trg.mode === 'exit'
          ? 'EXIT'
          : 'ENTER';
      const labelY =
        trg.shape === 'circle'
          ? center.y - Math.max(8, trg.radius * z) + 12
          : center.y - Math.max(16, trg.height * z) * 0.5 + 12;
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isSelected ? 0.95 : 0.72})`;
      ctx.fillText(modeTag, center.x, labelY);
      ctx.textAlign = 'left';

      // Interactive resize + offset handles when selected and unlocked
      if (isSelected && !ent.locked && trg.enabled) {
        const hx = trg.shape === 'circle' ? center.x + trg.radius * z : center.x + trg.width * 0.5 * z;
        const hy = trg.shape === 'circle' ? center.y : center.y + trg.height * 0.5 * z;

        ctx.fillStyle =
          this.hoveredHandle === 'trigger-size' || this.gizmoDragging === 'trigger-size'
            ? '#e0f2fe'
            : hex;
        ctx.fillRect(hx - 4.5, hy - 4.5, 9, 9);
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx - 4.5, hy - 4.5, 9, 9);

        if (Math.abs(trg.offsetX) > 2 || Math.abs(trg.offsetY) > 2) {
          ctx.save();
          ctx.translate(center.x, center.y);
          ctx.rotate(Math.PI * 0.25);
          ctx.fillStyle =
            this.hoveredHandle === 'trigger-offset' || this.gizmoDragging === 'trigger-offset'
              ? '#e0f2fe'
              : '#38bdf8';
          ctx.fillRect(-4, -4, 8, 8);
          ctx.strokeStyle = '#0d0f13';
          ctx.strokeRect(-4, -4, 8, 8);
          ctx.restore();
        }

        if (this.hoveredHandle === 'trigger-size' || this.gizmoDragging === 'trigger-size') {
          ctx.font = '10px JetBrains Mono, monospace';
          const text =
            trg.shape === 'circle'
              ? `TRG R:${Math.round(trg.radius)}px`
              : `TRG ${Math.round(trg.width)}x${Math.round(trg.height)}`;
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(hx + 8, hy - 10, 92, 16);
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(text, hx + 12, hy + 2);
        } else if (this.hoveredHandle === 'trigger-offset' || this.gizmoDragging === 'trigger-offset') {
          ctx.font = '10px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(center.x + 10, center.y - 22, 92, 16);
          ctx.fillStyle = '#bae6fd';
          ctx.fillText(`OFS:${Math.round(trg.offsetX)},${Math.round(trg.offsetY)}`, center.x + 14, center.y - 10);
        }
      }
    }
    ctx.restore();
  }

  private drawGrid(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    const world = this.store.services.world;
    const cam = world.camera;
    ctx.save();
    ctx.lineWidth = 1;

    if (world.getProjectionMode() === 'isometric') {
      const active = this.store.runtimeScene.getActiveSceneData();
      const cols = active?.tileLayer.width ?? 12;
      const rows = active?.tileLayer.height ?? 12;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const a = world.coordinates.worldToScreen(c, 0, cam);
        const b = world.coordinates.worldToScreen(c, rows, cam);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      for (let r = 0; r <= rows; r++) {
        const a = world.coordinates.worldToScreen(0, r, cam);
        const b = world.coordinates.worldToScreen(cols, r, cam);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    } else {
      const step = Math.max(16, this.store.getGridSize());
      const vis = cam.getVisibleWorldRect();
      const startX = Math.floor(vis.x / step) * step;
      const endX = vis.x + vis.width + step;
      const startY = Math.floor(vis.y / step) * step;
      const endY = vis.y + vis.height + step;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.beginPath();
      for (let x = startX; x <= endX; x += step) {
        const p = world.coordinates.worldToScreen(x, vis.y, cam);
        ctx.moveTo(p.x, 0);
        ctx.lineTo(p.x, viewH);
      }
      for (let y = startY; y <= endY; y += step) {
        const p = world.coordinates.worldToScreen(vis.x, y, cam);
        ctx.moveTo(0, p.y);
        ctx.lineTo(viewW, p.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAlignmentGuides(ctx: CanvasRenderingContext2D, viewW: number, viewH: number): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const isIso = world.getProjectionMode() === 'isometric';

    ctx.save();
    ctx.font = 'bold 10px JetBrains Mono, monospace';

    // Draw subtle grid-snap crosshair ring when snapped to grid
    if (this.lastSnapState) {
      const sp = world.coordinates.worldToScreen(
        this.lastSnapState.x,
        this.lastSnapState.y,
        cam,
        this.lastSnapState.z
      );
      const isPortal = this.lastSnapState.mode === 'portal';
      const isNpc = this.lastSnapState.mode === 'npc';
      const ringColor = this.activeGuides.length > 0
        ? '#22d3ee'
        : isPortal
        ? '#c084fc'
        : isNpc
        ? '#f472b6'
        : '#38bdf8';

      if (this.lastSnapState.gridX || this.lastSnapState.gridY) {
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sp.x - 10, sp.y);
        ctx.lineTo(sp.x + 10, sp.y);
        ctx.moveTo(sp.x, sp.y - 10);
        ctx.lineTo(sp.x, sp.y + 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (
        this.activeGuides.length === 0 &&
        this.lastSnapState.mode !== 'portal' &&
        (this.lastSnapState.gridX || this.lastSnapState.gridY)
      ) {
        const badge = `SNAP ${Math.round(this.lastSnapState.x * 100) / 100},${Math.round(this.lastSnapState.y * 100) / 100}`;
        const bw = ctx.measureText(badge).width + 10;
        const bx = sp.x + 14;
        const by = sp.y + 14;
        ctx.fillStyle = 'rgba(13, 15, 19, 0.9)';
        ctx.fillRect(bx, by, bw, 16);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, bw, 16);
        ctx.fillStyle = ringColor;
        ctx.fillText(badge, bx + 5, by + 11.5);
      }
    }

    // Draw smart alignment guide lines & anchor markers
    for (let i = 0; i < this.activeGuides.length; i++) {
      const g = this.activeGuides[i];
      if (!g) continue;
      const strokeColor =
        g.category === 'portal' || g.isLinked
          ? '#c084fc'
          : g.category === 'door' || g.category === 'structure'
          ? '#fbbf24'
          : '#22d3ee';

      const targetScreen = world.coordinates.worldToScreen(g.targetX, g.targetY, cam, 0);
      const sourceScreen =
        g.axis === 'x'
          ? world.coordinates.worldToScreen(g.value, g.sourceValue, cam, this.lastSnapState?.z ?? 0)
          : world.coordinates.worldToScreen(g.sourceValue, g.value, cam, this.lastSnapState?.z ?? 0);

      // Extended guide line across viewport (or ISO axis line)
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.25;
      ctx.globalAlpha = 0.85;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      if (isIso) {
        if (g.axis === 'x') {
          const a = world.coordinates.worldToScreen(g.value, g.sourceValue - 6, cam, 0);
          const b = world.coordinates.worldToScreen(g.value, g.sourceValue + 6, cam, 0);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        } else {
          const a = world.coordinates.worldToScreen(g.sourceValue - 6, g.value, cam, 0);
          const b = world.coordinates.worldToScreen(g.sourceValue + 6, g.value, cam, 0);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
      } else if (g.axis === 'x') {
        ctx.moveTo(sourceScreen.x, 0);
        ctx.lineTo(sourceScreen.x, viewH);
      } else {
        ctx.moveTo(0, sourceScreen.y);
        ctx.lineTo(viewW, sourceScreen.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Solid highlight segment between source and target entity
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(sourceScreen.x, sourceScreen.y);
      ctx.lineTo(targetScreen.x, targetScreen.y);
      ctx.stroke();

      // Diamond anchor marker at aligned target
      ctx.save();
      ctx.translate(targetScreen.x, targetScreen.y);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = strokeColor;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = '#0d0f13';
      ctx.lineWidth = 1;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();

      // Compact rectangular readout badge near midpoint/source
      const axisTag = g.axis.toUpperCase();
      const valStr = isIso ? g.value.toFixed(2) : String(Math.round(g.value));
      const label = `ALIGN ${axisTag}:${valStr} · ${g.targetName}`;
      const lw = ctx.measureText(label).width + 10;
      const lx =
        g.axis === 'x'
          ? Math.min(viewW - lw - 8, Math.max(8, sourceScreen.x + 12))
          : Math.min(viewW - lw - 8, Math.max(8, (sourceScreen.x + targetScreen.x) * 0.5 - lw * 0.5));
      const ly =
        g.axis === 'x'
          ? Math.min(viewH - 28, Math.max(10, (sourceScreen.y + targetScreen.y) * 0.5 - 8 + i * 20))
          : Math.min(viewH - 28, Math.max(10, sourceScreen.y - 22 - i * 18));

      ctx.fillStyle = 'rgba(13, 15, 19, 0.92)';
      ctx.fillRect(lx, ly, lw, 17);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, lw, 17);
      ctx.fillStyle = strokeColor;
      ctx.fillText(label, lx + 5, ly + 12);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawOriginAndBounds(ctx: CanvasRenderingContext2D): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const orig = world.coordinates.worldToScreen(0, 0, cam);

    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(orig.x - 16, orig.y);
    ctx.lineTo(orig.x + 16, orig.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(34, 197, 94, 0.55)';
    ctx.beginPath();
    ctx.moveTo(orig.x, orig.y - 16);
    ctx.lineTo(orig.x, orig.y + 16);
    ctx.stroke();

    if (world.getProjectionMode() === 'topdown-25d') {
      const bounds = world.getBounds();
      const tl = world.coordinates.worldToScreen(0, 0, cam);
      const br = world.coordinates.worldToScreen(bounds.width, bounds.height, cam);
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)';
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }
    ctx.restore();
  }

  private drawColliders(ctx: CanvasRenderingContext2D): void {
    const world = this.store.services.world;
    const cam = world.camera;
    const primitives = this.store.services.physics.getDebugPrimitives();

    ctx.save();
    ctx.lineWidth = 1.4;
    for (const col of primitives) {
      const screen = {
        x: (col.x - cam.getEffectiveX()) * cam.zoom + cam.viewportWidth * 0.5,
        y: (col.y - cam.getEffectiveY()) * cam.zoom + cam.viewportHeight * 0.5,
      };
      ctx.strokeStyle = col.isSensor ? '#fbbf24' : col.isStatic ? '#22d3ee' : '#34d399';
      if (col.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, col.radius * cam.zoom, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const rw = col.width * cam.zoom;
        const rh = col.height * cam.zoom;
        ctx.strokeRect(screen.x - rw * 0.5, screen.y - rh * 0.5, rw, rh);
      }
    }
    ctx.restore();
  }

  private drawDepthSortOverlay(ctx: CanvasRenderingContext2D): void {
    const rows = this.store.services.renderSync.getLastDepthOrder();
    const world = this.store.services.world;
    const cam = world.camera;

    ctx.save();
    ctx.font = '10px JetBrains Mono, monospace';
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      const ent = this.store.services.entities.getEntity(r.entityId);
      if (!ent || !ent.hasComponent('transform')) continue;
      const wt = this.store.services.entities.getWorldTransform(ent);
      const p = world.coordinates.worldToScreen(wt.x, wt.y, cam, wt.z);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.beginPath();
      ctx.moveTo(p.x - 18, p.y);
      ctx.lineTo(p.x + 18, p.y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(13, 15, 19, 0.86)';
      ctx.fillRect(p.x + 6, p.y - 14, 58, 14);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`#${i + 1} z:${Math.round(r.zIndex)}`, p.x + 9, p.y - 4);
    }
    ctx.restore();
  }

  private drawSelectionAndGizmo(ctx: CanvasRenderingContext2D, entity: Entity): void {
    if (!entity.hasComponent('transform')) return;
    const wt = this.store.services.entities.getWorldTransform(entity);
    const world = this.store.services.world;
    const p = world.coordinates.worldToScreen(wt.x, wt.y, world.camera, wt.z);
    const spr = entity.getComponent<SpriteComponent>('sprite');
    const depth = entity.getComponent<DepthComponent>('depth');
    const pixiSpr = this.store.services.renderSync.getSpriteForEntity(entity.id);

    ctx.save();

    if (entity.parentId !== null) {
      const parentEnt = this.store.services.entities.getEntity(entity.parentId);
      if (parentEnt) {
        const pWt = this.store.services.entities.getWorldTransform(parentEnt);
        const pp = world.coordinates.worldToScreen(pWt.x, pWt.y, world.camera, pWt.z);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pp.x, pp.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const w = (pixiSpr ? Math.abs(pixiSpr.width) : 44) * world.camera.zoom;
    const h = (pixiSpr ? Math.abs(pixiSpr.height) : 44) * world.camera.zoom;
    const ax = spr?.anchorX ?? 0.5;
    const ay = spr?.anchorY ?? 0.5;
    const left = p.x - w * ax;
    const top = p.y - h * ay;

    ctx.strokeStyle = entity.locked ? '#f59e0b' : '#3b82f6';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(left, top, w, h);
    ctx.setLineDash([]);

    if (depth) {
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
      ctx.beginPath();
      ctx.moveTo(p.x - 14, p.y + depth.offset * world.camera.zoom);
      ctx.lineTo(p.x + 14, p.y + depth.offset * world.camera.zoom);
      ctx.stroke();
    }

    const light = entity.getComponent<LightEmitterComponent>('lightEmitter');
    if (light && light.enabled) {
      const lp = world.coordinates.worldToScreen(wt.x, wt.y + light.offsetY, world.camera, wt.z);
      const globalFalloff = this.store.services.lighting.getShadowConfig().falloff;
      const lr = light.radius * world.camera.zoom * globalFalloff;
      const localFalloff = light.falloff ?? 1.0;
      const coreRatio = Math.max(0.2, Math.min(0.85, 1 / (0.65 + localFalloff * 0.65)));

      // Outer radius ring
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, lr, 0, Math.PI * 2);
      ctx.stroke();

      // Inner falloff attenuation guide
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, lr * coreRatio, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Emitter center marker + interactive radius handle
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (!entity.locked) {
        const hx = lp.x + lr;
        const hy = lp.y;
        ctx.fillStyle =
          this.hoveredHandle === 'light-radius' || this.gizmoDragging === 'light-radius'
            ? '#fef08a'
            : '#f59e0b';
        ctx.fillRect(hx - 4.5, hy - 4.5, 9, 9);
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx - 4.5, hy - 4.5, 9, 9);

        if (this.gizmoDragging === 'light-radius' || this.hoveredHandle === 'light-radius') {
          ctx.font = '10px JetBrains Mono, monospace';
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(hx + 8, hy - 10, 74, 16);
          ctx.fillStyle = '#fde68a';
          ctx.fillText(`R:${Math.round(light.radius)}px`, hx + 12, hy + 2);
        }
      }
    }

    const emitter = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
    if (emitter && emitter.enabled) {
      const ep = world.coordinates.worldToScreen(wt.x + emitter.offsetX, wt.y + emitter.offsetY, world.camera, wt.z);
      const er = Math.max(12, emitter.radius * world.camera.zoom);
      const ery = er * 0.65;
      const hex = `#${(emitter.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
      const arrowLen = Math.max(38, 28 + emitter.speed * 0.35) * Math.min(1.35, Math.max(0.75, world.camera.zoom));

      // Spread cone rays
      const halfSpread = Math.min(Math.PI, emitter.spread * 0.5);
      if (halfSpread > 0.04) {
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.36)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        if (emitter.spread < Math.PI * 1.95) {
          const a1 = emitter.direction - halfSpread;
          const a2 = emitter.direction + halfSpread;
          ctx.beginPath();
          ctx.moveTo(ep.x, ep.y);
          ctx.lineTo(ep.x + Math.cos(a1) * arrowLen, ep.y + Math.sin(a1) * arrowLen);
          ctx.moveTo(ep.x, ep.y);
          ctx.lineTo(ep.x + Math.cos(a2) * arrowLen, ep.y + Math.sin(a2) * arrowLen);
          ctx.stroke();

          // Cone arc
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, arrowLen * 0.85, a1, a2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, arrowLen * 0.82, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // Spawn area ellipse (matches 2.5D vertical compression in ParticleSystem)
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(ep.x, ep.y, er, ery, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Direction vector line
      const tipX = ep.x + Math.cos(emitter.direction) * arrowLen;
      const tipY = ep.y + Math.sin(emitter.direction) * arrowLen;
      ctx.strokeStyle =
        this.hoveredHandle === 'emitter-dir' || this.gizmoDragging === 'emitter-dir' ? '#99f6e4' : '#2dd4bf';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(ep.x, ep.y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Offset guide tether back to entity pivot when offset != 0
      if (Math.abs(emitter.offsetX) > 2 || Math.abs(emitter.offsetY) > 2) {
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.3)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ep.x, ep.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (!entity.locked) {
        // Center draggable offset handle (diamond)
        ctx.save();
        ctx.translate(ep.x, ep.y);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle =
          this.hoveredHandle === 'emitter-offset' || this.gizmoDragging === 'emitter-offset' ? '#99f6e4' : hex;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1;
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();

        // Radius handle
        const rhx = ep.x + er;
        const rhy = ep.y;
        ctx.fillStyle =
          this.hoveredHandle === 'emitter-radius' || this.gizmoDragging === 'emitter-radius' ? '#99f6e4' : '#14b8a6';
        ctx.fillRect(rhx - 4, rhy - 4, 8, 8);
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1;
        ctx.strokeRect(rhx - 4, rhy - 4, 8, 8);

        // Direction aim tip handle
        ctx.fillStyle =
          this.hoveredHandle === 'emitter-dir' || this.gizmoDragging === 'emitter-dir' ? '#fef08a' : '#2dd4bf';
        ctx.beginPath();
        ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d0f13';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Live tooltips during hover/drag
        ctx.font = '10px JetBrains Mono, monospace';
        if (this.hoveredHandle === 'emitter-radius' || this.gizmoDragging === 'emitter-radius') {
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(rhx + 8, rhy - 10, 82, 16);
          ctx.fillStyle = '#99f6e4';
          ctx.fillText(`FX R:${Math.round(emitter.radius)}px`, rhx + 12, rhy + 2);
        } else if (this.hoveredHandle === 'emitter-dir' || this.gizmoDragging === 'emitter-dir') {
          const deg = Math.round((emitter.direction * 180) / Math.PI);
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(tipX + 8, tipY - 10, 68, 16);
          ctx.fillStyle = '#99f6e4';
          ctx.fillText(`DIR:${deg}\u00b0`, tipX + 12, tipY + 2);
        } else if (this.hoveredHandle === 'emitter-offset' || this.gizmoDragging === 'emitter-offset') {
          ctx.fillStyle = 'rgba(13, 15, 19, 0.88)';
          ctx.fillRect(ep.x + 10, ep.y - 22, 92, 16);
          ctx.fillStyle = '#99f6e4';
          ctx.fillText(`OFS:${Math.round(emitter.offsetX)},${Math.round(emitter.offsetY)}`, ep.x + 14, ep.y - 10);
        }
      }
    }

    if (entity.locked) {
      ctx.restore();
      return;
    }

    const tool = this.store.getTool();
    if (tool === 'move') {
      ctx.strokeStyle = this.hoveredHandle === 'move-x' ? '#fca5a5' : '#ef4444';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x + 8, p.y);
      ctx.lineTo(p.x + 56, p.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x + 62, p.y);
      ctx.lineTo(p.x + 52, p.y - 5);
      ctx.lineTo(p.x + 52, p.y + 5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = this.hoveredHandle === 'move-y' ? '#86efac' : '#22c55e';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 8);
      ctx.lineTo(p.x, p.y - 56);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 62);
      ctx.lineTo(p.x - 5, p.y - 52);
      ctx.lineTo(p.x + 5, p.y - 52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this.hoveredHandle === 'move-xy' ? '#93c5fd' : '#3b82f6';
      ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
    } else if (tool === 'rotate') {
      ctx.strokeStyle = this.hoveredHandle === 'rotate' || this.gizmoDragging === 'rotate' ? '#fcd34d' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 42, 0, Math.PI * 2);
      ctx.stroke();
      const hx = p.x + Math.cos(wt.rotation) * 42;
      const hy = p.y + Math.sin(wt.rotation) * 42;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (this.gizmoDragging === 'rotate' || this.hoveredHandle === 'rotate') {
        const deg = Math.round((wt.rotation * 180) / Math.PI);
        const label = `ROT:${deg}\u00b0${this.store.isSnapEnabled() ? ' SNAP' : ''}`;
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        const lw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(13, 15, 19, 0.92)';
        ctx.fillRect(hx + 10, hy - 8, lw, 16);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx + 10, hy - 8, lw, 16);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(label, hx + 15, hy + 3.5);
      }
    } else if (tool === 'scale') {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 42, p.y - 42);
      ctx.stroke();
      ctx.fillStyle = this.hoveredHandle === 'scale' || this.gizmoDragging === 'scale' ? '#e9d5ff' : '#a855f7';
      ctx.fillRect(p.x + 36, p.y - 48, 12, 12);
      if (this.gizmoDragging === 'scale' || this.hoveredHandle === 'scale') {
        const label = `SCL:${wt.scaleX.toFixed(2)}x${this.store.isSnapEnabled() ? ' SNAP' : ''}`;
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        const lw = ctx.measureText(label).width + 10;
        ctx.fillStyle = 'rgba(13, 15, 19, 0.92)';
        ctx.fillRect(p.x + 52, p.y - 50, lw, 16);
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(p.x + 52, p.y - 50, lw, 16);
        ctx.fillStyle = '#e9d5ff';
        ctx.fillText(label, p.x + 57, p.y - 38.5);
      }
    }

    ctx.restore();
  }

  unmount(): void {
    this.unsubStore?.();
    document.removeEventListener('click', this.closeContextMenuOnDocClick);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}

function isTypingInInput(ev: KeyboardEvent): boolean {
  const t = ev.target as HTMLElement | null;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16) || 0x38bdf8;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
