import { LightEmitterComponent, TransformComponent } from '../entities/components';
import { TimelineProperty } from '../world/SceneSerializer';
import { EditorStore } from './EditorStore';
import { ICONS } from './icons';

const PROPERTY_LABELS: Record<TimelineProperty, string> = {
  x: 'Pos X',
  y: 'Pos Y',
  z: 'Elevation Z',
  rotation: 'Rotation',
  scaleX: 'Scale X',
  scaleY: 'Scale Y',
  lightIntensity: 'Light Int',
};

export class TimelinePanel {
  private container: HTMLElement | null = null;
  private selectedProp: TimelineProperty = 'z';
  private unsub: (() => void) | null = null;
  private tickHandle: number | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.unsub = this.store.subscribe(() => this.render());
    this.render();
    this.tickHandle = window.setInterval(() => {
      if (this.store.getTimeline().playing) {
        this.updateScrubberUI();
      }
    }, 60);
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    if (this.tickHandle !== null) {
      window.clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    this.container = null;
  }

  private updateScrubberUI(): void {
    if (!this.container) return;
    const tl = this.store.getTimeline();
    const pct = tl.data.duration > 0 ? (tl.currentTime / tl.data.duration) * 100 : 0;
    const needle = this.container.querySelector<HTMLElement>('[data-tl-needle]');
    const clock = this.container.querySelector<HTMLElement>('[data-tl-clock]');
    if (needle) needle.style.left = `${pct}%`;
    if (clock) clock.textContent = `${tl.currentTime.toFixed(2)}s / ${tl.data.duration.toFixed(1)}s`;
  }

  private render(): void {
    if (!this.container) return;
    const tl = this.store.getTimeline();
    const sel = this.store.getSelectedEntity();
    const hasLight = Boolean(sel?.getComponent<LightEmitterComponent>('lightEmitter'));
    const tracks = tl.data.tracks;
    const pct = tl.data.duration > 0 ? (tl.currentTime / tl.data.duration) * 100 : 0;

    const availableProps: TimelineProperty[] = hasLight
      ? ['x', 'y', 'z', 'rotation', 'scaleX', 'scaleY', 'lightIntensity']
      : ['x', 'y', 'z', 'rotation', 'scaleX', 'scaleY'];

    if (!availableProps.includes(this.selectedProp)) {
      this.selectedProp = 'z';
    }

    const ticks = Array.from({ length: Math.ceil(tl.data.duration) + 1 }, (_, sec) => sec);

    this.container.innerHTML = `
      <div class="flex flex-col h-full overflow-hidden">
        <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--pf-border)] bg-[var(--pf-shell)] shrink-0">
          <div class="flex items-center gap-1.5">
            <button class="pf-btn ${tl.playing ? 'pf-btn-active' : 'pf-btn-surface'} !h-[22px]" data-tl-play title="Play / Pause Sequence">
              ${tl.playing ? ICONS.pause : ICONS.play}<span>${tl.playing ? 'Pause' : 'Play'}</span>
            </button>
            <button class="pf-btn pf-btn-surface !h-[22px]" data-tl-stop title="Rewind to 0.00s">
              ${ICONS.stop}
            </button>
            <label class="flex items-center gap-1 text-[11px] text-[var(--pf-text-dim)] ml-1 cursor-pointer">
              <input type="checkbox" ${tl.data.loop ? 'checked' : ''} data-tl-loop /> Loop
            </label>
            <div class="pf-divider-v"></div>
            <span class="pf-num text-[11px] text-blue-300" data-tl-clock>${tl.currentTime.toFixed(2)}s / ${tl.data.duration.toFixed(1)}s</span>
            <label class="flex items-center gap-1 text-[11px] text-[var(--pf-text-muted)] ml-2">
              <span>Len</span>
              <input class="pf-input !w-[48px] !h-[21px]" type="number" min="1" max="60" step="0.5" value="${tl.data.duration}" data-tl-dur />
            </label>
          </div>

          <div class="flex items-center gap-1.5">
            <span class="text-[11px] text-[var(--pf-text-dim)] truncate max-w-[130px]">
              ${sel ? escapeHtml(sel.name) : 'Select an entity'}
            </span>
            <select class="pf-select !w-[100px] !h-[22px]" data-tl-prop ${sel ? '' : 'disabled'}>
              ${availableProps
                .map((p) => `<option value="${p}" ${this.selectedProp === p ? 'selected' : ''}>${PROPERTY_LABELS[p]}</option>`)
                .join('')}
            </select>
            <button class="pf-btn pf-btn-active !h-[22px]" data-tl-addkey ${sel ? '' : 'disabled'}>
              ${ICONS.plus}<span>Key</span>
            </button>
            <button class="pf-btn pf-btn-surface !h-[22px]" data-tl-addpose ${sel ? '' : 'disabled'} title="Record Position + Elevation Keyframe">
              Key Pose
            </button>
          </div>
        </div>

        <div class="flex-1 flex min-h-0 overflow-hidden">
          <div class="w-[216px] border-r border-[var(--pf-border)] bg-[var(--pf-shell)] overflow-y-auto shrink-0">
            <div class="h-[24px] px-2 flex items-center text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] border-b border-[var(--pf-border)]">
              Animated Tracks (${tracks.length})
            </div>
            ${
              tracks.length === 0
                ? '<div class="p-2.5 text-[11px] text-[var(--pf-text-muted)]">No keyframes yet.</div>'
                : tracks
                    .map((tr) => {
                      const ent = this.store.services.entities.getEntity(tr.entityId);
                      const label = ent ? ent.name : `#${tr.entityId}`;
                      return `
                        <div class="h-[26px] px-2 flex items-center justify-between border-b border-white/[0.04] text-[11px] hover:bg-[var(--pf-hover)]">
                          <button class="flex items-center gap-1.5 min-w-0 flex-1 text-left" data-tl-select-ent="${tr.entityId}">
                            <span class="truncate text-[var(--pf-text)]">${escapeHtml(label)}</span>
                            <span class="text-[10px] text-blue-400 pf-num shrink-0">${PROPERTY_LABELS[tr.property]}</span>
                          </button>
                          <button class="pf-icon-btn hover:!text-red-400" data-tl-deltrack="${tr.entityId}:${tr.property}" title="Remove Track">
                            ${ICONS.trash}
                          </button>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>

          <div class="flex-1 flex flex-col min-w-0 overflow-y-auto bg-[var(--pf-void)]">
            <div class="relative h-[24px] border-b border-[var(--pf-border)] bg-[var(--pf-shell)] cursor-pointer select-none shrink-0" data-tl-ruler>
              ${ticks
                .map((sec) => {
                  const left = Math.min(100, (sec / tl.data.duration) * 100);
                  return `<div class="absolute top-0 bottom-0 border-l border-[var(--pf-border-strong)] pl-1 text-[9px] pf-num text-[var(--pf-text-muted)]" style="left:${left}%">${sec}s</div>`;
                })
                .join('')}
              <div class="absolute top-0 bottom-0 w-[2px] bg-blue-400 pointer-events-none z-20" style="left:${pct}%" data-tl-needle></div>
            </div>

            ${
              tracks.length === 0
                ? `<div class="flex-1 flex flex-col items-center justify-center p-4 text-center text-[11px] text-[var(--pf-text-muted)] gap-2">
                     <div>Select any entity in the Hierarchy or Viewport, scrub the ruler, and click <strong class="text-[var(--pf-text)]">+ Key</strong> to keyframe position, elevation, rotation, scale, or light intensity.</div>
                     ${
                       sel
                         ? `<button class="pf-btn pf-btn-surface" data-tl-sample>Generate Gentle Hover Sequence for ${escapeHtml(sel.name)}</button>`
                         : ''
                     }
                   </div>`
                : `<div class="relative flex-1">
                     <div class="absolute top-0 bottom-0 w-[1px] bg-blue-500/45 pointer-events-none z-10" style="left:${pct}%"></div>
                     ${tracks
                       .map((tr) => `
                         <div class="relative h-[26px] border-b border-white/[0.04]" data-tl-lane="${tr.entityId}:${tr.property}">
                           ${tr.keyframes
                             .map((kf) => {
                               const kp = (kf.time / tl.data.duration) * 100;
                               const near = Math.abs(kf.time - tl.currentTime) < 0.05;
                               return `<button
                                 class="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[9px] h-[9px] rotate-45 border ${
                                   near ? 'bg-amber-400 border-amber-200' : 'bg-blue-500 border-blue-200'
                                 } cursor-pointer hover:scale-125 transition-transform"
                                 style="left:${kp}%"
                                 data-tl-kf="${tr.entityId}:${tr.property}:${kf.time}"
                                 title="${PROPERTY_LABELS[tr.property]} = ${kf.value.toFixed(2)} @ ${kf.time.toFixed(2)}s (Right-click to delete)"
                               ></button>`;
                             })
                             .join('')}
                         </div>
                       `)
                       .join('')}
                   </div>`
            }
          </div>
        </div>
      </div>
    `;

    this.wireEvents();
  }

  private wireEvents(): void {
    if (!this.container) return;

    this.container.querySelector('[data-tl-play]')?.addEventListener('click', () => {
      const tl = this.store.getTimeline();
      this.store.setTimelinePlaying(!tl.playing);
    });

    this.container.querySelector('[data-tl-stop]')?.addEventListener('click', () => {
      this.store.setTimelinePlaying(false);
      this.store.setTimelineTime(0);
    });

    this.container.querySelector<HTMLInputElement>('[data-tl-loop]')?.addEventListener('change', (ev) => {
      this.store.setTimelineLoop((ev.target as HTMLInputElement).checked);
    });

    this.container.querySelector<HTMLInputElement>('[data-tl-dur]')?.addEventListener('change', (ev) => {
      this.store.setTimelineDuration(Number((ev.target as HTMLInputElement).value));
    });

    this.container.querySelector<HTMLSelectElement>('[data-tl-prop]')?.addEventListener('change', (ev) => {
      this.selectedProp = (ev.target as HTMLSelectElement).value as TimelineProperty;
    });

    this.container.querySelector('[data-tl-addkey]')?.addEventListener('click', () => {
      const sel = this.store.getSelectedEntity();
      if (!sel) return;
      const val = readEntityPropValue(sel.getComponent<TransformComponent>('transform'), sel.getComponent<LightEmitterComponent>('lightEmitter'), this.selectedProp);
      this.store.addTimelineKeyframe(sel.id, this.selectedProp, this.store.getTimeline().currentTime, val);
    });

    this.container.querySelector('[data-tl-addpose]')?.addEventListener('click', () => {
      const sel = this.store.getSelectedEntity();
      const tr = sel?.getComponent<TransformComponent>('transform');
      if (!sel || !tr) return;
      const t = this.store.getTimeline().currentTime;
      this.store.addTimelineKeyframe(sel.id, 'x', t, tr.x);
      this.store.addTimelineKeyframe(sel.id, 'y', t, tr.y);
      this.store.addTimelineKeyframe(sel.id, 'z', t, tr.z);
    });

    this.container.querySelector('[data-tl-sample]')?.addEventListener('click', () => {
      const sel = this.store.getSelectedEntity();
      const tr = sel?.getComponent<TransformComponent>('transform');
      if (!sel || !tr) return;
      const dur = this.store.getTimeline().data.duration;
      const baseZ = tr.z;
      this.store.addTimelineKeyframe(sel.id, 'z', 0, baseZ);
      this.store.addTimelineKeyframe(sel.id, 'z', dur * 0.5, baseZ + 18);
      this.store.addTimelineKeyframe(sel.id, 'z', dur, baseZ);
      this.store.setTimelinePlaying(true);
    });

    this.container.querySelectorAll('[data-tl-select-ent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.selectEntity(Number(btn.getAttribute('data-tl-select-ent')));
      });
    });

    this.container.querySelectorAll('[data-tl-deltrack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.getAttribute('data-tl-deltrack') ?? '';
        const [idStr, prop] = raw.split(':');
        if (idStr && prop) {
          this.store.removeTimelineTrack(Number(idStr), prop as TimelineProperty);
        }
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-tl-kf]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const raw = btn.getAttribute('data-tl-kf') ?? '';
        const parts = raw.split(':');
        const id = Number(parts[0]);
        const time = Number(parts[2]);
        this.store.selectEntity(id);
        this.store.setTimelineTime(time);
      });
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const raw = btn.getAttribute('data-tl-kf') ?? '';
        const parts = raw.split(':');
        this.store.removeTimelineKeyframe(Number(parts[0]), parts[1] as TimelineProperty, Number(parts[2]));
      });
    });

    const ruler = this.container.querySelector<HTMLElement>('[data-tl-ruler]');
    if (ruler) {
      const scrub = (ev: PointerEvent): void => {
        const rect = ruler.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
        this.store.setTimelineTime(ratio * this.store.getTimeline().data.duration);
      };
      ruler.addEventListener('pointerdown', (ev) => {
        this.store.setTimelinePlaying(false);
        ruler.setPointerCapture(ev.pointerId);
        scrub(ev);
        const move = (m: PointerEvent): void => scrub(m);
        const up = (): void => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
    }
  }
}

function readEntityPropValue(
  tr: TransformComponent | undefined,
  light: LightEmitterComponent | undefined,
  prop: TimelineProperty
): number {
  if (prop === 'x') return tr?.x ?? 0;
  if (prop === 'y') return tr?.y ?? 0;
  if (prop === 'z') return tr?.z ?? 0;
  if (prop === 'rotation') return tr?.rotation ?? 0;
  if (prop === 'scaleX') return tr?.scaleX ?? 1;
  if (prop === 'scaleY') return tr?.scaleY ?? 1;
  if (prop === 'lightIntensity') return light?.intensity ?? 0.6;
  return 0;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
