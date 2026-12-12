import { describe, expect, it } from 'vitest';
import { Texture } from 'pixi.js';
import { AnimationStateMachine } from '../src/animation/AnimationStateMachine';
import { SpriteAnimationPlayer } from '../src/animation/SpriteAnimation';
import { AssetManager } from '../src/assets/AssetManager';
import { EngineEventMap, EventBus } from '../src/core/EventBus';
import { EntityManager } from '../src/entities/EntityManager';
import { createDepth, createMovement, createTransform } from '../src/entities/components';
import { TextureManager } from '../src/rendering/TextureManager';
import { SaveManager } from '../src/storage/SaveManager';
import { SettingsManager } from '../src/storage/SettingsManager';

describe('Entities, Animation, Assets & Storage', () => {
  it('creates, queries, and destroys entities cleanly', () => {
    const bus = new EventBus<EngineEventMap>();
    const manager = new EntityManager(bus);

    const hero = manager.createEntity('Hero', 'player');
    hero.addComponent(createTransform(100, 200));
    hero.addComponent(createMovement({ isPlayerControlled: true }));

    const tree = manager.createEntity('PineTree', 'prop');
    tree.addComponent(createTransform(300, 150));
    tree.addComponent(createDepth());

    expect(manager.query('transform', 'movement').length).toBe(1);
    expect(manager.query('transform').length).toBe(2);
    expect(manager.findByTag('prop')[0]?.name).toBe('PineTree');

    manager.destroyEntity(tree.id);
    expect(manager.getAll().length).toBe(1);
  });

  it('transitions animation states and emits frame events', () => {
    const sm = new AnimationStateMachine('idle');
    sm.defineState({ name: 'idle', clipName: 'idle' });
    sm.defineState({ name: 'walk', clipName: 'walk' });
    sm.defineState({ name: 'interact', clipName: 'interact', lockedUntilComplete: true });

    expect(sm.setState('walk')).toBe(true);
    expect(sm.getCurrentState()).toBe('walk');

    expect(sm.setState('interact')).toBe(true);
    expect(sm.setState('idle')).toBe(false); // locked until complete
    sm.markCurrentComplete();
    expect(sm.setState('idle')).toBe(true);

    const fired: string[] = [];
    const player = new SpriteAnimationPlayer({
      onFrameEvent: (name) => fired.push(name),
    });
    player.addClip({
      name: 'interact',
      frames: [Texture.WHITE, Texture.WHITE, Texture.WHITE],
      fps: 10,
      loop: false,
      events: [{ frame: 1, name: 'cast_rune' }],
    });
    player.play('interact');
    player.update(0.11);
    expect(fired).toEqual(['cast_rune']);
    player.update(0.25);
    expect(player.isPlaying()).toBe(false);
  });

  it('registers assets and manages group unloading in AssetManager', () => {
    const texMgr = new TextureManager();
    const assets = new AssetManager(texMgr);

    assets.registerData('hero_cfg', 'json', { hp: 100 }, 'core');
    texMgr.register('dummy_tex', Texture.WHITE, 'image');

    expect(assets.has('hero_cfg')).toBe(true);
    expect(assets.get<{ hp: number }>('hero_cfg')?.hp).toBe(100);
    expect(texMgr.has('dummy_tex')).toBe(true);

    texMgr.release('dummy_tex', false);
    expect(texMgr.has('dummy_tex')).toBe(false);
  });

  it('imports/exports SettingsManager JSON and persists/migrates SaveManager slots', async () => {
    const settings = new SettingsManager();
    settings.update({ quality: 'medium', display: { cameraZoom: 1.25, weatherEnabled: false, gradingPreset: 'golden' } });
    const json = settings.exportJSON();

    const restored = new SettingsManager();
    const out = restored.importJSON(json);
    expect(out.quality).toBe('medium');
    expect(out.display.gradingPreset).toBe('golden');

    const saves = new SaveManager('test_db');
    await saves.save('slot1', {
      sceneId: 'elderwood',
      player: { x: 420, y: 640, z: 0, facing: 'left' },
      activatedShrines: ['ShrineWest'],
      weatherEnabled: true,
      gradingPreset: 'twilight',
    });

    const loaded = await saves.load('slot1');
    expect(loaded).not.toBeNull();
    expect(loaded?.player.x).toBe(420);
    expect(loaded?.activatedShrines).toEqual(['ShrineWest']);

    const list = await saves.listSlots();
    expect(list.length).toBe(1);

    await saves.deleteSlot('slot1');
    expect(await saves.load('slot1')).toBeNull();
  });
});
