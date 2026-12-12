import {
  DepthComponent,
  SpriteComponent,
  TransformComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { serializeEntity, SerializedEntity } from '../world/SceneSerializer';
import { EditorStore, EditorTool, ViewportDisplayMode } from './EditorStore';

type GizmoHandle = 'none' | 'move-xy' | 'move-x' | 'move-y' | 'rotate' | 'scale';

export class Viewport {
  private root: HTMLElement | null = null;
  private canvasHost: HTMLElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private statusCoordsEl: HTMLElement | null = null;
  private statusZoomEl: HTMLElement | null = null;
  private unsubStore: (() => void) | null = null;

  private panDragging = false;
  private spaceDown = false;
  private gizmoDragging: GizmoHandle = 'none';
  private dragStartWorld = { x: 0, y: 0 };
  private dragStartScreen = { x: 0, y: 0 };
  private dragInitialEntity: SerializedEntity | null = null;
  private dragInitialCam = { x: 0, y: 0 };
  private tilePainting = false;
  private cursorWorld = { x: 0, y: 0 };
  private hoveredHandle: GizmoHandle = 'none';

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
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-origin>Origin</button>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-zoomfit>Reset Cam</button>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-vp-focus>Focus</button>
        </div>
      </div>
      <div class="pf-viewport-stage" data-vp-stage>
        <div class="pf-viewport-canvas-host" data-vp-canvas-host></div>
        <canvas class="pf-viewport-overlay" data-vp-overlay></canvas>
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
    this.statusCoordsEl = parent.querySelector('[data-vp-coords]');
    this.statusZoomEl = parent.querySelector('[data-vp-zoom]');

    if (!this.canvasHost || !this.overlayCanvas) {
      throw new Error('Viewport failed to create mount containers.');
    }

    this.bindEvents();
    this.unsubStore = this.store.subscribe(() => this.syncTopBarState());
    this.store.playController.subscribe(() => this.syncTopBarState());
    this.syncTopBarState();
    return this.canvasHost;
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
      const meta = this.store.getActiveSceneMeta();
      const cam = this.store.services.world.camera;
      cam.setZoom(1);
      if (meta) cam.setPosition(meta.camera.x, meta.camera.y);
    });

    this.root.querySelector('[data-vp-focus]')?.addEventListener('click', () => {
      const ent = this.store.getSelectedEntity();
      const tr = ent?.getComponent<TransformComponent>('transform');
      if (!tr) return;
      const proj = this.store.services.world.coordinates.project25D(tr.x, tr.y, tr.z);
      this.store.services.world.camera.setPosition(proj.x, proj.y);
    });

    // Keyboard space pan helper
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Drag & drop from Asset Browser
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
          payload.id.includes('lantern')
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
      const rect = overlay.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const world = this.store.services.world;
      const worldPt = world.coordinates.screenToWorld(sx, sy, world.camera);

      // Pan with Middle, Right button, or Space + Left
      if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && this.spaceDown)) {
        this.panDragging = true;
        this.dragStartScreen = { x: ev.clientX, y: ev.clientY };
        this.dragInitialCam = { x: world.camera.x, y: world.camera.y };
        overlay.setPointerCapture(ev.pointerId);
        return;
      }

      if (ev.button !== 0) return;

      // Tile Painting tool
      if (this.store.getTool() === 'tile') {
        this.tilePainting = true;
        this.paintAtWorld(worldPt.x, worldPt.y);
        overlay.setPointerCapture(ev.pointerId);
        return;
      }

      // Check Gizmo handles on currently selected entity
      const selected = this.store.getSelectedEntity();
      if (selected && !selected.locked && this.store.getTool() !== 'select') {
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

      // Otherwise pick entity under cursor
      const picked = this.pickEntityAtScreen(sx, sy);
      this.store.selectEntity(picked ? picked.id : null);

      // If picked & unlocked & move tool active, allow immediate center drag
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
        const dx = (ev.clientX - this.dragStartScreen.x) / world.camera.zoom;
        const dy = (ev.clientY - this.dragStartScreen.y) / world.camera.zoom;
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

        const snapVal = (v: number): number => {
          if (!this.store.isSnapEnabled()) return Math.round(v * 100) / 100;
          if (world.getProjectionMode() === 'isometric') return Math.round(v * 4) / 4;
          const gs = this.store.getGridSize();
          return Math.round(v / gs) * gs;
        };

        const dx = worldPt.x - this.dragStartWorld.x;
        const dy = worldPt.y - this.dragStartWorld.y;

        if (this.gizmoDragging === 'move-xy') {
          tr.x = snapVal(initTr.x + dx);
          tr.y = snapVal(initTr.y + dy);
        } else if (this.gizmoDragging === 'move-x') {
          tr.x = snapVal(initTr.x + dx);
        } else if (this.gizmoDragging === 'move-y') {
          tr.y = snapVal(initTr.y + dy);
        } else if (this.gizmoDragging === 'rotate') {
          const piv = world.coordinates.worldToScreen(initTr.x, initTr.y, world.camera, initTr.z);
          const a0 = Math.atan2(this.dragStartScreen.y - piv.y, this.dragStartScreen.x - piv.x);
          const a1 = Math.atan2(sy - piv.y, sx - piv.x);
          tr.rotation = Number((initTr.rotation + (a1 - a0)).toFixed(3));
        } else if (this.gizmoDragging === 'scale') {
          const distDelta = (sx - this.dragStartScreen.x - (sy - this.dragStartScreen.y)) * 0.008;
          const nextS = Math.max(0.2, Math.min(4, Number((initTr.scaleX + distDelta).toFixed(2))));
          tr.scaleX = nextS;
          tr.scaleY = nextS;
        }
        this.store.services.renderSync.sync();
        this.store.services.physicsSync.syncBodiesFromEntities();
        return;
      }

      const sel = this.store.getSelectedEntity();
      this.hoveredHandle = sel && !sel.locked ? this.hitTestGizmo(sel, sx, sy) : 'none';
    });

    const finishDrag = (): void => {
      if (this.gizmoDragging !== 'none' && this.dragInitialEntity) {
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
      this.tilePainting = false;
      this.gizmoDragging = 'none';
      this.dragInitialEntity = null;
    };

    overlay.addEventListener('pointerup', finishDrag);
    overlay.addEventListener('pointercancel', finishDrag);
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
      const tr = ent.getComponent<TransformComponent>('transform');
      if (!tr) continue;
      const spr = ent.getComponent<SpriteComponent>('sprite');
      const screen = world.coordinates.worldToScreen(tr.x, tr.y, world.camera, tr.z);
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
        const z = pixiSpr?.zIndex ?? tr.y;
        if (!best || z >= best.z) {
          best = { entity: ent, z };
        }
      }
    }
    return best?.entity ?? null;
  }

  private hitTestGizmo(entity: Entity, sx: number, sy: number): GizmoHandle {
    const tr = entity.getComponent<TransformComponent>('transform');
    if (!tr) return 'none';
    const world = this.store.services.world;
    const p = world.coordinates.worldToScreen(tr.x, tr.y, world.camera, tr.z);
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
    if (selected) {
      this.drawSelectionAndGizmo(ctx, selected);
    }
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
      const tr = ent?.getComponent<TransformComponent>('transform');
      if (!tr) continue;
      const p = world.coordinates.worldToScreen(tr.x, tr.y, cam, tr.z);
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
    const tr = entity.getComponent<TransformComponent>('transform');
    if (!tr) return;
    const world = this.store.services.world;
    const p = world.coordinates.worldToScreen(tr.x, tr.y, world.camera, tr.z);
    const spr = entity.getComponent<SpriteComponent>('sprite');
    const depth = entity.getComponent<DepthComponent>('depth');
    const pixiSpr = this.store.services.renderSync.getSpriteForEntity(entity.id);

    ctx.save();
    // Sprite selection bounding box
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

    // Depth sort baseline tick
    if (depth) {
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
      ctx.beginPath();
      ctx.moveTo(p.x - 14, p.y + depth.offset * world.camera.zoom);
      ctx.lineTo(p.x + 14, p.y + depth.offset * world.camera.zoom);
      ctx.stroke();
    }

    if (entity.locked) {
      ctx.restore();
      return;
    }

    const tool = this.store.getTool();
    if (tool === 'move') {
      // X axis (Red)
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

      // Y axis (Green)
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

      // Center free-move square
      ctx.fillStyle = this.hoveredHandle === 'move-xy' ? '#93c5fd' : '#3b82f6';
      ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
    } else if (tool === 'rotate') {
      ctx.strokeStyle = this.hoveredHandle === 'rotate' ? '#fcd34d' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 42, 0, Math.PI * 2);
      ctx.stroke();
      const hx = p.x + Math.cos(tr.rotation) * 42;
      const hy = p.y + Math.sin(tr.rotation) * 42;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (tool === 'scale') {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 42, p.y - 42);
      ctx.stroke();
      ctx.fillStyle = this.hoveredHandle === 'scale' ? '#e9d5ff' : '#a855f7';
      ctx.fillRect(p.x + 36, p.y - 48, 12, 12);
    }

    ctx.restore();
  }

  unmount(): void {
    this.unsubStore?.();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}

function isTypingInInput(ev: KeyboardEvent): boolean {
  const t = ev.target as HTMLElement | null;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
}
