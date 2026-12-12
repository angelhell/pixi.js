import { Container } from 'pixi.js';
import { Camera } from '../camera/Camera';
import { CameraController } from '../camera/CameraController';
import { ProjectionMode } from '../core/EngineConfig';
import { IRenderBackend } from '../rendering/Renderer';
import { RenderLayerId } from '../rendering/RenderLayers';
import { CoordinateSystem } from './CoordinateSystem';
import { DepthSortable, DepthSorter } from './DepthSorter';
import { ParsedTiledMap, TiledLoader } from './TiledLoader';
import { WorldLayers } from './WorldLayers';

export interface WorldBounds {
  width: number;
  height: number;
}

export class World {
  public readonly coordinates: CoordinateSystem;
  public readonly depthSorter = new DepthSorter();
  public readonly layers: WorldLayers;
  public readonly tiled = new TiledLoader();

  private bounds: WorldBounds = { width: 2400, height: 1600 };
  private activeMap: ParsedTiledMap | null = null;

  constructor(
    private readonly renderer: IRenderBackend,
    public readonly camera: Camera,
    public readonly cameraController: CameraController,
    projectionMode: ProjectionMode = 'topdown-25d'
  ) {
    this.coordinates = new CoordinateSystem({ mode: projectionMode });
    this.layers = new WorldLayers(renderer);
  }

  setProjectionMode(mode: ProjectionMode): void {
    this.coordinates.mode = mode;
  }

  getProjectionMode(): ProjectionMode {
    return this.coordinates.mode;
  }

  setBounds(width: number, height: number): void {
    this.bounds = { width: Math.max(100, width), height: Math.max(100, height) };
    if (this.coordinates.mode === 'isometric') {
      const halfSpanW = this.bounds.width * 0.75;
      this.camera.setBounds({
        minX: -halfSpanW,
        minY: -120,
        maxX: halfSpanW,
        maxY: this.bounds.height + 160,
      });
    } else {
      this.camera.setBounds({
        minX: 0,
        minY: 0,
        maxX: this.bounds.width,
        maxY: this.bounds.height,
      });
    }
  }

  getBounds(): WorldBounds {
    return { ...this.bounds };
  }

  setActiveMap(map: ParsedTiledMap | null): void {
    this.activeMap = map;
    if (map) {
      this.setProjectionMode(map.projectionMode);
      this.setBounds(map.pixelWidth, map.pixelHeight);
    }
  }

  getActiveMap(): ParsedTiledMap | null {
    return this.activeMap;
  }

  getLayer(id: RenderLayerId): Container {
    return this.renderer.getLayer(id);
  }

  sortDepthLayer(items: DepthSortable[], container?: Container): void {
    this.depthSorter.sort(items);
    const target = container ?? this.renderer.getLayer('world25D');
    target.sortableChildren = true;
    target.sortChildren();
  }

  update(dt: number): void {
    this.cameraController.update(dt);
    this.layers.syncWithCamera(this.camera);
  }

  clearWorldLayers(): void {
    const worldLayerIds: RenderLayerId[] = [
      'parallaxFar',
      'parallaxMid',
      'ground',
      'decals',
      'shadows',
      'world25D',
      'foreground',
      'lighting',
      'weather',
      'debugOverlay',
    ];
    for (const id of worldLayerIds) {
      const layer = this.renderer.getLayer(id);
      layer.removeChildren();
    }
  }
}
