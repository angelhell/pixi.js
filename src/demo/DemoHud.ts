export interface DemoHudHandlers {
  onSwitchScene: (sceneId: string) => void;
  onToggleDebug: () => void;
  onToggleMute: () => boolean;
}

export class DemoHud {
  private root: HTMLElement | null = null;
  private sceneLabel: HTMLElement | null = null;
  private shrineLabel: HTMLElement | null = null;
  private promptBox: HTMLElement | null = null;
  private promptText: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private muteBtn: HTMLButtonElement | null = null;
  private sceneButtons = new Map<string, HTMLButtonElement>();
  private toastTimer: number | null = null;

  constructor(private readonly handlers: DemoHudHandlers) {}

  mount(parent: HTMLElement, showDebugButton: boolean): void {
    const wrapper = document.createElement('div');
    wrapper.id = 'pixi25d-hud';
    wrapper.className = 'pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3';

    // Top bar
    const topBar = document.createElement('header');
    topBar.className =
      'pointer-events-auto flex items-center justify-between gap-4 px-3.5 py-2 rounded-lg bg-slate-950/78 backdrop-blur-md border border-slate-800/90 shadow-lg';

    const brand = document.createElement('div');
    brand.className = 'flex items-center gap-3 min-w-0';

    const title = document.createElement('span');
    title.className = 'text-sm font-semibold text-slate-100 tracking-tight';
    title.textContent = 'Pixi 2.5D';

    const sep = document.createElement('span');
    sep.className = 'text-slate-600 text-xs';
    sep.textContent = '/';

    const sceneLabel = document.createElement('span');
    sceneLabel.className = 'text-xs font-medium text-slate-300 truncate';
    sceneLabel.textContent = 'Elderwood Ruin';

    const sep2 = document.createElement('span');
    sep2.className = 'text-slate-600 text-xs hidden sm:inline';
    sep2.textContent = '·';

    const shrineLabel = document.createElement('span');
    shrineLabel.className = 'text-xs font-mono text-amber-300 tabular-nums hidden sm:inline';
    shrineLabel.textContent = 'Shrines 0 / 3';

    brand.append(title, sep, sceneLabel, sep2, shrineLabel);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 shrink-0';

    const scenes: Array<{ id: string; label: string }> = [
      { id: 'elderwood', label: 'Elderwood 2.5D' },
      { id: 'sanctum', label: 'Sanctum Iso' },
    ];

    for (const sc of scenes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = sc.label;
      btn.className =
        'px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer';
      btn.addEventListener('click', () => this.handlers.onSwitchScene(sc.id));
      this.sceneButtons.set(sc.id, btn);
      actions.appendChild(btn);
    }

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.textContent = 'Audio On';
    muteBtn.className =
      'px-2.5 py-1 rounded text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors cursor-pointer';
    muteBtn.addEventListener('click', () => {
      const muted = this.handlers.onToggleMute();
      muteBtn.textContent = muted ? 'Muted' : 'Audio On';
    });
    actions.appendChild(muteBtn);

    if (showDebugButton) {
      const debugBtn = document.createElement('button');
      debugBtn.type = 'button';
      debugBtn.textContent = 'Inspector [F3]';
      debugBtn.className =
        'px-2.5 py-1 rounded text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 transition-colors cursor-pointer';
      debugBtn.addEventListener('click', () => this.handlers.onToggleDebug());
      actions.appendChild(debugBtn);
    }

    topBar.append(brand, actions);
    wrapper.appendChild(topBar);

    // Center-bottom floating prompt & toast
    const bottomArea = document.createElement('div');
    bottomArea.className = 'flex items-end justify-between gap-4';

    const controlsHint = document.createElement('div');
    controlsHint.className =
      'px-3 py-1.5 rounded-lg bg-slate-950/75 backdrop-blur-md border border-slate-800/80 text-[11px] font-mono text-slate-300';
    controlsHint.textContent = 'WASD Move · Shift Run · Q Dash · E Interact · Scroll Zoom';

    const promptBox = document.createElement('div');
    promptBox.className =
      'hidden px-3.5 py-1.5 rounded-lg bg-slate-950/88 backdrop-blur-md border border-amber-400/50 shadow-lg text-xs font-medium text-amber-200';
    const promptText = document.createElement('span');
    promptBox.appendChild(promptText);

    const toastEl = document.createElement('div');
    toastEl.className =
      'hidden px-3 py-1.5 rounded-lg bg-slate-900/92 border border-slate-700 text-xs font-medium text-slate-100 shadow-lg';

    bottomArea.append(controlsHint, promptBox, toastEl);
    wrapper.appendChild(bottomArea);

    parent.appendChild(wrapper);
    this.root = wrapper;
    this.sceneLabel = sceneLabel;
    this.shrineLabel = shrineLabel;
    this.promptBox = promptBox;
    this.promptText = promptText;
    this.toastEl = toastEl;
    this.muteBtn = muteBtn;

    this.setActiveScene('elderwood', 'Elderwood Ruin');
  }

  setActiveScene(sceneId: string, sceneName: string): void {
    if (this.sceneLabel) {
      this.sceneLabel.textContent = sceneName;
    }
    for (const [id, btn] of this.sceneButtons.entries()) {
      const active = id === sceneId;
      btn.className = active
        ? 'px-2.5 py-1 rounded text-xs font-semibold bg-slate-800 border border-amber-500/50 text-amber-200 cursor-pointer'
        : 'px-2.5 py-1 rounded text-xs font-medium bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer';
    }
  }

  setShrineProgress(activated: number, total: number): void {
    if (this.shrineLabel) {
      this.shrineLabel.textContent = `Shrines ${activated} / ${total}`;
    }
  }

  setInteractionPrompt(prompt: string | null): void {
    if (!this.promptBox || !this.promptText) return;
    if (prompt) {
      this.promptText.textContent = prompt;
      this.promptBox.classList.remove('hidden');
    } else {
      this.promptBox.classList.add('hidden');
    }
  }

  setMuted(muted: boolean): void {
    if (this.muteBtn) {
      this.muteBtn.textContent = muted ? 'Muted' : 'Audio On';
    }
  }

  showToast(message: string, durationMs = 2400): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.classList.add('hidden');
      this.toastTimer = null;
    }, durationMs);
  }

  destroy(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.root?.remove();
    this.root = null;
  }
}
