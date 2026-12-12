export type EventHandler<T = unknown> = (payload: T) => void;

export interface EngineEventMap {
  'engine:init': { timestamp: number };
  'engine:start': { timestamp: number };
  'engine:pause': { paused: boolean };
  'engine:stop': { timestamp: number };
  'engine:restart': { timestamp: number };
  'engine:error': { source: string; error: Error };
  'engine:quality-changed': { preset: string };
  'scene:changing': { from: string | null; to: string };
  'scene:changed': { from: string | null; to: string };
  'assets:progress': { group: string; progress: number; loaded: number; total: number };
  'assets:loaded': { group: string };
  'assets:error': { id: string; error: Error };
  'entity:created': { entityId: number; name: string };
  'entity:destroyed': { entityId: number };
  'interaction:trigger': { entityId: number; targetId: number; action: string };
  'animation:state-changed': { entityId: number; from: string; to: string };
  'animation:event': { entityId: number; event: string; frame: number };
  'input:action': { action: string; pressed: boolean };
  'audio:mute-changed': { muted: boolean };
  [key: string]: unknown;
}

export class EventBus<Events extends Record<string, unknown> = EngineEventMap> {
  private listeners = new Map<keyof Events, Set<EventHandler<unknown>>>();

  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => this.off(event, handler);
  }

  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    const unsubscribe = this.on(event, (payload) => {
      unsubscribe();
      handler(payload);
    });
    return unsubscribe;
  }

  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    const snapshot = Array.from(set);
    for (const handler of snapshot) {
      handler(payload);
    }
  }

  listenerCount<K extends keyof Events>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  clear(event?: keyof Events): void {
    if (event !== undefined) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }
}
