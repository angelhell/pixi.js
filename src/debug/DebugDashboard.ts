import { AssetManager } from '../assets/AssetManager';
import { AudioManager } from '../audio/AudioManager';
import { Engine } from '../core/Engine';
import { QualityPreset } from '../core/EngineConfig';
import { FogSystem } from '../effects/Fog/FogSystem';
import { LightingSystem } from '../effects/Lighting/LightingSystem';
import { ParticleSystem } from '../effects/Particles/ParticleSystem';
import { EntityManager } from '../entities/EntityManager';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { IRenderBackend } from '../rendering/Renderer';
import { SceneManager } from '../world/SceneManager';
import { World } from '../world/World';
import { AnimationInspector } from './AnimationInspector';
import { AssetBrowser } from './AssetBrowser';
import { CollisionVisualizer } from './CollisionVisualizer';
import { SceneInspector } from './SceneInspector';

export type DebugTabId = 'metrics' | 'inspector' | 'assets' | 'animation';

export interface DebugDashboardDeps {
  engine: Engine;
  renderer: IRenderBackend;
  world: World;
  sceneManager: SceneManager;
  entities: EntityManager;
  physics: PhysicsWorld;
  assets: AssetManager;
  lighting: LightingSystem;
  particles: ParticleSystem;
  fog: FogSystem;
  audio: AudioManager;
  onExportTiled?: () => string;
  onImportTiled?: (json: string) => void;
  onSaveSlot?: () => Promise<void>;
  onLoadSlot?: () => Promise<void>;
}

export class DebugDashboard {
  public readonly visualizer: CollisionVisualizer;
  private readonly sceneInspector: SceneInspector;
  private readonly assetBrowser: AssetBrowser;
  private readonly animationInspector: AnimationInspector;

  private root: HTMLElement | null = null;
  private contentEl: HTMLElement | null = null;
  private metricsGrid: HTMLElement | null = null;
  private activeTab: DebugTabId = 'metrics';
  private open = false;
  private metricTimer = 0;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  constructor(private readonly deps: DebugDashboardDeps) {
    this.visualizer = new CollisionVisualizer(
      deps.renderer,
      deps.world,
      deps.entities,
      deps.physics
    );
    this.sceneInspector = new SceneInspector(deps.entities, deps.renderer);
    this.assetBrowser = new AssetBrowser(deps.assets);
    this.animationInspector = new AnimationInspector(deps.entities);
  }

  mount(parent: HTMLElement): void {
    if (this.root) return;
    const panel = document.createElement('aside');
    panel.id = 'pixi25d-debug-drawer';
    panel.className =
      'fixed top-14 right-3 bottom-3 w-80 z-40 rounded-xl bg-slate-950/92 backdrop-blur-md border border-slate-800 shadow-2xl flex flex-col overflow-hidden hidden';

    // Top bar
    const header = document.createElement('div');
    header.className = 'px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between';
    const title = document.createElement('div');
    title.className = 'text-xs font-semibold text-slate-100 tracking-wide';
    title.textContent = 'Engine Inspector';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'text-xs text-slate-400 hover:text-slate-100 px-1.5 py-0.5 rounded hover:bg-slate-800';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => this.setOpen(false));
    header.appendChild(title);
    header.appendChild(closeBtn);
    panel.appendChild(header);

    // Tabs
    const tabBar = document.createElement('div');
    tabBar.className = 'grid grid-cols-4 border-b border-slate-800 bg-slate-900/60';
    const tabs: Array<{ id: DebugTabId; label: string }> = [
      { id: 'metrics', label: 'Engine' },
      { id: 'inspector', label: 'Scene' },
      { id: 'assets', label: 'Assets' },
      { id: 'animation', label: 'Anim' },
    ];

    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.debugTab = t.id;
      btn.textContent = t.label;
      btn.className = 'py-2 text-xs font-medium border-b-2 transition-colors';
      btn.addEventListener('click', () => {
        this.activeTab = t.id;
        this.updateTabStyles(tabBar);
        this.renderActiveTab();
      });
      tabBar.appendChild(btn);
    }
    panel.appendChild(tabBar);

    const content = document.createElement('div');
    content.className = 'flex-1 overflow-y-auto p-3.5';
    panel.appendChild(content);

    parent.appendChild(panel);
    this.root = panel;
    this.contentEl = content;
    this.updateTabStyles(tabBar);
    this.renderActiveTab();
  }

  setOpen(open: boolean): void {
    this.open = open;
    if (this.root) {
      this.root.classList.toggle('hidden', !open);
    }
    if (open) {
      this.renderActiveTab();
    }
  }

  toggle(): boolean {
    this.setOpen(!this.open);
    return this.open;
  }

  isOpen(): boolean {
    return this.open;
  }

  update(dt: number): void {
    this.visualizer.update();
    if (!this.open) return;

    this.metricTimer += dt;
    if (this.metricTimer >= 0.25) {
      this.metricTimer = 0;
      if (this.activeTab === 'metrics' && this.metricsGrid) {
        this.refreshMetricsValues();
      }
    }
  }

  private updateTabStyles(tabBar: HTMLElement): void {
    const buttons = tabBar.querySelectorAll<HTMLButtonElement>('button[data-debug-tab]');
    for (const btn of buttons) {
      const active = btn.dataset.debugTab === this.activeTab;
      btn.className = active
        ? 'py-2 text-xs font-semibold text-amber-300 border-b-2 border-amber-400 bg-slate-900/90'
        : 'py-2 text-xs font-medium text-slate-400 border-b-2 border-transparent hover:text-slate-200';
    }
  }

  private renderActiveTab(): void {
    if (!this.contentEl) return;
    this.metricsGrid = null;

    if (this.activeTab === 'metrics') {
      this.renderMetricsTab(this.contentEl);
    } else if (this.activeTab === 'inspector') {
      this.sceneInspector.render(this.contentEl);
    } else if (this.activeTab === 'assets') {
      this.assetBrowser.render(this.contentEl);
    } else if (this.activeTab === 'animation') {
      this.animationInspector.render(this.contentEl);
    }
  }

  private renderMetricsTab(container: HTMLElement): void {
    container.innerHTML = '';

    // Live metrics grid
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 gap-2 mb-4';
    this.metricsGrid = grid;
    container.appendChild(grid);
    this.refreshMetricsValues();

    // Quality & Atmosphere controls
    const ctrlTitle = document.createElement('div');
    ctrlTitle.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider mb-2';
    ctrlTitle.textContent = 'Quality & Atmosphere';
    container.appendChild(ctrlTitle);

    const ctrlBox = document.createElement('div');
    ctrlBox.className = 'space-y-2.5 mb-4 p-3 rounded-lg bg-slate-900/90 border border-slate-800';

    // Quality preset
    const qRow = document.createElement('label');
    qRow.className = 'flex items-center justify-between text-xs text-slate-300';
    qRow.innerHTML = '<span>Quality</span>';
    const qSelect = document.createElement('select');
    qSelect.className = 'px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200';
    for (const preset of ['low', 'medium', 'high', 'ultra'] as QualityPreset[]) {
      const opt = document.createElement('option');
      opt.value = preset;
      opt.textContent = preset;
      opt.selected = this.deps.engine.config.quality === preset;
      qSelect.appendChild(opt);
    }
    qSelect.addEventListener('change', () => {
      this.deps.engine.setQuality(qSelect.value as QualityPreset);
    });
    qRow.appendChild(qSelect);
    ctrlBox.appendChild(qRow);

    // Color grade
    const gRow = document.createElement('label');
    gRow.className = 'flex items-center justify-between text-xs text-slate-300';
    gRow.innerHTML = '<span>Color Grade</span>';
    const gSelect = document.createElement('select');
    gSelect.className = 'px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200';
    for (const preset of ['twilight', 'golden', 'storm', 'clear'] as ColorGradePreset[]) {
      const opt = document.createElement('option');
      opt.value = preset;
      opt.textContent = preset;
      opt.selected = this.deps.fog.getColorGradePreset() === preset;
      gSelect.appendChild(opt);
    }
    gSelect.addEventListener('change', () => {
      this.deps.fog.setColorGradePreset(gSelect.value as ColorGradePreset);
    });
    gRow.appendChild(gSelect);
    ctrlBox.appendChild(gRow);

    // Toggles
    ctrlBox.appendChild(
      this.makeCheckbox('Dynamic Lighting', this.deps.lighting.isEnabled(), (v) => {
        this.deps.lighting.setEnabled(v);
      })
    );
    ctrlBox.appendChild(
      this.makeCheckbox('Atmospheric Fog', this.deps.fog.isFogEnabled(), (v) => {
        this.deps.fog.setFogEnabled(v);
        this.deps.fog.applyQuality(this.deps.engine.getQuality());
      })
    );
    ctrlBox.appendChild(
      this.makeCheckbox('Rain Weather', this.deps.particles.rainEnabled, (v) => {
        this.deps.particles.rainEnabled = v;
      })
    );
    ctrlBox.appendChild(
      this.makeCheckbox('Collider Overlay', this.visualizer.flags.enabled, (v) => {
        this.visualizer.setEnabled(v);
      })
    );
    ctrlBox.appendChild(
      this.makeCheckbox('2.5D / Iso Grid', this.visualizer.flags.grid, (v) => {
        this.visualizer.flags.grid = v;
        if (v && !this.visualizer.flags.enabled) {
          this.visualizer.setEnabled(true);
        }
      })
    );
    container.appendChild(ctrlBox);

    // Tiled & Persistence actions
    const ioTitle = document.createElement('div');
    ioTitle.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider mb-2';
    ioTitle.textContent = 'Map & State Tools';
    container.appendChild(ioTitle);

    const btnGrid = document.createElement('div');
    btnGrid.className = 'grid grid-cols-2 gap-2';

    const saveBtn = this.makeActionBtn('Save Slot', async () => {
      await this.deps.onSaveSlot?.();
    });
    const loadBtn = this.makeActionBtn('Load Slot', async () => {
      await this.deps.onLoadSlot?.();
    });
    btnGrid.appendChild(saveBtn);
    btnGrid.appendChild(loadBtn);

    if (this.deps.onExportTiled) {
      const exportBtn = this.makeActionBtn('Export Tiled JSON', () => {
        const json = this.deps.onExportTiled?.() ?? '{}';
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.deps.sceneManager.getCurrentScene()?.id ?? 'scene'}.tiled.json`;
        a.click();
        URL.revokeObjectURL(url);
      });
      btnGrid.appendChild(exportBtn);
    }

    if (this.deps.onImportTiled) {
      const importBtn = this.makeActionBtn('Import Tiled JSON', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.addEventListener('change', async () => {
          const file = input.files?.[0];
          if (!file) return;
          const text = await file.text();
          this.deps.onImportTiled?.(text);
        });
        input.click();
      });
      btnGrid.appendChild(importBtn);
    }

    const screenshotBtn = this.makeActionBtn('Capture PNG', () => {
      const canvas = this.deps.renderer.getCanvas();
      if (!canvas) return;
      this.deps.renderer.render();
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.deps.sceneManager.getCurrentScene()?.id ?? 'pixi25d'}-screenshot.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    });
    btnGrid.appendChild(screenshotBtn);

    const recordBtn = this.makeActionBtn(
      this.mediaRecorder ? 'Stop Video' : 'Record WebM',
      () => {
        if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
          this.mediaRecorder.stop();
          return;
        }
        const canvas = this.deps.renderer.getCanvas();
        if (!canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
          return;
        }
        this.recordedChunks = [];
        const stream = canvas.captureStream(60);
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType });
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) this.recordedChunks.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(this.recordedChunks, { type: mimeType });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${this.deps.sceneManager.getCurrentScene()?.id ?? 'pixi25d'}-clip.webm`;
          a.click();
          URL.revokeObjectURL(url);
          this.mediaRecorder = null;
          recordBtn.textContent = 'Record WebM';
        };
        this.mediaRecorder = recorder;
        recorder.start(250);
        recordBtn.textContent = 'Stop Video';
      }
    );
    btnGrid.appendChild(recordBtn);

    container.appendChild(btnGrid);
  }

  private refreshMetricsValues(): void {
    if (!this.metricsGrid) return;
    const snap = this.deps.engine.getSnapshot();
    const diag = this.deps.renderer.getDiagnostics();
    const cam = this.deps.world.camera;
    const particles = this.deps.particles.getActiveParticleCount();

    const cards: Array<[string, string]> = [
      ['FPS', `${snap.loop.fps}`],
      ['Frame Time', `${snap.loop.frameTimeMs.toFixed(1)} ms`],
      ['Draw Calls', `${diag.estimatedDrawCalls}`],
      ['Active Sprites', `${diag.activeSprites}`],
      ['Textures', `${diag.textureCount} (${diag.estimatedTextureMemoryMB} MB)`],
      ['Particles', `${particles}`],
      ['Camera', `${Math.round(cam.x)}, ${Math.round(cam.y)}`],
      ['Projection', `${this.deps.world.getProjectionMode()}`],
    ];

    this.metricsGrid.innerHTML = '';
    for (const [label, value] of cards) {
      const cell = document.createElement('div');
      cell.className = 'p-2 rounded bg-slate-900/90 border border-slate-800';
      const l = document.createElement('div');
      l.className = 'text-[10px] uppercase tracking-wider text-slate-400';
      l.textContent = label;
      const v = document.createElement('div');
      v.className = 'text-xs font-mono font-medium text-slate-100 tabular-nums mt-0.5 truncate';
      v.textContent = value;
      cell.appendChild(l);
      cell.appendChild(v);
      this.metricsGrid.appendChild(cell);
    }
  }

  private makeCheckbox(labelText: string, initial: boolean, onChange: (checked: boolean) => void): HTMLElement {
    const label = document.createElement('label');
    label.className = 'flex items-center justify-between text-xs text-slate-300 cursor-pointer';
    const span = document.createElement('span');
    span.textContent = labelText;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = initial;
    cb.className = 'accent-amber-400';
    cb.addEventListener('change', () => onChange(cb.checked));
    label.appendChild(span);
    label.appendChild(cb);
    return label;
  }

  private makeActionBtn(text: string, onClick: () => void | Promise<void>): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.className =
      'px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors';
    btn.addEventListener('click', () => {
      void onClick();
    });
    return btn;
  }

  destroy(): void {
    this.visualizer.destroy();
    this.root?.remove();
    this.root = null;
    this.contentEl = null;
    this.metricsGrid = null;
  }
}
