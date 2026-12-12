import { QualityPreset } from '../core/EngineConfig';
import { EditorStore } from './EditorStore';

export class DiagnosticsPanel {
  private container: HTMLElement | null = null;
  private timer: number | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.render();
    this.timer = window.setInterval(() => this.render(), 450);
  }

  unmount(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.container = null;
  }

  private render(): void {
    if (!this.container) return;
    const snap = this.store.services.engine.getSnapshot();
    const diag = this.store.services.renderer.getDiagnostics();
    const world = this.store.services.world;
    const entities = this.store.services.entities.getAll();
    const bodies = this.store.services.physics.getDebugPrimitives();
    const depthRows = this.store.services.renderSync.getLastDepthOrder();

    this.container.innerHTML = `
      <div class="grid grid-cols-2 h-full overflow-hidden divide-x divide-[var(--pf-border)]">
        <div class="p-2.5 overflow-y-auto">
          <div class="flex items-center justify-between mb-2">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Engine Telemetry</span>
            <select class="pf-select !w-[104px] !h-[21px]" data-diag-quality>
              ${(['low', 'medium', 'high'] as QualityPreset[])
                .map((q) => `<option value="${q}" ${this.store.services.engine.config.quality === q ? 'selected' : ''}>Quality: ${q}</option>`)
                .join('')}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] pf-num">
            <div class="text-[var(--pf-text-dim)]">FPS / Frame</div><div>${snap.loop.fps.toFixed(1)} FPS (${snap.loop.frameTimeMs.toFixed(2)} ms)</div>
            <div class="text-[var(--pf-text-dim)]">Renderer</div><div>${diag.backend} (${diag.width}x${diag.height})</div>
            <div class="text-[var(--pf-text-dim)]">Active Entities</div><div>${entities.length}</div>
            <div class="text-[var(--pf-text-dim)]">Rendered Sprites</div><div>${diag.activeSprites} (Containers: ${diag.containerCount})</div>
            <div class="text-[var(--pf-text-dim)]">Textures / VRAM</div><div>${diag.textureCount} (~${diag.estimatedTextureMemoryMB} MB)</div>
            <div class="text-[var(--pf-text-dim)]">Est. Draw Calls</div><div>${diag.estimatedDrawCalls}</div>
            <div class="text-[var(--pf-text-dim)]">Physics Bodies</div><div>${bodies.length}</div>
            <div class="text-[var(--pf-text-dim)]">Camera</div><div>X:${world.camera.x.toFixed(0)} Y:${world.camera.y.toFixed(0)} (${Math.round(world.camera.zoom * 100)}%)</div>
          </div>
          <div class="flex items-center gap-2 mt-2.5">
            <button class="pf-btn pf-btn-surface ${this.store.isCollidersVisible() ? 'pf-btn-active' : ''}" data-diag-col>Show Colliders</button>
            <button class="pf-btn pf-btn-surface ${this.store.isDepthOverlayVisible() ? 'pf-btn-active' : ''}" data-diag-depth>Show Depth Overlay</button>
          </div>
        </div>

        <div class="p-2.5 flex flex-col overflow-hidden">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)] mb-1.5">2.5D Depth Sort Order (Back -&gt; Front)</div>
          <div class="flex-1 overflow-y-auto font-mono text-[10px] border border-[var(--pf-border)] rounded bg-[var(--pf-void)]">
            <div class="grid grid-cols-[36px_1fr_54px_48px_62px] px-2 py-1 border-b border-[var(--pf-border)] text-[var(--pf-text-muted)] bg-[var(--pf-shell)]">
              <span>#</span><span>Entity</span><span>Proj Y</span><span>Off</span><span>zIndex</span>
            </div>
            ${depthRows
              .map(
                (r, idx) => `
                  <div class="grid grid-cols-[36px_1fr_54px_48px_62px] px-2 py-0.5 border-b border-white/[0.03] hover:bg-[var(--pf-hover)] cursor-pointer ${
                    r.entityId === this.store.getSelectedEntityId() ? 'bg-[var(--pf-accent-muted)] text-blue-300' : 'text-[var(--pf-text-dim)]'
                  }" data-depth-select="${r.entityId}">
                    <span>${idx + 1}</span>
                    <span class="truncate">${escapeHtml(r.name)}</span>
                    <span>${r.projectedY.toFixed(0)}</span>
                    <span>${r.depthOffset}</span>
                    <span class="text-amber-400">${r.zIndex.toFixed(0)}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    this.container.querySelector<HTMLSelectElement>('[data-diag-quality]')?.addEventListener('change', (ev) => {
      this.store.services.engine.setQuality((ev.target as HTMLSelectElement).value as QualityPreset);
    });
    this.container.querySelector('[data-diag-col]')?.addEventListener('click', () => {
      this.store.toggleColliders();
      this.render();
    });
    this.container.querySelector('[data-diag-depth]')?.addEventListener('click', () => {
      this.store.toggleDepthOverlay();
      this.render();
    });
    this.container.querySelectorAll('[data-depth-select]').forEach((row) => {
      row.addEventListener('click', () => {
        this.store.selectEntity(Number(row.getAttribute('data-depth-select')));
      });
    });
  }
}

export class SceneInfoPanel {
  private container: HTMLElement | null = null;
  private unsub: (() => void) | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.unsub = this.store.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.container = null;
  }

  private render(): void {
    if (!this.container) return;
    const meta = this.store.runtimeScene.getActiveSceneData() ?? this.store.getActiveSceneMeta();
    const world = this.store.services.world;
    const bounds = world.getBounds();

    this.container.innerHTML = `
      <div class="grid grid-cols-3 gap-4 p-3 h-full overflow-y-auto text-[11px]">
        <div class="space-y-1.5">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Scene Configuration</div>
          <div class="pf-num text-[var(--pf-text-dim)]">ID: <span class="text-[var(--pf-text)]">${escapeHtml(meta?.id ?? '')}</span></div>
          <div class="pf-num text-[var(--pf-text-dim)]">Name: <span class="text-[var(--pf-text)]">${escapeHtml(meta?.name ?? '')}</span></div>
          <div class="pf-num text-[var(--pf-text-dim)]">Projection: <span class="text-blue-400">${world.getProjectionMode()}</span></div>
          <div class="pf-num text-[var(--pf-text-dim)]">World Bounds: <span class="text-[var(--pf-text)]">${bounds.width} x ${bounds.height}</span></div>
        </div>
        <div class="space-y-1.5">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Tile Grid &amp; Parallax</div>
          <div class="pf-num text-[var(--pf-text-dim)]">Grid Dimensions: ${meta?.tileLayer.width ?? 0} x ${meta?.tileLayer.height ?? 0} tiles</div>
          <div class="pf-num text-[var(--pf-text-dim)]">Tile Size: ${meta?.tileLayer.tileWidth ?? 0} x ${meta?.tileLayer.tileHeight ?? 0} px</div>
          <div class="pf-num text-[var(--pf-text-dim)]">Far Parallax: (${meta?.parallax.farFactorX ?? 0}, ${meta?.parallax.farFactorY ?? 0})</div>
          <div class="pf-num text-[var(--pf-text-dim)]">Mid Parallax: (${meta?.parallax.midFactorX ?? 0}, ${meta?.parallax.midFactorY ?? 0})</div>
        </div>
        <div class="space-y-2">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Tile Painting Palette</div>
          <div class="text-[var(--pf-text-muted)]">Select Tile Brush (T) in top toolbar to paint ground tiles directly inside the viewport.</div>
          <div class="flex gap-1.5">
            <button class="pf-btn pf-btn-surface ${this.store.getActiveTileGid() === 1 ? 'pf-btn-active' : ''}" data-si-tile="1">Moss / Inner</button>
            <button class="pf-btn pf-btn-surface ${this.store.getActiveTileGid() === 2 ? 'pf-btn-active' : ''}" data-si-tile="2">Cobble / Flagstone</button>
          </div>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-si-tile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setActiveTileGid(Number(btn.getAttribute('data-si-tile')));
        this.store.setTool('tile');
      });
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
