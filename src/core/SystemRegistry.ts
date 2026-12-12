export interface EngineSystem {
  readonly name: string;
  readonly priority?: number;
  enabled?: boolean;
  init?(): void | Promise<void>;
  fixedUpdate?(fixedDt: number): void;
  update?(dt: number, elapsed: number): void;
  render?(alpha: number): void;
  destroy?(): void;
}

interface RegisteredSystem {
  system: EngineSystem;
  priority: number;
}

export class SystemRegistry {
  private systems: RegisteredSystem[] = [];
  private byName = new Map<string, EngineSystem>();

  register(system: EngineSystem, priority?: number): void {
    if (this.byName.has(system.name)) {
      throw new Error(`System "${system.name}" is already registered.`);
    }
    if (system.enabled === undefined) {
      system.enabled = true;
    }
    const resolvedPriority = priority ?? system.priority ?? 100;
    this.byName.set(system.name, system);
    this.systems.push({ system, priority: resolvedPriority });
    this.systems.sort((a, b) => a.priority - b.priority);
  }

  unregister(name: string): boolean {
    const sys = this.byName.get(name);
    if (!sys) return false;
    sys.destroy?.();
    this.byName.delete(name);
    this.systems = this.systems.filter((entry) => entry.system.name !== name);
    return true;
  }

  get<T extends EngineSystem = EngineSystem>(name: string): T | undefined {
    return this.byName.get(name) as T | undefined;
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  list(): readonly EngineSystem[] {
    return this.systems.map((entry) => entry.system);
  }

  setEnabled(name: string, enabled: boolean): void {
    const sys = this.byName.get(name);
    if (sys) {
      sys.enabled = enabled;
    }
  }

  async initAll(): Promise<void> {
    for (const { system } of this.systems) {
      if (system.init) {
        await system.init();
      }
    }
  }

  fixedUpdateAll(fixedDt: number): void {
    for (const { system } of this.systems) {
      if (system.enabled !== false && system.fixedUpdate) {
        system.fixedUpdate(fixedDt);
      }
    }
  }

  updateAll(dt: number, elapsed: number): void {
    for (const { system } of this.systems) {
      if (system.enabled !== false && system.update) {
        system.update(dt, elapsed);
      }
    }
  }

  renderAll(alpha: number): void {
    for (const { system } of this.systems) {
      if (system.enabled !== false && system.render) {
        system.render(alpha);
      }
    }
  }

  destroyAll(): void {
    for (let i = this.systems.length - 1; i >= 0; i--) {
      const entry = this.systems[i];
      entry?.system.destroy?.();
    }
    this.systems = [];
    this.byName.clear();
  }
}
