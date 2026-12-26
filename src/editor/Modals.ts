import { buildDefaultForgeProject } from '../demo/DefaultProject';
import { ForgeProject } from '../world/SceneSerializer';
import { TiledMapJSON } from '../world/TiledLoader';
import { EditorStore } from './EditorStore';
import { SaveSlotsModal } from './SaveSlotsModal';

export class EditorModals {
  private readonly saveSlotsModal: SaveSlotsModal;

  constructor(
    private readonly modalHost: HTMLElement,
    private readonly store: EditorStore
  ) {
    this.saveSlotsModal = new SaveSlotsModal(this.modalHost, this.store, () => this.close());
  }

  openSaveSlotsModal(): void {
    this.saveSlotsModal.open();
  }

  close(): void {
    this.modalHost.classList.add('hidden');
    this.modalHost.innerHTML = '';
  }

  async openProjectsModal(): Promise<void> {
    const projects = await this.store.projectStore.listProjects();
    const current = this.store.getProject();

    this.modalHost.innerHTML = `
      <div class="pf-modal">
        <div class="pf-modal-header">
          <span>Projects Workspace</span>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-m-close>Close</button>
        </div>
        <div class="pf-modal-body space-y-3">
          <div class="flex items-center gap-2">
            <input class="pf-input" type="text" placeholder="New project name..." data-m-newname />
            <button class="pf-btn pf-btn-active shrink-0" data-m-create>Create Blank Project</button>
            <button class="pf-btn pf-btn-surface shrink-0" data-m-resetdemo>Reset Demo Project</button>
          </div>
          <div class="border border-[var(--pf-border)] rounded bg-[var(--pf-void)] divide-y divide-[var(--pf-border)] max-h-[260px] overflow-y-auto">
            ${
              projects.length === 0
                ? '<div class="p-3 text-[11px] text-[var(--pf-text-muted)]">No saved projects in IndexedDB yet. Click Save in toolbar to store current project.</div>'
                : projects
                    .map(
                      (p) => `
                        <div class="flex items-center justify-between px-3 py-2 text-[11px] hover:bg-[var(--pf-hover)]">
                          <div>
                            <div class="font-semibold">${escapeHtml(p.name)} ${p.id === current.id ? '<span class="text-blue-400">(Active)</span>' : ''}</div>
                            <div class="text-[10px] text-[var(--pf-text-muted)] pf-num">${p.scenes.length} scene(s) &middot; Updated ${new Date(p.updatedAt).toLocaleString()}</div>
                          </div>
                          <div class="flex items-center gap-1.5">
                            <button class="pf-btn pf-btn-surface !h-[22px]" data-m-open="${escapeAttr(p.id)}">Open</button>
                            <button class="pf-btn !h-[22px] text-red-400" data-m-del="${escapeAttr(p.id)}">Delete</button>
                          </div>
                        </div>
                      `
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;
    this.modalHost.classList.remove('hidden');

    this.modalHost.querySelector('[data-m-close]')?.addEventListener('click', () => this.close());
    this.modalHost.querySelector('[data-m-create]')?.addEventListener('click', async () => {
      const nameInput = this.modalHost.querySelector<HTMLInputElement>('[data-m-newname]');
      const title = nameInput?.value.trim() || 'Untitled 2.5D Project';
      const base = buildDefaultForgeProject();
      base.id = `proj_${Date.now().toString(36)}`;
      base.name = title;
      this.store.loadForgeProject(base);
      await this.store.saveProject();
      this.close();
    });
    this.modalHost.querySelector('[data-m-resetdemo]')?.addEventListener('click', () => {
      this.store.loadForgeProject(buildDefaultForgeProject());
      this.close();
    });
    this.modalHost.querySelectorAll('[data-m-open]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m-open') ?? '';
        await this.store.openProjectById(id);
        this.close();
      });
    });
    this.modalHost.querySelectorAll('[data-m-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m-del') ?? '';
        await this.store.projectStore.deleteProject(id);
        await this.openProjectsModal();
      });
    });
  }

  openNewSceneModal(): void {
    this.modalHost.innerHTML = `
      <div class="pf-modal">
        <div class="pf-modal-header">
          <span>Create New Scene</span>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-m-close>Close</button>
        </div>
        <div class="pf-modal-body space-y-3">
          <div class="pf-field-row">
            <span class="pf-field-label">Scene Name</span>
            <input class="pf-input" type="text" value="Ruined Courtyard" data-ns-name />
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Projection</span>
            <select class="pf-select" data-ns-proj>
              <option value="topdown-25d">Top-Down 2.5D</option>
              <option value="isometric">Isometric 2:1</option>
            </select>
          </div>
        </div>
        <div class="pf-modal-footer">
          <button class="pf-btn pf-btn-surface" data-m-close>Cancel</button>
          <button class="pf-btn pf-btn-active" data-ns-create>Create Scene</button>
        </div>
      </div>
    `;
    this.modalHost.classList.remove('hidden');

    this.modalHost.querySelectorAll('[data-m-close]').forEach((b) => b.addEventListener('click', () => this.close()));
    this.modalHost.querySelector('[data-ns-create]')?.addEventListener('click', () => {
      const name = this.modalHost.querySelector<HTMLInputElement>('[data-ns-name]')?.value ?? 'New Scene';
      const proj = (this.modalHost.querySelector<HTMLSelectElement>('[data-ns-proj]')?.value ?? 'topdown-25d') as
        | 'topdown-25d'
        | 'isometric';
      this.store.createNewScene(name, proj);
      this.close();
    });
  }

  openExportJsonModal(): void {
    const json = this.store.exportProjectJSON();
    this.modalHost.innerHTML = `
      <div class="pf-modal">
        <div class="pf-modal-header">
          <span>Export Project Bundle (JSON)</span>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-m-close>Close</button>
        </div>
        <div class="pf-modal-body space-y-2">
          <textarea class="w-full h-[260px] p-2 bg-[var(--pf-void)] border border-[var(--pf-border)] rounded font-mono text-[11px] text-slate-200 outline-none" readonly data-ex-text></textarea>
        </div>
        <div class="pf-modal-footer">
          <button class="pf-btn pf-btn-surface" data-ex-copy>Copy JSON</button>
          <button class="pf-btn pf-btn-active" data-ex-download>Download .json</button>
        </div>
      </div>
    `;
    this.modalHost.classList.remove('hidden');

    const ta = this.modalHost.querySelector<HTMLTextAreaElement>('[data-ex-text]');
    if (ta) ta.value = json;

    this.modalHost.querySelector('[data-m-close]')?.addEventListener('click', () => this.close());
    this.modalHost.querySelector('[data-ex-copy]')?.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(json);
      this.store.setStatusMessage('Copied Project JSON to clipboard');
      this.close();
    });
    this.modalHost.querySelector('[data-ex-download]')?.addEventListener('click', () => {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.store.getProject().id}.pixiforge.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.close();
    });
  }

  openImportJsonModal(): void {
    this.modalHost.innerHTML = `
      <div class="pf-modal">
        <div class="pf-modal-header">
          <span>Import Project or Tiled Map JSON</span>
          <button class="pf-btn pf-btn-surface !h-[22px]" data-m-close>Close</button>
        </div>
        <div class="pf-modal-body space-y-2">
          <div class="text-[11px] text-[var(--pf-text-dim)]">Paste a PIXI FORGE project JSON bundle or a Tiled JSON map below:</div>
          <textarea class="w-full h-[240px] p-2 bg-[var(--pf-void)] border border-[var(--pf-border)] rounded font-mono text-[11px] text-slate-200 outline-none" placeholder='{"version": "2.0", "scenes": [...] }' data-im-text></textarea>
          <div class="text-[11px] text-red-400 hidden" data-im-err></div>
        </div>
        <div class="pf-modal-footer">
          <button class="pf-btn pf-btn-surface" data-m-close>Cancel</button>
          <button class="pf-btn pf-btn-active" data-im-apply>Import</button>
        </div>
      </div>
    `;
    this.modalHost.classList.remove('hidden');

    this.modalHost.querySelectorAll('[data-m-close]').forEach((b) => b.addEventListener('click', () => this.close()));
    this.modalHost.querySelector('[data-im-apply]')?.addEventListener('click', () => {
      const text = this.modalHost.querySelector<HTMLTextAreaElement>('[data-im-text]')?.value ?? '';
      const errEl = this.modalHost.querySelector<HTMLElement>('[data-im-err]');
      try {
        const parsed = JSON.parse(text) as Partial<ForgeProject> & Partial<TiledMapJSON>;
        if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
          this.store.loadForgeProject(parsed as ForgeProject);
          this.close();
        } else if (parsed.type === 'map' && Array.isArray(parsed.layers)) {
          const tiled = this.store.services.world.tiled.parse(parsed as TiledMapJSON, 'imported_tiled');
          this.store.createNewScene(tiled.name, tiled.projectionMode);
          const active = this.store.runtimeScene.getActiveSceneData();
          if (active && tiled.tileLayers[0]) {
            active.tileLayer.width = tiled.width;
            active.tileLayer.height = tiled.height;
            active.tileLayer.tileWidth = tiled.tileWidth;
            active.tileLayer.tileHeight = tiled.tileHeight;
            active.tileLayer.data = [...tiled.tileLayers[0].data];
            this.store.runtimeScene.rebuildTiles(active, this.store.services);
          }
          this.close();
        } else {
          throw new Error('Unrecognized JSON schema. Expected ForgeProject or Tiled JSON map.');
        }
      } catch (err) {
        if (errEl) {
          errEl.textContent = err instanceof Error ? err.message : 'Invalid JSON';
          errEl.classList.remove('hidden');
        }
      }
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
