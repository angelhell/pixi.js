import { AssetManager } from '../assets/AssetManager';
import { SpriteSheetJSON } from '../assets/TextureAtlas';
import elderwoodSkyUrl from '../assets/images/elderwood_sky_backdrop_1797033154916.jpg';
import sanctumSkyUrl from '../assets/images/sanctum_sky_backdrop_1797033154614.jpg';

export function registerDemoManifestAssets(assets: AssetManager): void {
  assets.registerManifest({
    version: '1.0',
    assets: [
      {
        id: 'sky_elderwood',
        kind: 'texture',
        src: elderwoodSkyUrl,
        group: 'demo-backdrops',
        metadata: { scene: 'elderwood', role: 'skybox' },
      },
      {
        id: 'sky_sanctum',
        kind: 'texture',
        src: sanctumSkyUrl,
        group: 'demo-backdrops',
        metadata: { scene: 'sanctum', role: 'skybox' },
      },
    ],
  });
}

export function generateProceduralDemoAssets(assets: AssetManager): void {
  if (typeof document === 'undefined') return;

  // 1. Hero multi-frame sprite sheet (64x80 per frame, 4x4 grid = 256x320)
  const { canvas: heroCanvas, sheet: heroSheet } = createHeroSpriteSheet();
  assets.registerGeneratedAtlas('hero', heroCanvas, heroSheet, 'demo-sprites', {
    role: 'player',
    frameSize: '64x80',
  });

  // 2. Ancient pine / elder tree
  assets.registerGeneratedTexture('elder_tree', createTreeCanvas(144, 196), 'demo-props', {
    kind: 'foliage',
  });

  // 3. Mossy carved stone pillar
  assets.registerGeneratedTexture('ruin_pillar', createRuinPillarCanvas(76, 136), 'demo-props', {
    kind: 'architecture',
  });

  // 4. Lantern post
  assets.registerGeneratedTexture('lantern_post', createLanternCanvas(56, 120), 'demo-props', {
    kind: 'light-fixture',
  });

  // 5. Rune shrines (dormant & lit)
  assets.registerGeneratedTexture('shrine_dormant', createShrineCanvas(92, 116, false), 'demo-props', {
    state: 'dormant',
  });
  assets.registerGeneratedTexture('shrine_lit', createShrineCanvas(92, 116, true), 'demo-props', {
    state: 'awakened',
  });

  // 6. Ground tiles & stone paths
  assets.registerGeneratedTexture('ground_moss', createGroundTileCanvas(256, 256, 'moss'), 'demo-tiles');
  assets.registerGeneratedTexture('ground_cobble', createGroundTileCanvas(256, 256, 'cobble'), 'demo-tiles');

  // 7. Isometric 2:1 extruded tiles (128x84)
  assets.registerGeneratedTexture('iso_stone', createIsoTileCanvas(128, 84, 'stone'), 'demo-iso');
  assets.registerGeneratedTexture('iso_moss', createIsoTileCanvas(128, 84, 'moss'), 'demo-iso');

  // 8. Parallax transparent ridge layers
  assets.registerGeneratedTexture(
    'parallax_ridges',
    createParallaxRidgeCanvas(1280, 280, '#102138', 0.88),
    'demo-backdrops'
  );
  assets.registerGeneratedTexture(
    'parallax_treeline',
    createParallaxTreeLineCanvas(1280, 260, '#0a1626'),
    'demo-backdrops'
  );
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
    const oy = row * fh + fh * 0.86;
    ctx.save();
    ctx.translate(ox, oy + opts.bobY);
    ctx.rotate(opts.lean);

    // Legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-4, -18);
    ctx.lineTo(-5 - opts.legSwing * 7, -3);
    ctx.moveTo(4, -18);
    ctx.lineTo(5 + opts.legSwing * 7, -3);
    ctx.stroke();

    // Boots
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-5 - opts.legSwing * 7, -2, 4, 2.5, 0, 0, Math.PI * 2);
    ctx.ellipse(5 + opts.legSwing * 7, -2, 4, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cloak / Mantle
    const cloakGrad = ctx.createLinearGradient(0, -48, 0, -14);
    cloakGrad.addColorStop(0, '#0f766e');
    cloakGrad.addColorStop(1, '#115e59');
    ctx.fillStyle = cloakGrad;
    ctx.beginPath();
    ctx.moveTo(-12, -16);
    ctx.quadraticCurveTo(-14, -34, -8, -46);
    ctx.lineTo(8, -46);
    ctx.quadraticCurveTo(15 + opts.lean * 18, -32, 13, -15);
    ctx.closePath();
    ctx.fill();

    // Trim accent
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-10, -17);
    ctx.lineTo(11, -16);
    ctx.stroke();

    // Scarf / Hood
    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.ellipse(0, -45, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(1, -54, 8, 0, Math.PI * 2);
    ctx.fill();

    // Hood peak
    ctx.fillStyle = '#0d9488';
    ctx.beginPath();
    ctx.moveTo(-9, -51);
    ctx.quadraticCurveTo(0, -68, 10, -52);
    ctx.quadraticCurveTo(0, -58, -9, -51);
    ctx.fill();

    // Glowing eyes
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(3, -55, 3, 2);

    // Lantern Staff
    ctx.save();
    ctx.translate(11, -33 - opts.staffRaise * 10);
    ctx.rotate(-0.18 + opts.staffRaise * 0.45);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(0, -24);
    ctx.stroke();

    // Staff crystal orb
    const orbR = 4.2 + opts.aura * 2.2;
    const orbGrad = ctx.createRadialGradient(0, -26, 0.5, 0, -26, orbR * 2.4);
    orbGrad.addColorStop(0, '#fef08a');
    orbGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.8)');
    orbGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(0, -26, orbR * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -26, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  };

  // Row 0: idle (4 frames)
  for (let c = 0; c < 4; c++) {
    const bob = Math.sin((c / 4) * Math.PI * 2) * 1.5;
    drawHeroFrame(c, 0, { bobY: bob, legSwing: 0, lean: 0, staffRaise: bob * 0.08, aura: 0.2 });
    const name = `idle_${c}`;
    frames[name] = { frame: { x: c * fw, y: 0, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.idle?.push(name);
  }

  // Row 1: walk (4 frames)
  const walkSwings = [-0.7, 0, 0.7, 0];
  for (let c = 0; c < 4; c++) {
    const swing = walkSwings[c] ?? 0;
    const bob = -Math.abs(swing) * 2.5;
    drawHeroFrame(c, 1, { bobY: bob, legSwing: swing, lean: 0.06, staffRaise: 0.1, aura: 0.25 });
    const name = `walk_${c}`;
    frames[name] = { frame: { x: c * fw, y: fh, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.walk?.push(name);
  }

  // Row 2: run (4 frames)
  const runSwings = [-1.15, 0.15, 1.15, -0.15];
  for (let c = 0; c < 4; c++) {
    const swing = runSwings[c] ?? 0;
    const bob = -Math.abs(swing) * 3.2;
    drawHeroFrame(c, 2, { bobY: bob, legSwing: swing, lean: 0.16, staffRaise: 0.2, aura: 0.45 });
    const name = `run_${c}`;
    frames[name] = { frame: { x: c * fw, y: fh * 2, w: fw, h: fh }, anchor: { x: 0.5, y: 0.88 } };
    animations.run?.push(name);
  }

  // Row 3: interact (col 0..2) + dash (col 2..3)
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
    if (c < 3) {
      animations.interact?.push(name);
    }
    if (c >= 2) {
      animations.dash?.push(name);
    }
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

  // Trunk
  const trunkGrad = ctx.createLinearGradient(cx - 12, h - 75, cx + 12, h - 10);
  trunkGrad.addColorStop(0, '#33241c');
  trunkGrad.addColorStop(1, '#1e1612');
  ctx.fillStyle = trunkGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 12, h - 10);
  ctx.lineTo(cx - 7, h - 85);
  ctx.lineTo(cx + 7, h - 85);
  ctx.lineTo(cx + 13, h - 10);
  ctx.closePath();
  ctx.fill();

  // Pine tiers (bottom to top)
  const tiers = [
    { y: h - 55, halfW: 62, tierH: 64, c1: '#0c3b3d', c2: '#08262b' },
    { y: h - 92, halfW: 50, tierH: 58, c1: '#114f4d', c2: '#0b3236' },
    { y: h - 128, halfW: 36, tierH: 54, c1: '#17665e', c2: '#0f3f40' },
  ];

  for (const t of tiers) {
    const g = ctx.createLinearGradient(cx - t.halfW, t.y - t.tierH, cx + t.halfW, t.y);
    g.addColorStop(0, t.c1);
    g.addColorStop(1, t.c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, t.y - t.tierH);
    ctx.quadraticCurveTo(cx + t.halfW * 0.6, t.y - t.tierH * 0.35, cx + t.halfW, t.y);
    ctx.quadraticCurveTo(cx, t.y + 10, cx - t.halfW, t.y);
    ctx.quadraticCurveTo(cx - t.halfW * 0.6, t.y - t.tierH * 0.35, cx, t.y - t.tierH);
    ctx.fill();

    // Subtle moonlit rim highlight
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, t.y - t.tierH);
    ctx.lineTo(cx - t.halfW * 0.85, t.y - 4);
    ctx.stroke();
  }

  return canvas;
}

function createRuinPillarCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  // Base plinth
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx - 26, h - 22, 52, 16);
  ctx.fillStyle = '#475569';
  ctx.fillRect(cx - 26, h - 24, 52, 5);

  // Column shaft
  const shaftGrad = ctx.createLinearGradient(cx - 18, 22, cx + 18, h - 22);
  shaftGrad.addColorStop(0, '#64748b');
  shaftGrad.addColorStop(0.5, '#475569');
  shaftGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 18, h - 22);
  ctx.lineTo(cx - 16, 26);
  ctx.lineTo(cx + 16, 18);
  ctx.lineTo(cx + 18, h - 22);
  ctx.closePath();
  ctx.fill();

  // Moss patches
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.ellipse(cx - 10, h - 26, 10, 5, 0.1, 0, Math.PI * 2);
  ctx.ellipse(cx + 9, 44, 7, 12, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Glowing carved rune line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 38);
  ctx.lineTo(cx, 72);
  ctx.moveTo(cx - 6, 52);
  ctx.lineTo(cx + 6, 52);
  ctx.stroke();

  return canvas;
}

function createLanternCanvas(w: number, h: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  // Iron pole
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 3, 28, 6, h - 34);
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx - 11, h - 12, 22, 7);

  // Crossbar arm
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(cx - 3, 22, 18, 4);

  // Hanging lantern housing
  const lx = cx + 11;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(lx - 8, 32);
  ctx.lineTo(lx + 8, 32);
  ctx.lineTo(lx + 6, 50);
  ctx.lineTo(lx - 6, 50);
  ctx.closePath();
  ctx.fill();

  // Warm glass core
  const glow = ctx.createRadialGradient(lx, 41, 1, lx, 41, 11);
  glow.addColorStop(0, '#fef08a');
  glow.addColorStop(0.55, '#f59e0b');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, 41, 11, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function createShrineCanvas(w: number, h: number, lit: boolean): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;

  // Pedestal base
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(cx, h - 14, 34, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.fillRect(cx - 22, h - 52, 44, 38);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(cx - 26, h - 56, 52, 8);

  // Floating obelisk crystal
  const crystalTop = 16;
  const crystalBot = h - 62;
  const crystalGrad = ctx.createLinearGradient(cx - 14, crystalTop, cx + 14, crystalBot);
  if (lit) {
    crystalGrad.addColorStop(0, '#a5f3fc');
    crystalGrad.addColorStop(0.5, '#2dd4bf');
    crystalGrad.addColorStop(1, '#0284c7');
  } else {
    crystalGrad.addColorStop(0, '#64748b');
    crystalGrad.addColorStop(1, '#334155');
  }

  ctx.fillStyle = crystalGrad;
  ctx.beginPath();
  ctx.moveTo(cx, crystalTop);
  ctx.lineTo(cx + 14, (crystalTop + crystalBot) * 0.5);
  ctx.lineTo(cx, crystalBot);
  ctx.lineTo(cx - 14, (crystalTop + crystalBot) * 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = lit ? '#e0f2fe' : '#475569';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return canvas;
}

function createGroundTileCanvas(w: number, h: number, variant: 'moss' | 'cobble'): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  ctx.fillStyle = variant === 'moss' ? '#0d1b22' : '#1b2432';
  ctx.fillRect(0, 0, w, h);

  // Subtle organic texture flecks
  for (let i = 0; i < 65; i++) {
    const x = ((i * 73) % w);
    const y = ((i * 137) % h);
    const r = 6 + (i % 14);
    ctx.fillStyle =
      variant === 'moss'
        ? i % 2 === 0
          ? 'rgba(20, 83, 45, 0.28)'
          : 'rgba(15, 118, 110, 0.16)'
        : i % 2 === 0
        ? 'rgba(71, 85, 105, 0.35)'
        : 'rgba(30, 41, 59, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, (i % 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (variant === 'cobble') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 48) {
        const off = (y / 32) % 2 === 0 ? 0 : 24;
        ctx.strokeRect((x + off) % w, y, 44, 28);
      }
    }
  }

  return canvas;
}

function createIsoTileCanvas(w: number, h: number, variant: 'stone' | 'moss'): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(w, h);
  const cx = w * 0.5;
  const topH = 64;
  const depth = 16;

  // Top diamond
  ctx.fillStyle = variant === 'stone' ? '#334155' : '#164e45';
  ctx.beginPath();
  ctx.moveTo(cx, 2);
  ctx.lineTo(w - 2, topH * 0.5 + 2);
  ctx.lineTo(cx, topH + 2);
  ctx.lineTo(2, topH * 0.5 + 2);
  ctx.closePath();
  ctx.fill();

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

  // Edge highlight
  ctx.strokeStyle = variant === 'stone' ? 'rgba(148, 163, 184, 0.35)' : 'rgba(94, 234, 212, 0.28)';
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
