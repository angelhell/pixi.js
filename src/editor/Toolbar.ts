import { EditorStore, EditorTool } from './EditorStore';
import { ICONS } from './icons';

export interface ToolbarCallbacks {
  onOpenProjectModal: () => void;
  onOpenSaveSlotsModal: () => void;
  onNewSceneModal: () => void;
  onExportJsonModal: () => void;
  onImportJsonModal: () => void;
  onTogglePanel: (panel: 'left' | 'right' | 'bottom') => void;
  onResetLayout: () => void;
}

export class Toolbar {
  private root: HTMLElement | null = null;
  private openMenu: string | null = null;
  private fpsEl: HTMLElement | null = null;
  private zoomBtnEl: HTMLElement | null = null;
  private unsubStore: (() => void) | null = null;
  private unsubPlay: (() => void) | null = null;

  constructor(
    private readonly store: EditorStore,
    private readonly callbacks: ToolbarCallbacks
  ) {}

  mount(parent: HTMLElement): void {
    this.root = parent;
    this.unsubStore = this.store.subscribe(() => this.render());
    this.unsubPlay = this.store.playController.subscribe(() => this.render());
    document.addEventListener('click', this.handleDocClick);
    this.render();
  }

  unmount(): void {
    this.unsubStore?.();
    this.unsubPlay?.();
    document.removeEventListener('click', this.handleDocClick);
    this.root = null;
  }

  updatePerf(fps: number, entityCount: number): void {
    if (this.fpsEl) {
      this.fpsEl.textContent = `${fps.toFixed(0)} FPS · ${entityCount} ENT`;
    }
    if (this.zoomBtnEl) {
      this.zoomBtnEl.textContent = `${Math.round(this.store.services.world.camera.zoom * 100)}%`;
    }
  }

  private handleDocClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest('[data-menu-wrap]')) return;
    if (this.openMenu !== null) {
      this.openMenu = null;
      this.render();
    }
  };

  private render(): void {
    if (!this.root) return;
    const project = this.store.getProject();
    const activeScene = this.store.getActiveSceneMeta();
    const tool = this.store.getTool();
    const playState = this.store.playController.getState();
    const isPlaying = playState.mode === 'play';
    const zoomPct = Math.round(this.store.services.world.camera.zoom * 100);

    this.root.innerHTML = `
      <div class="pf-toolbar-group">
        <div class="pf-brand">
          ${ICONS.logo}
          <span class="pf-brand-name">PIXI FORGE</span>
          <span class="pf-project-name" title="${escapeAttr(project.name)}">${escapeHtml(project.name)}${
      this.store.isDirty() ? ' *' : ''
    }</span>
        </div>

        ${this.renderDropdown('file', 'File', [
          { label: 'Save Slots Manager...', action: 'open-save-slots', shortcut: 'Ctrl+Shift+S' },
          { label: 'Open / Manage Projects...', action: 'open-project', shortcut: '' },
          { label: 'New Scene...', action: 'new-scene', shortcut: '' },
          { sep: true },
          { label: 'Save Project', action: 'save', shortcut: 'Ctrl+S' },
          { label: 'Export Project JSON...', action: 'export-json', shortcut: '' },
          { label: 'Import Project / Tiled JSON...', action: 'import-json', shortcut: '' },
        ])}

        ${this.renderDropdown('edit', 'Edit', [
          { label: 'Undo', action: 'undo', shortcut: 'Ctrl+Z' },
          { label: 'Redo', action: 'redo', shortcut: 'Ctrl+Y' },
          { sep: true },
          { label: 'Duplicate Selected', action: 'duplicate', shortcut: 'Ctrl+D' },
          { label: 'Focus Selected', action: 'focus-selected', shortcut: 'F' },
          { label: 'Delete Selected', action: 'delete', shortcut: 'Del' },
        ])}

        ${this.renderDropdown('view', 'View', [
          { label: 'Toggle Grid Overlay', action: 'toggle-grid', shortcut: 'G' },
          { label: 'Toggle Grid Snapping', action: 'snap', shortcut: '' },
          { label: 'Toggle Physics Colliders', action: 'toggle-colliders', shortcut: '' },
          { label: 'Toggle Depth Sort Overlay', action: 'toggle-depth', shortcut: '' },
          { sep: true },
          { label: 'Reset Camera & Zoom', action: 'zoom-fit', shortcut: '' },
        ])}

        ${this.renderDropdown('scene', 'Scene', [
          ...project.scenes.map((s) => ({
            label: `${s.id === project.activeSceneId ? '> ' : '  '}${s.name} (${s.projectionMode === 'isometric' ? 'Iso' : '2.5D'})`,
            action: `switch-scene:${s.id}`,
            shortcut: '',
          })),
          { sep: true },
          { label: 'Inspect World & Bounds', action: 'inspect-scene', shortcut: '' },
          { label: 'Lighting & Atmosphere', action: 'tab-lighting', shortcut: '' },
          { label: 'Keyframe Timeline', action: 'tab-timeline', shortcut: '' },
          { label: 'Diagnostics & Telemetry', action: 'tab-diagnostics', shortcut: '' },
        ])}

        ${this.renderDropdown('layout', 'Layout', [
          { label: 'Toggle Scene Hierarchy', action: 'toggle-left', shortcut: '' },
          { label: 'Toggle Inspector', action: 'toggle-right', shortcut: '' },
          { label: 'Toggle Bottom Dock', action: 'toggle-bottom', shortcut: '' },
          { sep: true },
          { label: 'Reset Default Workspace', action: 'reset-layout', shortcut: '' },
        ])}
      </div>

      <div class="pf-toolbar-group">
        <button class="pf-btn" data-tb="undo" title="Undo (${this.store.history.getUndoLabel() ?? 'Nothing'})" ${
      this.store.history.canUndo() ? '' : 'disabled'
    }>${ICONS.undo}</button>
        <button class="pf-btn" data-tb="redo" title="Redo (${this.store.history.getRedoLabel() ?? 'Nothing'})" ${
      this.store.history.canRedo() ? '' : 'disabled'
    }>${ICONS.redo}</button>
        <button class="pf-btn pf-btn-surface !px-2" data-tb="save" title="Save Project (Ctrl+S)">${ICONS.save}<span>Save</span></button>
        <button class="pf-btn pf-btn-surface !px-2" data-tb="open-save-slots" title="Scene Save Slots Manager (Ctrl+Shift+S)">${ICONS.slots}<span>Slots</span></button>

        <div class="pf-divider-v"></div>

        ${this.toolBtn('select', 'Select (Q)', ICONS.select, tool)}
        ${this.toolBtn('move', 'Move Gizmo (W)', ICONS.move, tool)}
        ${this.toolBtn('rotate', 'Rotate Gizmo (E)', ICONS.rotate, tool)}
        ${this.toolBtn('scale', 'Scale Gizmo (R)', ICONS.scale, tool)}
        ${this.toolBtn('tile', 'Tile Brush (T)', ICONS.tile, tool)}

        <div class="pf-divider-v"></div>

        <button class="pf-btn ${this.store.isGridEnabled() ? 'pf-btn-active' : ''}" data-tb="grid" title="Toggle Grid (G)">
          ${ICONS.grid}
        </button>
        <button class="pf-btn ${this.store.isSnapEnabled() ? 'pf-btn-active' : ''}" data-tb="snap" title="Toggle Snap">
          ${ICONS.snap}
        </button>
        <select class="pf-select !w-[58px] !h-[24px] font-mono" data-tb-gridsize title="Grid Size">
          ${[16, 32, 48, 64, 96].map((sz) => `<option value="${sz}" ${this.store.getGridSize() === sz ? 'selected' : ''}>${sz}px</option>`).join('')}
        </select>

        <div class="pf-divider-v"></div>

        <div class="flex items-center border border-[var(--pf-border)] rounded bg-[var(--pf-panel)] h-[24px]">
          <button class="pf-icon-btn !h-[22px] !w-[20px]" data-tb="zoom-out" title="Zoom Out">-</button>
          <button class="pf-btn !h-[22px] !px-1.5 font-mono text-[10px]" data-tb="zoom-reset" data-tb-zoomval title="Reset Zoom 100%">${zoomPct}%</button>
          <button class="pf-icon-btn !h-[22px] !w-[20px]" data-tb="zoom-in" title="Zoom In">+</button>
          <button class="pf-btn !h-[22px] !px-1.5 border-l border-[var(--pf-border)] rounded-none text-[10px]" data-tb="zoom-fit" title="Center Camera">Fit</button>
        </div>

        <div class="pf-divider-v"></div>

        <select class="pf-select !w-[132px] !h-[24px]" data-tb-scene title="Active Scene">
          ${project.scenes
            .map(
              (s) =>
                `<option value="${s.id}" ${s.id === activeScene?.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
            )
            .join('')}
        </select>

        ${
          !isPlaying
            ? `<button class="pf-btn pf-btn-play" data-tb="play" title="Run Scene in Play Mode (F5)">${ICONS.play}<span>Play</span></button>`
            : `<button class="pf-btn pf-btn-surface" data-tb="pause">${
                playState.playStatus === 'paused' ? ICONS.play : ICONS.pause
              }<span>${playState.playStatus === 'paused' ? 'Resume' : 'Pause'}</span></button>
               <button class="pf-btn pf-btn-surface" data-tb="restart">${ICONS.restart}</button>
               <button class="pf-btn pf-btn-stop" data-tb="stop">${ICONS.stop}<span>Stop</span></button>`
        }

        <div class="pf-divider-v"></div>
        <span class="pf-num text-[11px] text-[var(--pf-text-dim)] px-1 whitespace-nowrap shrink-0" data-tb-perf>60 FPS · 0 ENT</span>
      </div>
    `;

    this.fpsEl = this.root.querySelector('[data-tb-perf]');
    this.zoomBtnEl = this.root.querySelector('[data-tb-zoomval]');

    this.root.querySelectorAll('[data-menu-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-menu-btn');
        this.openMenu = this.openMenu === id ? null : id;
        this.render();
      });
    });

    this.root.querySelectorAll('[data-menu-action]').forEach((item) => {
      item.addEventListener('click', () => {
        const act = item.getAttribute('data-menu-action') ?? '';
        this.openMenu = null;
        this.handleAction(act);
      });
    });

    this.root.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-tool') as EditorTool;
        this.store.setTool(t);
      });
    });

    this.root.querySelectorAll('[data-tb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-tb') ?? '';
        this.handleAction(act);
      });
    });

    this.root.querySelector('[data-tb-gridsize]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLSelectElement).value);
      this.store.setGridSize(val);
    });

    this.root.querySelector('[data-tb-scene]')?.addEventListener('change', (ev) => {
      const id = (ev.target as HTMLSelectElement).value;
      this.store.loadSceneById(id);
    });
  }

  private handleAction(action: string): void {
    if (action.startsWith('switch-scene:')) {
      this.store.loadSceneById(action.slice('switch-scene:'.length));
      return;
    }

    switch (action) {
      case 'open-save-slots':
        this.callbacks.onOpenSaveSlotsModal();
        break;
      case 'open-project':
        this.callbacks.onOpenProjectModal();
        break;
      case 'new-scene':
        this.callbacks.onNewSceneModal();
        break;
      case 'export-json':
        this.callbacks.onExportJsonModal();
        break;
      case 'import-json':
        this.callbacks.onImportJsonModal();
        break;
      case 'save':
        void this.store.saveProject();
        break;
      case 'undo':
        this.store.history.undo();
        break;
      case 'redo':
        this.store.history.redo();
        break;
      case 'duplicate': {
        const sel = this.store.getSelectedEntityId();
        if (sel !== null) this.store.duplicateEntity(sel);
        break;
      }
      case 'focus-selected':
        this.store.focusSelectedEntity();
        break;
      case 'delete': {
        const sel = this.store.getSelectedEntityId();
        if (sel !== null) this.store.deleteEntity(sel);
        break;
      }
      case 'grid':
      case 'toggle-grid':
        this.store.toggleGrid();
        break;
      case 'snap':
        this.store.toggleSnap();
        break;
      case 'toggle-colliders':
        this.store.toggleColliders();
        break;
      case 'toggle-depth':
        this.store.toggleDepthOverlay();
        break;
      case 'zoom-in':
        this.store.setCameraZoom(this.store.services.world.camera.zoom * 1.15);
        break;
      case 'zoom-out':
        this.store.setCameraZoom(this.store.services.world.camera.zoom * 0.85);
        break;
      case 'zoom-reset':
        this.store.setCameraZoom(1);
        break;
      case 'zoom-fit':
        this.store.resetCameraView();
        break;
      case 'toggle-left':
        this.callbacks.onTogglePanel('left');
        break;
      case 'toggle-right':
        this.callbacks.onTogglePanel('right');
        break;
      case 'toggle-bottom':
        this.callbacks.onTogglePanel('bottom');
        break;
      case 'reset-layout':
        this.callbacks.onResetLayout();
        break;
      case 'inspect-scene':
        this.store.selectEntity(null);
        break;
      case 'tab-lighting':
        this.store.setBottomTab('lighting');
        break;
      case 'tab-timeline':
        this.store.setBottomTab('timeline');
        break;
      case 'tab-diagnostics':
        this.store.setBottomTab('diagnostics');
        break;
      case 'play':
      case 'play-fullscreen':
        this.store.syncCurrentSceneIntoProject();
        this.store.playController.play(undefined, true);
        break;
      case 'pause':
        this.store.playController.togglePause();
        break;
      case 'restart':
        this.store.playController.restart();
        break;
      case 'stop':
        this.store.playController.stop();
        break;
    }
    this.render();
  }

  private toolBtn(id: EditorTool, title: string, icon: string, active: EditorTool): string {
    return `<button class="pf-btn ${active === id ? 'pf-btn-active' : ''}" data-tool="${id}" title="${title}">${icon}</button>`;
  }

  private renderDropdown(
    id: string,
    label: string,
    items: Array<{ label?: string; action?: string; shortcut?: string; sep?: boolean }>
  ): string {
    const isOpen = this.openMenu === id;
    return `
      <div class="pf-dropdown-wrap" data-menu-wrap>
        <button class="pf-menu-trigger ${isOpen ? 'bg-[var(--pf-hover)] text-white' : ''}" data-menu-btn="${id}">${label}</button>
        ${
          isOpen
            ? `<div class="pf-dropdown-menu">
                ${items
                  .map((it) =>
                    it.sep
                      ? '<div class="pf-dropdown-sep"></div>'
                      : `<button class="pf-dropdown-item" data-menu-action="${it.action ?? ''}">
                           <span>${escapeHtml(it.label ?? '')}</span>
                           ${it.shortcut ? `<span class="text-[10px] text-[var(--pf-text-muted)] font-mono">${it.shortcut}</span>` : ''}
                         </button>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `;
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
