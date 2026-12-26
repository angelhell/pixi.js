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
  ItemPickupComponent,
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
import { canEquipInSlot, InventorySystem } from '../src/runtime/InventorySystem';
import { PlayController } from '../src/runtime/PlayController';
import { QuestSystem } from '../src/runtime/QuestSystem';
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

  const quests = new QuestSystem();
  const inventory = new InventorySystem(entities, input, world.coordinates, audio, particles, undefined, 320, (itemId, itemName) => {
    quests.recordEvent({ type: 'item_collect', targetName: itemId, detail: itemName });
  });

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
    inventory,
    quests,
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

  it('teleports player via coordinate and linked two-way portals with physics sync and anti-ping-pong safety', async () => {
    const { store, services } = await createHeadlessStudio();
    const hero = services.entities.findByTag('player')[0]!;
    const heroTr = hero.getComponent<TransformComponent>('transform')!;
    const heroCol = hero.getComponent<ColliderComponent>('collider')!;
    const input = new InputManager(services.engine.events);
    let camSnapped: { x: number; y: number } | null = null;
    const triggerSystem = new TriggerSystem(
      services.entities,
      input,
      services.world.coordinates,
      services.audio,
      services.particles,
      undefined,
      320,
      services.physics,
      (dx, dy) => {
        camSnapped = { x: dx, y: dy };
      }
    );

    // 1. Explicit coordinate portal (on enter)
    const coordPortal = store.createEntityFromTemplate('portal', 300, 300);
    const cpTrg = coordPortal.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    cpTrg.mode = 'enter';
    cpTrg.portalUseEntityTarget = false;
    cpTrg.portalTargetX = 920;
    cpTrg.portalTargetY = 640;

    heroTr.x = 300;
    heroTr.y = 300;
    triggerSystem.update(0.1, true);
    expect(heroTr.x).toBe(920);
    expect(heroTr.y).toBe(640);
    const body = services.physics.getBody(heroCol.bodyId);
    expect(body?.position.x).toBeCloseTo(920 + heroCol.offsetX, 2);
    expect(body?.position.y).toBeCloseTo(640 + heroCol.offsetY, 2);
    expect(camSnapped).toEqual({ x: 920, y: 640 });

    // 2. Two-way linked portals in 'enter' mode must not ping-pong back on next frame
    const portalA = store.createEntityFromTemplate('portal', 400, 800);
    const portalB = store.createEntityFromTemplate('portal', 1400, 800);
    const trgA = portalA.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    const trgB = portalB.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    trgA.mode = 'enter';
    trgA.portalUseEntityTarget = true;
    trgA.targetEntityId = portalB.id;
    trgA.portalOffsetX = 0;
    trgA.portalOffsetY = 0;

    trgB.mode = 'enter';
    trgB.portalUseEntityTarget = true;
    trgB.targetEntityId = portalA.id;
    trgB.portalOffsetX = 0;
    trgB.portalOffsetY = 0;

    const portalATr = portalA.getComponent<TransformComponent>('transform')!;
    const portalBTr = portalB.getComponent<TransformComponent>('transform')!;

    heroTr.x = portalATr.x;
    heroTr.y = portalATr.y;
    triggerSystem.update(0.6, true);
    expect(heroTr.x).toBe(portalBTr.x);
    expect(heroTr.y).toBe(portalBTr.y);
    expect(trgB.isPlayerInside).toBe(true);

    // Next frame: still inside B, must NOT teleport back to A
    triggerSystem.update(0.05, true);
    expect(heroTr.x).toBe(portalBTr.x);
    expect(heroTr.y).toBe(portalBTr.y);
  });

  it('serializes portal fields in scene JSON, remaps starter portals on Play/Stop, and supports undo history', async () => {
    const { store, playController, services } = await createHeadlessStudio();
    const west = services.entities.getAll().find((e) => e.name === 'WestGrovePortal')!;
    const east = services.entities.getAll().find((e) => e.name === 'EastPoolPortal')!;
    expect(west).toBeDefined();
    expect(east).toBeDefined();
    expect(west.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(east.id);
    expect(east.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(west.id);

    playController.play(undefined, true);
    const playWest = services.entities.getAll().find((e) => e.name === 'WestGrovePortal')!;
    const playEast = services.entities.getAll().find((e) => e.name === 'EastPoolPortal')!;
    expect(playWest.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(playEast.id);
    expect(playEast.getComponent<TriggerVolumeComponent>('triggerVolume')!.targetEntityId).toBe(playWest.id);
    playController.stop();

    const snap = store.runtimeScene.exportSnapshot(services)!;
    const westJson = snap.entities.find((e) => e.name === 'WestGrovePortal')!;
    expect(westJson.triggerVolume?.action).toBe('teleport');
    expect(westJson.triggerVolume?.portalUseEntityTarget).toBe(true);
    expect(westJson.triggerVolume?.portalTargetX).toBe(1580);
    expect(westJson.triggerVolume?.portalTargetY).toBe(740);

    const liveWest = services.entities.getAll().find((e) => e.name === 'WestGrovePortal')!;
    store.commitEntitySnapshotChange(liveWest.id, 'Edit Portal Destination', westJson, (e) => {
      const tv = e.getComponent<TriggerVolumeComponent>('triggerVolume')!;
      tv.portalUseEntityTarget = false;
      tv.portalTargetX = 1234;
      tv.portalTargetY = 567;
      tv.portalOffsetX = 16;
    });
    const edited = liveWest.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    expect(edited.portalUseEntityTarget).toBe(false);
    expect(edited.portalTargetX).toBe(1234);
    expect(edited.portalTargetY).toBe(567);

    store.history.undo();
    const undone = liveWest.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    expect(undone.portalUseEntityTarget).toBe(true);
    expect(undone.portalTargetX).toBe(1580);
    expect(undone.portalTargetY).toBe(740);
    expect(undone.portalOffsetX).toBe(0);
  });

  it('collects world itemPickup entities, stacks quantities, and validates drag-and-drop equipment slots', async () => {
    const { store, services } = await createHeadlessStudio();
    const inv = services.inventory!;
    const hero = services.entities.findByTag('player')[0]!;
    const heroTr = hero.getComponent<TransformComponent>('transform')!;

    // Starter scene inventory should hydrate cleanly
    expect(inv.getItems().length).toBeGreaterThanOrEqual(3);
    expect(inv.getEquippedItem('weapon')?.id).toBe('wayfarer_dagger');
    expect(inv.getEquippedItem('relic')?.id).toBe('moonstone_charm');
    expect(inv.getEquippedItem('key')).toBeNull();

    // Category-to-slot validation
    expect(canEquipInSlot('key', 'key')).toBe(true);
    expect(canEquipInSlot('key', 'weapon')).toBe(false);
    expect(canEquipInSlot('weapon', 'weapon')).toBe(true);
    expect(canEquipInSlot('consumable', 'relic')).toBe(true);
    expect(inv.equipItem('iron_gate_key', 'weapon')).toBe(false);
    expect(inv.equipItem('iron_gate_key', 'key')).toBe(true);
    expect(inv.getEquippedItem('key')?.id).toBe('iron_gate_key');

    // Collect world SanctumGoldKey via autoPickup
    const keyEnt = services.entities.getAll().find((e) => e.name === 'SanctumGoldKey')!;
    const keyTr = keyEnt.getComponent<TransformComponent>('transform')!;
    const keyPickup = keyEnt.getComponent<ItemPickupComponent>('itemPickup')!;
    heroTr.x = keyTr.x;
    heroTr.y = keyTr.y;

    const collected = inv.update(0.1, true);
    expect(collected).toBe(true);
    expect(keyPickup.collected).toBe(true);
    expect(keyEnt.visible).toBe(false);
    expect(inv.getItems().some((i) => i.id === 'sanctum_gold_key')).toBe(true);

    // Swap newly collected key into Key slot & unequip cleanly
    expect(inv.equipItem('sanctum_gold_key', 'key')).toBe(true);
    expect(inv.getEquippedItem('key')?.id).toBe('sanctum_gold_key');
    expect(inv.unequipSlot('key')).toBe(true);
    expect(inv.getEquippedItem('key')).toBeNull();

    // Stacking identical item IDs increments quantity
    inv.addItem({
      id: 'starlight_elixir',
      name: 'Starlight Elixir',
      category: 'consumable',
      iconKey: 'item_potion_elixir',
      quantity: 2,
      description: 'Restores vitality.',
      color: 0x34d399,
    });
    const elixir = store.createEntityFromTemplate('item', 400, 400);
    const ePickup = elixir.getComponent<ItemPickupComponent>('itemPickup')!;
    ePickup.itemId = 'starlight_elixir';
    ePickup.category = 'consumable';
    ePickup.quantity = 3;
    const eTr = elixir.getComponent<TransformComponent>('transform')!;
    heroTr.x = eTr.x;
    heroTr.y = eTr.y;
    inv.update(0.15, true);
    expect(inv.getItems().find((i) => i.id === 'starlight_elixir')?.quantity).toBe(5);
  });

  it('persists inventory state and itemPickup entities in scene JSON, restores on Play/Stop, and supports undo', async () => {
    const { store, playController, services } = await createHeadlessStudio();
    const inv = services.inventory!;

    const prePlaySnap = store.runtimeScene.exportSnapshot(services)!;
    expect(prePlaySnap.inventory?.equipped.weapon).toBe('wayfarer_dagger');
    expect(prePlaySnap.entities.some((e) => e.name === 'MoonbladeSword' && e.itemPickup?.category === 'weapon')).toBe(true);

    // Play Mode: collect MoonbladeSword & equip it
    playController.play(undefined, true);
    const hero = services.entities.findByTag('player')[0]!;
    const heroTr = hero.getComponent<TransformComponent>('transform')!;
    const blade = services.entities.getAll().find((e) => e.name === 'MoonbladeSword')!;
    const bladeTr = blade.getComponent<TransformComponent>('transform')!;
    heroTr.x = bladeTr.x;
    heroTr.y = bladeTr.y;
    inv.update(0.1, true);
    inv.equipItem('moonblade_sword', 'weapon');
    expect(inv.getEquippedItem('weapon')?.id).toBe('moonblade_sword');

    const playSnap = store.runtimeScene.exportSnapshot(services)!;
    expect(playSnap.inventory?.equipped.weapon).toBe('moonblade_sword');
    expect(playSnap.inventory?.items.some((i) => i.id === 'moonblade_sword')).toBe(true);

    // Stop restores exact pre-play inventory & world item state
    playController.stop();
    expect(inv.getEquippedItem('weapon')?.id).toBe('wayfarer_dagger');
    expect(inv.getItems().some((i) => i.id === 'moonblade_sword')).toBe(false);
    const restoredBlade = services.entities.getAll().find((e) => e.name === 'MoonbladeSword')!;
    expect(restoredBlade.visible).toBe(true);
    expect(restoredBlade.getComponent<ItemPickupComponent>('itemPickup')!.collected).toBe(false);

    // Undo works on itemPickup component edits
    const bladeJson = store.runtimeScene.exportSnapshot(services)!.entities.find((e) => e.name === 'MoonbladeSword')!;
    store.commitEntitySnapshotChange(restoredBlade.id, 'Edit Item Qty', bladeJson, (e) => {
      const p = e.getComponent<ItemPickupComponent>('itemPickup')!;
      p.quantity = 4;
      p.name = 'Twin Moonblades';
    });
    expect(restoredBlade.getComponent<ItemPickupComponent>('itemPickup')!.quantity).toBe(4);
    store.history.undo();
    expect(restoredBlade.getComponent<ItemPickupComponent>('itemPickup')!.quantity).toBe(1);
    expect(restoredBlade.getComponent<ItemPickupComponent>('itemPickup')!.name).toBe('Moonblade');
  });

  it('tracks door, portal, and item completion events in QuestSystem and restores state on Play/Stop', async () => {
    const { store, playController, services } = await createHeadlessStudio();
    const quests = services.quests!;
    const inv = services.inventory!;
    const input = new InputManager(services.engine.events);

    // Starter quests hydrate from scene JSON
    const initialSummary = quests.getSummary();
    expect(initialSummary.totalQuests).toBe(2);
    expect(initialSummary.completedQuests).toBe(0);
    expect(quests.getActiveQuest()?.id).toBe('paths_of_sanctuary');

    playController.play(undefined, true);
    const triggerSystem = new TriggerSystem(
      services.entities,
      input,
      services.world.coordinates,
      services.audio,
      services.particles,
      undefined,
      320,
      services.physics,
      undefined,
      (ev) => quests.recordEvent(ev)
    );

    const hero = services.entities.findByTag('player')[0]!;
    const heroTr = hero.getComponent<TransformComponent>('transform')!;

    // 1. Step onto SanctumGatePlate -> opens SanctumNorthGate -> completes door_open objective
    const plate = services.entities.getAll().find((e) => e.name === 'SanctumGatePlate')!;
    const plateTr = plate.getComponent<TransformComponent>('transform')!;
    heroTr.x = plateTr.x;
    heroTr.y = plateTr.y;
    triggerSystem.update(0.5, true);

    let mainQuest = quests.getState().quests.find((q) => q.id === 'paths_of_sanctuary')!;
    expect(mainQuest.objectives.find((o) => o.id === 'open_north_gate')?.completed).toBe(true);
    expect(quests.getState().eventLog.some((e) => e.type === 'door_open' && e.targetName === 'SanctumNorthGate')).toBe(true);

    // 2. Travel through WestGrovePortal (switch temporarily to enter for deterministic headless check)
    const westPortal = services.entities.getAll().find((e) => e.name === 'WestGrovePortal')!;
    const wpTr = westPortal.getComponent<TransformComponent>('transform')!;
    const wpTrg = westPortal.getComponent<TriggerVolumeComponent>('triggerVolume')!;
    wpTrg.mode = 'enter';
    heroTr.x = wpTr.x;
    heroTr.y = wpTr.y;
    triggerSystem.update(0.6, true);

    mainQuest = quests.getState().quests.find((q) => q.id === 'paths_of_sanctuary')!;
    expect(mainQuest.objectives.find((o) => o.id === 'use_west_portal')?.completed).toBe(true);
    expect(quests.getState().eventLog.some((e) => e.type === 'portal_use' && e.targetName === 'WestGrovePortal')).toBe(true);

    // 3. Collect SanctumGoldKey & speak with Elder Lyra -> completes final objective & entire quest, auto-advances tracker
    const keyEnt = services.entities.getAll().find((e) => e.name === 'SanctumGoldKey')!;
    const keyTr = keyEnt.getComponent<TransformComponent>('transform')!;
    heroTr.x = keyTr.x;
    heroTr.y = keyTr.y;
    inv.update(0.2, true);
    quests.recordEvent({ type: 'npc_talk', targetName: 'ElderLyra', detail: 'Elder Lyra' });

    const playSnap = store.runtimeScene.exportSnapshot(services)!;
    const completedMain = playSnap.quests!.quests.find((q) => q.id === 'paths_of_sanctuary')!;
    expect(completedMain.status).toBe('completed');
    expect(quests.getActiveQuest()?.id).toBe('awaken_shrines');
    expect(quests.getSummary().completedQuests).toBe(1);

    // 4. Wildcard shrine event increments progress toward 3/3
    quests.recordEvent({ type: 'shrine_awaken', targetName: 'WestMoonShrine' });
    const shrineQuest = quests.getState().quests.find((q) => q.id === 'awaken_shrines')!;
    expect(shrineQuest.objectives[0]?.currentCount).toBe(1);
    expect(shrineQuest.objectives[0]?.completed).toBe(false);

    // 5. Stop restores pre-play quest log and event feed
    playController.stop();
    expect(quests.getSummary().completedQuests).toBe(0);
    expect(quests.getState().eventLog.length).toBe(0);
    expect(quests.getActiveQuest()?.id).toBe('paths_of_sanctuary');
  });
});
