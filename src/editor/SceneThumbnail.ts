import { IRenderBackend } from '../rendering/Renderer';
import { SerializedScene } from '../world/SceneSerializer';

const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 180;

function hexNumToCss(color: number, alpha = 1): string {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isCanvasNonBlank(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const sample = ctx.getImageData(0, 0, width, height).data;
    let nonZero = 0;
    let variance = 0;
    const firstR = sample[0] ?? 0;
    const firstG = sample[1] ?? 0;
    const firstB = sample[2] ?? 0;

    // Sample stride to keep check instant
    for (let i = 0; i < sample.length; i += 64) {
      const r = sample[i] ?? 0;
      const g = sample[i + 1] ?? 0;
      const b = sample[i + 2] ?? 0;
      const a = sample[i + 3] ?? 0;
      if (a > 10) nonZero++;
      if (Math.abs(r - firstR) + Math.abs(g - firstG) + Math.abs(b - firstB) > 12) {
        variance++;
      }
      if (nonZero > 16 && variance > 16) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function captureSceneThumbnail(
  renderer: IRenderBackend,
  scene: SerializedScene,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT
): string {
  if (typeof document !== 'undefined') {
    const sourceCanvas = renderer.getCanvas();
    if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      try {
        renderer.render();
        const off = document.createElement('canvas');
        off.width = width;
        off.height = height;
        const ctx = off.getContext('2d');
        if (ctx) {
          // Cover-crop source canvas to 16:9 thumbnail
          const srcRatio = sourceCanvas.width / sourceCanvas.height;
          const dstRatio = width / height;
          let sx = 0;
          let sy = 0;
          let sw = sourceCanvas.width;
          let sh = sourceCanvas.height;
          if (srcRatio > dstRatio) {
            sw = sourceCanvas.height * dstRatio;
            sx = (sourceCanvas.width - sw) * 0.5;
          } else {
            sh = sourceCanvas.width / dstRatio;
            sy = (sourceCanvas.height - sh) * 0.5;
          }
          ctx.fillStyle = '#090b0f';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, width, height);
          if (isCanvasNonBlank(ctx, width, height)) {
            return off.toDataURL('image/jpeg', 0.72);
          }
        }
      } catch {
        // Fall through to deterministic procedural preview
      }
    }
  }

  return generateProceduralSceneThumbnail(scene, width, height);
}

/**
 * Generates an accurate 2.5D schematic thumbnail directly from SerializedScene JSON.
 * Used for imported JSON files or when a WebGL canvas readback is unavailable/blank.
 */
export function generateProceduralSceneThumbnail(
  scene: SerializedScene,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT
): string {
  if (typeof document === 'undefined') {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(buildSvgThumbnail(scene, width, height));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(buildSvgThumbnail(scene, width, height));
  }

  // Sky / backdrop gradient tuned to grading preset
  const preset = scene.lighting.gradingPreset;
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  if (preset === 'golden') {
    bg.addColorStop(0, '#1e162e');
    bg.addColorStop(0.55, '#3b242a');
    bg.addColorStop(1, '#12151c');
  } else if (preset === 'storm') {
    bg.addColorStop(0, '#07101f');
    bg.addColorStop(0.55, '#11223b');
    bg.addColorStop(1, '#090c12');
  } else if (preset === 'clear') {
    bg.addColorStop(0, '#10243d');
    bg.addColorStop(0.55, '#1d364d');
    bg.addColorStop(1, '#0f1722');
  } else {
    bg.addColorStop(0, '#0a1224');
    bg.addColorStop(0.55, '#162138');
    bg.addColorStop(1, '#0b0e14');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const cols = Math.max(1, scene.tileLayer.width);
  const rows = Math.max(1, scene.tileLayer.height);
  const data = scene.tileLayer.data;
  const isIso = scene.projectionMode === 'isometric';

  const tileColor = (gid: number): string => {
    if (gid === 3) return isIso ? '#3b4f6e' : '#31445e';
    if (gid === 2) return isIso ? '#3f4552' : '#363d4a';
    return isIso ? '#1f362d' : '#1b2f26';
  };

  if (isIso) {
    const cx = width * 0.5;
    const cy = 28;
    const tw = Math.min((width * 0.78) / cols, ((height - 46) * 2) / rows);
    const th = tw * 0.5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gid = data[r * cols + c] ?? 1;
        const px = cx + (c - r) * (tw * 0.5);
        const py = cy + (c + r) * (th * 0.5);
        ctx.fillStyle = tileColor(gid);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + tw * 0.5, py + th * 0.5);
        ctx.lineTo(px, py + th);
        ctx.lineTo(px - tw * 0.5, py + th * 0.5);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else {
    const padX = 24;
    const padY = 18;
    const drawW = width - padX * 2;
    const drawH = height - padY * 2;
    const cellW = drawW / cols;
    const cellH = drawH / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const gid = data[r * cols + c] ?? 1;
        ctx.fillStyle = tileColor(gid);
        ctx.fillRect(padX + c * cellW, padY + r * cellH, cellW + 0.5, cellH + 0.5);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, padY, drawW, drawH);
  }

  // Project entity points into thumbnail space
  const mapPoint = (wx: number, wy: number): { x: number; y: number } => {
    if (isIso) {
      const cx = width * 0.5;
      const cy = 28;
      const tw = Math.min((width * 0.78) / cols, ((height - 46) * 2) / rows);
      const th = tw * 0.5;
      return {
        x: cx + (wx - wy) * (tw * 0.5),
        y: cy + (wx + wy) * (th * 0.5),
      };
    }
    const bw = Math.max(1, scene.bounds.width || cols * scene.tileLayer.tileWidth);
    const bh = Math.max(1, scene.bounds.height || rows * scene.tileLayer.tileHeight);
    return {
      x: 24 + Math.max(0, Math.min(1, wx / bw)) * (width - 48),
      y: 18 + Math.max(0, Math.min(1, wy / bh)) * (height - 36),
    };
  };

  // Draw light glows first
  for (const ent of scene.entities) {
    if (!ent.transform || !ent.lightEmitter || !ent.lightEmitter.enabled) continue;
    const pt = mapPoint(ent.transform.x, ent.transform.y);
    const r = Math.max(10, Math.min(34, ent.lightEmitter.radius * 0.14));
    const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, r);
    grad.addColorStop(0, hexNumToCss(ent.lightEmitter.color, 0.52));
    grad.addColorStop(1, hexNumToCss(ent.lightEmitter.color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw entities
  for (const ent of scene.entities) {
    if (!ent.transform || !ent.visible) continue;
    const pt = mapPoint(ent.transform.x, ent.transform.y);
    let color = '#94a3b8';
    let rad = 3;
    if (ent.tag === 'player') {
      color = '#38bdf8';
      rad = 5;
    } else if (ent.tag === 'portal') {
      color = '#a855f7';
      rad = 4.5;
    } else if (ent.tag === 'door') {
      color = '#f59e0b';
      rad = 4;
    } else if (ent.tag === 'shrine') {
      color = '#60a5fa';
      rad = 4.2;
    } else if (ent.tag === 'item') {
      color = '#fde047';
      rad = 3.2;
    } else if (ent.tag === 'prop' || ent.name.toLowerCase().includes('tree')) {
      color = '#22c55e';
      rad = 3.2;
    }

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle vignette frame
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.25,
    width * 0.5,
    height * 0.5,
    width * 0.7
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,6,10,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas.toDataURL('image/jpeg', 0.74);
}

function buildSvgThumbnail(scene: SerializedScene, width: number, height: number): string {
  const dots = scene.entities
    .slice(0, 40)
    .map((e, i) => {
      const bw = Math.max(1, scene.bounds.width || 1000);
      const bh = Math.max(1, scene.bounds.height || 600);
      const x = e.transform ? 20 + Math.max(0, Math.min(1, e.transform.x / bw)) * (width - 40) : 20 + (i * 17) % (width - 40);
      const y = e.transform ? 20 + Math.max(0, Math.min(1, e.transform.y / bh)) * (height - 40) : 20 + (i * 23) % (height - 40);
      const fill = e.tag === 'player' ? '#38bdf8' : e.tag === 'portal' ? '#a855f7' : e.tag === 'door' ? '#f59e0b' : '#22c55e';
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${fill}"/>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="#101827"/>
    <rect x="16" y="16" width="${width - 32}" height="${height - 32}" rx="4" fill="#1c2a24" stroke="#334155"/>
    ${dots}
  </svg>`;
}
