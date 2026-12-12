import { BaseComponent, ComponentType } from './Component';

export class Entity {
  public active = true;
  public visible = true;
  public locked = false;
  public parentId: number | null = null;
  public folder = 'Scene';
  private components = new Map<ComponentType, BaseComponent>();

  constructor(
    public readonly id: number,
    public name: string,
    public tag = 'default'
  ) {}

  addComponent<T extends BaseComponent>(component: T): this {
    this.components.set(component.type, component);
    return this;
  }

  getComponent<T extends BaseComponent>(type: ComponentType): T | undefined {
    return this.components.get(type) as T | undefined;
  }

  hasComponent(type: ComponentType): boolean {
    return this.components.has(type);
  }

  removeComponent(type: ComponentType): void {
    this.components.delete(type);
  }

  listComponents(): BaseComponent[] {
    return Array.from(this.components.values());
  }
}
