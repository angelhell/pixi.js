import { Texture } from 'pixi.js';

export interface AnimationFrameEvent {
  frame: number;
  name: string;
}

export interface SpriteAnimationClip {
  name: string;
  frames: Texture[];
  fps: number;
  loop: boolean;
  events?: AnimationFrameEvent[];
}

export interface SpriteAnimationMetadata {
  name: string;
  frameNames: string[];
  fps: number;
  loop: boolean;
  events?: AnimationFrameEvent[];
}

export class SpriteAnimationPlayer {
  private clips = new Map<string, SpriteAnimationClip>();
  private currentClip: SpriteAnimationClip | null = null;
  private frameIndex = 0;
  private elapsed = 0;
  private playing = true;
  private speedScale = 1;
  private onFrameEvent?: (eventName: string, frame: number) => void;
  private onClipComplete?: (clipName: string) => void;

  constructor(callbacks?: {
    onFrameEvent?: (eventName: string, frame: number) => void;
    onClipComplete?: (clipName: string) => void;
  }) {
    this.onFrameEvent = callbacks?.onFrameEvent;
    this.onClipComplete = callbacks?.onClipComplete;
  }

  addClip(clip: SpriteAnimationClip): void {
    this.clips.set(clip.name, clip);
  }

  getClip(name: string): SpriteAnimationClip | undefined {
    return this.clips.get(name);
  }

  listClipNames(): string[] {
    return Array.from(this.clips.keys());
  }

  play(clipName: string, restart = false): boolean {
    const clip = this.clips.get(clipName);
    if (!clip || clip.frames.length === 0) return false;

    if (this.currentClip?.name === clipName && !restart) {
      this.playing = true;
      return true;
    }

    this.currentClip = clip;
    this.frameIndex = 0;
    this.elapsed = 0;
    this.playing = true;
    this.triggerFrameEvents(0);
    return true;
  }

  pause(): void {
    this.playing = false;
  }

  resume(): void {
    this.playing = true;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  setSpeedScale(scale: number): void {
    this.speedScale = Math.max(0.05, scale);
  }

  getSpeedScale(): number {
    return this.speedScale;
  }

  setFrame(index: number): void {
    if (!this.currentClip || this.currentClip.frames.length === 0) return;
    const clamped = Math.max(0, Math.min(this.currentClip.frames.length - 1, Math.floor(index)));
    this.frameIndex = clamped;
    this.elapsed = 0;
  }

  getCurrentClipName(): string | null {
    return this.currentClip?.name ?? null;
  }

  getCurrentFrameIndex(): number {
    return this.frameIndex;
  }

  getTotalFrames(): number {
    return this.currentClip?.frames.length ?? 0;
  }

  getCurrentTexture(): Texture | null {
    if (!this.currentClip || this.currentClip.frames.length === 0) return null;
    return this.currentClip.frames[this.frameIndex] ?? this.currentClip.frames[0] ?? null;
  }

  update(dt: number): Texture | null {
    if (!this.currentClip || this.currentClip.frames.length === 0) return null;
    if (!this.playing) return this.getCurrentTexture();

    const frameDuration = 1 / Math.max(1, this.currentClip.fps * this.speedScale);
    this.elapsed += dt;

    while (this.elapsed >= frameDuration) {
      this.elapsed -= frameDuration;
      const next = this.frameIndex + 1;
      if (next >= this.currentClip.frames.length) {
        if (this.currentClip.loop) {
          this.frameIndex = 0;
          this.triggerFrameEvents(0);
        } else {
          this.frameIndex = this.currentClip.frames.length - 1;
          this.playing = false;
          this.onClipComplete?.(this.currentClip.name);
          break;
        }
      } else {
        this.frameIndex = next;
        this.triggerFrameEvents(this.frameIndex);
      }
    }

    return this.getCurrentTexture();
  }

  private triggerFrameEvents(frame: number): void {
    if (!this.currentClip?.events || !this.onFrameEvent) return;
    for (const ev of this.currentClip.events) {
      if (ev.frame === frame) {
        this.onFrameEvent(ev.name, frame);
      }
    }
  }
}
