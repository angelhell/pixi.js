# PIXI FORGE — Modular 2.5D Game Studio & PixiJS 8 Engine

**Build, light, animate, and play-test 2.5D and isometric worlds inside a unified desktop-class web studio — powered by a clean, reusable PixiJS 8 engine.**

PIXI FORGE pairs a **dark-graphite visual game editor** (Scene Hierarchy, interactive Move/Rotate/Scale Gizmos, Tile Brush, Property Inspector, Asset Browser, `AnimatedSprite` Timeline, and GLSL Lighting/Fog Studio) with a **strictly decoupled runtime and engine architecture** (`ENGINE` · `EDITOR` · `RUNTIME`) built on **PixiJS v8**, **TypeScript**, **Matter.js**, **GSAP**, **Howler.js**, **IndexedDB**, and **Vitest**.

---

## See What PIXI FORGE Can Do (Video Showcase)

![PIXI FORGE 14-Second Studio & Engine Showcase](./docs/media/pixi_forge_showcase.gif)

- **Full HD Video Walkthrough:** [`docs/media/pixi_forge_showcase.mp4`](./docs/media/pixi_forge_showcase.mp4) *(1280×720 H.264 — Move/Rotate gizmos, dynamic radial point lighting, `AnimatedSprite` keyframe timeline, Top-Down 2.5D ↔ 2:1 Isometric projection switching, GLSL atmospheric fog, and isolated `F5` Play Mode)*

<details>
<summary>Play embedded MP4 video (GitHub / Markdown preview)</summary>

<video src="./docs/media/pixi_forge_showcase.mp4" controls muted playsinline width="100%"></video>

</details>

---

## Why PIXI FORGE?

Most browser game demos bolt debug overlays onto a single hardcoded level. PIXI FORGE is engineered like a real game development studio and reusable runtime:

1. **Zero-Friction Mode Separation (`Editor` ↔ `Play Mode`)**: Author scenes in a full multi-pane IDE, then press **`F5`** to snapshot the scene and launch a clean, isolated Play Mode runtime with Matter.js physics, player movement, shrine interactions, and Howler.js audio. Press **`Stop / F5`** to tear down runtime state and restore the exact editor snapshot with zero leaked state.
2. **Dual 2.5D Projections Out of the Box**: Switch seamlessly between **Top-Down 2.5D** (Y+Z elevation sorting + subtle perspective scaling) and **2:1 Isometric** (`worldToIso` / `isoToWorld` diamond projection) using the same ECS components and tile pipeline.
3. **Engine-First Architecture**: Gameplay logic, ECS simulation, coordinate math, and serialization live independently of editor UI (`src/editor/`) and even run headlessly in Node/Vitest via `HeadlessRenderBackend`.

---

## Studio & Runtime Tour

### 1. Visual 2.5D Workspace & Gizmo Editing
Edit **Moonstone Sanctuary (2.5D)** with folder-organized `Scene Hierarchy`, snap-to-grid **Move (`W`) / Rotate (`E`) / Scale (`R`) / Tile Brush (`T`)** gizmos, live coordinate readouts, Undo/Redo command history (`Ctrl+Z` / `Ctrl+Y`), and drag-and-drop entity spawning from the `Assets` dock.

![PIXI FORGE Editor Workspace](./docs/media/pixi_forge_editor.jpg)

### 2. Instant 2:1 Isometric Projection, Lighting & GLSL Fog
Switch to **Citadel Terrace (Iso)** to inspect extruded 2:1 isometric terrain, directional sun/moon shafts, dynamic flickering point lights, `ColorGradingFilter` (`twilight`, `golden`, `storm`, `clear`), `AtmosphericFogFilter` (custom GLSL shader), and object-pooled fireflies, dust, and rain.

![PIXI FORGE Isometric & Lighting Studio](./docs/media/pixi_forge_iso.jpg)

### 3. Isolated Play Mode Runtime (`F5`)
Hit **Play (`F5`)** to run the active scene in a borderless viewport with Matter.js collision resolution, stamina-free sprint & dash, proximity shrine awakening (`[E]` / `Space`), cyan particle bursts, trauma-based camera shake, and minimal Pause / Restart / Mute / Stop controls.

![PIXI FORGE Isolated Play Mode](./docs/media/pixi_forge_play.jpg)

---

## Key Capabilities

| Pillar | What's Built & Working |
| :--- | :--- |
| **Desktop IDE Shell (`src/editor/`)** | Resizable/collapsible left `SceneHierarchy`, right `Inspector`, center `Viewport`, and 6-tab bottom dock (`Assets`, `Animation`, `Lighting & Fog`, `Console`, `Diagnostics & Depth`, `Scene Info`) |
| **Scene Manipulation** | Select (`Q`), Move (`W`), Rotate (`E`), Scale (`R`), Tile Brush (`T`), Grid (`G`) & Snap toggles, Duplicate (`Ctrl+D`), Delete (`Del`), Lock/Visibility toggles, and `CommandHistory` Undo/Redo |
| **Asset & Animation Tools** | Live `AssetBrowser` with texture/atlas search & drag-drop spawn; `AnimationEditor` with live `AnimatedSprite` preview, FPS/loop controls, frame timeline, and frame-event markers (`footstep`, `chime`) |
| **Lighting & Atmosphere Studio** | Real-time `LightingEditor` controlling ambient tint/alpha, directional light angle/color/intensity, contact shadow opacity/length, light falloff, GLSL fog density, color grading, and weather emitters |
| **Diagnostics & Depth Inspector** | Live FPS / frame-time / VRAM / draw-call / body telemetry, quality preset selector (`low`, `medium`, `high`), collider wireframe & depth-sort visualizers, and clickable back-to-front `zIndex` list |
| **2.5D Engine Core (`src/core/`, `world/`, `entities/`)** | Fixed `60Hz` accumulator `EngineLoop`, `EventBus`, priority `SystemRegistry`, 12 ordered `RenderLayers`, deterministic `DepthSorter`, `CameraController` + trauma shake, and `EntityManager` ECS |
| **Persistence & Interop (`src/storage/`, `world/`)** | Multi-project **IndexedDB** workspace storage (`ProjectStore` + in-memory test fallback), `ForgeProject` JSON export/import, and **Tiled JSON** (`orthogonal` & `isometric`) import/export via `TiledLoader` |

---

## System Architecture

PIXI FORGE enforces a strict three-layer boundary so reusable game systems never depend on editor UI:

```text
+-----------------------------------------------------------------------------+
|                        PIXI FORGE STUDIO (src/editor/)                      |
|  EditorShell · Toolbar · SceneHierarchy · Viewport Gizmos · Inspector       |
|  AssetBrowser · AnimationEditor · LightingEditor · Diagnostics · Console    |
+--------------------------------------+--------------------------------------+
                                       |  Serializes / Snapshots (ForgeProject)
                                       v
+-----------------------------------------------------------------------------+
|                      ISOLATED RUNTIME (src/runtime/)                        |
|  PlayController (Play / Pause / Restart / Stop + Snapshot Restore)          |
|  RuntimeScene (Entity/Tile Hydration) · RuntimeInput · RuntimeRenderer HUD  |
+--------------------------------------+--------------------------------------+
                                       |  Drives & Queries
                                       v
+-----------------------------------------------------------------------------+
|                     REUSABLE 2.5D ENGINE (src/core/ + subsystems)           |
|  EngineLoop (Fixed 60Hz) · EventBus · PixiRenderer / HeadlessRenderBackend  |
|  World & CoordinateSystem (2.5D / Iso 2:1) · DepthSorter · CameraController |
|  ECS Systems (Movement, PhysicsSync, Animation, Interaction, RenderSync)    |
|  Matter.js Physics · Lighting & GLSL Fog · ParticlePool · Howler Audio      |
+-----------------------------------------------------------------------------+
```

### Render Layer Pipeline (`src/rendering/RenderLayers.ts`)
1. `skybox` → `parallaxFar` → `parallaxMid`
2. `ground` → `decals` → `shadows`
3. `world25D` *(dynamically Y-sorted every frame via `DepthSorter`)*
4. `foreground` → `lighting` *(additive radial lights + optional bloom)* → `weather`
5. `screenFX` *(GLSL fog & color grading)* → `debugOverlay`

---

## Project Structure

```text
src/
├── core/         # Engine, EngineConfig, EngineLoop, EventBus, SystemRegistry
├── rendering/    # PixiRenderer, HeadlessRenderBackend, RenderLayers, TextureManager, Filters/
├── world/        # World, Scene, SceneManager, CoordinateSystem, DepthSorter, TiledLoader, SceneSerializer
├── camera/       # Camera, CameraController, CameraEffects
├── entities/     # Entity, EntityManager, components/, systems/
├── animation/    # SpriteAnimation, AnimationStateMachine, AnimationManager
├── effects/      # LightingSystem, ParticleSystem, FogSystem, Shaders/
├── physics/      # PhysicsWorld (Matter.js), PhysicsAdapter, CollisionLayers
├── input/        # InputManager, Keyboard, Pointer
├── assets/       # AssetManager, AssetManifest, TextureAtlas
├── audio/        # AudioManager (Howler.js + procedural Web Audio synth fallback)
├── storage/      # ProjectStore (IndexedDB), SaveManager, SettingsManager
├── runtime/      # PlayController, RuntimeScene, RuntimeInput, RuntimeRenderer
├── editor/       # EditorShell, EditorStore, CommandHistory, Toolbar, Viewport, Inspector,
│                 # SceneHierarchy, AssetBrowser, AnimationEditor, LightingEditor, DebugTools, Modals
├── demo/         # DefaultProject (Moonstone Sanctuary & Citadel Terrace), ProceduralAssets
└── main.ts       # Studio & engine bootstrap
docs/media/       # PIXI FORGE showcase video, animated GIF, and studio screenshots
tests/            # Vitest suites (engine, world/depth, ECS/physics/tiled, editor/runtime)
```

---

## Getting Started

```bash
npm install
npm run dev         # Launch PIXI FORGE Studio on http://localhost:3000
npm test            # Run Vitest unit & integration suites
npm run typecheck   # Strict TypeScript verification (tsc --noEmit)
npm run build       # Production Vite bundle in dist/
```

### Keyboard Shortcuts

| Mode | Shortcut | Action |
| :--- | :--- | :--- |
| **Global** | `F5` | Toggle **Play Mode** (snapshot scene & launch fullscreen runtime / restore on Stop) |
| **Editor** | `Q` `W` `E` `R` `T` | Switch tool: **Select**, **Move**, **Rotate**, **Scale**, **Tile Brush** |
| **Editor** | `G` | Toggle viewport grid overlay |
| **Editor** | `Ctrl+Z` / `Ctrl+Y` | Undo / Redo transform, property, or scene edits |
| **Editor** | `Ctrl+S` | Save project to IndexedDB |
| **Editor** | `Ctrl+D` / `Del` | Duplicate / Delete selected entity |
| **Editor** | `Space + Drag` / `Middle Drag` / `Wheel` | Pan & zoom viewport camera |
| **Play Mode** | `WASD` / Arrows · `Shift` · `Q`/`F` | Move · Sprint · Dash |
| **Play Mode** | `E` / `Space` · `Esc` | Awaken nearby Rune Shrine · Pause / Resume |

---

## Authoring Scenes Programmatically

Every editor project compiles down to portable `ForgeProject` / `SerializedScene` JSON, and you can also author or spawn entities directly through the engine API:

```ts
import { hydrateEntity } from './src/world/SceneSerializer';

const lantern = hydrateEntity(entities, {
  id: 42,
  name: 'SanctumLantern',
  tag: 'light',
  folder: 'Lighting',
  parentId: null,
  active: true,
  visible: true,
  locked: false,
  transform: { x: 840, y: 520, z: 0, scaleX: 1, scaleY: 1, rotation: 0 },
  depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 },
  sprite: { textureKey: 'lantern_post', layer: 'world25D', anchorX: 0.5, anchorY: 0.92, tint: 0xffffff, alpha: 1, flipX: false },
  lightEmitter: { lightId: 'lantern_42', color: 0xf59e0b, radius: 240, intensity: 0.8, offsetY: -76, flickerSpeed: 7.5, flickerAmount: 0.14, enabled: true },
});
```

---

## Technical Documentation

- [`ENGINE_ARCHITECTURE.md`](./ENGINE_ARCHITECTURE.md) — Core loop, render pipeline, and subsystem contracts
- [`ENGINE_API.md`](./ENGINE_API.md) — Public TypeScript interfaces and component schemas
- [`RECONSTRUCTION_AUDIT.md`](./RECONSTRUCTION_AUDIT.md) — PIXI FORGE studio & runtime separation audit
- [`SOURCE_ANALYSIS.md`](./SOURCE_ANALYSIS.md) & [`MIGRATION_PLAN.md`](./MIGRATION_PLAN.md) — Legacy PixiJS v2.2.7 migration background
