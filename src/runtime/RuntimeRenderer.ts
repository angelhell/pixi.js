import { SerializedScene } from '../world/SceneSerializer';

export interface RuntimeOverlayCallbacks {
  onPauseToggle: () => void;
  onRestart: () => void;
  onStop: () => void;
  onFullscreenToggle: () => void;
  onToggleColliders: () => void;
  onToggleMute: () => void;
}

export class RuntimeRenderer {
  private root: HTMLElement | null = null;
  private promptEl: HTMLElement | null = null;
  private objectiveEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private muteBtn: HTMLButtonElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer: number | null = null;

  constructor(private readonly callbacks: RuntimeOverlayCallbacks) {}

  mount(parent: HTMLElement): void {
    this.unmount();

    const root = document.createElement('div');
    root.className = 'pf-runtime-hud hidden';
    root.innerHTML = `
      <div class="pf-runtime-bar">
        <div class="pf-runtime-left">
          <span class="pf-runtime-badge">PLAY MODE</span>
          <span class="pf-runtime-scene" data-scene-name>Scene</span>
          <span class="pf-runtime-objective" data-objective>Shrines 0 / 0</span>
        </div>
        <div class="pf-runtime-controls">
          <button type="button" class="pf-rt-btn" data-rt-pause>Pause</button>
          <button type="button" class="pf-rt-btn" data-rt-restart>Restart</button>
          <button type="button" class="pf-rt-btn" data-rt-colliders>Colliders</button>
          <button type="button" class="pf-rt-btn" data-rt-mute>Audio: On</button>
          <button type="button" class="pf-rt-btn" data-rt-fullscreen>Fullscreen</button>
          <button type="button" class="pf-rt-btn pf-rt-stop" data-rt-stop>Stop &amp; Return</button>
        </div>
      </div>
      <div class="pf-runtime-hint">WASD / Arrows Move &middot; Shift Run &middot; Space Dash &middot; E Interact &middot; Esc Pause</div>
      <div class="pf-runtime-prompt hidden" data-prompt></div>
      <div class="pf-runtime-toast hidden" data-toast></div>
    `;

    parent.appendChild(root);
    this.root = root;
    this.promptEl = root.querySelector('[data-prompt]');
    this.objectiveEl = root.querySelector('[data-objective]');
    this.statusEl = root.querySelector('[data-scene-name]');
    this.pauseBtn = root.querySelector('[data-rt-pause]');
    this.muteBtn = root.querySelector('[data-rt-mute]');
    this.toastEl = root.querySelector('[data-toast]');

    this.pauseBtn?.addEventListener('click', () => this.callbacks.onPauseToggle());
    root.querySelector('[data-rt-restart]')?.addEventListener('click', () => this.callbacks.onRestart());
    root.querySelector('[data-rt-stop]')?.addEventListener('click', () => this.callbacks.onStop());
    root.querySelector('[data-rt-fullscreen]')?.addEventListener('click', () => this.callbacks.onFullscreenToggle());
    root.querySelector('[data-rt-colliders]')?.addEventListener('click', () => this.callbacks.onToggleColliders());
    this.muteBtn?.addEventListener('click', () => this.callbacks.onToggleMute());
  }

  setVisible(visible: boolean, scene?: SerializedScene | null): void {
    if (!this.root) return;
    this.root.classList.toggle('hidden', !visible);
    if (scene && this.statusEl) {
      this.statusEl.textContent = `${scene.name} (${scene.projectionMode === 'isometric' ? 'Isometric' : '2.5D'})`;
    }
  }

  setPaused(paused: boolean): void {
    if (this.pauseBtn) {
      this.pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    }
  }

  setMuted(muted: boolean): void {
    if (this.muteBtn) {
      this.muteBtn.textContent = muted ? 'Audio: Muted' : 'Audio: On';
    }
  }

  setObjective(activated: number, total: number): void {
    if (!this.objectiveEl) return;
    if (total <= 0) {
      this.objectiveEl.textContent = 'Sandbox Runtime';
    } else {
      this.objectiveEl.textContent =
        activated >= total ? `Shrines ${activated} / ${total} Complete` : `Shrines ${activated} / ${total}`;
    }
  }

  setPrompt(text: string | null): void {
    if (!this.promptEl) return;
    if (!text) {
      this.promptEl.classList.add('hidden');
      this.promptEl.textContent = '';
    } else {
      this.promptEl.textContent = text;
      this.promptEl.classList.remove('hidden');
    }
  }

  showToast(message: string): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.classList.add('hidden');
    }, 2200);
  }

  unmount(): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.root?.remove();
    this.root = null;
  }
}
