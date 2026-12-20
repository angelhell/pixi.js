import { Sprite, Texture } from 'pixi.js';
import { QualitySettings } from '../../core/EngineConfig';
import { EntityManager } from '../../entities/EntityManager';
import { ParticleEmitterComponent } from '../../entities/components';
import { IRenderBackend } from '../../rendering/Renderer';
import { Camera } from '../../camera/Camera';
import { World } from '../../world/World';
import { ObjectPool } from '../../utils/ObjectPool';
import { randomRange } from '../../utils/MathUtils';

export type ParticleKind = 'firefly' | 'rain' | 'dust' | 'burst' | 'emitter';

interface ParticleInstance {
  sprite: Sprite;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  baseAlpha: number;
  size: number;
  sizeGrowth: number;
  colorStart: number;
  colorEnd: number;
  phase: number;
  sway: number;
}

export class ParticleSystem {
  private pool: ObjectPool<Sprite>;
  private active: ParticleInstance[] = [];
  private softDotTex: Texture | null = null;
  private smokePuffTex: Texture | null = null;
  private streakTex: Texture | null = null;

  private entities: EntityManager | null = null;
  private world: World | null = null;
  private emitterAccum = new Map<number, number>();
  private activeEmitterCount = 0;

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

  attachSceneSource(entities: EntityManager, world: World): void {
    this.entities = entities;
    this.world = world;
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
        gravity: 40,
        life: randomRange(0.45, 0.9),
        color,
        colorEnd: 0xffffff,
        baseAlpha: 0.95,
        size: randomRange(0.45, 0.95),
        sizeGrowth: -0.35,
        blendMode: 'add',
        usePuff: false,
        sway: 0,
      });
    }
  }

  update(dt: number, quality: QualitySettings): void {
    const cap = quality.maxParticles;
    const weatherLayer = this.renderer.getLayer('weather');
    const view = this.camera.getVisibleWorldRect();

    this.updateEntityEmitters(dt, cap);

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
            gravity: 0,
            life: randomRange(3.2, 6.0),
            color: Math.random() > 0.35 ? 0xfbbf24 : 0x5eead4,
            baseAlpha: 0.85,
            size: randomRange(0.35, 0.72),
            blendMode: 'add',
            sway: 14,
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
            gravity: 0,
            life: randomRange(3.5, 5.5),
            color: 0xdbeafe,
            baseAlpha: 0.36,
            size: randomRange(0.25, 0.5),
            blendMode: 'add',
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
            gravity: 0,
            life: randomRange(0.85, 1.4),
            color: 0x93c5fd,
            baseAlpha: 0.45,
            size: randomRange(0.7, 1.15),
            blendMode: 'normal',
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

      p.vy += p.gravity * dt;
      if (p.kind === 'firefly' || p.sway > 0) {
        p.phase += dt * 3.1;
        p.x += (p.vx + Math.sin(p.phase) * p.sway) * dt;
        p.y += (p.vy + Math.cos(p.phase * 0.8) * (p.sway * 0.65)) * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      const norm = p.life / p.maxLife;
      const age = 1 - norm;
      const fade = norm < 0.28 ? norm / 0.28 : norm > 0.82 ? (1 - norm) / 0.18 : 1;
      p.sprite.position.set(p.x, p.y);
      p.sprite.alpha = p.baseAlpha * fade;

      if (p.sizeGrowth !== 0) {
        const scale = Math.max(0.05, p.size * (1 + age * p.sizeGrowth));
        p.sprite.scale.set(scale);
      }
      if (p.colorStart !== p.colorEnd) {
        p.sprite.tint = lerpColor(p.colorStart, p.colorEnd, age);
      }

      if (!p.sprite.parent) {
        weatherLayer.addChild(p.sprite);
      }
    }
  }

  private updateEntityEmitters(dt: number, cap: number): void {
    if (!this.entities || !this.world) {
      this.activeEmitterCount = 0;
      return;
    }

    const emitterEntities = this.entities.query('transform', 'particleEmitter');
    const seen = new Set<number>();
    let activeCount = 0;

    for (const ent of emitterEntities) {
      if (!ent.visible) continue;
      const em = ent.getComponent<ParticleEmitterComponent>('particleEmitter');
      if (!em || !em.enabled || em.rate <= 0) continue;

      seen.add(ent.id);
      activeCount++;

      const prev = this.emitterAccum.get(ent.id) ?? 0;
      const next = prev + Math.min(dt, 0.1) * Math.max(0, em.rate);
      const emitCount = Math.min(12, Math.floor(next));
      this.emitterAccum.set(ent.id, next - emitCount);

      if (emitCount <= 0 || this.active.length >= cap) continue;

      const wt = this.entities.getWorldTransform(ent);
      const origin = this.world.coordinates.project25D(wt.x + em.offsetX, wt.y + em.offsetY, wt.z);
      const isPuff = em.blendMode === 'normal';

      for (let i = 0; i < emitCount; i++) {
        if (this.active.length >= cap) break;
        const spawnAngle = Math.random() * Math.PI * 2;
        const spawnDist = Math.sqrt(Math.random()) * Math.max(0, em.radius);
        const sx = origin.x + Math.cos(spawnAngle) * spawnDist;
        const sy = origin.y + Math.sin(spawnAngle) * spawnDist * 0.65;

        const dir = em.direction + randomRange(-em.spread * 0.5, em.spread * 0.5);
        const spd = em.speed * randomRange(0.7, 1.25);
        const life = Math.max(0.15, em.life * randomRange(0.78, 1.22));
        const useReversed = Math.random() > 0.7;

        this.spawnParticle({
          kind: 'emitter',
          x: sx,
          y: sy,
          vx: Math.cos(dir) * spd,
          vy: Math.sin(dir) * spd,
          gravity: em.gravity,
          life,
          color: useReversed ? em.secondaryColor : em.color,
          colorEnd: useReversed ? em.color : em.secondaryColor,
          baseAlpha: Math.min(1, Math.max(0.05, em.alpha)),
          size: Math.max(0.12, em.size * randomRange(0.78, 1.24)),
          sizeGrowth: isPuff ? 0.85 : -0.45,
          blendMode: em.blendMode,
          usePuff: isPuff,
          sway: isPuff ? 12 : em.preset === 'aura' ? 16 : em.preset === 'embers' ? 10 : 0,
        });
      }
    }

    for (const id of this.emitterAccum.keys()) {
      if (!seen.has(id)) {
        this.emitterAccum.delete(id);
      }
    }
    this.activeEmitterCount = activeCount;
  }

  getActiveParticleCount(): number {
    return this.active.length;
  }

  getEmitterParticleCount(): number {
    return this.countByKind('emitter');
  }

  getActiveEmitterCount(): number {
    return this.activeEmitterCount;
  }

  clear(): void {
    for (const p of this.active) {
      this.pool.release(p.sprite);
    }
    this.active.length = 0;
    this.emitterAccum.clear();
    this.activeEmitterCount = 0;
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
    gravity?: number;
    life: number;
    color: number;
    colorEnd?: number;
    baseAlpha: number;
    size: number;
    sizeGrowth?: number;
    blendMode?: 'add' | 'normal';
    usePuff?: boolean;
    sway?: number;
  }): void {
    const sprite = this.pool.acquire();
    sprite.texture =
      opts.kind === 'rain'
        ? this.ensureStreakTexture()
        : opts.usePuff
        ? this.ensureSmokePuffTexture()
        : this.ensureDotTexture();
    sprite.tint = opts.color;
    sprite.scale.set(opts.size);
    sprite.rotation = opts.kind === 'rain' ? 0.2 : opts.usePuff ? randomRange(0, Math.PI * 2) : 0;
    sprite.blendMode = opts.blendMode ?? (opts.kind === 'rain' ? 'normal' : 'add');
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
      gravity: opts.gravity ?? 0,
      life: opts.life,
      maxLife: opts.life,
      baseAlpha: opts.baseAlpha,
      size: opts.size,
      sizeGrowth: opts.sizeGrowth ?? 0,
      colorStart: opts.color,
      colorEnd: opts.colorEnd ?? opts.color,
      phase: Math.random() * Math.PI * 2,
      sway: opts.sway ?? 0,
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

  private ensureSmokePuffTexture(): Texture {
    if (this.smokePuffTex) return this.smokePuffTex;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 48;
      c.height = 48;
      const ctx = c.getContext('2d');
      if (ctx) {
        const puffs = [
          { x: 24, y: 24, r: 22, a: 0.7 },
          { x: 18, y: 20, r: 15, a: 0.45 },
          { x: 30, y: 26, r: 14, a: 0.4 },
          { x: 23, y: 17, r: 12, a: 0.35 },
        ];
        for (const puff of puffs) {
          const g = ctx.createRadialGradient(puff.x, puff.y, 1, puff.x, puff.y, puff.r);
          g.addColorStop(0, `rgba(255,255,255,${puff.a})`);
          g.addColorStop(0.55, `rgba(255,255,255,${puff.a * 0.42})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 48, 48);
        }
      }
      this.smokePuffTex = Texture.from(c);
      this.smokePuffTex.label = 'particle-smoke-puff';
      return this.smokePuffTex;
    }
    this.smokePuffTex = Texture.WHITE;
    return this.smokePuffTex;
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

function lerpColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}
