import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import { DepthComponent, TransformComponent } from '../entities/components';
import { DEFAULT_RENDER_LAYERS, RenderLayerId } from '../rendering/RenderLayers';
import { IRenderBackend } from '../rendering/Renderer';

export class SceneInspector {
  private selectedEntityId: number | null = null;

  constructor(
    private readonly entities: EntityManager,
    private readonly renderer: IRenderBackend
  ) {}

  render(container: HTMLElement): void {
    container.innerHTML = '';

    // Render Layers section
    const layerHeader = document.createElement('div');
    layerHeader.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider mb-2';
    layerHeader.textContent = 'Render Layers';
    container.appendChild(layerHeader);

    const layerList = document.createElement('div');
    layerList.className = 'grid grid-cols-2 gap-1.5 mb-4';

    for (const def of DEFAULT_RENDER_LAYERS) {
      const layer = this.renderer.getLayer(def.id as RenderLayerId);
      const label = document.createElement('label');
      label.className =
        'flex items-center justify-between px-2 py-1 rounded bg-slate-900/90 border border-slate-800 text-xs text-slate-300 cursor-pointer hover:border-slate-700';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'truncate mr-2';
      nameSpan.textContent = def.id;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = layer.visible;
      cb.className = 'accent-amber-400';
      cb.addEventListener('change', () => {
        layer.visible = cb.checked;
      });

      label.appendChild(nameSpan);
      label.appendChild(cb);
      layerList.appendChild(label);
    }
    container.appendChild(layerList);

    // Entity hierarchy
    const all = this.entities.getAll();
    const entHeader = document.createElement('div');
    entHeader.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider mb-2';
    entHeader.textContent = `Scene Entities (${all.length})`;
    container.appendChild(entHeader);

    const entList = document.createElement('div');
    entList.className = 'max-h-44 overflow-y-auto space-y-1 mb-4 pr-1';

    if (this.selectedEntityId === null && all.length > 0 && all[0]) {
      this.selectedEntityId = all[0].id;
    }

    for (const ent of all) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = ent.id === this.selectedEntityId;
      btn.className = `w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left text-xs transition-colors ${
        isSelected
          ? 'bg-amber-500/20 border border-amber-500/50 text-amber-200'
          : 'bg-slate-900/80 border border-slate-800/90 text-slate-300 hover:bg-slate-800/80'
      }`;

      const left = document.createElement('span');
      left.className = 'font-medium truncate';
      left.textContent = ent.name;

      const right = document.createElement('span');
      right.className = 'text-[11px] font-mono text-slate-400 tabular-nums ml-2 shrink-0';
      right.textContent = `${ent.tag} · #${ent.id}`;

      btn.appendChild(left);
      btn.appendChild(right);
      btn.addEventListener('click', () => {
        this.selectedEntityId = ent.id;
        this.render(container);
      });
      entList.appendChild(btn);
    }
    container.appendChild(entList);

    const selected = this.selectedEntityId ? this.entities.getEntity(this.selectedEntityId) : undefined;
    if (selected) {
      this.renderEntityEditor(container, selected);
    }
  }

  private renderEntityEditor(container: HTMLElement, entity: Entity): void {
    const tr = entity.getComponent<TransformComponent>('transform');
    const depth = entity.getComponent<DepthComponent>('depth');

    const box = document.createElement('div');
    box.className = 'p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2.5';

    const titleRow = document.createElement('div');
    titleRow.className = 'flex items-center justify-between';
    const title = document.createElement('div');
    title.className = 'text-xs font-semibold text-slate-200';
    title.textContent = `${entity.name} (#${entity.id})`;

    const visLabel = document.createElement('label');
    visLabel.className = 'flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer';
    const visCheck = document.createElement('input');
    visCheck.type = 'checkbox';
    visCheck.checked = entity.visible;
    visCheck.className = 'accent-amber-400';
    visCheck.addEventListener('change', () => {
      entity.visible = visCheck.checked;
    });
    const visText = document.createElement('span');
    visText.textContent = 'Visible';
    visLabel.appendChild(visCheck);
    visLabel.appendChild(visText);

    titleRow.appendChild(title);
    titleRow.appendChild(visLabel);
    box.appendChild(titleRow);

    if (tr) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-2 gap-2';
      grid.appendChild(this.makeNumberField('X', tr.x, (v) => { tr.x = v; }));
      grid.appendChild(this.makeNumberField('Y', tr.y, (v) => { tr.y = v; }));
      grid.appendChild(this.makeNumberField('Z Elev', tr.z, (v) => { tr.z = v; }));
      grid.appendChild(this.makeNumberField('Scale', tr.scaleX, (v) => {
        tr.scaleX = v;
        tr.scaleY = v;
      }, 0.1));
      box.appendChild(grid);
    }

    if (depth) {
      box.appendChild(this.makeNumberField('Depth Offset', depth.offset, (v) => { depth.offset = v; }, 1));
    }

    const comps = document.createElement('div');
    comps.className = 'text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800';
    comps.textContent = `Components: ${entity.listComponents().map((c) => c.type).join(' · ')}`;
    box.appendChild(comps);

    container.appendChild(box);
  }

  private makeNumberField(
    label: string,
    value: number,
    onChange: (next: number) => void,
    step = 4
  ): HTMLElement {
    const wrap = document.createElement('label');
    wrap.className = 'block';
    const span = document.createElement('span');
    span.className = 'block text-[11px] text-slate-400 mb-0.5';
    span.textContent = label;

    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(step);
    input.value = String(Number(value.toFixed(2)));
    input.className =
      'w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 tabular-nums focus:outline-none focus:border-amber-500';
    input.addEventListener('change', () => {
      const num = Number(input.value);
      if (!Number.isNaN(num)) {
        onChange(num);
      }
    });

    wrap.appendChild(span);
    wrap.appendChild(input);
    return wrap;
  }
}
