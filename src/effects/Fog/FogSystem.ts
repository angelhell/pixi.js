import { Filter } from 'pixi.js';
import { QualitySettings } from '../../core/EngineConfig';
import { AtmosphericFogFilter } from '../../rendering/Filters/AtmosphericFogFilter';
import { BloomGlowFilter } from '../../rendering/Filters/BloomGlowFilter';
import { ColorGradePreset, ColorGradingFilter } from '../../rendering/Filters/ColorGradingFilter';
import { IRenderBackend, PixiRenderer } from '../../rendering/Renderer';

export interface BloomPostConfig {
  enabled: boolean;
  intensity: number;
  threshold: number;
  radius: number;
}

export class FogSystem {
  private bloomFilter: BloomGlowFilter | null = null;
  private fogFilter: AtmosphericFogFilter | null = null;
  private gradingFilter: ColorGradingFilter | null = null;
  private fogEnabled = true;
  private density = 0.22;
  private vignette = 0.34;
  private preset: ColorGradePreset = 'twilight';
  private bloomEnabled = true;
  private bloomIntensity = 0.72;
  private bloomThreshold = 0.52;
  private bloomRadius = 4.5;

  constructor(private readonly renderer: IRenderBackend) {}

  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
  }

  isBloomEnabled(): boolean {
    return this.bloomEnabled;
  }

  setBloomConfig(intensity: number, threshold: number, radius = this.bloomRadius): void {
    this.bloomIntensity = Math.min(2.0, Math.max(0, intensity));
    this.bloomThreshold = Math.min(0.98, Math.max(0.1, threshold));
    this.bloomRadius = Math.min(12.0, Math.max(0.5, radius));
    if (this.bloomFilter) {
      this.bloomFilter.intensity = this.bloomIntensity;
      this.bloomFilter.threshold = this.bloomThreshold;
      this.bloomFilter.radius = this.bloomRadius;
    }
  }

  getBloomConfig(): BloomPostConfig {
    return {
      enabled: this.bloomEnabled,
      intensity: this.bloomIntensity,
      threshold: this.bloomThreshold,
      radius: this.bloomRadius,
    };
  }

  setFogEnabled(enabled: boolean): void {
    this.fogEnabled = enabled;
  }

  isFogEnabled(): boolean {
    return this.fogEnabled;
  }

  setDensity(density: number): void {
    this.density = Math.min(0.65, Math.max(0, density));
    if (this.fogFilter) {
      this.fogFilter.density = this.density;
    }
  }

  getDensity(): number {
    return this.density;
  }

  setColorGradePreset(preset: ColorGradePreset): void {
    this.preset = preset;
    this.gradingFilter?.applyPreset(preset);
    if (this.fogFilter) {
      if (preset === 'golden') {
        this.fogFilter.setFogColor(0.24, 0.16, 0.1);
      } else if (preset === 'storm') {
        this.fogFilter.setFogColor(0.08, 0.12, 0.18);
      } else if (preset === 'clear') {
        this.fogFilter.setFogColor(0.11, 0.18, 0.25);
      } else {
        this.fogFilter.setFogColor(0.09, 0.16, 0.24);
      }
    }
  }

  getColorGradePreset(): ColorGradePreset {
    return this.preset;
  }

  applyQuality(quality: QualitySettings): void {
    if (!(this.renderer instanceof PixiRenderer)) return;
    const worldContainer = this.renderer.getWorldContainer();

    const activeFilters: Filter[] = [];
    if (quality.enableBloom && this.bloomEnabled && this.bloomIntensity > 0.01) {
      if (!this.bloomFilter) {
        this.bloomFilter = new BloomGlowFilter({
          intensity: this.bloomIntensity,
          threshold: this.bloomThreshold,
          radius: this.bloomRadius,
        });
      }
      this.bloomFilter.intensity = this.bloomIntensity;
      this.bloomFilter.threshold = this.bloomThreshold;
      this.bloomFilter.radius = this.bloomRadius;
      activeFilters.push(this.bloomFilter);
    }
    if (quality.enableColorGrading) {
      if (!this.gradingFilter) {
        this.gradingFilter = new ColorGradingFilter(this.preset);
      }
      this.gradingFilter.applyPreset(this.preset);
      activeFilters.push(this.gradingFilter);
    }
    if (quality.enableFog && this.fogEnabled) {
      if (!this.fogFilter) {
        this.fogFilter = new AtmosphericFogFilter({
          density: this.density,
          vignetteStrength: this.vignette,
        });
      }
      this.fogFilter.density = this.density;
      activeFilters.push(this.fogFilter);
    }

    worldContainer.filters = activeFilters;
  }

  update(dt: number, quality: QualitySettings): void {
    if (!quality.enableFog || !this.fogEnabled || !this.fogFilter) return;
    this.fogFilter.time += dt;
  }

  destroy(): void {
    if (this.renderer instanceof PixiRenderer) {
      this.renderer.getWorldContainer().filters = [];
    }
    this.bloomFilter?.destroy();
    this.fogFilter?.destroy();
    this.gradingFilter?.destroy();
    this.bloomFilter = null;
    this.fogFilter = null;
    this.gradingFilter = null;
  }
}
