import { describe, expect, it } from 'vitest';
import { Camera } from '../src/camera/Camera';
import { CameraController } from '../src/camera/CameraController';
import { Engine } from '../src/core/Engine';
import { buildElderwoodTiledMap, buildSanctumIsoTiledMap } from '../src/demo/DemoMaps';
import { HeadlessRenderBackend } from '../src/rendering/Renderer';
import { CoordinateSystem } from '../src/world/CoordinateSystem';
import { DepthSortable, DepthSorter } from '../src/world/DepthSorter';
import { Scene, SceneContext } from '../src/world/Scene';
import { SceneManager } from '../src/world/SceneManager';
import { TiledLoader } from '../src/world/TiledLoader';
import { World } from '../src/world/World';

class MockScene extends Scene {
  public eventsLog: string[] = [];

  constructor(id: string) {
    super({ id, name: id });
  }

  protected override async onLoad(_ctx: SceneContext): Promise<void> {
    this.eventsLog.push(`load:${this.id}`);
  }
  protected override async onEnter(_ctx: SceneContext): Promise<void> {
    this.eventsLog.push(`enter:${this.id}`);
  }
  protected override async onExit(_ctx: SceneContext): Promise<void> {
    this.eventsLog.push(`exit:${this.id}`);
  }
  protected override async onUnload(_ctx: SceneContext): Promise<void> {
    this.eventsLog.push(`unload:${this.id}`);
  }
}

describe('World, Coordinates, DepthSorter, Camera & SceneManager', () => {
  it('converts world <-> screen and isometric coordinates accurately', () => {
    const cam = new Camera(1000, 600);
    cam.setPosition(200, 150);
    cam.setZoom(1.5);

    const coords = new CoordinateSystem({ mode: 'topdown-25d' });
    const screen = coords.worldToScreen(260, 210, cam, 0);
    const back = coords.screenToWorld(screen.x, screen.y, cam);
    expect(back.x).toBeCloseTo(260, 4);
    expect(back.y).toBeCloseTo(210, 4);

    // Elevation shifts rendered Y upward
    const elevated = coords.project25D(100, 200, 40);
    expect(elevated.y).toBe(160);

    // Isometric roundtrip
    const isoCoords = new CoordinateSystem({
      mode: 'isometric',
      iso: { tileWidth: 128, tileHeight: 64, originX: 0, originY: 120 },
    });
    const isoPt = isoCoords.worldToIso(5.5, 3.25);
    const gridPt = isoCoords.isoToWorld(isoPt.x, isoPt.y);
    expect(gridPt.x).toBeCloseTo(5.5, 5);
    expect(gridPt.y).toBeCloseTo(3.25, 5);
  });

  it('sorts 2.5D entities deterministically by Y, depthOffset, and tie-breakers', () => {
    const sorter = new DepthSorter();
    const items: DepthSortable[] = [
      { id: 'front', worldX: 10, worldY: 300, zIndex: 0 },
      { id: 'back', worldX: 10, worldY: 120, zIndex: 0 },
      { id: 'mid_biased', worldX: 50, worldY: 200, depthOffset: 10, zIndex: 0 },
      { id: 'mid', worldX: 50, worldY: 200, depthOffset: 0, zIndex: 0 },
    ];

    sorter.sort(items);
    expect(items.map((i) => i.id)).toEqual(['back', 'mid', 'mid_biased', 'front']);
  });

  it('clamps Camera bounds and smoothly follows targets via CameraController', () => {
    const cam = new Camera(800, 600);
    cam.setBounds({ minX: 0, minY: 0, maxX: 2000, maxY: 1400 });
    cam.setPosition(100, 100);
    expect(cam.x).toBe(400);
    expect(cam.y).toBe(300);

    const ctrl = new CameraController(cam);
    ctrl.follow({ x: 900, y: 700, vx: 0, vy: 0 }, false);
    for (let i = 0; i < 60; i++) {
      ctrl.update(1 / 60);
    }
    expect(cam.x).toBeGreaterThan(850);
    expect(cam.y).toBeGreaterThan(650);
  });

  it('parses and exports Tiled JSON maps losslessly', () => {
    const loader = new TiledLoader();
    const parsedOrtho = loader.parse(buildElderwoodTiledMap(), 'elderwood');
    expect(parsedOrtho.projectionMode).toBe('topdown-25d');
    expect(parsedOrtho.tileLayers.length).toBe(1);
    expect(parsedOrtho.objectLayers[0]?.objects.length).toBeGreaterThan(10);

    const exportedJson = loader.stringify(parsedOrtho, false);
    const reparsed = loader.parse(exportedJson, 'reimported');
    expect(reparsed.width).toBe(parsedOrtho.width);
    expect(reparsed.height).toBe(parsedOrtho.height);
    expect(reparsed.objectLayers[0]?.objects.length).toBe(parsedOrtho.objectLayers[0]?.objects.length);

    const parsedIso = loader.parse(buildSanctumIsoTiledMap(), 'sanctum');
    expect(parsedIso.projectionMode).toBe('isometric');
  });

  it('transitions scenes cleanly via SceneManager with HeadlessRenderBackend', async () => {
    const engine = new Engine({ width: 800, height: 600 });
    const renderer = new HeadlessRenderBackend();
    await renderer.init(engine.config);
    const cam = new Camera(800, 600);
    const ctrl = new CameraController(cam);
    const world = new World(renderer, cam, ctrl);
    const manager = new SceneManager(engine, renderer, world);

    const sceneA = new MockScene('a');
    const sceneB = new MockScene('b');
    manager.register(sceneA);
    manager.register(sceneB);

    await manager.switchTo('a', { fadeDuration: 0 });
    expect(manager.getCurrentScene()?.id).toBe('a');

    await manager.switchTo('b', { fadeDuration: 0 });
    expect(manager.getCurrentScene()?.id).toBe('b');
    expect(sceneA.eventsLog).toEqual(['load:a', 'enter:a', 'exit:a', 'unload:a']);
    expect(sceneB.eventsLog).toEqual(['load:b', 'enter:b']);

    manager.destroy();
    renderer.destroy();
  });

  it('constructs AtmosphericFogFilter without shared fragment uniform precision mismatches', async () => {
    const prevDoc = globalThis.document;
    if (!prevDoc) {
      (globalThis as unknown as { document: unknown }).document = {
        createElement: () => ({ getContext: () => null }),
      };
    }
    try {
      const { AtmosphericFogFilter } = await import('../src/rendering/Filters/AtmosphericFogFilter');
      const filter = new AtmosphericFogFilter({ density: 0.25 });
      expect(filter.glProgram.vertex).toContain('vScreenUv');
      expect(filter.glProgram.fragment).toContain('vScreenUv');
      expect(filter.glProgram.fragment).not.toContain('uInputSize');
      expect(filter.glProgram.fragment).not.toContain('uOutputFrame');
      filter.destroy();
    } finally {
      if (!prevDoc) {
        delete (globalThis as unknown as { document?: unknown }).document;
      }
    }
  });
});
