import { AnimatedSprite, Application, Texture } from 'pixi.js';
import { AnimationComponent } from '../entities/components';
import { EditorStore } from './EditorStore';
import { ICONS } from './icons';

interface EditableClip {
  name: string;
  fps: number;
  loop: boolean;
  frameKeys: string[];
  events: Record<number, string>;
}

export class AnimationEditor {
  private container: HTMLElement | null = null;
  private previewApp: Application | null = null;
  private animSprite: AnimatedSprite | null = null;
  private selectedAtlasId = 'hero';
  private selectedClipName = 'idle';
  private playing = true;
  private currentFrameIdx = 0;
  private clips = new Map<string, EditableClip>();
  private unsub: (() => void) | null = null;

  constructor(private readonly store: EditorStore) {}

  mount(parent: HTMLElement): void {
    this.container = parent;
    this.syncFromEntityOrAtlas();
    this.unsub = this.store.subscribe(() => {
      this.syncFromEntityOrAtlas();
      this.render();
    });
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.destroyPreviewApp();
    this.container = null;
  }

  private destroyPreviewApp(): void {
    if (this.animSprite && !this.animSprite.destroyed) {
      this.animSprite.destroy();
    }
    this.animSprite = null;
    if (this.previewApp) {
      this.previewApp.destroy(true);
      this.previewApp = null;
    }
  }

  private syncFromEntityOrAtlas(): void {
    const atlas = this.store.services.assets.getAtlas(this.selectedAtlasId);
    if (!atlas) return;
    if (this.clips.size === 0) {
      for (const [name, frames] of atlas.animations.entries()) {
        this.clips.set(name, {
          name,
          fps: name === 'run' ? 13 : name === 'walk' ? 10 : 6,
          loop: name !== 'interact',
          frameKeys: frames.map((_, i) => `${this.selectedAtlasId}:${atlas.frameNamesByClip(name)[i] ?? ''}`),
          events: name === 'walk' ? { 1: 'footstep', 3: 'footstep' } : name === 'interact' ? { 1: 'chime' } : {},
        });
      }
    }

    const sel = this.store.getSelectedEntity();
    const anim = sel?.getComponent<AnimationComponent>('animation');
    if (anim) {
      const activeClip = anim.player.getCurrentClipName();
      if (activeClip && this.clips.has(activeClip)) {
        this.selectedClipName = activeClip;
      }
    }
  }

  private render(): void {
    if (!this.container) return;
    const atlas = this.store.services.assets.getAtlas(this.selectedAtlasId);
    const clip = this.clips.get(this.selectedClipName) ?? Array.from(this.clips.values())[0];
    const allFrames = atlas ? Array.from(atlas.frames.keys()) : [];

    const sel = this.store.getSelectedEntity();
    const selAnim = sel?.getComponent<AnimationComponent>('animation');
    const smStates = selAnim ? ['idle', 'walk', 'run', 'dash', 'interact'] : [];

    this.container.innerHTML = `
      <div class="flex h-full overflow-hidden">
        <div class="w-[180px] border-r border-[var(--pf-border)] bg-[var(--pf-shell)] p-2 flex flex-col gap-2 shrink-0">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Clips</span>
            <button class="pf-btn pf-btn-surface !h-[20px] !px-1.5" data-ae-newclip>${ICONS.plus}<span>Clip</span></button>
          </div>
          <div class="flex-1 overflow-y-auto space-y-0.5">
            ${Array.from(this.clips.values())
              .map(
                (c) => `
                  <button class="pf-tree-row w-full text-left ${c.name === clip?.name ? 'selected' : ''}" data-ae-clip="${escapeAttr(c.name)}">
                    <span>${escapeHtml(c.name)}</span>
                    <span class="pf-num text-[10px] text-[var(--pf-text-muted)]">${c.fps}fps</span>
                  </button>
                `
              )
              .join('')}
          </div>
          ${
            smStates.length > 0
              ? `<div class="border-t border-[var(--pf-border)] pt-1.5">
                   <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] mb-1">State Machine</div>
                   <div class="flex flex-wrap gap-1">
                     ${smStates
                       .map(
                         (st) =>
                           `<button class="pf-btn pf-btn-surface !h-[20px] !px-1.5 text-[10px] ${
                             selAnim?.stateMachine.getCurrentState() === st ? 'pf-btn-active' : ''
                           }" data-ae-sm="${st}">${st}</button>`
                       )
                       .join('')}
                   </div>
                 </div>`
              : ''
          }
        </div>

        <div class="w-[172px] border-r border-[var(--pf-border)] bg-[var(--pf-void)] flex flex-col items-center justify-between p-2 shrink-0">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)] w-full flex justify-between">
            <span>AnimatedSprite</span>
            <span class="pf-num text-blue-400">F${this.currentFrameIdx}</span>
          </div>
          <div class="w-[132px] h-[126px] rounded border border-[var(--pf-border)] bg-[#0b0e14] flex items-center justify-center overflow-hidden" data-ae-preview></div>
          <div class="flex items-center gap-1.5 w-full justify-center">
            <button class="pf-btn pf-btn-surface !h-[22px]" data-ae-play>${this.playing ? ICONS.pause : ICONS.play}</button>
            <button class="pf-btn pf-btn-surface !h-[22px]" data-ae-prev>&lt;</button>
            <button class="pf-btn pf-btn-surface !h-[22px]" data-ae-next>&gt;</button>
          </div>
        </div>

        <div class="flex-1 flex flex-col min-w-0">
          <div class="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-[var(--pf-border)] bg-[var(--pf-shell)]">
            <div class="flex items-center gap-3 text-[11px]">
              <label class="flex items-center gap-1.5">
                <span class="text-[var(--pf-text-dim)]">FPS</span>
                <input class="pf-input !w-[56px] !h-[22px]" type="number" min="1" max="60" value="${clip?.fps ?? 8}" data-ae-fps />
              </label>
              <label class="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" ${clip?.loop ? 'checked' : ''} data-ae-loop /> Loop
              </label>
            </div>
            <div class="flex items-center gap-1.5 text-[11px]">
              <span class="text-[var(--pf-text-dim)]">Frame Event:</span>
              <input class="pf-input !w-[110px] !h-[22px]" type="text" placeholder="e.g. footstep" value="${escapeAttr(
                clip?.events[this.currentFrameIdx] ?? ''
              )}" data-ae-event />
            </div>
          </div>

          <div class="flex-1 overflow-y-auto p-2 space-y-2">
            <div>
              <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] mb-1">Clip Timeline (${
                clip?.frameKeys.length ?? 0
              } frames)</div>
              <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
                ${(clip?.frameKeys ?? [])
                  .map((fk, idx) => {
                    const active = idx === this.currentFrameIdx;
                    const evt = clip?.events[idx];
                    return `
                      <div class="flex flex-col items-center p-1 rounded border ${
                        active ? 'border-[var(--pf-accent)] bg-[var(--pf-accent-muted)]' : 'border-[var(--pf-border)] bg-[var(--pf-elevated)]'
                      } cursor-pointer shrink-0 w-[60px]" data-ae-tlframe="${idx}">
                        <div class="w-[44px] h-[48px] bg-[var(--pf-void)] rounded flex items-center justify-center overflow-hidden" data-ae-fthumb="${escapeAttr(fk)}"></div>
                        <div class="pf-num text-[10px] mt-0.5 text-[var(--pf-text-dim)]">#${idx}${evt ? ' *' : ''}</div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div>
              <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-muted)] mb-1">Atlas Sprite Sheet Frames (click to append/toggle)</div>
              <div class="flex flex-wrap gap-1">
                ${allFrames
                  .map((fn) => {
                    const fullKey = `${this.selectedAtlasId}:${fn}`;
                    const inClip = clip?.frameKeys.includes(fullKey) ?? false;
                    return `<button class="pf-btn !h-[21px] !px-2 font-mono text-[10px] ${
                      inClip ? 'pf-btn-active' : 'pf-btn-surface'
                    }" data-ae-atlasframe="${escapeAttr(fullKey)}">${escapeHtml(fn)}</button>`;
                  })
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    void this.mountPixiAnimatedPreview(clip);
    this.populateFrameThumbs();
    this.wireEvents(clip);
  }

  private async mountPixiAnimatedPreview(clip?: EditableClip): Promise<void> {
    const slot = this.container?.querySelector<HTMLElement>('[data-ae-preview]');
    if (!slot || !clip) return;

    const textures: Texture[] = clip.frameKeys
      .map((k) => this.store.services.renderer.textures.get(k))
      .filter((t): t is Texture => Boolean(t));
    if (textures.length === 0) return;

    if (!this.previewApp) {
      this.previewApp = new Application();
      await this.previewApp.init({
        width: 130,
        height: 124,
        backgroundAlpha: 0,
        antialias: true,
        autoStart: true,
      });
    }
    if (!slot.isConnected) return;
    slot.innerHTML = '';
    slot.appendChild(this.previewApp.canvas);

    this.previewApp.stage.removeChildren();
    if (this.animSprite && !this.animSprite.destroyed) {
      this.animSprite.destroy();
    }

    const spr = new AnimatedSprite(textures);
    spr.anchor.set(0.5);
    spr.position.set(65, 66);
    spr.scale.set(1.25);
    spr.animationSpeed = clip.fps / 60;
    spr.loop = clip.loop;
    spr.onFrameChange = (idx) => {
      this.currentFrameIdx = idx;
      const badge = this.container?.querySelector('[data-ae-preview]')?.parentElement?.querySelector('.pf-num');
      if (badge) badge.textContent = `F${idx}`;
    };

    if (this.playing) {
      spr.play();
    } else {
      spr.gotoAndStop(this.currentFrameIdx % textures.length);
    }

    this.previewApp.stage.addChild(spr);
    this.animSprite = spr;
  }

  private populateFrameThumbs(): void {
    const atlas = this.store.services.assets.getAtlas(this.selectedAtlasId);
    const rec = this.store.services.assets.listRecords().find((r) => r.id === this.selectedAtlasId);
    if (!atlas || !(rec?.previewSource instanceof HTMLCanvasElement)) return;
    const sheetCanvas = rec.previewSource;

    this.container?.querySelectorAll<HTMLElement>('[data-ae-fthumb]').forEach((slot) => {
      const fullKey = slot.getAttribute('data-ae-fthumb') ?? '';
      const frameName = fullKey.split(':')[1] ?? '';
      const frameTex = atlas.frames.get(frameName);
      if (!frameTex) return;
      const rect = frameTex.frame;
      const c = document.createElement('canvas');
      c.width = 40;
      c.height = 46;
      const ctx = c.getContext('2d');
      ctx?.drawImage(sheetCanvas, rect.x, rect.y, rect.width, rect.height, 2, 2, 36, 42);
      slot.appendChild(c);
    });
  }

  private wireEvents(clip?: EditableClip): void {
    if (!this.container) return;

    this.container.querySelectorAll('[data-ae-clip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedClipName = btn.getAttribute('data-ae-clip') ?? 'idle';
        this.currentFrameIdx = 0;
        const sel = this.store.getSelectedEntity();
        const anim = sel?.getComponent<AnimationComponent>('animation');
        anim?.player.play(this.selectedClipName, true);
        this.store.services.renderSync.sync();
        this.render();
      });
    });

    this.container.querySelector('[data-ae-newclip]')?.addEventListener('click', () => {
      const name = `custom_${this.clips.size + 1}`;
      this.clips.set(name, {
        name,
        fps: 8,
        loop: true,
        frameKeys: [`${this.selectedAtlasId}:idle_0`, `${this.selectedAtlasId}:idle_1`],
        events: {},
      });
      this.selectedClipName = name;
      this.render();
    });

    this.container.querySelector('[data-ae-play]')?.addEventListener('click', () => {
      this.playing = !this.playing;
      if (this.animSprite) {
        if (this.playing) this.animSprite.play();
        else this.animSprite.stop();
      }
      this.render();
    });

    this.container.querySelector('[data-ae-prev]')?.addEventListener('click', () => {
      if (!clip || clip.frameKeys.length === 0) return;
      this.playing = false;
      this.currentFrameIdx = (this.currentFrameIdx - 1 + clip.frameKeys.length) % clip.frameKeys.length;
      this.animSprite?.gotoAndStop(this.currentFrameIdx);
      this.render();
    });

    this.container.querySelector('[data-ae-next]')?.addEventListener('click', () => {
      if (!clip || clip.frameKeys.length === 0) return;
      this.playing = false;
      this.currentFrameIdx = (this.currentFrameIdx + 1) % clip.frameKeys.length;
      this.animSprite?.gotoAndStop(this.currentFrameIdx);
      this.render();
    });

    this.container.querySelector<HTMLInputElement>('[data-ae-fps]')?.addEventListener('change', (ev) => {
      if (!clip) return;
      clip.fps = Math.max(1, Math.min(60, Number((ev.target as HTMLInputElement).value)));
      const sel = this.store.getSelectedEntity();
      const playerClip = sel?.getComponent<AnimationComponent>('animation')?.player.getClip(clip.name);
      if (playerClip) playerClip.fps = clip.fps;
      if (this.animSprite) this.animSprite.animationSpeed = clip.fps / 60;
      this.render();
    });

    this.container.querySelector<HTMLInputElement>('[data-ae-loop]')?.addEventListener('change', (ev) => {
      if (!clip) return;
      clip.loop = (ev.target as HTMLInputElement).checked;
      const sel = this.store.getSelectedEntity();
      const playerClip = sel?.getComponent<AnimationComponent>('animation')?.player.getClip(clip.name);
      if (playerClip) playerClip.loop = clip.loop;
      if (this.animSprite) this.animSprite.loop = clip.loop;
    });

    this.container.querySelector<HTMLInputElement>('[data-ae-event]')?.addEventListener('change', (ev) => {
      if (!clip) return;
      const val = (ev.target as HTMLInputElement).value.trim();
      if (val) clip.events[this.currentFrameIdx] = val;
      else delete clip.events[this.currentFrameIdx];
      this.render();
    });

    this.container.querySelectorAll('[data-ae-tlframe]').forEach((el) => {
      el.addEventListener('click', () => {
        this.playing = false;
        this.currentFrameIdx = Number(el.getAttribute('data-ae-tlframe'));
        this.animSprite?.gotoAndStop(this.currentFrameIdx);
        this.render();
      });
    });

    this.container.querySelectorAll('[data-ae-atlasframe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!clip) return;
        const fk = btn.getAttribute('data-ae-atlasframe') ?? '';
        const idx = clip.frameKeys.indexOf(fk);
        if (idx >= 0 && clip.frameKeys.length > 1) {
          clip.frameKeys.splice(idx, 1);
        } else if (idx < 0) {
          clip.frameKeys.push(fk);
        }
        this.render();
      });
    });

    this.container.querySelectorAll('[data-ae-sm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = btn.getAttribute('data-ae-sm') ?? 'idle';
        const sel = this.store.getSelectedEntity();
        const anim = sel?.getComponent<AnimationComponent>('animation');
        if (anim) {
          anim.stateMachine.setState(st, true);
          const cfg = anim.stateMachine.getStateConfig(st);
          if (cfg) {
            anim.player.play(cfg.clipName, true);
            this.selectedClipName = cfg.clipName;
          }
          this.store.services.renderSync.sync();
          this.render();
        }
      });
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
