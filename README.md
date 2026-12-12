# Pixi 2.5D — Reusable Game Engine

A modular, extensible **2.5D game engine** built on **PixiJS v8**, **TypeScript**, **Vite**, **Matter.js**, **GSAP**, **Howler.js**, and **Vitest**.

> **Architecture & Migration Docs:** See [`SOURCE_ANALYSIS.md`](./SOURCE_ANALYSIS.md), [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md), [`ENGINE_ARCHITECTURE.md`](./ENGINE_ARCHITECTURE.md), and [`ENGINE_API.md`](./ENGINE_API.md) for the full technical design, legacy PixiJS v2.2.7 analysis, and subsystem API reference.

---

## Visual Showcase & Video Preview

### Animated Showcase Preview (GIF & MP4)

![Pixi 2.5D Showcase Preview](./docs/media/pixi25d_showcase.gif)

- **MP4 Video Walkthrough:** [`docs/media/pixi25d_showcase.mp4`](./docs/media/pixi25d_showcase.mp4) *(1280×720 H.264 walkthrough across Elderwood 2.5D, Sanctum Isometric, and the Engine Inspector overlay)*
- **Live Browser Recording:** Open the in-app **Engine Inspector (`F3`)** and click **Capture PNG** or **Record WebM** under **Map & State Tools** to export live screenshots and 60 FPS WebM gameplay clips directly from the WebGL canvas.

### Scene & Tooling Screenshots

#### 1. Elderwood Ruin — Top-Down 2.5D Scene
Twilight woodland settlement showcasing multi-layer parallax ridges, Y-sorted trees/pillars/hero, flickering radial lantern lights, rune shrines, pooled fireflies, soft contact shadows, and custom GLSL atmospheric fog.

![Elderwood Ruin 2.5D Showcase](./docs/media/elderwood_showcase.jpg)

#### 2. Sanctum Courtyard — 2:1 Isometric 2.5D Scene
Extruded 2:1 isometric stone and moss tiles projected via `CoordinateSystem.worldToIso()`, complete with golden-hour color grading, directional light shafts, and GSAP crossfade scene transitions.

![Sanctum Courtyard Isometric Showcase](./docs/media/sanctum_iso_showcase.jpg)

#### 3. Modular Engine Inspector & Collision Visualizer (`F3`)
Dockable right-hand developer drawer with live metrics (`FPS`, `Frame Time`, `Draw Calls`, `Active Sprites`, `Textures`, `Particles`), `SceneInspector`, `AssetBrowser`, `AnimationInspector`, quality/weather switches, Tiled JSON export/import, IndexedDB save slots, and live `CollisionVisualizer` overlays.

![Engine Inspector & Collision Visualizer](./docs/media/inspector_showcase.jpg)

---

## Full Engine Architecture Explanation

Pixi 2.5D separates **simulation**, **rendering**, **world math**, and **gameplay systems** so game logic never depends directly on PixiJS display objects or browser globals.

```text
+-------------------------------------------------------------------+
|                         Engine (src/core)                         |
|  EngineLoop (Fixed 60Hz sim + Variable render) · EventBus         |
|  SystemRegistry (priority-ordered init / fixedUpdate / update)    |
+---------------------------------+---------------------------------+
                                  |
        +-------------------------+-------------------------+
        v                         v                         v
+---------------+       +-------------------+       +---------------+
|  Gameplay ECS |       | 2.5D World/Camera |       |   Rendering   |
|  src/entities |       |  src/world,camera |       | src/rendering |
|---------------|       |-------------------|       |---------------|
| MovementSys   |       | CoordinateSystem  |       | IRenderBackend|
| PhysicsSync   |       | DepthSorter (Y+Z) |       | PixiRenderer  |
| AnimationSys  |       | WorldLayers       |       | HeadlessBacknd|
| Interaction   |       | TiledLoader JSON  |       | 12 Layers     |
| RenderSyncSys |       | CameraController  |       | GLSL Filters  |
+-------+-------+       +---------+---------+       +-------+-------+
        |                         |                         |
        v                         v                         v
+---------------+       +-------------------+       +---------------+
|  Physics & IO |       | Effects & Audio   |       |   DevTools    |
|---------------|       |-------------------|       |---------------|
| Matter.js     |       | LightingSystem    |       | DebugDashbrd  |
| InputManager  |       | ParticleSystem    |       | SceneInspect  |
| AssetManager  |       | FogSystem (GLSL)  |       | AssetBrowser  |
| SaveManager   |       | AudioManager      |       | CollisionViz  |
+---------------+       +-------------------+       +---------------+
```

### 1. Core Lifecycle & Deterministic Loop (`src/core/`)
- **`Engine` (`Engine.ts`)**: Manages lifecycle states (`uninitialized` → `initializing` → `ready` → `running` → `paused` → `stopped`), `ResizeObserver` viewport syncing, and global `QualityPreset` switching (`low`, `medium`, `high`, `ultra`).
- **`EngineLoop` (`EngineLoop.ts`)**: Implements an accumulator-based fixed timestep (`1/60s`, capped sub-steps) for deterministic physics and movement alongside variable-rate rendering and interpolation alpha. Exposes `step(dt)` for headless Vitest simulation.
- **`EventBus` (`EventBus.ts`) & `SystemRegistry` (`SystemRegistry.ts`)**: Strongly typed pub/sub event bus (`scene:changed`, `interaction:trigger`, `assets:progress`, `engine:quality-changed`) and priority-sorted subsystem hooks.

### 2. Replaceable Rendering & Custom Shaders (`src/rendering/`)
- **`IRenderBackend` (`Renderer.ts`)**: Abstract rendering contract implemented by both **`PixiRenderer`** (async PixiJS v8 WebGL2/WebGPU `Application`) and **`HeadlessRenderBackend`** (runs full engine + scene transitions in Node/Vitest without a browser DOM).
- **12 Ordered Render Layers (`RenderLayers.ts`)**: `skybox` → `parallaxFar` → `parallaxMid` → `ground` → `decals` → `shadows` → `world25D` (Y-sorted) → `foreground` → `lighting` → `weather` → `screenFX` → `debugOverlay`.
- **Custom Filters (`src/rendering/Filters/`)**:
  - `AtmosphericFogFilter`: Custom GLSL filter computing drifting horizon mist and atmospheric vignette via `vScreenUv` passed from the vertex shader.
  - `ColorGradingFilter`: `ColorMatrixFilter` subclass with `twilight`, `golden`, `storm`, and `clear` presets.
  - `BloomGlowFilter`: Selective `BlurFilter` applied exclusively to the additive `lighting` layer when bloom is enabled.

### 3. 2.5D World, Depth Sorting, Camera & Tiled Maps (`src/world/`, `src/camera/`)
- **`CoordinateSystem` (`CoordinateSystem.ts`)**: Supports both `'topdown-25d'` (`x`, `y - z * elevationScale`) and `'isometric'` (2:1 diamond grid `worldToIso` / `isoToWorld`) projections, subtle Y-relative perspective scaling, and `worldToScreen` / `screenToWorld` transforms accounting for camera zoom and rotation.
- **`DepthSorter` (`DepthSorter.ts`)**: Deterministic stable sorting using `worldY + depthOffset + layerBias * 0.001` with `worldX` and `id` tie-breakers so characters smoothly walk in front of and behind trees, pillars, and shrines.
- **`TiledLoader` (`TiledLoader.ts`)**: Parses and exports Tiled-compatible JSON maps (`orthogonal` and `isometric` orientations, `tilelayer`, `objectgroup`, `tilesets`, and custom `properties`).
- **`SceneManager` (`SceneManager.ts`)**: Handles async scene loading, layer cleanup, and GSAP fade transitions (`switchTo(sceneId, options)`).
- **`Camera` & `CameraController` (`src/camera/`)**: Smooth exponential damping with velocity look-ahead, viewport/world bounds clamping, zoom limits, and trauma-based `CameraEffects.addShake()`.

### 4. Entity-Component-System & Gameplay (`src/entities/`, `src/animation/`)
- **Components (`src/entities/components/`)**: Pure data structs (`Transform`, `Depth`, `Sprite`, `Animation`, `Movement`, `Collider`, `Interaction`, `LightEmitter`) decoupled from Pixi display nodes.
- **Systems (`src/entities/systems/`)**:
  - `MovementSystem`: Keyboard/gamepad movement, sprint, dash impulse + cooldown, and isometric screen-space axis mapping.
  - `PhysicsSyncSystem`: Registers static/dynamic/sensor bodies with Matter.js (`PhysicsWorld`) and syncs simulated positions back to `TransformComponent`.
  - `AnimationSystem`: Drives `AnimationStateMachine` (`idle`, `walk`, `run`, `interact`, `dash`, locked clips, transition rules) and `SpriteAnimationPlayer` frame events.
  - `InteractionSystem`: Detects closest interactive entity within radius and triggers shrine/object callbacks + events.
  - `RenderSyncSystem`: Lazily provisions/updates Pixi `Sprite` instances, draws dynamic ground contact shadows, applies 2.5D perspective scale, and sorts `world25D`.

### 5. Lighting, Pooled Particles, Fog, Audio & Storage (`src/effects/`, `src/audio/`, `src/storage/`)
- **`LightingSystem`**: Ambient tint overlay, directional light shafts, flickering additive radial lights synced to `LightEmitterComponent`, and quality-gated bloom.
- **`ParticleSystem`**: `ObjectPool`-backed emitters (`firefly`, `rain`, `dust`, `burst`) strictly capped by `quality.maxParticles`.
- **`FogSystem`**: Orchestrates `AtmosphericFogFilter` and `ColorGradingFilter` according to active `QualitySettings`.
- **`AudioManager`**: Wraps **Howler.js** channels (`bgm`, `ambient`, `sfx`), crossfades, and mute toggles, paired with a Web Audio API procedural synthesizer fallback so SFX and ambient soundscapes play offline.
- **`SaveManager` & `SettingsManager`**: Versioned **IndexedDB** save slots (with automatic in-memory fallback for Vitest) and JSON settings import/export.

### 6. Removable Developer Tools (`src/debug/`)
All inspector panels (`DebugDashboard`, `SceneInspector`, `AssetBrowser`, `AnimationInspector`, `CollisionVisualizer`) live in `src/debug/` and are gated behind `engine.config.enableDevTools`. Disabling that flag or removing `src/debug/` leaves all gameplay, rendering, and simulation systems intact.

---

## Project Structure

```text
src/
├── core/         # Engine, EngineConfig, EngineLoop, EventBus, SystemRegistry
├── rendering/    # PixiRenderer, HeadlessRenderBackend, RenderLayers, TextureManager, Filters/
├── world/        # World, Scene, SceneManager, CoordinateSystem, DepthSorter, TiledLoader
├── camera/       # Camera, CameraController, CameraEffects
├── entities/     # Entity, EntityManager, components/, systems/
├── animation/    # SpriteAnimation, AnimationStateMachine, AnimationManager
├── effects/      # LightingSystem, ParticleSystem, FogSystem, Shaders/
├── physics/      # PhysicsWorld, PhysicsAdapter, CollisionLayers
├── input/        # InputManager, Keyboard, Pointer
├── assets/       # AssetManager, AssetManifest, TextureAtlas
├── audio/        # AudioManager
├── storage/      # SaveManager (IndexedDB), SettingsManager (JSON)
├── debug/        # DebugDashboard, SceneInspector, AssetBrowser, AnimationInspector, CollisionVisualizer
├── demo/         # ElderwoodScene, SanctumIsoScene, DemoMaps, ProceduralAssets, DemoHud
└── main.ts       # Engine composition & demo bootstrap
docs/media/       # Showcase screenshots, animated GIF, and MP4 walkthrough
tests/            # Vitest automated test suites
```

---

## Getting Started

```bash
npm install
npm run dev         # Start Vite dev server on http://localhost:3000
npm test            # Run Vitest unit & regression tests
npm run typecheck   # Run strict TypeScript check (tsc --noEmit)
npm run build       # Build production bundle into dist/
```

### Demo Controls

| Key / Input | Action |
| :--- | :--- |
| `W A S D` / Arrow Keys | Move character across 2.5D / Isometric plane |
| `Shift` | Sprint |
| `Q` / `F` | Dash |
| `E` / `Space` | Interact / Awaken nearby Rune Shrines |
| `Mouse Wheel` / `+` `-` | Zoom camera in and out |
| `Tab` | Switch between **Elderwood 2.5D** and **Sanctum Isometric** |
| `F3` / `` ` `` | Toggle Engine Inspector & Developer Tools |

---

## Creating a Custom Scene

```ts
import { Scene, SceneContext } from './src/world/Scene';
import { createTransform, createSprite, createDepth } from './src/entities/components';

export class CustomCourtyardScene extends Scene {
  constructor() {
    super({ id: 'courtyard', name: 'Custom Courtyard', projectionMode: 'topdown-25d' });
  }

  protected override async onLoad(ctx: SceneContext): Promise<void> {
    ctx.world.setBounds(2048, 1280);
  }

  protected override async onEnter(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as any;
    const pillar = svc.entities.createEntity('RunicPillar', 'architecture');
    pillar.addComponent(createTransform(640, 480, 0));
    pillar.addComponent(createDepth({ offset: 4, perspectiveScale: true, castShadow: true }));
    pillar.addComponent(createSprite('ruin_pillar'));
  }
}
```

For complete subsystem signatures, see [`ENGINE_API.md`](./ENGINE_API.md).
