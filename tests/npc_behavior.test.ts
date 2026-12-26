import { describe, expect, it } from 'vitest';
import { AudioManager } from '../src/audio/AudioManager';
import { EngineEventMap, EventBus } from '../src/core/EventBus';
import { ParticleSystem } from '../src/effects/Particles/ParticleSystem';
import { Entity } from '../src/entities/Entity';
import { EntityManager } from '../src/entities/EntityManager';
import {
  createDoor,
  createMovement,
  createNpcAgent,
  createTransform,
  DoorComponent,
  NpcAgentComponent,
} from '../src/entities/components';
import {
  advanceRouteIndex,
  evaluateBehaviorTree,
  evaluateNpcAiState,
  NpcBehaviorSystem,
  stepTowards,
} from '../src/entities/systems/NpcBehaviorSystem';
import { InputManager } from '../src/input/InputManager';
import { QuestSystem } from '../src/runtime/QuestSystem';
import { CoordinateSystem } from '../src/world/CoordinateSystem';
import { hydrateEntity, serializeEntity } from '../src/world/SceneSerializer';

describe('NPC & AI Behavior Tree, Routes & Triggers', () => {
  it('advances patrol routes correctly across loop, pingpong, and once modes', () => {
    expect(advanceRouteIndex(0, 1, 'once', 1)).toEqual({
      nextIndex: 0,
      nextDir: 1,
      finished: true,
    });
    expect(advanceRouteIndex(0, 1, 'loop', 1)).toEqual({
      nextIndex: 0,
      nextDir: 1,
      finished: false,
    });

    expect(advanceRouteIndex(0, 3, 'loop', 1)).toEqual({
      nextIndex: 1,
      nextDir: 1,
      finished: false,
    });
    expect(advanceRouteIndex(2, 3, 'loop', 1)).toEqual({
      nextIndex: 0,
      nextDir: 1,
      finished: false,
    });

    expect(advanceRouteIndex(2, 3, 'pingpong', 1)).toEqual({
      nextIndex: 1,
      nextDir: -1,
      finished: false,
    });
    expect(advanceRouteIndex(0, 3, 'pingpong', -1)).toEqual({
      nextIndex: 1,
      nextDir: 1,
      finished: false,
    });

    expect(advanceRouteIndex(1, 3, 'once', 1)).toEqual({
      nextIndex: 2,
      nextDir: 1,
      finished: false,
    });
    expect(advanceRouteIndex(2, 3, 'once', 1)).toEqual({
      nextIndex: 2,
      nextDir: 1,
      finished: true,
    });
  });

  it('evaluates AI state transitions and selector/sequence behavior trees accurately', () => {
    expect(
      evaluateNpcAiState({
        role: 'enemy',
        behavior: 'patrol',
        distanceToPlayer: 32,
        aggroRadius: 180,
        attackRadius: 40,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toBe('alert');

    const treeNodes = [
      { id: 'n1', label: 'Intercept', enabled: true, condition: 'player_in_attack' as const, action: 'alert' as const },
      { id: 'n2', label: 'Chase', enabled: true, condition: 'player_in_aggro' as const, action: 'chase' as const },
      { id: 'n3', label: 'Patrol', enabled: true, condition: 'has_waypoints' as const, action: 'patrol' as const },
      { id: 'n4', label: 'Idle', enabled: true, condition: 'always' as const, action: 'idle' as const },
    ];

    // Selector picks alert when in attack range
    expect(
      evaluateBehaviorTree('selector', treeNodes, {
        distanceToPlayer: 28,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toEqual({ state: 'alert', activeNodeId: 'n1' });

    // Selector picks chase when inside aggro but outside attack
    expect(
      evaluateBehaviorTree('selector', treeNodes, {
        distanceToPlayer: 120,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toEqual({ state: 'chase', activeNodeId: 'n2' });

    // Selector falls back to wait when patrol node runs during wait timer
    expect(
      evaluateBehaviorTree('selector', treeNodes, {
        distanceToPlayer: 300,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: true,
      })
    ).toEqual({ state: 'wait', activeNodeId: 'n3' });

    // Disabled node is skipped
    const disabledAlert = treeNodes.map((n) => (n.id === 'n1' ? { ...n, enabled: false } : n));
    expect(
      evaluateBehaviorTree('selector', disabledAlert, {
        distanceToPlayer: 28,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toEqual({ state: 'chase', activeNodeId: 'n2' });

    // Sequence requires all enabled nodes' conditions to pass
    const seqNodes = [
      { id: 's1', label: 'Check Aggro', enabled: true, condition: 'player_in_aggro' as const, action: 'idle' as const },
      { id: 's2', label: 'Check Route', enabled: true, condition: 'has_waypoints' as const, action: 'return_home' as const },
    ];
    expect(
      evaluateBehaviorTree('sequence', seqNodes, {
        distanceToPlayer: 90,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toEqual({ state: 'return_home', activeNodeId: 's2' });

    expect(
      evaluateBehaviorTree('sequence', seqNodes, {
        distanceToPlayer: 240,
        aggroRadius: 180,
        attackRadius: 40,
        interactRadius: 80,
        hasWaypoints: true,
        isWaiting: false,
      })
    ).toEqual({ state: 'idle', activeNodeId: null });
  });

  it('steps smoothly toward target coordinates and clamps on arrival', () => {
    const mid = stepTowards(0, 0, 100, 0, 25);
    expect(mid.x).toBeCloseTo(25);
    expect(mid.y).toBeCloseTo(0);
    expect(mid.arrived).toBe(false);

    const end = stepTowards(90, 0, 100, 0, 25);
    expect(end.x).toBe(100);
    expect(end.y).toBe(0);
    expect(end.arrived).toBe(true);
  });

  it('round-trips npcAgent behavior tree, custom trigger fields, and waypoints cleanly through JSON serialization', () => {
    const entity = new Entity(42, 'ElderLyra', 'npc');
    entity.addComponent(createTransform(896, 768));
    const npc = createNpcAgent({
      agentId: 'elder_lyra',
      displayName: 'Elder Lyra',
      role: 'quest_giver',
      behavior: 'patrol',
      moveSpeed: 72,
      aggroRadius: 120,
      attackRadius: 36,
      interactRadius: 112,
      routeMode: 'pingpong',
      treeRootType: 'selector',
      behaviorTree: [
        { id: 'bt_1', label: 'Patrol Plaza', enabled: true, condition: 'has_waypoints', action: 'patrol' },
        { id: 'bt_2', label: 'Stand Idle', enabled: true, condition: 'always', action: 'idle' },
      ],
      waypoints: [
        { x: 896, y: 768, waitTime: 2 },
        { x: 832, y: 672, waitTime: 1.5 },
      ],
      dialoguePrompt: 'Talk to Elder Lyra [E]',
      dialogueLines: [
        { id: 'l1', speaker: 'Elder Lyra', text: 'Welcome, wanderer.' },
        { id: 'l2', speaker: 'Elder Lyra', text: 'Beware the Warden.' },
      ],
      onInteractAction: 'dialogue_and_open_door',
      interactTargetEntityId: 77,
      interactItemId: 'sanctum_sigil',
      interactItemName: 'Sanctum Sigil',
      interactOnce: true,
      accentColor: 0x38bdf8,
    });
    npc.aiState = 'wait';
    npc.activeTreeNodeId = 'bt_1';
    npc.currentWaypointIdx = 1;
    npc.waitTimer = 1.25;
    npc.alertCooldown = 0.8;
    npc.interactTriggered = true;
    entity.addComponent(npc);

    const serialized = serializeEntity(entity);
    expect(serialized.npcAgent).toBeDefined();
    expect(serialized.npcAgent?.treeRootType).toBe('selector');
    expect(serialized.npcAgent?.behaviorTree).toHaveLength(2);
    expect(serialized.npcAgent?.onInteractAction).toBe('dialogue_and_open_door');
    expect(serialized.npcAgent?.interactTargetEntityId).toBe(77);
    expect(serialized.npcAgent?.interactOnce).toBe(true);
    expect('aiState' in (serialized.npcAgent ?? {})).toBe(false);
    expect('activeTreeNodeId' in (serialized.npcAgent ?? {})).toBe(false);

    const bus = new EventBus<EngineEventMap>();
    const manager = new EntityManager(bus);
    const hydrated = hydrateEntity(serialized, manager);
    const restored = hydrated.getComponent<NpcAgentComponent>('npcAgent');
    expect(restored).toBeDefined();
    expect(restored?.behaviorTree[0]?.label).toBe('Patrol Plaza');
    expect(restored?.interactTargetEntityId).toBe(77);
    expect(restored?.interactItemId).toBe('sanctum_sigil');
    expect(restored?.interactOnce).toBe(true);
    expect(restored?.aiState).toBe('idle');
    expect(restored?.activeTreeNodeId).toBeNull();
    expect(restored?.interactTriggered).toBe(false);
  });

  it('executes custom NPC interaction triggers (door unlock/open & item grant) in Play Mode', () => {
    const bus = new EventBus<EngineEventMap>();
    const manager = new EntityManager(bus);
    const coords = new CoordinateSystem({ mode: 'topdown-25d' });
    let interactPressed = false;
    const input = {
      wasActionJustPressed: (action: string) => {
        if (action === 'interact' && interactPressed) {
          interactPressed = false;
          return true;
        }
        return false;
      },
    } as unknown as InputManager;
    const audio = new AudioManager(bus);
    const particles = { emitBurst: () => {} } as unknown as ParticleSystem;

    const player = manager.createEntity('Wanderer', 'player');
    player.addComponent(createTransform(100, 100));
    player.addComponent(createMovement({ isPlayerControlled: true }));

    const doorEnt = manager.createEntity('SanctumNorthGate', 'door');
    doorEnt.addComponent(createTransform(220, 100));
    doorEnt.addComponent(createDoor({ doorId: 'gate_1', open: false, locked: true }));

    const gatekeeper = manager.createEntity('Gatekeeper', 'npc');
    gatekeeper.addComponent(createTransform(110, 100));
    gatekeeper.addComponent(
      createNpcAgent({
        agentId: 'gatekeeper',
        displayName: 'Gatekeeper',
        role: 'guard',
        behavior: 'idle',
        interactRadius: 90,
        onInteractAction: 'toggle_door',
        interactTargetEntityId: doorEnt.id,
        interactOnce: true,
      })
    );

    const granted: Array<{ id: string; name: string }> = [];
    const questEvents: string[] = [];
    const sys = new NpcBehaviorSystem(
      manager,
      input,
      coords,
      audio,
      particles,
      undefined,
      100,
      undefined,
      undefined,
      (ev) => questEvents.push(`${ev.type}:${ev.targetName}`),
      () => false,
      (id, name) => {
        granted.push({ id, name });
        return true;
      }
    );

    // Simulate E press
    interactPressed = true;
    sys.update(0.016, true);

    expect(doorEnt.getComponent<DoorComponent>('door')?.open).toBe(true);
    expect(questEvents).toContain('door_open:SanctumNorthGate');
    expect(questEvents).toContain('npc_talk:Gatekeeper');

    // Once flag prevents duplicate firing
    interactPressed = true;
    sys.update(0.016, true);
    expect(sys.getActivePrompt()).toBeNull();

    // Grant item trigger
    const merchant = manager.createEntity('RelicKeeper', 'npc');
    merchant.addComponent(createTransform(105, 100));
    merchant.addComponent(
      createNpcAgent({
        agentId: 'relic_keeper',
        displayName: 'Relic Keeper',
        role: 'merchant',
        behavior: 'idle',
        interactRadius: 90,
        onInteractAction: 'grant_item',
        interactItemId: 'sun_key',
        interactItemName: 'Sun Key',
      })
    );
    interactPressed = true;
    sys.update(0.016, true);
    expect(granted).toEqual([{ id: 'sun_key', name: 'Sun Key' }]);
    expect(questEvents).toContain('item_collect:sun_key');
  });

  it('completes npc_talk objectives in QuestSystem when speaking with the target NPC', () => {
    const qs = new QuestSystem();
    qs.loadState({
      activeQuestId: 'q_meet_lyra',
      eventLog: [],
      quests: [
        {
          id: 'q_meet_lyra',
          title: 'Meet the Elder',
          description: 'Speak with Elder Lyra in the plaza.',
          status: 'active',
          objectives: [
            {
              id: 'talk_lyra',
              title: 'Speak with Elder Lyra',
              type: 'npc_talk',
              targetName: 'ElderLyra',
              targetCount: 1,
              currentCount: 0,
              completed: false,
            },
          ],
        },
      ],
    });

    const result = qs.recordEvent({
      type: 'npc_talk',
      targetName: 'ElderLyra',
      entityId: 2,
      detail: 'Elder Lyra',
    });

    expect(result.updatedObjectives).toHaveLength(1);
    expect(result.completedQuests).toHaveLength(1);
    expect(qs.getState().quests[0]?.status).toBe('completed');
    expect(qs.getState().eventLog[0]?.message).toContain('Elder Lyra');
  });
});
