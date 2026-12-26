import { cloneScene, SerializedScene } from '../world/SceneSerializer';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SceneSaveSlotMeta {
  id: string;
  name: string;
  sceneId: string;
  sceneName: string;
  projectionMode: SerializedScene['projectionMode'];
  entityCount: number;
  tileCols: number;
  tileRows: number;
  savedAt: string;
  updatedAt: string;
  sizeBytes: number;
  thumbnailDataUrl: string;
}

export interface SceneSaveSlotRecord {
  meta: SceneSaveSlotMeta;
  scene: SerializedScene;
}

export interface SceneSlotStorageStats {
  slotCount: number;
  totalBytes: number;
  quotaBytes: number;
}

export interface ExportedSceneSlotBundle {
  format: 'pixi-forge-scene-slot';
  version: '1.0';
  meta: Omit<SceneSaveSlotMeta, 'id'>;
  scene: SerializedScene;
}

const INDEX_KEY = 'pixi_forge_scene_slots_v1:index';
const SLOT_KEY_PREFIX = 'pixi_forge_scene_slots_v1:slot:';
const DEFAULT_QUOTA_BYTES = 5 * 1024 * 1024; // ~5 MB typical browser localStorage budget

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Fallback below if localStorage access is blocked
  }
  return new MemoryStorage();
}

function measureBytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

function makeSlotId(): string {
  return `slot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isValidSerializedScene(raw: unknown): raw is SerializedScene {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<SerializedScene>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.name === 'string' &&
    (candidate.projectionMode === 'topdown-25d' || candidate.projectionMode === 'isometric') &&
    Array.isArray(candidate.entities) &&
    !!candidate.tileLayer &&
    Array.isArray(candidate.tileLayer.data) &&
    typeof candidate.tileLayer.width === 'number' &&
    typeof candidate.tileLayer.height === 'number' &&
    !!candidate.lighting &&
    !!candidate.bounds
  );
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export class SceneSlotManager {
  private readonly storage: StorageLike;
  private readonly quotaBytes: number;

  constructor(storage?: StorageLike, quotaBytes = DEFAULT_QUOTA_BYTES) {
    this.storage = storage ?? getDefaultStorage();
    this.quotaBytes = quotaBytes;
  }

  private readIndex(): SceneSaveSlotMeta[] {
    try {
      const raw = this.storage.getItem(INDEX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is SceneSaveSlotMeta =>
          !!item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.sceneId === 'string'
      );
    } catch {
      return [];
    }
  }

  private writeIndex(entries: SceneSaveSlotMeta[]): void {
    this.storage.setItem(INDEX_KEY, JSON.stringify(entries));
  }

  private safeSetItem(key: string, value: string): void {
    try {
      this.storage.setItem(key, value);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
        throw new Error('Local storage quota exceeded. Delete an older save slot to free space.');
      }
      throw err instanceof Error ? err : new Error('Failed to write save slot to local storage.');
    }
  }

  listSlots(): SceneSaveSlotMeta[] {
    return this.readIndex().sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getStorageStats(): SceneSlotStorageStats {
    const index = this.readIndex();
    const indexWithoutThumbs = index.map(({ thumbnailDataUrl: _t, ...rest }) => rest);
    const totalBytes = index.reduce(
      (acc, s) => acc + (s.sizeBytes || 0),
      measureBytes(JSON.stringify(indexWithoutThumbs))
    );
    return {
      slotCount: index.length,
      totalBytes,
      quotaBytes: this.quotaBytes,
    };
  }

  saveSlot(name: string, scene: SerializedScene, thumbnailDataUrl: string): SceneSaveSlotRecord {
    const cleanName = name.trim() || scene.name || 'Untitled Scene Slot';
    const id = makeSlotId();
    const now = new Date().toISOString();
    const cloned = cloneScene(scene);
    const sceneJson = JSON.stringify(cloned);
    const sizeBytes = measureBytes(sceneJson) + measureBytes(thumbnailDataUrl);

    const meta: SceneSaveSlotMeta = {
      id,
      name: cleanName,
      sceneId: cloned.id,
      sceneName: cloned.name,
      projectionMode: cloned.projectionMode,
      entityCount: cloned.entities.length,
      tileCols: cloned.tileLayer.width,
      tileRows: cloned.tileLayer.height,
      savedAt: now,
      updatedAt: now,
      sizeBytes,
      thumbnailDataUrl,
    };

    const index = this.readIndex();
    this.safeSetItem(`${SLOT_KEY_PREFIX}${id}`, sceneJson);
    try {
      this.writeIndex([meta, ...index]);
    } catch (err) {
      this.storage.removeItem(`${SLOT_KEY_PREFIX}${id}`);
      throw err;
    }

    return { meta, scene: cloned };
  }

  overwriteSlot(
    id: string,
    scene: SerializedScene,
    thumbnailDataUrl: string,
    newName?: string
  ): SceneSaveSlotRecord | null {
    const index = this.readIndex();
    const existingIdx = index.findIndex((s) => s.id === id);
    if (existingIdx < 0) return null;

    const existing = index[existingIdx]!;
    const now = new Date().toISOString();
    const cloned = cloneScene(scene);
    const sceneJson = JSON.stringify(cloned);
    const sizeBytes = measureBytes(sceneJson) + measureBytes(thumbnailDataUrl);

    const updatedMeta: SceneSaveSlotMeta = {
      id: existing.id,
      name: newName?.trim() || existing.name,
      sceneId: cloned.id,
      sceneName: cloned.name,
      projectionMode: cloned.projectionMode,
      entityCount: cloned.entities.length,
      tileCols: cloned.tileLayer.width,
      tileRows: cloned.tileLayer.height,
      savedAt: existing.savedAt,
      updatedAt: now,
      sizeBytes,
      thumbnailDataUrl,
    };

    this.safeSetItem(`${SLOT_KEY_PREFIX}${id}`, sceneJson);
    const nextIndex = [...index];
    nextIndex[existingIdx] = updatedMeta;
    this.writeIndex(nextIndex);

    return { meta: updatedMeta, scene: cloned };
  }

  loadSlot(id: string): SceneSaveSlotRecord | null {
    const index = this.readIndex();
    const meta = index.find((s) => s.id === id);
    if (!meta) return null;

    const rawScene = this.storage.getItem(`${SLOT_KEY_PREFIX}${id}`);
    if (!rawScene) return null;

    try {
      const parsed = JSON.parse(rawScene) as unknown;
      if (!isValidSerializedScene(parsed)) return null;
      return { meta: { ...meta }, scene: cloneScene(parsed) };
    } catch {
      return null;
    }
  }

  renameSlot(id: string, newName: string): SceneSaveSlotMeta | null {
    const trimmed = newName.trim();
    if (!trimmed) return null;

    const index = this.readIndex();
    const idx = index.findIndex((s) => s.id === id);
    if (idx < 0) return null;

    const updated: SceneSaveSlotMeta = {
      ...index[idx]!,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    };
    const nextIndex = [...index];
    nextIndex[idx] = updated;
    this.writeIndex(nextIndex);
    return { ...updated };
  }

  deleteSlot(id: string): boolean {
    const index = this.readIndex();
    const nextIndex = index.filter((s) => s.id !== id);
    if (nextIndex.length === index.length) return false;

    this.storage.removeItem(`${SLOT_KEY_PREFIX}${id}`);
    this.writeIndex(nextIndex);
    return true;
  }

  exportSlotJSON(id: string): string | null {
    const record = this.loadSlot(id);
    if (!record) return null;

    const { id: _ignored, ...restMeta } = record.meta;
    const bundle: ExportedSceneSlotBundle = {
      format: 'pixi-forge-scene-slot',
      version: '1.0',
      meta: restMeta,
      scene: record.scene,
    };
    return JSON.stringify(bundle, null, 2);
  }

  importSlotJSON(
    rawJson: string,
    thumbnailFallbackFactory: (scene: SerializedScene) => string,
    nameOverride?: string
  ): SceneSaveSlotRecord {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('File is not valid JSON.');
    }

    if (parsed && typeof parsed === 'object') {
      const bundle = parsed as Partial<ExportedSceneSlotBundle>;
      if (bundle.format === 'pixi-forge-scene-slot' && isValidSerializedScene(bundle.scene)) {
        const thumb =
          typeof bundle.meta?.thumbnailDataUrl === 'string' &&
          bundle.meta.thumbnailDataUrl.startsWith('data:image/')
            ? bundle.meta.thumbnailDataUrl
            : thumbnailFallbackFactory(bundle.scene);
        const name = nameOverride?.trim() || bundle.meta?.name || bundle.scene.name;
        return this.saveSlot(name, bundle.scene, thumb);
      }
    }

    if (isValidSerializedScene(parsed)) {
      const thumb = thumbnailFallbackFactory(parsed);
      const name = nameOverride?.trim() || parsed.name;
      return this.saveSlot(name, parsed, thumb);
    }

    throw new Error('Unrecognized JSON format. Expected a Pixi Forge scene or save slot JSON.');
  }
}
