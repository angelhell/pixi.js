import { DEFAULT_LAYOUT_SETTINGS, WorkspaceLayoutSettings } from '../storage/SettingsManager';
import { BottomDockTab, EditorStore } from './EditorStore';
import { ICONS } from './icons';

export interface EditorShellMounts {
  toolbarEl: HTMLElement;
  leftEl: HTMLElement;
  viewportHostEl: HTMLElement;
  viewportPaneEl: HTMLElement;
  rightEl: HTMLElement;
  dockContentEl: HTMLElement;
  modalEl: HTMLElement;
}

export class EditorShell {
  private root: HTMLElement | null = null;
  private leftPane: HTMLElement | null = null;
  private rightPane: HTMLElement | null = null;
  private bottomDock: HTMLElement | null = null;
  private dockBody: HTMLElement | null = null;
  private modalHost: HTMLElement | null = null;
  private leftVisible = true;
  private rightVisible = true;
  private bottomCollapsed = false;
  private leftWidth = 268;
  private rightWidth = 320;
  private bottomHeight = 236;
  private unsubStore: (() => void) | null = null;
  private unsubPlay: (() => void) | null = null;

  constructor(
    private readonly store: EditorStore,
    initialLayout?: WorkspaceLayoutSettings,
    private readonly onLayoutChange?: (layout: WorkspaceLayoutSettings) => void
  ) {
    if (initialLayout) {
      this.leftWidth = initialLayout.leftWidth ?? DEFAULT_LAYOUT_SETTINGS.leftWidth;
      this.rightWidth = initialLayout.rightWidth ?? DEFAULT_LAYOUT_SETTINGS.rightWidth;
      this.bottomHeight = initialLayout.bottomHeight ?? DEFAULT_LAYOUT_SETTINGS.bottomHeight;
      this.leftVisible = initialLayout.leftVisible ?? true;
      this.rightVisible = initialLayout.rightVisible ?? true;
      this.bottomCollapsed = initialLayout.bottomCollapsed ?? false;
    }
  }

  getLayoutState(): WorkspaceLayoutSettings {
    return {
      leftWidth: this.leftWidth,
      rightWidth: this.rightWidth,
      bottomHeight: this.bottomHeight,
      leftVisible: this.leftVisible,
      rightVisible: this.rightVisible,
      bottomCollapsed: this.bottomCollapsed,
      activeTab: this.store.getBottomTab(),
      gridEnabled: this.store.isGridEnabled(),
      snapEnabled: this.store.isSnapEnabled(),
      gridSize: this.store.getGridSize(),
    };
  }

  private emitLayout(): void {
    this.onLayoutChange?.(this.getLayoutState());
  }

  mount(appRoot: HTMLElement): EditorShellMounts {
    const dockHeight = this.bottomCollapsed ? 31 : this.bottomHeight;

    appRoot.innerHTML = `
      <div class="pf-workspace" data-workspace>
        <header class="pf-toolbar" data-toolbar></header>
        <div class="pf-body">
          <div class="pf-main-row">
            <aside class="pf-panel pf-left-pane ${this.leftVisible ? '' : 'hidden'}" style="width:${this.leftWidth}px" data-left-pane></aside>
            <div class="pf-resizer-v" data-resize-left></div>
            <main class="pf-viewport-pane" data-viewport-pane></main>
            <div class="pf-resizer-v" data-resize-right></div>
            <aside class="pf-panel pf-right-pane ${this.rightVisible ? '' : 'hidden'}" style="width:${this.rightWidth}px" data-right-pane></aside>
          </div>
          <div class="pf-resizer-h" data-resize-bottom></div>
          <section class="pf-bottom-dock" style="height:${dockHeight}px" data-bottom-dock>
            <div class="pf-dock-tabs">
              <div class="flex items-center" data-dock-tab-strip></div>
              <div class="flex items-center gap-2">
                <span class="text-[11px] text-[var(--pf-text-muted)]" data-status-msg>Ready</span>
                <button class="pf-icon-btn" data-dock-collapse title="Collapse / Expand Dock">${
                  this.bottomCollapsed ? ICONS.chevronUp : ICONS.chevronDown
                }</button>
              </div>
            </div>
            <div class="flex-1 min-h-0 overflow-hidden ${this.bottomCollapsed ? 'hidden' : ''}" data-dock-content></div>
          </section>
        </div>
        <div class="pf-modal-backdrop hidden" data-modal-host></div>
      </div>
    `;

    this.root = appRoot.querySelector('[data-workspace]');
    this.leftPane = appRoot.querySelector('[data-left-pane]');
    this.rightPane = appRoot.querySelector('[data-right-pane]');
    this.bottomDock = appRoot.querySelector('[data-bottom-dock]');
    this.dockBody = appRoot.querySelector('[data-dock-content]');
    this.modalHost = appRoot.querySelector('[data-modal-host]');

    const viewportPane = appRoot.querySelector<HTMLElement>('[data-viewport-pane]');
    const toolbarEl = appRoot.querySelector<HTMLElement>('[data-toolbar]');
    if (!this.root || !this.leftPane || !this.rightPane || !this.bottomDock || !this.dockBody || !this.modalHost || !viewportPane || !toolbarEl) {
      throw new Error('EditorShell failed to initialize DOM containers.');
    }

    this.bindResizers(appRoot);
    this.renderTabs(appRoot);

    appRoot.querySelector('[data-dock-collapse]')?.addEventListener('click', () => {
      this.togglePanel('bottom');
    });

    this.unsubStore = this.store.subscribe(() => {
      this.renderTabs(appRoot);
      const statusEl = appRoot.querySelector('[data-status-msg]');
      if (statusEl) statusEl.textContent = this.store.getStatusMessage();
      this.emitLayout();
    });

    let lastFull: boolean | null = null;
    this.unsubPlay = this.store.playController.subscribe((st) => {
      const full = st.mode === 'play' && st.fullscreen;
      this.root?.classList.toggle('play-fullscreen', full);
      if (lastFull === null) {
        lastFull = full;
        return;
      }
      if (full !== lastFull) {
        lastFull = full;
        window.setTimeout(() => {
          const w = viewportPane.clientWidth || window.innerWidth;
          const h = viewportPane.clientHeight || window.innerHeight;
          this.store.services.engine.notifyResize(w, h);
        }, 20);
      }
    });

    return {
      toolbarEl,
      leftEl: this.leftPane,
      viewportHostEl: viewportPane,
      viewportPaneEl: viewportPane,
      rightEl: this.rightPane,
      dockContentEl: this.dockBody,
      modalEl: this.modalHost,
    };
  }

  togglePanel(panel: 'left' | 'right' | 'bottom'): void {
    if (panel === 'left' && this.leftPane) {
      this.leftVisible = !this.leftVisible;
      this.leftPane.classList.toggle('hidden', !this.leftVisible);
    } else if (panel === 'right' && this.rightPane) {
      this.rightVisible = !this.rightVisible;
      this.rightPane.classList.toggle('hidden', !this.rightVisible);
    } else if (panel === 'bottom' && this.bottomDock && this.dockBody) {
      this.bottomCollapsed = !this.bottomCollapsed;
      this.bottomDock.style.height = this.bottomCollapsed ? '31px' : `${this.bottomHeight}px`;
      this.dockBody.classList.toggle('hidden', this.bottomCollapsed);
      const btn = this.root?.querySelector('[data-dock-collapse]');
      if (btn) btn.innerHTML = this.bottomCollapsed ? ICONS.chevronUp : ICONS.chevronDown;
    }
    this.emitLayout();
    this.triggerViewportResize();
  }

  resetLayout(): void {
    this.leftVisible = true;
    this.rightVisible = true;
    this.bottomCollapsed = false;
    this.leftWidth = DEFAULT_LAYOUT_SETTINGS.leftWidth;
    this.rightWidth = DEFAULT_LAYOUT_SETTINGS.rightWidth;
    this.bottomHeight = DEFAULT_LAYOUT_SETTINGS.bottomHeight;
    if (this.leftPane) {
      this.leftPane.classList.remove('hidden');
      this.leftPane.style.width = `${this.leftWidth}px`;
    }
    if (this.rightPane) {
      this.rightPane.classList.remove('hidden');
      this.rightPane.style.width = `${this.rightWidth}px`;
    }
    if (this.bottomDock && this.dockBody) {
      this.bottomDock.style.height = `${this.bottomHeight}px`;
      this.dockBody.classList.remove('hidden');
      const btn = this.root?.querySelector('[data-dock-collapse]');
      if (btn) btn.innerHTML = ICONS.chevronDown;
    }
    this.emitLayout();
    this.triggerViewportResize();
  }

  private renderTabs(appRoot: HTMLElement): void {
    const strip = appRoot.querySelector('[data-dock-tab-strip]');
    if (!strip) return;
    const active = this.store.getBottomTab();
    const counts = this.store.console.getCounts();
    const errSuffix = counts.error > 0 ? ` (${counts.error})` : '';
    const missingCount = this.store.getMissingAssetRefs().length;
    const assetSuffix = missingCount > 0 ? ` !` : '';

    const tabs: Array<{ id: BottomDockTab; label: string }> = [
      { id: 'assets', label: `Assets${assetSuffix}` },
      { id: 'animation', label: 'Animation' },
      { id: 'timeline', label: 'Timeline' },
      { id: 'lighting', label: 'Lighting & Fog' },
      { id: 'console', label: `Console${errSuffix}` },
      { id: 'diagnostics', label: 'Diagnostics' },
    ];

    strip.innerHTML = tabs
      .map(
        (t) =>
          `<button class="pf-tab-btn ${active === t.id ? 'active' : ''}" data-dock-tab="${t.id}">${t.label}</button>`
      )
      .join('');

    strip.querySelectorAll('[data-dock-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-dock-tab') as BottomDockTab;
        if (this.bottomCollapsed) this.togglePanel('bottom');
        this.store.setBottomTab(id);
      });
    });
  }

  private bindResizers(appRoot: HTMLElement): void {
    const dragResizer = (
      selector: string,
      onMove: (ev: PointerEvent) => void
    ): void => {
      const handle = appRoot.querySelector<HTMLElement>(selector);
      if (!handle) return;
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const move = (ev: PointerEvent): void => {
          onMove(ev);
          this.triggerViewportResize();
        };
        const up = (): void => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          this.emitLayout();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
    };

    dragResizer('[data-resize-left]', (ev) => {
      if (!this.leftPane) return;
      this.leftWidth = Math.max(200, Math.min(440, ev.clientX));
      this.leftPane.style.width = `${this.leftWidth}px`;
    });

    dragResizer('[data-resize-right]', (ev) => {
      if (!this.rightPane) return;
      this.rightWidth = Math.max(240, Math.min(480, window.innerWidth - ev.clientX));
      this.rightPane.style.width = `${this.rightWidth}px`;
    });

    dragResizer('[data-resize-bottom]', (ev) => {
      if (!this.bottomDock) return;
      this.bottomHeight = Math.max(120, Math.min(440, window.innerHeight - ev.clientY));
      if (!this.bottomCollapsed) {
        this.bottomDock.style.height = `${this.bottomHeight}px`;
      }
    });
  }

  private triggerViewportResize(): void {
    const vp = this.root?.querySelector<HTMLElement>('[data-viewport-pane]');
    if (vp) {
      this.store.services.engine.notifyResize(vp.clientWidth || 800, vp.clientHeight || 500);
    }
  }

  unmount(): void {
    this.unsubStore?.();
    this.unsubPlay?.();
  }
}
