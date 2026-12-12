import { LightEmitterComponent } from '../entities/components';
import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { EditorStore } from './EditorStore';
import { ICONS } from './icons';

export class LightingEditor {
  private container: HTMLElement | null = null;
  private unsub: (() => void) | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.unsub = this.store.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.container = null;
  }

  private render(): void {
    if (!this.container) return;
    const lighting = this.store.services.lighting;
    const fog = this.store.services.fog;
    const particles = this.store.services.particles;

    const ambient = lighting.getAmbient();
    const dir = lighting.getDirectionalLight();
    const shadow = lighting.getShadowConfig();
    const emitters = this.store.services.entities.query('lightEmitter');

    this.container.innerHTML = `
      <div class="grid grid-cols-3 h-full overflow-hidden divide-x divide-[var(--pf-border)]">
        <div class="p-2.5 overflow-y-auto space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Ambient &amp; Directional</span>
            <select class="pf-select !w-[116px] !h-[21px]" data-le-mood>
              <option value="">Atmosphere Preset...</option>
              <option value="twilight">Twilight Sanctum</option>
              <option value="golden">Citadel Golden</option>
              <option value="storm">Moonlit Storm</option>
              <option value="clear">Clear Dawn</option>
            </select>
          </div>
          <label class="flex items-center gap-2 text-[11px] cursor-pointer">
            <input type="checkbox" ${lighting.isEnabled() ? 'checked' : ''} data-le-enabled /> Dynamic Lighting Enabled
          </label>
          <div class="pf-field-row">
            <span class="pf-field-label">Ambient Tint</span>
            <div class="flex items-center gap-2">
              <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded" value="${numToHex(ambient.color)}" data-le-ambcol />
              <input class="pf-input" type="number" step="0.02" min="0" max="0.8" value="${ambient.alpha.toFixed(2)}" data-le-ambalpha />
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Sun / Moon</span>
            <div class="flex items-center gap-2">
              <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded" value="${numToHex(dir.color)}" data-le-dircol />
              <input class="pf-input" type="number" step="0.02" min="0" max="0.65" value="${dir.intensity.toFixed(2)}" data-le-dirint />
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Light Angle</span>
            <input type="range" min="-3.14" max="3.14" step="0.05" value="${dir.angleRad.toFixed(2)}" data-le-dirang />
          </div>
        </div>

        <div class="p-2.5 overflow-y-auto space-y-2">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Shadows, Fog &amp; Weather</div>
          <div class="pf-field-row">
            <span class="pf-field-label">Shadow Opacity</span>
            <input class="pf-input" type="number" step="0.05" min="0" max="0.9" value="${shadow.opacity.toFixed(2)}" data-le-shadop />
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Shadow Length</span>
            <input class="pf-input" type="number" step="0.05" min="0.4" max="2.2" value="${shadow.length.toFixed(2)}" data-le-shadlen />
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Light Falloff</span>
            <input class="pf-input" type="number" step="0.05" min="0.4" max="2.0" value="${shadow.falloff.toFixed(2)}" data-le-falloff />
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Color Grade</span>
            <select class="pf-select" data-le-preset>
              ${(['twilight', 'golden', 'storm', 'clear'] as ColorGradePreset[])
                .map((p) => `<option value="${p}" ${fog.getColorGradePreset() === p ? 'selected' : ''}>${p}</option>`)
                .join('')}
            </select>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Fog Density</span>
            <div class="flex items-center gap-2">
              <input type="checkbox" ${fog.isFogEnabled() ? 'checked' : ''} data-le-fogon />
              <input class="pf-input" type="number" step="0.02" min="0" max="0.65" value="${fog.getDensity().toFixed(2)}" data-le-fogdens />
            </div>
          </div>
          <div class="flex items-center gap-3 text-[11px]">
            <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${particles.firefliesEnabled ? 'checked' : ''} data-le-ff /> Fireflies</label>
            <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${particles.dustEnabled ? 'checked' : ''} data-le-dust /> Dust</label>
            <label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${particles.rainEnabled ? 'checked' : ''} data-le-rain /> Rain</label>
          </div>
        </div>

        <div class="p-2.5 overflow-y-auto flex flex-col">
          <div class="flex items-center justify-between mb-1.5">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Scene Light Sources (${emitters.length})</span>
            <button class="pf-btn pf-btn-surface !h-[20px]" data-le-addlight>${ICONS.plus}<span>Add Light</span></button>
          </div>
          <div class="flex-1 overflow-y-auto space-y-1">
            ${emitters
              .map((ent) => {
                const em = ent.getComponent<LightEmitterComponent>('lightEmitter');
                if (!em) return '';
                const sel = ent.id === this.store.getSelectedEntityId();
                return `
                  <button class="pf-tree-row w-full text-left ${sel ? 'selected' : ''}" data-le-select="${ent.id}">
                    <div class="flex items-center gap-1.5 truncate">
                      <span class="w-2.5 h-2.5 rounded-sm border border-white/20 shrink-0" style="background:${numToHex(em.color)}"></span>
                      <span class="truncate">${escapeHtml(ent.name)}</span>
                    </div>
                    <span class="pf-num text-[10px] text-[var(--pf-text-muted)]">r:${em.radius} i:${em.intensity.toFixed(1)}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    this.wireEvents();
  }

  private wireEvents(): void {
    if (!this.container) return;

    const updateEnv = (fn: Parameters<EditorStore['updateSceneEnvironment']>[0], label: string): void => {
      this.store.updateSceneEnvironment(fn, label);
    };

    this.container.querySelector<HTMLSelectElement>('[data-le-mood]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as ColorGradePreset | '';
      if (!val) return;
      updateEnv((s) => {
        if (val === 'twilight') {
          s.lighting = {
            ...s.lighting,
            enabled: true,
            ambientColor: 0x071022,
            ambientAlpha: 0.34,
            directionalAngle: -0.62,
            directionalColor: 0x7dd3fc,
            directionalIntensity: 0.18,
            shadowOpacity: 0.44,
            fogEnabled: true,
            fogDensity: 0.2,
            gradingPreset: 'twilight',
            firefliesEnabled: true,
            dustEnabled: true,
            rainEnabled: false,
          };
        } else if (val === 'golden') {
          s.lighting = {
            ...s.lighting,
            enabled: true,
            ambientColor: 0x160f24,
            ambientAlpha: 0.22,
            directionalAngle: -0.42,
            directionalColor: 0xfbbf24,
            directionalIntensity: 0.24,
            shadowOpacity: 0.46,
            fogEnabled: true,
            fogDensity: 0.14,
            gradingPreset: 'golden',
            firefliesEnabled: true,
            dustEnabled: true,
            rainEnabled: false,
          };
        } else if (val === 'storm') {
          s.lighting = {
            ...s.lighting,
            enabled: true,
            ambientColor: 0x050a14,
            ambientAlpha: 0.46,
            directionalAngle: -0.85,
            directionalColor: 0x60a5fa,
            directionalIntensity: 0.12,
            shadowOpacity: 0.52,
            fogEnabled: true,
            fogDensity: 0.32,
            gradingPreset: 'storm',
            firefliesEnabled: false,
            dustEnabled: false,
            rainEnabled: true,
          };
        } else if (val === 'clear') {
          s.lighting = {
            ...s.lighting,
            enabled: true,
            ambientColor: 0x0f172a,
            ambientAlpha: 0.14,
            directionalAngle: -0.35,
            directionalColor: 0xe0f2fe,
            directionalIntensity: 0.26,
            shadowOpacity: 0.34,
            fogEnabled: false,
            fogDensity: 0.08,
            gradingPreset: 'clear',
            firefliesEnabled: true,
            dustEnabled: true,
            rainEnabled: false,
          };
        }
      }, `Atmosphere Preset: ${val}`);
    });

    this.container.querySelector<HTMLInputElement>('[data-le-enabled]')?.addEventListener('change', (ev) => {
      const checked = (ev.target as HTMLInputElement).checked;
      updateEnv((s) => { s.lighting.enabled = checked; }, 'Toggle Lighting');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-ambcol]')?.addEventListener('change', (ev) => {
      const val = hexToNum((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.ambientColor = val; }, 'Ambient Color');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-ambalpha]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.ambientAlpha = val; }, 'Ambient Intensity');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-dircol]')?.addEventListener('change', (ev) => {
      const val = hexToNum((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.directionalColor = val; }, 'Directional Color');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-dirint]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.directionalIntensity = val; }, 'Directional Intensity');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-dirang]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.directionalAngle = val; }, 'Directional Angle');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-shadop]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.shadowOpacity = val; }, 'Shadow Opacity');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-shadlen]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.shadowLength = val; }, 'Shadow Length');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-falloff]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.lightFalloff = val; }, 'Light Falloff');
    });

    this.container.querySelector<HTMLSelectElement>('[data-le-preset]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as ColorGradePreset;
      updateEnv((s) => { s.lighting.gradingPreset = val; }, 'Color Grading Preset');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-fogon]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLInputElement).checked;
      updateEnv((s) => { s.lighting.fogEnabled = val; }, 'Toggle Fog');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-fogdens]')?.addEventListener('change', (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      updateEnv((s) => { s.lighting.fogDensity = val; }, 'Fog Density');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-ff]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLInputElement).checked;
      updateEnv((s) => { s.lighting.firefliesEnabled = val; }, 'Toggle Fireflies');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-dust]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLInputElement).checked;
      updateEnv((s) => { s.lighting.dustEnabled = val; }, 'Toggle Dust');
    });

    this.container.querySelector<HTMLInputElement>('[data-le-rain]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLInputElement).checked;
      updateEnv((s) => { s.lighting.rainEnabled = val; }, 'Toggle Rain');
    });

    this.container.querySelector('[data-le-addlight]')?.addEventListener('click', () => {
      const cam = this.store.services.world.camera;
      const pos =
        this.store.services.world.getProjectionMode() === 'isometric'
          ? this.store.services.world.coordinates.isoToWorld(cam.x, cam.y)
          : { x: cam.x, y: cam.y };
      this.store.createEntityFromTemplate('light', pos.x, pos.y);
    });

    this.container.querySelectorAll('[data-le-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-le-select'));
        this.store.selectEntity(id);
      });
    });
  }
}

function numToHex(num: number): string {
  return `#${(num >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0xffffff;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
