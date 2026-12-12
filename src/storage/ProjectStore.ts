import { ForgeProject } from '../world/SceneSerializer';

export class ProjectStore {
  private readonly dbName = 'pixi_forge_projects_db';
  private readonly storeName = 'projects';
  private memoryFallback = new Map<string, ForgeProject>();

  async saveProject(project: ForgeProject): Promise<void> {
    const record: ForgeProject = {
      ...structuredClone(project),
      updatedAt: new Date().toISOString(),
    };

    if (typeof indexedDB === 'undefined') {
      this.memoryFallback.set(record.id, record);
      return;
    }

    const db = await this.openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to save project.'));
    });
    db.close();
  }

  async loadProject(id: string): Promise<ForgeProject | null> {
    if (typeof indexedDB === 'undefined') {
      const hit = this.memoryFallback.get(id);
      return hit ? structuredClone(hit) : null;
    }

    const db = await this.openDB();
    const result = await new Promise<ForgeProject | undefined>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result as ForgeProject | undefined);
      req.onerror = () => reject(req.error ?? new Error('Failed to read project.'));
    });
    db.close();
    return result ? structuredClone(result) : null;
  }

  async listProjects(): Promise<ForgeProject[]> {
    if (typeof indexedDB === 'undefined') {
      return Array.from(this.memoryFallback.values()).map((p) => structuredClone(p));
    }

    const db = await this.openDB();
    const list = await new Promise<ForgeProject[]>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as ForgeProject[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to list projects.'));
    });
    db.close();
    return list;
  }

  async deleteProject(id: string): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      this.memoryFallback.delete(id);
      return;
    }

    const db = await this.openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to delete project.'));
    });
    db.close();
  }

  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open ProjectStore DB.'));
    });
  }
}
