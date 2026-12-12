import { Engine } from '../core/Engine';
import { ProjectionMode } from '../core/EngineConfig';
import { IRenderBackend } from '../rendering/Renderer';
import { World } from './World';

export interface SceneContext {
  engine: Engine;
  renderer: IRenderBackend;
  world: World;
  services: Record<string, unknown>;
}

export abstract class Scene {
  public readonly id: string;
  public readonly name: string;
  public readonly projectionMode: ProjectionMode;

  protected context: SceneContext | null = null;
  private loaded = false;

  constructor(options: { id: string; name: string; projectionMode?: ProjectionMode }) {
    this.id = options.id;
    this.name = options.name;
    this.projectionMode = options.projectionMode ?? 'topdown-25d';
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  /** @internal */
  async _load(context: SceneContext): Promise<void> {
    this.context = context;
    if (!this.loaded) {
      await this.onLoad(context);
      this.loaded = true;
    }
  }

  /** @internal */
  async _enter(context: SceneContext): Promise<void> {
    this.context = context;
    context.world.setProjectionMode(this.projectionMode);
    await this.onEnter(context);
  }

  /** @internal */
  _update(dt: number, elapsed: number): void {
    if (this.context) {
      this.onUpdate(dt, elapsed, this.context);
    }
  }

  /** @internal */
  _fixedUpdate(fixedDt: number): void {
    if (this.context) {
      this.onFixedUpdate(fixedDt, this.context);
    }
  }

  /** @internal */
  async _exit(): Promise<void> {
    if (this.context) {
      await this.onExit(this.context);
    }
  }

  /** @internal */
  async _unload(): Promise<void> {
    if (this.context && this.loaded) {
      await this.onUnload(this.context);
    }
    this.loaded = false;
    this.context = null;
  }

  protected async onLoad(_ctx: SceneContext): Promise<void> {}
  protected async onEnter(_ctx: SceneContext): Promise<void> {}
  protected onUpdate(_dt: number, _elapsed: number, _ctx: SceneContext): void {}
  protected onFixedUpdate(_fixedDt: number, _ctx: SceneContext): void {}
  protected async onExit(_ctx: SceneContext): Promise<void> {}
  protected async onUnload(_ctx: SceneContext): Promise<void> {}
}
