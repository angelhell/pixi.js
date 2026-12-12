# Engine Architecture: Pixi 2.5D

## 1. Design Principles

1. **Decoupled Simulation & Rendering**: Gameplay state lives in pure TypeScript `Entity` + `Component` data structures updated on a deterministic fixed timestep (`fixedDelta`). `RenderSystem` synchronizes transforms, animations, and depth onto the abstract `IRenderBackend` (`PixiRenderer`).
2. **Replaceable Rendering Backend**: All PixiJS-specific objects (`Container`, `Sprite`, `Texture`, `Filter`) are encapsulated behind `src/rendering/` interfaces (`IRenderBackend`, `IRenderNode`, `RenderLayerId`). Game logic and ECS systems never import `pixi.js` directly unless authoring custom rendering extensions.
3. **Strict Lifecycle & Deterministic Cleanup**: Every subsystem implements `init()`, `update()` / `fixedUpdate()`, and `destroy()`. Engine shutdown and restart cleanly tear down tickers, listeners, audio contexts, physics worlds, GPU textures, and DOM overlays.
4. **Performance-First 2.5D**:
   - Y-based + configurable depth offset sorting with dirty flagging and `sortableChildren` per active depth layer rather than global tree re-sorting.
   - Pre-allocated particle pools (`ParticlePool`) avoiding per-frame GC spikes.
   - Quality presets (`low`, `medium`, `high`, `ultra`) dynamically gating multi-pass lighting, post-processing filters, shadow softness, and particle counts.
   - Offscreen/viewport visibility culling for world sprites.

---

## 2. Subsystem Overview

### A. Core (`src/core/`)
- `EngineConfig.ts`: Typed engine, display, physics, audio, and quality preset definitions (`low | medium | high | ultra`).
- `EventBus.ts`: Typed publish/subscribe event dispatcher (`on`, `once`, `off`, `emit`, `clear`).
- `SystemRegistry.ts`: Priority-ordered system registration (`fixedUpdate`, `update`, `render`, `destroy`) with enable/disable toggles.
- `EngineLoop.ts`: `requestAnimationFrame` driver with accumulator-based fixed timestep (`1/60s` default, spiral-of-death clamped `maxFrameTime`), variable render delta, pause/time-scale support, and frame diagnostics.
- `Engine.ts`: Top-level orchestrator owning subsystems, lifecycle state (`uninitialized | running | paused | stopped`), error boundaries, and clean `restart()` / `shutdown()`.

### B. Rendering (`src/rendering/`)
- `Renderer.ts`: `IRenderBackend` interface + `PixiRenderer` implementation wrapping PixiJS v8 `Application` (`await app.init(...)`), resize handling, DPR management, and live diagnostics (FPS, frame time, sprite count, texture count, estimated draw/render calls).
- `RenderLayers.ts`: Ordered rendering pipeline (`skybox`, `parallaxFar`, `parallaxMid`, `ground`, `decals`, `world25D`, `foreground`, `lighting`, `weather`, `screenFX`, `debugOverlay`).
- `TextureManager.ts`: Reference-tracked texture registry, disposal, and procedural canvas texture helpers.
- `SpriteRenderer.ts`: Pooled/managed sprite handle creation, frame swapping, tint/alpha/anchor/scale sync.
- `Filters/`: Custom PixiJS v8 `Filter` implementations (`ColorGradingFilter`, `AtmosphericFogFilter`, `BloomGlowFilter`).

### C. 2.5D World & Scene (`src/world/`)
- `CoordinateSystem.ts`:
  - Top-down 2.5D oblique projection (`screenY = worldY - elevation * elevationScale`, perspective foreshortening factor).
  - Isometric 2:1 diamond projection (`worldToIso`, `isoToWorld`, tile picking).
  - `worldToScreen()` and `screenToWorld()` accounting for camera position, zoom, rotation, and viewport center.
- `DepthSorter.ts`: Computes sort keys `worldY + depthOffset + layerBias * 1e-4` and orders `world25D` renderables stably without unnecessary allocations.
- `WorldLayers.ts`: Manages parallax scroll factors, perspective scaling by depth band, and foreground/background separation.
- `TiledLoader.ts`: Imports and exports Tiled-compatible JSON maps (`layers`, `tilelayer`, `objectgroup`, `tilesets`, `properties`), instantiating world tiles, depth props, lights, and physics colliders.
- `Scene.ts` & `SceneManager.ts`: Base `Scene` lifecycle (`onLoad`, `onEnter`, `onUpdate`, `onFixedUpdate`, `onExit`, `onUnload`) with animated transitions (`fade`, `crossfade`) via GSAP.
- `World.ts`: Combines `SceneManager`, `WorldLayers`, `DepthSorter`, `CoordinateSystem`, and `TiledLoader`.

### D. Camera (`src/camera/`)
- `Camera.ts`: World position `(x, y)`, zoom, rotation, viewport dimensions, world bounds clamping, and projection helpers.
- `CameraController.ts`: Smooth exponential damping follow (`followTarget`), lead-ahead offset, manual pan/zoom, and parallax layer synchronization.
- `CameraEffects.ts`: Trauma-based damped camera shake, GSAP-powered smooth transitions (`panTo`, `zoomTo`), and focus easing.

### E. Entity Component System (`src/entities/`)
- `Component.ts`: Strongly typed component interfaces (`TransformComponent`, `SpriteComponent`, `AnimationComponent`, `MovementComponent`, `ColliderComponent`, `InteractionComponent`, `LightEmitterComponent`, `DepthComponent`).
- `Entity.ts` & `EntityManager.ts`: Lightweight integer-ID entity registry, O(1) component maps, tag/query indexing (`query('transform', 'movement')`), deferred safe destruction.
- `systems/`: `MovementSystem`, `AnimationSystem`, `PhysicsSyncSystem`, `InteractionSystem`, `RenderSyncSystem`.

### F. Animation (`src/animation/`)
- `SpriteAnimation.ts`: Frame clip definitions, FPS, looping, frame-index event triggers (`onFrame`).
- `AnimationStateMachine.ts`: Declarative state machine (`idle`, `walk`, `run`, `interact`, `dash`, etc.) with transition conditions, blend/crossfade metadata, and state change events.
- `AnimationManager.ts`: Registers clips/state machines across entities and integrates GSAP timelines for tweened property/UI/prop animations.

### G. Effects & Lighting (`src/effects/`)
- `Lighting/`: `LightingSystem` managing ambient tint, directional sun/moon angle & shadow skew, radial point lights (flickering torches/shrines), sprite glow halos, soft ground contact shadows, and optional normal-map-style directional shading.
- `Particles/`: Object-pooled `ParticleSystem` supporting fireflies, rain streaks, dust motes, leaf drift, and interaction bursts.
- `Fog/`: Depth-layered atmospheric haze + animated noise drift and color grading presets (Twilight, Golden Hour, Storm, Clear).

### H. Physics (`src/physics/`)
- `CollisionLayers.ts`: Bitmask categories and collision masks (`DEFAULT`, `PLAYER`, `ENVIRONMENT`, `TRIGGER`, `INTERACTABLE`).
- `PhysicsWorld.ts` & `PhysicsAdapter.ts`: Optional Matter.js wrapper supporting static bodies, dynamic bodies, sensors/trigger zones, velocity/position sync, and debug bounds extraction.

### I. Input, Assets, Audio & Storage
- `src/input/`: `Keyboard`, `Pointer` (mouse + touch), Gamepad polling, `InputManager` with rebindable action bindings (`move_up`, `interact`, `dash`, `toggle_debug`, etc.) and input contexts (`gameplay`, `ui`, `debug`).
- `src/assets/`: `AssetManifest` schema, `AssetManager` supporting PNG/JPG/WebP, JSON sprite sheets, animation metadata, fonts, audio, asset groups, async progress reporting, caching, and unloading.
- `src/audio/`: `AudioManager` using Howler.js + Web Audio synthesized procedural SFX/ambient fallback so sound works reliably offline without external MP3 dependencies; supports music, ambient, SFX channels, group volumes, crossfades, and mute.
- `src/storage/`: `SettingsManager` (engine/display/quality/keybindings JSON import/export) + `SaveManager` (versioned save slots backed by IndexedDB with automatic in-memory fallback for non-browser tests).

### J. Developer Tools (`src/debug/`)
- Strictly modular and tree-shakeable (`VITE_ENABLE_DEVTOOLS !== 'false'` or runtime toggle):
  - `DebugDashboard.ts`: Live FPS, frame time ms, draw call/render stats, sprite count, texture count, heap memory estimate, active scene, camera coordinates, backend name, quality preset selector, and lighting/fog controls.
  - `SceneInspector.ts`: Live hierarchy tree, entity/node selection, transform & depth editing, visibility & layer toggles.
  - `AssetBrowser.ts`: Loaded assets table, live thumbnail previews, dimensions/metadata, group tags, load status.
  - `AnimationInspector.ts`: Active entity clips, state machine state, current frame scrubbing, play/pause/speed controls.
  - `CollisionVisualizer.ts`: Draws live physics colliders, trigger zones, object origins, Y-sort baselines, camera bounds, and world grid onto the `debugOverlay` layer.
