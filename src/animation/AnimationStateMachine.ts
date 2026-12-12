export type DefaultAnimationState = 'idle' | 'walk' | 'run' | 'interact' | 'dash';

export interface AnimationTransitionRule {
  from: string | '*';
  to: string;
  condition?: () => boolean;
  priority?: number;
}

export interface AnimationStateConfig {
  name: string;
  clipName: string;
  speedScale?: number;
  lockedUntilComplete?: boolean;
  minDuration?: number;
}

export class AnimationStateMachine {
  private states = new Map<string, AnimationStateConfig>();
  private transitions: AnimationTransitionRule[] = [];
  private currentState: string;
  private stateElapsed = 0;
  private lockCompleted = false;
  private onChange?: (from: string, to: string, config: AnimationStateConfig) => void;

  constructor(
    initialState: string = 'idle',
    onChange?: (from: string, to: string, config: AnimationStateConfig) => void
  ) {
    this.currentState = initialState;
    this.onChange = onChange;
  }

  defineState(config: AnimationStateConfig): void {
    this.states.set(config.name, config);
  }

  addTransition(rule: AnimationTransitionRule): void {
    this.transitions.push(rule);
    this.transitions.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  getCurrentState(): string {
    return this.currentState;
  }

  getStateElapsed(): number {
    return this.stateElapsed;
  }

  getStateConfig(name = this.currentState): AnimationStateConfig | undefined {
    return this.states.get(name);
  }

  listStates(): string[] {
    return Array.from(this.states.keys());
  }

  markCurrentComplete(): void {
    this.lockCompleted = true;
  }

  setState(nextState: string, force = false): boolean {
    if (nextState === this.currentState && !force) return false;
    const nextCfg = this.states.get(nextState);
    if (!nextCfg) return false;

    const currCfg = this.states.get(this.currentState);
    if (!force && currCfg?.lockedUntilComplete && !this.lockCompleted) {
      return false;
    }
    if (!force && currCfg?.minDuration && this.stateElapsed < currCfg.minDuration) {
      return false;
    }

    const prev = this.currentState;
    this.currentState = nextState;
    this.stateElapsed = 0;
    this.lockCompleted = false;
    this.onChange?.(prev, nextState, nextCfg);
    return true;
  }

  update(dt: number): void {
    this.stateElapsed += dt;

    for (const rule of this.transitions) {
      if (rule.from !== '*' && rule.from !== this.currentState) continue;
      if (rule.to === this.currentState) continue;
      if (rule.condition && rule.condition()) {
        if (this.setState(rule.to)) {
          break;
        }
      }
    }
  }
}
