import { Sprite, Texture, TilingSprite } from 'pixi.js';
import { AnimationStateMachine } from '../animation/AnimationStateMachine';
import { SpriteAnimationPlayer } from '../animation/SpriteAnimation';
import { AssetManager } from '../assets/AssetManager';
import { AudioManager } from '../audio/AudioManager';
import { FogSystem } from '../effects/Fog/FogSystem';
import { LightingSystem } from '../effects/Lighting/LightingSystem';
import { ParticleSystem } from '../effects/Particles/ParticleSystem';
import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import {
  AnimationComponent,
  createCollider,
  createDepth,
  createInteraction,
  createLightEmitter,
  createMovement,
  createSprite,
  createTransform,
  LightEmitterComponent,
  MovementComponent,
  SpriteComponent,
  TransformComponent,
} from '../entities/components';
import { MovementSystem } from '../entities/systems/MovementSystem';
import { PhysicsSyncSystem } from '../entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from '../entities/systems/RenderSyncSystem';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { ParsedTiledMap } from '../world/TiledLoader';
import { Scene, SceneContext } from '../world/Scene';
import { buildElderwoodTiledMap } from './DemoMaps';

export interface DemoSceneServices {
  entities: EntityManager;
  physics: PhysicsWorld;
  assets: AssetManager;
  lighting: LightingSystem;
  particles: ParticleSystem;
  fog: FogSystem;
  audio: AudioManager;
  movementSystem: MovementSystem;
  physicsSync: PhysicsSyncSystem;
  renderSync: RenderSyncSystem;
  onShrineProgress?: (activatedIds: string[], total: number) => void;
}

export function createHeroEntity(
  entities: EntityManager,
  assets: AssetManager,
  x: number,
  y: number
): Entity {
  const atlas = assets.getAtlas('hero');
  const hero = entities.createEntity('Wanderer', 'player');

  hero.addComponent(createTransform(x, y, 0, 1.15, 1.15));
  hero.addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 16, shadowRadiusY: 6 }));
  hero.addComponent(
    createSprite('hero:idle_0', {
      layer: 'world25D',
      anchorX: 0.5,
      anchorY: 0.88,
    })
  );
  hero.addComponent(createMovement({ isPlayerControlled: true, walkSpeed: 185, runSpeed: 295, dashSpeed: 540 }));
  hero.addComponent(
    createCollider({
      bodyId: 'hero_body',
      shape: 'circle',
      width: 26,
      height: 26,
      radius: 14,
      offsetX: 0,
      offsetY: -4,
      isStatic: false,
      isSensor: false,
      layer: 'PLAYER',
    })
  );
  hero.addComponent(
    createLightEmitter({
      lightId: 'hero_lantern_aura',
      color: 0xfbbf24,
      radius: 175,
      intensity: 0.62,
      offsetY: -36,
      flickerSpeed: 6,
      flickerAmount: 0.1,
    })
  );

  const player = new SpriteAnimationPlayer();
  if (atlas) {
    player.addClip({ name: 'idle', frames: atlas.getAnimationFrames('idle'), fps: 6, loop: true });
    player.addClip({ name: 'walk', frames: atlas.getAnimationFrames('walk'), fps: 10, loop: true });
    player.addClip({ name: 'run', frames: atlas.getAnimationFrames('run'), fps: 13, loop: true });
    player.addClip({ name: 'interact', frames: atlas.getAnimationFrames('interact'), fps: 9, loop: false });
    player.addClip({ name: 'dash', frames: atlas.getAnimationFrames('dash'), fps: 12, loop: true });
  }
  player.play('idle');

  const sm = new AnimationStateMachine('idle');
  sm.defineState({ name: 'idle', clipName: 'idle', speedScale: 1 });
  sm.defineState({ name: 'walk', clipName: 'walk', speedScale: 1 });
  sm.defineState({ name: 'run', clipName: 'run', speedScale: 1.1 });
  sm.defineState({ name: 'dash', clipName: 'dash', speedScale: 1.2 });
  sm.defineState({ name: 'interact', clipName: 'interact', speedScale: 1, lockedUntilComplete: true, minDuration: 0.25 });

  const animComp: AnimationComponent = { type: 'animation', player, stateMachine: sm };
  hero.addComponent(animComp);
  return hero;
}

export class ElderwoodScene extends Scene {
  private mapData: ParsedTiledMap | null = null;
  private activatedShrines = new Set<string>();
  private totalShrines = 0;
  private customTiledOverride: ParsedTiledMap | null = null;

  constructor() {
    super({ id: 'elderwood', name: 'Elderwood Ruin', projectionMode: 'topdown-25d' });
  }

  setCustomMap(map: ParsedTiledMap): void {
    this.customTiledOverride = map;
  }

  getActivatedShrines(): string[] {
    return Array.from(this.activatedShrines);
  }

  setActivatedShrines(ids: string[]): void {
    this.activatedShrines = new Set(ids);
  }

  protected override async onLoad(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as unknown as DemoSceneServices;
    this.mapData =
      this.customTiledOverride ?? ctx.world.tiled.parse(buildElderwoodTiledMap(), 'elderwood');
    this.customTiledOverride = null;

    ctx.world.setActiveMap(this.mapData);
    svc.movementSystem.setWorldBounds(48, 64, this.mapData.pixelWidth - 48, this.mapData.pixelHeight - 48);
  }

  protected override async onEnter(ctx: SceneContext): Promise<void> {
    const svc = ctx.services as unknown as DemoSceneServices;
    const map = this.mapData;
    if (!map) return;

    this.totalShrines = 0;

    // 1. Skybox backdrop
    const skyLayer = ctx.renderer.getLayer('skybox');
    skyLayer.removeChildren();
    const skyTex = svc.assets.getTexture('sky_elderwood') ?? Texture.WHITE;
    const skySprite = new Sprite(skyTex);
    skySprite.label = 'skybox-elderwood';
    skySprite.width = ctx.engine.config.width;
    skySprite.height = ctx.engine.config.height;
    skySprite.alpha = 0.65;
    skyLayer.addChild(skySprite);

    // 2. Parallax far & mid ridges
    ctx.world.layers.setParallaxFactor('parallaxFar', 0.22, 0.14);
    ctx.world.layers.setParallaxFactor('parallaxMid', 0.45, 0.25);

    const ridgeTex = svc.assets.getTexture('parallax_ridges');
    if (ridgeTex) {
      const far = new TilingSprite({ texture: ridgeTex, width: map.pixelWidth, height: 280 });
      far.position.set(0, 60);
      far.alpha = 0.55;
      ctx.renderer.getLayer('parallaxFar').addChild(far);
    }
    const treeLineTex = svc.assets.getTexture('parallax_treeline');
    if (treeLineTex) {
      const mid = new TilingSprite({ texture: treeLineTex, width: map.pixelWidth, height: 260 });
      mid.position.set(0, 120);
      mid.alpha = 0.6;
      ctx.renderer.getLayer('parallaxMid').addChild(mid);
    }

    // 3. Ground tile layer from Tiled map
    const groundLayer = ctx.renderer.getLayer('ground');
    const mossTex = svc.assets.getTexture('ground_moss') ?? Texture.WHITE;
    const cobbleTex = svc.assets.getTexture('ground_cobble') ?? Texture.WHITE;
    const tileLayer = map.tileLayers[0];
    if (tileLayer) {
      for (let r = 0; r < tileLayer.height; r++) {
        for (let c = 0; c < tileLayer.width; c++) {
          const gid = tileLayer.data[r * tileLayer.width + c] ?? 1;
          const tile = new Sprite(gid === 2 ? cobbleTex : mossTex);
          tile.width = map.tileWidth;
          tile.height = map.tileHeight;
          tile.position.set(c * map.tileWidth, r * map.tileHeight);
          groundLayer.addChild(tile);
        }
      }
    }

    // 4. Lighting & Fog atmosphere
    svc.lighting.setAmbient(0x071022, 0.36);
    svc.lighting.setDirectionalLight(-0.62, 0x7dd3fc, 0.18);
    svc.fog.setColorGradePreset('twilight');
    svc.fog.setDensity(0.22);
    svc.fog.applyQuality(ctx.engine.getQuality());
    svc.lighting.applyQuality(ctx.engine.getQuality());
    svc.particles.firefliesEnabled = true;
    svc.particles.dustEnabled = true;

    // 5. Spawn Tiled objects
    let spawnX = map.pixelWidth * 0.5;
    let spawnY = map.pixelHeight * 0.52;

    const objLayer = map.objectLayers[0];
    if (objLayer) {
      for (const obj of objLayer.objects) {
        if (obj.kind === 'spawn') {
          spawnX = obj.x;
          spawnY = obj.y;
        } else if (obj.kind === 'tree') {
          const tree = svc.entities.createEntity(obj.name, 'prop');
          tree.addComponent(createTransform(obj.x, obj.y, 0, 1.15, 1.15));
          tree.addComponent(createDepth({ offset: 4, perspectiveScale: true, castShadow: true, shadowRadiusX: 34, shadowRadiusY: 12 }));
          tree.addComponent(createSprite('elder_tree', { anchorX: 0.5, anchorY: 0.92 }));
          tree.addComponent(
            createCollider({
              bodyId: `tree_${obj.id}`,
              shape: 'circle',
              width: 30,
              height: 30,
              radius: 16,
              offsetX: 0,
              offsetY: -8,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            })
          );
        } else if (obj.kind === 'pillar') {
          const pillar = svc.entities.createEntity(obj.name, 'architecture');
          pillar.addComponent(createTransform(obj.x, obj.y, 0, 1.1, 1.1));
          pillar.addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 24, shadowRadiusY: 9 }));
          pillar.addComponent(createSprite('ruin_pillar', { anchorX: 0.5, anchorY: 0.88 }));
          pillar.addComponent(
            createCollider({
              bodyId: `pillar_${obj.id}`,
              shape: 'rect',
              width: 40,
              height: 24,
              radius: 20,
              offsetX: 0,
              offsetY: -6,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            })
          );
        } else if (obj.kind === 'lantern') {
          const lantern = svc.entities.createEntity(obj.name, 'light');
          lantern.addComponent(createTransform(obj.x, obj.y, 0, 1.05, 1.05));
          lantern.addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 }));
          lantern.addComponent(createSprite('lantern_post', { anchorX: 0.5, anchorY: 0.92 }));
          lantern.addComponent(
            createLightEmitter({
              lightId: `lantern_light_${obj.id}`,
              color: 0xf59e0b,
              radius: 240,
              intensity: 0.78,
              offsetY: -76,
              flickerSpeed: 7.5,
              flickerAmount: 0.14,
            })
          );
          lantern.addComponent(
            createCollider({
              bodyId: `lantern_${obj.id}`,
              shape: 'circle',
              width: 18,
              height: 18,
              radius: 10,
              offsetX: 0,
              offsetY: -4,
              isStatic: true,
              isSensor: false,
              layer: 'PROP',
            })
          );
        } else if (obj.kind === 'shrine') {
          this.totalShrines++;
          const isLit = this.activatedShrines.has(obj.name);
          const shrine = svc.entities.createEntity(obj.name, 'shrine');
          shrine.addComponent(createTransform(obj.x, obj.y, 0, 1.15, 1.15));
          shrine.addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true, shadowRadiusX: 28, shadowRadiusY: 11 }));
          shrine.addComponent(createSprite(isLit ? 'shrine_lit' : 'shrine_dormant', { anchorX: 0.5, anchorY: 0.88 }));
          shrine.addComponent(
            createLightEmitter({
              lightId: `shrine_light_${obj.id}`,
              color: isLit ? 0x38bdf8 : 0x64748b,
              radius: isLit ? 265 : 120,
              intensity: isLit ? 0.88 : 0.25,
              offsetY: -55,
              flickerSpeed: 3.5,
              flickerAmount: 0.12,
            })
          );
          shrine.addComponent(
            createCollider({
              bodyId: `shrine_${obj.id}`,
              shape: 'rect',
              width: 48,
              height: 28,
              radius: 24,
              offsetX: 0,
              offsetY: -8,
              isStatic: true,
              isSensor: false,
              layer: 'WORLD_STATIC',
            })
          );
          shrine.addComponent(
            createInteraction({
              prompt: isLit ? `${obj.name} Awakened` : `Awaken ${obj.name} [E]`,
              action: 'awaken_shrine',
              radius: 95,
              activated: isLit,
              onInteract: () => {
                this.awakenShrine(shrine, obj.name, svc, ctx);
              },
            })
          );
        }
      }
    }

    // 6. Hero
    const hero = createHeroEntity(svc.entities, svc.assets, spawnX, spawnY);
    const heroTr = hero.getComponent<TransformComponent>('transform');
    const heroMove = hero.getComponent<MovementComponent>('movement');
    if (heroTr) {
      ctx.world.cameraController.follow(
        {
          get x() {
            return heroTr.x;
          },
          get y() {
            return heroTr.y - 24;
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
    svc.audio.play('ambient_forest');
  }

  private awakenShrine(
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
      light.radius = 275;
      light.intensity = 0.92;
    }
    if (tr) {
      svc.particles.emitBurst(tr.x, tr.y - 52, 0x38bdf8, 28, ctx.engine.getQuality().maxParticles);
    }
    ctx.world.cameraController.effects.addShake(0.45);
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
    svc.audio.stop('ambient_forest');
    svc.entities.clear();
    svc.physics.clear();
    svc.physicsSync.clear();
    svc.renderSync.clear();
    svc.lighting.clear();
    svc.particles.clear();
    ctx.renderer.getLayer('skybox').removeChildren();
  }
}
