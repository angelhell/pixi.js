import { EngineEventMap, EventBus } from '../../core/EventBus';
import { InputManager } from '../../input/InputManager';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { Entity } from '../Entity';
import { EntityManager } from '../EntityManager';
import { AnimationComponent, InteractionComponent, MovementComponent, TransformComponent } from '../components';

export interface NearestInteractionInfo {
  target: Entity;
  interaction: InteractionComponent;
  distance: number;
}

export class InteractionSystem {
  private nearest: NearestInteractionInfo | null = null;
  private elapsed = 0;

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly events?: EventBus<EngineEventMap>
  ) {}

  getNearest(): NearestInteractionInfo | null {
    return this.nearest;
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.nearest = null;

    const player = this.entities
      .query('transform', 'movement')
      .find((e) => Boolean(e.getComponent<MovementComponent>('movement')?.isPlayerControlled));

    if (!player) return;
    const pTransform = player.getComponent<TransformComponent>('transform');
    if (!pTransform) return;

    const pProj = this.coordinates.project25D(pTransform.x, pTransform.y, 0);
    const targets = this.entities.query('transform', 'interaction');

    let bestDist = Infinity;
    for (const target of targets) {
      if (target.id === player.id) continue;
      const tTransform = target.getComponent<TransformComponent>('transform');
      const interaction = target.getComponent<InteractionComponent>('interaction');
      if (!tTransform || !interaction) continue;

      const tProj = this.coordinates.project25D(tTransform.x, tTransform.y, 0);
      const dist = Math.hypot(tProj.x - pProj.x, tProj.y - pProj.y);

      if (dist <= interaction.radius && dist < bestDist) {
        bestDist = dist;
        this.nearest = { target, interaction, distance: dist };
      }
    }

    if (this.nearest && this.input.wasActionJustPressed('interact')) {
      this.triggerInteraction(player, this.nearest.target, this.nearest.interaction);
    }
  }

  triggerInteraction(actor: Entity, target: Entity, interaction: InteractionComponent): boolean {
    if (this.elapsed - interaction.lastTriggeredAt < interaction.cooldown) {
      return false;
    }
    interaction.lastTriggeredAt = this.elapsed;

    const anim = actor.getComponent<AnimationComponent>('animation');
    if (anim && anim.stateMachine.getStateConfig('interact')) {
      anim.stateMachine.setState('interact', true);
    }

    interaction.onInteract?.(actor.id, target.id);
    this.events?.emit('interaction:trigger', {
      entityId: actor.id,
      targetId: target.id,
      action: interaction.action,
    });
    return true;
  }
}
