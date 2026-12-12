import { Graphics, Sprite } from 'pixi.js';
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

export interface MissingAssetRef {
  entityId: number;
  entityName: string;
  textureKey: string;
}

export class RenderSyncSystem {
  private sprites = new Map<number, Sprite>();
  private spriteLayers = new Map<number, RenderLayerId>();
  private shadows = new Map<number, Graphics>();
  private lastDepthRows: DepthSortDebugRow[] = [];
  private missingAssets: MissingAssetRef[] = [];
  private shadowOpacity = 0.42;
  private shadowLength = 1.0;
  private shadowAngle = -0.58;
  private shadowSoftness = 0.5;

  constructor(
    private readonly entities: EntityManager,
    private readonly renderer: IRenderBackend,
    private readonly world: World
  ) {}

  setShadowStyle(
    opacity: number,
    length: number,
    angleRad = this.shadowAngle,
    softness = this.shadowSoftness
  ): void {
    this.shadowOpacity = opacity;
    this.shadowLength = length;
    this.shadowAngle = angleRad;
    this.shadowSoftness = Math.min(1.0, Math.max(0.0, softness));
  }

  getSpriteForEntity(entityId: number): Sprite | undefined {
    return this.sprites.get(entityId);
  }

  getLastDepthOrder(): DepthSortDebugRow[] {
    return this.lastDepthRows;
  }

  getMissingTextureRefs(): MissingAssetRef[] {
    return this.missingAssets;
  }

  sync(): void {
    const activeEntities = this.entities.query('transform', 'sprite');
    const seenIds = new Set<number>();
    const depthItems: DepthSortable[] = [];
    const rows: DepthSortDebugRow[] = [];
    const missing: MissingAssetRef[] = [];

    for (const entity of activeEntities) {
      seenIds.add(entity.id);
      const spriteComp = entity.getComponent<SpriteComponent>('sprite');
      const depth = entity.getComponent<DepthComponent>('depth');
      const anim = entity.getComponent<AnimationComponent>('animation');
      if (!spriteComp) continue;

      const worldTr = this.entities.getWorldTransform(entity);
      const pixiSprite = this.ensureSprite(entity, spriteComp);
      if (!pixiSprite) continue;

      if (anim) {
        const frameTex = anim.player.getCurrentTexture();
        if (frameTex && pixiSprite.texture !== frameTex) {
          pixiSprite.texture = frameTex;
        }
      } else {
        const res = this.renderer.textures.getOrFallback(spriteComp.textureKey);
        if (res.missing) {
          missing.push({
            entityId: entity.id,
            entityName: entity.name,
            textureKey: spriteComp.textureKey,
          });
        }
        if (pixiSprite.texture !== res.texture) {
          pixiSprite.texture = res.texture;
        }
      }

      const projected = this.world.coordinates.project25D(worldTr.x, worldTr.y, worldTr.z);
      const perspScale = depth?.perspectiveScale
        ? this.world.coordinates.computePerspectiveScale(projected.y, this.world.camera.y, 1)
        : 1;

      pixiSprite.visible = entity.visible;
      pixiSprite.position.set(projected.x, projected.y);
      pixiSprite.rotation = worldTr.rotation;
      pixiSprite.tint = spriteComp.tint;
      pixiSprite.alpha = spriteComp.alpha;
      pixiSprite.anchor.set(spriteComp.anchorX, spriteComp.anchorY);
      pixiSprite.scale.set(
        (spriteComp.flipX ? -1 : 1) * worldTr.scaleX * perspScale,
        worldTr.scaleY * perspScale
      );

      const depthOffset = depth?.offset ?? 0;
      const layerBias = depth?.layerBias ?? 0;
      const zKey = this.world.depthSorter.computeDepthKey(projected.y, depthOffset, layerBias);
      const sortItem: DepthSortable = {
        id: entity.id,
        worldX: projected.x,
        worldY: projected.y,
        elevationZ: worldTr.z,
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
        elevationZ: worldTr.z,
        depthOffset,
        layerBias,
        zIndex: zKey,
      });

      if (depth?.castShadow) {
        this.syncShadow(entity, worldTr.x, worldTr.y, projected.x, worldTr.z, depth, perspScale);
      } else {
        const existingShadow = this.shadows.get(entity.id);
        if (existingShadow) {
          existingShadow.visible = false;
        }
      }
    }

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
    this.missingAssets = missing;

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

    const res = this.renderer.textures.getOrFallback(spriteComp.textureKey);
    const spr = new Sprite(res.texture);
    spr.label = `entity:${entity.id}:${entity.name}`;
    spr.anchor.set(spriteComp.anchorX, spriteComp.anchorY);
    this.renderer.getLayer(spriteComp.layer).addChild(spr);
    this.sprites.set(entity.id, spr);
    this.spriteLayers.set(entity.id, spriteComp.layer);
    return spr;
  }

  private syncShadow(
    entity: Entity,
    worldX: number,
    worldY: number,
    groundX: number,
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

    const dirX = Math.cos(this.shadowAngle) * 10 * (this.shadowLength - 0.5);
    const dirY = Math.sin(this.shadowAngle) * 3.5 * (this.shadowLength - 0.5);
    const soft = this.shadowSoftness;

    shadow.clear();
    if (soft > 0.03) {
      // Feathered outer atmospheric penumbra
      shadow.ellipse(
        dirX * (1 + soft * 0.18),
        dirY * (1 + soft * 0.18),
        depth.shadowRadiusX * this.shadowLength * (1.08 + soft * 0.62),
        depth.shadowRadiusY * (1.1 + soft * 0.48)
      );
      shadow.fill({ color: 0x04070e, alpha: 0.12 + soft * 0.24 });

      // Mid penumbra falloff
      shadow.ellipse(
        dirX * 0.72,
        dirY * 0.72,
        depth.shadowRadiusX * this.shadowLength * (0.96 + soft * 0.28),
        depth.shadowRadiusY * (1.02 + soft * 0.2)
      );
      shadow.fill({ color: 0x04070e, alpha: 0.34 + soft * 0.18 });
    }

    // Core contact shadow (sharp at low softness, diffused at high softness)
    shadow.ellipse(
      dirX * 0.4,
      dirY * 0.4,
      depth.shadowRadiusX * (0.72 + this.shadowLength * 0.28),
      depth.shadowRadiusY
    );
    shadow.fill({ color: 0x04070e, alpha: 0.94 - soft * 0.46 });

    const shrink = Math.max(0.45, 1 - elevationZ * 0.004);
    const groundProj = this.world.coordinates.project25D(worldX, worldY, 0);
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
    this.missingAssets = [];
  }
}
