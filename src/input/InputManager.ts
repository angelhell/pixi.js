import { EngineEventMap, EventBus } from '../core/EventBus';
import { Keyboard } from './Keyboard';
import { Pointer } from './Pointer';

export type InputContext = 'gameplay' | 'ui' | 'debug';

export type InputAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'run'
  | 'interact'
  | 'dash'
  | 'attack'
  | 'usePotion'
  | 'toggleDebug'
  | 'pause'
  | 'zoomIn'
  | 'zoomOut'
  | 'switchScene';

export const DEFAULT_INPUT_BINDINGS: Record<InputAction, string[]> = {
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  interact: ['KeyE', 'Space'],
  dash: ['KeyQ', 'KeyF'],
  attack: ['KeyJ', 'KeyK', 'KeyZ'],
  usePotion: ['KeyH'],
  toggleDebug: ['Backquote', 'F3'],
  pause: ['Escape'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  switchScene: ['Tab'],
};

export class InputManager {
  public readonly keyboard = new Keyboard();
  public readonly pointer = new Pointer();

  private bindings: Record<InputAction, string[]>;
  private activeContext: InputContext = 'gameplay';
  private previousActionState = new Map<InputAction, boolean>();

  constructor(
    private readonly events?: EventBus<EngineEventMap>,
    customBindings?: Partial<Record<InputAction, string[]>>
  ) {
    this.bindings = { ...DEFAULT_INPUT_BINDINGS };
    if (customBindings) {
      for (const [action, keys] of Object.entries(customBindings)) {
        if (keys) {
          this.bindings[action as InputAction] = [...keys];
        }
      }
    }
  }

  attach(pointerElement?: HTMLElement | null): void {
    if (typeof window !== 'undefined') {
      this.keyboard.attach(window);
    }
    if (pointerElement) {
      this.pointer.attach(pointerElement);
    }
  }

  detach(): void {
    if (typeof window !== 'undefined') {
      this.keyboard.detach(window);
    }
    this.pointer.detach();
  }

  setContext(ctx: InputContext): void {
    this.activeContext = ctx;
  }

  getContext(): InputContext {
    return this.activeContext;
  }

  rebind(action: InputAction, keys: string[]): void {
    this.bindings[action] = [...keys];
  }

  getBindings(): Record<InputAction, string[]> {
    const copy = {} as Record<InputAction, string[]>;
    for (const key of Object.keys(this.bindings) as InputAction[]) {
      copy[key] = [...this.bindings[key]];
    }
    return copy;
  }

  isActionActive(action: InputAction, ignoreContext = false): boolean {
    if (!ignoreContext && this.activeContext === 'ui' && action !== 'pause' && action !== 'toggleDebug') {
      return false;
    }
    const keys = this.bindings[action];
    for (const code of keys) {
      if (this.keyboard.isDown(code)) return true;
    }
    return this.isGamepadActionActive(action);
  }

  wasActionJustPressed(action: InputAction, ignoreContext = false): boolean {
    if (!ignoreContext && this.activeContext === 'ui' && action !== 'pause' && action !== 'toggleDebug') {
      return false;
    }
    const keys = this.bindings[action];
    for (const code of keys) {
      if (this.keyboard.wasJustPressed(code)) return true;
    }
    return false;
  }

  getMovementAxes(): { x: number; y: number } {
    if (this.activeContext === 'ui') {
      return { x: 0, y: 0 };
    }
    let x = 0;
    let y = 0;
    if (this.isActionActive('moveLeft')) x -= 1;
    if (this.isActionActive('moveRight')) x += 1;
    if (this.isActionActive('moveUp')) y -= 1;
    if (this.isActionActive('moveDown')) y += 1;

    const pad = this.readGamepadAxes();
    if (Math.abs(pad.x) > 0.15) x = pad.x;
    if (Math.abs(pad.y) > 0.15) y = pad.y;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  update(): void {
    if (this.events) {
      for (const action of Object.keys(this.bindings) as InputAction[]) {
        const now = this.isActionActive(action, true);
        const prev = this.previousActionState.get(action) ?? false;
        if (now !== prev) {
          this.previousActionState.set(action, now);
          this.events.emit('input:action', { action, pressed: now });
        }
      }
    }
  }

  endFrame(): void {
    this.keyboard.endFrame();
    this.pointer.endFrame();
  }

  private readGamepadAxes(): { x: number; y: number } {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return { x: 0, y: 0 };
    }
    const pads = navigator.getGamepads();
    const pad = pads[0];
    if (!pad) return { x: 0, y: 0 };
    return {
      x: pad.axes[0] ?? 0,
      y: pad.axes[1] ?? 0,
    };
  }

  private isGamepadActionActive(action: InputAction): boolean {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    const pad = navigator.getGamepads()[0];
    if (!pad) return false;
    if (action === 'interact') return Boolean(pad.buttons[0]?.pressed);
    if (action === 'dash') return Boolean(pad.buttons[1]?.pressed);
    if (action === 'run') return Boolean(pad.buttons[2]?.pressed || pad.buttons[4]?.pressed);
    return false;
  }
}
