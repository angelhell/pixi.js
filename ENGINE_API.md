# Pixi 2.5D Engine — API Reference

## 1. Engine Lifecycle (`src/core/Engine.ts`)

```ts
const engine = new Engine({
  width: 1280,
  height: 720,
  mountElement: document.getElementById('engine-viewport'),
  quality: 'high',          // 'low' | 'medium' | 'high'
  enableDevTools: true,
  fixedTimeStep: 1 / 60,
});

engine.registerSystem({
  name: 'MyGameplaySystem',
  init: async () => {},
  fixedUpdate: (fixedDt) => {},
  update: (dt, elapsed) => {},
  render: (alpha) => {},
  destroy: () => {},
}, 20);

await engine.init();
engine.start();
```

Lifecycle methods: `init()`, `start()`, `pause()`, `resume()`, `stop()`, `shutdown()`, `restart(reRegisterSystems?)`, `setQuality(preset)`.

---

## 2. Scene Management & Tiled Maps (`src/world/`)

### Switching Scenes
```ts
sceneManager.register(new ElderwoodScene());
sceneManager.register(new SanctumIsoScene());
await sceneManager.switchTo('sanctum', { fadeDuration: 0.4, fadeColor: 0x070a12 });
```

### Coordinate Utilities (`CoordinateSystem`)
- `project25D(worldX, worldY, elevationZ)` -> `{ x, y }`
- `worldToScreen(worldX, worldY, camera, elevationZ)` -> `{ x, y }`
- `screenToWorld(screenX, screenY, camera)` -> `{ x, y }`
- `worldToIso(gridX, gridY)` / `isoToWorld(isoX, isoY)` (2:1 isometric transform)
- `computePerspectiveScale(worldY, cameraY, baseScale)`

### Tiled Import & Export (`TiledLoader`)
```ts
const parsedMap = world.tiled.parse(tiledJsonString, 'forest');
const jsonOut = world.tiled.stringify(parsedMap, true);
```

---

## 3. Entities & Components (`src/entities/`)

```ts
const actor = entities.createEntity('Guardian', 'npc');
actor
  .addComponent(createTransform(400, 320, 0))
  .addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true }))
  .addComponent(createSprite('hero:idle_0', { layer: 'world25D', anchorY: 0.88 }))
  .addComponent(createMovement({ walkSpeed: 170, runSpeed: 280 }))
  .addComponent(createCollider({
    bodyId: 'guardian_body',
    shape: 'circle',
    width: 24,
    height: 24,
    radius: 12,
    offsetX: 0,
    offsetY: 0,
    isStatic: false,
    isSensor: false,
    layer: 'PROP',
  }))
  .addComponent(createLightEmitter({
    lightId: 'guardian_glow',
    color: 0xfbbf24,
    radius: 180,
    intensity: 0.7,
  }));
```

Query entities with `entities.query('transform', 'movement')`.

---

## 4. Camera (`src/camera/`)

```ts
camera.setBounds({ minX: 0, minY: 0, maxX: 2304, maxY: 1536 });
cameraController.follow(target, false);
cameraController.effects.shake(8, 0.3);
cameraController.zoomBy(0.1);
```

---

## 5. Lighting, Particles & Fog (`src/effects/`)

```ts
lighting.setAmbient(0x071022, 0.36);
lighting.setDirectionalLight(-0.6, 0x7dd3fc, 0.2);
lighting.addLight({ id: 'camp', x: 500, y: 400, color: 0xf59e0b, radius: 240, intensity: 0.8, flickerSpeed: 6 });

particles.firefliesEnabled = true;
particles.rainEnabled = false;
particles.emitBurst(500, 400, 0x38bdf8, 24);

fog.setColorGradePreset('twilight'); // 'twilight' | 'golden' | 'storm' | 'clear'
fog.setDensity(0.22);
```

---

## 6. Assets, Audio, Settings & Save Persistence

```ts
assets.registerManifest({ version: '1.0', assets: [{ id: 'bg', kind: 'texture', src: '/bg.jpg', group: 'level1' }] });
await assets.loadGroup('level1', (p) => console.log(p));

audio.registerSound({ id: 'theme', src: ['/audio/theme.mp3'], channel: 'bgm', loop: true });
audio.setChannelVolume('sfx', 0.8);
audio.play('interact');

await saveManager.save('slot1', { sceneId: 'elderwood', player: { x: 100, y: 200, z: 0, facing: 'right' }, activatedShrines: [], weatherEnabled: false, gradingPreset: 'twilight' });
const loaded = await saveManager.load('slot1');
```

---

## 7. Removing Developer Tools for Production

Set `enableDevTools: false` in `EngineConfig` or omit instantiating `DebugDashboard` (`src/debug/`). All gameplay, rendering, lighting, physics, audio, and persistence systems remain 100% independent of `src/debug/`.
