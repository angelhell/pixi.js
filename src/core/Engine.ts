import {
  EngineConfig,
  QUALITY_PRESETS,
  QualityPreset,
  QualitySettings,
  resolveEngineConfig,
} from './EngineConfig';
import { EngineEventMap, EventBus } from './EventBus';
import { EngineLoop, LoopStats } from './EngineLoop';
import { EngineSystem, SystemRegistry } from './SystemRegistry';

export type EngineLifecycleState = 'uninitialized' | 'initializing' | 'ready' | 'running' | 'paused' | 'stopped';

export interface EngineSnapshot {
  state: EngineLifecycleState;
  quality: QualitySettings;
  loop: LoopStats;
  systemCount: number;
}

export class Engine {
  public readonly config: EngineConfig;
  public readonly events: EventBus<EngineEventMap>;
  public readonly systems: SystemRegistry;
  public readonly loop: EngineLoop;

  private state: EngineLifecycleState = 'uninitialized';
  private qualitySettings: QualitySettings;
  private resizeObserver: ResizeObserver | null = null;
  private onResizeCallbacks = new Set<(width: number, height: number) => void>();

  constructor(config?: Partial<EngineConfig>) {
    this.config = resolveEngineConfig(config);
    this.qualitySettings = { ...QUALITY_PRESETS[this.config.quality] };
    this.events = new EventBus<EngineEventMap>();
    this.systems = new SystemRegistry();

    this.loop = new EngineLoop(
      {
        onFixedUpdate: (fixedDt) => {
          this.systems.fixedUpdateAll(fixedDt);
        },
        onUpdate: (dt, elapsed) => {
          this.systems.updateAll(dt, elapsed);
        },
        onRender: (alpha) => {
          this.systems.renderAll(alpha);
        },
        onError: (error) => {
          this.handleError('EngineLoop', error);
        },
      },
      this.config.fixedTimeStep,
      this.config.maxFrameDelta
    );
    this.loop.setTimeScale(this.config.timeScale);
  }

  getState(): EngineLifecycleState {
    return this.state;
  }

  getQuality(): QualitySettings {
    return { ...this.qualitySettings };
  }

  setQuality(preset: QualityPreset): void {
    this.config.quality = preset;
    this.qualitySettings = { ...QUALITY_PRESETS[preset] };
    this.events.emit('engine:quality-changed', { preset });
  }

  registerSystem(system: EngineSystem, priority?: number): void {
    this.systems.register(system, priority);
  }

  onResize(callback: (width: number, height: number) => void): () => void {
    this.onResizeCallbacks.add(callback);
    return () => this.onResizeCallbacks.delete(callback);
  }

  notifyResize(width: number, height: number): void {
    this.config.width = width;
    this.config.height = height;
    for (const cb of this.onResizeCallbacks) {
      cb(width, height);
    }
  }

  async init(): Promise<void> {
    if (this.state !== 'uninitialized' && this.state !== 'stopped') {
      return;
    }
    this.state = 'initializing';
    try {
      await this.systems.initAll();
      this.bindResizeObserver();
      this.state = 'ready';
      this.events.emit('engine:init', { timestamp: Date.now() });
    } catch (err) {
      this.state = 'stopped';
      const error = err instanceof Error ? err : new Error(String(err));
      this.handleError('Engine.init', error);
      throw error;
    }
  }

  start(): void {
    if (this.state === 'uninitialized' || this.state === 'stopped') {
      throw new Error('Engine must be initialized via await engine.init() before calling start().');
    }
    this.loop.setPaused(false);
    this.loop.start();
    this.state = 'running';
    this.events.emit('engine:start', { timestamp: Date.now() });
  }

  pause(): void {
    if (this.state !== 'running') return;
    this.loop.setPaused(true);
    this.state = 'paused';
    this.events.emit('engine:pause', { paused: true });
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.loop.setPaused(false);
    this.state = 'running';
    this.events.emit('engine:pause', { paused: false });
  }

  stop(): void {
    if (this.state === 'stopped' || this.state === 'uninitialized') return;
    this.loop.stop();
    this.state = 'stopped';
    this.events.emit('engine:stop', { timestamp: Date.now() });
  }

  shutdown(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.systems.destroyAll();
    this.onResizeCallbacks.clear();
    this.events.clear();
    this.loop.resetStats();
    this.state = 'uninitialized';
  }

  async restart(reRegisterSystems?: () => void): Promise<void> {
    this.shutdown();
    reRegisterSystems?.();
    await this.init();
    this.start();
    this.events.emit('engine:restart', { timestamp: Date.now() });
  }

  getSnapshot(): EngineSnapshot {
    return {
      state: this.state,
      quality: this.getQuality(),
      loop: this.loop.getStats(),
      systemCount: this.systems.list().length,
    };
  }

  private bindResizeObserver(): void {
    const el = this.config.mountElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver?.disconnect();
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        if (w !== this.config.width || h !== this.config.height) {
          this.notifyResize(w, h);
        }
      }
    });
    this.resizeObserver.observe(el);
  }

  private handleError(source: string, error: Error): void {
    console.error(`[Pixi25DEngine:${source}]`, error);
    this.events.emit('engine:error', { source, error });
  }
}
