import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { QualitySettings } from '../../core/EngineConfig';
import { EntityManager } from '../../entities/EntityManager';
import { LightEmitterComponent } from '../../entities/components';
import { IRenderBackend } from '../../rendering/Renderer';
import { CoordinateSystem } from '../../world/CoordinateSystem';

export interface RadialLightConfig {
  id: string;
  x: number;
  y: number;
  z?: number;
  color: number;
  radius: number;
  intensity: number;
  flickerSpeed?: number;
  flickerAmount?: number;
  falloff?: number;
  enabled?: boolean;
}

export class LightingSystem {
  private lights = new Map<string, RadialLightConfig>();
  private lightSprites = new Map<string, Sprite>();
  private ambientOverlay: Graphics | null = null;
  private lightBeamLayer: Container | null = null;
  private radialTextures = new Map<number, Texture>();

  private ambientColor = 0x091022;
  private ambientAlpha = 0.34;
  private directionalAngle = -0.55;
  private directionalColor = 0x9ec5ff;
  private directionalIntensity = 0.16;
  private shadowOpacity = 0.44;
  private shadowLength = 1.0;
  private shadowSoftness = 0.5;
  private lightFalloff = 1.0;
  private elapsed = 0;
  private enabled = true;

  constructor(
    private readonly renderer: IRenderBackend,
    private readonly coordinates: CoordinateSystem,
    private readonly entities?: EntityManager
  ) {}

  setAmbient(color: number, alpha: number): void {
    this.ambientColor = color;
    this.ambientAlpha = Math.min(0.85, Math.max(0, alpha));
  }

  getAmbient(): { color: number; alpha: number } {
    return { color: this.ambientColor, alpha: this.ambientAlpha };
  }

  setDirectionalLight(angleRad: number, color: number, intensity: number): void {
    this.directionalAngle = angleRad;
    this.directionalColor = color;
    this.directionalIntensity = Math.min(0.65, Math.max(0, intensity));
    this.rebuildDirectionalShafts();
  }

  getDirectionalLight(): { angleRad: number; color: number; intensity: number } {
    return {
      angleRad: this.directionalAngle,
      color: this.directionalColor,
      intensity: this.directionalIntensity,
    };
  }

  setShadowConfig(
    opacity: number,
    length: number,
    falloff = this.lightFalloff,
    softness = this.shadowSoftness
  ): void {
    this.shadowOpacity = Math.min(0.9, Math.max(0, opacity));
    this.shadowLength = Math.min(2.2, Math.max(0.4, length));
    this.lightFalloff = Math.min(2.0, Math.max(0.4, falloff));
    this.shadowSoftness = Math.min(1.0, Math.max(0.0, softness));
    this.rebuildDirectionalShafts();
  }

  getShadowConfig(): { opacity: number; length: number; falloff: number; softness: number } {
    return {
      opacity: this.shadowOpacity,
      length: this.shadowLength,
      falloff: this.lightFalloff,
      softness: this.shadowSoftness,
    };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    const lightingLayer = this.renderer.getLayer('lighting');
    lightingLayer.visible = enabled;
    if (this.ambientOverlay && !this.ambientOverlay.destroyed) {
      this.ambientOverlay.visible = enabled && this.ambientAlpha > 0.01;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  addLight(config: RadialLightConfig): void {
    this.lights.set(config.id, { ...config });
  }

  removeLight(id: string): void {
    this.lights.delete(id);
    const spr = this.lightSprites.get(id);
    if (spr) {
      spr.parent?.removeChild(spr);
      spr.destroy();
      this.lightSprites.delete(id);
    }
  }

  getLights(): RadialLightConfig[] {
    return Array.from(this.lights.values());
  }

  applyQuality(quality: QualitySettings): void {
    const lightingLayer = this.renderer.getLayer('lighting');
    const shadowsLayer = this.renderer.getLayer('shadows');
    shadowsLayer.visible = quality.enableSoftShadows;
    lightingLayer.visible = this.enabled && quality.enableDynamicLighting;
    lightingLayer.filters = [];
  }

  update(dt: number, quality: QualitySettings): void {
    this.elapsed += dt;
    if (!this.enabled || !quality.enableDynamicLighting) return;

    this.syncEntityLights();
    this.ensureAmbientOverlay();

    const lightingLayer = this.renderer.getLayer('lighting');
    const seen = new Set<string>();

    for (const light of this.lights.values()) {
      if (light.enabled === false) continue;
      seen.add(light.id);
      const radialTex = this.ensureRadialTexture(light.falloff ?? 1.0);

      let spr = this.lightSprites.get(light.id);
      if (!spr || spr.destroyed) {
        spr = new Sprite(radialTex);
        spr.label = `light:${light.id}`;
        spr.anchor.set(0.5);
        spr.blendMode = 'add';
        lightingLayer.addChild(spr);
        this.lightSprites.set(light.id, spr);
      } else if (spr.texture !== radialTex) {
        spr.texture = radialTex;
      }

      const flickerSpeed = light.flickerSpeed ?? 0;
      const flickerAmt = light.flickerAmount ?? 0;
      const flicker =
        flickerSpeed > 0
          ? 1 + Math.sin(this.elapsed * flickerSpeed + light.x * 0.03) * flickerAmt
          : 1;

      const proj = this.coordinates.project25D(light.x, light.y, light.z ?? 0);
      spr.position.set(proj.x, proj.y);
      spr.tint = light.color;
      spr.alpha = Math.min(1, light.intensity * flicker);
      const scale = ((light.radius * 2 * this.lightFalloff) / Math.max(1, radialTex.width));
      spr.scale.set(scale * (0.96 + 0.04 * flicker));
    }

    for (const [id, spr] of this.lightSprites.entries()) {
      if (!seen.has(id)) {
        spr.parent?.removeChild(spr);
        spr.destroy();
        this.lightSprites.delete(id);
      }
    }
  }

  private syncEntityLights(): void {
    if (!this.entities) return;
    const emitters = this.entities.query('transform', 'lightEmitter');
    const activeIds = new Set<string>();
    for (const entity of emitters) {
      const emitter = entity.getComponent<LightEmitterComponent>('lightEmitter');
      if (!emitter) continue;
      const worldTr = this.entities.getWorldTransform(entity);

      activeIds.add(emitter.lightId);
      this.lights.set(emitter.lightId, {
        id: emitter.lightId,
        x: worldTr.x,
        y: worldTr.y + emitter.offsetY,
        z: worldTr.z,
        color: emitter.color,
        radius: emitter.radius,
        intensity: emitter.intensity,
        flickerSpeed: emitter.flickerSpeed,
        flickerAmount: emitter.flickerAmount,
        falloff: emitter.falloff ?? 1.0,
        enabled: emitter.enabled && entity.visible,
      });
    }
    for (const key of Array.from(this.lights.keys())) {
      if (!activeIds.has(key) && !key.startsWith('scene_')) {
        this.lights.delete(key);
      }
    }
  }

  private ensureAmbientOverlay(): void {
    const screenFX = this.renderer.getLayer('screenFX');
    const diag = this.renderer.getDiagnostics();
    if (!this.ambientOverlay || this.ambientOverlay.destroyed) {
      this.ambientOverlay = new Graphics({ label: 'ambient-lighting-tint' });
      screenFX.addChildAt(this.ambientOverlay, 0);
    }
    this.ambientOverlay.clear();
    this.ambientOverlay.rect(0, 0, diag.width + 4, diag.height + 4);
    this.ambientOverlay.fill({ color: this.ambientColor, alpha: this.ambientAlpha });
    this.ambientOverlay.visible = this.enabled && this.ambientAlpha > 0.01;
  }

  private rebuildDirectionalShafts(): void {
    const lightingLayer = this.renderer.getLayer('lighting');
    if (!this.lightBeamLayer || this.lightBeamLayer.destroyed) {
      this.lightBeamLayer = new Container({ label: 'directional-shafts' });
      lightingLayer.addChild(this.lightBeamLayer);
    }
    this.lightBeamLayer.removeChildren();
    if (this.directionalIntensity <= 0.01) return;

    const reach = 340 * (0.65 + this.lightFalloff * 0.45);
    const dx = Math.cos(this.directionalAngle) * reach;
    const dy = Math.sin(this.directionalAngle) * reach;
    const spreadBoost = 1 + this.shadowSoftness * 0.75;
    const falloffAlpha = Math.min(1.35, 0.55 + this.lightFalloff * 0.45);

    for (let i = -1; i < 6; i++) {
      const bx = i * 380;
      const by = 40 + (Math.abs(i) % 2) * 140;
      const w = 126 + (Math.abs(i) % 3) * 26;
      const outerPad = (w * spreadBoost - w) * 0.5;

      // Soft outer atmospheric bloom shaft
      if (this.shadowSoftness > 0.04) {
        const outerBeam = new Graphics();
        outerBeam.poly([
          bx - outerPad,
          by,
          bx + w + outerPad,
          by,
          bx + w + outerPad * 1.4 + dx,
          by + Math.abs(dy) + reach,
          bx - outerPad * 1.4 + dx,
          by + Math.abs(dy) + reach,
        ]);
        outerBeam.fill({
          color: this.directionalColor,
          alpha: this.directionalIntensity * (0.12 + this.shadowSoftness * 0.16) * falloffAlpha,
        });
        outerBeam.blendMode = 'add';
        this.lightBeamLayer.addChild(outerBeam);
      }

      // Inner directional beam core
      const beam = new Graphics();
      beam.poly([bx, by, bx + w, by, bx + w + dx, by + Math.abs(dy) + reach, bx + dx, by + Math.abs(dy) + reach]);
      beam.fill({
        color: this.directionalColor,
        alpha: this.directionalIntensity * (0.38 - this.shadowSoftness * 0.14) * falloffAlpha,
      });
      beam.blendMode = 'add';
      this.lightBeamLayer.addChild(beam);
    }
  }

  private ensureRadialTexture(falloff = 1.0): Texture {
    const bucket = Math.round(Math.min(2.5, Math.max(0.25, falloff)) * 10) / 10;
    const cached = this.radialTextures.get(bucket);
    if (cached) return cached;

    if (typeof document !== 'undefined') {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createRadialGradient(
          size / 2,
          size / 2,
          0,
          size / 2,
          size / 2,
          size / 2
        );
        const exponent = 1.45 * bucket;
        const stops = [0, 0.14, 0.28, 0.45, 0.62, 0.78, 0.9, 1];
        for (const t of stops) {
          const alpha = t >= 1 ? 0 : Math.pow(1 - t, exponent);
          grad.addColorStop(t, `rgba(255,255,255,${alpha.toFixed(4)})`);
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
      }
      const tex = Texture.from(canvas);
      tex.label = `procedural-radial-light-${bucket}`;
      this.radialTextures.set(bucket, tex);
      return tex;
    }

    this.radialTextures.set(bucket, Texture.WHITE);
    return Texture.WHITE;
  }

  clear(): void {
    this.lights.clear();
    for (const spr of this.lightSprites.values()) {
      if (!spr.destroyed) spr.destroy();
    }
    this.lightSprites.clear();
    if (this.lightBeamLayer && !this.lightBeamLayer.destroyed) {
      this.lightBeamLayer.destroy({ children: true });
      this.lightBeamLayer = null;
    }
    if (this.ambientOverlay && !this.ambientOverlay.destroyed) {
      this.ambientOverlay.destroy();
      this.ambientOverlay = null;
    }
  }
}
