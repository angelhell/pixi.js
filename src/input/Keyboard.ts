export class Keyboard {
  private downKeys = new Set<string>();
  private justPressedKeys = new Set<string>();
  private justReleasedKeys = new Set<string>();
  private bound = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }
    if (!this.downKeys.has(e.code)) {
      this.justPressedKeys.add(e.code);
    }
    this.downKeys.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.downKeys.delete(e.code);
    this.justReleasedKeys.add(e.code);
  };

  private readonly onBlur = (): void => {
    this.downKeys.clear();
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
  };

  attach(target: Window | HTMLElement = window): void {
    if (this.bound || typeof window === 'undefined') return;
    target.addEventListener('keydown', this.onKeyDown as EventListener);
    target.addEventListener('keyup', this.onKeyUp as EventListener);
    window.addEventListener('blur', this.onBlur);
    this.bound = true;
  }

  detach(target: Window | HTMLElement = window): void {
    if (!this.bound || typeof window === 'undefined') return;
    target.removeEventListener('keydown', this.onKeyDown as EventListener);
    target.removeEventListener('keyup', this.onKeyUp as EventListener);
    window.removeEventListener('blur', this.onBlur);
    this.bound = false;
  }

  isDown(code: string): boolean {
    return this.downKeys.has(code);
  }

  wasJustPressed(code: string): boolean {
    return this.justPressedKeys.has(code);
  }

  wasJustReleased(code: string): boolean {
    return this.justReleasedKeys.has(code);
  }

  endFrame(): void {
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
  }

  clear(): void {
    this.downKeys.clear();
    this.justPressedKeys.clear();
    this.justReleasedKeys.clear();
  }

  simulatePress(code: string): void {
    if (!this.downKeys.has(code)) {
      this.justPressedKeys.add(code);
    }
    this.downKeys.add(code);
  }

  simulateRelease(code: string): void {
    this.downKeys.delete(code);
    this.justReleasedKeys.add(code);
  }
}
