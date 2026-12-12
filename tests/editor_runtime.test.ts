import { describe, expect, it } from 'vitest';
import { AssetManager } from '../src/assets/AssetManager';
import { AudioManager } from '../src/audio/AudioManager';
import { Camera } from '../src/camera/Camera';
import { CameraController } from '../src/camera/CameraController';
import { Engine } from '../src/core/Engine';
import { buildDefaultForgeProject } from '../src/demo/DefaultProject';
import { CommandHistory } from '../src/editor/CommandHistory';
import { EditorStore } from '../src/editor/EditorStore';
import { FogSystem } from '../src/effects/Fog/FogSystem';
import { LightingSystem } from '../src/effects/Lighting/LightingSystem';
import { ParticleSystem } from '../src/effects/Particles/ParticleSystem';
import { EntityManager } from '../src/entities/EntityManager';
import { TransformComponent } from '../src/entities/components';
import { MovementSystem } from '../src/entities/systems/MovementSystem';
import { PhysicsSyncSystem } from '../src/entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from '../src/entities/systems/RenderSyncSystem';
import { InputManager } from '../src/input/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { HeadlessRenderBackend } from '../src/rendering/Renderer';
import { PlayController } from '../src/runtime/PlayController';
import { RuntimeInput } from '../src/runtime/RuntimeInput';
import { RuntimeScene, RuntimeServices } from '../src/runtime/RuntimeScene';
import { World } from '../src/world/World';

async function createHeadlessStudio(): Promise<{
  store: EditorStore;
  playController: PlayController;
  services: RuntimeServices;
}> {
  const engine = new Engine({ width: 1280, height: 720, quality: 'medium' });
  const renderer = new HeadlessRenderBackend();
  await renderer.init(engine.config);

  const camera = new Camera(1280, 720);
  const cameraController = new CameraController(camera);
  const world = new World(renderer, camera, cameraController, 'topdown-25d');
  const assets = new AssetManager(renderer.textures, engine.events);
  const audio = new AudioManager(engine.events);
  const input = new InputManager(engine.events);
  const physics = new PhysicsWorld(0, 0);
  const entities = new EntityManager(engine.events);

  const movementSystem = new MovementSystem(entities, input, world.coordinates, physics);
  const physicsSync = new PhysicsSyncSystem(entities, physics, world.coordinates);
  const renderSync = new RenderSyncSystem(entities, renderer, world);
  const lighting = new LightingSystem(renderer, world.coordinates, entities);
  const particles = new ParticleSystem(renderer, camera);
  const fog = new FogSystem(renderer);

  const services: RuntimeServices = {
    engine,
    renderer,
    world,
    entities,
    physics,
    assets,
    lighting,
    particles,
    fog,
    audio,
    movementSystem,
    physicsSync,
    renderSync,
  };

  const runtimeScene = new RuntimeScene();
  const runtimeInput = new RuntimeInput(input, audio);
  const playController = new PlayController(runtimeScene, runtimeInput, services);
  const store = new EditorStore(buildDefaultForgeProject(), services, runtimeScene, playController);
  store.loadSceneById('moonstone_sanctuary');

  return { store, playController, services };
}

describe('PIXI FORGE Editor & Runtime Suite', () => {
  it('supports deterministic Undo/Redo in CommandHistory', () => {
    const history = new CommandHistory(10);
    let value = 0;

    history.execute({
      label: 'Add 5',
      execute: () => {
        value += 5;
      },
      undo: () => {
        value -= 5;
      },
    });
    expect(value).toBe(5);
    expect(history.canUndo()).toBe(true);

    history.undo();
    expect(value).toBe(0);
    expect(history.canRedo()).toBe(true);

    history.redo();
    expect(value).toBe(5);
  });

  it('creates, duplicates, deletes, and undoes entities in EditorStore', async () => {
    const { store, services } = await createHeadlessStudio();
    const initialCount = services.entities.getAll().length;

    const lantern = store.createEntityFromTemplate('light', 320, 480);
    expect(services.entities.getAll().length).toBe(initialCount + 1);
    expect(lantern.hasComponent('lightEmitter')).toBe(true);

    store.duplicateEntity(lantern.id);
    expect(services.entities.getAll().length).toBe(initialCount + 2);

    store.history.undo();
    expect(services.entities.getAll().length).toBe(initialCount + 1);

    store.deleteEntity(lantern.id);
    expect(services.entities.getAll().length).toBe(initialCount);

    store.history.undo();
    expect(services.entities.getAll().length).toBe(initialCount + 1);
  });

  it('paints tiles and switches between 2.5D and isometric scenes cleanly', async () => {
    const { store, services } = await createHeadlessStudio();
    const active = store.runtimeScene.getActiveSceneData()!;
    const beforeTile = active.tileLayer.data[0];
    const nextGid = beforeTile === 1 ? 2 : 1;

    store.paintTile(0, 0, nextGid);
    expect(active.tileLayer.data[0]).toBe(nextGid);
    store.history.undo();
    expect(active.tileLayer.data[0]).toBe(beforeTile);

    store.loadSceneById('citadel_terrace');
    expect(services.world.getProjectionMode()).toBe('isometric');
  });

  it('snapshots Editor state on Play and restores exact pre-play state on Stop', async () => {
    const { playController, services } = await createHeadlessStudio();
    const heroBefore = services.entities.findByTag('player')[0]!;
    const startX = heroBefore.getComponent<TransformComponent>('transform')!.x;

    playController.play(undefined, true);
    expect(playController.getMode()).toBe('play');
    expect(playController.getPlayStatus()).toBe('playing');

    // Simulate player movement during Play Mode
    const heroPlay = services.entities.findByTag('player')[0]!;
    heroPlay.getComponent<TransformComponent>('transform')!.x = startX + 350;

    playController.pause();
    expect(playController.getPlayStatus()).toBe('paused');
    playController.resume();
    expect(playController.getPlayStatus()).toBe('playing');

    playController.stop();
    expect(playController.getMode()).toBe('editor');

    const heroRestored = services.entities.findByTag('player')[0]!;
    expect(heroRestored.getComponent<TransformComponent>('transform')!.x).toBe(startX);
  });
});
