import { PhysicsWorld } from '../../physics/PhysicsWorld';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { EntityManager } from '../EntityManager';
import { ColliderComponent, TransformComponent } from '../components';

export class PhysicsSyncSystem {
  private registeredBodies = new Set<string>();

  constructor(
    private readonly entities: EntityManager,
    private readonly physics: PhysicsWorld,
    private readonly coordinates: CoordinateSystem
  ) {}

  syncBodiesFromEntities(): void {
    const list = this.entities.query('transform', 'collider');
    for (const entity of list) {
      const transform = entity.getComponent<TransformComponent>('transform');
      const collider = entity.getComponent<ColliderComponent>('collider');
      if (!transform || !collider) continue;

      if (!this.registeredBodies.has(collider.bodyId) && !this.physics.getBody(collider.bodyId)) {
        const projected = this.coordinates.project25D(transform.x, transform.y, 0);
        this.physics.addBody({
          id: collider.bodyId,
          entityId: entity.id,
          shape: collider.shape,
          x: projected.x + collider.offsetX,
          y: projected.y + collider.offsetY,
          width: collider.width,
          height: collider.height,
          radius: collider.radius,
          isStatic: collider.isStatic,
          isSensor: collider.isSensor,
          layer: collider.layer,
        });
        this.registeredBodies.add(collider.bodyId);
      }
    }
  }

  fixedUpdate(): void {
    this.syncBodiesFromEntities();
    const list = this.entities.query('transform', 'collider');

    for (const entity of list) {
      const transform = entity.getComponent<TransformComponent>('transform');
      const collider = entity.getComponent<ColliderComponent>('collider');
      if (!transform || !collider || collider.isStatic) continue;

      const body = this.physics.getBody(collider.bodyId);
      if (!body) continue;

      const wx = body.position.x - collider.offsetX;
      const wy = body.position.y - collider.offsetY;

      if (this.coordinates.mode === 'isometric') {
        const grid = this.coordinates.isoToWorld(wx, wy);
        transform.x = grid.x;
        transform.y = grid.y;
      } else {
        transform.x = wx;
        transform.y = wy;
      }
    }
  }

  clear(): void {
    this.registeredBodies.clear();
  }
}
