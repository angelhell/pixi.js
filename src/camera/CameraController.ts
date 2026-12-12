import { Camera } from './Camera';
import { CameraEffects } from './CameraEffects';

export interface CameraTarget {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
}

export class CameraController {
  public readonly effects: CameraEffects;
  public smoothing = 7.5;
  public leadFactor = 0.14;
  private target: CameraTarget | null = null;
  private manualPanSpeed = 480;

  constructor(public readonly camera: Camera) {
    this.effects = new CameraEffects(camera);
  }

  follow(target: CameraTarget | null, snap = false): void {
    this.target = target;
    if (target && snap) {
      this.camera.setPosition(target.x, target.y);
    }
  }

  getTarget(): CameraTarget | null {
    return this.target;
  }

  panBy(dx: number, dy: number): void {
    this.camera.setPosition(this.camera.x + dx, this.camera.y + dy);
  }

  zoomBy(delta: number): void {
    this.camera.setZoom(this.camera.zoom + delta);
  }

  panWithAxes(axisX: number, axisY: number, dt: number): void {
    if (axisX === 0 && axisY === 0) return;
    const step = (this.manualPanSpeed / this.camera.zoom) * dt;
    this.panBy(axisX * step, axisY * step);
  }

  update(dt: number): void {
    if (this.target) {
      const leadX = (this.target.vx ?? 0) * this.leadFactor;
      const leadY = (this.target.vy ?? 0) * this.leadFactor;
      const desiredX = this.target.x + leadX;
      const desiredY = this.target.y + leadY;

      const t = 1 - Math.exp(-this.smoothing * dt);
      const nextX = this.camera.x + (desiredX - this.camera.x) * t;
      const nextY = this.camera.y + (desiredY - this.camera.y) * t;
      this.camera.setPosition(nextX, nextY);
    }
    this.effects.update(dt);
  }

  destroy(): void {
    this.effects.destroy();
    this.target = null;
  }
}
