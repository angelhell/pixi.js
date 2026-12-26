import { AudioManager } from '../../audio/AudioManager';
import { ParticleSystem } from '../../effects/Particles/ParticleSystem';
import { InputManager } from '../../input/InputManager';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { Entity } from '../Entity';
import { EntityManager } from '../EntityManager';
import {
  ColliderComponent,
  DoorComponent,
  InteractionComponent,
  LightEmitterComponent,
  MovementComponent,
  SpriteComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../components';

export interface ActiveTriggerPrompt {
  entityId: number;
  prompt: string;
}

export class TriggerSystem {
  private elapsed = 0;
  private activePrompt: ActiveTriggerPrompt | null = null;

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly audio?: AudioManager,
    private readonly particles?: ParticleSystem,
    private readonly onNotify?: (message: string) => void,
    private readonly maxParticles = 320
  ) {}

  getActivePrompt(): ActiveTriggerPrompt | null {
    return this.activePrompt;
  }

  reset(): void {
    this.elapsed = 0;
    this.activePrompt = null;
  }

  update(dt: number, simulateTriggers: boolean): boolean {
    this.elapsed += dt;
    this.activePrompt = null;

    if (simulateTriggers) {
      this.evaluateTriggers();
    }
    return this.updateDoors(dt);
  }

  private evaluateTriggers(): void {
    const player = this.entities
      .query('transform', 'movement')
      .find((e) => Boolean(e.getComponent<MovementComponent>('movement')?.isPlayerControlled));
    if (!player) return;

    const pWt = this.entities.getWorldTransform(player);
    const pProj = this.coordinates.project25D(pWt.x, pWt.y, 0);

    const triggers = this.entities.query('transform', 'triggerVolume');
    for (const ent of triggers) {
      if (!ent.visible) continue;
      const tr = ent.getComponent<TriggerVolumeComponent>('triggerVolume');
      if (!tr || !tr.enabled) continue;

      const tWt = this.entities.getWorldTransform(ent);
      const tProj = this.coordinates.project25D(tWt.x, tWt.y, 0);
      const cx = tProj.x + tr.offsetX;
      const cy = tProj.y + tr.offsetY;

      const inside =
        tr.shape === 'circle'
          ? Math.hypot(pProj.x - cx, pProj.y - cy) <= Math.max(4, tr.radius)
          : Math.abs(pProj.x - cx) <= Math.max(4, tr.width * 0.5) &&
            Math.abs(pProj.y - cy) <= Math.max(4, tr.height * 0.5);

      const wasInside = tr.isPlayerInside;
      tr.isPlayerInside = inside;

      if (tr.mode === 'interact' && inside) {
        if (!tr.once || tr.triggeredCount === 0) {
          this.activePrompt = { entityId: ent.id, prompt: tr.prompt || 'Activate [E]' };
          if (this.input.wasActionJustPressed('interact')) {
            this.tryFireTrigger(ent, tr, cx, cy);
          }
        }
      } else if (tr.mode === 'enter' && inside && !wasInside) {
        this.tryFireTrigger(ent, tr, cx, cy);
      } else if (tr.mode === 'exit' && !inside && wasInside) {
        this.tryFireTrigger(ent, tr, cx, cy);
      } else if (tr.mode === 'stay') {
        if (inside && !wasInside) {
          this.executeAction(ent, tr, cx, cy, 'open_override');
        } else if (!inside && wasInside) {
          this.executeAction(ent, tr, cx, cy, 'close_override');
        }
      }
    }
  }

  private tryFireTrigger(
    ent: Entity,
    tr: TriggerVolumeComponent,
    cx: number,
    cy: number
  ): void {
    if (tr.once && tr.triggeredCount > 0) return;
    if (this.elapsed - tr.lastTriggeredAt < Math.max(0, tr.cooldown)) return;
    tr.lastTriggeredAt = this.elapsed;
    tr.triggeredCount++;
    this.executeAction(ent, tr, cx, cy);
  }

  private executeAction(
    source: Entity,
    tr: TriggerVolumeComponent,
    cx: number,
    cy: number,
    stayOverride?: 'open_override' | 'close_override'
  ): void {
    const target = tr.targetEntityId !== null ? this.entities.getEntity(tr.targetEntityId) : undefined;
    const effectiveAction =
      stayOverride === 'open_override' && (tr.action === 'toggle_door' || tr.action === 'open_door')
        ? 'open_door'
        : stayOverride === 'close_override' && (tr.action === 'toggle_door' || tr.action === 'open_door')
        ? 'close_door'
        : tr.action;

    if (
      effectiveAction === 'open_door' ||
      effectiveAction === 'close_door' ||
      effectiveAction === 'toggle_door'
    ) {
      if (!target) return;
      const door = target.getComponent<DoorComponent>('door');
      if (!door) return;
      if (door.locked) {
        this.onNotify?.(`${target.name} is locked`);
        return;
      }

      const nextOpen =
        effectiveAction === 'open_door'
          ? true
          : effectiveAction === 'close_door'
          ? false
          : !door.open;
      if (door.open === nextOpen) return;

      door.open = nextOpen;
      const tWt = this.entities.getWorldTransform(target);
      const tp = this.coordinates.project25D(tWt.x, tWt.y, tWt.z);
      this.particles?.emitBurst(
        tp.x,
        tp.y - 40,
        nextOpen ? 0x38bdf8 : 0xf59e0b,
        nextOpen ? 18 : 10,
        this.maxParticles
      );
      if (door.openSound) {
        this.audio?.play(door.openSound);
      }
      this.onNotify?.(`${target.name} ${nextOpen ? 'Opened' : 'Closed'}`);
      return;
    }

    if (effectiveAction === 'awaken_shrine') {
      const interact = target?.getComponent<InteractionComponent>('interaction');
      if (interact?.onInteract && target) {
        interact.onInteract(source.id, target.id);
      }
      return;
    }

    if (effectiveAction === 'emit_burst') {
      const bp = target
        ? (() => {
            const wt = this.entities.getWorldTransform(target);
            return this.coordinates.project25D(wt.x, wt.y, wt.z);
          })()
        : { x: cx, y: cy };
      this.particles?.emitBurst(bp.x, bp.y - 24, tr.color, 24, this.maxParticles);
      this.audio?.play('shrine_activate');
      this.onNotify?.(`${source.name} Triggered`);
    }
  }

  private updateDoors(dt: number): boolean {
    let sensorChanged = false;
    const doors = this.entities.query('transform', 'door');
    for (const ent of doors) {
      const door = ent.getComponent<DoorComponent>('door');
      const tr = ent.getComponent<TransformComponent>('transform');
      const spr = ent.getComponent<SpriteComponent>('sprite');
      const col = ent.getComponent<ColliderComponent>('collider');
      const light = ent.getComponent<LightEmitterComponent>('lightEmitter');
      if (!door || !tr) continue;

      if (door.baseZ === null) door.baseZ = tr.z;
      if (spr && door.baseAlpha === null) door.baseAlpha = spr.alpha;

      const targetProgress = door.open ? 1 : 0;
      const step = Math.min(1, dt * Math.max(0.5, door.speed));
      if (Math.abs(door.currentProgress - targetProgress) < 0.005) {
        door.currentProgress = targetProgress;
      } else {
        door.currentProgress += (targetProgress - door.currentProgress) * step;
      }

      // Sync collision pass-through immediately when open so player can walk right through
      if (col) {
        const nextSensor = door.open || door.currentProgress > 0.65;
        if (col.isSensor !== nextSensor) {
          col.isSensor = nextSensor;
          sensorChanged = true;
        }
      }

      const p = door.currentProgress;
      if (door.animationStyle === 'slide_up') {
        tr.z = (door.baseZ ?? 0) + p * door.openOffsetZ;
        if (spr) {
          spr.alpha = (door.baseAlpha ?? 1) * (1 - p * 0.72);
          spr.textureKey = door.open ? door.openTextureKey : door.closedTextureKey;
        }
      } else if (door.animationStyle === 'fade') {
        if (spr) {
          spr.alpha = (door.baseAlpha ?? 1) * (1 - p * 0.88);
          spr.textureKey = p > 0.5 ? door.openTextureKey : door.closedTextureKey;
        }
      } else {
        if (spr) {
          spr.alpha = door.baseAlpha ?? 1;
          spr.textureKey = door.open ? door.openTextureKey : door.closedTextureKey;
        }
      }

      if (light) {
        light.color = door.open ? 0x38bdf8 : door.locked ? 0xef4444 : 0xf59e0b;
      }
    }
    return sensorChanged;
  }
}
