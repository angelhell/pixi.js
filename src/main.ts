import './style.css';
import { AnimationManager } from './animation/AnimationManager';
import { AssetManager } from './assets/AssetManager';
import { AudioManager } from './audio/AudioManager';
import { Camera } from './camera/Camera';
import { CameraController } from './camera/CameraController';
import { Engine } from './core/Engine';
import { buildDefaultForgeProject } from './demo/DefaultProject';
import { generateProceduralDemoAssets, registerDemoManifestAssets } from './demo/ProceduralAssets';
import { AnimationEditor } from './editor/AnimationEditor';
import { AssetBrowser } from './editor/AssetBrowser';
import { ConsolePanel } from './editor/Console';
import { DiagnosticsPanel } from './editor/DebugTools';
import { EditorShell } from './editor/EditorShell';
import { BottomDockTab, EditorStore } from './editor/EditorStore';
import { Inspector } from './editor/Inspector';
import { LightingEditor } from './editor/LightingEditor';
import { EditorModals } from './editor/Modals';
import { SceneHierarchy } from './editor/SceneHierarchy';
import { TimelinePanel } from './editor/TimelinePanel';
import { Toolbar } from './editor/Toolbar';
import { Viewport } from './editor/Viewport';
import { FogSystem } from './effects/Fog/FogSystem';
import { LightingSystem } from './effects/Lighting/LightingSystem';
import { ParticleSystem } from './effects/Particles/ParticleSystem';
import { EntityManager } from './entities/EntityManager';
import { AnimationSystem } from './entities/systems/AnimationSystem';
import { InteractionSystem } from './entities/systems/InteractionSystem';
import { MovementSystem } from './entities/systems/MovementSystem';
import { NpcBehaviorSystem } from './entities/systems/NpcBehaviorSystem';
import { PhysicsSyncSystem } from './entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from './entities/systems/RenderSyncSystem';
import { TriggerSystem } from './entities/systems/TriggerSystem';
import { InputManager } from './input/InputManager';
import { MatterPhysicsAdapter } from './physics/PhysicsAdapter';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { PixiRenderer } from './rendering/Renderer';
import { CombatSystem } from './runtime/CombatSystem';
import { InventorySystem } from './runtime/InventorySystem';
import { PlayController } from './runtime/PlayController';
import { QuestSystem } from './runtime/QuestSystem';
import { RuntimeInput } from './runtime/RuntimeInput';
import { RuntimeRenderer } from './runtime/RuntimeRenderer';
import { RuntimeScene, RuntimeServices } from './runtime/RuntimeScene';
import { DEFAULT_LAYOUT_SETTINGS, SettingsManager } from './storage/SettingsManager';
import { World } from './world/World';

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  if (!appRoot) {
    throw new Error('Missing #app root element.');
  }

  const settings = new SettingsManager();
  const restoredSettings = settings.restore();

  const engine = new Engine({
    width: window.innerWidth || 1280,
    height: window.innerHeight || 720,
    quality: restoredSettings.quality,
    enableDevTools: true,
    backgroundColor: 0x090b0f,
  });

  const renderer = new PixiRenderer();
  const camera = new Camera(engine.config.width, engine.config.height);
  const cameraController = new CameraController(camera);
  const world = new World(renderer, camera, cameraController, 'topdown-25d');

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
  particles.attachSceneSource(entities, world);
  const fog = new FogSystem(renderer);

  const runtimeScene = new RuntimeScene();
  const runtimeInput = new RuntimeInput(input, audio);

  let runtimeOverlay: RuntimeRenderer | null = null;
  let editorViewport: Viewport | null = null;
  let toolbar: Toolbar | null = null;
  let hierarchy: SceneHierarchy | null = null;

  const questSystem = new QuestSystem({
    onObjectiveProgress: (_questTitle, obj) => {
      if (obj.completed) {
        runtimeOverlay?.showToast(`Objective complete: ${obj.title}`);
      }
    },
    onQuestCompleted: (quest) => {
      audio.play('shrine_activate');
      runtimeOverlay?.showToast(`Quest Completed: ${quest.title}`);
    },
  });
  questSystem.subscribe((state) => runtimeOverlay?.updateQuests(state));

  const triggerSystem = new TriggerSystem(
    entities,
    input,
    world.coordinates,
    audio,
    particles,
    (msg) => runtimeOverlay?.showToast(msg),
    engine.getQuality().maxParticles,
    physics,
    (dx, dy) => {
      camera.setPosition(dx, dy - 24);
      cameraController.effects.addShake(0.32);
    },
    (ev) => {
      questSystem.recordEvent(ev);
    }
  );

  const inventorySystem = new InventorySystem(
    entities,
    input,
    world.coordinates,
    audio,
    particles,
    (msg) => runtimeOverlay?.showToast(msg),
    engine.getQuality().maxParticles,
    (itemId, itemName) => {
      questSystem.recordEvent({
        type: 'item_collect',
        targetName: itemId,
        detail: itemName,
      });
    }
  );
  let combatSystem: CombatSystem;

  inventorySystem.subscribe((state) => {
    runtimeOverlay?.updateInventory(state);
    if (combatSystem) {
      runtimeOverlay?.updateCombat(combatSystem.getSnapshot(), world);
    }
  });

  const npcBehaviorSystem = new NpcBehaviorSystem(
    entities,
    input,
    world.coordinates,
    audio,
    particles,
    (msg) => runtimeOverlay?.showToast(msg),
    engine.getQuality().maxParticles,
    (req) => runtimeOverlay?.openDialogue(req),
    () => {
      cameraController.effects.addShake(0.38);
    },
    (ev) => questSystem.recordEvent(ev),
    () => runtimeOverlay?.isDialogueOpen() ?? false,
    (itemId, itemName) => {
      inventorySystem.addItem({
        id: itemId,
        name: itemName,
        category: 'relic',
        iconKey: 'item_relic_charm',
        quantity: 1,
        description: `Granted by ${itemName} encounter.`,
        color: 0x38bdf8,
      });
      return true;
    }
  );

  combatSystem = new CombatSystem(
    entities,
    input,
    world.coordinates,
    inventorySystem,
    audio,
    particles,
    (msg) => runtimeOverlay?.showToast(msg),
    engine.getQuality().maxParticles,
    (intensity) => cameraController.effects.addShake(intensity),
    (ev) => questSystem.recordEvent(ev),
    () => runtimeOverlay?.isDialogueOpen() ?? false,
    physics,
    () => physicsSync.syncBodiesFromEntities()
  );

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
    inventory: inventorySystem,
    quests: questSystem,
    combatSystem,
    onObjectiveProgress: (activated, total, msg) => {
      runtimeOverlay?.setObjective(activated, total);
      if (msg) runtimeOverlay?.showToast(msg);
    },
  };

  const playController = new PlayController(runtimeScene, runtimeInput, services);
  combatSystem.subscribe((snap) => {
    if (playController.getMode() === 'play') {
      runtimeOverlay?.updateCombat(snap, world);
    }
  });
  const defaultProject = buildDefaultForgeProject();
  const store = new EditorStore(defaultProject, services, runtimeScene, playController);
  store.console.installGlobalCapture();

  const layout = restoredSettings.layout ?? DEFAULT_LAYOUT_SETTINGS;
  if (store.isGridEnabled() !== layout.gridEnabled) store.toggleGrid();
  if (store.isSnapEnabled() !== layout.snapEnabled) store.toggleSnap();
  store.setGridSize(layout.gridSize || DEFAULT_LAYOUT_SETTINGS.gridSize);
  const validTabs: BottomDockTab[] = ['assets', 'animation', 'timeline', 'lighting', 'console', 'diagnostics'];
  if (validTabs.includes(layout.activeTab as BottomDockTab)) {
    store.setBottomTab(layout.activeTab as BottomDockTab);
  }

  // Mount Desktop IDE Shell (MODE A: Editor by default)
  const shell = new EditorShell(store, layout, (nextLayout) => {
    settings.update({ layout: nextLayout });
    settings.persist();
  });
  const mounts = shell.mount(appRoot);

  const modals = new EditorModals(mounts.modalEl, store);
  toolbar = new Toolbar(store, {
    onOpenProjectModal: () => void modals.openProjectsModal(),
    onOpenSaveSlotsModal: () => modals.openSaveSlotsModal(),
    onNewSceneModal: () => modals.openNewSceneModal(),
    onExportJsonModal: () => modals.openExportJsonModal(),
    onImportJsonModal: () => modals.openImportJsonModal(),
    onTogglePanel: (panel) => shell.togglePanel(panel),
    onResetLayout: () => shell.resetLayout(),
  });

  editorViewport = new Viewport(store);
  const pixiCanvasHost = editorViewport.mount(mounts.viewportPaneEl);
  engine.config.mountElement = pixiCanvasHost;
  engine.config.width = pixiCanvasHost.clientWidth || 800;
  engine.config.height = pixiCanvasHost.clientHeight || 500;
  camera.setViewport(engine.config.width, engine.config.height);

  // Runtime Play Mode HUD Overlay mounted inside viewport pane
  runtimeOverlay = new RuntimeRenderer({
    onPauseToggle: () => playController.togglePause(),
    onRestart: () => playController.restart(),
    onStop: () => playController.stop(),
    onFullscreenToggle: () => playController.setFullscreen(!playController.isFullscreen()),
    onToggleColliders: () => store.toggleColliders(),
    onToggleMute: () => {
      const muted = audio.toggleMute();
      settings.update({ audio: { ...settings.getSettings().audio, muted } });
      settings.persist();
      runtimeOverlay?.setMuted(muted);
    },
    onEquipItem: (itemId, slot) => {
      if (inventorySystem.equipItem(itemId, slot)) {
        const found = inventorySystem.getItems().find((i) => i.id === itemId);
        if (found) runtimeOverlay?.showToast(`Equipped ${found.name}`);
      }
    },
    onUnequipSlot: (slot) => {
      const prev = inventorySystem.getEquippedItem(slot);
      if (inventorySystem.unequipSlot(slot) && prev) {
        runtimeOverlay?.showToast(`Unequipped ${prev.name}`);
      }
    },
    onSelectActiveQuest: (questId) => {
      questSystem.setActiveQuest(questId);
    },
    onAttack: () => {
      if (playController.getMode() === 'play' && playController.getPlayStatus() === 'playing') {
        combatSystem.triggerPlayerAttack();
      }
    },
    onUsePotion: (itemId) => {
      if (playController.getMode() === 'play' && playController.getPlayStatus() === 'playing') {
        combatSystem.useBestPotion(itemId);
      }
    },
    onRespawn: () => {
      if (playController.getMode() === 'play') {
        combatSystem.respawnPlayer();
      }
    },
  });
  runtimeOverlay.mount(mounts.viewportPaneEl);
  runtimeOverlay.setMuted(restoredSettings.audio.muted);
  runtimeOverlay.updateInventory(inventorySystem.getState());
  runtimeOverlay.updateQuests(questSystem.getState());
  audio.setMuted(restoredSettings.audio.muted);

  pixiCanvasHost.addEventListener('pointerdown', (ev) => {
    if (playController.getMode() !== 'play' || playController.getPlayStatus() !== 'playing') return;
    if (ev.button !== 0 || runtimeOverlay?.isDialogueOpen()) return;
    const rect = pixiCanvasHost.getBoundingClientRect();
    const worldPt = world.coordinates.screenToWorld(
      ev.clientX - rect.left,
      ev.clientY - rect.top,
      world.camera
    );
    combatSystem.triggerPlayerAttack(worldPt.x, worldPt.y);
  });

  playController.subscribe((st) => {
    triggerSystem.reset();
    inventorySystem.reset();
    questSystem.reset();
    npcBehaviorSystem.reset();
    combatSystem.reset();
    runtimeOverlay?.closeDialogue();
    runtimeOverlay?.setVisible(st.mode === 'play', runtimeScene.getActiveSceneData());
    runtimeOverlay?.setPaused(st.playStatus === 'paused');
    runtimeOverlay?.updateInventory(inventorySystem.getState());
    runtimeOverlay?.updateQuests(questSystem.getState());
    if (st.mode === 'play') {
      const c = runtimeScene.getActivatedCount();
      runtimeOverlay?.setObjective(c.activated, c.total);
      runtimeOverlay?.updateCombat(combatSystem.getSnapshot(), world);
    } else {
      runtimeOverlay?.setPrompt(null);
      store.notify();
    }
  });

  // Register Engine Systems
  engine.registerSystem(
    {
      name: 'RendererSystem',
      init: async () => {
        await renderer.init(engine.config);
        input.attach(pixiCanvasHost);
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

  let perfAccum = 0;
  engine.registerSystem(
    {
      name: 'ForgeWorkspaceAndRuntimeSystem',
      fixedUpdate: (fixedDt) => {
        if (playController.getMode() === 'play' && playController.getPlayStatus() === 'playing') {
          movementSystem.fixedUpdate(fixedDt);
          physicsAdapter.step(fixedDt);
          physicsSync.fixedUpdate();
        }
      },
      update: (dt) => {
        const mode = playController.getMode();
        const isPlaying = mode === 'play' && playController.getPlayStatus() === 'playing';

        if (mode === 'play') {
          runtimeInput.update(() => playController.togglePause());
          const wheel = input.pointer.getState().wheelDeltaY;
          if (Math.abs(wheel) > 0.1) {
            cameraController.zoomBy(-Math.sign(wheel) * 0.08);
          }
        }

        if (isPlaying) {
          interactionSystem.update(dt);
          inventorySystem.update(dt, true);
          if (npcBehaviorSystem.update(dt, true)) {
            physicsSync.syncBodiesFromEntities();
          }
          combatSystem.update(dt, true);
          runtimeOverlay?.updateDialogue(dt);
          if (triggerSystem.update(dt, true)) {
            physicsSync.syncBodiesFromEntities();
          }
          animationSystem.update(dt);
          const nearest = interactionSystem.getNearest();
          const trgPrompt = triggerSystem.getActivePrompt();
          const pickPrompt = inventorySystem.getActivePrompt();
          const npcPrompt = npcBehaviorSystem.getActivePrompt();
          runtimeOverlay?.setPrompt(
            runtimeOverlay.isDialogueOpen()
              ? null
              : pickPrompt
              ? pickPrompt.prompt
              : npcPrompt
              ? npcPrompt.prompt
              : trgPrompt
              ? trgPrompt.prompt
              : nearest
              ? nearest.interaction.prompt
              : null
          );
        } else {
          if (triggerSystem.update(dt, false)) {
            physicsSync.syncBodiesFromEntities();
          }
        }

        store.evaluateTimeline(dt);
        world.update(dt);
        renderSync.sync();

        // Keep skybox scaled to active viewport
        const sky = renderer.getLayer('skybox').children[0];
        if (sky) {
          sky.width = engine.config.width;
          sky.height = engine.config.height;
        }

        const quality = engine.getQuality();
        lighting.update(dt, quality);
        particles.update(dt, quality);
        fog.update(dt, quality);

        editorViewport?.renderOverlay();

        perfAccum += dt;
        if (perfAccum >= 0.25) {
          perfAccum = 0;
          toolbar?.updatePerf(engine.loop.getStats().fps, entities.getAll().length);
        }

        if (mode === 'play') {
          runtimeInput.endFrame();
        }
      },
      destroy: () => {
        animations.clear();
        physics.destroy();
        fog.destroy();
        lighting.clear();
        particles.clear();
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

  engine.events.on('engine:error', ({ source, error }) => {
    store.console.push('error', source, error.message);
  });

  // Global Editor Keyboard Shortcuts
  window.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement | null;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

    if (ev.key === 'F5') {
      ev.preventDefault();
      if (playController.getMode() === 'play') playController.stop();
      else {
        store.syncCurrentSceneIntoProject();
        playController.play(undefined, true);
      }
      return;
    }

    if (playController.getMode() === 'play') {
      if (runtimeOverlay?.isDialogueOpen()) {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          runtimeOverlay.closeDialogue();
          return;
        }
        if (/^[1-9]$/.test(ev.key)) {
          ev.preventDefault();
          runtimeOverlay.selectDialogueChoice(Number(ev.key) - 1);
          return;
        }
        if (ev.key.toLowerCase() === 'e' || ev.key === ' ' || ev.key === 'Enter') {
          ev.preventDefault();
          runtimeOverlay.advanceDialogue();
          return;
        }
      }
      if (!typing && ev.key.toLowerCase() === 'i') {
        ev.preventDefault();
        runtimeOverlay?.toggleInventory();
      } else if (!typing && ev.key.toLowerCase() === 'q') {
        ev.preventDefault();
        runtimeOverlay?.toggleQuestLog();
      } else if (!typing && ev.key.toLowerCase() === 'r' && combatSystem.getSnapshot().playerDefeated) {
        ev.preventDefault();
        combatSystem.respawnPlayer();
      }
      return;
    }
    if (typing) return;

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) store.history.redo();
      else store.history.undo();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      store.history.redo();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      if (ev.shiftKey) modals.openSaveSlotsModal();
      else void store.saveProject();
    } else if (ev.key === 'Escape' && !mounts.modalEl.classList.contains('hidden')) {
      modals.close();
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'd') {
      ev.preventDefault();
      const sel = store.getSelectedEntityId();
      if (sel !== null) store.duplicateEntity(sel);
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      const sel = store.getSelectedEntityId();
      if (sel !== null) store.deleteEntity(sel);
    } else if (ev.key.toLowerCase() === 'q') store.setTool('select');
    else if (ev.key.toLowerCase() === 'w') store.setTool('move');
    else if (ev.key.toLowerCase() === 'e') store.setTool('rotate');
    else if (ev.key.toLowerCase() === 'r') store.setTool('scale');
    else if (ev.key.toLowerCase() === 't') store.setTool('tile');
    else if (ev.key.toLowerCase() === 'g') store.toggleGrid();
    else if (ev.key.toLowerCase() === 'f') store.focusSelectedEntity();
    else if (ev.key === 'F2') {
      ev.preventDefault();
      hierarchy?.startRenameSelected();
    }
  });

  await engine.init();

  registerDemoManifestAssets(assets);
  await assets.loadGroup('environment-sky');
  await assets.loadGroup('terrain-tiles');
  await generateProceduralDemoAssets(assets);

  // Mount Editor Panels after renderer layers & initial assets exist
  toolbar.mount(mounts.toolbarEl);
  hierarchy = new SceneHierarchy(store);
  hierarchy.mount(mounts.leftEl);
  const inspector = new Inspector(store);
  inspector.mount(mounts.rightEl);

  const assetBrowser = new AssetBrowser(store);
  const animEditor = new AnimationEditor(store);
  const timelinePanel = new TimelinePanel(store);
  const lightingEditor = new LightingEditor(store);
  const consolePanel = new ConsolePanel(store.console);
  const diagnosticsPanel = new DiagnosticsPanel(store);

  let activeDockTab: BottomDockTab | null = null;
  const mountBottomTab = (tab: BottomDockTab): void => {
    if (activeDockTab === tab) return;
    assetBrowser.unmount();
    animEditor.unmount();
    timelinePanel.unmount();
    lightingEditor.unmount();
    consolePanel.unmount();
    diagnosticsPanel.unmount();
    mounts.dockContentEl.innerHTML = '';

    activeDockTab = tab;
    if (tab === 'assets') assetBrowser.mount(mounts.dockContentEl);
    else if (tab === 'animation') animEditor.mount(mounts.dockContentEl);
    else if (tab === 'timeline') timelinePanel.mount(mounts.dockContentEl);
    else if (tab === 'lighting') lightingEditor.mount(mounts.dockContentEl);
    else if (tab === 'console') consolePanel.mount(mounts.dockContentEl);
    else if (tab === 'diagnostics') diagnosticsPanel.mount(mounts.dockContentEl);
  };
  mountBottomTab(store.getBottomTab());
  store.subscribe(() => mountBottomTab(store.getBottomTab()));

  // Load saved project if user previously saved default workspace, else open default Moonstone Sanctuary
  const saved = await store.projectStore.loadProject(defaultProject.id);
  if (saved) {
    store.loadForgeProject(saved);
    store.console.push('info', 'Workspace', `Restored project "${saved.name}" from storage`);
  } else {
    store.loadSceneById(defaultProject.activeSceneId);
  }

  engine.start();
  store.console.push('info', 'PIXI FORGE', 'Studio initialized in Editor Mode');
}

void bootstrap();
