# Migration Plan: PixiJS v2.2.7 to Pixi 2.5D Engine (PixiJS v8)

## 1. Strategy Overview

Rather than attempting to patch the obsolete ES5 Grunt-concatenated PixiJS v2.2.7 source tree (`src/pixi/`) for Node 22 or build game systems directly atop `PIXI.Stage` and `PIXI.DisplayObjectContainer`, we construct a **modern TypeScript + Vite + PixiJS v8** game engine in modular `src/` subsystems while preserving the existing `examples/` assets and `bin/` artifacts intact.

### Legacy Preservation Policy
- **Preserved**: `examples/` (all sprite sheets, textures, fonts, and reference demos), `bin/`, `src/pixi/` (reference source, excluded from `tsconfig.json`), `LICENSE`.
- **Migrated / Replaced**:
  - `src/pixi/` renderer → `src/rendering/` wrapping PixiJS v8 (`Application`, `Container`, `Sprite`, `AnimatedSprite`, `TilingSprite`, `RenderTexture`, `Filter`, `Assets`).
  - `requestAnimFrame` inline loops → `src/core/EngineLoop.ts` (fixed-step simulation + variable render loop with delta-time clamping).
  - `EventTarget` mixin → strongly typed `src/core/EventBus.ts`.
  - `PIXI.AssetLoader` → `src/assets/AssetManager.ts` built on PixiJS v8 `Assets` + Howler audio + Tiled JSON manifest loading.
  - `box2d.min.js` demo → `src/physics/` (`PhysicsWorld`, `PhysicsAdapter`, `CollisionLayers`) powered by `matter-js`.
  - `PIXI.MovieClip` → `src/animation/` (`SpriteAnimation`, `AnimationStateMachine`, `AnimationManager`) using PixiJS v8 `AnimatedSprite` textures + GSAP tween timelines.
  - `PIXI.InteractionManager` → `src/input/` (`InputManager`, `Keyboard`, `Pointer`) with rebindable action maps, mouse/touch, and Gamepad API polling.

---

## 2. Incompatible Feature Mapping & Alternatives

| Legacy Feature | Why Direct Migration Fails | Compatible Replacement |
|---|---|---|
| `PIXI.CanvasRenderer` fallback | PixiJS v8 focuses on WebGL2 / WebGPU (`autoDetectRenderer` with `preference: 'webgl' \| 'webgpu'`) and removed the old CanvasRenderer display tree. | `Renderer` wraps PixiJS v8 `Application` (`preference: 'webgl'`) with resolution scaling and headless-safe abstraction for unit tests. |
| `PIXI.NormalMapFilter` / v2 GLSL1 shaders | GLSL 100 shaders (`gl_FragColor`, `texture2D`) and `AbstractFilter` uniforms are incompatible with PixiJS v8's `Filter` / `GlProgram` (WebGL2 GLSL 300 es + UniformGroup). | Custom PixiJS v8 `Filter` / `GlProgram` shaders (ambient/color-grading, bloom/glow, atmospheric fog, vignette) + multi-pass `RenderTexture` radial/directional lighting overlay. |
| `PIXI.Spine` (2014 runtime) | Embedded Spine 2.x JSON/Atlas parser targets Pixi v2 `Strip`/`DisplayObjectContainer` internals. | Modular `SpriteAnimation` + `AnimationStateMachine` for frame-based and multi-part rigged sprite animations; Tiled JSON support for scene/map imports. |
| `Grunt` + `Karma` test suite | Fails under Node 22 due to deprecated internal Node APIs. | Vite bundler (`npm run build` / `npm run dev`) + Vitest (`npm test`) + `tsc --noEmit` (`npm run typecheck`). |

---

## 3. Staged Execution Plan

1. **Phase 1 — Source Analysis**: Produce `SOURCE_ANALYSIS.md`, `MIGRATION_PLAN.md`, `ENGINE_ARCHITECTURE.md`.
2. **Phase 2 — Engine Foundation**: Install `pixi.js` (v8), `matter-js`, `gsap`, `howler`, `typescript`, `vite`, `vitest`, `tailwindcss`; configure `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`; implement `src/core/` (`Engine`, `EngineConfig`, `EngineLoop`, `EventBus`, `SystemRegistry`).
3. **Phase 3 — World & Rendering**: Implement `src/rendering/` (`Renderer`, `RenderLayers`, `SpriteRenderer`, `TextureManager`, `Filters/`), `src/world/` (`World`, `Scene`, `SceneManager`, `WorldLayers`, `DepthSorter`, `CoordinateSystem`, `TiledLoader`), and `src/camera/` (`Camera`, `CameraController`, `CameraEffects`).
4. **Phase 4 — Game Systems**: Implement `src/entities/` (ECS `Entity`, `Component`, `EntityManager`, components & systems), `src/animation/`, `src/physics/`, `src/input/`, `src/assets/`, `src/audio/`, and `src/storage/` (IndexedDB + JSON settings/saves).
5. **Phase 5 — Visual Systems**: Implement `src/effects/` (`Lighting`, `Particles` with object pooling, `Fog`, `Shaders`) and quality presets (`low` | `medium` | `high` | `ultra`).
6. **Phase 6 — Developer Tools**: Build modular, toggleable/removable `src/debug/` (`DebugDashboard`, `SceneInspector`, `AssetBrowser`, `AnimationInspector`, `CollisionVisualizer`).
7. **Phase 7 — Demonstration**: Create `src/demo/` featuring a stylized 2.5D Twilight Elderwood Settlement with procedural + generated textures, parallax layers, Y-sorted props/trees/ruins, animated hero, interactive rune shrines/lanterns, firefly/rain particles, dynamic lighting & fog, Matter.js collision, Howler synthesized/procedural audio, and Tiled JSON import/export.
8. **Phase 8 — Validation & Docs**: Write comprehensive Vitest unit tests, run `tsc --noEmit`, `vitest run`, `vite build`, verify live runtime on port 3000, and author `README.md` and `ENGINE_API.md`.
