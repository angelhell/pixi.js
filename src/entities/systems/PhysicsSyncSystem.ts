import { PhysicsWorld } from '../../physics/PhysicsWorld';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { EntityManager } from '../EntityManager';
import { ColliderComponent, TransformComponent } from '../components';

export class PhysicsSyncSystem {
  private registeredBodies = new Map<string, { shape: string; width: number; height: number; radius: number; isStatic: boolean; isSensor: boolean; layer: string }>();

  constructor(
    private readonly entities: EntityManager,
    private readonly physics: PhysicsWorld,
    private readonly coordinates: CoordinateSystem
  ) {}

  syncBodiesFromEntities(): void {
    const list = this.entities.query('transform', 'collider');
    const seen = new Set<string>();

    for (const entity of list) {
      const transform = entity.getComponent<TransformComponent>('transform');
      const collider = entity.getComponent<ColliderComponent>('collider');
      if (!transform || !collider) continue;

      seen.add(collider.bodyId);
      const wt = this.entities.getWorldTransform(entity);
      const projected = this.coordinates.project25D(wt.x, wt.y, 0);
      const bx = projected.x + collider.offsetX;
      const by = projected.y + collider.offsetY;

      const prevMeta = this.registeredBodies.get(collider.bodyId);
      const needsRebuild =
        !prevMeta ||
        !this.physics.getBody(collider.bodyId) ||
        prevMeta.shape !== collider.shape ||
        prevMeta.width !== collider.width ||
        prevMeta.height !== collider.height ||
        prevMeta.radius !== collider.radius ||
        prevMeta.isStatic !== collider.isStatic ||
        prevMeta.isSensor !== collider.isSensor ||
        prevMeta.layer !== collider.layer;

      if (needsRebuild) {
        this.physics.addBody({
          id: collider.bodyId,
          entityId: entity.id,
          shape: collider.shape,
          x: bx,
          y: by,
          width: collider.width,
          height: collider.height,
          radius: collider.radius,
          isStatic: collider.isStatic,
          isSensor: collider.isSensor,
          layer: collider.layer,
        });
        this.registeredBodies.set(collider.bodyId, {
          shape: collider.shape,
          width: collider.width,
          height: collider.height,
          radius: collider.radius,
          isStatic: collider.isStatic,
          isSensor: collider.isSensor,
          layer: collider.layer,
        });
      } else {
        this.physics.setBodyPosition(collider.bodyId, bx, by);
      }
    }

    for (const bodyId of Array.from(this.registeredBodies.keys())) {
      if (!seen.has(bodyId)) {
        this.physics.removeBody(bodyId);
        this.registeredBodies.delete(bodyId);
      }
    }
  }

  fixedUpdate(): void {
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
