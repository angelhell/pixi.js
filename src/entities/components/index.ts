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
