import { AnimatedSprite, Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import { RenderLayerId } from './RenderLayers';

export interface RenderNodeHandle {
  readonly id: string;
  layer: RenderLayerId;
  x: number;
  y: number;
  zIndex: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  tint: number;
  visible: boolean;
  anchorX: number;
  anchorY: number;
  setTexture(texture: Texture): void;
  setBlendMode(mode: 'normal' | 'add' | 'multiply' | 'screen'): void;
  destroy(): void;
}

export class PixiSpriteHandle implements RenderNodeHandle {
  public layer: RenderLayerId;

  constructor(
    public readonly id: string,
    public readonly displayObject: Sprite | TilingSprite | AnimatedSprite | Container,
    layer: RenderLayerId
  ) {
    this.layer = layer;
  }

  get x(): number {
    return this.displayObject.x;
  }
  set x(v: number) {
    this.displayObject.x = v;
  }

  get y(): number {
    return this.displayObject.y;
  }
  set y(v: number) {
    this.displayObject.y = v;
  }

  get zIndex(): number {
    return this.displayObject.zIndex;
  }
  set zIndex(v: number) {
    this.displayObject.zIndex = v;
  }

  get scaleX(): number {
    return this.displayObject.scale.x;
  }
  set scaleX(v: number) {
    this.displayObject.scale.x = v;
  }

  get scaleY(): number {
    return this.displayObject.scale.y;
  }
  set scaleY(v: number) {
    this.displayObject.scale.y = v;
  }

  get rotation(): number {
    return this.displayObject.rotation;
  }
  set rotation(v: number) {
    this.displayObject.rotation = v;
  }

  get alpha(): number {
    return this.displayObject.alpha;
  }
  set alpha(v: number) {
    this.displayObject.alpha = v;
  }

  get tint(): number {
    return 'tint' in this.displayObject ? Number(this.displayObject.tint) : 0xffffff;
  }
  set tint(v: number) {
    if ('tint' in this.displayObject) {
      this.displayObject.tint = v;
    }
  }

  get visible(): boolean {
    return this.displayObject.visible;
  }
  set visible(v: boolean) {
    this.displayObject.visible = v;
  }

  get anchorX(): number {
    return 'anchor' in this.displayObject ? this.displayObject.anchor.x : 0;
  }
  set anchorX(v: number) {
    if ('anchor' in this.displayObject) {
      this.displayObject.anchor.x = v;
    }
  }

  get anchorY(): number {
    return 'anchor' in this.displayObject ? this.displayObject.anchor.y : 0;
  }
  set anchorY(v: number) {
    if ('anchor' in this.displayObject) {
      this.displayObject.anchor.y = v;
    }
  }

  setTexture(texture: Texture): void {
    if ('texture' in this.displayObject) {
      this.displayObject.texture = texture;
    }
  }

  setBlendMode(mode: 'normal' | 'add' | 'multiply' | 'screen'): void {
    this.displayObject.blendMode = mode;
  }

  destroy(): void {
    this.displayObject.removeFromParent();
    this.displayObject.destroy();
  }
}

export class SpriteRenderer {
  private handles = new Map<string, PixiSpriteHandle>();
  private nextId = 1;

  createSprite(
    texture: Texture,
    layer: RenderLayerId = 'world25D',
    id?: string
  ): PixiSpriteHandle {
    const resolvedId = id ?? `sprite_${this.nextId++}`;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    const handle = new PixiSpriteHandle(resolvedId, sprite, layer);
    this.handles.set(resolvedId, handle);
    return handle;
  }

  createTilingSprite(
    texture: Texture,
    width: number,
    height: number,
    layer: RenderLayerId = 'ground',
    id?: string
  ): PixiSpriteHandle {
    const resolvedId = id ?? `tiling_${this.nextId++}`;
    const sprite = new TilingSprite({ texture, width, height });
    const handle = new PixiSpriteHandle(resolvedId, sprite, layer);
    this.handles.set(resolvedId, handle);
    return handle;
  }

  get(id: string): PixiSpriteHandle | undefined {
    return this.handles.get(id);
  }

  remove(id: string): boolean {
    const handle = this.handles.get(id);
    if (!handle) return false;
    handle.destroy();
    this.handles.delete(id);
    return true;
  }

  getActiveCount(): number {
    let count = 0;
    for (const h of this.handles.values()) {
      if (h.visible) count++;
    }
    return count;
  }

  list(): readonly PixiSpriteHandle[] {
    return Array.from(this.handles.values());
  }

  clear(): void {
    for (const handle of this.handles.values()) {
      handle.destroy();
    }
    this.handles.clear();
  }
}
