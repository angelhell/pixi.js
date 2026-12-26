import { AnimationStateMachine } from '../../animation/AnimationStateMachine';
import { SpriteAnimationPlayer } from '../../animation/SpriteAnimation';
import { RenderLayerId } from '../../rendering/RenderLayers';
import { CollisionLayerName } from '../../physics/CollisionLayers';
import { BaseComponent } from '../Component';

export interface TransformComponent extends BaseComponent {
  readonly type: 'transform';
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export interface DepthComponent extends BaseComponent {
  readonly type: 'depth';
  offset: number;
  layerBias: number;
  perspectiveScale: boolean;
  castShadow: boolean;
  shadowRadiusX: number;
  shadowRadiusY: number;
}

export interface SpriteComponent extends BaseComponent {
  readonly type: 'sprite';
  textureKey: string;
  layer: RenderLayerId;
  anchorX: number;
  anchorY: number;
  tint: number;
  alpha: number;
  flipX: boolean;
  spriteHandleId?: string;
  shadowHandleId?: string;
  glowColor?: number;
  glowIntensity?: number;
}

export interface AnimationComponent extends BaseComponent {
  readonly type: 'animation';
  player: SpriteAnimationPlayer;
  stateMachine: AnimationStateMachine;
}

export interface MovementComponent extends BaseComponent {
  readonly type: 'movement';
  vx: number;
  vy: number;
  vz: number;
  walkSpeed: number;
  runSpeed: number;
  dashSpeed: number;
  dashTimer: number;
  dashCooldown: number;
  facing: 'left' | 'right';
  isPlayerControlled: boolean;
  isRunning: boolean;
  isDashing: boolean;
}

export interface ColliderComponent extends BaseComponent {
  readonly type: 'collider';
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

export interface InteractionComponent extends BaseComponent {
  readonly type: 'interaction';
  prompt: string;
  radius: number;
  action: string;
  activated: boolean;
  cooldown: number;
  lastTriggeredAt: number;
  onInteract?: (actorId: number, targetId: number) => void;
}

export interface LightEmitterComponent extends BaseComponent {
  readonly type: 'lightEmitter';
  lightId: string;
  color: number;
  radius: number;
  intensity: number;
  offsetY: number;
  flickerSpeed: number;
  flickerAmount: number;
  falloff: number;
  enabled: boolean;
}

export type ParticleEmitterPreset = 'embers' | 'smoke' | 'aura' | 'sparks' | 'mist' | 'custom';

export interface ParticleEmitterComponent extends BaseComponent {
  readonly type: 'particleEmitter';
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

export type TriggerMode = 'enter' | 'stay' | 'exit' | 'interact';
export type TriggerAction =
  | 'toggle_door'
  | 'open_door'
  | 'close_door'
  | 'awaken_shrine'
  | 'emit_burst'
  | 'teleport';

export interface TriggerVolumeComponent extends BaseComponent {
  readonly type: 'triggerVolume';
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
  /** Portal destination configuration (used when action === 'teleport') */
  portalTargetX: number;
  portalTargetY: number;
  portalUseEntityTarget: boolean;
  portalOffsetX: number;
  portalOffsetY: number;
  /** Runtime tracking state (not serialized as active trigger) */
  isPlayerInside: boolean;
  triggeredCount: number;
  lastTriggeredAt: number;
}

export type DoorAnimationStyle = 'slide_up' | 'fade' | 'swap';

export interface DoorComponent extends BaseComponent {
  readonly type: 'door';
  doorId: string;
  open: boolean;
  locked: boolean;
  closedTextureKey: string;
  openTextureKey: string;
  openSound: string;
  animationStyle: DoorAnimationStyle;
  openOffsetZ: number;
  speed: number;
  /** Runtime animation state */
  currentProgress: number;
  baseZ: number | null;
  baseAlpha: number | null;
}

export type InventoryItemCategory = 'key' | 'weapon' | 'consumable' | 'relic';
export type InventoryEquipSlot = 'weapon' | 'key' | 'relic';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryItemCategory;
  iconKey: string;
  quantity: number;
  description: string;
  color: number;
}

export interface InventoryState {
  items: InventoryItem[];
  equipped: Record<InventoryEquipSlot, string | null>;
}

export interface ItemPickupComponent extends BaseComponent {
  readonly type: 'itemPickup';
  itemId: string;
  name: string;
  category: InventoryItemCategory;
  iconKey: string;
  quantity: number;
  description: string;
  color: number;
  radius: number;
  autoPickup: boolean;
  collected: boolean;
}

export type ParticlePresetConfig = Omit<ParticleEmitterComponent, 'type' | 'emitterId' | 'preset' | 'enabled' | 'offsetX' | 'offsetY'>;

export const PARTICLE_EMITTER_PRESETS: Record<Exclude<ParticleEmitterPreset, 'custom'>, ParticlePresetConfig> = {
  embers: {
    color: 0xfb923c,
    secondaryColor: 0xfef08a,
    rate: 14,
    life: 1.5,
    speed: 34,
    spread: Math.PI * 0.48,
    direction: -Math.PI * 0.5,
    gravity: -28,
    radius: 14,
    size: 0.36,
    alpha: 0.92,
    blendMode: 'add',
  },
  smoke: {
    color: 0x64748b,
    secondaryColor: 0x1e293b,
    rate: 9,
    life: 2.8,
    speed: 24,
    spread: Math.PI * 0.36,
    direction: -Math.PI * 0.5,
    gravity: -16,
    radius: 12,
    size: 1.05,
    alpha: 0.34,
    blendMode: 'normal',
  },
  aura: {
    color: 0x38bdf8,
    secondaryColor: 0xc4b5fd,
    rate: 16,
    life: 2.1,
    speed: 26,
    spread: Math.PI * 2,
    direction: -Math.PI * 0.5,
    gravity: -12,
    radius: 28,
    size: 0.44,
    alpha: 0.72,
    blendMode: 'add',
  },
  sparks: {
    color: 0xfde047,
    secondaryColor: 0xf97316,
    rate: 24,
    life: 0.65,
    speed: 95,
    spread: Math.PI * 0.72,
    direction: -Math.PI * 0.5,
    gravity: 165,
    radius: 6,
    size: 0.3,
    alpha: 0.96,
    blendMode: 'add',
  },
  mist: {
    color: 0x94a3b8,
    secondaryColor: 0x38bdf8,
    rate: 7,
    life: 3.4,
    speed: 14,
    spread: Math.PI * 1.4,
    direction: 0,
    gravity: -4,
    radius: 44,
    size: 1.35,
    alpha: 0.22,
    blendMode: 'normal',
  },
};

export function createTransform(
  x = 0,
  y = 0,
  z = 0,
  scaleX = 1,
  scaleY = 1,
  rotation = 0
): TransformComponent {
  return { type: 'transform', x, y, z, scaleX, scaleY, rotation };
}

export function createDepth(options?: Partial<Omit<DepthComponent, 'type'>>): DepthComponent {
  return {
    type: 'depth',
    offset: options?.offset ?? 0,
    layerBias: options?.layerBias ?? 0,
    perspectiveScale: options?.perspectiveScale ?? false,
    castShadow: options?.castShadow ?? true,
    shadowRadiusX: options?.shadowRadiusX ?? 20,
    shadowRadiusY: options?.shadowRadiusY ?? 8,
  };
}

export function createSprite(
  textureKey: string,
  options?: Partial<Omit<SpriteComponent, 'type' | 'textureKey'>>
): SpriteComponent {
  return {
    type: 'sprite',
    textureKey,
    layer: options?.layer ?? 'world25D',
    anchorX: options?.anchorX ?? 0.5,
    anchorY: options?.anchorY ?? 0.88,
    tint: options?.tint ?? 0xffffff,
    alpha: options?.alpha ?? 1,
    flipX: options?.flipX ?? false,
    glowColor: options?.glowColor,
    glowIntensity: options?.glowIntensity,
  };
}

export function createMovement(options?: Partial<Omit<MovementComponent, 'type'>>): MovementComponent {
  return {
    type: 'movement',
    vx: 0,
    vy: 0,
    vz: 0,
    walkSpeed: options?.walkSpeed ?? 165,
    runSpeed: options?.runSpeed ?? 275,
    dashSpeed: options?.dashSpeed ?? 520,
    dashTimer: 0,
    dashCooldown: 0,
    facing: options?.facing ?? 'right',
    isPlayerControlled: options?.isPlayerControlled ?? false,
    isRunning: false,
    isDashing: false,
  };
}

export function createCollider(options: Omit<ColliderComponent, 'type'>): ColliderComponent {
  return { type: 'collider', ...options };
}

export function createInteraction(
  options: Pick<InteractionComponent, 'prompt' | 'action'> & Partial<Omit<InteractionComponent, 'type'>>
): InteractionComponent {
  return {
    type: 'interaction',
    prompt: options.prompt,
    action: options.action,
    radius: options.radius ?? 85,
    activated: options.activated ?? false,
    cooldown: options.cooldown ?? 0.4,
    lastTriggeredAt: -10,
    onInteract: options.onInteract,
  };
}

export function createLightEmitter(
  options: Pick<LightEmitterComponent, 'lightId' | 'color' | 'radius' | 'intensity'> &
    Partial<Omit<LightEmitterComponent, 'type'>>
): LightEmitterComponent {
  return {
    type: 'lightEmitter',
    lightId: options.lightId,
    color: options.color,
    radius: options.radius,
    intensity: options.intensity,
    offsetY: options.offsetY ?? -24,
    flickerSpeed: options.flickerSpeed ?? 5,
    flickerAmount: options.flickerAmount ?? 0.14,
    falloff: options.falloff ?? 1.0,
    enabled: options.enabled ?? true,
  };
}

export function createParticleEmitter(
  options: Pick<ParticleEmitterComponent, 'emitterId'> &
    Partial<Omit<ParticleEmitterComponent, 'type' | 'emitterId'>>
): ParticleEmitterComponent {
  const preset = options.preset ?? 'embers';
  const base =
    preset !== 'custom'
      ? PARTICLE_EMITTER_PRESETS[preset]
      : PARTICLE_EMITTER_PRESETS.embers;
  return {
    type: 'particleEmitter',
    emitterId: options.emitterId,
    preset,
    enabled: options.enabled ?? true,
    color: options.color ?? base.color,
    secondaryColor: options.secondaryColor ?? base.secondaryColor,
    rate: options.rate ?? base.rate,
    life: options.life ?? base.life,
    speed: options.speed ?? base.speed,
    spread: options.spread ?? base.spread,
    direction: options.direction ?? base.direction,
    gravity: options.gravity ?? base.gravity,
    radius: options.radius ?? base.radius,
    size: options.size ?? base.size,
    alpha: options.alpha ?? base.alpha,
    offsetX: options.offsetX ?? 0,
    offsetY: options.offsetY ?? -46,
    blendMode: options.blendMode ?? base.blendMode,
  };
}

export function createTriggerVolume(
  options: Pick<TriggerVolumeComponent, 'triggerId'> &
    Partial<Omit<TriggerVolumeComponent, 'type' | 'triggerId'>>
): TriggerVolumeComponent {
  return {
    type: 'triggerVolume',
    triggerId: options.triggerId,
    enabled: options.enabled ?? true,
    shape: options.shape ?? 'rect',
    width: options.width ?? 112,
    height: options.height ?? 72,
    radius: options.radius ?? 56,
    offsetX: options.offsetX ?? 0,
    offsetY: options.offsetY ?? 0,
    mode: options.mode ?? 'enter',
    action: options.action ?? 'toggle_door',
    targetEntityId: options.targetEntityId ?? null,
    once: options.once ?? false,
    cooldown: options.cooldown ?? 0.35,
    prompt: options.prompt ?? 'Activate Trigger [E]',
    color: options.color ?? 0x38bdf8,
    portalTargetX: options.portalTargetX ?? 1056,
    portalTargetY: options.portalTargetY ?? 720,
    portalUseEntityTarget: options.portalUseEntityTarget ?? false,
    portalOffsetX: options.portalOffsetX ?? 0,
    portalOffsetY: options.portalOffsetY ?? 0,
    isPlayerInside: false,
    triggeredCount: 0,
    lastTriggeredAt: -10,
  };
}

export function createDoor(
  options: Pick<DoorComponent, 'doorId'> &
    Partial<Omit<DoorComponent, 'type' | 'doorId'>>
): DoorComponent {
  const open = options.open ?? false;
  return {
    type: 'door',
    doorId: options.doorId,
    open,
    locked: options.locked ?? false,
    closedTextureKey: options.closedTextureKey ?? 'door_closed',
    openTextureKey: options.openTextureKey ?? 'door_open',
    openSound: options.openSound ?? 'shrine_activate',
    animationStyle: options.animationStyle ?? 'slide_up',
    openOffsetZ: options.openOffsetZ ?? 72,
    speed: options.speed ?? 4.5,
    currentProgress: open ? 1 : 0,
    baseZ: null,
    baseAlpha: null,
  };
}

export function createEmptyInventoryState(): InventoryState {
  return {
    items: [],
    equipped: {
      weapon: null,
      key: null,
      relic: null,
    },
  };
}

export function createItemPickup(
  options: Pick<ItemPickupComponent, 'itemId' | 'name'> &
    Partial<Omit<ItemPickupComponent, 'type' | 'itemId' | 'name'>>
): ItemPickupComponent {
  const category = options.category ?? 'relic';
  const defaultIcon =
    category === 'key'
      ? 'item_key_gold'
      : category === 'weapon'
      ? 'item_blade_moon'
      : category === 'consumable'
      ? 'item_potion_elixir'
      : 'item_relic_charm';
  const defaultColor =
    category === 'key'
      ? 0xfbbf24
      : category === 'weapon'
      ? 0x38bdf8
      : category === 'consumable'
      ? 0x34d399
      : 0xc084fc;
  return {
    type: 'itemPickup',
    itemId: options.itemId,
    name: options.name,
    category,
    iconKey: options.iconKey ?? defaultIcon,
    quantity: Math.max(1, Math.floor(options.quantity ?? 1)),
    description: options.description ?? 'A useful item found in the sanctuary.',
    color: options.color ?? defaultColor,
    radius: options.radius ?? 56,
    autoPickup: options.autoPickup ?? true,
    collected: options.collected ?? false,
  };
}
