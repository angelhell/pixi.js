import { BlurFilter } from 'pixi.js';

export class BloomGlowFilter extends BlurFilter {
  constructor(strength = 6, quality = 3) {
    super({
      strength,
      quality,
      resolution: 0.5,
    });
  }
}
