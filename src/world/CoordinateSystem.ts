import { Camera } from '../camera/Camera';
import { ProjectionMode } from '../core/EngineConfig';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface IsometricConfig {
  tileWidth: number;
  tileHeight: number;
  originX: number;
  originY: number;
}

export class CoordinateSystem {
  public mode: ProjectionMode;
  public elevationScale: number;
  public perspectiveFactor: number;
  public iso: IsometricConfig;

  constructor(options?: {
    mode?: ProjectionMode;
    elevationScale?: number;
    perspectiveFactor?: number;
    iso?: Partial<IsometricConfig>;
  }) {
    this.mode = options?.mode ?? 'topdown-25d';
    this.elevationScale = options?.elevationScale ?? 1;
    this.perspectiveFactor = options?.perspectiveFactor ?? 0.00045;
    this.iso = {
      tileWidth: options?.iso?.tileWidth ?? 64,
      tileHeight: options?.iso?.tileHeight ?? 32,
      originX: options?.iso?.originX ?? 0,
      originY: options?.iso?.originY ?? 0,
    };
  }

  /**
   * Projects a 2.5D world coordinate (x, y ground plane, z elevation) into 2D render-space coordinates.
   */
  project25D(worldX: number, worldY: number, elevationZ = 0): Vec2 {
    if (this.mode === 'isometric') {
      const isoPt = this.worldToIso(worldX, worldY);
      return {
        x: isoPt.x,
        y: isoPt.y - elevationZ * this.elevationScale,
      };
    }
    return {
      x: worldX,
      y: worldY - elevationZ * this.elevationScale,
    };
  }

  /**
   * Computes subtle 2.5D perspective scale factor relative to camera Y position.
   */
  computePerspectiveScale(worldY: number, cameraY: number, baseScale = 1): number {
    const dy = worldY - cameraY;
    const factor = 1 + dy * this.perspectiveFactor;
    return baseScale * Math.min(1.22, Math.max(0.78, factor));
  }

  /**
   * Converts world coordinates (ground plane) to screen pixel coordinates via Camera.
   */
  worldToScreen(worldX: number, worldY: number, camera: Camera, elevationZ = 0): Vec2 {
    const projected = this.project25D(worldX, worldY, elevationZ);
    const dx = projected.x - camera.getEffectiveX();
    const dy = projected.y - camera.getEffectiveY();

    const rot = -camera.getEffectiveRotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const rx = (dx * cos - dy * sin) * camera.zoom;
    const ry = (dx * sin + dy * cos) * camera.zoom;

    return {
      x: rx + camera.viewportWidth * 0.5,
      y: ry + camera.viewportHeight * 0.5,
    };
  }

  /**
   * Converts screen pixel coordinates back to world ground-plane coordinates.
   */
  screenToWorld(screenX: number, screenY: number, camera: Camera): Vec2 {
    const cx = (screenX - camera.viewportWidth * 0.5) / camera.zoom;
    const cy = (screenY - camera.viewportHeight * 0.5) / camera.zoom;

    const rot = camera.getEffectiveRotation();
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const projectedX = cx * cos - cy * sin + camera.getEffectiveX();
    const projectedY = cx * sin + cy * cos + camera.getEffectiveY();

    if (this.mode === 'isometric') {
      return this.isoToWorld(projectedX, projectedY);
    }

    return { x: projectedX, y: projectedY };
  }

  /**
   * Converts tile/grid coordinates (col, row) into 2:1 isometric screen/world coordinates.
   */
  worldToIso(gridX: number, gridY: number): Vec2 {
    const halfW = this.iso.tileWidth * 0.5;
    const halfH = this.iso.tileHeight * 0.5;
    return {
      x: this.iso.originX + (gridX - gridY) * halfW,
      y: this.iso.originY + (gridX + gridY) * halfH,
    };
  }

  /**
   * Converts isometric coordinates back into continuous tile/grid coordinates.
   */
  isoToWorld(isoX: number, isoY: number): Vec2 {
    const dx = isoX - this.iso.originX;
    const dy = isoY - this.iso.originY;
    const halfW = this.iso.tileWidth * 0.5;
    const halfH = this.iso.tileHeight * 0.5;
    return {
      x: (dx / halfW + dy / halfH) * 0.5,
      y: (dy / halfH - dx / halfW) * 0.5,
    };
  }
}
