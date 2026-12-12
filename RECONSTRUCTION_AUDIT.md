# PIXI FORGE — Architecture Audit & Reconstruction Plan

## 1. Existing Repository Audit

### Working Engine Modules (Preserved & Extended)
- **`src/core/`** (`Engine`, `EngineConfig`, `EngineLoop`, `EventBus`, `SystemRegistry`): Clean decoupled lifecycle (`init`, `start`, `pause`, `resume`, `stop`, `shutdown`, `restart`), fixed-timestep simulation + variable render loop, typed event bus, and priority-ordered system registry.
- **`src/rendering/`** (`PixiRenderer`, `HeadlessRenderBackend`, `RenderLayers`, `TextureManager`, `SpriteRenderer`, `AtmosphericFogFilter`, `ColorGradingFilter`, `BloomGlowFilter`): Official PixiJS v8 WebGL2/WebGPU renderer with 12 sorted screen/world layers, texture tracking, and custom GLSL filters.
- **`src/world/`** (`CoordinateSystem`, `DepthSorter`, `WorldLayers`, `TiledLoader`, `Scene`, `SceneManager`, `World`): Dual-projection (`topdown-25d` and 2:1 `isometric`) coordinate projection, deterministic depth sorting (`Y + depthOffset + layerBias`), parallax sync, and Tiled JSON parser/exporter.
- **`src/camera/`** (`Camera`, `CameraController`, `CameraEffects`): Smooth follow, lead offset, bounds clamping, zoom/pan, and trauma-based camera shake.
- **`src/entities/`** (`Entity`, `EntityManager`, `components/*`, `systems/*`): ECS-style entity container with Transform, Depth, Sprite, Animation, Movement, Collider, Interaction, and LightEmitter components plus deterministic update systems.
- **`src/animation/`** (`SpriteAnimationPlayer`, `AnimationStateMachine`, `AnimationManager`): Frame-sequence clip player, transition state machine, and GSAP timeline wrapper.
- **`src/effects/`** (`LightingSystem`, `ParticleSystem`, `FogSystem`): Dynamic additive radial lights with flicker, directional light shafts, ambient tinting, fireflies/dust/rain/burst particles, and atmospheric fog/color grading.
- **`src/physics/`**, **`src/input/`**, **`src/assets/`**, **`src/audio/`**, **`src/storage/`**: Matter.js adapter, unified keyboard/pointer action mapping, asset registry/atlas slicing, Howler + WebAudio synth audio, and IndexedDB/localStorage persistence.

### Architectural Gaps Identified Before Reconstruction
1. **Product Identity & Entry Flow**: `src/main.ts` previously booted straight into a full-screen demo game (`ElderwoodScene`) with a floating `DemoHud` and an optional `DebugDashboard` overlay (`F3`). There was no desktop IDE shell, no Editor vs Play runtime separation, and no scene/project authoring workflow.
2. **Missing Scene Serialization & Project Persistence**: Scenes were hardcoded in `ElderwoodScene.ts` and `SanctumIsoScene.ts` with no unified `SerializedScene` / `ForgeProject` format supporting full component round-trip, undo/redo snapshots, or Play Mode snapshot/restore.
3. **Missing Visual Editor Tooling**: `src/debug/` provided read-only/basic overlays rather than a working Hierarchy Tree (create/rename/duplicate/delete/reparent/lock), interactive Viewport Gizmos (select/move/rotate/scale/drag-drop/tile-paint), live Inspector, Asset Importer, `AnimatedSprite` Frame Timeline Editor, Lighting/Fog Editor, and Console capture.
4. **Visual Craft**: Foreground sprites and terrain tiles in `ProceduralAssets.ts` needed richer painterly shading, foliage clusters, architectural stonework, soft ambient occlusion, and atmospheric lighting contrast.

## 2. Target Architecture (`ENGINE` / `EDITOR` / `RUNTIME`)

```
src/
├── core/, rendering/, world/, camera/, entities/, animation/,
│   effects/, physics/, input/, assets/, audio/, storage/   # Reusable ENGINE
├── world/SceneSerializer.ts                                 # Full Scene <-> JSON serialization
├── storage/ProjectStore.ts                                  # Project & Scene IndexedDB persistence
├── runtime/                                                 # Isolated PLAY MODE Runtime
│   ├── PlayController.ts                                    # Editor snapshot -> Play -> Restore
│   ├── RuntimeScene.ts                                      # SerializedScene loader into World
│   ├── RuntimeInput.ts                                      # Play Mode keyboard/interaction bridge
│   └── RuntimeRenderer.ts                                   # Play Mode overlay & viewport sync
├── editor/                                                  # Desktop IDE Workspace (MODE A)
│   ├── EditorStore.ts                                       # Reactive state + console interceptor
│   ├── CommandHistory.ts                                    # Undo/Redo command stack
│   ├── EditorShell.ts                                       # Split-pane IDE layout & modals
│   ├── Toolbar.ts                                           # Menus, tools, snap, Play/Pause/Stop
│   ├── SceneHierarchy.ts                                    # Searchable drag-drop tree & layers
│   ├── Viewport.ts                                          # Live PixiJS 8 canvas + 2.5D gizmos
│   ├── Inspector.ts                                         # Component & scene/environment editors
│   ├── AssetBrowser.ts                                      # Real file import, preview, drag-place
│   ├── AnimationEditor.ts                                   # AnimatedSprite preview & timeline
│   ├── LightingEditor.ts                                    # Ambient, directional, shadows, fog
│   ├── Console.ts                                           # Live logs, warnings, error filter
│   └── DebugTools.ts                                        # Real-time diagnostics & depth inspector
└── demo/                                                    # Stylized Fantasy Sample Project
    ├── ProceduralAssets.ts                                  # Painterly spritesheets & environment art
    └── DefaultProject.ts                                    # Moonstone Sanctuary + Citadel Terrace
```
