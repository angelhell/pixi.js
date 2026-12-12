import { AssetManager, AssetRecord } from '../assets/AssetManager';

export class AssetBrowser {
  constructor(private readonly assets: AssetManager) {}

  render(container: HTMLElement): void {
    container.innerHTML = '';
    const records = this.assets.listRecords();

    const header = document.createElement('div');
    header.className = 'flex items-center justify-between mb-2';
    const title = document.createElement('span');
    title.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider';
    title.textContent = `Registered Assets (${records.length})`;
    header.appendChild(title);
    container.appendChild(header);

    const list = document.createElement('div');
    list.className = 'space-y-2 max-h-[380px] overflow-y-auto pr-1';

    for (const rec of records) {
      list.appendChild(this.renderAssetRow(rec));
    }

    container.appendChild(list);
  }

  private renderAssetRow(rec: AssetRecord): HTMLElement {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/90 border border-slate-800';

    const thumb = document.createElement('div');
    thumb.className =
      'w-12 h-12 rounded bg-slate-950 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0';

    if (rec.previewSource instanceof HTMLCanvasElement) {
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = 48;
      previewCanvas.height = 48;
      const ctx = previewCanvas.getContext('2d');
      if (ctx) {
        const scale = Math.min(44 / rec.previewSource.width, 44 / rec.previewSource.height);
        const w = rec.previewSource.width * scale;
        const h = rec.previewSource.height * scale;
        ctx.drawImage(rec.previewSource, (48 - w) * 0.5, (48 - h) * 0.5, w, h);
      }
      thumb.appendChild(previewCanvas);
    } else if (typeof rec.previewSource === 'string') {
      const img = document.createElement('img');
      img.src = rec.previewSource;
      img.alt = rec.id;
      img.className = 'w-full h-full object-contain';
      thumb.appendChild(img);
    } else {
      const txt = document.createElement('span');
      txt.className = 'text-[10px] font-mono text-slate-500 uppercase';
      txt.textContent = rec.kind.slice(0, 4);
      thumb.appendChild(txt);
    }

    const info = document.createElement('div');
    info.className = 'min-w-0 flex-1';

    const name = document.createElement('div');
    name.className = 'text-xs font-medium text-slate-200 truncate';
    name.textContent = rec.id;

    const meta = document.createElement('div');
    meta.className = 'text-[11px] font-mono text-slate-400 tabular-nums truncate';
    const dims = rec.width && rec.height ? `${rec.width}x${rec.height}` : 'data';
    meta.textContent = `${rec.kind} · ${rec.group} · ${dims} · ${rec.status}`;

    info.appendChild(name);
    info.appendChild(meta);
    row.appendChild(thumb);
    row.appendChild(info);
    return row;
  }
}
