import { AssetManager } from '../assets/AssetManager';
import { SpriteSheetJSON } from '../assets/TextureAtlas';
import moonstoneSkyUrl from '../assets/images/moonstone_twilight_sky_1797034221696.jpg';
import citadelSkyUrl from '../assets/images/citadel_golden_sky_1797034221858.jpg';
import mossGroundUrl from '../assets/images/mossy_sanctuary_ground_1797034220469.jpg';
import cobbleGroundUrl from '../assets/images/carved_courtyard_cobble_1797034221261.jpg';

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
    ],
  });
}

export async function generateProceduralDemoAssets(assets: AssetManager): Promise<void> {
  if (typeof document === 'undefined') return;

  // 1. Hero multi-frame sprite sheet (64x80 per frame, 4x4 grid = 256x320)
  const { canvas: heroCanvas, sheet: heroSheet } = createHeroSpriteSheet();
  assets.registerGeneratedAtlas('hero', heroCanvas, heroSheet, 'characters', {
    role: 'player',
    frameSize: '64x80',
  });

  // 2. Stylized foliage & foreground nature props
  assets.registerGeneratedTexture('elder_tree', createTreeCanvas(164, 212), 'foliage', {
    kind: 'foliage',
  });
  assets.registerGeneratedTexture('fern_cluster', createFernCanvas(76, 56), 'foliage', {
    kind: 'foliage',
  });
  assets.registerGeneratedTexture('glow_mushroom', createMushroomClusterCanvas(64, 54), 'foliage', {
    kind: 'bioluminescent',
  });

  // 3. Carved moonstone ruin architecture
  assets.registerGeneratedTexture('ruin_pillar', createRuinPillarCanvas(84, 148), 'architecture', {
    kind: 'architecture',
  });
  assets.registerGeneratedTexture('stone_arch', createStoneArchCanvas(172, 168), 'architecture', {
    kind: 'architecture',
  });

  // 4. Lighting fixtures & arcane shrines
  assets.registerGeneratedTexture('lantern_post', createLanternCanvas(64, 128), 'lighting-props', {
    kind: 'light-fixture',
  });
  assets.registerGeneratedTexture('shrine_dormant', createShrineCanvas(98, 126, false), 'interactive', {
    state: 'dormant',
  });
  assets.registerGeneratedTexture('shrine_lit', createShrineCanvas(98, 126, true), 'interactive', {
    state: 'awakened',
  });

  // 5. Isometric 2:1 extruded painterly tiles textured from our generated terrain images
  const [mossImg, cobbleImg] = await Promise.all([
    loadImageSafe(mossGroundUrl),
    loadImageSafe(cobbleGroundUrl),
  ]);
  assets.registerGeneratedTexture('iso_stone', createIsoTileCanvas(128, 86, 'stone', cobbleImg), 'terrain-iso');
  assets.registerGeneratedTexture('iso_moss', createIsoTileCanvas(128, 86, 'moss', mossImg), 'terrain-iso');

  // 6. Parallax atmospheric ridge layers
  assets.registerGeneratedTexture(
    'parallax_ridges',
    createParallaxRidgeCanvas(1280, 280, '#102138', 0.88),
    'environment-sky'
  );
  assets.registerGeneratedTexture(
    'parallax_treeline',
    createParallaxTreeLineCanvas(1280, 260, '#0a1626'),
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

    // Legs & Boots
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

    // Inner Tunic
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-8, -42, 16, 25);

    // Cloak / Mantle with multi-tone gradient & drape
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

    // Gold Trim & Sash
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-11, -17);
    ctx.lineTo(12, -16);
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.fillRect(-8, -28, 16, 3);

    // Collar / Mantle Rim
    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.ellipse(0, -45, 11, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head & Shadowed Face
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(1, -54, 7.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -56, 7.6, Math.PI, Math.PI * 2);
    ctx.fill();

    // Hood Peak with rim light
    const hoodGrad = ctx.createLinearGradient(-10, -68, 10, -50);
    hoodGrad.addColorStop(0, '#2dd4bf');
    hoodGrad.addColorStop(1, '#0f766e');
    ctx.fillStyle = hoodGrad;
    ctx.beginPath();
    ctx.moveTo(-10, -50);
    ctx.quadraticCurveTo(0, -69, 10, -51);
    ctx.quadraticCurveTo(0, -57, -10, -50);
    ctx.fill();

    // Glowing Arcane Eyes
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(3, -55, 3, 2);

    // Lantern Staff
    ctx.save();
    ctx.translate(12, -33 - opts.staffRaise * 10);
    ctx.rotate(-0.18 + opts.staffRaise * 0.45);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 19);
    ctx.lineTo(0, -25);
    ctx.stroke();

    // Staff Brass Ring
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -24, 5, 0, Math.PI * 2);
    ctx.stroke();

    // Staff Crystal Orb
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

  // Rooted Trunk & Bark Texture
  const trunkGrad = ctx.createLinearGradient(cx - 16, h - 85, cx + 16, h - 8);
  trunkGrad.addColorStop(0, '#432d22');
  trunkGrad.addColorStop(0.6, '#2a1c15');
  trunkGrad.addColorStop(1, '#1a110d');
  ctx.fillStyle = trunkGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 18, h - 8);
  ctx.quadraticCurveTo(cx - 10, h - 38, cx - 8, h - 98);
  ctx.lineTo(cx + 8, h - 98);
  ctx.quadraticCurveTo(cx + 10, h - 38, cx + 19, h - 8);
  ctx.closePath();
  ctx.fill();

  // Mossy base roots
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 12, h - 11, 10, 4.5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 12, h - 10, 9, 4, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Layered Canopy Foliage Tiers with Depth & Rim Highlights
  const tiers = [
    { y: h - 54, halfW: 68, tierH: 70, c1: '#0f4c4c', c2: '#07272b' },
    { y: h - 96, halfW: 54, tierH: 64, c1: '#155e59', c2: '#0a3336' },
    { y: h - 136, halfW: 40, tierH: 58, c1: '#1e786c', c2: '#0f4040' },
  ];

  for (const t of tiers) {
    const g = ctx.createRadialGradient(cx - 10, t.y - t.tierH * 0.45, 6, cx, t.y - 10, t.halfW * 1.15);
    g.addColorStop(0, t.c1);
    g.addColorStop(1, t.c2);
    ctx.fillStyle = g;

    // Main bough silhouette with scalloped clusters
    ctx.beginPath();
    ctx.moveTo(cx, t.y - t.tierH);
    ctx.bezierCurveTo(cx + t.halfW * 0.45, t.y - t.tierH * 0.55, cx + t.halfW * 0.85, t.y - 16, cx + t.halfW, t.y);
    ctx.quadraticCurveTo(cx + t.halfW * 0.35, t.y + 12, cx, t.y + 8);
    ctx.quadraticCurveTo(cx - t.halfW * 0.35, t.y + 12, cx - t.halfW, t.y);
    ctx.bezierCurveTo(cx - t.halfW * 0.85, t.y - 16, cx - t.halfW * 0.45, t.y - t.tierH * 0.55, cx, t.y - t.tierH);
    ctx.fill();

    // Painterly leaf tufts & moonlit edge sheen
    ctx.fillStyle = 'rgba(94, 234, 212, 0.16)';
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.ellipse(cx + k * (t.halfW * 0.32), t.y - t.tierH * 0.3 + Math.abs(k) * 8, 12, 7, k * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

function createFernCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const by = h - 6;

  for (let i = -3; i <= 3; i++) {
    const ang = i * 0.28;
    const len = 34 - Math.abs(i) * 3.5;
    ctx.save();
    ctx.translate(cx, by);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, '#064e3b');
    g.addColorStop(1, '#34d399');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-7, -len * 0.55, 0, -len);
    ctx.quadraticCurveTo(7, -len * 0.55, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  return canvas;
}

function createMushroomClusterCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const caps = [
    { x: w * 0.35, y: h - 18, r: 10 },
    { x: w * 0.56, y: h - 26, r: 13 },
    { x: w * 0.72, y: h - 14, r: 8 },
  ];
  for (const m of caps) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(m.x - 2.5, m.y, 5, h - 6 - m.y);
    const glow = ctx.createRadialGradient(m.x, m.y, 1, m.x, m.y, m.r * 1.8);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r * 1.8, 0, Math.PI * 2);
    ctx.fill();

    const capG = ctx.createLinearGradient(m.x - m.r, m.y - m.r, m.x + m.r, m.y);
    capG.addColorStop(0, '#67e8f9');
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

  // Stepped Plinth
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 28, h - 20, 56, 14);
  ctx.fillStyle = '#475569';
  ctx.fillRect(cx - 30, h - 25, 60, 7);

  // Fluted Column Shaft
  const shaftGrad = ctx.createLinearGradient(cx - 20, 20, cx + 20, h - 24);
  shaftGrad.addColorStop(0, '#94a3b8');
  shaftGrad.addColorStop(0.45, '#475569');
  shaftGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 19, h - 25);
  ctx.lineTo(cx - 17, 26);
  ctx.lineTo(cx + 2, 16);
  ctx.lineTo(cx + 17, 22);
  ctx.lineTo(cx + 19, h - 25);
  ctx.closePath();
  ctx.fill();

  // Vertical Stone Fluting
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.5;
  for (const fx of [-8, 0, 8]) {
    ctx.beginPath();
    ctx.moveTo(cx + fx, 30);
    ctx.lineTo(cx + fx, h - 28);
    ctx.stroke();
  }

  // Moss Overgrowth
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 10, h - 27, 11, 5, 0.1, 0, Math.PI * 2);
  ctx.ellipse(cx + 10, 48, 7, 13, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Arcane Etched Rune
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 40);
  ctx.lineTo(cx, 78);
  ctx.moveTo(cx - 7, 54);
  ctx.lineTo(cx + 7, 54);
  ctx.moveTo(cx - 5, 66);
  ctx.lineTo(cx + 5, 66);
  ctx.stroke();

  return canvas;
}

function createStoneArchCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const g = ctx.createLinearGradient(0, 12, w, h);
  g.addColorStop(0, '#64748b');
  g.addColorStop(1, '#1e293b');
  ctx.fillStyle = g;

  // Left & Right Pillars
  ctx.fillRect(20, 48, 28, h - 56);
  ctx.fillRect(w - 48, 48, 28, h - 56);

  // Archway Crown
  ctx.beginPath();
  ctx.arc(cx, 62, 66, Math.PI, 0, false);
  ctx.lineTo(w - 20, 62);
  ctx.arc(cx, 62, 38, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();

  // Moss & Keystone Rune
  ctx.fillStyle = '#166534';
  ctx.beginPath();
  ctx.ellipse(36, 56, 14, 7, 0.3, 0, Math.PI * 2);
  ctx.ellipse(w - 38, 92, 11, 6, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, 22, 6, 0, Math.PI * 2);
  ctx.stroke();

  return canvas;
}

function createLanternCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  // Wrought Iron Post & Base
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 3.5, 28, 7, h - 36);
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx - 12, h - 13, 24, 8);

  // Curved Bracket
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

  const glow = ctx.createRadialGradient(lx, 42, 1, lx, 42, 14);
  glow.addColorStop(0, '#fef9c3');
  glow.addColorStop(0.55, '#f59e0b');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, 42, 14, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function createShrineCanvas(w: number, h: number, lit: boolean): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  // Circular Stone Dais
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(cx, h - 14, 38, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = lit ? 'rgba(56, 189, 248, 0.7)' : 'rgba(100, 116, 139, 0.35)';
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

  // Floating Crystal Obelisk
  const crystalTop = 14;
  const crystalBot = h - 66;
  if (lit) {
    const aura = ctx.createRadialGradient(cx, (crystalTop + crystalBot) * 0.5, 2, cx, (crystalTop + crystalBot) * 0.5, 34);
    aura.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, (crystalTop + crystalBot) * 0.5, 34, 0, Math.PI * 2);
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

function createIsoTileCanvas(
  w: number,
  h: number,
  variant: 'stone' | 'moss',
  textureImg: HTMLImageElement | null
): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const topH = 64;
  const depth = 18;

  // Top diamond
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
    ctx.fillStyle = variant === 'stone' ? 'rgba(30, 41, 59, 0.2)' : 'rgba(6, 78, 59, 0.22)';
    ctx.fillRect(0, 0, w, topH + 8);
  } else {
    ctx.fillStyle = variant === 'stone' ? '#334155' : '#164e45';
    ctx.fillRect(0, 0, w, topH + 8);
  }
  ctx.restore();

  // Left extruded bevel
  ctx.fillStyle = variant === 'stone' ? '#1e293b' : '#0f3632';
  ctx.beginPath();
  ctx.moveTo(2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(cx, topH + 2 + depth);
  ctx.lineTo(2, topH * 0.5 + 2 + depth);
  ctx.closePath();
  ctx.fill();

  // Right extruded bevel
  ctx.fillStyle = variant === 'stone' ? '#0f172a' : '#092322';
  ctx.beginPath();
  ctx.moveTo(w - 2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(cx, topH + 2 + depth);
  ctx.lineTo(w - 2, topH * 0.5 + 2 + depth);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = variant === 'stone' ? 'rgba(148, 163, 184, 0.4)' : 'rgba(94, 234, 212, 0.3)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(2, topH * 0.5 + 2);
  ctx.lineTo(cx, 2);
  ctx.lineTo(w - 2, topH * 0.5 + 2);
  ctx.stroke();

  return canvas;
}

function createParallaxRidgeCanvas(w: number, h: number, color: string, alpha: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 64) {
    const peak = h * 0.35 + Math.sin(x * 0.008) * 55 + Math.cos(x * 0.021) * 28;
    ctx.lineTo(x, peak);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

function createParallaxTreeLineCanvas(w: number, h: number, color: string): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  ctx.fillStyle = color;
  ctx.fillRect(0, h - 32, w, 32);

  for (let x = 20; x < w; x += 48) {
    const treeH = 90 + ((x * 19) % 80);
    ctx.beginPath();
    ctx.moveTo(x, h - treeH);
    ctx.lineTo(x + 26, h - 28);
    ctx.lineTo(x - 26, h - 28);
    ctx.closePath();
    ctx.fill();
  }
  return canvas;
}
