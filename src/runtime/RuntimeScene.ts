import { Sprite, Texture, TilingSprite } from 'pixi.js';
import { AssetManager } from '../assets/AssetManager';
import { AudioManager } from '../audio/AudioManager';
import { Engine } from '../core/Engine';
import { FogSystem } from '../effects/Fog/FogSystem';
import { LightingSystem } from '../effects/Lighting/LightingSystem';
import { ParticleSystem } from '../effects/Particles/ParticleSystem';
import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import {
  InteractionComponent,
  LightEmitterComponent,
  MovementComponent,
  NpcAgentComponent,
  PARTICLE_EMITTER_PRESETS,
  ParticleEmitterComponent,
  SpriteComponent,
  TransformComponent,
  TriggerVolumeComponent,
} from '../entities/components';
import { MovementSystem } from '../entities/systems/MovementSystem';
import { PhysicsSyncSystem } from '../entities/systems/PhysicsSyncSystem';
import { RenderSyncSystem } from '../entities/systems/RenderSyncSystem';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { IRenderBackend } from '../rendering/Renderer';
import { RenderLayerId } from '../rendering/RenderLayers';
import { hydrateEntity, SerializedScene, serializeEntity } from '../world/SceneSerializer';
import { World } from '../world/World';
import { CombatSystem } from './CombatSystem';
import { InventorySystem } from './InventorySystem';
import { QuestSystem } from './QuestSystem';

export interface RuntimeServices {
  engine: Engine;
  renderer: IRenderBackend;
  world: World;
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
  inventory?: InventorySystem;
  quests?: QuestSystem;
  combatSystem?: CombatSystem;
  onObjectiveProgress?: (activated: number, total: number, lastMessage?: string) => void;
}

export class RuntimeScene {
  private activeData: SerializedScene | null = null;
  private activatedShrines = new Set<string>();
  private totalShrines = 0;

  getActiveSceneData(): SerializedScene | null {
    return this.activeData;
  }

  getActivatedCount(): { activated: number; total: number } {
    return { activated: this.activatedShrines.size, total: this.totalShrines };
  }

  loadScene(
    sceneData: SerializedScene,
    services: RuntimeServices,
    options: { playable: boolean }
  ): void {
    this.unloadScene(services);
    this.activeData = structuredClone(sceneData);
    this.activatedShrines.clear();
    this.totalShrines = 0;

    const { engine, renderer, world, entities, assets, lighting, particles, fog, movementSystem, physicsSync, renderSync } =
      services;

    world.setProjectionMode(sceneData.projectionMode);
    world.coordinates.iso.tileWidth = sceneData.isoConfig.tileWidth;
    world.coordinates.iso.tileHeight = sceneData.isoConfig.tileHeight;
    world.coordinates.iso.originX = sceneData.isoConfig.originX;
    world.coordinates.iso.originY = sceneData.isoConfig.originY;
    world.setBounds(sceneData.bounds.width, sceneData.bounds.height);

    if (sceneData.projectionMode === 'isometric') {
      movementSystem.setWorldBounds(0.6, 0.6, sceneData.tileLayer.width - 0.8, sceneData.tileLayer.height - 0.8);
      services.combatSystem?.setWorldBounds(0.6, 0.6, sceneData.tileLayer.width - 0.8, sceneData.tileLayer.height - 0.8);
    } else {
      movementSystem.setWorldBounds(40, 52, sceneData.bounds.width - 40, sceneData.bounds.height - 40);
      services.combatSystem?.setWorldBounds(40, 52, sceneData.bounds.width - 40, sceneData.bounds.height - 40);
    }

    // 1. Skybox
    const skyLayer = renderer.getLayer('skybox');
    skyLayer.removeChildren();
    const skyTex = assets.getTexture(sceneData.skyTextureKey) ?? Texture.WHITE;
    const skySprite = new Sprite(skyTex);
    skySprite.label = `skybox:${sceneData.id}`;
    skySprite.width = engine.config.width;
    skySprite.height = engine.config.height;
    skySprite.alpha = 0.72;
    skyLayer.addChild(skySprite);

    // 2. Parallax
    world.layers.setParallaxFactor('parallaxFar', sceneData.parallax.farFactorX, sceneData.parallax.farFactorY);
    world.layers.setParallaxFactor('parallaxMid', sceneData.parallax.midFactorX, sceneData.parallax.midFactorY);

    if (sceneData.parallax.farTextureKey) {
      const farTex = assets.getTexture(sceneData.parallax.farTextureKey);
      if (farTex) {
        const far = new TilingSprite({ texture: farTex, width: sceneData.bounds.width * 1.4, height: 280 });
        far.position.set(-200, 40);
        far.alpha = 0.55;
        renderer.getLayer('parallaxFar').addChild(far);
      }
    }
    if (sceneData.parallax.midTextureKey) {
      const midTex = assets.getTexture(sceneData.parallax.midTextureKey);
      if (midTex) {
        const mid = new TilingSprite({ texture: midTex, width: sceneData.bounds.width * 1.4, height: 260 });
        mid.position.set(-200, 110);
        mid.alpha = 0.62;
        renderer.getLayer('parallaxMid').addChild(mid);
      }
    }

    // 3. Tile Grid
    this.rebuildTiles(sceneData, services);

    // 4. Atmosphere & Lighting
    const l = sceneData.lighting;
    lighting.setEnabled(l.enabled);
    lighting.setAmbient(l.ambientColor, l.ambientAlpha);
    lighting.setDirectionalLight(l.directionalAngle, l.directionalColor, l.directionalIntensity);
    lighting.setShadowConfig(l.shadowOpacity, l.shadowLength, l.lightFalloff, l.shadowSoftness ?? 0.5);
    renderSync.setShadowStyle(l.shadowOpacity, l.shadowLength, l.directionalAngle, l.shadowSoftness ?? 0.5);

    fog.setFogEnabled(l.fogEnabled);
    fog.setDensity(l.fogDensity);
    fog.setColorGradePreset(l.gradingPreset);
    fog.setBloomEnabled(l.bloomEnabled ?? true);
    fog.setBloomConfig(l.bloomIntensity ?? 0.72, l.bloomThreshold ?? 0.52, l.bloomRadius ?? 4.5);
    fog.applyQuality(engine.getQuality());
    lighting.applyQuality(engine.getQuality());

    particles.firefliesEnabled = l.firefliesEnabled;
    particles.dustEnabled = l.dustEnabled;
    particles.rainEnabled = l.rainEnabled;

    // 5. Layer Visibility
    for (const [layerId, visible] of Object.entries(sceneData.layerVisibility)) {
      if (visible !== undefined) {
        renderer.getLayer(layerId as RenderLayerId).visible = visible;
      }
    }

    // 6. Hydrate Entities & Wire Gameplay Interactions
    let playerEntity: Entity | null = null;
    const idMap = new Map<number, number>();
    const hydratedEntities: Entity[] = [];
    for (const sEntity of sceneData.entities) {
      const entity = hydrateEntity(sEntity, entities, assets);
      idMap.set(sEntity.id, entity.id);
      hydratedEntities.push(entity);
      if (entity.tag === 'player') {
        playerEntity = entity;
      }
      const interact = entity.getComponent<InteractionComponent>('interaction');
      if (interact) {
        if (interact.action === 'awaken_shrine') {
          this.totalShrines++;
          if (interact.activated) {
            this.activatedShrines.add(entity.name);
          }
          interact.onInteract = () => {
            this.awakenShrine(entity, services);
          };
        } else if (interact.action === 'collect_rune') {
          interact.onInteract = () => {
            entity.visible = false;
            interact.activated = true;
            const tr = entity.getComponent<TransformComponent>('transform');
            if (tr) {
              const p = world.coordinates.project25D(tr.x, tr.y, tr.z);
              particles.emitBurst(p.x, p.y - 24, 0x38bdf8, 18, engine.getQuality().maxParticles);
            }
            services.audio.play('shrine_activate');
            services.onObjectiveProgress?.(this.activatedShrines.size, this.totalShrines, `Collected ${entity.name}`);
          };
        }
      }
    }

    // Remap relational entity IDs (parent hierarchy & trigger volume targets)
    for (const entity of hydratedEntities) {
      if (entity.parentId !== null) {
        const mappedParent = idMap.get(entity.parentId);
        entity.parentId = mappedParent !== undefined ? mappedParent : null;
      }
      const trigger = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
      if (trigger && trigger.targetEntityId !== null) {
        const mappedTarget = idMap.get(trigger.targetEntityId);
        trigger.targetEntityId = mappedTarget !== undefined ? mappedTarget : null;
      }
      const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
      if (npc && npc.interactTargetEntityId !== null) {
        const mappedNpcTarget = idMap.get(npc.interactTargetEntityId);
        npc.interactTargetEntityId = mappedNpcTarget !== undefined ? mappedNpcTarget : null;
      }
    }

    // 7. Camera Binding
    if (options.playable && playerEntity) {
      const heroTr = playerEntity.getComponent<TransformComponent>('transform');
      const heroMove = playerEntity.getComponent<MovementComponent>('movement');
      if (heroTr) {
        world.cameraController.follow(
          {
            get x() {
              return world.coordinates.project25D(heroTr.x, heroTr.y, 0).x;
            },
            get y() {
              return world.coordinates.project25D(heroTr.x, heroTr.y, 0).y - 24;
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
      world.camera.setZoom(sceneData.camera.zoom);
    } else {
      world.cameraController.follow(null, false);
      world.camera.setZoom(sceneData.camera.zoom);
      world.camera.setPosition(sceneData.camera.x, sceneData.camera.y);
    }

    physicsSync.syncBodiesFromEntities();
    renderSync.sync();
    services.inventory?.loadState(sceneData.inventory);
    services.quests?.loadState(sceneData.quests);
    services.onObjectiveProgress?.(this.activatedShrines.size, this.totalShrines);

    if (options.playable && sceneData.ambientTrack) {
      services.audio.play(sceneData.ambientTrack);
    }
  }

  rebuildTiles(sceneData: SerializedScene, services: RuntimeServices): void {
    const groundLayer = services.renderer.getLayer('ground');
    groundLayer.removeChildren();
    const tl = sceneData.tileLayer;

    for (let r = 0; r < tl.height; r++) {
      for (let c = 0; c < tl.width; c++) {
        const gid = tl.data[r * tl.width + c] ?? 1;
        if (gid <= 0) continue;
        const texKey = tl.palette[gid] ?? Object.values(tl.palette)[0] ?? 'ground_moss';
        const tex = services.assets.getTexture(texKey) ?? Texture.WHITE;
        const tile = new Sprite(tex);
        if (sceneData.projectionMode === 'isometric') {
          tile.anchor.set(0.5, 0.04);
          const pos = services.world.coordinates.worldToIso(c, r);
          tile.position.set(pos.x, pos.y);
        } else {
          tile.width = tl.tileWidth;
          tile.height = tl.tileHeight;
          tile.position.set(c * tl.tileWidth, r * tl.tileHeight);
        }
        groundLayer.addChild(tile);
      }
    }
  }

  exportSnapshot(services: RuntimeServices): SerializedScene | null {
    if (!this.activeData) return null;
    const { world, entities, lighting, particles, fog, renderer } = services;
    const lAmbient = lighting.getAmbient();
    const lDir = lighting.getDirectionalLight();
    const lShadow = lighting.getShadowConfig();
    const fBloom = fog.getBloomConfig();

    const layerVisibility: Partial<Record<RenderLayerId, boolean>> = {};
    const checkLayers: RenderLayerId[] = [
      'skybox',
      'parallaxFar',
      'parallaxMid',
      'ground',
      'decals',
      'shadows',
      'world25D',
      'foreground',
      'lighting',
      'weather',
    ];
    for (const id of checkLayers) {
      layerVisibility[id] = renderer.getLayer(id).visible;
    }

    return {
      ...structuredClone(this.activeData),
      projectionMode: world.getProjectionMode(),
      bounds: world.getBounds(),
      isoConfig: { ...world.coordinates.iso },
      camera: {
        x: world.camera.x,
        y: world.camera.y,
        zoom: world.camera.zoom,
        followPlayer: this.activeData.camera.followPlayer,
      },
      lighting: {
        enabled: lighting.isEnabled(),
        ambientColor: lAmbient.color,
        ambientAlpha: lAmbient.alpha,
        directionalAngle: lDir.angleRad,
        directionalColor: lDir.color,
        directionalIntensity: lDir.intensity,
        shadowOpacity: lShadow.opacity,
        shadowLength: lShadow.length,
        shadowSoftness: lShadow.softness,
        lightFalloff: lShadow.falloff,
        bloomEnabled: fBloom.enabled,
        bloomIntensity: fBloom.intensity,
        bloomThreshold: fBloom.threshold,
        bloomRadius: fBloom.radius,
        fogEnabled: fog.isFogEnabled(),
        fogDensity: fog.getDensity(),
        gradingPreset: fog.getColorGradePreset(),
        firefliesEnabled: particles.firefliesEnabled,
        dustEnabled: particles.dustEnabled,
        rainEnabled: particles.rainEnabled,
      },
      layerVisibility,
      entities: entities.getAll().map((e) => serializeEntity(e)),
      inventory: services.inventory ? services.inventory.getState() : this.activeData.inventory,
      quests: services.quests ? services.quests.getState() : this.activeData.quests,
    };
  }

  private awakenShrine(shrine: Entity, services: RuntimeServices): void {
    const spr = shrine.getComponent<SpriteComponent>('sprite');
    const light = shrine.getComponent<LightEmitterComponent>('lightEmitter');
    const tr = shrine.getComponent<TransformComponent>('transform');
    const interact = shrine.getComponent<InteractionComponent>('interaction');

    this.activatedShrines.add(shrine.name);
    if (spr) spr.textureKey = 'shrine_lit';
    if (interact) {
      interact.activated = true;
      interact.prompt = `${shrine.name} Awakened`;
    }
    if (light) {
      light.color = 0x38bdf8;
      light.radius = 275;
      light.intensity = 0.92;
    }
    const emitter = shrine.getComponent<ParticleEmitterComponent>('particleEmitter');
    if (emitter) {
      Object.assign(emitter, PARTICLE_EMITTER_PRESETS.aura, {
        preset: 'aura',
        enabled: true,
        color: 0x38bdf8,
        secondaryColor: 0xe0f2fe,
        rate: 22,
        offsetY: -54,
      });
    }
    if (tr) {
      const p = services.world.coordinates.project25D(tr.x, tr.y, tr.z);
      services.particles.emitBurst(p.x, p.y - 52, 0x38bdf8, 28, services.engine.getQuality().maxParticles);
    }
    services.world.cameraController.effects.addShake(0.45);
    services.audio.play('shrine_activate');
    services.quests?.recordEvent({
      type: 'shrine_awaken',
      targetName: shrine.name,
      entityId: shrine.id,
    });
    services.onObjectiveProgress?.(
      this.activatedShrines.size,
      this.totalShrines,
      `Awakened ${shrine.name}`
    );
  }

  unloadScene(services: RuntimeServices): void {
    if (this.activeData?.ambientTrack) {
      services.audio.stop(this.activeData.ambientTrack);
    }
    services.world.cameraController.follow(null, false);
    services.entities.clear();
    services.physics.clear();
    services.physicsSync.clear();
    services.renderSync.clear();
    services.lighting.clear();
    services.particles.clear();
    services.world.clearWorldLayers();
    services.renderer.getLayer('skybox').removeChildren();
  }
}
