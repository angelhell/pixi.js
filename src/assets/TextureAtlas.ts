import { Rectangle, Texture } from 'pixi.js';

export interface AtlasFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteSheetJSON {
  frames: Record<
    string,
    {
      frame: AtlasFrameRect;
      rotated?: boolean;
      trimmed?: boolean;
      spriteSourceSize?: AtlasFrameRect;
      sourceSize?: { w: number; h: number };
      anchor?: { x: number; y: number };
    }
  >;
  animations?: Record<string, string[]>;
  meta?: {
    image?: string;
    size?: { w: number; h: number };
    scale?: string;
  };
}

export class TextureAtlas {
  public readonly frames = new Map<string, Texture>();
  public readonly animations = new Map<string, Texture[]>();
  private readonly animationFrameNames = new Map<string, string[]>();

  constructor(
    public readonly id: string,
    public readonly baseTexture: Texture,
    sheet?: SpriteSheetJSON
  ) {
    if (sheet) {
      this.parseSheet(sheet);
    }
  }

  parseSheet(sheet: SpriteSheetJSON): void {
    for (const [name, data] of Object.entries(sheet.frames)) {
      const f = data.frame;
      const frameTexture = new Texture({
        source: this.baseTexture.source,
        frame: new Rectangle(f.x, f.y, f.w, f.h),
        defaultAnchor: data.anchor,
        label: `${this.id}:${name}`,
      });
      this.frames.set(name, frameTexture);
    }

    if (sheet.animations) {
      for (const [animName, frameNames] of Object.entries(sheet.animations)) {
        const list: Texture[] = [];
        const validNames: string[] = [];
        for (const frameName of frameNames) {
          const tex = this.frames.get(frameName);
          if (tex) {
            list.push(tex);
            validNames.push(frameName);
          }
        }
        this.animations.set(animName, list);
        this.animationFrameNames.set(animName, validNames);
      }
    }
  }

  sliceGrid(
    prefix: string,
    frameWidth: number,
    frameHeight: number,
    columns: number,
    rows: number,
    anchor = { x: 0.5, y: 0.85 }
  ): Texture[] {
    const created: Texture[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const idx = r * columns + c;
        const name = `${prefix}_${idx}`;
        const tex = new Texture({
          source: this.baseTexture.source,
          frame: new Rectangle(c * frameWidth, r * frameHeight, frameWidth, frameHeight),
          defaultAnchor: anchor,
          label: `${this.id}:${name}`,
        });
        this.frames.set(name, tex);
        created.push(tex);
      }
    }
    return created;
  }

  getFrame(name: string): Texture | undefined {
    return this.frames.get(name);
  }

  getAnimationFrames(name: string): Texture[] {
    return this.animations.get(name) ?? [];
  }

  frameNamesByClip(name: string): string[] {
    return this.animationFrameNames.get(name) ?? [];
  }

  listFrameNames(): string[] {
    return Array.from(this.frames.keys());
  }

  destroy(): void {
    for (const tex of this.frames.values()) {
      tex.destroy(false);
    }
    this.frames.clear();
    this.animations.clear();
  }
}
