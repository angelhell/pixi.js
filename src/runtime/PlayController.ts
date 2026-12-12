import { cloneScene, SerializedScene } from '../world/SceneSerializer';
import { RuntimeInput } from './RuntimeInput';
import { RuntimeScene, RuntimeServices } from './RuntimeScene';

export type WorkspaceMode = 'editor' | 'play';
export type PlayStatus = 'idle' | 'playing' | 'paused';

export interface PlayModeSnapshot {
  mode: WorkspaceMode;
  playStatus: PlayStatus;
  fullscreen: boolean;
}

export class PlayController {
  private mode: WorkspaceMode = 'editor';
  private playStatus: PlayStatus = 'idle';
  private fullscreen = false;
  private editorSnapshot: SerializedScene | null = null;
  private listeners = new Set<(state: PlayModeSnapshot) => void>();

  constructor(
    private readonly runtimeScene: RuntimeScene,
    private readonly runtimeInput: RuntimeInput,
    private readonly services: RuntimeServices
  ) {}

  getMode(): WorkspaceMode {
    return this.mode;
  }

  getPlayStatus(): PlayStatus {
    return this.playStatus;
  }

  isFullscreen(): boolean {
    return this.fullscreen;
  }

  getState(): PlayModeSnapshot {
    return {
      mode: this.mode,
      playStatus: this.playStatus,
      fullscreen: this.fullscreen,
    };
  }

  subscribe(listener: (state: PlayModeSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  play(sceneOverride?: SerializedScene, fullscreen = true): void {
    const source = sceneOverride ?? this.runtimeScene.exportSnapshot(this.services);
    if (!source) return;

    this.editorSnapshot = cloneScene(source);
    this.mode = 'play';
    this.playStatus = 'playing';
    this.fullscreen = fullscreen;

    this.runtimeScene.loadScene(this.editorSnapshot, this.services, { playable: true });
    this.runtimeInput.setEnabled(true);
    this.services.engine.loop.setPaused(false);
    this.emit();
  }

  pause(): void {
    if (this.mode !== 'play' || this.playStatus !== 'playing') return;
    this.playStatus = 'paused';
    this.emit();
  }

  resume(): void {
    if (this.mode !== 'play' || this.playStatus !== 'paused') return;
    this.playStatus = 'playing';
    this.emit();
  }

  togglePause(): void {
    if (this.playStatus === 'playing') this.pause();
    else if (this.playStatus === 'paused') this.resume();
  }

  restart(): void {
    if (this.mode !== 'play' || !this.editorSnapshot) return;
    this.playStatus = 'playing';
    this.runtimeScene.loadScene(cloneScene(this.editorSnapshot), this.services, { playable: true });
    this.runtimeInput.setEnabled(true);
    this.emit();
  }

  stop(): SerializedScene | null {
    if (this.mode !== 'play') return null;
    this.mode = 'editor';
    this.playStatus = 'idle';
    this.fullscreen = false;
    this.runtimeInput.setEnabled(false);

    const restored = this.editorSnapshot ? cloneScene(this.editorSnapshot) : null;
    if (restored) {
      this.runtimeScene.loadScene(restored, this.services, { playable: false });
    }
    this.editorSnapshot = null;
    this.emit();
    return restored;
  }

  setFullscreen(fullscreen: boolean): void {
    this.fullscreen = fullscreen;
    this.emit();
  }

  private emit(): void {
    const snap = this.getState();
    for (const cb of this.listeners) cb(snap);
  }
}
