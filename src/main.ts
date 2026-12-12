import './style.css';
import { AnimationManager } from './animation/AnimationManager';
import { AssetManager } from './assets/AssetManager';
import { AudioManager } from './audio/AudioManager';
import { Camera } from './camera/Camera';
import { CameraController } from './camera/CameraController';
import { Engine } from './core/Engine';
import { DebugDashboard } from './debug/DebugDashboard';
import { DemoHud } from './demo/DemoHud';
import { DemoSceneServices, ElderwoodScene } from './demo/ElderwoodScene';
import { generateProceduralDemoAssets, registerDemoManifestAssets } from './demo/ProceduralAssets';
import { SanctumIsoScene } from './demo/SanctumIsoScene';
import { FogSystem } from './effects/Fog/FogSystem';
import { LightingSystem } from './effects/Lighting/LightingSystem';
import { ParticleSystem } from './effects/Particles/ParticleSystem';
import { EntityManager } from './entities/EntityManager';
import { MovementComponent, TransformComponent } from './entities/components';
import { AnimationSystem } from './entities/systems/AnimationSystem';
import { InteractionSystem } from './entities/systems/InteractionSystem';
import { MovementSystem } from './entities/systems/MovementSystem';
import { PhysicsSyncSystem } from './entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from './entities/systems/RenderSyncSystem';
import { InputManager } from './input/InputManager';
import { MatterPhysicsAdapter } from './physics/PhysicsAdapter';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { PixiRenderer } from './rendering/Renderer';
import { SaveManager } from './storage/SaveManager';
import { SettingsManager } from './storage/SettingsManager';
import { SceneManager } from './world/SceneManager';
import { World } from './world/World';

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  const viewport = document.getElementById('engine-viewport');
  if (!appRoot || !viewport) {
    throw new Error('Missing #app or #engine-viewport root element.');
  }

  const width = viewport.clientWidth || window.innerWidth || 1280;
  const height = viewport.clientHeight || window.innerHeight || 720;

  const settings = new SettingsManager();
  const restoredSettings = settings.restore();

  const engine = new Engine({
    width,
    height,
    mountElement: viewport,
    quality: restoredSettings.quality,
    enableDevTools: true,
    backgroundColor: 0x070b14,
  });

  const renderer = new PixiRenderer();
  const camera = new Camera(width, height);
  const cameraController = new CameraController(camera);
  const world = new World(renderer, camera, cameraController, 'topdown-25d');
  const sceneManager = new SceneManager(engine, renderer, world);

  const assets = new AssetManager(renderer.textures, engine.events);
  const audio = new AudioManager(engine.events);
  const input = new InputManager(engine.events, restoredSettings.controls);
  const physics = new PhysicsWorld(0, 0);
  const physicsAdapter = new MatterPhysicsAdapter(physics);
  const entities = new EntityManager(engine.events);
  const animations = new AnimationManager();

  const movementSystem = new MovementSystem(entities, input, world.coordinates, physics);
  const physicsSync = new PhysicsSyncSystem(entities, physics, world.coordinates);
  const animationSystem = new AnimationSystem(entities);
  const interactionSystem = new InteractionSystem(entities, input, world.coordinates, engine.events);
  const renderSync = new RenderSyncSystem(entities, renderer, world);

  const lighting = new LightingSystem(renderer, world.coordinates, entities);
  const particles = new ParticleSystem(renderer, camera);
  const fog = new FogSystem(renderer);
  const saveManager = new SaveManager();

  let debugDashboard: DebugDashboard | null = null;

  const hud = new DemoHud({
    onSwitchScene: (sceneId) => {
      void sceneManager.switchTo(sceneId);
    },
    onToggleDebug: () => {
      debugDashboard?.toggle();
    },
    onToggleMute: () => {
      const muted = audio.toggleMute();
      settings.update({ audio: { ...settings.getSettings().audio, muted } });
      settings.persist();
      return muted;
    },
  });

  // Register modular Engine systems with deterministic priorities
  engine.registerSystem(
    {
      name: 'RendererSystem',
      init: async () => {
        await renderer.init(engine.config);
        input.attach(renderer.getCanvas() ?? viewport);
      },
      render: () => {
        renderer.render();
      },
      destroy: () => {
        input.detach();
        renderer.destroy();
      },
    },
    10
  );

  engine.registerSystem(
    {
      name: 'SimulationAndPhysicsSystem',
      fixedUpdate: (fixedDt) => {
        movementSystem.fixedUpdate(fixedDt);
        physicsAdapter.step(fixedDt);
        physicsSync.fixedUpdate();
        sceneManager.fixedUpdate(fixedDt);
      },
      update: (dt, elapsed) => {
        input.update();

        // Zoom via wheel or +/- keys
        const wheel = input.pointer.getState().wheelDeltaY;
        if (Math.abs(wheel) > 0.1) {
          cameraController.zoomBy(-Math.sign(wheel) * 0.08);
        }
        if (input.isActionActive('zoomIn')) cameraController.zoomBy(0.9 * dt);
        if (input.isActionActive('zoomOut')) cameraController.zoomBy(-0.9 * dt);

        if (input.wasActionJustPressed('toggleDebug', true) && engine.config.enableDevTools) {
          debugDashboard?.toggle();
        }
        if (input.wasActionJustPressed('switchScene', true)) {
          const currentId = sceneManager.getCurrentScene()?.id;
          void sceneManager.switchTo(currentId === 'elderwood' ? 'sanctum' : 'elderwood');
        }

        // Dash sound feedback
        if (input.wasActionJustPressed('dash')) {
          audio.play('dash');
        }

        interactionSystem.update(dt);
        animationSystem.update(dt);
        sceneManager.update(dt, elapsed);
        renderSync.sync();

        const quality = engine.getQuality();
        lighting.update(dt, quality);
        particles.update(dt, quality);
        fog.update(dt, quality);

        const nearest = interactionSystem.getNearest();
        hud.setInteractionPrompt(nearest ? nearest.interaction.prompt : null);
        debugDashboard?.update(dt);

        input.endFrame();
      },
      destroy: () => {
        animations.clear();
        physics.destroy();
        fog.destroy();
        lighting.clear();
        particles.clear();
        sceneManager.destroy();
        audio.destroy();
      },
    },
    20
  );

  engine.onResize((w, h) => {
    renderer.resize(w, h, engine.getQuality().resolutionScale);
    camera.setViewport(w, h);
  });

  engine.events.on('engine:quality-changed', () => {
    const q = engine.getQuality();
    renderer.resize(engine.config.width, engine.config.height, q.resolutionScale);
    lighting.applyQuality(q);
    fog.applyQuality(q);
    settings.update({ quality: engine.config.quality });
    settings.persist();
  });

  engine.events.on('scene:changed', ({ to }) => {
    const scene = sceneManager.getScene(to);
    if (scene) {
      hud.setActiveScene(scene.id, scene.name);
    }
  });

  await engine.init();

  // Load demo backdrop images + procedural alpha-transparent spritesheets
  registerDemoManifestAssets(assets);
  await assets.loadGroup('demo-backdrops');
  generateProceduralDemoAssets(assets);

  audio.setMuted(restoredSettings.audio.muted);
  hud.setMuted(restoredSettings.audio.muted);

  const elderwoodScene = new ElderwoodScene();
  const sanctumScene = new SanctumIsoScene();

  const services: DemoSceneServices = {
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
    onShrineProgress: (activated, total) => {
      hud.setShrineProgress(activated.length, total);
    },
  };

  sceneManager.setServices(services as unknown as Record<string, unknown>);
  sceneManager.register(elderwoodScene);
  sceneManager.register(sanctumScene);

  hud.mount(appRoot, engine.config.enableDevTools);

  if (engine.config.enableDevTools) {
    debugDashboard = new DebugDashboard({
      engine,
      renderer,
      world,
      sceneManager,
      entities,
      physics,
      assets,
      lighting,
      particles,
      fog,
      audio,
      onExportTiled: () => {
        const map = world.getActiveMap();
        return map ? world.tiled.stringify(map, true) : '{}';
      },
      onImportTiled: (jsonText) => {
        try {
          const parsed = world.tiled.parse(jsonText, 'imported-tiled-map');
          if (parsed.projectionMode === 'topdown-25d') {
            elderwoodScene.setCustomMap(parsed);
            void sceneManager.switchTo('elderwood');
            hud.showToast('Imported Tiled map into Elderwood');
          } else {
            hud.showToast(`Parsed isometric Tiled map (${parsed.width}x${parsed.height})`);
          }
        } catch (err) {
          hud.showToast(err instanceof Error ? err.message : 'Invalid Tiled JSON');
        }
      },
      onSaveSlot: async () => {
        const player = entities.findByTag('player')[0];
        const tr = player?.getComponent<TransformComponent>('transform');
        const mv = player?.getComponent<MovementComponent>('movement');
        const currentId = sceneManager.getCurrentScene()?.id ?? 'elderwood';
        await saveManager.save('autosave', {
          sceneId: currentId,
          player: {
            x: tr?.x ?? 0,
            y: tr?.y ?? 0,
            z: tr?.z ?? 0,
            facing: mv?.facing ?? 'right',
          },
          activatedShrines: elderwoodScene.getActivatedShrines(),
          weatherEnabled: particles.rainEnabled,
          gradingPreset: fog.getColorGradePreset(),
        });
        hud.showToast('Saved state to IndexedDB slot');
      },
      onLoadSlot: async () => {
        const loaded = await saveManager.load('autosave');
        if (!loaded) {
          hud.showToast('No saved slot found');
          return;
        }
        elderwoodScene.setActivatedShrines(loaded.activatedShrines);
        particles.rainEnabled = loaded.weatherEnabled;
        fog.setColorGradePreset(loaded.gradingPreset);
        await sceneManager.switchTo(loaded.sceneId);
        const player = entities.findByTag('player')[0];
        const tr = player?.getComponent<TransformComponent>('transform');
        const mv = player?.getComponent<MovementComponent>('movement');
        if (tr) {
          tr.x = loaded.player.x;
          tr.y = loaded.player.y;
          tr.z = loaded.player.z;
          const proj = world.coordinates.project25D(tr.x, tr.y, 0);
          physics.setBodyPosition('hero_body', proj.x, proj.y);
        }
        if (mv) mv.facing = loaded.player.facing;
        hud.showToast('Restored saved state');
      },
    });
    debugDashboard.mount(appRoot);
  }

  await sceneManager.switchTo('elderwood', { fadeDuration: 0 });
  engine.start();
}

void bootstrap();
