export type ConsoleLevel = 'info' | 'warn' | 'error';

export interface ConsoleEntry {
  id: number;
  timestamp: string;
  level: ConsoleLevel;
  source: string;
  message: string;
}

export class ConsoleService {
  private entries: ConsoleEntry[] = [];
  private nextId = 1;
  private listeners = new Set<() => void>();
  private installed = false;
  private origLog = console.log;
  private origWarn = console.warn;
  private origError = console.error;

  installGlobalCapture(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;

    console.log = (...args: unknown[]) => {
      this.push('info', 'Console', this.formatArgs(args));
      this.origLog.apply(console, args);
    };
    console.warn = (...args: unknown[]) => {
      this.push('warn', 'Console', this.formatArgs(args));
      this.origWarn.apply(console, args);
    };
    console.error = (...args: unknown[]) => {
      this.push('error', 'Runtime', this.formatArgs(args));
      this.origError.apply(console, args);
    };
    window.addEventListener('error', (ev) => {
      this.push('error', 'Window', ev.message || 'Uncaught error');
    });
  }

  push(level: ConsoleLevel, source: string, message: string): void {
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')}`;
    this.entries.push({
      id: this.nextId++,
      timestamp: ts,
      level,
      source,
      message,
    });
    if (this.entries.length > 250) {
      this.entries.shift();
    }
    for (const cb of this.listeners) cb();
  }

  list(filter: ConsoleLevel | 'all' = 'all'): ConsoleEntry[] {
    if (filter === 'all') return [...this.entries];
    return this.entries.filter((e) => e.level === filter);
  }

  getCounts(): Record<ConsoleLevel, number> {
    let info = 0;
    let warn = 0;
    let error = 0;
    for (const e of this.entries) {
      if (e.level === 'info') info++;
      else if (e.level === 'warn') warn++;
      else error++;
    }
    return { info, warn, error };
  }

  clear(): void {
    this.entries = [];
    for (const cb of this.listeners) cb();
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private formatArgs(args: unknown[]): string {
    return args
      .map((a) => {
        if (a instanceof Error) return a.message;
        if (typeof a === 'object' && a !== null) {
          try {
            return JSON.stringify(a);
          } catch {
            return String(a);
          }
        }
        return String(a);
      })
      .join(' ');
  }
}

export class ConsolePanel {
  private filter: ConsoleLevel | 'all' = 'all';
  private container: HTMLElement | null = null;
  private unsub: (() => void) | null = null;

  constructor(private readonly service: ConsoleService) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.unsub = this.service.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.container = null;
  }

  private render(): void {
    if (!this.container) return;
    const counts = this.service.getCounts();
    const rows = this.service.list(this.filter);

    this.container.innerHTML = `
      <div class="flex flex-col h-full">
        <div class="flex items-center justify-between px-2 py-1.5 border-b border-[var(--pf-border)] bg-[var(--pf-shell)]">
          <div class="flex items-center gap-1">
            <button class="pf-btn ${this.filter === 'all' ? 'pf-btn-active' : 'pf-btn-surface'}" data-cfilter="all">All (${
              counts.info + counts.warn + counts.error
            })</button>
            <button class="pf-btn ${this.filter === 'info' ? 'pf-btn-active' : 'pf-btn-surface'}" data-cfilter="info">Logs (${counts.info})</button>
            <button class="pf-btn ${this.filter === 'warn' ? 'pf-btn-active' : 'pf-btn-surface'}" data-cfilter="warn">Warnings (${counts.warn})</button>
            <button class="pf-btn ${this.filter === 'error' ? 'pf-btn-active' : 'pf-btn-surface'}" data-cfilter="error">Errors (${counts.error})</button>
          </div>
          <button class="pf-btn pf-btn-surface" data-cclear>Clear</button>
        </div>
        <div class="flex-1 overflow-y-auto p-1.5 font-mono text-[11px] space-y-0.5 bg-[var(--pf-void)]">
          ${
            rows.length === 0
              ? '<div class="text-[var(--pf-text-muted)] px-2 py-2">No console entries matching filter.</div>'
              : rows
                  .slice()
                  .reverse()
                  .map((r) => {
                    const color =
                      r.level === 'error'
                        ? 'text-red-400'
                        : r.level === 'warn'
                        ? 'text-amber-400'
                        : 'text-slate-300';
                    return `<div class="flex items-start gap-2 px-2 py-0.5 border-b border-white/[0.03] ${color}">
                      <span class="text-[var(--pf-text-muted)] shrink-0">${r.timestamp}</span>
                      <span class="text-blue-400 shrink-0">[${r.source}]</span>
                      <span class="break-all">${escapeHtml(r.message)}</span>
                    </div>`;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-cfilter]').forEach((el) => {
      el.addEventListener('click', () => {
        this.filter = (el.getAttribute('data-cfilter') as ConsoleLevel | 'all') ?? 'all';
        this.render();
      });
    });
    this.container.querySelector('[data-cclear]')?.addEventListener('click', () => {
      this.service.clear();
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
