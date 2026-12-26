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
import {
  ColliderComponent,
  DoorComponent,
  LightEmitterComponent,
  PARTICLE_EMITTER_PRESETS,
  ParticleEmitterComponent,
  SpriteComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../src/entities/components';
import { MovementSystem } from '../src/entities/systems/MovementSystem';
import { PhysicsSyncSystem } from '../src/entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from '../src/entities/systems/RenderSyncSystem';
import { TriggerSystem } from '../src/entities/systems/TriggerSystem';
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
  particles.attachSceneSource(entities, world);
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

  it('resolves hierarchical parent-child world transforms and prevents parenting cycles', async () => {
    const { store, services } = await createHeadlessStudio();
    const parent = store.createEntityFromTemplate('empty', 192, 160);
    const child = store.createEntityFromTemplate('sprite', 64, -32);
    child.parentId = parent.id;

    const worldPos = services.entities.getWorldTransform(child);
    expect(worldPos.x).toBe(256);
    expect(worldPos.y).toBe(128);
    expect(services.entities.isDescendantOf(child.id, parent.id)).toBe(true);
    expect(services.entities.isDescendantOf(parent.id, child.id)).toBe(false);
  });

  it('interpolates timeline keyframe properties when scrubbing time', async () => {
    const { store } = await createHeadlessStudio();
    const target = store.createEntityFromTemplate('light', 100, 100);
    const tr = target.getComponent<TransformComponent>('transform')!;
    tr.z = 0;

    store.addTimelineKeyframe(target.id, 'z', 0, 0);
    store.addTimelineKeyframe(target.id, 'z', 2, 40);
    store.setTimelineTime(1);

    expect(tr.z).toBeCloseTo(20, 4);
  });

  it('detects missing sprite texture references and clears once resolved', async () => {
    const { store, services } = await createHeadlessStudio();
    const prop = store.createEntityFromTemplate('sprite', 300, 300, 'missing_custom_asset');
    const missing = store.getMissingAssetRefs();

    expect(missing.some((m) => m.entityId === prop.id && m.textureKey === 'missing_custom_asset')).toBe(true);

    services.renderer.textures.register(
      'missing_custom_asset',
      services.renderer.textures.getOrFallback('missing_custom_asset').texture
    );
    const spr = prop.getComponent<SpriteComponent>('sprite')!;
    expect(spr.textureKey).toBe('missing_custom_asset');
    expect(store.getMissingAssetRefs().some((m) => m.entityId === prop.id)).toBe(false);
  });

  it('applies ambient and directional lighting changes in real time and supports undo', async () => {
    const { store, services } = await createHeadlessStudio();
    const initialSnap = store.runtimeScene.exportSnapshot(services)!;
    const origAlpha = services.lighting.getAmbient().alpha;

    store.previewSceneEnvironment((s) => {
      s.lighting.ambientColor = 0x112233;
      s.lighting.ambientAlpha = 0.62;
      s.lighting.directionalAngle = 0.75;
      s.lighting.directionalColor = 0xfbbf24;
      s.lighting.directionalIntensity = 0.42;
      s.lighting.shadowSoftness = 0.88;
      s.lighting.lightFalloff = 1.65;
    });

    expect(services.lighting.getAmbient()).toEqual({ color: 0x112233, alpha: 0.62 });
    expect(services.lighting.getDirectionalLight()).toEqual({
      angleRad: 0.75,
      color: 0xfbbf24,
      intensity: 0.42,
    });
    expect(services.lighting.getShadowConfig().softness).toBeCloseTo(0.88, 4);
    expect(services.lighting.getShadowConfig().falloff).toBeCloseTo(1.65, 4);

    store.updateSceneEnvironment(
      (s) => {
        s.lighting.ambientAlpha = 0.62;
        s.lighting.shadowSoftness = 0.88;
        s.lighting.lightFalloff = 1.65;
      },
      'Atmosphere Tuning',
      initialSnap
    );

    store.history.undo();
    expect(services.lighting.getAmbient().alpha).toBeCloseTo(origAlpha, 4);
    expect(services.lighting.getShadowConfig().falloff).toBeCloseTo(initialSnap.lighting.lightFalloff, 4);
  });

  it('syncs per-light radius and falloff settings to LightingSystem and restores on undo', async () => {
    const { store, services } = await createHeadlessStudio();
    const lantern = store.createEntityFromTemplate('light', 320, 320);
    const emitter = lantern.getComponent<LightEmitterComponent>('lightEmitter')!;
    expect(emitter.falloff).toBe(1.0);

    const before = {
      ...emitter,
    };
    expect(before.radius).toBe(230);

    emitter.radius = 410;
    emitter.falloff = 1.85;
    services.lighting.update(0.016, services.engine.getQuality());

    const synced = services.lighting.getLights().find((l) => l.id === emitter.lightId)!;
    expect(synced.radius).toBe(410);
    expect(synced.falloff).toBeCloseTo(1.85, 4);

    store.commitEntitySnapshotChange(
      lantern.id,
      'Adjust Point Light',
      {
        ...store.runtimeScene.exportSnapshot(services)!.entities.find((e) => e.id === lantern.id)!,
        lightEmitter: { ...before },
      },
      (ent) => {
        const l = ent.getComponent<LightEmitterComponent>('lightEmitter')!;
        l.radius = 410;
        l.falloff = 1.85;
      }
    );

    store.history.undo();
    expect(lantern.getComponent<LightEmitterComponent>('lightEmitter')!.radius).toBe(230);
    expect(lantern.getComponent<LightEmitterComponent>('lightEmitter')!.falloff).toBe(1.0);
  });

  it('syncs bloom post-process parameters to FogSystem, serializes snapshots, and restores on undo', async () => {
    const { store, services } = await createHeadlessStudio();
    const initialSnap = store.runtimeScene.exportSnapshot(services)!;
    const origBloom = services.fog.getBloomConfig();
    expect(origBloom.enabled).toBe(true);
    expect(origBloom.intensity).toBeGreaterThan(0);

    store.previewSceneEnvironment((s) => {
      s.lighting.bloomEnabled = true;
      s.lighting.bloomIntensity = 1.35;
      s.lighting.bloomThreshold = 0.36;
      s.lighting.bloomRadius = 7.5;
    });

    expect(services.fog.getBloomConfig()).toEqual({
      enabled: true,
      intensity: 1.35,
      threshold: 0.36,
      radius: 7.5,
    });

    const editedSnap = store.runtimeScene.exportSnapshot(services)!;
    expect(editedSnap.lighting.bloomIntensity).toBeCloseTo(1.35, 4);
    expect(editedSnap.lighting.bloomThreshold).toBeCloseTo(0.36, 4);
    expect(editedSnap.lighting.bloomRadius).toBeCloseTo(7.5, 4);

    store.updateSceneEnvironment(
      (s) => {
        s.lighting.bloomIntensity = 1.35;
        s.lighting.bloomThreshold = 0.36;
        s.lighting.bloomRadius = 7.5;
      },
      'Tune Bloom Glow',
      initialSnap
    );

    store.history.undo();
    const restored = services.fog.getBloomConfig();
    expect(restored.intensity).toBeCloseTo(origBloom.intensity, 4);
    expect(restored.threshold).toBeCloseTo(origBloom.threshold, 4);
    expect(restored.radius).toBeCloseTo(origBloom.radius, 4);
  });

  it('simulates per-entity particle emitters, persists to scene JSON, and restores on undo', async () => {
    const { store, services } = await createHeadlessStudio();
    services.particles.firefliesEnabled = false;
    services.particles.dustEnabled = false;
    services.particles.rainEnabled = false;
    services.particles.clear();

    const fxEntity = store.createEntityFromTemplate('emitter', 256, 256);
    const em = fxEntity.getComponent<ParticleEmitterComponent>('particleEmitter')!;
    expect(em.preset).toBe('embers');

    // Step simulation multiple frames so rate accumulates and emits particles
    const q = services.engine.getQuality();
    for (let i = 0; i < 12; i++) {
      services.particles.update(0.05, q);
    }
    expect(services.particles.getActiveEmitterCount()).toBeGreaterThanOrEqual(1);
    expect(services.particles.getEmitterParticleCount()).toBeGreaterThan(0);

    // Switch preset to smoke with undo support
    const before = store.runtimeScene.exportSnapshot(services)!.entities.find((e) => e.id === fxEntity.id)!;
    expect(before.particleEmitter?.preset).toBe('embers');

    store.commitEntitySnapshotChange(fxEntity.id, 'Emitter Preset: smoke', before, (ent) => {
      const targetEm = ent.getComponent<ParticleEmitterComponent>('particleEmitter')!;
      targetEm.preset = 'smoke';
      Object.assign(targetEm, PARTICLE_EMITTER_PRESETS.smoke);
      targetEm.radius = 64;
      targetEm.direction = -1.2;
      targetEm.offsetX = 12;
      targetEm.offsetY = -30;
    });

    const afterSnap = store.runtimeScene.exportSnapshot(services)!.entities.find((e) => e.id === fxEntity.id)!;
    expect(afterSnap.particleEmitter?.preset).toBe('smoke');
    expect(afterSnap.particleEmitter?.blendMode).toBe('normal');
    expect(afterSnap.particleEmitter?.radius).toBe(64);
    expect(afterSnap.particleEmitter?.offsetX).toBe(12);
    expect(afterSnap.particleEmitter?.offsetY).toBe(-30);

    store.history.undo();
    const undone = fxEntity.getComponent<ParticleEmitterComponent>('particleEmitter')!;
    expect(undone.preset).toBe('embers');
    expect(undone.blendMode).toBe('add');
    expect(undone.radius).toBe(PARTICLE_EMITTER_PRESETS.embers.radius);
  });

  it('triggers doors via enter/stay volumes, flips collider sensor state, and respects locked/once flags', async () => {
    const { store, services } = await createHeadlessStudio();
    const hero = services.entities.findByTag('player')[0]!;
    const heroTr = hero.getComponent<TransformComponent>('transform')!;
    const input = new InputManager(services.engine.events);
    const triggerSystem = new TriggerSystem(services.entities, input, services.world.coordinates, services.audio, services.particles);

    const doorEnt = store.createEntityFromTemplate('door', 500, 500);
    const door = doorEnt.getComponent<DoorComponent>('door')!;
    const doorCol = doorEnt.getComponent<ColliderComponent>('collider')!;

    const plateEnt = store.createEntityFromTemplate('trigger', 500, 620);
    const plate = plateEnt.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    plate.mode = 'stay';
    plate.action = 'open_door';
    plate.targetEntityId = doorEnt.id;

    // Outside trigger -> door stays closed and solid
    heroTr.x = 500;
    heroTr.y = 750;
    triggerSystem.update(0.1, true);
    expect(door.open).toBe(false);
    expect(doorCol.isSensor).toBe(false);

    // Step onto pressure plate -> door opens and becomes pass-through sensor
    heroTr.x = 500;
    heroTr.y = 620;
    const sensorChangedOpen = triggerSystem.update(0.3, true);
    expect(door.open).toBe(true);
    expect(doorCol.isSensor).toBe(true);
    expect(sensorChangedOpen).toBe(true);

    // Step off pressure plate -> door closes again
    heroTr.y = 750;
    triggerSystem.update(0.1, true);
    expect(door.open).toBe(false);

    // Advance closing animation until collider becomes solid again
    for (let i = 0; i < 10; i++) triggerSystem.update(0.1, true);
    expect(doorCol.isSensor).toBe(false);

    // Locked door rejects enter trigger
    door.locked = true;
    plate.mode = 'enter';
    plate.action = 'toggle_door';
    plate.once = true;
    heroTr.y = 620;
    triggerSystem.update(0.5, true);
    expect(door.open).toBe(false);
    expect(plate.triggeredCount).toBe(1);

    // Once prevents re-firing even after unlocking
    door.locked = false;
    heroTr.y = 750;
    triggerSystem.update(0.5, true);
    heroTr.y = 620;
    triggerSystem.update(0.5, true);
    expect(door.open).toBe(false);
  });

  it('remaps triggerVolume.targetEntityId across Play/Stop reloads and supports undo on trigger/door edits', async () => {
    const { store, playController, services } = await createHeadlessStudio();
    const initialGate = services.entities.getAll().find((e) => e.name === 'SanctumNorthGate')!;
    const initialPlate = services.entities.getAll().find((e) => e.name === 'SanctumGatePlate')!;
    expect(initialGate).toBeDefined();
    expect(initialPlate).toBeDefined();
    expect(initialPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(initialGate.id);

    // Play Mode reloads scene with fresh entity IDs — link must remap to the new gate entity
    playController.play(undefined, true);
    const playGate = services.entities.getAll().find((e) => e.name === 'SanctumNorthGate')!;
    const playPlate = services.entities.getAll().find((e) => e.name === 'SanctumGatePlate')!;
    const playTargetId = playPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId;
    expect(playTargetId).toBe(playGate.id);
    expect(services.entities.getEntity(playTargetId!)).toBe(playGate);
    playController.stop();

    // Stop restores Editor snapshot with remapped live IDs and omits runtime fields in JSON
    const editorGate = services.entities.getAll().find((e) => e.name === 'SanctumNorthGate')!;
    const editorPlate = services.entities.getAll().find((e) => e.name === 'SanctumGatePlate')!;
    expect(editorPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(editorGate.id);

    const exported = store.runtimeScene.exportSnapshot(services)!;
    const plateJson = exported.entities.find((e) => e.name === 'SanctumGatePlate')!;
    const gateJson = exported.entities.find((e) => e.name === 'SanctumNorthGate')!;
    expect(plateJson.triggerVolume && 'isPlayerInside' in plateJson.triggerVolume).toBe(false);
    expect(gateJson.door && 'currentProgress' in gateJson.door).toBe(false);

    // Undo restores trigger & door edits cleanly
    store.commitEntitySnapshotChange(editorPlate.id, 'Edit Trigger Mode', plateJson, (e) => {
      const t = e.getComponent<TriggerVolumeComponent>('triggerVolume')!;
      t.mode = 'interact';
      t.width = 180;
    });
    expect(editorPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.mode).toBe('interact');
    store.history.undo();
    expect(editorPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.mode).toBe('stay');
    expect(editorPlate.getComponent<TriggerVolumeComponent>('triggerVolume')!.width).toBe(112);

    store.commitEntitySnapshotChange(editorGate.id, 'Lock Gate', gateJson, (e) => {
      e.getComponent<DoorComponent>('door')!.locked = true;
    });
    expect(editorGate.getComponent<DoorComponent>('door')!.locked).toBe(true);
    store.history.undo();
    expect(editorGate.getComponent<DoorComponent>('door')!.locked).toBe(false);
  });
});
