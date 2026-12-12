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
  private missingFallback: Texture | null = null;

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

  getOrFallback(id: string): { texture: Texture; missing: boolean } {
    const found = this.registry.get(id)?.texture;
    if (found) return { texture: found, missing: false };
    return { texture: this.ensureMissingFallback(), missing: true };
  }

  has(id: string): boolean {
    return this.registry.has(id);
  }

  private ensureMissingFallback(): Texture {
    if (this.missingFallback && !this.missingFallback.destroyed) {
      return this.missingFallback;
    }
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 48;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, 48, 48);
        ctx.fillStyle = '#ec4899';
        ctx.fillRect(0, 0, 24, 24);
        ctx.fillRect(24, 24, 24, 24);
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, 46, 46);
      }
      this.missingFallback = Texture.from(c);
      this.missingFallback.label = 'missing_asset_fallback';
      return this.missingFallback;
    }
    this.missingFallback = Texture.WHITE;
    return this.missingFallback;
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
