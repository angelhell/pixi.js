export type QuestObjectiveType = 'door_open' | 'portal_use' | 'shrine_awaken' | 'item_collect' | 'trigger_fire' | 'npc_talk' | 'enemy_defeat';
export type QuestStatus = 'active' | 'completed';

export interface QuestObjective {
  id: string;
  title: string;
  type: QuestObjectiveType;
  /** Entity name (or itemId for item_collect). Omit or use '*' to match any target of this type. */
  targetName?: string;
  targetCount: number;
  currentCount: number;
  completed: boolean;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  status: QuestStatus;
  objectives: QuestObjective[];
  completedAt?: number;
}

export interface QuestLogEventEntry {
  id: number;
  timestamp: number;
  type: QuestObjectiveType;
  targetName: string;
  message: string;
}

export interface QuestLogState {
  quests: QuestDefinition[];
  activeQuestId: string | null;
  eventLog: QuestLogEventEntry[];
}

export interface QuestEventPayload {
  type: QuestObjectiveType;
  targetName: string;
  entityId?: number;
  detail?: string;
}

export interface QuestSummary {
  completedQuests: number;
  totalQuests: number;
  completedObjectives: number;
  totalObjectives: number;
}

export interface QuestEventResult {
  updatedObjectives: Array<{ questId: string; questTitle: string; objective: QuestObjective }>;
  completedQuests: QuestDefinition[];
}

export function createEmptyQuestLogState(): QuestLogState {
  return {
    quests: [],
    activeQuestId: null,
    eventLog: [],
  };
}

export function cloneQuestLogState(state?: QuestLogState | null): QuestLogState {
  if (!state) return createEmptyQuestLogState();
  return {
    quests: (state.quests ?? []).map((q) => ({
      ...q,
      objectives: (q.objectives ?? []).map((o) => ({ ...o })),
    })),
    activeQuestId: state.activeQuestId ?? null,
    eventLog: (state.eventLog ?? []).map((e) => ({ ...e })),
  };
}

function objectiveMatches(obj: QuestObjective, event: QuestEventPayload): boolean {
  if (obj.completed || obj.type !== event.type) return false;
  if (!obj.targetName || obj.targetName === '*') return true;
  return obj.targetName.toLowerCase() === event.targetName.toLowerCase();
}

export class QuestSystem {
  private state: QuestLogState = createEmptyQuestLogState();
  private listeners = new Set<(state: QuestLogState) => void>();
  private nextEventId = 1;
  private onObjectiveProgress?: (questTitle: string, objective: QuestObjective) => void;
  private onQuestCompleted?: (quest: QuestDefinition) => void;

  constructor(callbacks?: {
    onObjectiveProgress?: (questTitle: string, objective: QuestObjective) => void;
    onQuestCompleted?: (quest: QuestDefinition) => void;
  }) {
    this.onObjectiveProgress = callbacks?.onObjectiveProgress;
    this.onQuestCompleted = callbacks?.onQuestCompleted;
  }

  subscribe(cb: (state: QuestLogState) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snap = this.getState();
    for (const cb of this.listeners) cb(snap);
  }

  getState(): QuestLogState {
    return cloneQuestLogState(this.state);
  }

  loadState(nextState?: QuestLogState | null): void {
    this.state = cloneQuestLogState(nextState);
    if (
      !this.state.activeQuestId ||
      !this.state.quests.some((q) => q.id === this.state.activeQuestId)
    ) {
      const firstActive = this.state.quests.find((q) => q.status === 'active') ?? this.state.quests[0];
      this.state.activeQuestId = firstActive?.id ?? null;
    }
    const maxId = this.state.eventLog.reduce((m, e) => Math.max(m, e.id), 0);
    this.nextEventId = maxId + 1;
    this.emit();
  }

  reset(): void {
    this.emit();
  }

  getActiveQuest(): QuestDefinition | null {
    if (!this.state.activeQuestId) return null;
    const found = this.state.quests.find((q) => q.id === this.state.activeQuestId);
    return found ? { ...found, objectives: found.objectives.map((o) => ({ ...o })) } : null;
  }

  setActiveQuest(questId: string): boolean {
    if (!this.state.quests.some((q) => q.id === questId)) return false;
    this.state.activeQuestId = questId;
    this.emit();
    return true;
  }

  getSummary(): QuestSummary {
    let completedQuests = 0;
    let completedObjectives = 0;
    let totalObjectives = 0;
    for (const q of this.state.quests) {
      if (q.status === 'completed') completedQuests++;
      for (const o of q.objectives) {
        totalObjectives++;
        if (o.completed) completedObjectives++;
      }
    }
    return {
      completedQuests,
      totalQuests: this.state.quests.length,
      completedObjectives,
      totalObjectives,
    };
  }

  recordEvent(event: QuestEventPayload): QuestEventResult {
    const now = Date.now();
    const message = formatEventMessage(event);
    this.state.eventLog.unshift({
      id: this.nextEventId++,
      timestamp: now,
      type: event.type,
      targetName: event.targetName,
      message,
    });
    if (this.state.eventLog.length > 20) {
      this.state.eventLog.length = 20;
    }

    const updatedObjectives: Array<{ questId: string; questTitle: string; objective: QuestObjective }> = [];
    const completedQuests: QuestDefinition[] = [];

    for (const quest of this.state.quests) {
      if (quest.status === 'completed') continue;
      let questChanged = false;

      for (const obj of quest.objectives) {
        if (!objectiveMatches(obj, event)) continue;
        obj.currentCount = Math.min(Math.max(1, obj.targetCount), obj.currentCount + 1);
        obj.completed = obj.currentCount >= Math.max(1, obj.targetCount);
        questChanged = true;
        updatedObjectives.push({
          questId: quest.id,
          questTitle: quest.title,
          objective: { ...obj },
        });
        this.onObjectiveProgress?.(quest.title, { ...obj });
      }

      if (questChanged && quest.objectives.length > 0 && quest.objectives.every((o) => o.completed)) {
        quest.status = 'completed';
        quest.completedAt = now;
        completedQuests.push({
          ...quest,
          objectives: quest.objectives.map((o) => ({ ...o })),
        });
        this.onQuestCompleted?.({
          ...quest,
          objectives: quest.objectives.map((o) => ({ ...o })),
        });

        // Auto-advance active tracker to next incomplete quest when current completes
        if (this.state.activeQuestId === quest.id) {
          const nextActive = this.state.quests.find((q) => q.status === 'active');
          if (nextActive) {
            this.state.activeQuestId = nextActive.id;
          }
        }
      }
    }

    this.emit();
    return { updatedObjectives, completedQuests };
  }
}

function formatEventMessage(event: QuestEventPayload): string {
  if (event.type === 'door_open') return `Opened door: ${event.targetName}`;
  if (event.type === 'portal_use') {
    return event.detail ? `Used portal ${event.targetName} → ${event.detail}` : `Used portal: ${event.targetName}`;
  }
  if (event.type === 'shrine_awaken') return `Awakened shrine: ${event.targetName}`;
  if (event.type === 'item_collect') return `Collected item: ${event.detail || event.targetName}`;
  if (event.type === 'npc_talk') return `Spoke with ${event.detail || event.targetName}`;
  if (event.type === 'enemy_defeat') return `Defeated ${event.detail || event.targetName}`;
  return `Triggered: ${event.targetName}`;
}
