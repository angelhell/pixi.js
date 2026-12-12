export interface CameraBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
}

export class Camera {
  public x = 0;
  public y = 0;
  public zoom = 1;
  public minZoom = 0.4;
  public maxZoom = 2.5;
  public rotation = 0;
  public viewportWidth: number;
  public viewportHeight: number;
  public bounds: CameraBounds | null = null;

  public shakeOffsetX = 0;
  public shakeOffsetY = 0;
  public shakeRotation = 0;

  constructor(viewportWidth = 1280, viewportHeight = 720) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.clampToBounds();
  }

  setBounds(bounds: CameraBounds | null): void {
    this.bounds = bounds;
    this.clampToBounds();
  }

  setZoom(zoom: number): void {
    this.zoom = Math.min(this.maxZoom, Math.max(this.minZoom, zoom));
    this.clampToBounds();
  }

  setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.clampToBounds();
  }

  clampToBounds(): void {
    if (!this.bounds) return;
    const halfW = this.viewportWidth / (2 * this.zoom);
    const halfH = this.viewportHeight / (2 * this.zoom);

    const minAllowedX = this.bounds.minX + halfW;
    const maxAllowedX = this.bounds.maxX - halfW;
    const minAllowedY = this.bounds.minY + halfH;
    const maxAllowedY = this.bounds.maxY - halfH;

    if (minAllowedX > maxAllowedX) {
      this.x = (this.bounds.minX + this.bounds.maxX) * 0.5;
    } else {
      this.x = Math.min(maxAllowedX, Math.max(minAllowedX, this.x));
    }

    if (minAllowedY > maxAllowedY) {
      this.y = (this.bounds.minY + this.bounds.maxY) * 0.5;
    } else {
      this.y = Math.min(maxAllowedY, Math.max(minAllowedY, this.y));
    }
  }

  getEffectiveX(): number {
    return this.x + this.shakeOffsetX;
  }

  getEffectiveY(): number {
    return this.y + this.shakeOffsetY;
  }

  getEffectiveRotation(): number {
    return this.rotation + this.shakeRotation;
  }

  getVisibleWorldRect(): { x: number; y: number; width: number; height: number } {
    const w = this.viewportWidth / this.zoom;
    const h = this.viewportHeight / this.zoom;
    return {
      x: this.getEffectiveX() - w * 0.5,
      y: this.getEffectiveY() - h * 0.5,
      width: w,
      height: h,
    };
  }

  getState(): CameraState {
    return {
      x: this.x,
      y: this.y,
      zoom: this.zoom,
      rotation: this.rotation,
      shakeOffsetX: this.shakeOffsetX,
      shakeOffsetY: this.shakeOffsetY,
    };
  }
}
