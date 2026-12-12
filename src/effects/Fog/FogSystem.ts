import { QualitySettings } from '../../core/EngineConfig';
import { AtmosphericFogFilter } from '../../rendering/Filters/AtmosphericFogFilter';
import { ColorGradePreset, ColorGradingFilter } from '../../rendering/Filters/ColorGradingFilter';
import { IRenderBackend, PixiRenderer } from '../../rendering/Renderer';

export class FogSystem {
  private fogFilter: AtmosphericFogFilter | null = null;
  private gradingFilter: ColorGradingFilter | null = null;
  private fogEnabled = true;
  private density = 0.22;
  private vignette = 0.34;
  private preset: ColorGradePreset = 'twilight';

  constructor(private readonly renderer: IRenderBackend) {}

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

    const activeFilters = [];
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
    this.fogFilter?.destroy();
    this.gradingFilter?.destroy();
    this.fogFilter = null;
    this.gradingFilter = null;
  }
}
