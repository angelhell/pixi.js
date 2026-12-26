import { Texture } from 'pixi.js';
import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { RenderLayerId } from '../rendering/RenderLayers';
import {
  AnimationComponent,
  buildDialogueTreeFromLines,
  cloneDialogueTree,
  createCollider,
  createDepth,
  createDoor,
  createItemPickup,
  createLightEmitter,
  createNpcAgent,
  createParticleEmitter,
  createSprite,
  createTransform,
  createTriggerVolume,
  DoorComponent,
  ItemPickupComponent,
  LightEmitterComponent,
  NpcAgentComponent,
  ParticleEmitterComponent,
  SpriteComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { PlayController } from '../runtime/PlayController';
import { RuntimeScene, RuntimeServices } from '../runtime/RuntimeScene';
import { ProjectStore } from '../storage/ProjectStore';
import { SceneSlotManager } from '../storage/SceneSlotManager';
import {
  cloneScene,
  ForgeProject,
  hydrateEntity,
  SceneTimelineData,
  SerializedEntity,
  SerializedScene,
  serializeEntity,
  TimelineProperty,
} from '../world/SceneSerializer';
import { CommandHistory } from './CommandHistory';
import { ConsoleService } from './Console';
import { classifyEntityForSnap, SnapCandidate, snapToGrid } from './GizmoSnap';

export type EditorTool = 'select' | 'move' | 'rotate' | 'scale' | 'tile';
export type ViewportDisplayMode = 'shaded' | 'wireframe' | 'depth';
export type BottomDockTab = 'assets' | 'animation' | 'timeline' | 'lighting' | 'console' | 'diagnostics' | 'scene';
export type EntityTemplateKind =
  | 'sprite'
  | 'light'
  | 'shrine'
  | 'collider'
  | 'tree'
  | 'pillar'
  | 'emitter'
  | 'trigger'
  | 'portal'
  | 'door'
  | 'item'
  | 'npc'
  | 'enemy'
  | 'empty';

export interface MissingAssetRef {
  entityId: number;
  entityName: string;
  textureKey: string;
}

export class EditorStore {
  public readonly history = new CommandHistory(120);
  public readonly console = new ConsoleService();
  public readonly projectStore = new ProjectStore();
  public readonly sceneSlots = new SceneSlotManager();

  private project: ForgeProject;
  private selectedEntityId: number | null = null;
  private tool: EditorTool = 'move';
  private displayMode: ViewportDisplayMode = 'shaded';
  private bottomTab: BottomDockTab = 'assets';
  private gridEnabled = true;
  private snapEnabled = true;
  private alignGuidesEnabled = true;
  private gridSize = 32;
  private showColliders = false;
  private showDepthOverlay = false;
  private showOrigin = true;
  private activeTileGid = 2;
  private dirty = false;
  private statusMessage = 'Ready';
  private isolatedLayer: RenderLayerId | null = null;
  private timelinePlaying = false;
  private timelineTime = 0;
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

  isAlignGuidesEnabled(): boolean {
    return this.alignGuidesEnabled;
  }

  toggleAlignGuides(): void {
    this.alignGuidesEnabled = !this.alignGuidesEnabled;
    this.notify();
  }

  getGridSize(): number {
    return this.gridSize;
  }

  setGridSize(size: number): void {
    this.gridSize = Math.max(8, Math.min(256, size));
    this.notify();
  }

  getSnapCandidatesForEntity(excludeId: number, linkedTargetId?: number | null): SnapCandidate[] {
    const out: SnapCandidate[] = [];
    for (const ent of this.services.entities.getAll()) {
      if (ent.id === excludeId || !ent.visible || !ent.hasComponent('transform')) continue;
      const wt = this.services.entities.getWorldTransform(ent);
      const trg = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
      const flags = classifyEntityForSnap(ent.name, ent.tag, {
        hasDoor: ent.hasComponent('door'),
        hasTrigger: Boolean(trg),
        isPortal: trg?.action === 'teleport',
        isLinked: linkedTargetId !== undefined && linkedTargetId !== null && ent.id === linkedTargetId,
      });
      out.push({
        id: ent.id,
        name: ent.name,
        tag: ent.tag,
        x: wt.x,
        y: wt.y,
        ...flags,
      });
    }
    return out;
  }

  snapEntityToGrid(id: number): boolean {
    const ent = this.services.entities.getEntity(id);
    const tr = ent?.getComponent<TransformComponent>('transform');
    if (!ent || !tr || ent.locked) return false;
    const mode = this.services.world.getProjectionMode();
    const parent = ent.parentId !== null ? this.services.entities.getEntity(ent.parentId) : undefined;
    const parentWt = parent ? this.services.entities.getWorldTransform(parent) : { x: 0, y: 0, z: 0 };
    const nextWorldX = snapToGrid(parentWt.x + tr.x, this.gridSize, mode);
    const nextWorldY = snapToGrid(parentWt.y + tr.y, this.gridSize, mode);
    const nextX = Math.round((nextWorldX - parentWt.x) * 100) / 100;
    const nextY = Math.round((nextWorldY - parentWt.y) * 100) / 100;
    if (nextX === tr.x && nextY === tr.y) {
      this.setStatusMessage(`${ent.name} already snapped to grid`);
      return false;
    }
    const before = serializeEntity(ent);
    this.commitEntitySnapshotChange(ent.id, `Snap ${ent.name} to Grid`, before, (target) => {
      const t = target.getComponent<TransformComponent>('transform');
      if (t) {
        t.x = nextX;
        t.y = nextY;
      }
    });
    this.setStatusMessage(`Snapped ${ent.name} to ${nextWorldX}, ${nextWorldY}`);
    return true;
  }

  snapPortalTargetToGrid(id: number): boolean {
    const ent = this.services.entities.getEntity(id);
    const trg = ent?.getComponent<TriggerVolumeComponent>('triggerVolume');
    if (!ent || !trg || ent.locked || trg.action !== 'teleport' || trg.portalUseEntityTarget) return false;
    const mode = this.services.world.getProjectionMode();
    const nextX = snapToGrid(trg.portalTargetX, this.gridSize, mode);
    const nextY = snapToGrid(trg.portalTargetY, this.gridSize, mode);
    if (nextX === trg.portalTargetX && nextY === trg.portalTargetY) {
      this.setStatusMessage(`${ent.name} destination already snapped`);
      return false;
    }
    const before = serializeEntity(ent);
    this.commitEntitySnapshotChange(ent.id, `Snap ${ent.name} Portal Destination`, before, (target) => {
      const tv = target.getComponent<TriggerVolumeComponent>('triggerVolume');
      if (tv) {
        tv.portalTargetX = nextX;
        tv.portalTargetY = nextY;
      }
    });
    this.setStatusMessage(`Snapped portal destination to ${nextX}, ${nextY}`);
    return true;
  }

  alignEntityToTarget(id: number, targetId: number, axis: 'x' | 'y' | 'both'): boolean {
    const ent = this.services.entities.getEntity(id);
    const target = this.services.entities.getEntity(targetId);
    const tr = ent?.getComponent<TransformComponent>('transform');
    if (!ent || !target || !tr || ent.locked || !target.hasComponent('transform')) return false;
    const targetWt = this.services.entities.getWorldTransform(target);
    const parent = ent.parentId !== null ? this.services.entities.getEntity(ent.parentId) : undefined;
    const parentWt = parent ? this.services.entities.getWorldTransform(parent) : { x: 0, y: 0, z: 0 };
    const nextX = axis === 'x' || axis === 'both' ? Math.round((targetWt.x - parentWt.x) * 100) / 100 : tr.x;
    const nextY = axis === 'y' || axis === 'both' ? Math.round((targetWt.y - parentWt.y) * 100) / 100 : tr.y;
    if (nextX === tr.x && nextY === tr.y) {
      this.setStatusMessage(`${ent.name} already aligned with ${target.name}`);
      return false;
    }
    const before = serializeEntity(ent);
    const axisLabel = axis === 'both' ? 'XY' : axis.toUpperCase();
    this.commitEntitySnapshotChange(ent.id, `Align ${ent.name} ${axisLabel} to ${target.name}`, before, (e) => {
      const t = e.getComponent<TransformComponent>('transform');
      if (t) {
        t.x = nextX;
        t.y = nextY;
      }
    });
    this.setStatusMessage(`Aligned ${ent.name} ${axisLabel} to ${target.name}`);
    return true;
  }

  alignPortalTargetToEntity(id: number, targetId: number, axis: 'x' | 'y' | 'both'): boolean {
    const ent = this.services.entities.getEntity(id);
    const target = this.services.entities.getEntity(targetId);
    const trg = ent?.getComponent<TriggerVolumeComponent>('triggerVolume');
    if (!ent || !target || !trg || ent.locked || !target.hasComponent('transform') || trg.portalUseEntityTarget) {
      return false;
    }
    const targetWt = this.services.entities.getWorldTransform(target);
    const nextX = axis === 'x' || axis === 'both' ? Math.round(targetWt.x * 100) / 100 : trg.portalTargetX;
    const nextY = axis === 'y' || axis === 'both' ? Math.round(targetWt.y * 100) / 100 : trg.portalTargetY;
    if (nextX === trg.portalTargetX && nextY === trg.portalTargetY) return false;
    const before = serializeEntity(ent);
    const axisLabel = axis === 'both' ? 'XY' : axis.toUpperCase();
    this.commitEntitySnapshotChange(
      ent.id,
      `Align ${ent.name} Portal Dest ${axisLabel} to ${target.name}`,
      before,
      (e) => {
        const tv = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (tv) {
          tv.portalTargetX = nextX;
          tv.portalTargetY = nextY;
        }
      }
    );
    this.setStatusMessage(`Aligned portal destination ${axisLabel} to ${target.name}`);
    return true;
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

  focusSelectedEntity(): void {
    const ent = this.getSelectedEntity();
    if (!ent) return;
    const wt = this.services.entities.getWorldTransform(ent);
    const proj = this.services.world.coordinates.project25D(wt.x, wt.y, wt.z);
    this.services.world.camera.setPosition(proj.x, proj.y);
  }

  resetCameraView(): void {
    const meta = this.getActiveSceneMeta();
    const cam = this.services.world.camera;
    cam.setZoom(1);
    if (meta) cam.setPosition(meta.camera.x, meta.camera.y);
  }

  setCameraZoom(zoom: number): void {
    this.services.world.camera.setZoom(Math.max(0.35, Math.min(3.0, zoom)));
  }

  getMissingAssetRefs(): MissingAssetRef[] {
    const missing: MissingAssetRef[] = [];
    const textures = this.services.renderer.textures;
    for (const ent of this.services.entities.getAll()) {
      const spr = ent.getComponent<SpriteComponent>('sprite');
      if (spr && !textures.has(spr.textureKey)) {
        missing.push({ entityId: ent.id, entityName: ent.name, textureKey: spr.textureKey });
      }
    }
    return missing;
  }

  syncCustomClip(
    atlasId: string,
    clip: { name: string; frames: string[]; fps: number; loop: boolean; events?: Record<number, string> }
  ): void {
    if (!this.project.customClips) this.project.customClips = {};
    const key = `${atlasId}:${clip.name}`;
    this.project.customClips[key] = {
      atlasId,
      name: clip.name,
      frames: [...clip.frames],
      fps: clip.fps,
      loop: clip.loop,
      events: clip.events ? { ...clip.events } : {},
    };
    this.dirty = true;
    this.applyProjectCustomClipsToEntities();
    this.notify();
  }

  deleteCustomClip(atlasId: string, clipName: string): void {
    if (!this.project.customClips) return;
    delete this.project.customClips[`${atlasId}:${clipName}`];
    this.dirty = true;
    this.notify();
  }

  applyProjectCustomClipsToEntities(): void {
    const custom = this.project.customClips;
    if (!custom) return;
    const textures = this.services.renderer.textures;
    for (const ent of this.services.entities.getAll()) {
      const anim = ent.getComponent<AnimationComponent>('animation');
      const spr = ent.getComponent<SpriteComponent>('sprite');
      if (!anim) continue;
      const entityAtlasId = spr?.textureKey.split(':')[0] ?? 'hero';
      for (const def of Object.values(custom)) {
        if (def.atlasId !== entityAtlasId) continue;
        const resolvedFrames = def.frames
          .map((fk) => textures.get(fk))
          .filter((t): t is Texture => Boolean(t));
        if (resolvedFrames.length === 0) continue;
        const events = def.events
          ? Object.entries(def.events).map(([frameStr, name]) => ({
              frame: Number(frameStr),
              name,
            }))
          : [];
        anim.player.addClip({
          name: def.name,
          frames: resolvedFrames,
          fps: def.fps,
          loop: def.loop,
          events,
        });
      }
    }
  }

  getTimeline(): { playing: boolean; currentTime: number; data: SceneTimelineData } {
    const active = this.runtimeScene.getActiveSceneData();
    if (active && !active.timeline) {
      active.timeline = { duration: 6, loop: true, tracks: [] };
    }
    return {
      playing: this.timelinePlaying,
      currentTime: this.timelineTime,
      data: active?.timeline ?? { duration: 6, loop: true, tracks: [] },
    };
  }

  setTimelinePlaying(playing: boolean): void {
    this.timelinePlaying = playing;
    this.notify();
  }

  setTimelineTime(time: number): void {
    const tl = this.getTimeline().data;
    this.timelineTime = Math.max(0, Math.min(tl.duration, time));
    this.applyTimelineAtTime(this.timelineTime);
    this.notify();
  }

  setTimelineLoop(loop: boolean): void {
    const tl = this.getTimeline().data;
    tl.loop = loop;
    this.dirty = true;
    this.notify();
  }

  setTimelineDuration(duration: number): void {
    const tl = this.getTimeline().data;
    tl.duration = Math.max(1, Math.min(60, duration));
    if (this.timelineTime > tl.duration) this.timelineTime = tl.duration;
    this.dirty = true;
    this.notify();
  }

  addTimelineKeyframe(entityId: number, property: TimelineProperty, time: number, value: number): void {
    const tl = this.getTimeline().data;
    const roundedT = Math.round(Math.max(0, Math.min(tl.duration, time)) * 20) / 20;
    let track = tl.tracks.find((tr) => tr.entityId === entityId && tr.property === property);
    if (!track) {
      track = { entityId, property, keyframes: [] };
      tl.tracks.push(track);
    }
    const existing = track.keyframes.find((k) => Math.abs(k.time - roundedT) < 0.03);
    if (existing) {
      existing.value = value;
    } else {
      track.keyframes.push({ time: roundedT, value });
      track.keyframes.sort((a, b) => a.time - b.time);
    }
    this.dirty = true;
    this.notify();
  }

  removeTimelineKeyframe(entityId: number, property: TimelineProperty, time: number): void {
    const tl = this.getTimeline().data;
    const track = tl.tracks.find((tr) => tr.entityId === entityId && tr.property === property);
    if (!track) return;
    track.keyframes = track.keyframes.filter((k) => Math.abs(k.time - time) >= 0.03);
    if (track.keyframes.length === 0) {
      tl.tracks = tl.tracks.filter((tr) => tr !== track);
    }
    this.dirty = true;
    this.notify();
  }

  removeTimelineTrack(entityId: number, property: TimelineProperty): void {
    const tl = this.getTimeline().data;
    tl.tracks = tl.tracks.filter((tr) => !(tr.entityId === entityId && tr.property === property));
    this.dirty = true;
    this.notify();
  }

  evaluateTimeline(dt: number): void {
    if (!this.timelinePlaying || this.playController.getMode() === 'play') return;
    const tl = this.getTimeline().data;
    let next = this.timelineTime + dt;
    if (next >= tl.duration) {
      if (tl.loop) {
        next = next % tl.duration;
      } else {
        next = tl.duration;
        this.timelinePlaying = false;
      }
    }
    this.timelineTime = next;
    this.applyTimelineAtTime(next);
  }

  private applyTimelineAtTime(time: number): void {
    const tl = this.getTimeline().data;
    if (tl.tracks.length === 0) return;
    let changed = false;

    for (const track of tl.tracks) {
      if (track.keyframes.length === 0) continue;
      const ent = this.services.entities.getEntity(track.entityId);
      if (!ent) continue;

      const val = sampleTrackValue(track.keyframes, time);
      const tr = ent.getComponent<TransformComponent>('transform');
      const light = ent.getComponent<LightEmitterComponent>('lightEmitter');

      if (track.property === 'x' && tr) tr.x = val;
      else if (track.property === 'y' && tr) tr.y = val;
      else if (track.property === 'z' && tr) tr.z = val;
      else if (track.property === 'rotation' && tr) tr.rotation = val;
      else if (track.property === 'scaleX' && tr) tr.scaleX = val;
      else if (track.property === 'scaleY' && tr) tr.scaleY = val;
      else if (track.property === 'lightIntensity' && light) light.intensity = val;
      changed = true;
    }

    if (changed) {
      this.services.renderSync.sync();
      this.services.physicsSync.syncBodiesFromEntities();
    }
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
    this.timelinePlaying = false;
    this.timelineTime = 0;
    this.syncCurrentSceneIntoProject();
    const target = this.project.scenes.find((s) => s.id === sceneId);
    if (!target) return;

    this.project.activeSceneId = target.id;
    this.selectedEntityId = null;
    this.history.clear();
    this.runtimeScene.loadScene(target, this.services, { playable: false });
    this.applyProjectCustomClipsToEntities();
    this.console.push('info', 'Scene', `Loaded "${target.name}" (${target.projectionMode})`);
    this.setStatusMessage(`Active Scene: ${target.name}`);
  }

  loadSerializedScene(scene: SerializedScene, sourceLabel?: string): void {
    if (this.playController.getMode() === 'play') {
      this.playController.stop();
    }
    this.timelinePlaying = false;
    this.timelineTime = 0;
    this.syncCurrentSceneIntoProject();

    const cloned = cloneScene(scene);
    const existingIdx = this.project.scenes.findIndex((s) => s.id === cloned.id);
    if (existingIdx >= 0) {
      this.project.scenes[existingIdx] = cloned;
    } else {
      this.project.scenes.push(cloned);
    }

    this.project.activeSceneId = cloned.id;
    this.selectedEntityId = null;
    this.history.clear();
    this.dirty = true;
    this.runtimeScene.loadScene(cloned, this.services, { playable: false });
    this.applyProjectCustomClipsToEntities();
    const label = sourceLabel ? `"${sourceLabel}" (${cloned.name})` : `"${cloned.name}"`;
    this.console.push('info', 'SaveSlots', `Loaded scene slot ${label}`);
    this.setStatusMessage(`Loaded slot: ${sourceLabel ?? cloned.name}`);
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
        shadowSoftness: 0.5,
        lightFalloff: 1.0,
        bloomEnabled: true,
        bloomIntensity: 0.72,
        bloomThreshold: 0.52,
        bloomRadius: 4.5,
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
            ? { 1: 'iso_moss', 2: 'iso_stone', 3: 'iso_runic' }
            : { 1: 'ground_moss', 2: 'ground_cobble', 3: 'ground_runic' },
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
            particleEmitter: createParticleEmitter({
              emitterId: `lantern_fx_${uid}`,
              preset: 'embers',
              offsetY: -72,
              rate: 10,
              radius: 10,
            }),
          };
        case 'emitter':
          return {
            id: 0,
            name: `ParticleFX_${uid}`,
            tag: 'fx',
            folder: 'Effects',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            particleEmitter: createParticleEmitter({
              emitterId: `fx_${uid}`,
              preset: 'embers',
              offsetY: 0,
            }),
          };
        case 'trigger':
          return {
            id: 0,
            name: `TriggerZone_${uid}`,
            tag: 'trigger',
            folder: 'Interactive',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            triggerVolume: createTriggerVolume({
              triggerId: `trg_${uid}`,
              shape: 'rect',
              width: 112,
              height: 72,
              mode: 'enter',
              action: 'toggle_door',
              prompt: 'Activate Gate [E]',
              color: 0x38bdf8,
            }),
          };
        case 'portal':
          return {
            id: 0,
            name: `Portal_${uid}`,
            tag: 'portal',
            folder: 'Interactive',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1, 1, 0),
            lightEmitter: createLightEmitter({
              lightId: `portal_glow_${uid}`,
              color: 0xa855f7,
              radius: 145,
              intensity: 0.68,
              offsetY: -14,
              flickerSpeed: 4.5,
              flickerAmount: 0.14,
            }),
            particleEmitter: createParticleEmitter({
              emitterId: `portal_fx_${uid}`,
              preset: 'aura',
              color: 0xa855f7,
              secondaryColor: 0x38bdf8,
              rate: 18,
              radius: 34,
              offsetY: -10,
              blendMode: 'add',
            }),
            triggerVolume: createTriggerVolume({
              triggerId: `prt_${uid}`,
              shape: 'circle',
              radius: 48,
              mode: 'interact',
              action: 'teleport',
              prompt: 'Enter Portal [E]',
              color: 0xa855f7,
              portalTargetX: Math.round(x + 220),
              portalTargetY: Math.round(y),
              portalUseEntityTarget: false,
              portalOffsetX: 0,
              portalOffsetY: 0,
              cooldown: 0.45,
            }),
          };
        case 'door':
          return {
            id: 0,
            name: `SanctumDoor_${uid}`,
            tag: 'door',
            folder: 'Interactive',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.05, 1.05, 0),
            depth: createDepth({ offset: 3, perspectiveScale: true, castShadow: true, shadowRadiusX: 36, shadowRadiusY: 10 }),
            sprite: createSprite(textureKeyOverride ?? 'door_closed', { anchorX: 0.5, anchorY: 0.9 }),
            collider: createCollider({
              bodyId: `door_${uid}`,
              shape: 'rect',
              width: 82,
              height: 26,
              radius: 30,
              offsetX: 0,
              offsetY: -8,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            }),
            lightEmitter: createLightEmitter({
              lightId: `door_rune_${uid}`,
              color: 0xf59e0b,
              radius: 135,
              intensity: 0.42,
              offsetY: -56,
              flickerSpeed: 2.8,
              flickerAmount: 0.08,
            }),
            door: createDoor({
              doorId: `door_${uid}`,
              closedTextureKey: 'door_closed',
              openTextureKey: 'door_open',
              animationStyle: 'slide_up',
              openOffsetZ: 72,
              speed: 4.5,
            }),
          };
        case 'item':
          return {
            id: 0,
            name: `PickupItem_${uid}`,
            tag: 'item',
            folder: 'Interactive',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 0.9, 0.9, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 }),
            sprite: createSprite(textureKeyOverride ?? 'item_key_gold', { anchorX: 0.5, anchorY: 0.72 }),
            lightEmitter: createLightEmitter({
              lightId: `item_glow_${uid}`,
              color: 0xfbbf24,
              radius: 90,
              intensity: 0.48,
              offsetY: -18,
              flickerSpeed: 3.5,
              flickerAmount: 0.14,
            }),
            itemPickup: createItemPickup({
              itemId: `item_${uid}`,
              name: `Sanctum Key`,
              category: 'key',
              iconKey: textureKeyOverride ?? 'item_key_gold',
              quantity: 1,
              description: 'An ornate brass key etched with moonstone runes.',
              color: 0xfbbf24,
              radius: 56,
              autoPickup: true,
            }),
          };
        case 'npc':
          return {
            id: 0,
            name: `NpcGuide_${uid}`,
            tag: 'npc',
            folder: 'Actors',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.08, 1.08, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 16, shadowRadiusY: 6 }),
            sprite: createSprite(textureKeyOverride ?? 'hero:idle_0', {
              anchorX: 0.5,
              anchorY: 0.88,
              tint: 0x7dd3fc,
            }),
            collider: createCollider({
              bodyId: `npc_${uid}`,
              shape: 'circle',
              width: 24,
              height: 24,
              radius: 13,
              offsetX: 0,
              offsetY: -4,
              isStatic: true,
              isSensor: false,
              layer: 'PROP',
            }),
            npcAgent: createNpcAgent({
              agentId: `npc_${uid}`,
              displayName: `Guide_${uid}`,
              role: 'quest_giver',
              behavior: 'patrol',
              waypoints: [
                { x: x - 64, y, waitTime: 1.4 },
                { x: x + 64, y, waitTime: 1.4 },
              ],
              dialogueLines: [
                { id: 'l1', speaker: `Guide_${uid}`, text: 'Welcome to the sanctuary. Drag my waypoint nodes to reshape my route.' },
                { id: 'l2', speaker: `Guide_${uid}`, text: 'Check your Quest Log [Q] to track objectives across doors and portals.' },
              ],
            }),
          };
        case 'enemy':
          return {
            id: 0,
            name: `Warden_${uid}`,
            tag: 'enemy',
            folder: 'Actors',
            parentId: null,
            active: true,
            visible: true,
            locked: false,
            transform: createTransform(x, y, 0, 1.12, 1.12, 0),
            depth: createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 18, shadowRadiusY: 7 }),
            sprite: createSprite(textureKeyOverride ?? 'hero:idle_0', {
              anchorX: 0.5,
              anchorY: 0.88,
              tint: 0xf43f5e,
            }),
            lightEmitter: createLightEmitter({
              lightId: `enemy_glow_${uid}`,
              color: 0xf43f5e,
              radius: 120,
              intensity: 0.42,
              offsetY: -34,
            }),
            npcAgent: createNpcAgent({
              agentId: `enemy_${uid}`,
              displayName: `Warden_${uid}`,
              role: 'enemy',
              behavior: 'patrol',
              moveSpeed: 120,
              aggroRadius: 190,
              attackRadius: 42,
              routeMode: 'loop',
              waypoints: [
                { x: x - 96, y, waitTime: 0.6 },
                { x: x + 96, y, waitTime: 0.6 },
                { x, y: y + 64, waitTime: 0.6 },
              ],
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
            particleEmitter: createParticleEmitter({
              emitterId: `shrine_fx_${uid}`,
              preset: 'aura',
              offsetY: -52,
              rate: 12,
              radius: 24,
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

    const tr = entity.getComponent<TransformComponent>('transform');
    if (tr && data.transform) {
      Object.assign(tr, data.transform);
    }
    const spr = entity.getComponent<SpriteComponent>('sprite');
    if (spr && data.sprite) {
      Object.assign(spr, data.sprite);
    } else if (!spr && data.sprite) {
      entity.addComponent(createSprite(data.sprite.textureKey, data.sprite));
    } else if (spr && !data.sprite) {
      entity.removeComponent('sprite');
    }

    const depth = entity.getComponent<DepthComponent>('depth');
    if (depth && data.depth) {
      Object.assign(depth, data.depth);
    } else if (!depth && data.depth) {
      entity.addComponent(createDepth(data.depth));
    } else if (depth && !data.depth) {
      entity.removeComponent('depth');
    }

    const col = entity.getComponent('collider') as ReturnType<typeof createCollider> | undefined;
    if (col && data.collider) {
      const keepBodyId = col.bodyId;
      Object.assign(col, data.collider);
      col.bodyId = keepBodyId;
    } else if (!col && data.collider) {
      entity.addComponent(createCollider({ ...data.collider, bodyId: `${data.collider.bodyId}_${entity.id}` }));
    } else if (col && !data.collider) {
      entity.removeComponent('collider');
    }

    const light = entity.getComponent<LightEmitterComponent>('lightEmitter');
    if (light && data.lightEmitter) {
      const keepLightId = light.lightId;
      Object.assign(light, data.lightEmitter);
      light.lightId = keepLightId;
    } else if (!light && data.lightEmitter) {
      entity.addComponent(createLightEmitter({ ...data.lightEmitter, lightId: `${data.lightEmitter.lightId}_${entity.id}` }));
    } else if (light && !data.lightEmitter) {
      entity.removeComponent('lightEmitter');
    }

    const emitter = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
    if (emitter && data.particleEmitter) {
      const keepEmitterId = emitter.emitterId;
      Object.assign(emitter, data.particleEmitter);
      emitter.emitterId = keepEmitterId;
    } else if (!emitter && data.particleEmitter) {
      entity.addComponent(
        createParticleEmitter({
          ...data.particleEmitter,
          emitterId: `${data.particleEmitter.emitterId}_${entity.id}`,
        })
      );
    } else if (emitter && !data.particleEmitter) {
      entity.removeComponent('particleEmitter');
    }

    const trigger = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
    if (trigger && data.triggerVolume) {
      const keepTriggerId = trigger.triggerId;
      Object.assign(trigger, data.triggerVolume);
      trigger.triggerId = keepTriggerId;
    } else if (!trigger && data.triggerVolume) {
      entity.addComponent(
        createTriggerVolume({
          ...data.triggerVolume,
          triggerId: `${data.triggerVolume.triggerId}_${entity.id}`,
        })
      );
    } else if (trigger && !data.triggerVolume) {
      entity.removeComponent('triggerVolume');
    }

    const door = entity.getComponent<DoorComponent>('door');
    if (door && data.door) {
      const keepDoorId = door.doorId;
      Object.assign(door, data.door);
      door.doorId = keepDoorId;
      door.currentProgress = door.open ? 1 : 0;
      door.baseZ = null;
      door.baseAlpha = null;
    } else if (!door && data.door) {
      entity.addComponent(
        createDoor({
          ...data.door,
          doorId: `${data.door.doorId}_${entity.id}`,
        })
      );
    } else if (door && !data.door) {
      entity.removeComponent('door');
    }

    const pickup = entity.getComponent<ItemPickupComponent>('itemPickup');
    if (pickup && data.itemPickup) {
      Object.assign(pickup, data.itemPickup);
    } else if (!pickup && data.itemPickup) {
      entity.addComponent(createItemPickup(data.itemPickup));
    } else if (pickup && !data.itemPickup) {
      entity.removeComponent('itemPickup');
    }

    const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
    if (npc && data.npcAgent) {
      const keepAgentId = npc.agentId;
      npc.displayName = data.npcAgent.displayName;
      npc.role = data.npcAgent.role;
      npc.behavior = data.npcAgent.behavior;
      npc.enabled = data.npcAgent.enabled;
      npc.moveSpeed = data.npcAgent.moveSpeed;
      npc.aggroRadius = data.npcAgent.aggroRadius;
      npc.attackRadius = data.npcAgent.attackRadius;
      npc.interactRadius = data.npcAgent.interactRadius;
      npc.routeMode = data.npcAgent.routeMode;
      npc.waypoints = data.npcAgent.waypoints.map((w) => ({ x: w.x, y: w.y, waitTime: w.waitTime }));
      npc.treeRootType = data.npcAgent.treeRootType ?? 'selector';
      if (data.npcAgent.behaviorTree) {
        npc.behaviorTree = data.npcAgent.behaviorTree.map((n) => ({
          id: n.id,
          label: n.label,
          enabled: n.enabled,
          condition: n.condition,
          action: n.action,
        }));
      }
      npc.dialoguePrompt = data.npcAgent.dialoguePrompt;
      npc.dialogueLines = data.npcAgent.dialogueLines.map((d) => ({ id: d.id, speaker: d.speaker, text: d.text }));
      npc.dialogueTree = data.npcAgent.dialogueTree
        ? cloneDialogueTree(data.npcAgent.dialogueTree)
        : buildDialogueTreeFromLines(npc.dialogueLines, npc.displayName);
      npc.onInteractAction = data.npcAgent.onInteractAction;
      npc.interactTargetEntityId = data.npcAgent.interactTargetEntityId ?? null;
      npc.interactItemId = data.npcAgent.interactItemId ?? '';
      npc.interactItemName = data.npcAgent.interactItemName ?? 'Sanctum Token';
      npc.interactOnce = data.npcAgent.interactOnce ?? false;
      npc.accentColor = data.npcAgent.accentColor;
      npc.agentId = keepAgentId;
    } else if (!npc && data.npcAgent) {
      entity.addComponent(
        createNpcAgent({
          ...data.npcAgent,
          agentId: `${data.npcAgent.agentId}_${entity.id}`,
        })
      );
    } else if (npc && !data.npcAgent) {
      entity.removeComponent('npcAgent');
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

  previewSceneEnvironment(mutator: (scene: SerializedScene) => void): void {
    const active = this.runtimeScene.getActiveSceneData();
    if (!active) return;
    mutator(active);
    this.applySceneEnvironmentToServices(active);
  }

  applyAtmospherePreset(preset: ColorGradePreset): void {
    this.updateSceneEnvironment((s) => {
      applyAtmospherePresetToScene(s, preset);
    }, `Atmosphere Preset: ${preset}`);
  }

  private applySceneEnvironmentToServices(s: SerializedScene): void {
    const l = s.lighting;
    this.services.lighting.setEnabled(l.enabled);
    this.services.lighting.setAmbient(l.ambientColor, l.ambientAlpha);
    this.services.lighting.setDirectionalLight(l.directionalAngle, l.directionalColor, l.directionalIntensity);
    this.services.lighting.setShadowConfig(
      l.shadowOpacity,
      l.shadowLength,
      l.lightFalloff,
      l.shadowSoftness ?? 0.5
    );
    this.services.renderSync.setShadowStyle(
      l.shadowOpacity,
      l.shadowLength,
      l.directionalAngle,
      l.shadowSoftness ?? 0.5
    );

    this.services.fog.setFogEnabled(l.fogEnabled);
    this.services.fog.setDensity(l.fogDensity);
    this.services.fog.setColorGradePreset(l.gradingPreset as ColorGradePreset);
    this.services.fog.setBloomEnabled(l.bloomEnabled ?? true);
    this.services.fog.setBloomConfig(l.bloomIntensity ?? 0.72, l.bloomThreshold ?? 0.52, l.bloomRadius ?? 4.5);
    this.services.fog.applyQuality(this.services.engine.getQuality());
    this.services.lighting.applyQuality(this.services.engine.getQuality());

    this.services.particles.firefliesEnabled = l.firefliesEnabled;
    this.services.particles.dustEnabled = l.dustEnabled;
    this.services.particles.rainEnabled = l.rainEnabled;

    this.services.world.setProjectionMode(s.projectionMode);
    this.services.world.setBounds(s.bounds.width, s.bounds.height);

    const active = this.runtimeScene.getActiveSceneData();
    if (active && active !== s) {
      active.lighting = structuredClone(s.lighting);
      active.projectionMode = s.projectionMode;
      active.bounds = { ...s.bounds };
    }
    this.services.renderSync.sync();
  }

  updateSceneEnvironment(
    mutator: (scene: SerializedScene) => void,
    label = 'Update Environment',
    beforeOverride?: SerializedScene
  ): void {
    const current = this.runtimeScene.exportSnapshot(this.services);
    if (!current) return;
    const before = beforeOverride ? cloneScene(beforeOverride) : cloneScene(current);
    const after = cloneScene(current);
    mutator(after);

    const applyEnv = (s: SerializedScene): void => {
      this.applySceneEnvironmentToServices(s);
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

type DepthComponent = NonNullable<ReturnType<typeof createDepth>>;

function sampleTrackValue(keyframes: Array<{ time: number; value: number }>, t: number): number {
  const first = keyframes[0];
  if (!first) return 0;
  if (t <= first.time) return first.value;
  const last = keyframes[keyframes.length - 1]!;
  if (t >= last.time) return last.value;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i]!;
    const b = keyframes[i + 1]!;
    if (t >= a.time && t <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const alpha = (t - a.time) / span;
      return a.value + (b.value - a.value) * alpha;
    }
  }
  return last.value;
}

export function applyAtmospherePresetToScene(s: SerializedScene, preset: ColorGradePreset): void {
  if (preset === 'twilight') {
    s.lighting = {
      ...s.lighting,
      enabled: true,
      ambientColor: 0x071022,
      ambientAlpha: 0.34,
      directionalAngle: -0.62,
      directionalColor: 0x7dd3fc,
      directionalIntensity: 0.18,
      shadowOpacity: 0.44,
      shadowSoftness: 0.55,
      lightFalloff: 1.0,
      bloomEnabled: true,
      bloomIntensity: 0.78,
      bloomThreshold: 0.48,
      bloomRadius: 4.5,
      fogEnabled: true,
      fogDensity: 0.2,
      gradingPreset: 'twilight',
      firefliesEnabled: true,
      dustEnabled: true,
      rainEnabled: false,
    };
  } else if (preset === 'golden') {
    s.lighting = {
      ...s.lighting,
      enabled: true,
      ambientColor: 0x160f24,
      ambientAlpha: 0.22,
      directionalAngle: -0.42,
      directionalColor: 0xfbbf24,
      directionalIntensity: 0.24,
      shadowOpacity: 0.46,
      shadowSoftness: 0.35,
      lightFalloff: 1.15,
      bloomEnabled: true,
      bloomIntensity: 0.68,
      bloomThreshold: 0.54,
      bloomRadius: 4.2,
      fogEnabled: true,
      fogDensity: 0.14,
      gradingPreset: 'golden',
      firefliesEnabled: true,
      dustEnabled: true,
      rainEnabled: false,
    };
  } else if (preset === 'storm') {
    s.lighting = {
      ...s.lighting,
      enabled: true,
      ambientColor: 0x050a14,
      ambientAlpha: 0.46,
      directionalAngle: -0.85,
      directionalColor: 0x60a5fa,
      directionalIntensity: 0.12,
      shadowOpacity: 0.52,
      shadowSoftness: 0.78,
      lightFalloff: 0.85,
      bloomEnabled: true,
      bloomIntensity: 0.55,
      bloomThreshold: 0.60,
      bloomRadius: 5.0,
      fogEnabled: true,
      fogDensity: 0.32,
      gradingPreset: 'storm',
      firefliesEnabled: false,
      dustEnabled: false,
      rainEnabled: true,
    };
  } else if (preset === 'clear') {
    s.lighting = {
      ...s.lighting,
      enabled: true,
      ambientColor: 0x0f172a,
      ambientAlpha: 0.14,
      directionalAngle: -0.35,
      directionalColor: 0xe0f2fe,
      directionalIntensity: 0.26,
      shadowOpacity: 0.34,
      shadowSoftness: 0.25,
      lightFalloff: 1.05,
      bloomEnabled: true,
      bloomIntensity: 0.45,
      bloomThreshold: 0.64,
      bloomRadius: 3.6,
      fogEnabled: false,
      fogDensity: 0.08,
      gradingPreset: 'clear',
      firefliesEnabled: true,
      dustEnabled: true,
      rainEnabled: false,
    };
  }
}
