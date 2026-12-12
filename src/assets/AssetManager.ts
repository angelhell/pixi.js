import { Assets, Texture } from 'pixi.js';
import { EngineEventMap, EventBus } from '../core/EventBus';
import { TextureManager } from '../rendering/TextureManager';
import { AssetEntry, AssetKind, AssetManifest } from './AssetManifest';
import { SpriteSheetJSON, TextureAtlas } from './TextureAtlas';

export type AssetStatus = 'registered' | 'loading' | 'loaded' | 'error';

export interface AssetRecord {
  id: string;
  kind: AssetKind;
  group: string;
  src: string;
  status: AssetStatus;
  width?: number;
  height?: number;
  previewSource?: HTMLCanvasElement | string;
  metadata?: Record<string, unknown>;
  errorMessage?: string;
}

export class AssetManager {
  private registry = new Map<string, AssetEntry>();
  private records = new Map<string, AssetRecord>();
  private dataCache = new Map<string, unknown>();
  private atlases = new Map<string, TextureAtlas>();
  private groupTextureIds = new Map<string, Set<string>>();

  constructor(
    private readonly textureManager: TextureManager,
    private readonly events?: EventBus<EngineEventMap>
  ) {}

  registerManifest(manifest: AssetManifest): void {
    for (const entry of manifest.assets) {
      this.registerAsset(entry);
    }
  }

  registerAsset(entry: AssetEntry): void {
    this.registry.set(entry.id, entry);
    if (!this.records.has(entry.id)) {
      this.records.set(entry.id, {
        id: entry.id,
        kind: entry.kind,
        group: entry.group,
        src: entry.src,
        status: 'registered',
        metadata: entry.metadata,
      });
    }
  }

  registerGeneratedTexture(
    id: string,
    source: HTMLCanvasElement,
    group = 'procedural',
    metadata?: Record<string, unknown>
  ): Texture {
    const tex = Texture.from(source);
    tex.label = id;
    this.textureManager.register(id, tex, 'canvas');
    this.trackGroupTexture(group, id);
    this.dataCache.set(id, tex);
    this.records.set(id, {
      id,
      kind: 'texture',
      group,
      src: 'procedural://canvas',
      status: 'loaded',
      width: source.width,
      height: source.height,
      previewSource: source,
      metadata,
    });
    return tex;
  }

  registerGeneratedAtlas(
    id: string,
    source: HTMLCanvasElement,
    sheet: SpriteSheetJSON,
    group = 'procedural',
    metadata?: Record<string, unknown>
  ): TextureAtlas {
    const baseTex = this.registerGeneratedTexture(`${id}_base`, source, group, metadata);
    const atlas = new TextureAtlas(id, baseTex, sheet);
    this.atlases.set(id, atlas);
    for (const [frameName, frameTex] of atlas.frames.entries()) {
      const key = `${id}:${frameName}`;
      this.textureManager.register(key, frameTex, 'atlas-frame');
      this.trackGroupTexture(group, key);
    }
    this.dataCache.set(id, atlas);
    this.records.set(id, {
      id,
      kind: 'spritesheet',
      group,
      src: 'procedural://atlas',
      status: 'loaded',
      width: source.width,
      height: source.height,
      previewSource: source,
      metadata: {
        ...metadata,
        frameCount: atlas.frames.size,
        animations: Array.from(atlas.animations.keys()),
      },
    });
    return atlas;
  }

  registerData(id: string, kind: AssetKind, data: unknown, group = 'runtime', src = 'memory://data'): void {
    this.dataCache.set(id, data);
    this.records.set(id, {
      id,
      kind,
      group,
      src,
      status: 'loaded',
    });
  }

  async loadGroup(group: string, onProgress?: (progress: number) => void): Promise<void> {
    const entries = Array.from(this.registry.values()).filter((e) => e.group === group);
    const total = entries.length;
    if (total === 0) {
      onProgress?.(1);
      this.events?.emit('assets:loaded', { group });
      return;
    }

    let loaded = 0;
    for (const entry of entries) {
      await this.loadAsset(entry.id);
      loaded++;
      const progress = loaded / total;
      onProgress?.(progress);
      this.events?.emit('assets:progress', { group, progress, loaded, total });
    }
    this.events?.emit('assets:loaded', { group });
  }

  async loadAsset(id: string): Promise<unknown> {
    if (this.dataCache.has(id)) {
      return this.dataCache.get(id);
    }
    const entry = this.registry.get(id);
    if (!entry) {
      throw new Error(`Asset "${id}" is not registered in AssetManager.`);
    }

    const rec = this.records.get(id);
    if (rec) rec.status = 'loading';

    try {
      let result: unknown;
      if (entry.kind === 'texture') {
        const texture = await Assets.load<Texture>(entry.src);
        texture.label = entry.id;
        this.textureManager.register(entry.id, texture, 'image');
        this.trackGroupTexture(entry.group, entry.id);
        result = texture;
        if (rec) {
          rec.width = texture.width;
          rec.height = texture.height;
          rec.previewSource = entry.src;
        }
      } else if (entry.kind === 'json' || entry.kind === 'map') {
        const res = await fetch(entry.src);
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${entry.src}`);
        result = await res.json();
      } else if (entry.kind === 'spritesheet') {
        const res = await fetch(entry.src);
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${entry.src}`);
        const sheet = (await res.json()) as SpriteSheetJSON;
        const imgPath = sheet.meta?.image ?? entry.src.replace(/\.json$/i, '.png');
        const baseTex = await Assets.load<Texture>(imgPath);
        const atlas = new TextureAtlas(entry.id, baseTex, sheet);
        this.atlases.set(entry.id, atlas);
        result = atlas;
        if (rec) {
          rec.width = baseTex.width;
          rec.height = baseTex.height;
          rec.previewSource = imgPath;
        }
      } else if (entry.kind === 'font' && typeof FontFace !== 'undefined') {
        const face = new FontFace(entry.id, `url(${entry.src})`);
        await face.load();
        document.fonts.add(face);
        result = face;
      } else {
        result = entry.src;
      }

      this.dataCache.set(id, result);
      if (rec) rec.status = 'loaded';
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (rec) {
        rec.status = 'error';
        rec.errorMessage = error.message;
      }
      this.events?.emit('assets:error', { id, error });
      throw error;
    }
  }

  get<T = unknown>(id: string): T | undefined {
    return this.dataCache.get(id) as T | undefined;
  }

  getTexture(id: string): Texture | undefined {
    return this.textureManager.get(id);
  }

  getAtlas(id: string): TextureAtlas | undefined {
    return this.atlases.get(id);
  }

  has(id: string): boolean {
    return this.dataCache.has(id) || this.textureManager.has(id);
  }

  listRecords(): AssetRecord[] {
    return Array.from(this.records.values());
  }

  unloadGroup(group: string): void {
    const texIds = this.groupTextureIds.get(group);
    if (texIds) {
      for (const texId of texIds) {
        this.textureManager.release(texId, true);
      }
      this.groupTextureIds.delete(group);
    }
    for (const [id, rec] of this.records.entries()) {
      if (rec.group === group) {
        const atlas = this.atlases.get(id);
        if (atlas) {
          atlas.destroy();
          this.atlases.delete(id);
        }
        this.dataCache.delete(id);
        rec.status = 'registered';
      }
    }
  }

  private trackGroupTexture(group: string, textureId: string): void {
    let set = this.groupTextureIds.get(group);
    if (!set) {
      set = new Set();
      this.groupTextureIds.set(group, set);
    }
    set.add(textureId);
  }

  clear(): void {
    for (const atlas of this.atlases.values()) {
      atlas.destroy();
    }
    this.atlases.clear();
    this.dataCache.clear();
    this.records.clear();
    this.registry.clear();
  }
}
