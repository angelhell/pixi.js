import { AudioManager } from '../audio/AudioManager';
import { InputManager } from '../input/InputManager';

export class RuntimeInput {
  private enabled = false;

  constructor(
    private readonly input: InputManager,
    private readonly audio: AudioManager
  ) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.input.keyboard.clear();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  update(onPauseOrExitRequested?: () => void): void {
    if (!this.enabled) return;
    this.input.update();

    if (this.input.wasActionJustPressed('dash')) {
      this.audio.play('dash');
    }
    if (this.input.keyboard.wasJustPressed('Escape')) {
      onPauseOrExitRequested?.();
    }
  }

  endFrame(): void {
    if (!this.enabled) return;
    this.input.endFrame();
  }
}
