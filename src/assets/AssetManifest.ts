import { SpriteAnimationMetadata } from '../animation/SpriteAnimation';

export type AssetKind = 'texture' | 'spritesheet' | 'json' | 'audio' | 'font' | 'map';

export interface AssetEntry {
  id: string;
  kind: AssetKind;
  src: string;
  group: string;
  metadata?: Record<string, unknown>;
  animations?: SpriteAnimationMetadata[];
}

export interface AssetManifest {
  version: string;
  assets: AssetEntry[];
}
