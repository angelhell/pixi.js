export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export type RendererPreference = 'webgl' | 'webgpu';

export type ProjectionMode = 'topdown-25d' | 'isometric';

export interface QualitySettings {
  preset: QualityPreset;
  resolutionScale: number;
  antialias: boolean;
  maxParticles: number;
  enableBloom: boolean;
  enableFog: boolean;
  enableDynamicLighting: boolean;
  enableSoftShadows: boolean;
  enableColorGrading: boolean;
}

export const QUALITY_PRESETS: Record<QualityPreset, QualitySettings> = {
  low: {
    preset: 'low',
    resolutionScale: 0.75,
    antialias: false,
    maxParticles: 60,
    enableBloom: false,
    enableFog: false,
    enableDynamicLighting: false,
    enableSoftShadows: false,
    enableColorGrading: false,
  },
  medium: {
    preset: 'medium',
    resolutionScale: 1,
    antialias: false,
    maxParticles: 160,
    enableBloom: false,
    enableFog: true,
    enableDynamicLighting: true,
    enableSoftShadows: true,
    enableColorGrading: true,
  },
  high: {
    preset: 'high',
    resolutionScale: 1,
    antialias: true,
    maxParticles: 320,
    enableBloom: true,
    enableFog: true,
    enableDynamicLighting: true,
    enableSoftShadows: true,
    enableColorGrading: true,
  },
  ultra: {
    preset: 'ultra',
    resolutionScale: 1.5,
    antialias: true,
    maxParticles: 600,
    enableBloom: true,
    enableFog: true,
    enableDynamicLighting: true,
    enableSoftShadows: true,
    enableColorGrading: true,
  },
};

export interface EngineConfig {
  title: string;
  mountElement?: HTMLElement | null;
  width: number;
  height: number;
  backgroundColor: number;
  rendererPreference: RendererPreference;
  fixedTimeStep: number;
  maxFrameDelta: number;
  timeScale: number;
  projectionMode: ProjectionMode;
  elevationScale: number;
  perspectiveFactor: number;
  enablePhysics: boolean;
  enableAudio: boolean;
  enableDevTools: boolean;
  quality: QualityPreset;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  title: 'Pixi 2.5D Engine',
  mountElement: null,
  width: 1280,
  height: 720,
  backgroundColor: 0x0d131a,
  rendererPreference: 'webgl',
  fixedTimeStep: 1 / 60,
  maxFrameDelta: 0.1,
  timeScale: 1,
  projectionMode: 'topdown-25d',
  elevationScale: 1,
  perspectiveFactor: 0.00045,
  enablePhysics: true,
  enableAudio: true,
  enableDevTools: true,
  quality: 'high',
};

export function resolveEngineConfig(partial?: Partial<EngineConfig>): EngineConfig {
  return {
    ...DEFAULT_ENGINE_CONFIG,
    ...partial,
  };
}
