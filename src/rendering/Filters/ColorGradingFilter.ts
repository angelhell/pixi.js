import { ColorMatrixFilter } from 'pixi.js';

export type ColorGradePreset = 'twilight' | 'golden' | 'storm' | 'clear';

export class ColorGradingFilter extends ColorMatrixFilter {
  private currentPreset: ColorGradePreset = 'twilight';

  constructor(preset: ColorGradePreset = 'twilight') {
    super();
    this.applyPreset(preset);
  }

  getPreset(): ColorGradePreset {
    return this.currentPreset;
  }

  applyPreset(preset: ColorGradePreset): void {
    this.currentPreset = preset;
    this.reset();
    this.alpha = 1;
    switch (preset) {
      case 'twilight':
        this.saturate(0.18, true);
        this.contrast(0.1, true);
        this.brightness(0.96, true);
        break;
      case 'golden':
        this.hue(-8, true);
        this.saturate(0.26, true);
        this.brightness(1.07, true);
        break;
      case 'storm':
        this.saturate(-0.28, true);
        this.contrast(0.18, true);
        this.brightness(0.86, true);
        break;
      case 'clear':
      default:
        this.saturate(0.08, true);
        break;
    }
  }
}
