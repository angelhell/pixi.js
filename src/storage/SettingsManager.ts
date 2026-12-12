import { QualityPreset } from '../core/EngineConfig';
import { InputAction } from '../input/InputManager';

export interface WorkspaceLayoutSettings {
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  leftVisible: boolean;
  rightVisible: boolean;
  bottomCollapsed: boolean;
  activeTab: string;
  gridEnabled: boolean;
  snapEnabled: boolean;
  gridSize: number;
}

export interface EngineSettingsJSON {
  version: number;
  quality: QualityPreset;
  audio: {
    master: number;
    bgm: number;
    ambient: number;
    sfx: number;
    muted: boolean;
  };
  display: {
    cameraZoom: number;
    weatherEnabled: boolean;
    gradingPreset: 'twilight' | 'golden' | 'storm' | 'clear';
  };
  controls: Partial<Record<InputAction, string[]>>;
  layout?: WorkspaceLayoutSettings;
}

export const DEFAULT_LAYOUT_SETTINGS: WorkspaceLayoutSettings = {
  leftWidth: 268,
  rightWidth: 320,
  bottomHeight: 236,
  leftVisible: true,
  rightVisible: true,
  bottomCollapsed: false,
  activeTab: 'assets',
  gridEnabled: true,
  snapEnabled: true,
  gridSize: 32,
};

export const DEFAULT_SETTINGS: EngineSettingsJSON = {
  version: 1,
  quality: 'high',
  audio: {
    master: 0.85,
    bgm: 0.65,
    ambient: 0.55,
    sfx: 0.8,
    muted: false,
  },
  display: {
    cameraZoom: 1,
    weatherEnabled: true,
    gradingPreset: 'twilight',
  },
  controls: {},
  layout: { ...DEFAULT_LAYOUT_SETTINGS },
};

export class SettingsManager {
  private current: EngineSettingsJSON;
  private readonly storageKey: string;

  constructor(storageKey = 'pixi25d_engine_settings') {
    this.storageKey = storageKey;
    this.current = structuredClone(DEFAULT_SETTINGS);
  }

  getSettings(): EngineSettingsJSON {
    return structuredClone(this.current);
  }

  update(patch: Partial<EngineSettingsJSON>): EngineSettingsJSON {
    this.current = {
      ...this.current,
      ...patch,
      audio: { ...this.current.audio, ...(patch.audio ?? {}) },
      display: { ...this.current.display, ...(patch.display ?? {}) },
      controls: { ...this.current.controls, ...(patch.controls ?? {}) },
      layout: {
        ...(this.current.layout ?? DEFAULT_LAYOUT_SETTINGS),
        ...(patch.layout ?? {}),
      },
    };
    return this.getSettings();
  }

  exportJSON(pretty = true): string {
    return JSON.stringify(this.current, null, pretty ? 2 : 0);
  }

  importJSON(json: string): EngineSettingsJSON {
    const parsed = JSON.parse(json) as Partial<EngineSettingsJSON>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.version !== 'number') {
      throw new Error('Invalid settings JSON: missing numeric version.');
    }
    return this.update({
      version: parsed.version,
      quality: parsed.quality ?? this.current.quality,
      audio: parsed.audio,
      display: parsed.display,
      controls: parsed.controls,
      layout: parsed.layout,
    });
  }

  persist(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.storageKey, this.exportJSON(false));
    }
  }

  restore(): EngineSettingsJSON {
    if (typeof localStorage === 'undefined') {
      return this.getSettings();
    }
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) return this.getSettings();
    try {
      return this.importJSON(raw);
    } catch {
      return this.getSettings();
    }
  }
}
