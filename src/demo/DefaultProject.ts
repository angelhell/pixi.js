import { ForgeProject, SerializedEntity, SerializedScene } from '../world/SceneSerializer';

export function buildDefaultForgeProject(): ForgeProject {
  return {
    version: '2.0',
    id: 'moonstone_sanctuary_project',
    name: 'Moonstone Sanctuary',
    updatedAt: new Date().toISOString(),
    activeSceneId: 'moonstone_sanctuary',
    scenes: [buildMoonstoneSanctuaryScene(), buildCitadelTerraceScene()],
  };
}

function buildMoonstoneSanctuaryScene(): SerializedScene {
  const width = 22;
  const height = 14;
  const tileW = 96;
  const tileH = 96;
  const data: number[] = [];

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const inSanctumCore = c >= 9 && c <= 12 && r >= 5 && r <= 8;
      const inPlaza = c >= 7 && c <= 14 && r >= 4 && r <= 9;
      const onPath = (r === 7 && c >= 3 && c <= 18) || (c === 11 && r >= 2 && r <= 12);
      if (inSanctumCore) data.push(3);
      else if (inPlaza || onPath) data.push(2);
      else data.push(1);
    }
  }

  let eid = 1;
  const entities: SerializedEntity[] = [];

  entities.push({
    id: eid++,
    name: 'Wanderer',
    tag: 'player',
    folder: 'Actors',
    parentId: null,
    active: true,
    visible: true,
    locked: false,
    transform: { x: 1056, y: 720, z: 0, scaleX: 1.18, scaleY: 1.18, rotation: 0 },
    depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 16, shadowRadiusY: 6 },
    sprite: { textureKey: 'hero:idle_0', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
    movement: { walkSpeed: 190, runSpeed: 300, dashSpeed: 540, facing: 'right', isPlayerControlled: true },
    collider: {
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
    },
    lightEmitter: {
      lightId: 'hero_aura',
      color: 0xfbbf24,
      radius: 185,
      intensity: 0.65,
      offsetY: -36,
      flickerSpeed: 6,
      flickerAmount: 0.1,
      enabled: true,
    },
    animation: { atlasId: 'hero', defaultClip: 'idle' },
  });

  // Reflective moonlit water pool decal in the eastern grove glade
  entities.push({
    id: eid++,
    name: 'MoonlitReflectionPool',
    tag: 'water',
    folder: 'Environment',
    parentId: null,
    active: true,
    visible: true,
    locked: false,
    transform: { x: 1640, y: 840, z: 0, scaleX: 1.05, scaleY: 1.05, rotation: 0 },
    depth: { offset: -20, layerBias: -1, perspectiveScale: false, castShadow: false, shadowRadiusX: 0, shadowRadiusY: 0 },
    sprite: { textureKey: 'water_pool', layer: 'decals', anchorX: 0.5, anchorY: 0.5, tint: 0xffffff, alpha: 0.94, flipX: false },
    lightEmitter: {
      lightId: 'water_glimmer',
      color: 0x38bdf8,
      radius: 190,
      intensity: 0.28,
      offsetY: 0,
      flickerSpeed: 2.2,
      flickerAmount: 0.08,
      enabled: true,
    },
    particleEmitter: {
      emitterId: 'water_mist',
      preset: 'mist',
      enabled: true,
      color: 0x94a3b8,
      secondaryColor: 0x38bdf8,
      rate: 6,
      life: 3.6,
      speed: 12,
      spread: Math.PI * 2,
      direction: 0,
      gravity: -3,
      radius: 76,
      size: 1.4,
      alpha: 0.2,
      offsetX: 0,
      offsetY: -4,
      blendMode: 'normal',
    },
  });

  const shrines = [
    { name: 'WestMoonShrine', x: 560, y: 690 },
    { name: 'NorthSanctumShrine', x: 1056, y: 360 },
    { name: 'EastGroveShrine', x: 1560, y: 670 },
  ];
  for (const s of shrines) {
    entities.push({
      id: eid++,
      name: s.name,
      tag: 'shrine',
      folder: 'Interactive',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: s.x, y: s.y, z: 0, scaleX: 1.15, scaleY: 1.15, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 28, shadowRadiusY: 11 },
      sprite: { textureKey: 'shrine_dormant', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: `shrine_${s.name}`,
        color: 0x64748b,
        radius: 130,
        intensity: 0.28,
        offsetY: -55,
        flickerSpeed: 3.5,
        flickerAmount: 0.12,
        enabled: true,
      },
      particleEmitter: {
        emitterId: `shrine_fx_${s.name}`,
        preset: 'mist',
        enabled: true,
        color: 0x94a3b8,
        secondaryColor: 0x60a5fa,
        rate: 5,
        life: 2.8,
        speed: 16,
        spread: Math.PI * 1.4,
        direction: -Math.PI * 0.5,
        gravity: -8,
        radius: 26,
        size: 0.85,
        alpha: 0.24,
        offsetX: 0,
        offsetY: -44,
        blendMode: 'normal',
      },
      collider: {
        bodyId: `shrine_${s.name}`,
        shape: 'rect',
        width: 48,
        height: 28,
        radius: 24,
        offsetX: 0,
        offsetY: -8,
        isStatic: true,
        isSensor: false,
        layer: 'WORLD_STATIC',
      },
      interaction: {
        prompt: `Awaken ${s.name} [E]`,
        radius: 95,
        action: 'awaken_shrine',
        activated: false,
        cooldown: 0.4,
      },
    });
  }

  const lanterns = [
    { name: 'PlazaLanternNW', x: 780, y: 580 },
    { name: 'PlazaLanternNE', x: 1330, y: 580 },
    { name: 'PlazaLanternSW', x: 780, y: 860 },
    { name: 'PlazaLanternSE', x: 1330, y: 860 },
    { name: 'WestPathLantern', x: 420, y: 740 },
  ];
  for (const l of lanterns) {
    entities.push({
      id: eid++,
      name: l.name,
      tag: 'light',
      folder: 'Lighting',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: l.x, y: l.y, z: 0, scaleX: 1.05, scaleY: 1.05, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 },
      sprite: { textureKey: 'lantern_post', layer: 'world25D', anchorX: 0.5, anchorY: 0.92, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: `lantern_${l.name}`,
        color: 0xf59e0b,
        radius: 240,
        intensity: 0.8,
        offsetY: -76,
        flickerSpeed: 7.5,
        flickerAmount: 0.14,
        enabled: true,
      },
      particleEmitter: {
        emitterId: `lantern_fx_${l.name}`,
        preset: 'embers',
        enabled: true,
        color: 0xfb923c,
        secondaryColor: 0xfef08a,
        rate: 9,
        life: 1.3,
        speed: 28,
        spread: Math.PI * 0.45,
        direction: -Math.PI * 0.5,
        gravity: -24,
        radius: 9,
        size: 0.3,
        alpha: 0.88,
        offsetX: 0,
        offsetY: -76,
        blendMode: 'add',
      },
      collider: {
        bodyId: `lantern_${l.name}`,
        shape: 'circle',
        width: 18,
        height: 18,
        radius: 10,
        offsetX: 0,
        offsetY: -4,
        isStatic: true,
        isSensor: false,
        layer: 'PROP',
      },
    });
  }

  // Stone Fire Braziers flanking the Sanctum Archway
  const braziers = [
    { name: 'SanctumBrazierW', x: 960, y: 515 },
    { name: 'SanctumBrazierE', x: 1152, y: 515 },
  ];
  for (const b of braziers) {
    entities.push({
      id: eid++,
      name: b.name,
      tag: 'light',
      folder: 'Lighting',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: b.x, y: b.y, z: 0, scaleX: 1.0, scaleY: 1.0, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 18, shadowRadiusY: 7 },
      sprite: { textureKey: 'brazier_bowl', layer: 'world25D', anchorX: 0.5, anchorY: 0.9, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: `brazier_${b.name}`,
        color: 0xf97316,
        radius: 210,
        intensity: 0.82,
        offsetY: -54,
        flickerSpeed: 9,
        flickerAmount: 0.18,
        enabled: true,
      },
      particleEmitter: {
        emitterId: `brazier_fx_${b.name}`,
        preset: 'embers',
        enabled: true,
        color: 0xf97316,
        secondaryColor: 0xfef08a,
        rate: 18,
        life: 1.55,
        speed: 42,
        spread: Math.PI * 0.52,
        direction: -Math.PI * 0.5,
        gravity: -32,
        radius: 16,
        size: 0.38,
        alpha: 0.94,
        offsetX: 0,
        offsetY: -56,
        blendMode: 'add',
      },
      collider: {
        bodyId: `brazier_${b.name}`,
        shape: 'circle',
        width: 22,
        height: 22,
        radius: 12,
        offsetX: 0,
        offsetY: -4,
        isStatic: true,
        isSensor: false,
        layer: 'PROP',
      },
    });
  }

  entities.push({
    id: eid++,
    name: 'SanctumNorthArch',
    tag: 'architecture',
    folder: 'Architecture',
    parentId: null,
    active: true,
    visible: true,
    locked: false,
    transform: { x: 1056, y: 495, z: 0, scaleX: 1.12, scaleY: 1.12, rotation: 0 },
    depth: { offset: 4, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 44, shadowRadiusY: 12 },
    sprite: { textureKey: 'stone_arch', layer: 'world25D', anchorX: 0.5, anchorY: 0.92, tint: 0xffffff, alpha: 1, flipX: false },
  });

  const pillars = [
    { name: 'RuinPillarW1', x: 690, y: 450 },
    { name: 'RuinPillarE1', x: 1420, y: 450 },
    { name: 'RuinPillarW2', x: 690, y: 940 },
    { name: 'RuinPillarE2', x: 1420, y: 940 },
  ];
  for (const p of pillars) {
    entities.push({
      id: eid++,
      name: p.name,
      tag: 'architecture',
      folder: 'Architecture',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: p.x, y: p.y, z: 0, scaleX: 1.1, scaleY: 1.1, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 24, shadowRadiusY: 9 },
      sprite: { textureKey: 'ruin_pillar', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      collider: {
        bodyId: `pillar_${p.name}`,
        shape: 'rect',
        width: 40,
        height: 24,
        radius: 20,
        offsetX: 0,
        offsetY: -6,
        isStatic: true,
        isSensor: false,
        layer: 'WORLD_STATIC',
      },
    });
  }

  const trees = [
    { name: 'ElderPineNW', x: 350, y: 420 },
    { name: 'ElderPineN', x: 640, y: 310 },
    { name: 'ElderPineNE', x: 1510, y: 330 },
    { name: 'ElderPineE', x: 1790, y: 540 },
    { name: 'ElderPineSW', x: 460, y: 1020 },
    { name: 'ElderPineSE', x: 1690, y: 1040 },
    { name: 'ElderPineS', x: 1210, y: 1140 },
  ];
  for (const t of trees) {
    entities.push({
      id: eid++,
      name: t.name,
      tag: 'prop',
      folder: 'Foliage',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: t.x, y: t.y, z: 0, scaleX: 1.18, scaleY: 1.18, rotation: 0 },
      depth: { offset: 4, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 36, shadowRadiusY: 12 },
      sprite: { textureKey: 'elder_tree', layer: 'world25D', anchorX: 0.5, anchorY: 0.92, tint: 0xffffff, alpha: 1, flipX: false },
      collider: {
        bodyId: `tree_${t.name}`,
        shape: 'circle',
        width: 30,
        height: 30,
        radius: 16,
        offsetX: 0,
        offsetY: -8,
        isStatic: true,
        isSensor: false,
        layer: 'WORLD_STATIC',
      },
    });
  }

  const boulders = [
    { name: 'MossBoulderNW', x: 470, y: 520, scale: 1.1 },
    { name: 'MossBoulderPool', x: 1510, y: 890, scale: 1.0 },
    { name: 'MossBoulderSE', x: 1775, y: 810, scale: 1.15 },
  ];
  for (const b of boulders) {
    entities.push({
      id: eid++,
      name: b.name,
      tag: 'rock',
      folder: 'Foliage',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: b.x, y: b.y, z: 0, scaleX: b.scale, scaleY: b.scale, rotation: 0 },
      depth: { offset: 1, layerBias: 0, perspectiveScale: true, castShadow: true, shadowRadiusX: 28, shadowRadiusY: 10 },
      sprite: { textureKey: 'moss_boulder', layer: 'world25D', anchorX: 0.5, anchorY: 0.86, tint: 0xffffff, alpha: 1, flipX: false },
      collider: {
        bodyId: `rock_${b.name}`,
        shape: 'rect',
        width: 56,
        height: 30,
        radius: 24,
        offsetX: 0,
        offsetY: -6,
        isStatic: true,
        isSensor: false,
        layer: 'WORLD_STATIC',
      },
    });
  }

  const accents = [
    { name: 'FernPatchA', tex: 'fern_cluster', x: 520, y: 580 },
    { name: 'FernPatchB', tex: 'fern_cluster', x: 1580, y: 610 },
    { name: 'FernPatchPool', tex: 'fern_cluster', x: 1740, y: 920 },
    { name: 'GlowFungiA', tex: 'glow_mushroom', x: 610, y: 840 },
    { name: 'GlowFungiB', tex: 'glow_mushroom', x: 1470, y: 820 },
  ];
  for (const a of accents) {
    entities.push({
      id: eid++,
      name: a.name,
      tag: 'foliage',
      folder: 'Foliage',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: a.x, y: a.y, z: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      depth: { offset: 0, layerBias: 0, perspectiveScale: false, castShadow: false, shadowRadiusX: 14, shadowRadiusY: 5 },
      sprite: { textureKey: a.tex, layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
    });
  }

  return {
    id: 'moonstone_sanctuary',
    name: 'Moonstone Sanctuary (2.5D)',
    projectionMode: 'topdown-25d',
    skyTextureKey: 'sky_elderwood',
    ambientTrack: 'ambient_forest',
    bounds: { width: width * tileW, height: height * tileH },
    isoConfig: { tileWidth: 128, tileHeight: 64, originX: 0, originY: 120 },
    camera: { x: 1056, y: 680, zoom: 1.0, followPlayer: true },
    parallax: {
      farTextureKey: 'parallax_ridges',
      farFactorX: 0.22,
      farFactorY: 0.14,
      midTextureKey: 'parallax_treeline',
      midFactorX: 0.45,
      midFactorY: 0.25,
    },
    lighting: {
      enabled: true,
      ambientColor: 0x071022,
      ambientAlpha: 0.34,
      directionalAngle: -0.62,
      directionalColor: 0x7dd3fc,
      directionalIntensity: 0.18,
      shadowOpacity: 0.44,
      shadowLength: 1.0,
      shadowSoftness: 0.55,
      lightFalloff: 1.0,
      bloomEnabled: true,
      bloomIntensity: 0.78,
      bloomThreshold: 0.48,
      bloomRadius: 4.5,
      fogEnabled: true,
      fogDensity: 0.2,
      gradingPreset: 'twilight',
      firefliesEnabled: true,
      dustEnabled: true,
      rainEnabled: false,
    },
    tileLayer: {
      name: 'ground',
      width,
      height,
      tileWidth: tileW,
      tileHeight: tileH,
      data,
      palette: { 1: 'ground_moss', 2: 'ground_cobble', 3: 'ground_runic' },
    },
    layerVisibility: {},
    entities,
  };
}

function buildCitadelTerraceScene(): SerializedScene {
  const width = 12;
  const height = 12;
  const data: number[] = [];

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const centerSanctum = c >= 4 && c <= 7 && r >= 4 && r <= 7;
      const inner = c >= 2 && c <= 9 && r >= 2 && r <= 9;
      data.push(centerSanctum ? 3 : inner ? 1 : 2);
    }
  }

  let eid = 100;
  const entities: SerializedEntity[] = [
    {
      id: eid++,
      name: 'Wanderer',
      tag: 'player',
      folder: 'Actors',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: 5.5, y: 5.5, z: 0, scaleX: 1.15, scaleY: 1.15, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: false, castShadow: true, shadowRadiusX: 16, shadowRadiusY: 6 },
      sprite: { textureKey: 'hero:idle_0', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      movement: { walkSpeed: 3.4, runSpeed: 5.2, dashSpeed: 8.5, facing: 'right', isPlayerControlled: true },
      collider: {
        bodyId: 'iso_hero_body',
        shape: 'circle',
        width: 24,
        height: 24,
        radius: 13,
        offsetX: 0,
        offsetY: -4,
        isStatic: false,
        isSensor: false,
        layer: 'PLAYER',
      },
      lightEmitter: {
        lightId: 'iso_hero_aura',
        color: 0xfbbf24,
        radius: 170,
        intensity: 0.58,
        offsetY: -36,
        flickerSpeed: 6,
        flickerAmount: 0.1,
        enabled: true,
      },
      animation: { atlasId: 'hero', defaultClip: 'idle' },
    },
    {
      id: eid++,
      name: 'CitadelAltarNorth',
      tag: 'shrine',
      folder: 'Interactive',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: 5.5, y: 3.2, z: 0, scaleX: 1.12, scaleY: 1.12, rotation: 0 },
      depth: { offset: 4, layerBias: 0, perspectiveScale: false, castShadow: true, shadowRadiusX: 26, shadowRadiusY: 10 },
      sprite: { textureKey: 'shrine_dormant', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: 'iso_shrine_n',
        color: 0x38bdf8,
        radius: 145,
        intensity: 0.4,
        offsetY: -50,
        flickerSpeed: 3.5,
        flickerAmount: 0.1,
        enabled: true,
      },
      particleEmitter: {
        emitterId: 'iso_shrine_n_fx',
        preset: 'aura',
        enabled: true,
        color: 0x38bdf8,
        secondaryColor: 0xc4b5fd,
        rate: 12,
        life: 2.0,
        speed: 22,
        spread: Math.PI * 2,
        direction: -Math.PI * 0.5,
        gravity: -10,
        radius: 24,
        size: 0.4,
        alpha: 0.68,
        offsetX: 0,
        offsetY: -50,
        blendMode: 'add',
      },
      interaction: {
        prompt: 'Awaken CitadelAltarNorth [E]',
        radius: 90,
        action: 'awaken_shrine',
        activated: false,
        cooldown: 0.4,
      },
    },
    {
      id: eid++,
      name: 'CitadelAltarEast',
      tag: 'shrine',
      folder: 'Interactive',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: 8.2, y: 6.2, z: 0, scaleX: 1.12, scaleY: 1.12, rotation: 0 },
      depth: { offset: 4, layerBias: 0, perspectiveScale: false, castShadow: true, shadowRadiusX: 26, shadowRadiusY: 10 },
      sprite: { textureKey: 'shrine_dormant', layer: 'world25D', anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: 'iso_shrine_e',
        color: 0x38bdf8,
        radius: 145,
        intensity: 0.4,
        offsetY: -50,
        flickerSpeed: 3.5,
        flickerAmount: 0.1,
        enabled: true,
      },
      interaction: {
        prompt: 'Awaken CitadelAltarEast [E]',
        radius: 90,
        action: 'awaken_shrine',
        activated: false,
        cooldown: 0.4,
      },
    },
    ...[
      { name: 'IsoPillarNW', x: 3.0, y: 3.0 },
      { name: 'IsoPillarNE', x: 8.0, y: 3.0 },
      { name: 'IsoPillarSW', x: 3.0, y: 8.0 },
      { name: 'IsoPillarSE', x: 8.0, y: 8.0 },
    ].map((p) => ({
      id: eid++,
      name: p.name,
      tag: 'architecture',
      folder: 'Architecture',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: p.x, y: p.y, z: 0, scaleX: 1.05, scaleY: 1.05, rotation: 0 },
      depth: { offset: 4, layerBias: 0, perspectiveScale: false, castShadow: true, shadowRadiusX: 22, shadowRadiusY: 9 },
      sprite: { textureKey: 'ruin_pillar', layer: 'world25D' as const, anchorX: 0.5, anchorY: 0.88, tint: 0xffffff, alpha: 1, flipX: false },
      collider: {
        bodyId: `iso_${p.name}`,
        shape: 'circle' as const,
        width: 32,
        height: 32,
        radius: 18,
        offsetX: 0,
        offsetY: -4,
        isStatic: true,
        isSensor: false,
        layer: 'WORLD_STATIC' as const,
      },
    })),
    ...[
      { name: 'IsoLanternW', x: 4.0, y: 5.5 },
      { name: 'IsoLanternE', x: 7.0, y: 5.5 },
    ].map((l) => ({
      id: eid++,
      name: l.name,
      tag: 'light',
      folder: 'Lighting',
      parentId: null,
      active: true,
      visible: true,
      locked: false,
      transform: { x: l.x, y: l.y, z: 0, scaleX: 1.0, scaleY: 1.0, rotation: 0 },
      depth: { offset: 2, layerBias: 0, perspectiveScale: false, castShadow: true, shadowRadiusX: 12, shadowRadiusY: 5 },
      sprite: { textureKey: 'lantern_post', layer: 'world25D' as const, anchorX: 0.5, anchorY: 0.92, tint: 0xffffff, alpha: 1, flipX: false },
      lightEmitter: {
        lightId: `iso_${l.name}`,
        color: 0xf59e0b,
        radius: 220,
        intensity: 0.74,
        offsetY: -70,
        flickerSpeed: 6.5,
        flickerAmount: 0.12,
        enabled: true,
      },
      particleEmitter: {
        emitterId: `iso_${l.name}_fx`,
        preset: 'embers' as const,
        enabled: true,
        color: 0xfb923c,
        secondaryColor: 0xfef08a,
        rate: 12,
        life: 1.4,
        speed: 32,
        spread: Math.PI * 0.48,
        direction: -Math.PI * 0.5,
        gravity: -26,
        radius: 11,
        size: 0.34,
        alpha: 0.9,
        offsetX: 0,
        offsetY: -70,
        blendMode: 'add' as const,
      },
    })),
  ];

  return {
    id: 'citadel_terrace',
    name: 'Citadel Terrace (Iso)',
    projectionMode: 'isometric',
    skyTextureKey: 'sky_sanctum',
    ambientTrack: 'ambient_sanctum',
    bounds: { width: width * 128, height: height * 64 },
    isoConfig: { tileWidth: 128, tileHeight: 64, originX: 0, originY: 120 },
    camera: { x: 0, y: 460, zoom: 1.0, followPlayer: true },
    parallax: {
      farFactorX: 0.18,
      farFactorY: 0.1,
      midFactorX: 0.36,
      midFactorY: 0.2,
    },
    lighting: {
      enabled: true,
      ambientColor: 0x160f24,
      ambientAlpha: 0.24,
      directionalAngle: -0.45,
      directionalColor: 0xfbbf24,
      directionalIntensity: 0.22,
      shadowOpacity: 0.44,
      shadowLength: 1.0,
      shadowSoftness: 0.35,
      lightFalloff: 1.0,
      bloomEnabled: true,
      bloomIntensity: 0.68,
      bloomThreshold: 0.54,
      bloomRadius: 4.2,
      fogEnabled: true,
      fogDensity: 0.16,
      gradingPreset: 'golden',
      firefliesEnabled: true,
      dustEnabled: true,
      rainEnabled: false,
    },
    tileLayer: {
      name: 'ground',
      width,
      height,
      tileWidth: 128,
      tileHeight: 64,
      data,
      palette: { 1: 'iso_stone', 2: 'iso_moss', 3: 'iso_runic' },
    },
    layerVisibility: {},
    entities,
  };
}
