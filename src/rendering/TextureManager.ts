import { Texture } from 'pixi.js';

export interface ManagedTextureEntry {
  id: string;
  texture: Texture;
  width: number;
  height: number;
  sourceType: 'image' | 'canvas' | 'atlas-frame' | 'render-target';
  refCount: number;
}

export class TextureManager {
  private registry = new Map<string, ManagedTextureEntry>();

  register(
    id: string,
    texture: Texture,
    sourceType: ManagedTextureEntry['sourceType'] = 'image'
  ): ManagedTextureEntry {
    const existing = this.registry.get(id);
    if (existing) {
      existing.refCount++;
      return existing;
    }
    const entry: ManagedTextureEntry = {
      id,
      texture,
      width: texture.width,
      height: texture.height,
      sourceType,
      refCount: 1,
    };
    this.registry.set(id, entry);
    return entry;
  }

  get(id: string): Texture | undefined {
    return this.registry.get(id)?.texture;
  }

  has(id: string): boolean {
    return this.registry.has(id);
  }

  createFromCanvas(id: string, canvas: HTMLCanvasElement): Texture {
    const existing = this.registry.get(id);
    if (existing) {
      existing.refCount++;
      return existing.texture;
    }
    const texture = Texture.from(canvas);
    this.register(id, texture, 'canvas');
    return texture;
  }

  release(id: string, destroyTexture = true): boolean {
    const entry = this.registry.get(id);
    if (!entry) return false;
    entry.refCount--;
    if (entry.refCount <= 0) {
      if (destroyTexture) {
        entry.texture.destroy(entry.sourceType === 'canvas');
      }
      this.registry.delete(id);
      return true;
    }
    return false;
  }

  list(): readonly ManagedTextureEntry[] {
    return Array.from(this.registry.values());
  }

  listIds(): string[] {
    return Array.from(this.registry.keys());
  }

  getCount(): number {
    return this.registry.size;
  }

  estimateMemoryBytes(): number {
    let bytes = 0;
    for (const entry of this.registry.values()) {
      bytes += Math.max(1, entry.width) * Math.max(1, entry.height) * 4;
    }
    return bytes;
  }

  clear(destroyAll = true): void {
    if (destroyAll) {
      for (const entry of this.registry.values()) {
        entry.texture.destroy(entry.sourceType === 'canvas');
      }
    }
    this.registry.clear();
  }
}
