import { describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/core/Engine';
import { EngineLoop } from '../src/core/EngineLoop';
import { EngineEventMap, EventBus } from '../src/core/EventBus';
import { SystemRegistry } from '../src/core/SystemRegistry';

describe('Core Engine, Loop & EventBus', () => {
  it('runs EventBus on/once/off/emit accurately', () => {
    const bus = new EventBus<EngineEventMap>();
    const hits: number[] = [];
    const unsub = bus.on('engine:init', (p) => hits.push(p.timestamp));
    bus.once('engine:init', (p) => hits.push(p.timestamp + 1));

    bus.emit('engine:init', { timestamp: 100 });
    expect(hits).toEqual([100, 101]);
    expect(bus.listenerCount('engine:init')).toBe(1);

    bus.emit('engine:init', { timestamp: 200 });
    expect(hits).toEqual([100, 101, 200]);

    unsub();
    expect(bus.listenerCount('engine:init')).toBe(0);
  });

  it('orders systems by priority and executes init/update/destroy', async () => {
    const order: string[] = [];
    const registry = new SystemRegistry();

    registry.register(
      {
        name: 'late',
        init: () => {
          order.push('init:late');
        },
        update: () => {
          order.push('update:late');
        },
        destroy: () => {
          order.push('destroy:late');
        },
      },
      50
    );
    registry.register(
      {
        name: 'early',
        init: () => {
          order.push('init:early');
        },
        update: () => {
          order.push('update:early');
        },
        destroy: () => {
          order.push('destroy:early');
        },
      },
      10
    );

    await registry.initAll();
    registry.updateAll(0.016, 0.016);
    registry.destroyAll();

    expect(order).toEqual([
      'init:early',
      'init:late',
      'update:early',
      'update:late',
      'destroy:late',
      'destroy:early',
    ]);
  });

  it('steps deterministic fixed updates separately from variable render steps', () => {
    const fixedSteps: number[] = [];
    const updates: number[] = [];
    const renders: number[] = [];

    const loop = new EngineLoop(
      {
        onFixedUpdate: (dt) => fixedSteps.push(dt),
        onUpdate: (dt) => updates.push(dt),
        onRender: (alpha) => renders.push(alpha),
      },
      1 / 60,
      0.1
    );

    loop.step(0.05); // 50ms -> 3 fixed ticks of ~16.67ms
    expect(fixedSteps.length).toBe(3);
    expect(updates.length).toBe(1);
    expect(renders.length).toBe(1);
    expect(renders[0]).toBeGreaterThanOrEqual(0);
    expect(renders[0]).toBeLessThan(1);
  });

  it('manages Engine lifecycle init -> start -> pause -> resume -> stop -> restart', async () => {
    const engine = new Engine({ width: 800, height: 600, enableDevTools: false });
    const initSpy = vi.fn();
    engine.registerSystem({ name: 'test', init: initSpy });

    expect(engine.getState()).toBe('uninitialized');
    await engine.init();
    expect(engine.getState()).toBe('ready');
    expect(initSpy).toHaveBeenCalledTimes(1);

    engine.start();
    expect(engine.getState()).toBe('running');

    engine.pause();
    expect(engine.getState()).toBe('paused');

    engine.resume();
    expect(engine.getState()).toBe('running');

    engine.stop();
    expect(engine.getState()).toBe('stopped');

    await engine.restart(() => {
      engine.registerSystem({ name: 'test2', init: initSpy });
    });
    expect(engine.getState()).toBe('running');
    expect(initSpy).toHaveBeenCalledTimes(2);

    engine.shutdown();
    expect(engine.getState()).toBe('uninitialized');
  });
});
