import { EngineEventMap, EventBus } from '../core/EventBus';
import { ComponentType } from './Component';
import { TransformComponent } from './components';
import { Entity } from './Entity';

export interface WorldTransform {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export class EntityManager {
  private nextId = 1;
  private entities = new Map<number, Entity>();

  constructor(private readonly events?: EventBus<EngineEventMap>) {}

  createEntity(name: string, tag = 'default'): Entity {
    const entity = new Entity(this.nextId++, name, tag);
    this.entities.set(entity.id, entity);
    this.events?.emit('entity:created', { entityId: entity.id, name });
    return entity;
  }

  getEntity(id: number): Entity | undefined {
    return this.entities.get(id);
  }

  getChildren(parentId: number | null): Entity[] {
    const out: Entity[] = [];
    for (const entity of this.entities.values()) {
      if (entity.parentId === parentId) out.push(entity);
    }
    return out;
  }

  isDescendantOf(entityId: number, potentialAncestorId: number): boolean {
    let cur = this.entities.get(entityId);
    const seen = new Set<number>();
    while (cur && cur.parentId !== null) {
      if (cur.parentId === potentialAncestorId) return true;
      if (seen.has(cur.id)) break;
      seen.add(cur.id);
      cur = this.entities.get(cur.parentId);
    }
    return false;
  }

  getWorldTransform(entity: Entity): WorldTransform {
    const local = entity.getComponent<TransformComponent>('transform');
    if (!local) {
      return { x: 0, y: 0, z: 0, scaleX: 1, scaleY: 1, rotation: 0 };
    }
    if (entity.parentId === null) {
      return {
        x: local.x,
        y: local.y,
        z: local.z,
        scaleX: local.scaleX,
        scaleY: local.scaleY,
        rotation: local.rotation,
      };
    }

    const chain: TransformComponent[] = [local];
    const visited = new Set<number>([entity.id]);
    let parentId: number | null = entity.parentId;
    while (parentId !== null && !visited.has(parentId)) {
      visited.add(parentId);
      const pEnt = this.entities.get(parentId);
      if (!pEnt) break;
      const pTr = pEnt.getComponent<TransformComponent>('transform');
      if (pTr) chain.unshift(pTr);
      parentId = pEnt.parentId;
    }

    const root = chain[0]!;
    let wx = root.x;
    let wy = root.y;
    let wz = root.z;
    let wsx = root.scaleX;
    let wsy = root.scaleY;
    let wrot = root.rotation;

    for (let i = 1; i < chain.length; i++) {
      const c = chain[i]!;
      const cos = Math.cos(wrot);
      const sin = Math.sin(wrot);
      const sx = c.x * wsx;
      const sy = c.y * wsy;
      wx += sx * cos - sy * sin;
      wy += sx * sin + sy * cos;
      wz += c.z;
      wsx *= c.scaleX;
      wsy *= c.scaleY;
      wrot += c.rotation;
    }

    return { x: wx, y: wy, z: wz, scaleX: wsx, scaleY: wsy, rotation: wrot };
  }

  findByName(name: string): Entity | undefined {
    for (const entity of this.entities.values()) {
      if (entity.name === name) return entity;
    }
    return undefined;
  }

  findByTag(tag: string): Entity[] {
    const out: Entity[] = [];
    for (const entity of this.entities.values()) {
      if (entity.tag === tag) out.push(entity);
    }
    return out;
  }

  query(...required: ComponentType[]): Entity[] {
    const out: Entity[] = [];
    for (const entity of this.entities.values()) {
      if (!entity.active) continue;
      let match = true;
      for (const req of required) {
        if (!entity.hasComponent(req)) {
          match = false;
          break;
        }
      }
      if (match) out.push(entity);
    }
    return out;
  }

  getAll(): Entity[] {
    return Array.from(this.entities.values());
  }

  destroyEntity(id: number): boolean {
    const deleted = this.entities.delete(id);
    if (deleted) {
      for (const ent of this.entities.values()) {
        if (ent.parentId === id) {
          ent.parentId = null;
        }
        const trig = ent.getComponent<{ type: 'triggerVolume'; targetEntityId: number | null }>('triggerVolume');
        if (trig && trig.targetEntityId === id) {
          trig.targetEntityId = null;
        }
      }
      this.events?.emit('entity:destroyed', { entityId: id });
    }
    return deleted;
  }

  clear(): void {
    const ids = Array.from(this.entities.keys());
    this.entities.clear();
    for (const id of ids) {
      this.events?.emit('entity:destroyed', { entityId: id });
    }
  }
}
