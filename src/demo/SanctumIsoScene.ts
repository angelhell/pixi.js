import { Sprite, Texture } from 'pixi.js';
import {
  createCollider,
  createDepth,
  createInteraction,
  createLightEmitter,
  createSprite,
  createTransform,
  LightEmitterComponent,
  MovementComponent,
  SpriteComponent,
  TransformComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { ParsedTiledMap } from '../world/TiledLoader';
import { Scene, SceneContext } from '../world/Scene';
import { buildSanctumIsoTiledMap } from './DemoMaps';
import { createHeroEntity, DemoSceneServices } from './ElderwoodScene';

export class SanctumIsoScene extends Scene {
  private mapData: ParsedTiledMap | null = null;
  private activatedShrines = new Set<string>();
  private totalShrines = 0;

  constructor() {
    super({ id: 'sanctum', name: 'Sanctum Courtyard (Iso)', projectionMode: 'isometric' });
  }

  protected override async onLoad(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as unknown as DemoSceneServices;
    this.mapData = ctx.world.tiled.parse(buildSanctumIsoTiledMap(), 'sanctum');
    ctx.world.coordinates.iso.tileWidth = this.mapData.tileWidth;
    ctx.world.coordinates.iso.tileHeight = this.mapData.tileHeight;
    ctx.world.coordinates.iso.originX = 0;
    ctx.world.coordinates.iso.originY = 120;
    ctx.world.setActiveMap(this.mapData);
    svc.movementSystem.setWorldBounds(0.6, 0.6, this.mapData.width - 1.2, this.mapData.height - 1.2);
  }

  protected override async onEnter(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as unknown as DemoSceneServices;
    const map = this.mapData;
    if (!map) return;

    this.totalShrines = 0;

    // 1. Skybox backdrop
    const skyLayer = ctx.renderer.getLayer('skybox');
    skyLayer.removeChildren();
    const skyTex = svc.assets.getTexture('sky_sanctum') ?? Texture.WHITE;
    const skySprite = new Sprite(skyTex);
    skySprite.width = ctx.engine.config.width;
    skySprite.height = ctx.engine.config.height;
    skySprite.alpha = 0.68;
    skyLayer.addChild(skySprite);

    // 2. Isometric ground tiles sorted back-to-front (r + c)
    const groundLayer = ctx.renderer.getLayer('ground');
    const stoneTex = svc.assets.getTexture('iso_stone') ?? Texture.WHITE;
    const mossTex = svc.assets.getTexture('iso_moss') ?? Texture.WHITE;
    const tileLayer = map.tileLayers[0];
    if (tileLayer) {
      for (let r = 0; r < tileLayer.height; r++) {
        for (let c = 0; c < tileLayer.width; c++) {
          const gid = tileLayer.data[r * tileLayer.width + c] ?? 1;
          const tile = new Sprite(gid === 1 ? stoneTex : mossTex);
          tile.anchor.set(0.5, 0.04);
          const pos = ctx.world.coordinates.worldToIso(c, r);
          tile.position.set(pos.x, pos.y);
          groundLayer.addChild(tile);
        }
      }
    }

    // 3. Golden-hour lighting & grading
    svc.lighting.setAmbient(0x160f24, 0.24);
    svc.lighting.setDirectionalLight(-0.45, 0xfbbf24, 0.22);
    svc.fog.setColorGradePreset('golden');
    svc.fog.setDensity(0.16);
    svc.fog.applyQuality(ctx.engine.getQuality());
    svc.lighting.applyQuality(ctx.engine.getQuality());
    svc.particles.firefliesEnabled = true;
    svc.particles.dustEnabled = true;

    // 4. Isometric objects
    let spawnX = 5.5;
    let spawnY = 5.5;
    const objLayer = map.objectLayers[0];
    if (objLayer) {
      for (const obj of objLayer.objects) {
        if (obj.kind === 'spawn') {
          spawnX = obj.x;
          spawnY = obj.y;
        } else if (obj.kind === 'pillar') {
          const p = svc.entities.createEntity(obj.name, 'architecture');
          p.addComponent(createTransform(obj.x, obj.y, 0, 1.05, 1.05));
          p.addComponent(createDepth({ offset: 4, castShadow: true, shadowRadiusX: 22, shadowRadiusY: 9 }));
          p.addComponent(createSprite('ruin_pillar', { anchorX: 0.5, anchorY: 0.88 }));
          p.addComponent(
            createCollider({
              bodyId: `iso_pillar_${obj.id}`,
              shape: 'circle',
              width: 32,
              height: 32,
              radius: 18,
              offsetX: 0,
              offsetY: -4,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            })
          );
        } else if (obj.kind === 'lantern') {
          const l = svc.entities.createEntity(obj.name, 'light');
          l.addComponent(createTransform(obj.x, obj.y, 0, 1.0, 1.0));
          l.addComponent(createDepth({ offset: 2, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 }));
          l.addComponent(createSprite('lantern_post', { anchorX: 0.5, anchorY: 0.92 }));
          l.addComponent(
            createLightEmitter({
              lightId: `iso_lantern_${obj.id}`,
              color: 0xf59e0b,
              radius: 220,
              intensity: 0.72,
              offsetY: -70,
              flickerSpeed: 6.5,
              flickerAmount: 0.12,
            })
          );
        } else if (obj.kind === 'shrine') {
          this.totalShrines++;
          const lit = this.activatedShrines.has(obj.name);
          const shrine = svc.entities.createEntity(obj.name, 'shrine');
          shrine.addComponent(createTransform(obj.x, obj.y, 0, 1.1, 1.1));
          shrine.addComponent(createDepth({ offset: 4, castShadow: true, shadowRadiusX: 26, shadowRadiusY: 10 }));
          shrine.addComponent(createSprite(lit ? 'shrine_lit' : 'shrine_dormant', { anchorX: 0.5, anchorY: 0.88 }));
          shrine.addComponent(
            createLightEmitter({
              lightId: `iso_shrine_${obj.id}`,
              color: lit ? 0x38bdf8 : 0x94a3b8,
              radius: lit ? 245 : 115,
              intensity: lit ? 0.85 : 0.25,
              offsetY: -50,
            })
          );
          shrine.addComponent(
            createInteraction({
              prompt: lit ? `${obj.name} Resonating` : `Activate ${obj.name} [E]`,
              action: 'awaken_shrine',
              radius: 90,
              activated: lit,
              onInteract: () => {
                this.activateShrine(shrine, obj.name, svc, ctx);
              },
            })
          );
        }
      }
    }

    const hero = createHeroEntity(svc.entities, svc.assets, spawnX, spawnY);
    const heroTr = hero.getComponent<TransformComponent>('transform');
    const heroMove = hero.getComponent<MovementComponent>('movement');
    if (heroTr) {
      ctx.world.cameraController.follow(
        {
          get x() {
            return ctx.world.coordinates.worldToIso(heroTr.x, heroTr.y).x;
          },
          get y() {
            return ctx.world.coordinates.worldToIso(heroTr.x, heroTr.y).y - 20;
          },
          get vx() {
            return heroMove?.vx ?? 0;
          },
          get vy() {
            return heroMove?.vy ?? 0;
          },
        },
        true
      );
    }

    svc.physicsSync.syncBodiesFromEntities();
    svc.renderSync.sync();
    svc.onShrineProgress?.(Array.from(this.activatedShrines), this.totalShrines);
    svc.audio.play('ambient_sanctum');
  }

  private activateShrine(
    shrine: Entity,
    name: string,
    svc: DemoSceneServices,
    ctx: SceneContext
  ): void {
    const spr = shrine.getComponent<SpriteComponent>('sprite');
    const light = shrine.getComponent<LightEmitterComponent>('lightEmitter');
    const tr = shrine.getComponent<TransformComponent>('transform');

    this.activatedShrines.add(name);
    if (spr) spr.textureKey = 'shrine_lit';
    if (light) {
      light.color = 0x38bdf8;
      light.radius = 250;
      light.intensity = 0.88;
    }
    if (tr) {
      const iso = ctx.world.coordinates.worldToIso(tr.x, tr.y);
      svc.particles.emitBurst(iso.x, iso.y - 45, 0xfbbf24, 24, ctx.engine.getQuality().maxParticles);
    }
    ctx.world.cameraController.effects.addShake(0.4);
    svc.audio.play('shrine_activate');
    svc.onShrineProgress?.(Array.from(this.activatedShrines), this.totalShrines);
  }

  protected override onUpdate(_dt: number, _elapsed: number, ctx: SceneContext): void {
    const sky = ctx.renderer.getLayer('skybox').children[0];
    if (sky) {
      sky.width = ctx.engine.config.width;
      sky.height = ctx.engine.config.height;
    }
  }

  protected override async onExit(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as unknown as DemoSceneServices;
    svc.audio.stop('ambient_sanctum');
    svc.entities.clear();
    svc.physics.clear();
    svc.physicsSync.clear();
    svc.renderSync.clear();
    svc.lighting.clear();
    svc.particles.clear();
    ctx.renderer.getLayer('skybox').removeChildren();
  }
}
