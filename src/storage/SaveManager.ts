export interface GameSaveData {
  version: number;
  slot: string;
  sceneId: string;
  savedAt: string;
  player: {
    x: number;
    y: number;
    z: number;
    facing: 'left' | 'right';
  };
  activatedShrines: string[];
  weatherEnabled: boolean;
  gradingPreset: 'twilight' | 'golden' | 'storm' | 'clear';
  custom?: Record<string, unknown>;
}

const CURRENT_SAVE_VERSION = 2;

export class SaveManager {
  private readonly dbName: string;
  private readonly storeName = 'saves';
  private memoryFallback = new Map<string, GameSaveData>();

  constructor(dbName = 'pixi25d_engine_db') {
    this.dbName = dbName;
  }

  migrateSaveData(raw: Partial<GameSaveData> & { slot: string }): GameSaveData {
    const version = raw.version ?? 1;
    return {
      version: CURRENT_SAVE_VERSION,
      slot: raw.slot,
      sceneId: raw.sceneId ?? 'elderwood',
      savedAt: raw.savedAt ?? new Date().toISOString(),
      player: {
        x: raw.player?.x ?? 0,
        y: raw.player?.y ?? 0,
        z: raw.player?.z ?? 0,
        facing: raw.player?.facing ?? 'right',
      },
      activatedShrines: Array.isArray(raw.activatedShrines) ? [...raw.activatedShrines] : [],
      weatherEnabled: raw.weatherEnabled ?? (version < 2 ? true : false),
      gradingPreset: raw.gradingPreset ?? 'twilight',
      custom: raw.custom ? { ...raw.custom } : undefined,
    };
  }

  async save(slot: string, data: Omit<GameSaveData, 'version' | 'slot' | 'savedAt'>): Promise<GameSaveData> {
    const record: GameSaveData = {
      version: CURRENT_SAVE_VERSION,
      slot,
      savedAt: new Date().toISOString(),
      ...data,
    };

    if (typeof indexedDB === 'undefined') {
      this.memoryFallback.set(slot, structuredClone(record));
      return record;
    }

    const db = await this.openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to write save record.'));
    });
    db.close();
    return record;
  }

  async load(slot: string): Promise<GameSaveData | null> {
    if (typeof indexedDB === 'undefined') {
      const hit = this.memoryFallback.get(slot);
      return hit ? this.migrateSaveData(structuredClone(hit)) : null;
    }

    const db = await this.openDB();
    const raw = await new Promise<GameSaveData | undefined>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.get(slot);
      req.onsuccess = () => resolve(req.result as GameSaveData | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read save record.'));
    });
    db.close();
    return raw ? this.migrateSaveData(raw) : null;
  }

  async listSlots(): Promise<GameSaveData[]> {
    if (typeof indexedDB === 'undefined') {
      return Array.from(this.memoryFallback.values()).map((r) => this.migrateSaveData(r));
    }

    const db = await this.openDB();
    const list = await new Promise<GameSaveData[]>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as GameSaveData[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to list save slots.'));
    });
    db.close();
    return list.map((r) => this.migrateSaveData(r));
  }

  async deleteSlot(slot: string): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      this.memoryFallback.delete(slot);
      return;
    }

    const db = await this.openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = store.delete(slot);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to delete save slot.'));
    });
    db.close();
  }

  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'slot' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
    });
  }
}
