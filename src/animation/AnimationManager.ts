import gsap from 'gsap';

export class AnimationManager {
  private timelines = new Map<string, gsap.core.Timeline>();

  createTimeline(id: string, vars?: gsap.TimelineVars): gsap.core.Timeline {
    this.killTimeline(id);
    const tl = gsap.timeline(vars);
    this.timelines.set(id, tl);
    return tl;
  }

  getTimeline(id: string): gsap.core.Timeline | undefined {
    return this.timelines.get(id);
  }

  killTimeline(id: string): void {
    const tl = this.timelines.get(id);
    if (tl) {
      tl.kill();
      this.timelines.delete(id);
    }
  }

  tween(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
    return gsap.to(target, vars);
  }

  pulseScale(target: { x: number; y: number }, scalePeak = 1.15, duration = 0.25): gsap.core.Tween {
    return gsap.fromTo(
      target,
      { x: 1, y: 1 },
      { x: scalePeak, y: scalePeak, duration: duration * 0.5, yoyo: true, repeat: 1, ease: 'power2.out' }
    );
  }

  pauseAll(): void {
    for (const tl of this.timelines.values()) {
      tl.pause();
    }
  }

  resumeAll(): void {
    for (const tl of this.timelines.values()) {
      tl.resume();
    }
  }

  clear(): void {
    for (const tl of this.timelines.values()) {
      tl.kill();
    }
    this.timelines.clear();
  }
}
