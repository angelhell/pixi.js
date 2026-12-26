import { InputManager } from '../../input/InputManager';
import { PhysicsWorld } from '../../physics/PhysicsWorld';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { clamp } from '../../utils/MathUtils';
import { EntityManager } from '../EntityManager';
import { ColliderComponent, CombatStatsComponent, MovementComponent, TransformComponent } from '../components';

export class MovementSystem {
  public worldBounds = { minX: 32, minY: 32, maxX: 2368, maxY: 1568 };

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly physics?: PhysicsWorld
  ) {}

  setWorldBounds(minX: number, minY: number, maxX: number, maxY: number): void {
    this.worldBounds = { minX, minY, maxX, maxY };
  }

  fixedUpdate(fixedDt: number): void {
    const actors = this.entities.query('transform', 'movement');

    for (const entity of actors) {
      const transform = entity.getComponent<TransformComponent>('transform');
      const move = entity.getComponent<MovementComponent>('movement');
      if (!transform || !move) continue;

      if (move.dashCooldown > 0) {
        move.dashCooldown = Math.max(0, move.dashCooldown - fixedDt);
      }

      const combat = entity.getComponent<CombatStatsComponent>('combat');
      if (combat?.defeated) {
        move.vx = 0;
        move.vy = 0;
        move.isDashing = false;
      } else if (move.isPlayerControlled) {
        const axes = this.input.getMovementAxes();
        move.isRunning = this.input.isActionActive('run');

        if (this.input.wasActionJustPressed('dash') && move.dashCooldown <= 0 && (axes.x !== 0 || axes.y !== 0)) {
          move.isDashing = true;
          move.dashTimer = 0.18;
          move.dashCooldown = 0.65;
        }

        if (move.isDashing) {
          move.dashTimer -= fixedDt;
          if (move.dashTimer <= 0) {
            move.isDashing = false;
          }
        }

        const speed = move.isDashing
          ? move.dashSpeed
          : move.isRunning
          ? move.runSpeed
          : move.walkSpeed;

        let dirX = axes.x;
        let dirY = axes.y;

        if (this.coordinates.mode === 'isometric') {
          // Convert screen-space WASD input to isometric grid axes
          const isoX = axes.x * 0.5 + axes.y;
          const isoY = axes.y - axes.x * 0.5;
          const len = Math.hypot(isoX, isoY);
          if (len > 1e-4) {
            dirX = (isoX / len) * 0.032;
            dirY = (isoY / len) * 0.032;
          } else {
            dirX = 0;
            dirY = 0;
          }
        }

        move.vx = dirX * speed;
        move.vy = dirY * speed;

        if (Math.abs(axes.x) > 0.05) {
          move.facing = axes.x < 0 ? 'left' : 'right';
        }
      }

      const collider = entity.getComponent<ColliderComponent>('collider');
      if (this.physics && collider && !collider.isStatic) {
        // Matter.js expects velocity in pixels per ~16.6ms tick
        const scale = fixedDt * 60;
        this.physics.setBodyVelocity(collider.bodyId, move.vx * fixedDt * scale, move.vy * fixedDt * scale);
      } else {
        transform.x = clamp(transform.x + move.vx * fixedDt, this.worldBounds.minX, this.worldBounds.maxX);
        transform.y = clamp(transform.y + move.vy * fixedDt, this.worldBounds.minY, this.worldBounds.maxY);
      }
    }
  }
}
