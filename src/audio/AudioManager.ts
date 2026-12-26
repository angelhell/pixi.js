import { Howl, Howler } from 'howler';
import { EngineEventMap, EventBus } from '../core/EventBus';

export type AudioChannel = 'bgm' | 'ambient' | 'sfx';

export interface SoundRegistration {
  id: string;
  src?: string[];
  channel: AudioChannel;
  volume?: number;
  loop?: boolean;
}

export class AudioManager {
  private sounds = new Map<string, { reg: SoundRegistration; howl: Howl | null }>();
  private channelVolumes: Record<AudioChannel, number> = {
    bgm: 0.65,
    ambient: 0.55,
    sfx: 0.8,
  };
  private masterVolume = 0.85;
  private muted = false;

  // Web Audio API synthesizer fallback for offline/procedural demo soundscapes
  private audioCtx: AudioContext | null = null;
  private ambientNodes: { osc1: OscillatorNode; osc2: OscillatorNode; gain: GainNode } | null = null;

  constructor(private readonly events?: EventBus<EngineEventMap>) {}

  registerSound(reg: SoundRegistration): void {
    let howl: Howl | null = null;
    if (reg.src && reg.src.length > 0 && typeof window !== 'undefined') {
      howl = new Howl({
        src: reg.src,
        loop: reg.loop ?? false,
        volume: this.computeVolume(reg.channel, reg.volume ?? 1),
      });
    }
    this.sounds.set(reg.id, { reg, howl });
  }

  play(id: string): void {
    if (!id || id === 'none') return;
    const entry = this.sounds.get(id);
    if (entry?.howl) {
      entry.howl.volume(this.computeVolume(entry.reg.channel, entry.reg.volume ?? 1));
      entry.howl.play();
      return;
    }

    if (this.muted || typeof window === 'undefined') return;
    this.playProceduralEffect(id);
  }

  stop(id: string): void {
    const entry = this.sounds.get(id);
    if (entry?.howl) {
      entry.howl.stop();
    }
    if (id === 'ambient_forest' || id === 'ambient_sanctum') {
      this.stopAmbientSynth();
    }
  }

  crossfadeBgm(fromId: string | null, toId: string, durationMs = 700): void {
    if (fromId) {
      const from = this.sounds.get(fromId);
      if (from?.howl) {
        const currentVol = from.howl.volume();
        from.howl.fade(currentVol, 0, durationMs);
        setTimeout(() => from.howl?.stop(), durationMs);
      }
    }
    const to = this.sounds.get(toId);
    if (to?.howl) {
      const targetVol = this.computeVolume(to.reg.channel, to.reg.volume ?? 1);
      to.howl.volume(0);
      to.howl.play();
      to.howl.fade(0, targetVol, durationMs);
    }
  }

  setChannelVolume(channel: AudioChannel, value: number): void {
    this.channelVolumes[channel] = Math.min(1, Math.max(0, value));
    this.syncVolumes();
  }

  getChannelVolume(channel: AudioChannel): number {
    return this.channelVolumes[channel];
  }

  setMasterVolume(value: number): void {
    this.masterVolume = Math.min(1, Math.max(0, value));
    if (typeof Howler !== 'undefined') {
      Howler.volume(this.muted ? 0 : this.masterVolume);
    }
    this.syncVolumes();
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (typeof Howler !== 'undefined') {
      Howler.mute(muted);
    }
    this.syncVolumes();
    this.events?.emit('audio:mute-changed', { muted });
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private computeVolume(channel: AudioChannel, base = 1): number {
    if (this.muted) return 0;
    return base * this.channelVolumes[channel] * this.masterVolume;
  }

  private syncVolumes(): void {
    for (const { reg, howl } of this.sounds.values()) {
      if (howl) {
        howl.volume(this.computeVolume(reg.channel, reg.volume ?? 1));
      }
    }
    if (this.ambientNodes && this.audioCtx) {
      const target = this.computeVolume('ambient', 0.04);
      this.ambientNodes.gain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.1);
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!this.audioCtx) {
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private playProceduralEffect(id: string): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    if (id === 'ambient_forest' || id === 'ambient_sanctum') {
      this.startAmbientSynth(ctx, id === 'ambient_sanctum' ? 146.83 : 110);
      return;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const vol = this.computeVolume('sfx', 0.12);

    if (id === 'interact' || id === 'shrine_activate') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.18);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (id === 'dialogue_blip') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(460, now);
      osc.frequency.exponentialRampToValueAtTime(590, now + 0.055);
      gain.gain.setValueAtTime(vol * 0.75, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (id === 'dialogue_warm') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(392, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.14);
      gain.gain.setValueAtTime(vol * 0.8, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (id === 'dialogue_chime') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.16);
      gain.gain.setValueAtTime(vol * 0.85, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (id === 'dialogue_warn') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(146.83, now + 0.18);
      gain.gain.setValueAtTime(vol * 0.55, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (id === 'dialogue_magic') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.2);
      gain.gain.setValueAtTime(vol * 0.85, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.31);
    } else if (id === 'dialogue_select') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.07);
      gain.gain.setValueAtTime(vol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (id === 'sword_swing') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.1);
      gain.gain.setValueAtTime(vol * 0.8, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (id === 'hit_enemy') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.11);
      gain.gain.setValueAtTime(vol * 0.78, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (id === 'hit_player') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.16);
      gain.gain.setValueAtTime(vol * 0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (id === 'potion_heal') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.24);
      gain.gain.setValueAtTime(vol * 0.85, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.31);
    } else if (id === 'enemy_defeat') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(293.66, now);
      osc.frequency.exponentialRampToValueAtTime(98, now + 0.28);
      gain.gain.setValueAtTime(vol * 0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.31);
    } else if (id === 'dash') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.14);
      gain.gain.setValueAtTime(vol * 0.9, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.05);
      gain.gain.setValueAtTime(vol * 0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  }

  private startAmbientSynth(ctx: AudioContext, baseFreq: number): void {
    this.stopAmbientSynth();
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.value = baseFreq;
    osc2.frequency.value = baseFreq * 1.5;

    filter.type = 'lowpass';
    filter.frequency.value = 340;

    gain.gain.value = this.computeVolume('ambient', 0.04);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start();
    osc2.start();
    this.ambientNodes = { osc1, osc2, gain };
  }

  private stopAmbientSynth(): void {
    if (!this.ambientNodes) return;
    try {
      this.ambientNodes.osc1.stop();
      this.ambientNodes.osc2.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    this.ambientNodes = null;
  }

  destroy(): void {
    this.stopAmbientSynth();
    for (const { howl } of this.sounds.values()) {
      howl?.unload();
    }
    this.sounds.clear();
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
