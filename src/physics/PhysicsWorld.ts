import Matter from 'matter-js';
import { COLLISION_CATEGORIES, CollisionLayerName } from './CollisionLayers';

export interface PhysicsBodyConfig {
  id: string;
  entityId?: number;
  shape: 'rect' | 'circle';
  x: number;
  y: number;
  width?: number;
  height?: number;
  radius?: number;
  isStatic?: boolean;
  isSensor?: boolean;
  friction?: number;
  frictionAir?: number;
  restitution?: number;
  density?: number;
  layer?: CollisionLayerName;
  mask?: number;
  label?: string;
}

export interface CollisionPairEvent {
  bodyAId: string;
  bodyBId: string;
  entityA?: number;
  entityB?: number;
  isSensor: boolean;
}

export interface DebugColliderPrimitive {
  id: string;
  shape: 'rect' | 'circle';
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  isStatic: boolean;
  isSensor: boolean;
}

export class PhysicsWorld {
  public readonly engine: Matter.Engine;
  private bodiesById = new Map<string, Matter.Body>();
  private metaByBodyId = new Map<number, { stringId: string; entityId?: number; config: PhysicsBodyConfig }>();
  private collisionStartListeners = new Set<(ev: CollisionPairEvent) => void>();
  private collisionEndListeners = new Set<(ev: CollisionPairEvent) => void>();

  constructor(gravityX = 0, gravityY = 0) {
    this.engine = Matter.Engine.create({
      gravity: { x: gravityX, y: gravityY, scale: 0 },
    });

    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const metaA = this.metaByBodyId.get(pair.bodyA.id);
        const metaB = this.metaByBodyId.get(pair.bodyB.id);
        if (!metaA || !metaB) continue;
        const payload: CollisionPairEvent = {
          bodyAId: metaA.stringId,
          bodyBId: metaB.stringId,
          entityA: metaA.entityId,
          entityB: metaB.entityId,
          isSensor: pair.bodyA.isSensor || pair.bodyB.isSensor,
        };
        for (const cb of this.collisionStartListeners) cb(payload);
      }
    });

    Matter.Events.on(this.engine, 'collisionEnd', (event) => {
      for (const pair of event.pairs) {
        const metaA = this.metaByBodyId.get(pair.bodyA.id);
        const metaB = this.metaByBodyId.get(pair.bodyB.id);
        if (!metaA || !metaB) continue;
        const payload: CollisionPairEvent = {
          bodyAId: metaA.stringId,
          bodyBId: metaB.stringId,
          entityA: metaA.entityId,
          entityB: metaB.entityId,
          isSensor: pair.bodyA.isSensor || pair.bodyB.isSensor,
        };
        for (const cb of this.collisionEndListeners) cb(payload);
      }
    });
  }

  onCollisionStart(cb: (ev: CollisionPairEvent) => void): () => void {
    this.collisionStartListeners.add(cb);
    return () => this.collisionStartListeners.delete(cb);
  }

  onCollisionEnd(cb: (ev: CollisionPairEvent) => void): () => void {
    this.collisionEndListeners.add(cb);
    return () => this.collisionEndListeners.delete(cb);
  }

  addBody(config: PhysicsBodyConfig): Matter.Body {
    if (this.bodiesById.has(config.id)) {
      this.removeBody(config.id);
    }

    const category = COLLISION_CATEGORIES[config.layer ?? 'DEFAULT'];
    const options: Matter.IChamferableBodyDefinition = {
      isStatic: config.isStatic ?? false,
      isSensor: config.isSensor ?? false,
      friction: config.friction ?? 0.05,
      frictionAir: config.frictionAir ?? 0.14,
      restitution: config.restitution ?? 0,
      density: config.density ?? 0.002,
      inertia: Infinity,
      label: config.label ?? config.id,
      collisionFilter: {
        category,
        mask: config.mask ?? 0xffff,
      },
    };

    const body =
      config.shape === 'circle'
        ? Matter.Bodies.circle(config.x, config.y, config.radius ?? 16, options)
        : Matter.Bodies.rectangle(config.x, config.y, config.width ?? 32, config.height ?? 32, options);

    Matter.World.add(this.engine.world, body);
    this.bodiesById.set(config.id, body);
    this.metaByBodyId.set(body.id, {
      stringId: config.id,
      entityId: config.entityId,
      config,
    });
    return body;
  }

  getBody(id: string): Matter.Body | undefined {
    return this.bodiesById.get(id);
  }

  setBodyVelocity(id: string, vx: number, vy: number): void {
    const body = this.bodiesById.get(id);
    if (!body || body.isStatic) return;
    Matter.Body.setVelocity(body, { x: vx, y: vy });
  }

  setBodyPosition(id: string, x: number, y: number): void {
    const body = this.bodiesById.get(id);
    if (!body) return;
    Matter.Body.setPosition(body, { x, y });
  }

  removeBody(id: string): void {
    const body = this.bodiesById.get(id);
    if (!body) return;
    Matter.World.remove(this.engine.world, body);
    this.metaByBodyId.delete(body.id);
    this.bodiesById.delete(id);
  }

  step(fixedDt: number): void {
    Matter.Engine.update(this.engine, fixedDt * 1000);
  }

  getDebugPrimitives(): DebugColliderPrimitive[] {
    const primitives: DebugColliderPrimitive[] = [];
    for (const [id, body] of this.bodiesById.entries()) {
      const meta = this.metaByBodyId.get(body.id);
      const cfg = meta?.config;
      primitives.push({
        id,
        shape: cfg?.shape ?? 'rect',
        x: body.position.x,
        y: body.position.y,
        width: cfg?.width ?? (body.bounds.max.x - body.bounds.min.x),
        height: cfg?.height ?? (body.bounds.max.y - body.bounds.min.y),
        radius: cfg?.radius ?? (body.bounds.max.x - body.bounds.min.x) * 0.5,
        isStatic: body.isStatic,
        isSensor: body.isSensor,
      });
    }
    return primitives;
  }

  clear(): void {
    Matter.World.clear(this.engine.world, false);
    this.bodiesById.clear();
    this.metaByBodyId.clear();
  }

  destroy(): void {
    this.clear();
    this.collisionStartListeners.clear();
    this.collisionEndListeners.clear();
    Matter.Events.off(this.engine, 'collisionStart');
    Matter.Events.off(this.engine, 'collisionEnd');
  }
}
