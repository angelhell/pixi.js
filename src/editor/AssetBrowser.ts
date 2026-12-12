import { Texture } from 'pixi.js';
import { AssetRecord } from '../assets/AssetManager';
import { SpriteComponent } from '../entities/components';
import { serializeEntity } from '../world/SceneSerializer';
import { EditorStore } from './EditorStore';
import { ICONS } from './icons';

export class AssetBrowser {
  private container: HTMLElement | null = null;
  private search = '';
  private kindFilter: string = 'all';
  private folderFilter: string = 'all';
  private selectedAssetId: string | null = null;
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
    const records = this.store.services.assets.listRecords();
    const groups = Array.from(new Set(records.map((r) => r.group)));
    const q = this.search.trim().toLowerCase();
    const missingRefs = this.store.getMissingAssetRefs();

    const filtered = records.filter((r) => {
      if (this.kindFilter !== 'all' && r.kind !== this.kindFilter) return false;
      if (this.folderFilter !== 'all' && r.group !== this.folderFilter) return false;
      if (q && !r.id.toLowerCase().includes(q) && !r.group.toLowerCase().includes(q)) return false;
      return true;
    });

    const usageMap = this.computeUsageMap();
    const selected = records.find((r) => r.id === this.selectedAssetId) ?? filtered[0] ?? null;
    const selEntity = this.store.getSelectedEntity();
    const selHasSprite = Boolean(selEntity?.getComponent<SpriteComponent>('sprite'));

    this.container.innerHTML = `
      <div class="flex h-full overflow-hidden">
        <div class="w-[156px] border-r border-[var(--pf-border)] bg-[var(--pf-shell)] p-2 overflow-y-auto shrink-0">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] mb-1.5">Folders</div>
          <button class="pf-tree-row w-full text-left ${this.folderFilter === 'all' ? 'selected' : ''}" data-ab-folder="all">
            <span>All Assets</span><span class="pf-num text-[10px] text-[var(--pf-text-muted)]">${records.length}</span>
          </button>
          ${groups
            .map((g) => {
              const c = records.filter((r) => r.group === g).length;
              return `<button class="pf-tree-row w-full text-left ${this.folderFilter === g ? 'selected' : ''}" data-ab-folder="${escapeAttr(g)}">
                <span class="truncate">${escapeHtml(g)}</span><span class="pf-num text-[10px] text-[var(--pf-text-muted)]">${c}</span>
              </button>`;
            })
            .join('')}
        </div>

        <div class="flex-1 flex flex-col min-w-0">
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--pf-border)] bg-[var(--pf-shell)]">
            <div class="flex items-center gap-2">
              <input class="pf-input !w-[180px]" type="text" placeholder="Search assets..." value="${escapeAttr(this.search)}" data-ab-search />
              <select class="pf-select !w-[116px]" data-ab-kind>
                <option value="all" ${this.kindFilter === 'all' ? 'selected' : ''}>All Types</option>
                <option value="texture" ${this.kindFilter === 'texture' ? 'selected' : ''}>Textures</option>
                <option value="spritesheet" ${this.kindFilter === 'spritesheet' ? 'selected' : ''}>Sprite Sheets</option>
                <option value="audio" ${this.kindFilter === 'audio' ? 'selected' : ''}>Audio</option>
                <option value="json" ${this.kindFilter === 'json' ? 'selected' : ''}>JSON / Maps</option>
              </select>
            </div>
            <label class="pf-btn pf-btn-surface cursor-pointer">
              ${ICONS.upload}
              <span>Import Files</span>
              <input type="file" multiple accept="image/*,audio/*,.json" class="hidden" data-ab-import />
            </label>
          </div>

          ${
            missingRefs.length > 0
              ? `<div class="px-2.5 py-1 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between text-[11px] text-amber-300">
                   <span>Missing Asset Warning: ${missingRefs.length} entity reference(s) unresolved (${escapeHtml(
                     missingRefs.map((m) => `${m.entityName}->${m.textureKey}`).slice(0, 3).join(', ')
                   )})</span>
                   <button class="pf-btn pf-btn-surface !h-[20px] !text-amber-200" data-ab-select-missing="${missingRefs[0]!.entityId}">Inspect First</button>
                 </div>`
              : ''
          }

          <div class="flex-1 overflow-y-auto p-2 grid grid-cols-[repeat(auto-fill,minmax(102px,1fr))] gap-2 content-start">
            ${
              filtered.length === 0
                ? '<div class="col-span-full text-[11px] text-[var(--pf-text-muted)] p-3">No matching assets.</div>'
                : filtered
                    .map((rec) => {
                      const isSel = selected?.id === rec.id;
                      const uses = usageMap.get(rec.id) ?? 0;
                      return `
                        <div class="flex flex-col rounded border ${
                          isSel
                            ? 'border-[var(--pf-accent)] bg-[var(--pf-accent-muted)]'
                            : 'border-[var(--pf-border)] bg-[var(--pf-elevated)] hover:border-[var(--pf-border-strong)]'
                        } p-1.5 cursor-pointer transition-colors" draggable="true" data-ab-card="${escapeAttr(rec.id)}" data-ab-kind-val="${rec.kind}">
                          <div class="h-[54px] w-full rounded bg-[var(--pf-void)] flex items-center justify-center overflow-hidden mb-1" data-ab-thumb="${escapeAttr(rec.id)}"></div>
                          <div class="text-[11px] font-medium truncate" title="${escapeAttr(rec.id)}">${escapeHtml(rec.id)}</div>
                          <div class="flex items-center justify-between text-[10px] text-[var(--pf-text-muted)] pf-num">
                            <span>${rec.kind === 'spritesheet' ? 'sheet' : rec.kind}</span>
                            <span>${uses > 0 ? `${uses} used` : rec.width ? `${rec.width}x${rec.height}` : ''}</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>

        <div class="w-[224px] border-l border-[var(--pf-border)] bg-[var(--pf-shell)] p-2.5 overflow-y-auto shrink-0">
          ${
            selected
              ? `<div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)] mb-2">Asset Details</div>
                 <div class="text-[12px] font-semibold truncate mb-1">${escapeHtml(selected.id)}</div>
                 <div class="space-y-1 text-[11px] text-[var(--pf-text-dim)] pf-num mb-3">
                   <div>Type: ${selected.kind}</div>
                   <div>Folder: ${escapeHtml(selected.group)}</div>
                   <div>Size: ${selected.width ? `${selected.width} x ${selected.height}px` : 'N/A'}</div>
                   <div>Scene Uses: ${usageMap.get(selected.id) ?? 0}</div>
                   <div>Status: ${selected.status}</div>
                 </div>
                 ${
                   selected.kind === 'audio'
                     ? `<button class="pf-btn pf-btn-surface w-full mb-1.5" data-ab-play-audio="${escapeAttr(selected.id)}">${ICONS.volume}<span>Preview Sound</span></button>`
                     : selected.kind === 'texture' || selected.kind === 'spritesheet'
                     ? `<div class="space-y-1.5">
                          <button class="pf-btn pf-btn-active w-full" data-ab-place="${escapeAttr(selected.id)}">Place in Scene</button>
                          ${
                            selHasSprite
                              ? `<button class="pf-btn pf-btn-surface w-full" data-ab-assign="${escapeAttr(selected.id)}">Assign to ${escapeHtml(
                                  selEntity!.name
                                )}</button>`
                              : ''
                          }
                          <div class="text-[10px] text-[var(--pf-text-muted)] pt-0.5">Or drag asset thumbnail onto the Viewport.</div>
                        </div>`
                     : ''
                 }`
              : '<div class="text-[11px] text-[var(--pf-text-muted)]">Select an asset to view metadata.</div>'
          }
        </div>
      </div>
    `;

    this.container.querySelectorAll<HTMLElement>('[data-ab-thumb]').forEach((slot) => {
      const id = slot.getAttribute('data-ab-thumb') ?? '';
      const rec = records.find((r) => r.id === id);
      if (!rec) return;
      this.populateThumb(slot, rec);
    });

    this.container.querySelectorAll('[data-ab-folder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.folderFilter = btn.getAttribute('data-ab-folder') ?? 'all';
        this.render();
      });
    });

    this.container.querySelector('[data-ab-select-missing]')?.addEventListener('click', (ev) => {
      const id = Number((ev.currentTarget as HTMLElement).getAttribute('data-ab-select-missing'));
      this.store.selectEntity(id);
    });

    const searchEl = this.container.querySelector<HTMLInputElement>('[data-ab-search]');
    searchEl?.addEventListener('input', () => {
      this.search = searchEl.value;
      const caret = searchEl.selectionStart ?? this.search.length;
      this.render();
      const ref = this.container?.querySelector<HTMLInputElement>('[data-ab-search]');
      ref?.focus();
      ref?.setSelectionRange(caret, caret);
    });

    this.container.querySelector<HTMLSelectElement>('[data-ab-kind]')?.addEventListener('change', (ev) => {
      this.kindFilter = (ev.target as HTMLSelectElement).value;
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-ab-card]').forEach((card) => {
      const id = card.getAttribute('data-ab-card') ?? '';
      const kind = card.getAttribute('data-ab-kind-val') ?? 'texture';
      card.addEventListener('click', () => {
        this.selectedAssetId = id;
        this.render();
      });
      card.addEventListener('dragstart', (ev) => {
        ev.dataTransfer?.setData('application/x-pixiforge-asset', JSON.stringify({ id, kind }));
      });
    });

    this.container.querySelector('[data-ab-place]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-ab-place') ?? '';
      const rec = records.find((r) => r.id === id);
      if (!rec) return;
      const cam = this.store.services.world.camera;
      const pos =
        this.store.services.world.getProjectionMode() === 'isometric'
          ? this.store.services.world.coordinates.isoToWorld(cam.x, cam.y)
          : { x: cam.x, y: cam.y };
      const texKey = rec.kind === 'spritesheet' ? `${rec.id}:idle_0` : rec.id;
      const tpl =
        rec.id.includes('lantern') || rec.id.includes('brazier')
          ? 'light'
          : rec.id.includes('shrine')
          ? 'shrine'
          : rec.id.includes('tree')
          ? 'tree'
          : rec.id.includes('pillar')
          ? 'pillar'
          : 'sprite';
      this.store.createEntityFromTemplate(tpl, pos.x, pos.y, texKey);
    });

    this.container.querySelector('[data-ab-assign]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-ab-assign') ?? '';
      const rec = records.find((r) => r.id === id);
      const ent = this.store.getSelectedEntity();
      if (!rec || !ent) return;
      const texKey = rec.kind === 'spritesheet' ? `${rec.id}:idle_0` : rec.id;
      const before = serializeEntity(ent);
      this.store.commitEntitySnapshotChange(ent.id, `Assign ${rec.id}`, before, (target) => {
        const spr = target.getComponent<SpriteComponent>('sprite');
        if (spr) spr.textureKey = texKey;
      });
    });

    this.container.querySelector('[data-ab-play-audio]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-ab-play-audio') ?? '';
      this.store.services.audio.play(id);
    });

    const fileInput = this.container.querySelector<HTMLInputElement>('[data-ab-import]');
    fileInput?.addEventListener('change', async () => {
      const files = fileInput.files;
      if (!files || files.length === 0) return;
      await this.importFiles(Array.from(files));
      this.render();
    });
  }

  private populateThumb(slot: HTMLElement, rec: AssetRecord): void {
    if (rec.kind === 'audio') {
      slot.innerHTML = `<span class="text-blue-400">${ICONS.volume}</span>`;
      return;
    }
    if (rec.previewSource instanceof HTMLCanvasElement) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 52;
      const ctx = c.getContext('2d');
      if (ctx) {
        const src = rec.previewSource;
        const scale = Math.min(60 / src.width, 48 / src.height);
        const dw = src.width * scale;
        const dh = src.height * scale;
        ctx.drawImage(src, (64 - dw) * 0.5, (52 - dh) * 0.5, dw, dh);
      }
      slot.appendChild(c);
      return;
    }
    if (typeof rec.previewSource === 'string') {
      const img = document.createElement('img');
      img.src = rec.previewSource;
      img.alt = rec.id;
      img.className = 'max-h-[48px] max-w-full object-contain';
      slot.appendChild(img);
      return;
    }
    slot.innerHTML = `<span class="text-[10px] font-mono text-[var(--pf-text-muted)]">${rec.kind.toUpperCase()}</span>`;
  }

  private async importFiles(files: File[]): Promise<void> {
    for (const file of files) {
      const cleanId = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (file.type.startsWith('image/')) {
        try {
          const url = URL.createObjectURL(file);
          const img = await loadImage(url);
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0);
          const tex = Texture.from(canvas);
          tex.label = cleanId;
          this.store.services.renderer.textures.register(cleanId, tex, 'image');
          this.store.services.assets.registerGeneratedTexture(cleanId, canvas, 'imported', {
            filename: file.name,
            bytes: file.size,
          });
          this.selectedAssetId = cleanId;
          this.store.console.push('info', 'Assets', `Imported texture "${cleanId}" (${img.width}x${img.height})`);
        } catch {
          this.store.console.push('error', 'Assets', `Failed to decode image "${file.name}"`);
        }
      } else if (file.type.startsWith('audio/')) {
        const url = URL.createObjectURL(file);
        this.store.services.audio.registerSound({
          id: cleanId,
          src: [url],
          channel: 'sfx',
        });
        this.store.services.assets.registerData(cleanId, 'audio', { url }, 'imported', file.name);
        this.selectedAssetId = cleanId;
        this.store.console.push('info', 'Assets', `Imported audio "${cleanId}"`);
      } else if (file.name.endsWith('.json')) {
        const text = await file.text();
        try {
          const parsed = JSON.parse(text) as unknown;
          this.store.services.assets.registerData(cleanId, 'json', parsed, 'imported', file.name);
          this.store.console.push('info', 'Assets', `Imported JSON "${cleanId}"`);
        } catch {
          this.store.console.push('error', 'Assets', `Failed to parse JSON file "${file.name}"`);
        }
      }
    }
    this.store.notify();
  }

  private computeUsageMap(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const ent of this.store.services.entities.getAll()) {
      const spr = ent.getComponent<SpriteComponent>('sprite');
      if (!spr) continue;
      const base = spr.textureKey.includes(':') ? spr.textureKey.split(':')[0]! : spr.textureKey;
      counts.set(base, (counts.get(base) ?? 0) + 1);
      counts.set(spr.textureKey, (counts.get(spr.textureKey) ?? 0) + 1);
    }
    return counts;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
