import { Graphics, Sprite, Texture } from 'pixi.js';
import { IRenderBackend } from '../../rendering/Renderer';
import { RenderLayerId } from '../../rendering/RenderLayers';
import { DepthSortable } from '../../world/DepthSorter';
import { World } from '../../world/World';
import { Entity } from '../Entity';
import { EntityManager } from '../EntityManager';
import {
  AnimationComponent,
  DepthComponent,
  SpriteComponent,
  TransformComponent,
} from '../components';

export interface DepthSortDebugRow {
  entityId: number;
  name: string;
  layer: RenderLayerId;
  projectedY: number;
  elevationZ: number;
  depthOffset: number;
  layerBias: number;
  zIndex: number;
}

export class RenderSyncSystem {
  private sprites = new Map<number, Sprite>();
  private spriteLayers = new Map<number, RenderLayerId>();
  private shadows = new Map<number, Graphics>();
  private lastDepthRows: DepthSortDebugRow[] = [];
  private shadowOpacity = 0.42;
  private shadowLength = 1.0;

  constructor(
    private readonly entities: EntityManager,
    private readonly renderer: IRenderBackend,
    private readonly world: World
  ) {}

  setShadowStyle(opacity: number, length: number): void {
    this.shadowOpacity = opacity;
    this.shadowLength = length;
  }

  getSpriteForEntity(entityId: number): Sprite | undefined {
    return this.sprites.get(entityId);
  }

  getLastDepthOrder(): DepthSortDebugRow[] {
    return this.lastDepthRows;
  }

  sync(): void {
    const activeEntities = this.entities.query('transform', 'sprite');
    const seenIds = new Set<number>();
    const depthItems: DepthSortable[] = [];
    const rows: DepthSortDebugRow[] = [];

    for (const entity of activeEntities) {
      seenIds.add(entity.id);
      const transform = entity.getComponent<TransformComponent>('transform');
      const spriteComp = entity.getComponent<SpriteComponent>('sprite');
      const depth = entity.getComponent<DepthComponent>('depth');
      const anim = entity.getComponent<AnimationComponent>('animation');
      if (!transform || !spriteComp) continue;

      const pixiSprite = this.ensureSprite(entity, spriteComp);
      if (!pixiSprite) continue;

      if (anim) {
        const frameTex = anim.player.getCurrentTexture();
        if (frameTex && pixiSprite.texture !== frameTex) {
          pixiSprite.texture = frameTex;
        }
      } else {
        const tex = this.renderer.textures.get(spriteComp.textureKey);
        if (tex && pixiSprite.texture !== tex) {
          pixiSprite.texture = tex;
        }
      }

      const projected = this.world.coordinates.project25D(transform.x, transform.y, transform.z);
      const perspScale = depth?.perspectiveScale
        ? this.world.coordinates.computePerspectiveScale(projected.y, this.world.camera.y, 1)
        : 1;

      pixiSprite.visible = entity.visible;
      pixiSprite.position.set(projected.x, projected.y);
      pixiSprite.rotation = transform.rotation;
      pixiSprite.tint = spriteComp.tint;
      pixiSprite.alpha = spriteComp.alpha;
      pixiSprite.anchor.set(spriteComp.anchorX, spriteComp.anchorY);
      pixiSprite.scale.set(
        (spriteComp.flipX ? -1 : 1) * transform.scaleX * perspScale,
        transform.scaleY * perspScale
      );

      const depthOffset = depth?.offset ?? 0;
      const layerBias = depth?.layerBias ?? 0;
      const zKey = this.world.depthSorter.computeDepthKey(projected.y, depthOffset, layerBias);
      const sortItem: DepthSortable = {
        id: entity.id,
        worldX: projected.x,
        worldY: projected.y,
        elevationZ: transform.z,
        depthOffset,
        layerBias,
        zIndex: zKey,
      };
      depthItems.push(sortItem);
      pixiSprite.zIndex = zKey;

      rows.push({
        entityId: entity.id,
        name: entity.name,
        layer: spriteComp.layer,
        projectedY: projected.y,
        elevationZ: transform.z,
        depthOffset,
        layerBias,
        zIndex: zKey,
      });

      if (depth?.castShadow) {
        this.syncShadow(entity, projected.x, projected.y, transform.z, depth, perspScale);
      } else {
        const existingShadow = this.shadows.get(entity.id);
        if (existingShadow) {
          existingShadow.visible = false;
        }
      }
    }

    // Prune sprites for destroyed entities
    for (const [id, spr] of this.sprites.entries()) {
      if (!seenIds.has(id)) {
        spr.parent?.removeChild(spr);
        spr.destroy();
        this.sprites.delete(id);
        this.spriteLayers.delete(id);
      }
    }
    for (const [id, sh] of this.shadows.entries()) {
      if (!seenIds.has(id)) {
        sh.parent?.removeChild(sh);
        sh.destroy();
        this.shadows.delete(id);
      }
    }

    rows.sort((a, b) => a.zIndex - b.zIndex);
    this.lastDepthRows = rows;

    this.world.sortDepthLayer(depthItems, this.renderer.getLayer('world25D'));
    this.renderer.getLayer('foreground').sortableChildren = true;
    this.renderer.getLayer('foreground').sortChildren();
    this.renderer.getLayer('decals').sortableChildren = true;
    this.renderer.getLayer('decals').sortChildren();
  }

  private ensureSprite(entity: Entity, spriteComp: SpriteComponent): Sprite | null {
    const existing = this.sprites.get(entity.id);
    if (existing && !existing.destroyed) {
      const prevLayer = this.spriteLayers.get(entity.id);
      if (prevLayer !== spriteComp.layer) {
        existing.parent?.removeChild(existing);
        this.renderer.getLayer(spriteComp.layer).addChild(existing);
        this.spriteLayers.set(entity.id, spriteComp.layer);
      }
      return existing;
    }

    const texture = this.renderer.textures.get(spriteComp.textureKey) ?? Texture.WHITE;
    const spr = new Sprite(texture);
    spr.label = `entity:${entity.id}:${entity.name}`;
    spr.anchor.set(spriteComp.anchorX, spriteComp.anchorY);
    this.renderer.getLayer(spriteComp.layer).addChild(spr);
    this.sprites.set(entity.id, spr);
    this.spriteLayers.set(entity.id, spriteComp.layer);
    return spr;
  }

  private syncShadow(
    entity: Entity,
    groundX: number,
    _groundY: number,
    elevationZ: number,
    depth: DepthComponent,
    perspScale: number
  ): void {
    let shadow = this.shadows.get(entity.id);
    if (!shadow || shadow.destroyed) {
      shadow = new Graphics({ label: `shadow:${entity.id}` });
      this.renderer.getLayer('shadows').addChild(shadow);
      this.shadows.set(entity.id, shadow);
    }

    shadow.clear();
    shadow.ellipse(0, 0, depth.shadowRadiusX * this.shadowLength, depth.shadowRadiusY);
    shadow.fill({ color: 0x050810, alpha: 1 });

    const shrink = Math.max(0.45, 1 - elevationZ * 0.004);
    const tr = entity.getComponent<TransformComponent>('transform');
    const groundProj = this.world.coordinates.project25D(tr?.x ?? 0, tr?.y ?? 0, 0);
    shadow.visible = entity.visible;
    shadow.position.set(groundX, groundProj.y + 2);
    shadow.scale.set(perspScale * shrink, perspScale * shrink);
    shadow.alpha = this.shadowOpacity * shrink;
  }

  clear(): void {
    for (const spr of this.sprites.values()) {
      if (!spr.destroyed) spr.destroy();
    }
    for (const sh of this.shadows.values()) {
      if (!sh.destroyed) sh.destroy();
    }
    this.sprites.clear();
    this.spriteLayers.clear();
    this.shadows.clear();
    this.lastDepthRows = [];
  }
}
