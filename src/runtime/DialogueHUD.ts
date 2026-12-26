import {
  buildDialogueTreeFromLines,
  DialogueSfxId,
  DialogueTreeNode,
  NpcDialogueTree,
  NpcRole,
} from '../entities/components';
import { ActiveDialogueRequest } from '../entities/systems/NpcBehaviorSystem';
import {
  advancePortraitBlink,
  advanceTypewriter,
  completeTypewriter,
  createPortraitBlinkState,
  createTypewriterState,
  getEmotionDisplayLabel,
  PortraitBlinkState,
  renderNpcPortraitSvg,
  TypewriterState,
} from './DialogueAnimation';

export function getSfxDisplayLabel(sfx: DialogueSfxId): string {
  switch (sfx) {
    case 'none':
      return 'No SFX';
    case 'dialogue_blip':
      return 'Speech Blip';
    case 'dialogue_warm':
      return 'Warm Chime';
    case 'dialogue_chime':
      return 'Crystal Chime';
    case 'dialogue_warn':
      return 'Warning Pulse';
    case 'dialogue_magic':
      return 'Arcane Spark';
    case 'dialogue_select':
      return 'Choice Click';
    case 'shrine_activate':
      return 'Shrine Awaken';
    case 'footstep':
      return 'Footstep';
    case 'dash':
      return 'Dash Whoosh';
  }
}

export class DialogueHUD {
  private root: HTMLElement | null = null;
  private active: ActiveDialogueRequest | null = null;
  private tree: NpcDialogueTree | null = null;
  private currentNodeId: string | null = null;
  private visitedCount = 0;

  private typewriter: TypewriterState = createTypewriterState('');
  private blink: PortraitBlinkState = createPortraitBlinkState(1.1);
  private isSpeaking = false;
  private blinkCycleCounter = 0;

  private typedEl: HTMLElement | null = null;
  private cursorEl: HTMLElement | null = null;
  private portraitEl: HTMLElement | null = null;
  private nextBtnEl: HTMLButtonElement | null = null;

  mount(parent: HTMLElement): void {
    this.unmount();
    const el = document.createElement('div');
    el.className = 'pf-dialogue-hud hidden';
    el.setAttribute('data-dialogue-hud', '');
    parent.appendChild(el);
    this.root = el;
  }

  isOpen(): boolean {
    return this.active !== null && this.getCurrentNode() !== null;
  }

  isTyping(): boolean {
    return this.isOpen() && !this.typewriter.completed;
  }

  isBlinking(): boolean {
    return this.isOpen() && this.blink.blinking;
  }

  getVisibleText(): string {
    return this.typewriter.fullText.slice(0, this.typewriter.visibleCount);
  }

  getCurrentNode(): DialogueTreeNode | null {
    if (!this.tree || this.tree.nodes.length === 0) return null;
    if (this.currentNodeId) {
      const found = this.tree.nodes.find((n) => n.id === this.currentNodeId);
      if (found) return found;
    }
    return this.tree.nodes[0] ?? null;
  }

  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private startNodePresentation(node: DialogueTreeNode): void {
    const instant = this.prefersReducedMotion();
    this.typewriter = createTypewriterState(node.text, node.typewriterSpeed ?? 42, instant);
    this.blink = createPortraitBlinkState(0.9);
    this.isSpeaking = !this.typewriter.completed && node.text.trim().length > 0;
  }

  open(req: ActiveDialogueRequest): void {
    this.active = req;
    const resolvedTree =
      req.tree && req.tree.nodes.length > 0
        ? req.tree
        : buildDialogueTreeFromLines(req.lines, req.speaker);
    this.tree = resolvedTree;
    this.currentNodeId = resolvedTree.rootNodeId ?? resolvedTree.nodes[0]?.id ?? null;
    this.visitedCount = 1;
    const first = this.getCurrentNode();
    if (first) {
      this.startNodePresentation(first);
      if (first.sfx && first.sfx !== 'none') {
        req.onPlaySfx?.(first.sfx);
      }
    }
    this.render();
  }

  update(dt: number): void {
    if (!this.isOpen()) return;
    const node = this.getCurrentNode();
    if (!node || !this.active) return;

    const prevSpeaking = this.isSpeaking;
    const tw = advanceTypewriter(this.typewriter, dt);
    this.isSpeaking = tw.isSpeaking;

    const reduced = this.prefersReducedMotion();
    const nextDelay = 2.2 + ((this.blinkCycleCounter * 7) % 15) * 0.12;
    const bl = reduced
      ? { blinking: false, eyeScaleY: 1, changed: false }
      : advancePortraitBlink(this.blink, dt, nextDelay);
    if (bl.changed && !bl.blinking) {
      this.blinkCycleCounter++;
      // Trigger occasional natural double-blink
      this.blink.doubleBlinkPending = this.blinkCycleCounter % 4 === 0;
    }

    if (tw.changed || tw.completedNow) {
      if (this.typedEl) {
        this.typedEl.textContent = tw.visibleText;
      }
      if (this.cursorEl) {
        this.cursorEl.classList.toggle('hidden', this.typewriter.completed);
      }
      if (tw.completedNow && this.nextBtnEl && node.choices.length === 0) {
        this.nextBtnEl.textContent = node.nextNodeId ? 'Next [E]' : 'Finish [E]';
      }
      this.root
        ?.querySelector('[data-dlg-text]')
        ?.setAttribute('data-typing', this.typewriter.completed ? 'false' : 'true');
    }

    if (bl.changed || prevSpeaking !== this.isSpeaking || tw.completedNow) {
      this.refreshPortrait(node);
    }
  }

  completeTyping(): boolean {
    if (!this.isOpen() || this.typewriter.completed) return false;
    const full = completeTypewriter(this.typewriter);
    this.isSpeaking = false;
    const node = this.getCurrentNode();
    if (this.typedEl) {
      this.typedEl.textContent = full;
    }
    if (this.cursorEl) {
      this.cursorEl.classList.add('hidden');
    }
    if (this.nextBtnEl && node && node.choices.length === 0) {
      this.nextBtnEl.textContent = node.nextNodeId ? 'Next [E]' : 'Finish [E]';
    }
    this.root?.querySelector('[data-dlg-text]')?.setAttribute('data-typing', 'false');
    if (node) this.refreshPortrait(node);
    return true;
  }

  selectChoice(choiceIdx: number): boolean {
    if (!this.active || !this.tree) return false;
    const node = this.getCurrentNode();
    if (!node) {
      this.close();
      return false;
    }
    const choice = node.choices[choiceIdx];
    if (!choice) return true;

    const sfxToPlay = choice.sfx && choice.sfx !== 'none' ? choice.sfx : 'dialogue_select';
    this.active.onPlaySfx?.(sfxToPlay);
    if (choice.action && choice.action !== 'none') {
      this.active.onChoiceTrigger?.(choice.action, choice);
    }

    if (choice.targetNodeId) {
      const nextNode = this.tree.nodes.find((n) => n.id === choice.targetNodeId);
      if (nextNode) {
        this.currentNodeId = nextNode.id;
        this.visitedCount++;
        this.startNodePresentation(nextNode);
        if (nextNode.sfx && nextNode.sfx !== 'none' && nextNode.sfx !== sfxToPlay) {
          this.active.onPlaySfx?.(nextNode.sfx);
        }
        this.render();
        return true;
      }
    }

    this.close();
    return false;
  }

  advance(): boolean {
    if (!this.active || !this.tree) return false;
    const node = this.getCurrentNode();
    if (!node) {
      this.close();
      return false;
    }

    // Complete typewriter animation first before advancing to next node
    if (!this.typewriter.completed) {
      this.completeTyping();
      return true;
    }

    // Branching choices require selecting an option
    if (node.choices.length > 0) {
      return true;
    }

    if (node.nextNodeId) {
      const nextNode = this.tree.nodes.find((n) => n.id === node.nextNodeId);
      if (nextNode) {
        this.currentNodeId = nextNode.id;
        this.visitedCount++;
        this.startNodePresentation(nextNode);
        if (nextNode.sfx && nextNode.sfx !== 'none') {
          this.active.onPlaySfx?.(nextNode.sfx);
        }
        this.render();
        return true;
      }
    }

    this.close();
    return false;
  }

  close(): void {
    this.active = null;
    this.tree = null;
    this.currentNodeId = null;
    this.visitedCount = 0;
    this.isSpeaking = false;
    this.typedEl = null;
    this.cursorEl = null;
    this.portraitEl = null;
    this.nextBtnEl = null;
    this.render();
  }

  private refreshPortrait(node: DialogueTreeNode): void {
    if (!this.portraitEl || !this.active) return;
    const emotion = node.emotion ?? 'neutral';
    this.portraitEl.setAttribute('data-emotion', emotion);
    this.portraitEl.setAttribute('data-blinking', this.blink.blinking ? 'true' : 'false');
    this.portraitEl.setAttribute('data-speaking', this.isSpeaking ? 'true' : 'false');
    this.portraitEl.innerHTML = renderNpcPortraitSvg({
      role: this.active.role,
      emotion,
      accentColor: this.active.accentColor,
      eyeScaleY: this.blink.eyeScaleY,
      isSpeaking: this.isSpeaking,
      blinking: this.blink.blinking,
    });
  }

  private render(): void {
    if (!this.root) return;
    const node = this.getCurrentNode();
    if (!this.active || !this.tree || !node) {
      this.root.classList.add('hidden');
      this.root.innerHTML = '';
      return;
    }

    const total = this.tree.nodes.length;
    const hasChoices = node.choices.length > 0;
    const isTerminal = !hasChoices && !node.nextNodeId;
    const isTyping = !this.typewriter.completed;
    const visibleText = this.getVisibleText();
    const hex = `#${(this.active.accentColor >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
    const roleLabel = formatRoleLabel(this.active.role);
    const emotion = node.emotion ?? 'neutral';
    const emotionLabel = getEmotionDisplayLabel(emotion);
    const sfxText = node.sfx && node.sfx !== 'none' ? ` · ${getSfxDisplayLabel(node.sfx)}` : '';
    const nextButtonLabel = isTyping ? 'Skip [E]' : isTerminal ? 'Finish [E]' : 'Next [E]';

    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="pf-dialogue-card" style="border-top-color:${hex}">
        <div class="flex items-start gap-3">
          <div class="pf-dialogue-portrait shrink-0" data-dlg-portrait data-emotion="${emotion}" data-blinking="${this.blink.blinking ? 'true' : 'false'}" data-speaking="${this.isSpeaking ? 'true' : 'false'}">
            ${renderNpcPortraitSvg({
              role: this.active.role,
              emotion,
              accentColor: this.active.accentColor,
              eyeScaleY: this.blink.eyeScaleY,
              isSpeaking: this.isSpeaking,
              blinking: this.blink.blinking,
            })}
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-3 mb-1">
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-semibold text-[13px] text-[var(--pf-text)] truncate">${escapeHtml(node.speaker || this.active.speaker)}</span>
                <span class="text-[10px] text-[var(--pf-text-dim)] whitespace-nowrap">${escapeHtml(roleLabel)} · ${escapeHtml(emotionLabel)}${escapeHtml(sfxText)}</span>
              </div>
              <span class="pf-num text-[10px] text-[var(--pf-text-muted)] shrink-0">Step ${this.visitedCount} / ${total}</span>
            </div>
            <div class="text-[12.5px] leading-relaxed text-slate-200 mb-2.5 min-h-[38px]" data-dlg-text data-typing="${isTyping ? 'true' : 'false'}"><span data-dlg-typed>${escapeHtml(visibleText)}</span><span class="pf-dialogue-cursor ${isTyping ? '' : 'hidden'}" data-dlg-cursor aria-hidden="true"></span></div>
            ${
              hasChoices
                ? `<div class="space-y-1.5 mb-2.5" data-dlg-choices>
                    ${node.choices
                      .map(
                        (ch, idx) => `
                      <button type="button" class="w-full text-left px-2.5 py-1.5 rounded bg-[var(--pf-panel)] hover:bg-[var(--pf-hover)] border border-[var(--pf-border-strong)] hover:border-sky-400/70 transition-colors flex items-center justify-between gap-2 text-[11.5px] text-slate-100 cursor-pointer" data-dlg-choice="${idx}">
                        <span class="truncate"><span class="pf-num text-sky-300 mr-1.5">[${idx + 1}]</span>${escapeHtml(ch.label || `Choice ${idx + 1}`)}</span>
                        <span class="text-[10px] text-[var(--pf-text-muted)] shrink-0">${ch.targetNodeId ? 'Branch →' : 'End'}</span>
                      </button>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            <div class="flex items-center justify-end gap-2">
              <button type="button" class="pf-rt-btn" data-dlg-close>Close [Esc]</button>
              ${
                hasChoices
                  ? isTyping
                    ? `<button type="button" class="pf-rt-btn active" data-dlg-next>Skip [E]</button>`
                    : ''
                  : `<button type="button" class="pf-rt-btn active" data-dlg-next>${nextButtonLabel}</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.typedEl = this.root.querySelector('[data-dlg-typed]');
    this.cursorEl = this.root.querySelector('[data-dlg-cursor]');
    this.portraitEl = this.root.querySelector('[data-dlg-portrait]');
    this.nextBtnEl = this.root.querySelector('[data-dlg-next]');

    this.root.querySelectorAll<HTMLButtonElement>('[data-dlg-choice]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-dlg-choice'));
      btn.addEventListener('click', () => this.selectChoice(idx));
    });
    this.nextBtnEl?.addEventListener('click', () => this.advance());
    this.root.querySelector('[data-dlg-close]')?.addEventListener('click', () => this.close());
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.typedEl = null;
    this.cursorEl = null;
    this.portraitEl = null;
    this.nextBtnEl = null;
    this.active = null;
    this.tree = null;
    this.currentNodeId = null;
    this.visitedCount = 0;
  }
}

function formatRoleLabel(role: NpcRole): string {
  if (role === 'quest_giver') return 'Quest Giver';
  if (role === 'merchant') return 'Merchant';
  if (role === 'guard') return 'Guard';
  if (role === 'enemy') return 'Enemy';
  return 'NPC';
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
