import { InventoryEquipSlot, InventoryState } from '../entities/components';
import { ActiveDialogueRequest } from '../entities/systems/NpcBehaviorSystem';
import { SerializedScene } from '../world/SceneSerializer';
import { World } from '../world/World';
import { CombatHUD } from './CombatHUD';
import { CombatHudSnapshot } from './CombatSystem';
import { DialogueHUD } from './DialogueHUD';
import { InventoryHUD } from './InventoryHUD';
import { QuestLogHUD } from './QuestLogHUD';
import { QuestLogState } from './QuestSystem';

export interface RuntimeOverlayCallbacks {
  onPauseToggle: () => void;
  onRestart: () => void;
  onStop: () => void;
  onFullscreenToggle: () => void;
  onToggleColliders: () => void;
  onToggleMute: () => void;
  onEquipItem: (itemId: string, slot?: InventoryEquipSlot) => void;
  onUnequipSlot: (slot: InventoryEquipSlot) => void;
  onSelectActiveQuest: (questId: string) => void;
  onAttack?: () => void;
  onUsePotion?: (itemId?: string) => void;
  onRespawn?: () => void;
}

export class RuntimeRenderer {
  private root: HTMLElement | null = null;
  private promptEl: HTMLElement | null = null;
  private objectiveEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private muteBtn: HTMLButtonElement | null = null;
  private invBtn: HTMLButtonElement | null = null;
  private questBtn: HTMLButtonElement | null = null;
  private combatHud: CombatHUD | null = null;
  private invHud: InventoryHUD | null = null;
  private questHud: QuestLogHUD | null = null;
  private dialogueHud: DialogueHUD | null = null;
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
          <button type="button" class="pf-rt-btn pf-rt-quest" data-rt-quest aria-label="Toggle Quest Log">Quests (0/0)</button>
          <button type="button" class="pf-rt-btn pf-rt-inv" data-rt-inv aria-label="Toggle Inventory">Inventory (0)</button>
          <button type="button" class="pf-rt-btn" data-rt-pause>Pause</button>
          <button type="button" class="pf-rt-btn" data-rt-restart>Restart</button>
          <button type="button" class="pf-rt-btn" data-rt-colliders>Colliders</button>
          <button type="button" class="pf-rt-btn" data-rt-mute>Audio: On</button>
          <button type="button" class="pf-rt-btn" data-rt-fullscreen>Fullscreen</button>
          <button type="button" class="pf-rt-btn pf-rt-stop" data-rt-stop>Stop &amp; Return</button>
        </div>
      </div>
      <div class="pf-runtime-hint">WASD Move &middot; Space Dash &middot; J / Click Strike &middot; H Heal &middot; E Interact &middot; I Bag &middot; Q Quests</div>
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
    this.invBtn = root.querySelector('[data-rt-inv]');
    this.questBtn = root.querySelector('[data-rt-quest]');
    this.toastEl = root.querySelector('[data-toast]');

    this.combatHud = new CombatHUD({
      onAttack: () => this.callbacks.onAttack?.(),
      onUsePotion: () => this.callbacks.onUsePotion?.(),
      onRespawn: () => this.callbacks.onRespawn?.(),
      onRestart: () => this.callbacks.onRestart(),
    });
    this.combatHud.mount(root);

    this.invHud = new InventoryHUD({
      onEquipItem: (itemId, slot) => this.callbacks.onEquipItem(itemId, slot),
      onUnequipSlot: (slot) => this.callbacks.onUnequipSlot(slot),
      onUseItem: (itemId) => this.callbacks.onUsePotion?.(itemId),
      onOpenChange: (open) => this.invBtn?.classList.toggle('active', open),
    });
    this.invHud.mount(root);

    this.questHud = new QuestLogHUD({
      onSelectActiveQuest: (questId) => this.callbacks.onSelectActiveQuest(questId),
      onOpenChange: (open) => this.questBtn?.classList.toggle('active', open),
    });
    this.questHud.mount(root);

    this.dialogueHud = new DialogueHUD();
    this.dialogueHud.mount(root);

    this.questBtn?.addEventListener('click', () => this.toggleQuestLog());
    this.invBtn?.addEventListener('click', () => this.toggleInventory());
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
    if (!visible) {
      this.combatHud?.clear();
      this.invHud?.setOpen(false);
      this.questHud?.setOpen(false);
      this.dialogueHud?.close();
    }
    if (scene && this.statusEl) {
      this.statusEl.textContent = `${scene.name} (${scene.projectionMode === 'isometric' ? 'Isometric' : '2.5D'})`;
    }
  }

  updateCombat(snap: CombatHudSnapshot, world: World): void {
    this.combatHud?.update(snap, world);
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

  updateInventory(state: InventoryState): void {
    this.invHud?.setState(state);
    if (this.invBtn) {
      const count = state.items.reduce((sum, i) => sum + i.quantity, 0);
      this.invBtn.textContent = `Inventory (${count})`;
    }
  }

  toggleInventory(): void {
    if (!this.invHud) return;
    const open = this.invHud.toggle();
    this.invBtn?.classList.toggle('active', open);
  }

  updateQuests(state: QuestLogState): void {
    this.questHud?.setState(state);
    if (this.questBtn) {
      const done = state.quests.filter((q) => q.status === 'completed').length;
      this.questBtn.textContent = `Quests (${done}/${state.quests.length})`;
    }
  }

  toggleQuestLog(): void {
    if (!this.questHud) return;
    const open = this.questHud.toggle();
    this.questBtn?.classList.toggle('active', open);
  }

  openDialogue(req: ActiveDialogueRequest): void {
    this.dialogueHud?.open(req);
  }

  isDialogueOpen(): boolean {
    return this.dialogueHud?.isOpen() ?? false;
  }

  advanceDialogue(): boolean {
    return this.dialogueHud?.advance() ?? false;
  }

  selectDialogueChoice(index: number): boolean {
    return this.dialogueHud?.selectChoice(index) ?? false;
  }

  updateDialogue(dt: number): void {
    this.dialogueHud?.update(dt);
  }

  closeDialogue(): void {
    this.dialogueHud?.close();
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
    this.combatHud?.unmount();
    this.combatHud = null;
    this.invHud?.unmount();
    this.invHud = null;
    this.questHud?.unmount();
    this.questHud = null;
    this.dialogueHud?.unmount();
    this.dialogueHud = null;
    this.root?.remove();
    this.root = null;
  }
}
