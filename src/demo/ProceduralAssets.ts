import { AssetManager } from '../assets/AssetManager';
import { SpriteSheetJSON } from '../assets/TextureAtlas';
import moonstoneSkyUrl from '../assets/images/moonstone_twilight_sky_1797034221696.jpg';
import citadelSkyUrl from '../assets/images/citadel_golden_sky_1797034221858.jpg';
import mossGroundUrl from '../assets/images/mossy_sanctuary_ground_1797034220469.jpg';
import cobbleGroundUrl from '../assets/images/carved_courtyard_cobble_1797034221261.jpg';
import runicGroundUrl from '../assets/images/ancient_ruin_stone_wall_1797084195296.jpg';
import waterPoolUrl from '../assets/images/moonlit_water_pool_1797084194038.jpg';

export function registerDemoManifestAssets(assets: AssetManager): void {
  assets.registerManifest({
    version: '2.0',
    assets: [
      {
        id: 'sky_elderwood',
        kind: 'texture',
        src: moonstoneSkyUrl,
        group: 'environment-sky',
        metadata: { scene: 'moonstone_sanctuary', role: 'skybox' },
      },
      {
        id: 'sky_sanctum',
        kind: 'texture',
        src: citadelSkyUrl,
        group: 'environment-sky',
        metadata: { scene: 'citadel_terrace', role: 'skybox' },
      },
      {
        id: 'ground_moss',
        kind: 'texture',
        src: mossGroundUrl,
        group: 'terrain-tiles',
        metadata: { role: 'ground' },
      },
      {
        id: 'ground_cobble',
        kind: 'texture',
        src: cobbleGroundUrl,
        group: 'terrain-tiles',
        metadata: { role: 'ground' },
      },
      {
        id: 'ground_runic',
        kind: 'texture',
        src: runicGroundUrl,
        group: 'terrain-tiles',
        metadata: { role: 'ground-sanctum' },
      },
    ],
  });
}

export async function generateProceduralDemoAssets(assets: AssetManager): Promise<void> {
  if (typeof document === 'undefined') return;

  const { canvas: heroCanvas, sheet: heroSheet } = createHeroSpriteSheet();
  assets.registerGeneratedAtlas('hero', heroCanvas, heroSheet, 'characters', {
    role: 'player',
    frameSize: '64x80',
  });

  assets.registerGeneratedTexture('elder_tree', createTreeCanvas(172, 224), 'foliage', {
    kind: 'foliage',
  });
  assets.registerGeneratedTexture('moss_boulder', createMossBoulderCanvas(94, 68), 'foliage', {
    kind: 'rock',
  });
  assets.registerGeneratedTexture('fern_cluster', createFernCanvas(76, 56), 'foliage', {
    kind: 'foliage',
  });
  assets.registerGeneratedTexture('glow_mushroom', createMushroomClusterCanvas(64, 54), 'foliage', {
    kind: 'bioluminescent',
  });

  assets.registerGeneratedTexture('ruin_pillar', createRuinPillarCanvas(88, 152), 'architecture', {
    kind: 'architecture',
  });
  assets.registerGeneratedTexture('stone_arch', createStoneArchCanvas(178, 174), 'architecture', {
    kind: 'architecture',
  });

  assets.registerGeneratedTexture('lantern_post', createLanternCanvas(64, 128), 'lighting-props', {
    kind: 'light-fixture',
  });
  assets.registerGeneratedTexture('brazier_bowl', createBrazierCanvas(72, 92), 'lighting-props', {
    kind: 'light-fixture',
  });
  assets.registerGeneratedTexture('shrine_dormant', createShrineCanvas(98, 126, false), 'interactive', {
    state: 'dormant',
  });
  assets.registerGeneratedTexture('shrine_lit', createShrineCanvas(98, 126, true), 'interactive', {
    state: 'awakened',
  });
  assets.registerGeneratedTexture('door_closed', createDoorGateCanvas(116, 128, false), 'interactive', {
    state: 'closed',
  });
  assets.registerGeneratedTexture('door_open', createDoorGateCanvas(116, 128, true), 'interactive', {
    state: 'open',
  });

  assets.registerGeneratedTexture('item_key_gold', createItemKeyCanvas(64, 64), 'items', {
    category: 'key',
  });
  assets.registerGeneratedTexture('item_blade_moon', createItemBladeCanvas(64, 64), 'items', {
    category: 'weapon',
  });
  assets.registerGeneratedTexture('item_potion_elixir', createItemPotionCanvas(64, 64), 'items', {
    category: 'consumable',
  });
  assets.registerGeneratedTexture('item_relic_charm', createItemRelicCanvas(64, 64), 'items', {
    category: 'relic',
  });

  const [mossImg, cobbleImg, runicImg, waterImg] = await Promise.all([
    loadImageSafe(mossGroundUrl),
    loadImageSafe(cobbleGroundUrl),
    loadImageSafe(runicGroundUrl),
    loadImageSafe(waterPoolUrl),
  ]);

  assets.registerGeneratedTexture('iso_stone', createIsoTileCanvas(128, 86, 'stone', cobbleImg), 'terrain-iso');
  assets.registerGeneratedTexture('iso_moss', createIsoTileCanvas(128, 86, 'moss', mossImg), 'terrain-iso');
  assets.registerGeneratedTexture('iso_runic', createIsoTileCanvas(128, 86, 'runic', runicImg), 'terrain-iso');

  assets.registerGeneratedTexture('ground_water', createWaterTileCanvas(256, 256, waterImg), 'terrain-tiles', {
    role: 'water-tile',
  });
  assets.registerGeneratedTexture('water_pool', createWaterPoolDecalCanvas(260, 164, waterImg), 'terrain-tiles', {
    role: 'water-decal',
  });

  assets.registerGeneratedTexture(
    'parallax_ridges',
    createParallaxRidgeCanvas(1280, 280),
    'environment-sky'
  );
  assets.registerGeneratedTexture(
    'parallax_treeline',
    createParallaxTreeLineCanvas(1280, 260),
    'environment-sky'
  );
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable.');
  }
  return { canvas, ctx };
}

function applyStoneGrain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed = 17): void {
  let s = seed;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 65; i++) {
    const gx = x + rand() * w;
    const gy = y + rand() * h;
    const r = 0.8 + rand() * 1.8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(10,14,22,0.16)';
    ctx.fillRect(gx, gy, r, r);
  }
}

function createHeroSpriteSheet(): { canvas: HTMLCanvasElement; sheet: SpriteSheetJSON } {
  const fw = 64;
  const fh = 80;
  const cols = 4;
  const rows = 4;
  const { canvas, ctx } = createCanvas(fw * cols, fh * rows);

  const frames: SpriteSheetJSON['frames'] = {};
  const animations: Record<string, string[]> = {
    idle: [],
    walk: [],
    run: [],
    interact: [],
    dash: [],
  };

  const drawHeroFrame = (
    col: number,
    row: number,
    opts: { bobY: number; legSwing: number; lean: number; staffRaise: number; aura: number }
  ): void => {
    const ox = col * fw + fw * 0.5;
    const oy = row * fh + fh * 0.87;
    ctx.save();
    ctx.translate(ox, oy + opts.bobY);
    ctx.rotate(opts.lean);

    ctx.lineCap = 'round';
    ctx.lineWidth = 4.6;
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-4, -18);
    ctx.lineTo(-5 - opts.legSwing * 7, -3);
    ctx.moveTo(4, -18);
    ctx.lineTo(5 + opts.legSwing * 7, -3);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-5 - opts.legSwing * 7, -2, 4.4, 2.6, 0, 0, Math.PI * 2);
    ctx.ellipse(5 + opts.legSwing * 7, -2, 4.4, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-8, -42, 16, 25);

    const cloakGrad = ctx.createLinearGradient(-10, -48, 12, -14);
    cloakGrad.addColorStop(0, '#0f766e');
    cloakGrad.addColorStop(0.55, '#115e59');
    cloakGrad.addColorStop(1, '#083344');
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(-13, -16);
    ctx.quadraticCurveTo(-15, -34, -9, -46);
    ctx.lineTo(9, -46);
    ctx.quadraticCurveTo(16 + opts.lean * 20, -32, 14, -15);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-11, -17);
    ctx.lineTo(12, -16);
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.fillRect(-8, -28, 16, 3);

    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.ellipse(0, -45, 11, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(1, -54, 7.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -56, 7.6, Math.PI, Math.PI * 2);
    ctx.fill();

    const hoodGrad = ctx.createLinearGradient(-10, -68, 10, -50);
    hoodGrad.addColorStop(0, '#2dd4bf');
    hoodGrad.addColorStop(1, '#0f766e');
    ctx.fillStyle = hoodGrad;
    ctx.beginPath();
    ctx.moveTo(-10, -50);
    ctx.quadraticCurveTo(0, -69, 10, -51);
    ctx.quadraticCurveTo(0, -57, -10, -50);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(3, -55, 3, 2);

    ctx.save();
    ctx.translate(12, -33 - opts.staffRaise * 10);
    ctx.rotate(-0.18 + opts.staffRaise * 0.45);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 19);
    ctx.lineTo(0, -25);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -24, 5, 0, Math.PI * 2);
    ctx.stroke();

    const orbR = 4.4 + opts.aura * 2.2;
    const orbGrad = ctx.createRadialGradient(0, -26, 0.5, 0, -26, orbR * 2.6);
    orbGrad.addColorStop(0, '#fef9c3');
    orbGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.85)');
    orbGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(0, -26, orbR * 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -26, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  };

  for (let c = 0; c < 4; c++) {
    const bob = Math.sin((c / 4) * Math.PI * 2) * 1.5;
    drawHeroFrame(c, 0, { bobY: bob, legSwing: 0, lean: 0, staffRaise: bob * 0.08, aura: 0.2 });
    const name = `idle_${c}`;
    frames[name] = { frame: { x: c * fw, y: 0, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.idle?.push(name);
  }

  const walkSwings = [-0.7, 0, 0.7, 0];
  for (let c = 0; c < 4; c++) {
    const swing = walkSwings[c] ?? 0;
    const bob = -Math.abs(swing) * 2.5;
    drawHeroFrame(c, 1, { bobY: bob, legSwing: swing, lean: 0.06, staffRaise: 0.1, aura: 0.25 });
    const name = `walk_${c}`;
    frames[name] = { frame: { x: c * fw, y: fh, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.walk?.push(name);
  }

  const runSwings = [-1.15, 0.15, 1.15, -0.15];
  for (let c = 0; c < 4; c++) {
    const swing = runSwings[c] ?? 0;
    const bob = -Math.abs(swing) * 3.2;
    drawHeroFrame(c, 2, { bobY: bob, legSwing: swing, lean: 0.16, staffRaise: 0.2, aura: 0.45 });
    const name = `run_${c}`;
    frames[name] = { frame: { x: c * fw, y: fh * 2, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.run?.push(name);
  }

  for (let c = 0; c < 4; c++) {
    const raise = c < 3 ? 0.35 + c * 0.3 : 0.4;
    drawHeroFrame(c, 3, {
      bobY: c === 1 ? -4 : -2,
      legSwing: c >= 2 ? 0.9 : 0.1,
      lean: c >= 2 ? 0.24 : -0.05,
      staffRaise: raise,
      aura: 1.0,
    });
    const name = `action_${c}`;
    frames[name] = { frame: { x: c * fw, y: fh * 3, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    if (c < 3) animations.interact?.push(name);
    if (c >= 2) animations.dash?.push(name);
  }

  return {
    canvas,
    sheet: {
      frames,
      animations,
      meta: { size: { w: canvas.width, h: canvas.height } },
    },
  };
}

function createTreeCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  const trunkGrad = ctx.createLinearGradient(cx - 18, h - 90, cx + 18, h - 8);
  trunkGrad.addColorStop(0, '#523828');
  trunkGrad.addColorStop(0.55, '#332219');
  trunkGrad.addColorStop(1, '#1a110d');
  ctx.fillStyle = trunkGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 21, h - 7);
  ctx.quadraticCurveTo(cx - 11, h - 40, cx - 9, h - 104);
  ctx.lineTo(cx + 9, h - 104);
  ctx.quadraticCurveTo(cx + 11, h - 40, cx + 22, h - 7);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(20, 12, 8, 0.45)';
  ctx.lineWidth = 1.4;
  for (const bx of [-6, 0, 5]) {
    ctx.beginPath();
    ctx.moveTo(cx + bx, h - 84);
    ctx.quadraticCurveTo(cx + bx * 1.4, h - 42, cx + bx * 1.7, h - 12);
    ctx.stroke();
  }

  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 14, h - 10, 12, 5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 14, h - 9, 10, 4.5, 0.2, 0, Math.PI * 2);
  ctx.fill();

  const tiers = [
    { y: h - 56, halfW: 72, tierH: 74, c1: '#115e59', c2: '#06262a', highlight: 'rgba(94, 234, 212, 0.2)' },
    { y: h - 102, halfW: 58, tierH: 68, c1: '#157569', c2: '#083236', highlight: 'rgba(110, 231, 183, 0.22)' },
    { y: h - 144, halfW: 43, tierH: 62, c1: '#1e8a77', c2: '#0e4444', highlight: 'rgba(167, 243, 208, 0.25)' },
  ];

  for (const t of tiers) {
    const g = ctx.createRadialGradient(cx - 14, t.y - t.tierH * 0.48, 5, cx + 4, t.y - 8, t.halfW * 1.15);
    g.addColorStop(0, t.c1);
    g.addColorStop(1, t.c2);
    ctx.fillStyle = g;

    ctx.beginPath();
    ctx.moveTo(cx, t.y - t.tierH);
    ctx.bezierCurveTo(cx + t.halfW * 0.48, t.y - t.tierH * 0.55, cx + t.halfW * 0.88, t.y - 16, cx + t.halfW, t.y);
    ctx.quadraticCurveTo(cx + t.halfW * 0.36, t.y + 13, cx, t.y + 8);
    ctx.quadraticCurveTo(cx - t.halfW * 0.36, t.y + 13, cx - t.halfW, t.y);
    ctx.bezierCurveTo(cx - t.halfW * 0.88, t.y - 16, cx - t.halfW * 0.48, t.y - t.tierH * 0.55, cx, t.y - t.tierH);
    ctx.fill();

    ctx.fillStyle = t.highlight;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.ellipse(cx - 4 + k * (t.halfW * 0.29), t.y - t.tierH * 0.36 + Math.abs(k) * 7, 13, 7, k * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

function createMossBoulderCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const baseY = h - 8;

  const rockGrad = ctx.createLinearGradient(12, 10, w - 12, baseY);
  rockGrad.addColorStop(0, '#64748b');
  rockGrad.addColorStop(0.5, '#3f4b5e');
  rockGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = rockGrad;
  ctx.beginPath();
  ctx.moveTo(10, baseY);
  ctx.lineTo(16, h * 0.42);
  ctx.lineTo(cx - 12, 14);
  ctx.lineTo(cx + 18, 18);
  ctx.lineTo(w - 14, h * 0.48);
  ctx.lineTo(w - 8, baseY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.beginPath();
  ctx.moveTo(16, h * 0.42);
  ctx.lineTo(cx - 12, 14);
  ctx.lineTo(cx + 4, h * 0.46);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.moveTo(cx + 4, h * 0.46);
  ctx.lineTo(cx + 18, 18);
  ctx.lineTo(w - 14, h * 0.48);
  ctx.lineTo(w - 8, baseY);
  ctx.lineTo(cx - 2, baseY);
  ctx.closePath();
  ctx.fill();

  applyStoneGrain(ctx, 14, 16, w - 28, h - 26, 41);

  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 8, 22, 16, 6, -0.18, 0, Math.PI * 2);
  ctx.ellipse(cx + 14, h * 0.48, 10, 5, 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 10, h * 0.56);
  ctx.lineTo(cx - 2, h * 0.72);
  ctx.lineTo(cx + 6, h * 0.68);
  ctx.stroke();

  return canvas;
}

function createFernCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const by = h - 6;

  for (let i = -3; i <= 3; i++) {
    const ang = i * 0.28;
    const len = 35 - Math.abs(i) * 3.5;
    ctx.save();
    ctx.translate(cx, by);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, '#064e3b');
    g.addColorStop(0.5, '#0d9488');
    g.addColorStop(1, '#34d399');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-7.5, -len * 0.55, 0, -len);
    ctx.quadraticCurveTo(7.5, -len * 0.55, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  return canvas;
}

function createMushroomClusterCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const caps = [
    { x: w * 0.34, y: h - 18, r: 10 },
    { x: w * 0.56, y: h - 27, r: 13.5 },
    { x: w * 0.73, y: h - 14, r: 8.5 },
  ];
  for (const m of caps) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(m.x - 2.5, m.y, 5, h - 6 - m.y);
    const glow = ctx.createRadialGradient(m.x, m.y, 1, m.x, m.y, m.r * 2);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.58)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r * 2, 0, Math.PI * 2);
    ctx.fill();

    const capG = ctx.createLinearGradient(m.x - m.r, m.y - m.r, m.x + m.r, m.y);
    capG.addColorStop(0, '#a5f3fc');
    capG.addColorStop(1, '#0284c7');
    ctx.fillStyle = capG;
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, m.r, m.r * 0.58, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function createRuinPillarCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 29, h - 20, 58, 14);
  ctx.fillStyle = '#475569';
  ctx.fillRect(cx - 31, h - 26, 62, 7);

  const shaftGrad = ctx.createLinearGradient(cx - 22, 18, cx + 22, h - 24);
  shaftGrad.addColorStop(0, '#94a3b8');
  shaftGrad.addColorStop(0.45, '#475569');
  shaftGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 20, h - 26);
  ctx.lineTo(cx - 18, 26);
  ctx.lineTo(cx + 2, 14);
  ctx.lineTo(cx + 18, 22);
  ctx.lineTo(cx + 20, h - 26);
  ctx.closePath();
  ctx.fill();

  applyStoneGrain(ctx, cx - 18, 24, 36, h - 52, 73);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.lineWidth = 1.5;
  for (const fx of [-9, 0, 9]) {
    ctx.beginPath();
    ctx.moveTo(cx + fx, 29);
    ctx.lineTo(cx + fx, h - 28);
    ctx.stroke();
  }

  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 11, h - 27, 11, 5, 0.1, 0, Math.PI * 2);
  ctx.ellipse(cx + 11, 48, 7, 13, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 40);
  ctx.lineTo(cx, 80);
  ctx.moveTo(cx - 7, 54);
  ctx.lineTo(cx + 7, 54);
  ctx.moveTo(cx - 5, 67);
  ctx.lineTo(cx + 5, 67);
  ctx.stroke();

  return canvas;
}

function createStoneArchCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const g = ctx.createLinearGradient(0, 12, w, h);
  g.addColorStop(0, '#74859d');
  g.addColorStop(0.55, '#475569');
  g.addColorStop(1, '#1e293b');
  ctx.fillStyle = g;

  ctx.fillRect(20, 48, 29, h - 56);
  ctx.fillRect(w - 49, 48, 29, h - 56);

  ctx.beginPath();
  ctx.arc(cx, 64, 68, Math.PI, 0, false);
  ctx.lineTo(w - 20, 64);
  ctx.arc(cx, 64, 39, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();

  applyStoneGrain(ctx, 20, 16, w - 40, h - 30, 91);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
  ctx.lineWidth = 1.5;
  for (const y of [86, 122]) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(49, y);
    ctx.moveTo(w - 49, y);
    ctx.lineTo(w - 20, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(36, 56, 14, 7, 0.3, 0, Math.PI * 2);
  ctx.ellipse(w - 38, 94, 11, 6, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, 22, 6.5, 0, Math.PI * 2);
  ctx.stroke();

  return canvas;
}

function createLanternCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 3.5, 28, 7, h - 36);
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx - 12, h - 13, 24, 8);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, 28);
  ctx.quadraticCurveTo(cx + 8, 16, cx + 15, 26);
  ctx.stroke();

  const lx = cx + 15;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(lx - 9, 32);
  ctx.lineTo(lx + 9, 32);
  ctx.lineTo(lx + 6, 53);
  ctx.lineTo(lx - 6, 53);
  ctx.closePath();
  ctx.fill();

  const glow = ctx.createRadialGradient(lx, 42, 1, lx, 42, 15);
  glow.addColorStop(0, '#fef9c3');
  glow.addColorStop(0.55, '#f59e0b');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, 42, 15, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function createBrazierCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  const baseGrad = ctx.createLinearGradient(cx - 18, h - 42, cx + 18, h - 6);
  baseGrad.addColorStop(0, '#64748b');
  baseGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 19, h - 8);
  ctx.lineTo(cx - 12, h - 42);
  ctx.lineTo(cx + 12, h - 42);
  ctx.lineTo(cx + 19, h - 8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(cx, h - 44, 24, 10, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.ellipse(cx, h - 44, 24, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const fireGlow = ctx.createRadialGradient(cx, h - 54, 2, cx, h - 54, 26);
  fireGlow.addColorStop(0, '#fef08a');
  fireGlow.addColorStop(0.45, 'rgba(249, 115, 22, 0.85)');
  fireGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = fireGlow;
  ctx.beginPath();
  ctx.arc(cx, h - 54, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.moveTo(cx - 11, h - 45);
  ctx.quadraticCurveTo(cx - 5, h - 76, cx, h - 80);
  ctx.quadraticCurveTo(cx + 6, h - 74, cx + 11, h - 45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(cx - 5, h - 46);
  ctx.quadraticCurveTo(cx, h - 66, cx + 5, h - 46);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

function createDoorGateCanvas(w: number, h: number, open: boolean): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const baseY = h - 8;

  // Stone gate frame pillars
  const frameGrad = ctx.createLinearGradient(0, 12, w, baseY);
  frameGrad.addColorStop(0, '#475569');
  frameGrad.addColorStop(0.5, '#334155');
  frameGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = frameGrad;
  ctx.fillRect(10, 16, 18, baseY - 16);
  ctx.fillRect(w - 28, 16, 18, baseY - 16);
  // Lintel header
  ctx.fillRect(6, 10, w - 12, 18);
  applyStoneGrain(ctx, 8, 10, w - 16, 20, 19);

  if (open) {
    // Faint glowing archway threshold mist when open
    const mist = ctx.createLinearGradient(cx, 28, cx, baseY);
    mist.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    mist.addColorStop(0.6, 'rgba(56, 189, 248, 0.08)');
    mist.addColorStop(1, 'rgba(14, 165, 233, 0.02)');
    ctx.fillStyle = mist;
    ctx.fillRect(28, 28, w - 56, baseY - 28);

    // Subtle open glyph on lintel
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx, 19, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Solid carved stone & iron gate slab
    const slabGrad = ctx.createLinearGradient(28, 28, w - 28, baseY);
    slabGrad.addColorStop(0, '#334155');
    slabGrad.addColorStop(0.5, '#1e293b');
    slabGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = slabGrad;
    ctx.fillRect(28, 28, w - 56, baseY - 28);
    applyStoneGrain(ctx, 28, 28, w - 56, baseY - 28, 37);

    // Iron reinforcement bars
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(28, 48, w - 56, 6);
    ctx.fillRect(28, 86, w - 56, 6);
    ctx.fillRect(cx - 2, 28, 4, baseY - 28);

    // Center glowing rune lock emblem
    const glow = ctx.createRadialGradient(cx, 70, 2, cx, 70, 22);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.9)');
    glow.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, 70, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 56);
    ctx.lineTo(cx + 10, 70);
    ctx.lineTo(cx, 84);
    ctx.lineTo(cx - 10, 70);
    ctx.closePath();
    ctx.stroke();

    // Lintel lock indicator
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(cx, 19, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return canvas;
}

function createShrineCanvas(w: number, h: number, lit: boolean): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(cx, h - 14, 38, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = lit ? 'rgba(56, 189, 248, 0.78)' : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, h - 15, 30, 11, 0, 0, Math.PI * 2);
  ctx.stroke();

  const altarGrad = ctx.createLinearGradient(cx - 24, h - 58, cx + 24, h - 16);
  altarGrad.addColorStop(0, '#64748b');
  altarGrad.addColorStop(1, '#334155');
  ctx.fillStyle = altarGrad;
  ctx.fillRect(cx - 22, h - 55, 44, 40);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(cx - 27, h - 59, 54, 7);

  const crystalTop = 14;
  const crystalBot = h - 66;
  if (lit) {
    const aura = ctx.createRadialGradient(cx, (crystalTop + crystalBot) * 0.5, 2, cx, (crystalTop + crystalBot) * 0.5, 36);
    aura.addColorStop(0, 'rgba(56, 189, 248, 0.6)');
    aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, (crystalTop + crystalBot) * 0.5, 36, 0, Math.PI * 2);
    ctx.fill();
  }

  const crystalGrad = ctx.createLinearGradient(cx - 15, crystalTop, cx + 15, crystalBot);
  if (lit) {
    crystalGrad.addColorStop(0, '#e0f2fe');
    crystalGrad.addColorStop(0.45, '#2dd4bf');
    crystalGrad.addColorStop(1, '#0284c7');
  } else {
    crystalGrad.addColorStop(0, '#94a3b8');
    crystalGrad.addColorStop(1, '#334155');
  }

  ctx.fillStyle = crystalGrad;
  ctx.beginPath();
  ctx.moveTo(cx, crystalTop);
  ctx.lineTo(cx + 15, (crystalTop + crystalBot) * 0.5);
  ctx.lineTo(cx, crystalBot);
  ctx.lineTo(cx - 15, (crystalTop + crystalBot) * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = lit ? '#e0f2fe' : '#64748b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return canvas;
}

function createWaterTileCanvas(w: number, h: number, waterImg: HTMLImageElement | null): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  if (waterImg && waterImg.width > 0 && waterImg.height > 0) {
    // Crop the lower-center submerged stone & ripple water surface (avoiding sky/trees at top)
    const sx = Math.floor(waterImg.width * 0.14);
    const sy = Math.floor(waterImg.height * 0.48);
    const sw = Math.floor(waterImg.width * 0.72);
    const sh = Math.floor(waterImg.height * 0.48);
    ctx.drawImage(waterImg, sx, sy, sw, sh, 0, 0, w, h);
    ctx.fillStyle = 'rgba(8, 47, 73, 0.22)';
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(1, '#082f49');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return canvas;
}

function createWaterPoolDecalCanvas(w: number, h: number, waterImg: HTMLImageElement | null): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  // Stone basin rim
  ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.46, h * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Inner clipped water pool
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.41, h * 0.37, 0, 0, Math.PI * 2);
  ctx.clip();
  if (waterImg && waterImg.width > 0 && waterImg.height > 0) {
    const sx = Math.floor(waterImg.width * 0.12);
    const sy = Math.floor(waterImg.height * 0.48);
    const sw = Math.floor(waterImg.width * 0.76);
    const sh = Math.floor(waterImg.height * 0.48);
    ctx.drawImage(waterImg, sx, sy, sw, sh, 0, 0, w, h);
  } else {
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, w, h);
  }
  const sheen = ctx.createRadialGradient(cx - 24, cy - 12, 8, cx, cy, w * 0.42);
  sheen.addColorStop(0, 'rgba(125, 211, 252, 0.26)');
  sheen.addColorStop(1, 'rgba(8, 47, 73, 0.35)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Soft cyan shoreline highlight
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.41, h * 0.37, 0, 0, Math.PI * 2);
  ctx.stroke();

  return canvas;
}

function createIsoTileCanvas(
  w: number,
  h: number,
  variant: 'stone' | 'moss' | 'runic',
  textureImg: HTMLImageElement | null
): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const topH = 64;
  const depth = 18;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, 2);
  ctx.lineTo(w - 2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(2, topH * 0.5 + 2);
  ctx.closePath();
  ctx.clip();

  if (textureImg) {
    ctx.drawImage(textureImg, 0, 0, w, topH + 8);
    ctx.fillStyle =
      variant === 'stone'
        ? 'rgba(30, 41, 59, 0.2)'
        : variant === 'runic'
        ? 'rgba(14, 116, 144, 0.14)'
        : 'rgba(6, 78, 59, 0.22)';
    ctx.fillRect(0, 0, w, topH + 8);
  } else {
    ctx.fillStyle = variant === 'stone' ? '#334155' : variant === 'runic' ? '#1e293b' : '#164e45';
    ctx.fillRect(0, 0, w, topH + 8);
  }
  ctx.restore();

  ctx.fillStyle = variant === 'stone' ? '#1e293b' : variant === 'runic' ? '#172554' : '#0f3632';
  ctx.beginPath();
  ctx.moveTo(2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(cx, topH + 2 + depth);
  ctx.lineTo(2, topH * 0.5 + 2 + depth);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = variant === 'stone' ? '#0f172a' : variant === 'runic' ? '#0f172a' : '#092322';
  ctx.beginPath();
  ctx.moveTo(w - 2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(cx, topH + 2 + depth);
  ctx.lineTo(w - 2, topH * 0.5 + 2 + depth);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle =
    variant === 'stone'
      ? 'rgba(148, 163, 184, 0.4)'
      : variant === 'runic'
      ? 'rgba(56, 189, 248, 0.48)'
      : 'rgba(94, 234, 212, 0.3)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(2, topH * 0.5 + 2);
  ctx.lineTo(cx, 2);
  ctx.lineTo(w - 2, topH * 0.5 + 2);
  ctx.stroke();

  return canvas;
}

function createParallaxRidgeCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 30, 0, h);
  grad.addColorStop(0, 'rgba(30, 58, 95, 0.85)');
  grad.addColorStop(1, 'rgba(11, 22, 38, 0.94)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 48) {
    const peak = h * 0.32 + Math.sin(x * 0.008) * 52 + Math.cos(x * 0.021) * 26;
    ctx.lineTo(x, peak);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

function createParallaxTreeLineCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 60, 0, h);
  grad.addColorStop(0, '#0f2338');
  grad.addColorStop(1, '#07111e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - 32, w, 32);

  for (let x = 20; x < w; x += 44) {
    const treeH = 85 + ((x * 19) % 85);
    ctx.beginPath();
    ctx.moveTo(x, h - treeH);
    ctx.lineTo(x + 25, h - 28);
    ctx.lineTo(x - 25, h - 28);
    ctx.closePath();
    ctx.fill();
  }
  return canvas;
}

function createItemKeyCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  const glow = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy - 2, 26);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI * 0.25);

  // Key shaft
  const metal = ctx.createLinearGradient(-16, -6, 18, 6);
  metal.addColorStop(0, '#fef08a');
  metal.addColorStop(0.5, '#f59e0b');
  metal.addColorStop(1, '#b45309');
  ctx.fillStyle = metal;
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2;

  ctx.fillRect(-4, -3, 24, 6);
  ctx.strokeRect(-4, -3, 24, 6);

  // Teeth
  ctx.fillRect(10, 3, 4, 7);
  ctx.strokeRect(10, 3, 4, 7);
  ctx.fillRect(16, 3, 4, 9);
  ctx.strokeRect(16, 3, 4, 9);

  // Ornate bow ring
  ctx.beginPath();
  ctx.arc(-11, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-11, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
  return canvas;
}

function createItemBladeCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  const glow = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy - 2, 27);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 27, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy + 2);
  ctx.rotate(Math.PI * 0.25);

  // Blade
  const blade = ctx.createLinearGradient(-5, -24, 5, 4);
  blade.addColorStop(0, '#f0f9ff');
  blade.addColorStop(0.5, '#7dd3fc');
  blade.addColorStop(1, '#0284c7');
  ctx.fillStyle = blade;
  ctx.strokeStyle = '#082f49';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.lineTo(5.5, -14);
  ctx.lineTo(4.5, 4);
  ctx.lineTo(-4.5, 4);
  ctx.lineTo(-5.5, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crossguard
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-10, 4, 20, 4.5);
  ctx.strokeStyle = '#451a03';
  ctx.strokeRect(-10, 4, 20, 4.5);

  // Hilt & pommel
  ctx.fillStyle = '#334155';
  ctx.fillRect(-2.8, 8.5, 5.6, 10);
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(0, 20, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return canvas;
}

function createItemPotionCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5 + 3;

  const glow = ctx.createRadialGradient(cx, cy + 2, 2, cx, cy + 2, 25);
  glow.addColorStop(0, 'rgba(52, 211, 153, 0.52)');
  glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy + 2, 25, 0, Math.PI * 2);
  ctx.fill();

  // Glass bottle neck
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.fillRect(cx - 5, cy - 18, 10, 10);
  ctx.strokeRect(cx - 5, cy - 18, 10, 10);

  // Cork
  ctx.fillStyle = '#b45309';
  ctx.fillRect(cx - 4.5, cy - 23, 9, 5.5);
  ctx.strokeRect(cx - 4.5, cy - 23, 9, 5.5);

  // Flask bulb
  const liquid = ctx.createLinearGradient(cx - 12, cy - 4, cx + 12, cy + 16);
  liquid.addColorStop(0, '#a7f3d0');
  liquid.addColorStop(0.5, '#10b981');
  liquid.addColorStop(1, '#047857');
  ctx.fillStyle = liquid;
  ctx.beginPath();
  ctx.arc(cx, cy + 3, 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glass specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy - 1, 3.2, 6, -0.45, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function createItemRelicCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const cy = h * 0.5;

  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 27);
  glow.addColorStop(0, 'rgba(192, 132, 252, 0.58)');
  glow.addColorStop(1, 'rgba(192, 132, 252, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  ctx.fill();

  // Outer brass ring
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();

  // Diamond gem core
  const gem = ctx.createLinearGradient(cx - 10, cy - 14, cx + 10, cy + 14);
  gem.addColorStop(0, '#f3e8ff');
  gem.addColorStop(0.5, '#a855f7');
  gem.addColorStop(1, '#581c87');
  ctx.fillStyle = gem;
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 13);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx, cy + 13);
  ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx + 4, cy - 1);
  ctx.lineTo(cx, cy - 2);
  ctx.lineTo(cx - 4, cy - 1);
  ctx.closePath();
  ctx.fill();

  return canvas;
}
