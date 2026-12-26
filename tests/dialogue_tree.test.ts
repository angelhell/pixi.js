import { describe, expect, it } from 'vitest';
import { AudioManager } from '../src/audio/AudioManager';
import { EngineEventMap, EventBus } from '../src/core/EventBus';
import { autoLayoutDialogueTree, computeDialogueEdgePath } from '../src/editor/DialogueTreeEditor';
import { ParticleSystem } from '../src/effects/Particles/ParticleSystem';
import { Entity } from '../src/entities/Entity';
import { EntityManager } from '../src/entities/EntityManager';
import {
  buildDialogueTreeFromLines,
  createDoor,
  createMovement,
  createNpcAgent,
  createTransform,
  DialogueSfxId,
  DoorComponent,
  NpcAgentComponent,
  NpcDialogueTree,
} from '../src/entities/components';
import { ActiveDialogueRequest, NpcBehaviorSystem } from '../src/entities/systems/NpcBehaviorSystem';
import { InputManager } from '../src/input/InputManager';
import {
  advancePortraitBlink,
  advanceTypewriter,
  completeTypewriter,
  createPortraitBlinkState,
  createTypewriterState,
  getEmotionDisplayLabel,
  renderNpcPortraitSvg,
} from '../src/runtime/DialogueAnimation';
import { DialogueHUD } from '../src/runtime/DialogueHUD';
import { CoordinateSystem } from '../src/world/CoordinateSystem';
import { hydrateEntity, serializeEntity } from '../src/world/SceneSerializer';

describe('Node-Based Visual Dialogue Tree & SFX', () => {
  it('converts linear dialogueLines into a linked dialogueTree when no tree is explicitly supplied', () => {
    const tree = buildDialogueTreeFromLines(
      [
        { id: 'l1', speaker: 'Lyra', text: 'First line.' },
        { id: 'l2', speaker: 'Lyra', text: 'Second line.' },
      ],
      'Elder Lyra'
    );
    expect(tree.rootNodeId).toBe('l1');
    expect(tree.nodes).toHaveLength(2);
    expect(tree.nodes[0]?.nextNodeId).toBe('l2');
    expect(tree.nodes[0]?.sfx).toBe('dialogue_warm');
    expect(tree.nodes[1]?.nextNodeId).toBeNull();
    expect(tree.nodes[1]?.sfx).toBe('dialogue_blip');
  });

  it('auto-layouts branching nodes into hierarchical levels and builds cubic SVG paths', () => {
    const tree: NpcDialogueTree = {
      rootNodeId: 'n_root',
      nodes: [
        {
          id: 'n_root',
          speaker: 'Lyra',
          text: 'Choose your path',
          x: 0,
          y: 0,
          sfx: 'dialogue_warm',
          nextNodeId: null,
          choices: [
            { id: 'c1', label: 'Left', targetNodeId: 'n_left', sfx: 'dialogue_chime', action: 'none' },
            { id: 'c2', label: 'Right', targetNodeId: 'n_right', sfx: 'dialogue_warn', action: 'none' },
          ],
        },
        {
          id: 'n_left',
          speaker: 'Lyra',
          text: 'Left branch',
          x: 0,
          y: 0,
          sfx: 'dialogue_chime',
          nextNodeId: 'n_end',
          choices: [],
        },
        {
          id: 'n_right',
          speaker: 'Lyra',
          text: 'Right branch',
          x: 0,
          y: 0,
          sfx: 'dialogue_warn',
          nextNodeId: 'n_end',
          choices: [],
        },
        {
          id: 'n_end',
          speaker: 'Lyra',
          text: 'Farewell',
          x: 0,
          y: 0,
          sfx: 'dialogue_magic',
          nextNodeId: null,
          choices: [],
        },
      ],
    };

    autoLayoutDialogueTree(tree);
    const root = tree.nodes.find((n) => n.id === 'n_root')!;
    const left = tree.nodes.find((n) => n.id === 'n_left')!;
    const right = tree.nodes.find((n) => n.id === 'n_right')!;
    const end = tree.nodes.find((n) => n.id === 'n_end')!;

    expect(root.y).toBeLessThan(left.y);
    expect(left.y).toBe(right.y);
    expect(left.x).toBeLessThan(right.x);
    expect(end.y).toBeGreaterThan(left.y);

    const path = computeDialogueEdgePath(root.x + 40, root.y + 60, left.x + 59, left.y);
    expect(path.startsWith('M ')).toBe(true);
    expect(path).toContain(' C ');
  });

  it('round-trips branching dialogueTree choices, positions, actions, and SFX through SceneSerializer', () => {
    const ent = new Entity(12, 'ElderLyra', 'npc');
    ent.addComponent(createTransform(640, 480));
    ent.addComponent(
      createNpcAgent({
        agentId: 'elder_lyra',
        displayName: 'Elder Lyra',
        dialogueTree: {
          rootNodeId: 'root',
          nodes: [
            {
              id: 'root',
              speaker: 'Elder Lyra',
              text: 'Open the north gate?',
              x: 110,
              y: 16,
              sfx: 'dialogue_warm',
              emotion: 'warm',
              typewriterSpeed: 36,
              nextNodeId: null,
              choices: [
                {
                  id: 'c_open',
                  label: 'Yes, open it',
                  targetNodeId: 'opened',
                  sfx: 'dialogue_magic',
                  action: 'open_door',
                },
                {
                  id: 'c_bye',
                  label: 'Not yet',
                  targetNodeId: null,
                  sfx: 'dialogue_select',
                  action: 'none',
                },
              ],
            },
            {
              id: 'opened',
              speaker: 'Elder Lyra',
              text: 'The gate is raised.',
              x: 40,
              y: 112,
              sfx: 'shrine_activate',
              emotion: 'mystic',
              typewriterSpeed: 60,
              nextNodeId: null,
              choices: [],
            },
          ],
        },
      })
    );

    const serialized = serializeEntity(ent);
    expect(serialized.npcAgent?.dialogueTree?.rootNodeId).toBe('root');
    expect(serialized.npcAgent?.dialogueTree?.nodes[0]?.emotion).toBe('warm');
    expect(serialized.npcAgent?.dialogueTree?.nodes[0]?.typewriterSpeed).toBe(36);
    expect(serialized.npcAgent?.dialogueTree?.nodes[0]?.choices).toHaveLength(2);
    expect(serialized.npcAgent?.dialogueTree?.nodes[0]?.choices[0]?.action).toBe('open_door');
    expect(serialized.npcAgent?.dialogueTree?.nodes[0]?.choices[0]?.sfx).toBe('dialogue_magic');

    const bus = new EventBus<EngineEventMap>();
    const manager = new EntityManager(bus);
    const hydrated = hydrateEntity(serialized, manager);
    const restored = hydrated.getComponent<NpcAgentComponent>('npcAgent')!;

    expect(restored.dialogueTree.rootNodeId).toBe('root');
    expect(restored.dialogueTree.nodes).toHaveLength(2);
    expect(restored.dialogueTree.nodes[0]?.x).toBe(110);
    expect(restored.dialogueTree.nodes[0]?.sfx).toBe('dialogue_warm');
    expect(restored.dialogueTree.nodes[0]?.emotion).toBe('warm');
    expect(restored.dialogueTree.nodes[0]?.typewriterSpeed).toBe(36);
    expect(restored.dialogueTree.nodes[0]?.choices[0]?.targetNodeId).toBe('opened');
    expect(restored.dialogueTree.nodes[1]?.sfx).toBe('shrine_activate');
    expect(restored.dialogueTree.nodes[1]?.emotion).toBe('mystic');
    expect(restored.dialogueTree.nodes[1]?.typewriterSpeed).toBe(60);
  });

  it('traverses branching dialogue choices in Play Mode, fires sound effects, and triggers door actions', () => {
    const bus = new EventBus<EngineEventMap>();
    const manager = new EntityManager(bus);
    const coords = new CoordinateSystem({ mode: 'topdown-25d' });
    let interactPressed = true;
    const input = {
      wasActionJustPressed: (action: string) => {
        if (action === 'interact' && interactPressed) {
          interactPressed = false;
          return true;
        }
        return false;
      },
    } as unknown as InputManager;

    const playedSfx: DialogueSfxId[] = [];
    const audio = new AudioManager(bus);
    const origPlay = audio.play.bind(audio);
    audio.play = (id: string) => {
      playedSfx.push(id as DialogueSfxId);
      origPlay(id);
    };
    const particles = { emitBurst: () => {} } as unknown as ParticleSystem;

    const player = manager.createEntity('Wanderer', 'player');
    player.addComponent(createTransform(100, 100));
    player.addComponent(createMovement({ isPlayerControlled: true }));

    const gate = manager.createEntity('NorthGate', 'door');
    gate.addComponent(createTransform(220, 100));
    gate.addComponent(createDoor({ doorId: 'north_gate', open: false, locked: true }));

    const npc = manager.createEntity('Guide', 'npc');
    npc.addComponent(createTransform(112, 100));
    npc.addComponent(
      createNpcAgent({
        agentId: 'guide_1',
        displayName: 'Guide',
        role: 'quest_giver',
        behavior: 'idle',
        interactRadius: 90,
        interactTargetEntityId: gate.id,
        dialogueTree: {
          rootNodeId: 'n1',
          nodes: [
            {
              id: 'n1',
              speaker: 'Guide',
              text: 'Shall I open the North Gate?',
              x: 80,
              y: 16,
              sfx: 'dialogue_warm',
              nextNodeId: null,
              choices: [
                {
                  id: 'ch_yes',
                  label: 'Raise the Gate',
                  targetNodeId: 'n2',
                  sfx: 'dialogue_chime',
                  action: 'open_door',
                },
                {
                  id: 'ch_no',
                  label: 'Leave it closed',
                  targetNodeId: null,
                  sfx: 'dialogue_blip',
                  action: 'none',
                },
              ],
            },
            {
              id: 'n2',
              speaker: 'Guide',
              text: 'The gate stands open.',
              x: 80,
              y: 112,
              sfx: 'dialogue_magic',
              nextNodeId: null,
              choices: [],
            },
          ],
        },
      })
    );

    const hud = new DialogueHUD();
    let openedReq: ActiveDialogueRequest | null = null;
    const questEvents: string[] = [];

    const sys = new NpcBehaviorSystem(
      manager,
      input,
      coords,
      audio,
      particles,
      undefined,
      100,
      (req) => {
        openedReq = req;
        hud.open(req);
      },
      undefined,
      (ev) => questEvents.push(`${ev.type}:${ev.targetName}`),
      () => hud.isOpen()
    );

    sys.update(0.016, true);
    expect(openedReq).not.toBeNull();
    expect(hud.isOpen()).toBe(true);
    expect(hud.getCurrentNode()?.id).toBe('n1');
    expect(playedSfx).toContain('dialogue_warm');

    // Linear advance must not auto-skip branching choices
    expect(hud.advance()).toBe(true);
    expect(hud.getCurrentNode()?.id).toBe('n1');

    // Select Choice 0 ("Raise the Gate") -> plays SFX, opens door, moves to n2
    expect(hud.selectChoice(0)).toBe(true);
    expect(hud.getCurrentNode()?.id).toBe('n2');
    expect(playedSfx).toContain('dialogue_chime');
    expect(playedSfx).toContain('dialogue_magic');
    expect(gate.getComponent<DoorComponent>('door')?.open).toBe(true);
    expect(questEvents).toContain('door_open:NorthGate');

    // First advance while typing completes text reveal without closing
    expect(hud.isTyping()).toBe(true);
    expect(hud.advance()).toBe(true);
    expect(hud.isTyping()).toBe(false);
    expect(hud.getVisibleText()).toBe('The gate stands open.');

    // Second advance on completed terminal node n2 -> closes DialogueHUD
    expect(hud.advance()).toBe(false);
    expect(hud.isOpen()).toBe(false);
  });

  it('reveals text incrementally via typewriter state and completes cleanly', () => {
    const tw = createTypewriterState('Hello traveler!', 40, false);
    expect(tw.completed).toBe(false);
    expect(tw.visibleCount).toBe(0);

    const step1 = advanceTypewriter(tw, 0.1); // ~4 chars
    expect(step1.changed).toBe(true);
    expect(step1.visibleText).toBe('Hell');
    expect(step1.completedNow).toBe(false);

    const step2 = advanceTypewriter(tw, 0.1); // ~8 chars
    expect(step2.visibleText.length).toBeGreaterThanOrEqual(7);
    expect(tw.completed).toBe(false);

    const full = completeTypewriter(tw);
    expect(full).toBe('Hello traveler!');
    expect(tw.completed).toBe(true);
  });

  it('animates periodic eyelid blinking and double-blinks on portrait state', () => {
    const blink = createPortraitBlinkState(0.5);
    blink.doubleBlinkPending = true;
    expect(blink.blinking).toBe(false);
    expect(blink.eyeScaleY).toBe(1);

    let sawBlink = false;
    let minEyeScaleY = 1;
    // Step at ~60fps (0.016s) across blink and follow-up double blink
    for (let i = 0; i < 70; i++) {
      advancePortraitBlink(blink, 0.016, 2.5);
      if (blink.blinking) {
        sawBlink = true;
        minEyeScaleY = Math.min(minEyeScaleY, blink.eyeScaleY);
      }
    }
    expect(sawBlink).toBe(true);
    expect(minEyeScaleY).toBeLessThan(0.25);
    expect(blink.doubleBlinkPending).toBe(false);
    expect(blink.blinking).toBe(false);
    expect(blink.eyeScaleY).toBe(1);
  });

  it('renders emotion-specific SVG portraits and advances HUD typewriter + blink loop', () => {
    expect(getEmotionDisplayLabel('mystic')).toBe('Mystic');
    const warmSvg = renderNpcPortraitSvg({
      role: 'quest_giver',
      emotion: 'warm',
      accentColor: 0x34d399,
      eyeScaleY: 1,
      isSpeaking: true,
      blinking: false,
    });
    const concernedBlinkSvg = renderNpcPortraitSvg({
      role: 'quest_giver',
      emotion: 'concerned',
      accentColor: 0x34d399,
      eyeScaleY: 0.1,
      isSpeaking: false,
      blinking: true,
    });

    expect(warmSvg).toContain('<svg');
    expect(warmSvg).not.toBe(concernedBlinkSvg);
    expect(concernedBlinkSvg).toContain('<line'); // closed eyelid line when blinking

    const hud = new DialogueHUD();
    hud.open({
      entityId: 9,
      entityName: 'ElderLyra',
      speaker: 'Elder Lyra',
      role: 'quest_giver',
      accentColor: 0x34d399,
      lines: [],
      tree: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speaker: 'Elder Lyra',
            text: 'Welcome back to Sanctum Ridge.',
            x: 80,
            y: 16,
            sfx: 'dialogue_warm',
            emotion: 'warm',
            typewriterSpeed: 30,
            nextNodeId: null,
            choices: [],
          },
        ],
      },
    });

    expect(hud.isTyping()).toBe(true);
    expect(hud.getVisibleText()).toBe('');

    for (let i = 0; i < 4; i++) {
      hud.update(0.1);
    }
    expect(hud.getVisibleText().length).toBeGreaterThanOrEqual(10);
    expect(hud.isTyping()).toBe(true);

    // Advance past initial 0.9s blink delay so blink triggers inside HUD update loop
    let sawBlink = false;
    for (let i = 0; i < 12; i++) {
      hud.update(0.06);
      if (hud.isBlinking()) sawBlink = true;
    }
    expect(sawBlink).toBe(true);
  });
});
