import { describe, expect, it } from 'vitest';
import { buildDefaultForgeProject } from '../src/demo/DefaultProject';
import { generateProceduralSceneThumbnail } from '../src/editor/SceneThumbnail';
import {
  formatByteSize,
  isValidSerializedScene,
  SceneSlotManager,
  StorageLike,
} from '../src/storage/SceneSlotManager';

class MockStorage implements StorageLike {
  data = new Map<string, string>();
  failQuota = false;

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failQuota) {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

describe('SceneSlotManager & Thumbnail Generation', () => {
  it('saves, lists, loads, and isolates multiple distinct 2.5D and isometric scenes', () => {
    const storage = new MockStorage();
    const mgr = new SceneSlotManager(storage);
    const project = buildDefaultForgeProject();
    const sanctuary = project.scenes[0]!;
    const terrace = project.scenes[1]!;

    const thumbA = generateProceduralSceneThumbnail(sanctuary, 320, 180);
    const thumbB = generateProceduralSceneThumbnail(terrace, 320, 180);
    expect(thumbA.startsWith('data:image/')).toBe(true);
    expect(thumbB.startsWith('data:image/')).toBe(true);

    const slotA = mgr.saveSlot('Moonstone Checkpoint', sanctuary, thumbA);
    const slotB = mgr.saveSlot('Citadel Iso Draft', terrace, thumbB);

    // Mutate source after saving to verify deep clone isolation
    const originalName = sanctuary.name;
    sanctuary.name = 'MUTATED';
    const loadedA = mgr.loadSlot(slotA.meta.id);
    const loadedB = mgr.loadSlot(slotB.meta.id);

    expect(loadedA).not.toBeNull();
    expect(loadedB).not.toBeNull();
    expect(loadedA!.scene.name).toBe(originalName);
    expect(loadedA!.scene.projectionMode).toBe('topdown-25d');
    expect(loadedA!.scene.quests?.quests.length).toBeGreaterThan(0);
    expect(loadedB!.scene.projectionMode).toBe('isometric');
    expect(loadedA!.meta.thumbnailDataUrl).toBe(thumbA);

    const list = mgr.listSlots();
    expect(list.length).toBe(2);
    expect(mgr.getStorageStats().slotCount).toBe(2);
    expect(mgr.getStorageStats().totalBytes).toBeGreaterThan(0);
  });

  it('overwrites, renames, and deletes save slots cleanly', () => {
    const storage = new MockStorage();
    const mgr = new SceneSlotManager(storage);
    const [sanctuary, terrace] = buildDefaultForgeProject().scenes;

    const saved = mgr.saveSlot('Slot One', sanctuary!, 'data:image/jpeg;base64,AAA');
    expect(mgr.renameSlot(saved.meta.id, '   ')).toBeNull();
    const renamed = mgr.renameSlot(saved.meta.id, 'Sanctuary v2');
    expect(renamed?.name).toBe('Sanctuary v2');

    const overwritten = mgr.overwriteSlot(saved.meta.id, terrace!, 'data:image/jpeg;base64,BBB');
    expect(overwritten?.meta.projectionMode).toBe('isometric');
    expect(overwritten?.meta.name).toBe('Sanctuary v2');
    expect(mgr.loadSlot(saved.meta.id)?.scene.id).toBe(terrace!.id);

    expect(mgr.deleteSlot(saved.meta.id)).toBe(true);
    expect(mgr.deleteSlot(saved.meta.id)).toBe(false);
    expect(mgr.listSlots().length).toBe(0);
    expect(mgr.loadSlot(saved.meta.id)).toBeNull();
  });

  it('exports and imports both slot bundles and raw SerializedScene JSON', () => {
    const storageA = new MockStorage();
    const storageB = new MockStorage();
    const mgrA = new SceneSlotManager(storageA);
    const mgrB = new SceneSlotManager(storageB);
    const [sanctuary, terrace] = buildDefaultForgeProject().scenes;

    const saved = mgrA.saveSlot('Exportable Sanctuary', sanctuary!, 'data:image/png;base64,XYZ');
    const bundleJson = mgrA.exportSlotJSON(saved.meta.id);
    expect(bundleJson).not.toBeNull();

    const importedBundle = mgrB.importSlotJSON(bundleJson!, (s) =>
      generateProceduralSceneThumbnail(s, 320, 180)
    );
    expect(importedBundle.meta.name).toBe('Exportable Sanctuary');
    expect(importedBundle.meta.thumbnailDataUrl).toBe('data:image/png;base64,XYZ');
    expect(importedBundle.scene.entities.length).toBe(sanctuary!.entities.length);

    const rawSceneJson = JSON.stringify(terrace);
    const importedRaw = mgrB.importSlotJSON(
      rawSceneJson,
      (s) => generateProceduralSceneThumbnail(s, 320, 180),
      'Imported Terrace'
    );
    expect(importedRaw.meta.name).toBe('Imported Terrace');
    expect(importedRaw.meta.projectionMode).toBe('isometric');
    expect(importedRaw.meta.thumbnailDataUrl.startsWith('data:image/')).toBe(true);

    expect(() =>
      mgrB.importSlotJSON('{not json', () => 'data:image/png;base64,00')
    ).toThrow(/valid JSON/i);
    expect(() =>
      mgrB.importSlotJSON('{"foo": 123}', () => 'data:image/png;base64,00')
    ).toThrow(/Unrecognized JSON/i);
  });

  it('reports friendly error on local storage quota exceeded and validates schemas', () => {
    const storage = new MockStorage();
    const mgr = new SceneSlotManager(storage);
    const [sanctuary] = buildDefaultForgeProject().scenes;

    expect(isValidSerializedScene(sanctuary)).toBe(true);
    expect(isValidSerializedScene({ id: 'x' })).toBe(false);
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(1024 * 1024 * 1.5)).toBe('1.50 MB');

    storage.failQuota = true;
    expect(() => mgr.saveSlot('Too Big', sanctuary!, 'data:image/png;base64,00')).toThrow(
      /quota exceeded/i
    );
    expect(mgr.listSlots().length).toBe(0);
  });
});
