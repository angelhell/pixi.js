import { Graphics } from 'pixi.js';
import { EntityManager } from '../entities/EntityManager';
import { DepthComponent, TransformComponent } from '../entities/components';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { IRenderBackend } from '../rendering/Renderer';
import { World } from '../world/World';

export interface VisualizerFlags {
  enabled: boolean;
  colliders: boolean;
  origins: boolean;
  grid: boolean;
  cameraBounds: boolean;
}

export class CollisionVisualizer {
  public flags: VisualizerFlags = {
    enabled: false,
    colliders: true,
    origins: true,
    grid: false,
    cameraBounds: true,
  };

  private graphics: Graphics | null = null;

  constructor(
    private readonly renderer: IRenderBackend,
    private readonly world: World,
    private readonly entities: EntityManager,
    private readonly physics: PhysicsWorld
  ) {}

  setEnabled(enabled: boolean): void {
    this.flags.enabled = enabled;
    if (this.graphics) {
      this.graphics.visible = enabled;
      if (!enabled) this.graphics.clear();
    }
  }

  update(): void {
    const layer = this.renderer.getLayer('debugOverlay');
    if (!this.flags.enabled) {
      if (this.graphics) {
        this.graphics.visible = false;
        this.graphics.clear();
      }
      return;
    }

    if (!this.graphics || this.graphics.destroyed || this.graphics.parent !== layer) {
      this.graphics = new Graphics({ label: 'collision-visualizer' });
      layer.addChild(this.graphics);
    }

    const g = this.graphics;
    g.visible = true;
    g.clear();

    if (this.flags.grid) {
      this.drawGrid(g);
    }

    if (this.flags.cameraBounds && this.world.camera.bounds) {
      const b = this.world.camera.bounds;
      g.rect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      g.stroke({ color: 0xf59e0b, width: 2, alpha: 0.55 });
    }

    if (this.flags.colliders) {
      const primitives = this.physics.getDebugPrimitives();
      for (const p of primitives) {
        const color = p.isSensor ? 0x10b981 : p.isStatic ? 0xf97316 : 0x38bdf8;
        if (p.shape === 'circle') {
          g.circle(p.x, p.y, p.radius);
        } else {
          g.rect(p.x - p.width * 0.5, p.y - p.height * 0.5, p.width, p.height);
        }
        g.stroke({ color, width: 1.5, alpha: 0.9 });
        g.fill({ color, alpha: 0.1 });
      }
    }

    if (this.flags.origins) {
      const all = this.entities.query('transform');
      for (const ent of all) {
        const tr = ent.getComponent<TransformComponent>('transform');
        const depth = ent.getComponent<DepthComponent>('depth');
        if (!tr) continue;

        const ground = this.world.coordinates.project25D(tr.x, tr.y, 0);
        const elevated = this.world.coordinates.project25D(tr.x, tr.y, tr.z);

        // Y-sort baseline tick
        const sortY = ground.y + (depth?.offset ?? 0);
        g.moveTo(ground.x - 12, sortY);
        g.lineTo(ground.x + 12, sortY);
        g.stroke({ color: 0xe879f9, width: 1.5, alpha: 0.85 });

        if (Math.abs(tr.z) > 0.5) {
          g.moveTo(ground.x, ground.y);
          g.lineTo(elevated.x, elevated.y);
          g.stroke({ color: 0xa78bfa, width: 1, alpha: 0.75 });
        }

        g.circle(ground.x, ground.y, 3);
        g.fill({ color: 0xfacc15, alpha: 0.95 });
      }
    }
  }

  private drawGrid(g: Graphics): void {
    const mode = this.world.coordinates.mode;
    if (mode === 'isometric') {
      const cols = 16;
      const rows = 16;
      for (let c = 0; c <= cols; c++) {
        const a = this.world.coordinates.worldToIso(c, 0);
        const b = this.world.coordinates.worldToIso(c, rows);
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
      }
      for (let r = 0; r <= rows; r++) {
        const a = this.world.coordinates.worldToIso(0, r);
        const b = this.world.coordinates.worldToIso(cols, r);
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
      }
      g.stroke({ color: 0x64748b, width: 1, alpha: 0.32 });
    } else {
      const bounds = this.world.getBounds();
      const step = 128;
      for (let x = 0; x <= bounds.width; x += step) {
        g.moveTo(x, 0);
        g.lineTo(x, bounds.height);
      }
      for (let y = 0; y <= bounds.height; y += step) {
        g.moveTo(0, y);
        g.lineTo(bounds.width, y);
      }
      g.stroke({ color: 0x64748b, width: 1, alpha: 0.24 });
    }
  }

  destroy(): void {
    if (this.graphics && !this.graphics.destroyed) {
      this.graphics.destroy();
    }
    this.graphics = null;
  }
}
