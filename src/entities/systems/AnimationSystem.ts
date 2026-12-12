import { EntityManager } from '../EntityManager';
import { AnimationComponent, MovementComponent, SpriteComponent } from '../components';

export class AnimationSystem {
  constructor(private readonly entities: EntityManager) {}

  update(dt: number): void {
    const animated = this.entities.query('animation', 'sprite');

    for (const entity of animated) {
      const anim = entity.getComponent<AnimationComponent>('animation');
      const sprite = entity.getComponent<SpriteComponent>('sprite');
      const move = entity.getComponent<MovementComponent>('movement');
      if (!anim || !sprite) continue;

      if (move) {
        sprite.flipX = move.facing === 'left';
        const speed = Math.hypot(move.vx, move.vy);
        if (move.isDashing && anim.stateMachine.getStateConfig('dash')) {
          anim.stateMachine.setState('dash');
        } else if (speed > 210 && anim.stateMachine.getStateConfig('run')) {
          anim.stateMachine.setState('run');
        } else if (speed > 8 && anim.stateMachine.getStateConfig('walk')) {
          anim.stateMachine.setState('walk');
        } else if (anim.stateMachine.getCurrentState() !== 'interact') {
          anim.stateMachine.setState('idle');
        }
      }

      anim.stateMachine.update(dt);
      const cfg = anim.stateMachine.getStateConfig();
      if (cfg && anim.player.getCurrentClipName() !== cfg.clipName) {
        anim.player.play(cfg.clipName, true);
        if (cfg.speedScale !== undefined) {
          anim.player.setSpeedScale(cfg.speedScale);
        }
      }

      anim.player.update(dt);
      if (!anim.player.isPlaying() && anim.stateMachine.getCurrentState() === 'interact') {
        anim.stateMachine.markCurrentComplete();
        anim.stateMachine.setState('idle', true);
      }
    }
  }
}
