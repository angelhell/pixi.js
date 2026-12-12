export interface PointerState {
  x: number;
  y: number;
  buttons: number;
  wheelDeltaY: number;
  justClicked: boolean;
  isDown: boolean;
}

export class Pointer {
  private state: PointerState = {
    x: 0,
    y: 0,
    buttons: 0,
    wheelDeltaY: 0,
    justClicked: false,
    isDown: false,
  };
  private element: HTMLElement | null = null;

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.element) return;
    const rect = this.element.getBoundingClientRect();
    this.state.x = e.clientX - rect.left;
    this.state.y = e.clientY - rect.top;
  };

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.element) return;
    const rect = this.element.getBoundingClientRect();
    this.state.x = e.clientX - rect.left;
    this.state.y = e.clientY - rect.top;
    this.state.buttons = e.buttons;
    this.state.isDown = true;
    this.state.justClicked = true;
  };

  private readonly onUp = (e: PointerEvent): void => {
    this.state.buttons = e.buttons;
    this.state.isDown = e.buttons !== 0;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    this.state.wheelDeltaY += e.deltaY;
  };

  attach(element: HTMLElement): void {
    this.detach();
    this.element = element;
    element.addEventListener('pointermove', this.onMove);
    element.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    element.addEventListener('wheel', this.onWheel, { passive: true });
  }

  detach(): void {
    if (!this.element) return;
    this.element.removeEventListener('pointermove', this.onMove);
    this.element.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    this.element.removeEventListener('wheel', this.onWheel);
    this.element = null;
  }

  getState(): Readonly<PointerState> {
    return this.state;
  }

  endFrame(): void {
    this.state.justClicked = false;
    this.state.wheelDeltaY = 0;
  }
}
