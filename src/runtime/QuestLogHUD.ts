import { QuestDefinition, QuestLogState, QuestObjectiveType } from './QuestSystem';

export type QuestFilterTab = 'all' | 'active' | 'completed';

export interface QuestLogHUDCallbacks {
  onSelectActiveQuest: (questId: string) => void;
  onOpenChange?: (open: boolean) => void;
}

export class QuestLogHUD {
  private container: HTMLElement | null = null;
  private state: QuestLogState = { quests: [], activeQuestId: null, eventLog: [] };
  private isOpen = false;
  private activeFilter: QuestFilterTab = 'all';
  private selectedQuestId: string | null = null;

  constructor(private readonly callbacks: QuestLogHUDCallbacks) {}

  mount(parent: HTMLElement): void {
    this.unmount();
    const el = document.createElement('div');
    el.className = 'pf-quest-root';
    parent.appendChild(el);
    this.container = el;
    this.render();
  }

  unmount(): void {
    this.container?.remove();
    this.container = null;
  }

  setState(state: QuestLogState): void {
    this.state = state;
    if (!this.selectedQuestId || !state.quests.some((q) => q.id === this.selectedQuestId)) {
      this.selectedQuestId = state.activeQuestId ?? state.quests[0]?.id ?? null;
    }
    this.render();
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.callbacks.onOpenChange?.(this.isOpen);
    this.render();
  }

  getOpen(): boolean {
    return this.isOpen;
  }

  toggle(): boolean {
    this.isOpen = !this.isOpen;
    this.callbacks.onOpenChange?.(this.isOpen);
    this.render();
    return this.isOpen;
  }

  private getFilteredQuests(): QuestDefinition[] {
    if (this.activeFilter === 'active') return this.state.quests.filter((q) => q.status === 'active');
    if (this.activeFilter === 'completed') return this.state.quests.filter((q) => q.status === 'completed');
    return this.state.quests;
  }

  private render(): void {
    if (!this.container) return;

    const totalQuests = this.state.quests.length;
    const completedQuests = this.state.quests.filter((q) => q.status === 'completed').length;
    const tracked =
      this.state.quests.find((q) => q.id === this.state.activeQuestId) ??
      this.state.quests.find((q) => q.status === 'active') ??
      this.state.quests[0] ??
      null;

    if (!this.isOpen) {
      if (!tracked) {
        this.container.innerHTML = '';
        return;
      }
      const doneCount = tracked.objectives.filter((o) => o.completed).length;
      const totalObj = tracked.objectives.length;
      const pct = totalObj > 0 ? Math.round((doneCount / totalObj) * 100) : 0;

      this.container.innerHTML = `
        <button type="button" class="pf-quest-tracker ${tracked.status === 'completed' ? 'completed' : ''}" data-ql-open aria-label="Open Quest Log">
          <div class="pf-quest-tracker-head">
            <span class="pf-quest-tracker-badge">${tracked.status === 'completed' ? 'Complete' : 'Active Quest'}</span>
            <span class="pf-quest-tracker-count">${doneCount}/${totalObj}</span>
          </div>
          <div class="pf-quest-tracker-title">${escapeHtml(tracked.title)}</div>
          <div class="pf-quest-progress-bar">
            <div class="pf-quest-progress-fill" style="width:${pct}%"></div>
          </div>
          <ul class="pf-quest-tracker-list">
            ${tracked.objectives
              .map(
                (o) => `
                  <li class="pf-quest-tracker-item ${o.completed ? 'done' : ''}">
                    <span class="pf-quest-check">${o.completed ? '&#10003;' : '&circ;'}</span>
                    <span class="pf-quest-tracker-text">${escapeHtml(o.title)}</span>
                    <span class="pf-quest-tracker-num">${o.currentCount}/${o.targetCount}</span>
                  </li>
                `
              )
              .join('')}
          </ul>
        </button>
      `;

      this.container.querySelector('[data-ql-open]')?.addEventListener('click', () => {
        this.isOpen = true;
        this.callbacks.onOpenChange?.(true);
        this.render();
      });
      return;
    }

    const filtered = this.getFilteredQuests();
    const selected = this.state.quests.find((q) => q.id === this.selectedQuestId) ?? filtered[0] ?? null;

    this.container.innerHTML = `
      <aside class="pf-quest-panel" aria-label="Play Mode Quest Log">
        <div class="pf-quest-header">
          <div class="pf-quest-title-group">
            <span class="pf-quest-title">Quest Log</span>
            <span class="pf-quest-badge">${completedQuests} / ${totalQuests}</span>
          </div>
          <button type="button" class="pf-icon-btn" data-ql-close aria-label="Close Quest Log" title="Close (Q)">&times;</button>
        </div>

        <div class="pf-quest-tabs" role="tablist" aria-label="Quest Filters">
          ${(
            [
              ['all', 'All'],
              ['active', 'Active'],
              ['completed', 'Completed'],
            ] as Array<[QuestFilterTab, string]>
          )
            .map(
              ([tab, label]) =>
                `<button type="button" role="tab" aria-selected="${this.activeFilter === tab}" class="pf-quest-tab ${
                  this.activeFilter === tab ? 'active' : ''
                }" data-ql-filter="${tab}">${label}</button>`
            )
            .join('')}
        </div>

        <div class="pf-quest-list">
          ${
            filtered.length === 0
              ? `<div class="pf-quest-empty">No ${this.activeFilter === 'all' ? '' : `${this.activeFilter} `}quests in this scene.</div>`
              : filtered
                  .map((q) => {
                    const done = q.objectives.filter((o) => o.completed).length;
                    const tot = q.objectives.length;
                    const isPinned = q.id === this.state.activeQuestId;
                    const isSel = selected?.id === q.id;
                    return `
                      <button
                        type="button"
                        class="pf-quest-card ${isSel ? 'selected' : ''} ${q.status === 'completed' ? 'completed' : ''}"
                        data-ql-select="${escapeAttr(q.id)}"
                        aria-label="${escapeAttr(q.title)}, ${done} of ${tot} objectives complete"
                      >
                        <div class="pf-quest-card-top">
                          <span class="pf-quest-card-name">${escapeHtml(q.title)}</span>
                          <span class="pf-quest-card-count">${done}/${tot}</span>
                        </div>
                        <div class="pf-quest-card-meta">
                          <span>${q.status === 'completed' ? 'Completed' : isPinned ? 'Tracked' : 'Active'}</span>
                          ${isPinned && q.status === 'active' ? `<span class="pf-quest-pin-dot">PINNED</span>` : ''}
                        </div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>

        ${
          selected
            ? `<div class="pf-quest-detail">
                <div class="pf-quest-detail-head">
                  <div class="pf-quest-detail-title">${escapeHtml(selected.title)}</div>
                  ${
                    selected.status === 'active' && selected.id !== this.state.activeQuestId
                      ? `<button type="button" class="pf-rt-btn !h-[22px] !text-[10px]" data-ql-track="${escapeAttr(selected.id)}">Track</button>`
                      : `<span class="pf-quest-status ${selected.status}">${selected.status === 'completed' ? 'Completed' : 'Tracked'}</span>`
                  }
                </div>
                <p class="pf-quest-detail-desc">${escapeHtml(selected.description)}</p>
                <div class="pf-quest-obj-list">
                  ${selected.objectives
                    .map(
                      (o) => `
                        <div class="pf-quest-obj ${o.completed ? 'done' : ''}">
                          <span class="pf-quest-obj-icon">${objectiveSvg(o.type)}</span>
                          <div class="pf-quest-obj-body">
                            <span class="pf-quest-obj-title">${escapeHtml(o.title)}</span>
                            <span class="pf-quest-obj-type">${objectiveTypeLabel(o.type)}</span>
                          </div>
                          <span class="pf-quest-obj-count">${o.completed ? '&#10003;' : `${o.currentCount}/${o.targetCount}`}</span>
                        </div>
                      `
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="pf-quest-events">
          <div class="pf-quest-events-title">Recent Events</div>
          ${
            this.state.eventLog.length === 0
              ? `<div class="pf-quest-events-empty">Open doors, use portals, or awaken shrines to log events.</div>`
              : `<ul class="pf-quest-events-list">
                  ${this.state.eventLog
                    .slice(0, 6)
                    .map(
                      (ev) => `
                        <li class="pf-quest-event-row">
                          <span class="pf-quest-event-icon">${objectiveSvg(ev.type)}</span>
                          <span class="pf-quest-event-msg">${escapeHtml(ev.message)}</span>
                        </li>
                      `
                    )
                    .join('')}
                </ul>`
          }
        </div>
      </aside>
    `;

    this.wireListeners();
  }

  private wireListeners(): void {
    if (!this.container) return;

    this.container.querySelector('[data-ql-close]')?.addEventListener('click', () => {
      this.isOpen = false;
      this.callbacks.onOpenChange?.(false);
      this.render();
    });

    this.container.querySelectorAll('[data-ql-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilter = (btn.getAttribute('data-ql-filter') as QuestFilterTab) ?? 'all';
        this.render();
      });
    });

    this.container.querySelectorAll('[data-ql-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ql-select');
        if (id) {
          this.selectedQuestId = id;
          this.callbacks.onSelectActiveQuest(id);
          this.render();
        }
      });
    });

    this.container.querySelector('[data-ql-track]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-ql-track');
      if (id) {
        this.callbacks.onSelectActiveQuest(id);
      }
    });
  }
}

function objectiveTypeLabel(type: QuestObjectiveType): string {
  if (type === 'door_open') return 'Door';
  if (type === 'portal_use') return 'Portal';
  if (type === 'shrine_awaken') return 'Shrine';
  if (type === 'item_collect') return 'Item';
  if (type === 'enemy_defeat') return 'Combat';
  return 'Trigger';
}

function objectiveSvg(type: QuestObjectiveType): string {
  if (type === 'door_open') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14"/><path d="M2 20h20"/><path d="M14 12v.01"/></svg>`;
  }
  if (type === 'portal_use') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a6 6 0 0 1 6 6 6 6 0 0 1-6 6 3 3 0 0 1-3-3 3 3 0 0 1 3-3"/></svg>`;
  }
  if (type === 'shrine_awaken') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 19 10 12 22 5 10 12 2"/></svg>`;
  }
  if (type === 'item_collect') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 9.2-9.2"/><path d="m17 6 3 3"/></svg>`;
  }
  if (type === 'enemy_defeat') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
