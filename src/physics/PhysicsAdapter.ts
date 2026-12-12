import { PhysicsWorld } from './PhysicsWorld';

export interface IPhysicsAdapter {
  readonly enabled: boolean;
  step(fixedDt: number): void;
  clear(): void;
}

export class MatterPhysicsAdapter implements IPhysicsAdapter {
  public enabled = true;

  constructor(public readonly world: PhysicsWorld) {}

  step(fixedDt: number): void {
    if (!this.enabled) return;
    this.world.step(fixedDt);
  }

  clear(): void {
    this.world.clear();
  }
}
