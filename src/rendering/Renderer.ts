import { AnimatedSprite, Application, Container, Sprite, TilingSprite } from 'pixi.js';
import { EngineConfig } from '../core/EngineConfig';
import { DEFAULT_RENDER_LAYERS, RenderLayerDefinition, RenderLayerId } from './RenderLayers';
import { TextureManager } from './TextureManager';
import { SpriteRenderer } from './SpriteRenderer';

export interface RenderDiagnostics {
  backend: string;
  width: number;
  height: number;
  resolution: number;
  activeSprites: number;
  textureCount: number;
  estimatedTextureMemoryMB: number;
  containerCount: number;
  estimatedDrawCalls: number;
}

export interface IRenderBackend {
  readonly backendName: string;
  readonly textures: TextureManager;
  readonly sprites: SpriteRenderer;
  init(config: EngineConfig): Promise<void>;
  resize(width: number, height: number, resolutionScale?: number): void;
  hasLayer(id: RenderLayerId): boolean;
  getLayer(id: RenderLayerId): Container;
  getRootStage(): Container;
  getCanvas(): HTMLCanvasElement | null;
  render(): void;
  getDiagnostics(): RenderDiagnostics;
  destroy(): void;
}

export class PixiRenderer implements IRenderBackend {
  public readonly backendName = 'PixiJS v8 (WebGL2/WebGPU)';
  public readonly textures = new TextureManager();
  public readonly sprites = new SpriteRenderer();

  private app: Application | null = null;
  private layers = new Map<RenderLayerId, Container>();
  private worldContainer = new Container({ label: 'world-root' });
  private screenContainer = new Container({ label: 'screen-root' });
  private initialized = false;
  private width = 1280;
  private height = 720;
  private resolution = 1;

  async init(config: EngineConfig): Promise<void> {
    if (this.initialized) return;

    this.width = config.width;
    this.height = config.height;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.resolution = Math.min(2, dpr);

    this.app = new Application();
    await this.app.init({
      width: this.width,
      height: this.height,
      backgroundColor: config.backgroundColor,
      antialias: true,
      resolution: this.resolution,
      autoDensity: true,
      preference: config.rendererPreference,
      autoStart: false,
    });

    if (config.mountElement) {
      config.mountElement.innerHTML = '';
      config.mountElement.appendChild(this.app.canvas);
    }

    this.app.stage.label = 'engine-stage';
    this.app.stage.addChild(this.worldContainer);
    this.app.stage.addChild(this.screenContainer);

    this.setupLayers(DEFAULT_RENDER_LAYERS);
    this.initialized = true;
  }

  private setupLayers(definitions: readonly RenderLayerDefinition[]): void {
    if (!this.app) return;
    const sorted = [...definitions].sort((a, b) => a.order - b.order);

    for (const def of sorted) {
      const container = new Container({ label: `layer:${def.id}` });
      container.sortableChildren = def.sortable;
      container.zIndex = def.order;
      this.layers.set(def.id, container);

      if (def.space === 'world') {
        this.worldContainer.addChild(container);
      } else if (def.id === 'skybox') {
        this.app.stage.addChildAt(container, 0);
      } else {
        this.screenContainer.addChild(container);
      }
    }

    this.worldContainer.sortableChildren = true;
    this.screenContainer.sortableChildren = true;
  }

  getApplication(): Application | null {
    return this.app;
  }

  hasLayer(id: RenderLayerId): boolean {
    return this.layers.has(id);
  }

  getLayer(id: RenderLayerId): Container {
    const layer = this.layers.get(id);
    if (!layer) {
      throw new Error(`Render layer "${id}" does not exist.`);
    }
    return layer;
  }

  getWorldContainer(): Container {
    return this.worldContainer;
  }

  getRootStage(): Container {
    if (!this.app) {
      throw new Error('PixiRenderer is not initialized.');
    }
    return this.app.stage;
  }

  getCanvas(): HTMLCanvasElement | null {
    return this.app?.canvas ?? null;
  }

  resize(width: number, height: number, resolutionScale = 1): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.resolution = Math.max(0.5, Math.min(2, dpr * resolutionScale));

    if (this.initialized && this.app?.renderer) {
      this.app.renderer.resolution = this.resolution;
      this.app.renderer.resize(this.width, this.height);
    }
  }

  setBackgroundColor(hex: number): void {
    if (this.initialized && this.app?.renderer) {
      this.app.renderer.background.color = hex;
    }
  }

  render(): void {
    if (!this.initialized || !this.app?.renderer) return;
    this.app.render();
  }

  getDiagnostics(): RenderDiagnostics {
    let containerCount = 0;
    let liveSprites = 0;
    const walkStage = (node: Container): void => {
      containerCount++;
      if (node instanceof Sprite || node instanceof TilingSprite || node instanceof AnimatedSprite) {
        if (node.visible && node.alpha > 0) {
          liveSprites++;
        }
      }
      for (const child of node.children) {
        if (child instanceof Container) {
          walkStage(child);
        }
      }
    };
    if (this.app) {
      walkStage(this.app.stage);
    }

    const activeSprites = Math.max(liveSprites, this.sprites.getActiveCount());
    const estimatedDrawCalls = Math.max(1, Math.ceil(activeSprites / 16) + this.layers.size);
    const textureMemMB = this.textures.estimateMemoryBytes() / (1024 * 1024);

    return {
      backend: this.app?.renderer.name ?? this.backendName,
      width: this.width,
      height: this.height,
      resolution: this.resolution,
      activeSprites,
      textureCount: this.textures.getCount(),
      estimatedTextureMemoryMB: Number(textureMemMB.toFixed(2)),
      containerCount,
      estimatedDrawCalls,
    };
  }

  destroy(): void {
    if (!this.initialized) return;
    this.sprites.clear();
    this.textures.clear(true);
    this.layers.clear();
    this.app?.destroy({ removeView: true }, { children: true, texture: false });
    this.app = null;
    this.initialized = false;
  }
}

/**
 * Lightweight headless backend for unit tests or server-side simulation verification.
 */
export class HeadlessRenderBackend implements IRenderBackend {
  public readonly backendName = 'Headless';
  public readonly textures = new TextureManager();
  public readonly sprites = new SpriteRenderer();
  private stage = new Container({ label: 'headless-stage' });
  private layers = new Map<RenderLayerId, Container>();
  private width = 1280;
  private height = 720;

  async init(config: EngineConfig): Promise<void> {
    this.width = config.width;
    this.height = config.height;
    for (const def of DEFAULT_RENDER_LAYERS) {
      const c = new Container({ label: `layer:${def.id}` });
      c.sortableChildren = def.sortable;
      this.layers.set(def.id, c);
      this.stage.addChild(c);
    }
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  hasLayer(id: RenderLayerId): boolean {
    return this.layers.has(id);
  }

  getLayer(id: RenderLayerId): Container {
    const layer = this.layers.get(id);
    if (!layer) throw new Error(`Layer "${id}" missing`);
    return layer;
  }

  getRootStage(): Container {
    return this.stage;
  }

  getCanvas(): HTMLCanvasElement | null {
    return null;
  }

  render(): void {
    // No-op in headless mode
  }

  getDiagnostics(): RenderDiagnostics {
    return {
      backend: this.backendName,
      width: this.width,
      height: this.height,
      resolution: 1,
      activeSprites: this.sprites.getActiveCount(),
      textureCount: this.textures.getCount(),
      estimatedTextureMemoryMB: 0,
      containerCount: this.layers.size + 1,
      estimatedDrawCalls: 0,
    };
  }

  destroy(): void {
    this.sprites.clear();
    this.textures.clear(false);
    this.layers.clear();
    this.stage.destroy({ children: true });
  }
}
