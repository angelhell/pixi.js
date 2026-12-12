import gsap from 'gsap';
import { Graphics } from 'pixi.js';
import { Engine } from '../core/Engine';
import { IRenderBackend } from '../rendering/Renderer';
import { Scene, SceneContext } from './Scene';
import { World } from './World';

export interface SceneTransitionOptions {
  fadeDuration?: number;
  fadeColor?: number;
}

export class SceneManager {
  private scenes = new Map<string, Scene>();
  private currentScene: Scene | null = null;
  private transitionOverlay: Graphics | null = null;
  private transitioning = false;
  private services: Record<string, unknown> = {};

  constructor(
    private readonly engine: Engine,
    private readonly renderer: IRenderBackend,
    private readonly world: World
  ) {}

  setServices(services: Record<string, unknown>): void {
    this.services = services;
  }

  register(scene: Scene): void {
    this.scenes.set(scene.id, scene);
  }

  unregister(sceneId: string): void {
    this.scenes.delete(sceneId);
  }

  getScene(sceneId: string): Scene | undefined {
    return this.scenes.get(sceneId);
  }

  getCurrentScene(): Scene | null {
    return this.currentScene;
  }

  listScenes(): Array<{ id: string; name: string; projectionMode: string }> {
    return Array.from(this.scenes.values()).map((s) => ({
      id: s.id,
      name: s.name,
      projectionMode: s.projectionMode,
    }));
  }

  isTransitioning(): boolean {
    return this.transitioning;
  }

  async switchTo(sceneId: string, options?: SceneTransitionOptions): Promise<void> {
    const nextScene = this.scenes.get(sceneId);
    if (!nextScene) {
      throw new Error(`Scene "${sceneId}" is not registered.`);
    }
    if (this.transitioning) return;

    this.transitioning = true;
    const fromId = this.currentScene?.id ?? null;
    const fadeDuration = options?.fadeDuration ?? 0.35;
    const fadeColor = options?.fadeColor ?? 0x070a12;

    this.engine.events.emit('scene:changing', { from: fromId, to: sceneId });

    try {
      if (fadeDuration > 0 && typeof window !== 'undefined') {
        await this.animateFade(0, 1, fadeDuration * 0.5, fadeColor);
      }

      if (this.currentScene) {
        await this.currentScene._exit();
        await this.currentScene._unload();
      }

      this.world.clearWorldLayers();

      const ctx: SceneContext = {
        engine: this.engine,
        renderer: this.renderer,
        world: this.world,
        services: this.services,
      };

      await nextScene._load(ctx);
      this.currentScene = nextScene;
      await nextScene._enter(ctx);

      this.engine.events.emit('scene:changed', { from: fromId, to: sceneId });

      if (fadeDuration > 0 && typeof window !== 'undefined') {
        await this.animateFade(1, 0, fadeDuration * 0.5, fadeColor);
      }
    } finally {
      this.transitioning = false;
    }
  }

  fixedUpdate(fixedDt: number): void {
    this.currentScene?._fixedUpdate(fixedDt);
  }

  update(dt: number, elapsed: number): void {
    this.currentScene?._update(dt, elapsed);
    this.world.update(dt);
  }

  private async animateFade(fromAlpha: number, toAlpha: number, duration: number, color: number): Promise<void> {
    const overlay = this.ensureOverlay(color);
    overlay.alpha = fromAlpha;
    overlay.visible = true;

    await new Promise<void>((resolve) => {
      gsap.to(overlay, {
        alpha: toAlpha,
        duration,
        ease: 'power2.inOut',
        onComplete: () => {
          if (toAlpha <= 0.001) {
            overlay.visible = false;
          }
          resolve();
        },
      });
    });
  }

  private ensureOverlay(color: number): Graphics {
    const screenFX = this.renderer.getLayer('screenFX');
    const w = this.engine.config.width;
    const h = this.engine.config.height;

    if (!this.transitionOverlay) {
      this.transitionOverlay = new Graphics({ label: 'scene-transition-overlay' });
      screenFX.addChild(this.transitionOverlay);
    }
    this.transitionOverlay.clear();
    this.transitionOverlay.rect(0, 0, w + 4, h + 4);
    this.transitionOverlay.fill({ color, alpha: 1 });
    return this.transitionOverlay;
  }

  destroy(): void {
    if (this.transitionOverlay) {
      gsap.killTweensOf(this.transitionOverlay);
      this.transitionOverlay.destroy();
      this.transitionOverlay = null;
    }
    this.scenes.clear();
    this.currentScene = null;
  }
}
