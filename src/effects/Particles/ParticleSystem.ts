import { Sprite, Texture } from 'pixi.js';
import { QualitySettings } from '../../core/EngineConfig';
import { IRenderBackend } from '../../rendering/Renderer';
import { Camera } from '../../camera/Camera';
import { ObjectPool } from '../../utils/ObjectPool';
import { randomRange } from '../../utils/MathUtils';

export type ParticleKind = 'firefly' | 'rain' | 'dust' | 'burst';

interface ParticleInstance {
  sprite: Sprite;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  baseAlpha: number;
  size: number;
  phase: number;
}

export class ParticleSystem {
  private pool: ObjectPool<Sprite>;
  private active: ParticleInstance[] = [];
  private softDotTex: Texture | null = null;
  private streakTex: Texture | null = null;

  public firefliesEnabled = true;
  public rainEnabled = false;
  public dustEnabled = true;

  private spawnAccumulator = 0;

  constructor(
    private readonly renderer: IRenderBackend,
    private readonly camera: Camera
  ) {
    this.pool = new ObjectPool<Sprite>(
      () => {
        const s = new Sprite(this.ensureDotTexture());
        s.anchor.set(0.5);
        return s;
      },
      (s) => {
        s.visible = false;
        s.parent?.removeChild(s);
      },
      64
    );
  }

  emitBurst(worldX: number, worldY: number, color = 0x7df9ff, count = 22, maxAllowed = 360): void {
    for (let i = 0; i < count; i++) {
      if (this.active.length >= maxAllowed) break;
      const angle = (Math.PI * 2 * i) / count + randomRange(-0.2, 0.2);
      const speed = randomRange(65, 210);
      this.spawnParticle({
        kind: 'burst',
        x: worldX,
        y: worldY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: randomRange(0.45, 0.9),
        color,
        baseAlpha: 0.95,
        size: randomRange(0.45, 0.95),
      });
    }
  }

  update(dt: number, quality: QualitySettings): void {
    const cap = quality.maxParticles;
    const weatherLayer = this.renderer.getLayer('weather');
    const view = this.camera.getVisibleWorldRect();

    this.spawnAccumulator += dt;
    if (this.spawnAccumulator >= 0.05) {
      this.spawnAccumulator = 0;

      if (this.firefliesEnabled && this.active.length < cap) {
        const count = this.countByKind('firefly');
        const target = Math.min(Math.floor(cap * 0.22), 55);
        if (count < target) {
          this.spawnParticle({
            kind: 'firefly',
            x: randomRange(view.x - 80, view.x + view.width + 80),
            y: randomRange(view.y - 60, view.y + view.height + 60),
            vx: randomRange(-18, 18),
            vy: randomRange(-16, 12),
            life: randomRange(3.2, 6.0),
            color: Math.random() > 0.35 ? 0xfbbf24 : 0x5eead4,
            baseAlpha: 0.85,
            size: randomRange(0.35, 0.72),
          });
        }
      }

      if (this.dustEnabled && this.active.length < cap) {
        const count = this.countByKind('dust');
        const target = Math.min(Math.floor(cap * 0.18), 40);
        if (count < target) {
          this.spawnParticle({
            kind: 'dust',
            x: randomRange(view.x - 40, view.x + view.width + 40),
            y: randomRange(view.y - 40, view.y + view.height + 40),
            vx: randomRange(8, 26),
            vy: randomRange(-4, 6),
            life: randomRange(3.5, 5.5),
            color: 0xdbeafe,
            baseAlpha: 0.36,
            size: randomRange(0.25, 0.5),
          });
        }
      }

      if (this.rainEnabled && this.active.length < cap) {
        const toSpawn = Math.min(8, cap - this.active.length);
        for (let i = 0; i < toSpawn; i++) {
          this.spawnParticle({
            kind: 'rain',
            x: randomRange(view.x - 100, view.x + view.width + 200),
            y: view.y - randomRange(20, 120),
            vx: -140,
            vy: 680,
            life: randomRange(0.85, 1.4),
            color: 0x93c5fd,
            baseAlpha: 0.45,
            size: randomRange(0.7, 1.15),
          });
        }
      }
    }

    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      if (!p) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.release(p.sprite);
        this.active.splice(i, 1);
        continue;
      }

      if (p.kind === 'firefly') {
        p.phase += dt * 3.1;
        p.x += (p.vx + Math.sin(p.phase) * 14) * dt;
        p.y += (p.vy + Math.cos(p.phase * 0.8) * 10) * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      const norm = p.life / p.maxLife;
      const fade = norm < 0.2 ? norm / 0.2 : norm > 0.8 ? (1 - norm) / 0.2 : 1;
      p.sprite.position.set(p.x, p.y);
      p.sprite.alpha = p.baseAlpha * fade;
      if (!p.sprite.parent) {
        weatherLayer.addChild(p.sprite);
      }
    }
  }

  getActiveParticleCount(): number {
    return this.active.length;
  }

  clear(): void {
    for (const p of this.active) {
      this.pool.release(p.sprite);
    }
    this.active.length = 0;
  }

  private countByKind(kind: ParticleKind): number {
    let count = 0;
    for (const p of this.active) {
      if (p.kind === kind) count++;
    }
    return count;
  }

  private spawnParticle(opts: {
    kind: ParticleKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    color: number;
    baseAlpha: number;
    size: number;
  }): void {
    const sprite = this.pool.acquire();
    sprite.texture = opts.kind === 'rain' ? this.ensureStreakTexture() : this.ensureDotTexture();
    sprite.tint = opts.color;
    sprite.scale.set(opts.size);
    sprite.rotation = opts.kind === 'rain' ? 0.2 : 0;
    sprite.blendMode = opts.kind === 'rain' ? 'normal' : 'add';
    sprite.visible = true;
    sprite.position.set(opts.x, opts.y);
    this.renderer.getLayer('weather').addChild(sprite);

    this.active.push({
      sprite,
      kind: opts.kind,
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      life: opts.life,
      maxLife: opts.life,
      baseAlpha: opts.baseAlpha,
      size: opts.size,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private ensureDotTexture(): Texture {
    if (this.softDotTex) return this.softDotTex;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      if (ctx) {
        const g = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 24, 24);
      }
      this.softDotTex = Texture.from(c);
      this.softDotTex.label = 'particle-dot';
      return this.softDotTex;
    }
    this.softDotTex = Texture.WHITE;
    return this.softDotTex;
  }

  private ensureStreakTexture(): Texture {
    if (this.streakTex) return this.streakTex;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 24;
      const ctx = c.getContext('2d');
      if (ctx) {
        const g = ctx.createLinearGradient(0, 0, 0, 24);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0.15)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 4, 24);
      }
      this.streakTex = Texture.from(c);
      this.streakTex.label = 'particle-rain-streak';
      return this.streakTex;
    }
    this.streakTex = Texture.WHITE;
    return this.streakTex;
  }
}
