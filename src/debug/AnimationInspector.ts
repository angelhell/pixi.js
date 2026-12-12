import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import { AnimationComponent } from '../entities/components';

export class AnimationInspector {
  private selectedId: number | null = null;

  constructor(private readonly entities: EntityManager) {}

  render(container: HTMLElement): void {
    container.innerHTML = '';
    const animated = this.entities.query('animation');

    if (animated.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'text-xs text-slate-400 py-4 text-center';
      empty.textContent = 'No animated entities in active scene.';
      container.appendChild(empty);
      return;
    }

    if (!this.selectedId || !this.entities.getEntity(this.selectedId)) {
      this.selectedId = animated[0]?.id ?? null;
    }

    const selectWrap = document.createElement('div');
    selectWrap.className = 'mb-3';
    const select = document.createElement('select');
    select.className =
      'w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-slate-200';
    for (const ent of animated) {
      const opt = document.createElement('option');
      opt.value = String(ent.id);
      opt.textContent = `${ent.name} (#${ent.id})`;
      opt.selected = ent.id === this.selectedId;
      select.appendChild(opt);
    }
    select.addEventListener('change', () => {
      this.selectedId = Number(select.value);
      this.render(container);
    });
    selectWrap.appendChild(select);
    container.appendChild(selectWrap);

    const entity = this.selectedId ? this.entities.getEntity(this.selectedId) : undefined;
    if (entity) {
      this.renderControls(container, entity);
    }
  }

  private renderControls(container: HTMLElement, entity: Entity): void {
    const anim = entity.getComponent<AnimationComponent>('animation');
    if (!anim) return;

    const currentState = anim.stateMachine.getCurrentState();
    const currentClip = anim.player.getCurrentClipName() ?? 'none';
    const frameIdx = anim.player.getCurrentFrameIndex();
    const totalFrames = Math.max(1, anim.player.getTotalFrames());

    const summary = document.createElement('div');
    summary.className = 'p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 mb-3 space-y-1';
    summary.innerHTML = `
      <div class="flex justify-between text-xs"><span class="text-slate-400">State</span><span class="font-mono text-amber-300">${currentState}</span></div>
      <div class="flex justify-between text-xs"><span class="text-slate-400">Active Clip</span><span class="font-mono text-slate-200">${currentClip}</span></div>
      <div class="flex justify-between text-xs"><span class="text-slate-400">Frame</span><span class="font-mono text-slate-200 tabular-nums">${frameIdx + 1} / ${totalFrames}</span></div>
    `;
    container.appendChild(summary);

    // State buttons
    const statesLabel = document.createElement('div');
    statesLabel.className = 'text-xs font-medium text-slate-400 uppercase tracking-wider mb-1.5';
    statesLabel.textContent = 'Force Animation State';
    container.appendChild(statesLabel);

    const stateGrid = document.createElement('div');
    stateGrid.className = 'grid grid-cols-3 gap-1.5 mb-3';
    for (const state of anim.stateMachine.listStates()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = state;
      btn.className = `px-2 py-1 rounded text-xs font-medium border transition-colors ${
        state === currentState
          ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
      }`;
      btn.addEventListener('click', () => {
        anim.stateMachine.setState(state, true);
        const cfg = anim.stateMachine.getStateConfig(state);
        if (cfg) anim.player.play(cfg.clipName, true);
        this.render(container);
      });
      stateGrid.appendChild(btn);
    }
    container.appendChild(stateGrid);

    // Playback & scrub
    const scrubBox = document.createElement('div');
    scrubBox.className = 'p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2.5';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className =
      'w-full px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100';
    playBtn.textContent = anim.player.isPlaying() ? 'Pause Playback' : 'Resume Playback';
    playBtn.addEventListener('click', () => {
      if (anim.player.isPlaying()) {
        anim.player.pause();
      } else {
        anim.player.resume();
      }
      this.render(container);
    });
    scrubBox.appendChild(playBtn);

    const frameLabel = document.createElement('label');
    frameLabel.className = 'block text-xs text-slate-300';
    frameLabel.textContent = `Scrub Frame (${frameIdx})`;
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = String(Math.max(0, totalFrames - 1));
    range.value = String(frameIdx);
    range.className = 'w-full accent-amber-400 mt-1';
    range.addEventListener('input', () => {
      anim.player.pause();
      anim.player.setFrame(Number(range.value));
      frameLabel.textContent = `Scrub Frame (${range.value})`;
    });
    frameLabel.appendChild(range);
    scrubBox.appendChild(frameLabel);

    const speedLabel = document.createElement('label');
    speedLabel.className = 'block text-xs text-slate-300';
    speedLabel.textContent = `Speed (${anim.player.getSpeedScale().toFixed(2)}x)`;
    const speedRange = document.createElement('input');
    speedRange.type = 'range';
    speedRange.min = '0.2';
    speedRange.max = '2.5';
    speedRange.step = '0.05';
    speedRange.value = String(anim.player.getSpeedScale());
    speedRange.className = 'w-full accent-amber-400 mt-1';
    speedRange.addEventListener('input', () => {
      const s = Number(speedRange.value);
      anim.player.setSpeedScale(s);
      speedLabel.textContent = `Speed (${s.toFixed(2)}x)`;
    });
    speedLabel.appendChild(speedRange);
    scrubBox.appendChild(speedLabel);

    container.appendChild(scrubBox);
  }
}
