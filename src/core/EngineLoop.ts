export interface LoopCallbacks {
  onFixedUpdate: (fixedDt: number) => void;
  onUpdate: (dt: number, elapsed: number) => void;
  onRender: (interpolationAlpha: number) => void;
  onError?: (error: Error) => void;
}

export interface LoopStats {
  fps: number;
  frameTimeMs: number;
  fixedStepsLastFrame: number;
  elapsedTime: number;
  frameCount: number;
}

export class EngineLoop {
  private fixedTimeStep: number;
  private maxFrameDelta: number;
  private timeScale = 1;
  private paused = false;
  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private frameCount = 0;
  private fpsAccumulator = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastFrameTimeMs = 16.67;
  private lastFixedSteps = 0;

  constructor(
    private readonly callbacks: LoopCallbacks,
    fixedTimeStep = 1 / 60,
    maxFrameDelta = 0.1
  ) {
    this.fixedTimeStep = fixedTimeStep;
    this.maxFrameDelta = maxFrameDelta;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.scheduleNextFrame();
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isRunning(): boolean {
    return this.running;
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0, scale);
  }

  getTimeScale(): number {
    return this.timeScale;
  }

  /**
   * Advances the simulation deterministically by a raw delta (seconds).
   * Exposed publicly so unit tests and headless simulations can step the loop without RAF.
   */
  step(rawDeltaSeconds: number): void {
    const clampedDelta = Math.min(Math.max(0, rawDeltaSeconds), this.maxFrameDelta);
    this.lastFrameTimeMs = rawDeltaSeconds * 1000;
    this.frameCount++;

    this.fpsAccumulator += rawDeltaSeconds;
    this.fpsFrames++;
    if (this.fpsAccumulator >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccumulator);
      this.fpsAccumulator = 0;
      this.fpsFrames = 0;
    }

    const scaledDelta = this.paused ? 0 : clampedDelta * this.timeScale;
    this.elapsedTime += scaledDelta;
    this.accumulator += scaledDelta;

    let steps = 0;
    const maxSubSteps = 8;
    while (this.accumulator >= this.fixedTimeStep && steps < maxSubSteps) {
      this.callbacks.onFixedUpdate(this.fixedTimeStep);
      this.accumulator -= this.fixedTimeStep;
      steps++;
    }
    if (steps === maxSubSteps) {
      this.accumulator = 0;
    }
    this.lastFixedSteps = steps;

    this.callbacks.onUpdate(scaledDelta, this.elapsedTime);

    const alpha = this.fixedTimeStep > 0 ? this.accumulator / this.fixedTimeStep : 0;
    this.callbacks.onRender(alpha);
  }

  resetStats(): void {
    this.accumulator = 0;
    this.elapsedTime = 0;
    this.frameCount = 0;
    this.fpsAccumulator = 0;
    this.fpsFrames = 0;
    this.currentFps = 0;
    this.lastFrameTimeMs = 0;
    this.lastFixedSteps = 0;
  }

  getStats(): LoopStats {
    return {
      fps: this.currentFps,
      frameTimeMs: this.lastFrameTimeMs,
      fixedStepsLastFrame: this.lastFixedSteps,
      elapsedTime: this.elapsedTime,
      frameCount: this.frameCount,
    };
  }

  private scheduleNextFrame(): void {
    if (!this.running || typeof requestAnimationFrame === 'undefined') return;
    this.rafId = requestAnimationFrame((now) => {
      if (!this.running) return;
      const rawDelta = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      try {
        this.step(rawDelta);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.callbacks.onError?.(error);
        this.stop();
        return;
      }
      this.scheduleNextFrame();
    });
  }
}
