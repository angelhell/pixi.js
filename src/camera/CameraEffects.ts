import gsap from 'gsap';
import { Camera } from './Camera';

export class CameraEffects {
  private trauma = 0;
  private traumaDecay = 1.9;
  private maxShakeOffset = 18;
  private maxShakeAngle = 0.02;
  private activeTween: gsap.core.Tween | null = null;
  private time = 0;

  constructor(private readonly camera: Camera) {}

  addShake(intensity: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, intensity));
  }

  update(dt: number): void {
    this.time += dt;
    if (this.trauma > 0) {
      const shake = this.trauma * this.trauma;
      const nx = Math.sin(this.time * 47.3) * 0.6 + Math.cos(this.time * 83.1) * 0.4;
      const ny = Math.cos(this.time * 53.7) * 0.6 + Math.sin(this.time * 71.9) * 0.4;
      const nr = Math.sin(this.time * 61.1);

      this.camera.shakeOffsetX = nx * this.maxShakeOffset * shake;
      this.camera.shakeOffsetY = ny * this.maxShakeOffset * shake;
      this.camera.shakeRotation = nr * this.maxShakeAngle * shake;

      this.trauma = Math.max(0, this.trauma - this.traumaDecay * dt);
    } else {
      this.camera.shakeOffsetX = 0;
      this.camera.shakeOffsetY = 0;
      this.camera.shakeRotation = 0;
    }
  }

  panTo(
    x: number,
    y: number,
    duration = 0.8,
    ease = 'power2.out'
  ): Promise<void> {
    this.activeTween?.kill();
    return new Promise((resolve) => {
      this.activeTween = gsap.to(this.camera, {
        x,
        y,
        duration,
        ease,
        onUpdate: () => this.camera.clampToBounds(),
        onComplete: () => {
          this.activeTween = null;
          resolve();
        },
      });
    });
  }

  zoomTo(
    zoom: number,
    duration = 0.6,
    ease = 'power2.out'
  ): Promise<void> {
    const clamped = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, zoom));
    return new Promise((resolve) => {
      gsap.to(this.camera, {
        zoom: clamped,
        duration,
        ease,
        onUpdate: () => this.camera.clampToBounds(),
        onComplete: () => resolve(),
      });
    });
  }

  destroy(): void {
    this.activeTween?.kill();
    this.activeTween = null;
  }
}
