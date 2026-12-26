import { AnimationStateMachine } from '../animation/AnimationStateMachine';
import { SpriteAnimationPlayer } from '../animation/SpriteAnimation';
import { AssetManager } from '../assets/AssetManager';
import { ProjectionMode } from '../core/EngineConfig';
import { CollisionLayerName } from '../physics/CollisionLayers';
import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { RenderLayerId } from '../rendering/RenderLayers';
import { QuestLogState } from '../runtime/QuestSystem';
import {
  AnimationComponent,
  BehaviorTreeComposite,
  cloneDialogueTree,
  ColliderComponent,
  CombatFaction,
  CombatStatsComponent,
  createCollider,
  createCombat,
  createDepth,
  createDoor,
  createInteraction,
  createItemPickup,
  createLightEmitter,
  createMovement,
  createNpcAgent,
  createParticleEmitter,
  createSprite,
  createTransform,
  createTriggerVolume,
  DepthComponent,
  DoorAnimationStyle,
  DoorComponent,
  InteractionComponent,
  InventoryEquipSlot,
  InventoryItemCategory,
  ItemPickupComponent,
  LightEmitterComponent,
  MovementComponent,
  NpcAgentComponent,
  NpcBehaviorMode,
  NpcBehaviorNode,
  NpcDialogueLine,
  NpcDialogueTree,
  NpcInteractAction,
  NpcRole,
  NpcRouteMode,
  NpcWaypoint,
  ParticleEmitterComponent,
  ParticleEmitterPreset,
  SpriteComponent,
  TransformComponent,
  TriggerAction,
  TriggerMode,
  TriggerVolumeComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';

export interface SerializedTransform {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export interface SerializedDepth {
  offset: number;
  layerBias: number;
  perspectiveScale: boolean;
  castShadow: boolean;
  shadowRadiusX: number;
  shadowRadiusY: number;
}

export interface SerializedSprite {
  textureKey: string;
  layer: RenderLayerId;
  anchorX: number;
  anchorY: number;
  tint: number;
  alpha: number;
  flipX: boolean;
  glowColor?: number;
  glowIntensity?: number;
}

export interface SerializedCollider {
  bodyId: string;
  shape: 'rect' | 'circle';
  width: number;
  height: number;
  radius: number;
  offsetX: number;
  offsetY: number;
  isStatic: boolean;
  isSensor: boolean;
  layer: CollisionLayerName;
}

export interface SerializedLightEmitter {
  lightId: string;
  color: number;
  radius: number;
  intensity: number;
  offsetY: number;
  flickerSpeed: number;
  flickerAmount: number;
  falloff?: number;
  enabled: boolean;
}

export interface SerializedParticleEmitter {
  emitterId: string;
  preset: ParticleEmitterPreset;
  enabled: boolean;
  color: number;
  secondaryColor: number;
  rate: number;
  life: number;
  speed: number;
  spread: number;
  direction: number;
  gravity: number;
  radius: number;
  size: number;
  alpha: number;
  offsetX: number;
  offsetY: number;
  blendMode: 'add' | 'normal';
}

export interface SerializedMovement {
  walkSpeed: number;
  runSpeed: number;
  dashSpeed: number;
  facing: 'left' | 'right';
  isPlayerControlled: boolean;
}

export interface SerializedInteraction {
  prompt: string;
  radius: number;
  action: string;
  activated: boolean;
  cooldown: number;
}

export interface SerializedAnimation {
  atlasId: string;
  defaultClip: string;
  fpsMap?: Record<string, number>;
}

export interface SerializedTriggerVolume {
  triggerId: string;
  enabled: boolean;
  shape: 'rect' | 'circle';
  width: number;
  height: number;
  radius: number;
  offsetX: number;
  offsetY: number;
  mode: TriggerMode;
  action: TriggerAction;
  targetEntityId: number | null;
  once: boolean;
  cooldown: number;
  prompt: string;
  color: number;
  portalTargetX?: number;
  portalTargetY?: number;
  portalUseEntityTarget?: boolean;
  portalOffsetX?: number;
  portalOffsetY?: number;
}

export interface SerializedDoor {
  doorId: string;
  open: boolean;
  locked: boolean;
  closedTextureKey: string;
  openTextureKey: string;
  openSound: string;
  animationStyle: DoorAnimationStyle;
  openOffsetZ: number;
  speed: number;
}

export interface SerializedItemPickup {
  itemId: string;
  name: string;
  category: InventoryItemCategory;
  iconKey: string;
  quantity: number;
  description: string;
  color: number;
  radius: number;
  autoPickup: boolean;
  collected?: boolean;
  healAmount?: number;
  attackBonus?: number;
}

export interface SerializedInventoryItem {
  id: string;
  name: string;
  category: InventoryItemCategory;
  iconKey: string;
  quantity: number;
  description: string;
  color: number;
  healAmount?: number;
  attackBonus?: number;
}

export interface SerializedInventoryState {
  items: SerializedInventoryItem[];
  equipped: Record<InventoryEquipSlot, string | null>;
}

export interface SerializedCombatStats {
  enabled: boolean;
  faction: CombatFaction;
  maxHp: number;
  hp: number;
  attackDamage: number;
  attackRange: number;
  attackCooldown: number;
  knockback: number;
  respawnDelay: number;
}

export interface SerializedNpcAgent {
  agentId: string;
  displayName: string;
  role: NpcRole;
  behavior: NpcBehaviorMode;
  enabled: boolean;
  moveSpeed: number;
  aggroRadius: number;
  attackRadius: number;
  interactRadius: number;
  routeMode: NpcRouteMode;
  waypoints: NpcWaypoint[];
  treeRootType?: BehaviorTreeComposite;
  behaviorTree?: NpcBehaviorNode[];
  dialoguePrompt: string;
  dialogueLines: NpcDialogueLine[];
  dialogueTree?: NpcDialogueTree;
  onInteractAction: NpcInteractAction;
  interactTargetEntityId?: number | null;
  interactItemId?: string;
  interactItemName?: string;
  interactOnce?: boolean;
  accentColor: number;
}

export interface SerializedEntity {
  id: number;
  name: string;
  tag: string;
  folder: string;
  parentId: number | null;
  active: boolean;
  visible: boolean;
  locked: boolean;
  transform?: SerializedTransform;
  depth?: SerializedDepth;
  sprite?: SerializedSprite;
  collider?: SerializedCollider;
  lightEmitter?: SerializedLightEmitter;
  particleEmitter?: SerializedParticleEmitter;
  triggerVolume?: SerializedTriggerVolume;
  door?: SerializedDoor;
  itemPickup?: SerializedItemPickup;
  npcAgent?: SerializedNpcAgent;
  combat?: SerializedCombatStats;
  movement?: SerializedMovement;
  interaction?: SerializedInteraction;
  animation?: SerializedAnimation;
}

export interface SerializedTileLayer {
  name: string;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  data: number[];
  palette: Record<number, string>;
}

export interface SerializedSceneLighting {
  enabled: boolean;
  ambientColor: number;
  ambientAlpha: number;
  directionalAngle: number;
  directionalColor: number;
  directionalIntensity: number;
  shadowOpacity: number;
  shadowLength: number;
  shadowSoftness?: number;
  lightFalloff: number;
  fogEnabled: boolean;
  fogDensity: number;
  bloomEnabled?: boolean;
  bloomIntensity?: number;
  bloomThreshold?: number;
  bloomRadius?: number;
  gradingPreset: ColorGradePreset;
  firefliesEnabled: boolean;
  dustEnabled: boolean;
  rainEnabled: boolean;
}

export type TimelineProperty = 'x' | 'y' | 'z' | 'rotation' | 'scaleX' | 'scaleY' | 'lightIntensity';

export interface TimelineKeyframe {
  time: number;
  value: number;
}

export interface SceneTimelineTrack {
  entityId: number;
  property: TimelineProperty;
  keyframes: TimelineKeyframe[];
}

export interface SceneTimelineData {
  duration: number;
  loop: boolean;
  tracks: SceneTimelineTrack[];
}

export interface SerializedScene {
  id: string;
  name: string;
  projectionMode: ProjectionMode;
  skyTextureKey: string;
  ambientTrack: string;
  bounds: { width: number; height: number };
  isoConfig: { tileWidth: number; tileHeight: number; originX: number; originY: number };
  camera: {
    x: number;
    y: number;
    zoom: number;
    followPlayer: boolean;
  };
  parallax: {
    farTextureKey?: string;
    farFactorX: number;
    farFactorY: number;
    midTextureKey?: string;
    midFactorX: number;
    midFactorY: number;
  };
  lighting: SerializedSceneLighting;
  tileLayer: SerializedTileLayer;
  layerVisibility: Partial<Record<RenderLayerId, boolean>>;
  entities: SerializedEntity[];
  timeline?: SceneTimelineData;
  inventory?: SerializedInventoryState;
  quests?: QuestLogState;
}

export interface ForgeProject {
  version: string;
  id: string;
  name: string;
  updatedAt: string;
  activeSceneId: string;
  scenes: SerializedScene[];
  customClips?: Record<
    string,
    {
      atlasId: string;
      name: string;
      frames: string[];
      fps: number;
      loop: boolean;
      events?: Record<number, string>;
    }
  >;
}

export function serializeEntity(entity: Entity): SerializedEntity {
  const tr = entity.getComponent<TransformComponent>('transform');
  const depth = entity.getComponent<DepthComponent>('depth');
  const sprite = entity.getComponent<SpriteComponent>('sprite');
  const collider = entity.getComponent<ColliderComponent>('collider');
  const light = entity.getComponent<LightEmitterComponent>('lightEmitter');
  const emitter = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
  const trigger = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
  const door = entity.getComponent<DoorComponent>('door');
  const pickup = entity.getComponent<ItemPickupComponent>('itemPickup');
  const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
  const combat = entity.getComponent<CombatStatsComponent>('combat');
  const move = entity.getComponent<MovementComponent>('movement');
  const interact = entity.getComponent<InteractionComponent>('interaction');
  const anim = entity.getComponent<AnimationComponent>('animation');

  let serializedAnim: SerializedAnimation | undefined;
  if (anim) {
    const fpsMap: Record<string, number> = {};
    for (const clipName of anim.player.listClipNames()) {
      const c = anim.player.getClip(clipName);
      if (c) fpsMap[clipName] = c.fps;
    }
    serializedAnim = {
      atlasId: sprite?.textureKey.split(':')[0] ?? 'hero',
      defaultClip: anim.player.getCurrentClipName() ?? 'idle',
      fpsMap,
    };
  }

  return {
    id: entity.id,
    name: entity.name,
    tag: entity.tag,
    folder: entity.folder,
    parentId: entity.parentId,
    active: entity.active,
    visible: entity.visible,
    locked: entity.locked,
    transform: tr
      ? {
          x: tr.x,
          y: tr.y,
          z: tr.z,
          scaleX: tr.scaleX,
          scaleY: tr.scaleY,
          rotation: tr.rotation,
        }
      : undefined,
    depth: depth
      ? {
          offset: depth.offset,
          layerBias: depth.layerBias,
          perspectiveScale: depth.perspectiveScale,
          castShadow: depth.castShadow,
          shadowRadiusX: depth.shadowRadiusX,
          shadowRadiusY: depth.shadowRadiusY,
        }
      : undefined,
    sprite: sprite
      ? {
          textureKey: sprite.textureKey,
          layer: sprite.layer,
          anchorX: sprite.anchorX,
          anchorY: sprite.anchorY,
          tint: sprite.tint,
          alpha: sprite.alpha,
          flipX: sprite.flipX,
          glowColor: sprite.glowColor,
          glowIntensity: sprite.glowIntensity,
        }
      : undefined,
    collider: collider
      ? {
          bodyId: collider.bodyId,
          shape: collider.shape,
          width: collider.width,
          height: collider.height,
          radius: collider.radius,
          offsetX: collider.offsetX,
          offsetY: collider.offsetY,
          isStatic: collider.isStatic,
          isSensor: collider.isSensor,
          layer: collider.layer,
        }
      : undefined,
    lightEmitter: light
      ? {
          lightId: light.lightId,
          color: light.color,
          radius: light.radius,
          intensity: light.intensity,
          offsetY: light.offsetY,
          flickerSpeed: light.flickerSpeed,
          flickerAmount: light.flickerAmount,
          falloff: light.falloff,
          enabled: light.enabled,
        }
      : undefined,
    particleEmitter: emitter
      ? {
          emitterId: emitter.emitterId,
          preset: emitter.preset,
          enabled: emitter.enabled,
          color: emitter.color,
          secondaryColor: emitter.secondaryColor,
          rate: emitter.rate,
          life: emitter.life,
          speed: emitter.speed,
          spread: emitter.spread,
          direction: emitter.direction,
          gravity: emitter.gravity,
          radius: emitter.radius,
          size: emitter.size,
          alpha: emitter.alpha,
          offsetX: emitter.offsetX,
          offsetY: emitter.offsetY,
          blendMode: emitter.blendMode,
        }
      : undefined,
    triggerVolume: trigger
      ? {
          triggerId: trigger.triggerId,
          enabled: trigger.enabled,
          shape: trigger.shape,
          width: trigger.width,
          height: trigger.height,
          radius: trigger.radius,
          offsetX: trigger.offsetX,
          offsetY: trigger.offsetY,
          mode: trigger.mode,
          action: trigger.action,
          targetEntityId: trigger.targetEntityId,
          once: trigger.once,
          cooldown: trigger.cooldown,
          prompt: trigger.prompt,
          color: trigger.color,
          portalTargetX: trigger.portalTargetX,
          portalTargetY: trigger.portalTargetY,
          portalUseEntityTarget: trigger.portalUseEntityTarget,
          portalOffsetX: trigger.portalOffsetX,
          portalOffsetY: trigger.portalOffsetY,
        }
      : undefined,
    door: door
      ? {
          doorId: door.doorId,
          open: door.open,
          locked: door.locked,
          closedTextureKey: door.closedTextureKey,
          openTextureKey: door.openTextureKey,
          openSound: door.openSound,
          animationStyle: door.animationStyle,
          openOffsetZ: door.openOffsetZ,
          speed: door.speed,
        }
      : undefined,
    itemPickup: pickup
      ? {
          itemId: pickup.itemId,
          name: pickup.name,
          category: pickup.category,
          iconKey: pickup.iconKey,
          quantity: pickup.quantity,
          description: pickup.description,
          color: pickup.color,
          radius: pickup.radius,
          autoPickup: pickup.autoPickup,
          collected: pickup.collected,
          healAmount: pickup.healAmount,
          attackBonus: pickup.attackBonus,
        }
      : undefined,
    npcAgent: npc
      ? {
          agentId: npc.agentId,
          displayName: npc.displayName,
          role: npc.role,
          behavior: npc.behavior,
          enabled: npc.enabled,
          moveSpeed: npc.moveSpeed,
          aggroRadius: npc.aggroRadius,
          attackRadius: npc.attackRadius,
          interactRadius: npc.interactRadius,
          routeMode: npc.routeMode,
          waypoints: npc.waypoints.map((w) => ({ x: w.x, y: w.y, waitTime: w.waitTime })),
          treeRootType: npc.treeRootType,
          behaviorTree: npc.behaviorTree.map((n) => ({
            id: n.id,
            label: n.label,
            enabled: n.enabled,
            condition: n.condition,
            action: n.action,
          })),
          dialoguePrompt: npc.dialoguePrompt,
          dialogueLines: npc.dialogueLines.map((d) => ({ id: d.id, speaker: d.speaker, text: d.text })),
          dialogueTree: cloneDialogueTree(npc.dialogueTree),
          onInteractAction: npc.onInteractAction,
          interactTargetEntityId: npc.interactTargetEntityId,
          interactItemId: npc.interactItemId,
          interactItemName: npc.interactItemName,
          interactOnce: npc.interactOnce,
          accentColor: npc.accentColor,
        }
      : undefined,
    combat: combat
      ? {
          enabled: combat.enabled,
          faction: combat.faction,
          maxHp: combat.maxHp,
          hp: combat.hp,
          attackDamage: combat.attackDamage,
          attackRange: combat.attackRange,
          attackCooldown: combat.attackCooldown,
          knockback: combat.knockback,
          respawnDelay: combat.respawnDelay,
        }
      : undefined,
    movement: move
      ? {
          walkSpeed: move.walkSpeed,
          runSpeed: move.runSpeed,
          dashSpeed: move.dashSpeed,
          facing: move.facing,
          isPlayerControlled: move.isPlayerControlled,
        }
      : undefined,
    interaction: interact
      ? {
          prompt: interact.prompt,
          radius: interact.radius,
          action: interact.action,
          activated: interact.activated,
          cooldown: interact.cooldown,
        }
      : undefined,
    animation: serializedAnim,
  };
}

export function hydrateEntity(
  data: SerializedEntity,
  entities: EntityManager,
  assets?: AssetManager
): Entity {
  const entity = entities.createEntity(data.name, data.tag);
  entity.active = data.active;
  entity.visible = data.visible;
  entity.locked = data.locked;
  entity.parentId = data.parentId;
  entity.folder = data.folder || 'Scene';

  if (data.transform) {
    entity.addComponent(
      createTransform(
        data.transform.x,
        data.transform.y,
        data.transform.z,
        data.transform.scaleX,
        data.transform.scaleY,
        data.transform.rotation
      )
    );
  }
  if (data.depth) {
    entity.addComponent(createDepth(data.depth));
  }
  if (data.sprite) {
    entity.addComponent(createSprite(data.sprite.textureKey, data.sprite));
  }
  if (data.collider) {
    entity.addComponent(
      createCollider({
        ...data.collider,
        bodyId: `${data.collider.bodyId}_${entity.id}`,
      })
    );
  }
  if (data.lightEmitter) {
    entity.addComponent(
      createLightEmitter({
        ...data.lightEmitter,
        lightId: `${data.lightEmitter.lightId}_${entity.id}`,
      })
    );
  }
  if (data.particleEmitter) {
    entity.addComponent(
      createParticleEmitter({
        ...data.particleEmitter,
        emitterId: `${data.particleEmitter.emitterId}_${entity.id}`,
      })
    );
  }
  if (data.triggerVolume) {
    entity.addComponent(
      createTriggerVolume({
        ...data.triggerVolume,
        triggerId: `${data.triggerVolume.triggerId}_${entity.id}`,
      })
    );
  }
  if (data.door) {
    entity.addComponent(
      createDoor({
        ...data.door,
        doorId: `${data.door.doorId}_${entity.id}`,
      })
    );
  }
  if (data.itemPickup) {
    entity.addComponent(createItemPickup(data.itemPickup));
  }
  if (data.npcAgent) {
    entity.addComponent(
      createNpcAgent({
        ...data.npcAgent,
        agentId: `${data.npcAgent.agentId}_${entity.id}`,
      })
    );
  }
  if (data.combat) {
    entity.addComponent(createCombat(data.combat));
  }
  if (data.movement) {
    entity.addComponent(createMovement(data.movement));
  }
  if (data.interaction) {
    entity.addComponent(createInteraction(data.interaction));
  }
  if (data.animation) {
    const atlas = assets?.getAtlas(data.animation.atlasId);
    const player = new SpriteAnimationPlayer();
    if (atlas) {
      for (const clipName of atlas.animations.keys()) {
        player.addClip({
          name: clipName,
          frames: atlas.getAnimationFrames(clipName),
          fps: data.animation.fpsMap?.[clipName] ?? (clipName === 'run' ? 13 : clipName === 'walk' ? 10 : 6),
          loop: clipName !== 'interact',
        });
      }
      player.play(data.animation.defaultClip || 'idle');
    }
    const sm = new AnimationStateMachine('idle');
    sm.defineState({ name: 'idle', clipName: 'idle', speedScale: 1 });
    sm.defineState({ name: 'walk', clipName: 'walk', speedScale: 1 });
    sm.defineState({ name: 'run', clipName: 'run', speedScale: 1.1 });
    sm.defineState({ name: 'dash', clipName: 'dash', speedScale: 1.2 });
    sm.defineState({
      name: 'interact',
      clipName: 'interact',
      speedScale: 1,
      lockedUntilComplete: true,
      minDuration: 0.25,
    });
    const animComp: AnimationComponent = { type: 'animation', player, stateMachine: sm };
    entity.addComponent(animComp);
  }

  return entity;
}

export function cloneScene(scene: SerializedScene): SerializedScene {
  return structuredClone(scene);
}
