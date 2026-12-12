import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { RenderLayerId } from '../rendering/RenderLayers';
import {
  createCollider,
  createDepth,
  createLightEmitter,
  createSprite,
  createTransform,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { PlayController } from '../runtime/PlayController';
import { RuntimeScene, RuntimeServices } from '../runtime/RuntimeScene';
import { ProjectStore } from '../storage/ProjectStore';
import {
  cloneScene,
  ForgeProject,
  hydrateEntity,
  SerializedEntity,
  SerializedScene,
  serializeEntity,
} from '../world/SceneSerializer';
import { CommandHistory } from './CommandHistory';
import { ConsoleService } from './Console';

export type EditorTool = 'select' | 'move' | 'rotate' | 'scale' | 'tile';
export type ViewportDisplayMode = 'shaded' | 'wireframe' | 'depth';
export type BottomDockTab = 'assets' | 'animation' | 'lighting' | 'console' | 'diagnostics' | 'scene';
export type EntityTemplateKind = 'sprite' | 'light' | 'shrine' | 'collider' | 'tree' | 'pillar' | 'empty';

export class EditorStore {
  public readonly history = new CommandHistory(120);
  public readonly console = new ConsoleService();
  public readonly projectStore = new ProjectStore();

  private project: ForgeProject;
  private selectedEntityId: number | null = null;
  private tool: EditorTool = 'move';
  private displayMode: ViewportDisplayMode = 'shaded';
  private bottomTab: BottomDockTab = 'assets';
  private gridEnabled = true;
  private snapEnabled = true;
  private gridSize = 32;
  private showColliders = false;
  private showDepthOverlay = false;
  private showOrigin = true;
  private activeTileGid = 2;
  private dirty = false;
  private statusMessage = 'Ready';
  private isolatedLayer: RenderLayerId | null = null;
  private listeners = new Set<() => void>();

  constructor(
    initialProject: ForgeProject,
    public readonly services: RuntimeServices,
    public readonly runtimeScene: RuntimeScene,
    public readonly playController: PlayController
  ) {
    this.project = structuredClone(initialProject);
    this.history.subscribe(() => this.notify());
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  notify(): void {
    for (const cb of this.listeners) cb();
  }

  getProject(): ForgeProject {
    return this.project;
  }

  getActiveSceneMeta(): SerializedScene | undefined {
    return this.project.scenes.find((s) => s.id === this.project.activeSceneId) ?? this.project.scenes[0];
  }

  isDirty(): boolean {
    return this.dirty;
  }

  getStatusMessage(): string {
    return this.statusMessage;
  }

  setStatusMessage(msg: string): void {
    this.statusMessage = msg;
    this.notify();
  }

  getSelectedEntityId(): number | null {
    return this.selectedEntityId;
  }

  getSelectedEntity(): Entity | undefined {
    if (this.selectedEntityId === null) return undefined;
    return this.services.entities.getEntity(this.selectedEntityId);
  }

  selectEntity(id: number | null): void {
    this.selectedEntityId = id;
    this.notify();
  }

  getTool(): EditorTool {
    return this.tool;
  }

  setTool(tool: EditorTool): void {
    this.tool = tool;
    this.notify();
  }

  getDisplayMode(): ViewportDisplayMode {
    return this.displayMode;
  }

  setDisplayMode(mode: ViewportDisplayMode): void {
    this.displayMode = mode;
    this.showColliders = mode === 'wireframe';
    this.showDepthOverlay = mode === 'depth';
    this.notify();
  }

  getBottomTab(): BottomDockTab {
    return this.bottomTab;
  }

  setBottomTab(tab: BottomDockTab): void {
    this.bottomTab = tab;
    this.notify();
  }

  isGridEnabled(): boolean {
    return this.gridEnabled;
  }

  toggleGrid(): void {
    this.gridEnabled = !this.gridEnabled;
    this.notify();
  }

  isSnapEnabled(): boolean {
    return this.snapEnabled;
  }

  toggleSnap(): void {
    this.snapEnabled = !this.snapEnabled;
    this.notify();
  }

  getGridSize(): number {
    return this.gridSize;
  }

  setGridSize(size: number): void {
    this.gridSize = Math.max(8, Math.min(256, size));
    this.notify();
  }

  isCollidersVisible(): boolean {
    return this.showColliders;
  }

  toggleColliders(): void {
    this.showColliders = !this.showColliders;
    this.notify();
  }

  isDepthOverlayVisible(): boolean {
    return this.showDepthOverlay;
  }

  toggleDepthOverlay(): void {
    this.showDepthOverlay = !this.showDepthOverlay;
    this.notify();
  }

  isOriginVisible(): boolean {
    return this.showOrigin;
  }

  toggleOrigin(): void {
    this.showOrigin = !this.showOrigin;
    this.notify();
  }

  getActiveTileGid(): number {
    return this.activeTileGid;
  }

  setActiveTileGid(gid: number): void {
    this.activeTileGid = gid;
    this.notify();
  }

  getIsolatedLayer(): RenderLayerId | null {
    return this.isolatedLayer;
  }

  setIsolatedLayer(layer: RenderLayerId | null): void {
    this.isolatedLayer = layer;
    const toggleable: RenderLayerId[] = ['parallaxFar', 'parallaxMid', 'ground', 'decals', 'shadows', 'world25D', 'foreground', 'lighting'];
    for (const id of toggleable) {
      this.services.renderer.getLayer(id).visible = layer === null || layer === id;
    }
    this.notify();
  }

  syncCurrentSceneIntoProject(): void {
    const exported = this.runtimeScene.exportSnapshot(this.services);
    if (!exported) return;
    const idx = this.project.scenes.findIndex((s) => s.id === exported.id);
    if (idx >= 0) {
      this.project.scenes[idx] = exported;
    }
  }

  loadSceneById(sceneId: string): void {
    if (this.playController.getMode() === 'play') {
      this.playController.stop();
    }
    this.syncCurrentSceneIntoProject();
    const target = this.project.scenes.find((s) => s.id === sceneId);
    if (!target) return;

    this.project.activeSceneId = target.id;
    this.selectedEntityId = null;
    this.history.clear();
    this.runtimeScene.loadScene(target, this.services, { playable: false });
    this.console.push('info', 'Scene', `Loaded "${target.name}" (${target.projectionMode})`);
    this.setStatusMessage(`Active Scene: ${target.name}`);
  }

  createNewScene(name: string, projectionMode: 'topdown-25d' | 'isometric'): void {
    this.syncCurrentSceneIntoProject();
    const id = `scene_${Date.now().toString(36)}`;
    const width = projectionMode === 'isometric' ? 12 : 24;
    const height = projectionMode === 'isometric' ? 12 : 16;
    const tileW = projectionMode === 'isometric' ? 128 : 96;
    const tileH = projectionMode === 'isometric' ? 64 : 96;
    const data = Array.from({ length: width * height }, (_, i) => {
      const r = Math.floor(i / width);
      const c = i % width;
      return r >= 3 && r <= height - 4 && c >= 3 && c <= width - 4 ? 2 : 1;
    });

    const newScene: SerializedScene = {
      id,
      name: name.trim() || 'Untitled Scene',
      projectionMode,
      skyTextureKey: projectionMode === 'isometric' ? 'sky_sanctum' : 'sky_elderwood',
      ambientTrack: projectionMode === 'isometric' ? 'ambient_sanctum' : 'ambient_forest',
      bounds: { width: width * tileW, height: height * tileH },
      isoConfig: { tileWidth: 128, tileHeight: 64, originX: 0, originY: 120 },
      camera: {
        x: projectionMode === 'isometric' ? 0 : (width * tileW) * 0.5,
        y: projectionMode === 'isometric' ? 420 : (height * tileH) * 0.5,
        zoom: 1,
        followPlayer: true,
      },
      parallax: {
        farTextureKey: 'parallax_ridges',
        farFactorX: 0.22,
        farFactorY: 0.14,
        midTextureKey: 'parallax_treeline',
        midFactorX: 0.45,
        midFactorY: 0.25,
      },
      lighting: {
        enabled: true,
        ambientColor: projectionMode === 'isometric' ? 0x160f24 : 0x071022,
        ambientAlpha: 0.28,
        directionalAngle: -0.58,
        directionalColor: projectionMode === 'isometric' ? 0xfbbf24 : 0x7dd3fc,
        directionalIntensity: 0.2,
        shadowOpacity: 0.44,
        shadowLength: 1.0,
        lightFalloff: 1.0,
        fogEnabled: true,
        fogDensity: 0.18,
        gradingPreset: projectionMode === 'isometric' ? 'golden' : 'twilight',
        firefliesEnabled: true,
        dustEnabled: true,
        rainEnabled: false,
      },
      tileLayer: {
        name: 'ground',
        width,
        height,
        tileWidth: tileW,
        tileHeight: tileH,
        data,
        palette:
          projectionMode === 'isometric'
            ? { 1: 'iso_moss', 2: 'iso_stone' }
            : { 1: 'ground_moss', 2: 'ground_cobble' },
      },
      layerVisibility: {},
      entities: [],
    };

    this.project.scenes.push(newScene);
    this.dirty = true;
    this.loadSceneById(id);
  }

  createEntityFromTemplate(
    template: EntityTemplateKind,
    worldX: number,
    worldY: number,
    textureKeyOverride?: string
  ): Entity {
    const snap = (v: number): number => {
      if (!this.snapEnabled) return Math.round(v * 100) / 100;
      if (this.services.world.getProjectionMode() === 'isometric') {
        return Math.round(v * 4) / 4;
      }
      return Math.round(v / this.gridSize) * this.gridSize;
    };

    const x = snap(worldX);
    const y = snap(worldY);
    const uid = Math.floor(Math.random() * 9000 + 1000);
    let createdEntity!: Entity;

    const buildTemplate = (): SerializedEntity => {
      switch (template) {
        case 'light':
          return {
            id: 0,
            name: `Lantern_${uid}`,
            tag: 'light',
            folder: 'Lighting',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 }),
            sprite: createSprite(textureKeyOverride ?? 'lantern_post', { anchorX: 0.5, anchorY: 0.92 }),
            lightEmitter: createLightEmitter({
              lightId: `lantern_${uid}`,
              color: 0xf59e0b,
              radius: 230,
              intensity: 0.8,
              offsetY: -72,
              flickerSpeed: 7,
              flickerAmount: 0.14,
            }),
          };
        case 'shrine':
          return {
            id: 0,
            name: `Shrine_${uid}`,
            tag: 'shrine',
            folder: 'Interactive',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.12, 1.12, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 28, shadowRadiusY: 11 }),
            sprite: createSprite(textureKeyOverride ?? 'shrine_dormant', { anchorX: 0.5, anchorY: 0.88 }),
            lightEmitter: createLightEmitter({
              lightId: `shrine_${uid}`,
              color: 0x38bdf8,
              radius: 150,
              intensity: 0.45,
              offsetY: -54,
            }),
            collider: createCollider({
              bodyId: `shrine_${uid}`,
              shape: 'rect',
              width: 48,
              height: 28,
              radius: 24,
              offsetX: 0,
              offsetY: -8,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            }),
            interaction: {
              prompt: `Awaken Shrine_${uid} [E]`,
              radius: 95,
              action: 'awaken_shrine',
              activated: false,
              cooldown: 0.4,
            },
          };
        case 'tree':
          return {
            id: 0,
            name: `ElderTree_${uid}`,
            tag: 'prop',
            folder: 'Foliage',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.15, 1.15, 0),
            depth: createDepth({ offset: 4, perspectiveScale: true, castShadow: true, shadowRadiusX: 34, shadowRadiusY: 12 }),
            sprite: createSprite(textureKeyOverride ?? 'elder_tree', { anchorX: 0.5, anchorY: 0.92 }),
            collider: createCollider({
              bodyId: `tree_${uid}`,
              shape: 'circle',
              width: 30,
              height: 30,
              radius: 16,
              offsetX: 0,
              offsetY: -8,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            }),
          };
        case 'pillar':
          return {
            id: 0,
            name: `RuinPillar_${uid}`,
            tag: 'architecture',
            folder: 'Architecture',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.1, 1.1, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 24, shadowRadiusY: 9 }),
            sprite: createSprite(textureKeyOverride ?? 'ruin_pillar', { anchorX: 0.5, anchorY: 0.88 }),
            collider: createCollider({
              bodyId: `pillar_${uid}`,
              shape: 'rect',
              width: 40,
              height: 24,
              radius: 20,
              offsetX: 0,
              offsetY: -6,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            }),
          };
        case 'collider':
          return {
            id: 0,
            name: `ColliderZone_${uid}`,
            tag: 'collider',
            folder: 'Physics',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            collider: createCollider({
              bodyId: `zone_${uid}`,
              shape: 'rect',
              width: 64,
              height: 64,
              radius: 32,
              offsetX: 0,
              offsetY: 0,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            }),
          };
        case 'empty':
          return {
            id: 0,
            name: `Node_${uid}`,
            tag: 'node',
            folder: 'Scene',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
          };
        case 'sprite':
        default:
          return {
            id: 0,
            name: `${textureKeyOverride ?? 'Prop'}_${uid}`,
            tag: 'prop',
            folder: 'Props',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 22, shadowRadiusY: 9 }),
            sprite: createSprite(textureKeyOverride ?? 'fern_cluster', { anchorX: 0.5, anchorY: 0.88 }),
          };
      }
    };

    const templateData = buildTemplate();
    let spawnedId: number | null = null;

    this.history.execute({
      label: `Create ${templateData.name}`,
      execute: () => {
        createdEntity = hydrateEntity(templateData, this.services.entities, this.services.assets);
        spawnedId = createdEntity.id;
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
        this.selectedEntityId = spawnedId;
        this.dirty = true;
      },
      undo: () => {
        if (spawnedId !== null) {
          this.services.entities.destroyEntity(spawnedId);
          this.services.physicsSync.syncBodiesFromEntities();
          this.services.renderSync.sync();
          if (this.selectedEntityId === spawnedId) this.selectedEntityId = null;
        }
      },
    });

    this.console.push('info', 'Editor', `Created entity "${templateData.name}"`);
    return createdEntity;
  }

  deleteEntity(id: number): void {
    const existing = this.services.entities.getEntity(id);
    if (!existing) return;
    const snapshot = serializeEntity(existing);
    let currentId = id;

    this.history.execute({
      label: `Delete ${snapshot.name}`,
      execute: () => {
        this.services.entities.destroyEntity(currentId);
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
        if (this.selectedEntityId === currentId) this.selectedEntityId = null;
        this.dirty = true;
      },
      undo: () => {
        const restored = hydrateEntity(snapshot, this.services.entities, this.services.assets);
        currentId = restored.id;
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
        this.selectedEntityId = restored.id;
      },
    });
  }

  duplicateEntity(id: number): void {
    const existing = this.services.entities.getEntity(id);
    if (!existing) return;
    const snap = serializeEntity(existing);
    snap.name = `${snap.name}_Copy`;
    if (snap.transform) {
      snap.transform.x += this.services.world.getProjectionMode() === 'isometric' ? 0.6 : 36;
      snap.transform.y += this.services.world.getProjectionMode() === 'isometric' ? 0.6 : 24;
    }
    let createdId: number | null = null;

    this.history.execute({
      label: `Duplicate ${existing.name}`,
      execute: () => {
        const cloned = hydrateEntity(snap, this.services.entities, this.services.assets);
        createdId = cloned.id;
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
        this.selectedEntityId = createdId;
        this.dirty = true;
      },
      undo: () => {
        if (createdId !== null) {
          this.services.entities.destroyEntity(createdId);
          this.services.physicsSync.syncBodiesFromEntities();
          this.services.renderSync.sync();
          if (this.selectedEntityId === createdId) this.selectedEntityId = null;
        }
      },
    });
  }

  commitEntitySnapshotChange(
    id: number,
    label: string,
    before: SerializedEntity,
    applyMutator: (entity: Entity) => void
  ): void {
    const target = this.services.entities.getEntity(id);
    if (!target) return;
    applyMutator(target);
    const after = serializeEntity(target);

    this.history.execute({
      label,
      execute: () => {
        const e = this.services.entities.getEntity(id);
        if (!e) return;
        this.applySerializedToEntity(e, after);
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
        this.dirty = true;
      },
      undo: () => {
        const e = this.services.entities.getEntity(id);
        if (!e) return;
        this.applySerializedToEntity(e, before);
        this.services.physicsSync.syncBodiesFromEntities();
        this.services.renderSync.sync();
      },
    });
  }

  applySerializedToEntity(entity: Entity, data: SerializedEntity): void {
    entity.name = data.name;
    entity.tag = data.tag;
    entity.folder = data.folder;
    entity.parentId = data.parentId;
    entity.visible = data.visible;
    entity.locked = data.locked;

    const tr = entity.getComponent('transform') as ReturnType<typeof createTransform> | undefined;
    if (tr && data.transform) {
      Object.assign(tr, data.transform);
    }
    const spr = entity.getComponent('sprite') as ReturnType<typeof createSprite> | undefined;
    if (spr && data.sprite) {
      Object.assign(spr, data.sprite);
    }
    const depth = entity.getComponent('depth') as ReturnType<typeof createDepth> | undefined;
    if (depth && data.depth) {
      Object.assign(depth, data.depth);
    }
    const col = entity.getComponent('collider') as ReturnType<typeof createCollider> | undefined;
    if (col && data.collider) {
      const keepBodyId = col.bodyId;
      Object.assign(col, data.collider);
      col.bodyId = keepBodyId;
    }
    const light = entity.getComponent('lightEmitter') as ReturnType<typeof createLightEmitter> | undefined;
    if (light && data.lightEmitter) {
      const keepLightId = light.lightId;
      Object.assign(light, data.lightEmitter);
      light.lightId = keepLightId;
    }
  }

  paintTile(col: number, row: number, gid: number): void {
    const active = this.runtimeScene.getActiveSceneData();
    if (!active) return;
    if (col < 0 || row < 0 || col >= active.tileLayer.width || row >= active.tileLayer.height) return;
    const idx = row * active.tileLayer.width + col;
    const prev = active.tileLayer.data[idx] ?? 1;
    if (prev === gid) return;

    this.history.execute({
      label: `Paint Tile (${col},${row})`,
      execute: () => {
        active.tileLayer.data[idx] = gid;
        this.runtimeScene.rebuildTiles(active, this.services);
        this.dirty = true;
      },
      undo: () => {
        active.tileLayer.data[idx] = prev;
        this.runtimeScene.rebuildTiles(active, this.services);
      },
    });
  }

  updateSceneEnvironment(mutator: (scene: SerializedScene) => void, label = 'Update Environment'): void {
    const current = this.runtimeScene.exportSnapshot(this.services);
    if (!current) return;
    const before = cloneScene(current);
    const after = cloneScene(current);
    mutator(after);

    const applyEnv = (s: SerializedScene): void => {
      const l = s.lighting;
      this.services.lighting.setEnabled(l.enabled);
      this.services.lighting.setAmbient(l.ambientColor, l.ambientAlpha);
      this.services.lighting.setDirectionalLight(l.directionalAngle, l.directionalColor, l.directionalIntensity);
      this.services.lighting.setShadowConfig(l.shadowOpacity, l.shadowLength, l.lightFalloff);
      this.services.renderSync.setShadowStyle(l.shadowOpacity, l.shadowLength);

      this.services.fog.setFogEnabled(l.fogEnabled);
      this.services.fog.setDensity(l.fogDensity);
      this.services.fog.setColorGradePreset(l.gradingPreset as ColorGradePreset);
      this.services.fog.applyQuality(this.services.engine.getQuality());
      this.services.lighting.applyQuality(this.services.engine.getQuality());

      this.services.particles.firefliesEnabled = l.firefliesEnabled;
      this.services.particles.dustEnabled = l.dustEnabled;
      this.services.particles.rainEnabled = l.rainEnabled;

      this.services.world.setProjectionMode(s.projectionMode);
      this.services.world.setBounds(s.bounds.width, s.bounds.height);
      const active = this.runtimeScene.getActiveSceneData();
      if (active) {
        active.lighting = structuredClone(s.lighting);
        active.projectionMode = s.projectionMode;
        active.bounds = { ...s.bounds };
      }
      this.services.renderSync.sync();
      this.dirty = true;
    };

    this.history.execute({
      label,
      execute: () => applyEnv(after),
      undo: () => applyEnv(before),
    });
  }

  async saveProject(): Promise<void> {
    this.syncCurrentSceneIntoProject();
    await this.projectStore.saveProject(this.project);
    this.dirty = false;
    this.console.push('info', 'Project', `Saved "${this.project.name}" to workspace storage`);
    this.setStatusMessage(`Saved at ${new Date().toLocaleTimeString()}`);
  }

  async openProjectById(id: string): Promise<boolean> {
    const loaded = await this.projectStore.loadProject(id);
    if (!loaded) return false;
    this.loadForgeProject(loaded);
    return true;
  }

  loadForgeProject(proj: ForgeProject): void {
    if (this.playController.getMode() === 'play') {
      this.playController.stop();
    }
    this.project = structuredClone(proj);
    this.dirty = false;
    this.loadSceneById(this.project.activeSceneId);
  }

  exportProjectJSON(): string {
    this.syncCurrentSceneIntoProject();
    return JSON.stringify(this.project, null, 2);
  }
}
