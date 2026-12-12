import { EngineEventMap, EventBus } from '../core/EventBus';
import { ComponentType } from './Component';
import { Entity } from './Entity';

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
