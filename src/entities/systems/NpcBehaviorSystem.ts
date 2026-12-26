import { AudioManager } from '../../audio/AudioManager';
import { ParticleSystem } from '../../effects/Particles/ParticleSystem';
import { InputManager } from '../../input/InputManager';
import { QuestEventPayload } from '../../runtime/QuestSystem';
import { CoordinateSystem } from '../../world/CoordinateSystem';
import { Entity } from '../Entity';
import { EntityManager } from '../EntityManager';
import {
  AnimationComponent,
  BehaviorTreeComposite,
  BehaviorTreeCondition,
  buildDialogueTreeFromLines,
  cloneDialogueTree,
  CombatStatsComponent,
  DialogueChoice,
  DialogueChoiceAction,
  DialogueSfxId,
  DoorComponent,
  InteractionComponent,
  MovementComponent,
  NpcAgentComponent,
  NpcAiState,
  NpcBehaviorNode,
  NpcDialogueLine,
  NpcDialogueTree,
  NpcRole,
  NpcRouteMode,
  SpriteComponent,
  TransformComponent,
} from '../components';

export interface ActiveDialogueRequest {
  entityId: number;
  entityName: string;
  speaker: string;
  role: NpcRole;
  accentColor: number;
  lines: NpcDialogueLine[];
  tree?: NpcDialogueTree;
  onPlaySfx?: (sfx: DialogueSfxId) => void;
  onChoiceTrigger?: (action: DialogueChoiceAction, choice: DialogueChoice) => void;
}

export interface NpcPromptInfo {
  entityId: number;
  prompt: string;
  distance: number;
}

export interface RouteAdvanceResult {
  nextIndex: number;
  nextDir: 1 | -1;
  finished: boolean;
}

export interface BehaviorTreeEvalContext {
  distanceToPlayer: number;
  aggroRadius: number;
  attackRadius: number;
  interactRadius: number;
  hasWaypoints: boolean;
  isWaiting: boolean;
}

export interface BehaviorTreeEvalResult {
  state: NpcAiState;
  activeNodeId: string | null;
}

export function advanceRouteIndex(
  currentIndex: number,
  waypointCount: number,
  mode: NpcRouteMode,
  currentDir: 1 | -1
): RouteAdvanceResult {
  if (waypointCount <= 1) {
    return { nextIndex: 0, nextDir: 1, finished: mode === 'once' };
  }
  if (mode === 'loop') {
    return { nextIndex: (currentIndex + 1) % waypointCount, nextDir: 1, finished: false };
  }
  if (mode === 'once') {
    if (currentIndex + 1 >= waypointCount) {
      return { nextIndex: waypointCount - 1, nextDir: 1, finished: true };
    }
    return { nextIndex: currentIndex + 1, nextDir: 1, finished: false };
  }
  // pingpong
  let next = currentIndex + currentDir;
  let nextDir = currentDir;
  if (next >= waypointCount) {
    nextDir = -1;
    next = waypointCount - 2;
  } else if (next < 0) {
    nextDir = 1;
    next = 1;
  }
  return { nextIndex: next, nextDir, finished: false };
}

export function checkBehaviorCondition(
  condition: BehaviorTreeCondition,
  ctx: BehaviorTreeEvalContext
): boolean {
  switch (condition) {
    case 'always':
      return true;
    case 'player_in_aggro':
      return ctx.distanceToPlayer <= ctx.aggroRadius;
    case 'player_in_attack':
      return ctx.distanceToPlayer <= ctx.attackRadius;
    case 'player_in_interact':
      return ctx.distanceToPlayer <= ctx.interactRadius;
    case 'has_waypoints':
      return ctx.hasWaypoints;
    case 'not_waiting':
      return !ctx.isWaiting;
  }
}

export function evaluateBehaviorTree(
  rootType: BehaviorTreeComposite,
  nodes: NpcBehaviorNode[],
  ctx: BehaviorTreeEvalContext
): BehaviorTreeEvalResult {
  const enabledNodes = nodes.filter((n) => n.enabled);
  if (enabledNodes.length === 0) {
    return { state: 'idle', activeNodeId: null };
  }

  if (rootType === 'sequence') {
    let lastMatch: NpcBehaviorNode | null = null;
    for (const node of enabledNodes) {
      if (!checkBehaviorCondition(node.condition, ctx)) {
        return { state: 'idle', activeNodeId: null };
      }
      lastMatch = node;
    }
    if (!lastMatch) return { state: 'idle', activeNodeId: null };
    const state: NpcAiState =
      lastMatch.action === 'patrol' && ctx.isWaiting ? 'wait' : lastMatch.action;
    return { state, activeNodeId: lastMatch.id };
  }

  // Selector (?): first enabled child whose condition passes wins
  for (const node of enabledNodes) {
    if (!checkBehaviorCondition(node.condition, ctx)) continue;
    if (node.action === 'patrol' && !ctx.hasWaypoints) continue;
    const state: NpcAiState = node.action === 'patrol' && ctx.isWaiting ? 'wait' : node.action;
    return { state, activeNodeId: node.id };
  }

  return { state: 'idle', activeNodeId: null };
}

export function evaluateNpcAiState(params: {
  role: NpcRole;
  behavior: NpcAgentComponent['behavior'];
  distanceToPlayer: number;
  aggroRadius: number;
  attackRadius: number;
  hasWaypoints: boolean;
  isWaiting: boolean;
}): NpcAiState {
  const { role, behavior, distanceToPlayer, aggroRadius, attackRadius, hasWaypoints, isWaiting } = params;
  if (role === 'enemy') {
    if (distanceToPlayer <= attackRadius) return 'alert';
    if ((behavior === 'chase' || behavior === 'patrol') && distanceToPlayer <= aggroRadius) {
      return 'chase';
    }
  }
  if (behavior === 'flee' && distanceToPlayer <= aggroRadius) {
    return 'flee';
  }
  if (behavior === 'chase' && role !== 'friendly' && distanceToPlayer <= aggroRadius) {
    return 'chase';
  }
  if (behavior === 'patrol' && hasWaypoints) {
    return isWaiting ? 'wait' : 'patrol';
  }
  return 'idle';
}

export function stepTowards(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  maxDist: number
): { x: number; y: number; dx: number; dy: number; arrived: boolean } {
  const vx = targetX - x;
  const vy = targetY - y;
  const dist = Math.hypot(vx, vy);
  if (dist <= maxDist || dist < 0.001) {
    return { x: targetX, y: targetY, dx: vx, dy: vy, arrived: true };
  }
  const nx = vx / dist;
  const ny = vy / dist;
  return {
    x: x + nx * maxDist,
    y: y + ny * maxDist,
    dx: nx * maxDist,
    dy: ny * maxDist,
    arrived: false,
  };
}

export class NpcBehaviorSystem {
  private activePrompt: NpcPromptInfo | null = null;
  private elapsed = 0;

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly audio: AudioManager,
    private readonly particles: ParticleSystem,
    private readonly onToast?: (message: string) => void,
    private readonly maxParticles = 600,
    private readonly onOpenDialogue?: (req: ActiveDialogueRequest) => void,
    private readonly onEnemyAlert?: (npcName: string, x: number, y: number) => void,
    private readonly onQuestEvent?: (ev: QuestEventPayload) => void,
    private readonly isDialogueOpen?: () => boolean,
    private readonly onGrantItem?: (itemId: string, itemName: string) => boolean
  ) {}

  getActivePrompt(): NpcPromptInfo | null {
    return this.activePrompt;
  }

  reset(): void {
    this.activePrompt = null;
    this.elapsed = 0;
    for (const ent of this.entities.query('transform', 'npcAgent')) {
      const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
      const tr = ent.getComponent<TransformComponent>('transform');
      if (!npc || !tr) continue;
      npc.aiState = npc.behavior === 'patrol' && npc.waypoints.length > 0 ? 'patrol' : 'idle';
      npc.activeTreeNodeId = null;
      npc.currentWaypointIdx = 0;
      npc.routeDir = 1;
      npc.waitTimer = 0;
      npc.alertCooldown = 0;
      npc.interactTriggered = false;
      npc.homeX = tr.x;
      npc.homeY = tr.y;
    }
  }

  update(dt: number, isPlaying: boolean): boolean {
    this.activePrompt = null;
    if (!isPlaying) return false;

    this.elapsed += dt;
    let movedAny = false;

    const player = this.entities
      .query('transform', 'movement')
      .find((e) => Boolean(e.getComponent<MovementComponent>('movement')?.isPlayerControlled));
    const pTr = player?.getComponent<TransformComponent>('transform') ?? null;

    const isIso = this.coordinates.mode === 'isometric';
    const speedScale = isIso ? 1 / 64 : 1;
    const radiusScale = isIso ? 1 / 64 : 1;
    const dialogueOpen = this.isDialogueOpen?.() ?? false;

    let bestPrompt: NpcPromptInfo | null = null;
    let bestPromptEntity: Entity | null = null;

    for (const ent of this.entities.query('transform', 'npcAgent')) {
      if (!ent.visible || !ent.active) continue;
      const combat = ent.getComponent<CombatStatsComponent>('combat');
      if (combat?.defeated) continue;
      const tr = ent.getComponent<TransformComponent>('transform');
      const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
      if (!tr || !npc || !npc.enabled) continue;

      if (npc.homeX === null || npc.homeY === null) {
        npc.homeX = tr.x;
        npc.homeY = tr.y;
      }
      if (npc.alertCooldown > 0) {
        npc.alertCooldown = Math.max(0, npc.alertCooldown - dt);
      }

      const distToPlayer = pTr
        ? Math.hypot(
            this.coordinates.project25D(pTr.x, pTr.y, 0).x -
              this.coordinates.project25D(tr.x, tr.y, 0).x,
            this.coordinates.project25D(pTr.x, pTr.y, 0).y -
              this.coordinates.project25D(tr.x, tr.y, 0).y
          )
        : Infinity;

      const prevState = npc.aiState;
      let nextState: NpcAiState;
      if (npc.behaviorTree && npc.behaviorTree.length > 0) {
        const treeRes = evaluateBehaviorTree(npc.treeRootType ?? 'selector', npc.behaviorTree, {
          distanceToPlayer: distToPlayer,
          aggroRadius: npc.aggroRadius,
          attackRadius: npc.attackRadius,
          interactRadius: npc.interactRadius,
          hasWaypoints: npc.waypoints.length > 0,
          isWaiting: npc.waitTimer > 0,
        });
        nextState = treeRes.state;
        npc.activeTreeNodeId = treeRes.activeNodeId;
      } else {
        npc.activeTreeNodeId = null;
        nextState = evaluateNpcAiState({
          role: npc.role,
          behavior: npc.behavior,
          distanceToPlayer: distToPlayer,
          aggroRadius: npc.aggroRadius,
          attackRadius: npc.attackRadius,
          hasWaypoints: npc.waypoints.length > 0,
          isWaiting: npc.waitTimer > 0,
        });
      }
      npc.aiState = nextState;

      // Movement step (paused gently while player is reading dialogue)
      let isMoving = false;
      let moveDx = 0;

      if (!dialogueOpen) {
        const stepDist = npc.moveSpeed * speedScale * dt;

        if (nextState === 'chase' && pTr) {
          const stopDist = Math.max(npc.attackRadius * radiusScale * 0.85, isIso ? 0.45 : 30);
          if (distToPlayer > stopDist * (isIso ? 64 : 1)) {
            const stepped = stepTowards(tr.x, tr.y, pTr.x, pTr.y, stepDist * 1.18);
            tr.x = stepped.x;
            tr.y = stepped.y;
            moveDx = stepped.dx;
            isMoving = Math.abs(stepped.dx) > 0.001 || Math.abs(stepped.dy) > 0.001;
            movedAny = movedAny || isMoving;
          }
          if (prevState !== 'chase' && npc.role === 'enemy') {
            this.onToast?.(`${npc.displayName} spotted you!`);
            this.audio.play('footstep');
          }
        } else if (nextState === 'flee' && pTr) {
          const awayX = tr.x + (tr.x - pTr.x);
          const awayY = tr.y + (tr.y - pTr.y);
          const stepped = stepTowards(tr.x, tr.y, awayX, awayY, stepDist * 1.1);
          tr.x = stepped.x;
          tr.y = stepped.y;
          moveDx = stepped.dx;
          isMoving = Math.abs(stepped.dx) > 0.001 || Math.abs(stepped.dy) > 0.001;
          movedAny = movedAny || isMoving;
        } else if (nextState === 'return_home' && npc.homeX !== null && npc.homeY !== null) {
          const stepped = stepTowards(tr.x, tr.y, npc.homeX, npc.homeY, stepDist);
          tr.x = stepped.x;
          tr.y = stepped.y;
          moveDx = stepped.dx;
          isMoving = !stepped.arrived;
          movedAny = movedAny || Math.abs(stepped.dx) > 0.001 || Math.abs(stepped.dy) > 0.001;
        } else if (nextState === 'wait') {
          npc.waitTimer = Math.max(0, npc.waitTimer - dt);
        } else if (nextState === 'patrol' && npc.waypoints.length > 0) {
          const wp = npc.waypoints[npc.currentWaypointIdx] ?? npc.waypoints[0];
          if (wp) {
            const stepped = stepTowards(tr.x, tr.y, wp.x, wp.y, stepDist);
            tr.x = stepped.x;
            tr.y = stepped.y;
            moveDx = stepped.dx;
            isMoving = !stepped.arrived;
            movedAny = movedAny || Math.abs(stepped.dx) > 0.001 || Math.abs(stepped.dy) > 0.001;
            if (stepped.arrived) {
              const adv = advanceRouteIndex(
                npc.currentWaypointIdx,
                npc.waypoints.length,
                npc.routeMode,
                npc.routeDir
              );
              npc.currentWaypointIdx = adv.nextIndex;
              npc.routeDir = adv.nextDir;
              npc.waitTimer = adv.finished ? 9999 : Math.max(0, wp.waitTime);
            }
          }
        } else if (nextState === 'alert' && npc.alertCooldown <= 0) {
          npc.alertCooldown = 2.2;
          const proj = this.coordinates.project25D(tr.x, tr.y, tr.z);
          this.particles.emitBurst(proj.x, proj.y - 34, npc.accentColor, 18, this.maxParticles);
          this.audio.play('shrine_activate');
          this.onEnemyAlert?.(npc.displayName, tr.x, tr.y);
          this.onToast?.(`${npc.displayName} intercepts you!`);
        }
      }

      // Face movement direction & drive animation clip if attached
      const spr = ent.getComponent<SpriteComponent>('sprite');
      if (spr && Math.abs(moveDx) > 0.01) {
        spr.flipX = moveDx < 0;
      }
      const anim = ent.getComponent<AnimationComponent>('animation');
      if (anim) {
        const desiredState = isMoving ? 'walk' : 'idle';
        if (anim.stateMachine.getStateConfig(desiredState) && anim.stateMachine.getCurrentState() !== desiredState) {
          anim.stateMachine.setState(desiredState);
        }
      }

      // Interaction prompt for non-hostile NPCs (or custom trigger NPCs)
      const canInteract =
        npc.role !== 'enemy' &&
        distToPlayer <= npc.interactRadius &&
        !dialogueOpen &&
        (!npc.interactOnce || !npc.interactTriggered);

      if (canInteract) {
        if (!bestPrompt || distToPlayer < bestPrompt.distance) {
          bestPrompt = {
            entityId: ent.id,
            prompt: npc.dialoguePrompt || `Speak with ${npc.displayName} [E]`,
            distance: distToPlayer,
          };
          bestPromptEntity = ent;
        }
      }
    }

    this.activePrompt = bestPrompt;

    if (bestPromptEntity && !dialogueOpen && this.input.wasActionJustPressed('interact')) {
      this.executeNpcInteraction(bestPromptEntity);
    }

    return movedAny;
  }

  private executeNpcInteraction(ent: Entity): void {
    const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
    const tr = ent.getComponent<TransformComponent>('transform');
    if (!npc) return;

    if (npc.interactOnce && npc.interactTriggered) return;
    npc.interactTriggered = true;

    if (tr) {
      const proj = this.coordinates.project25D(tr.x, tr.y, tr.z);
      this.particles.emitBurst(proj.x, proj.y - 36, npc.accentColor, 10, this.maxParticles);
    }

    const action = npc.onInteractAction;
    const targetEnt =
      npc.interactTargetEntityId !== null
        ? this.entities.getEntity(npc.interactTargetEntityId)
        : undefined;

    if (action === 'dialogue_and_open_door' || action === 'toggle_door') {
      const door = targetEnt?.getComponent<DoorComponent>('door');
      if (targetEnt && door) {
        door.locked = false;
        const nextOpen = action === 'dialogue_and_open_door' ? true : !door.open;
        if (door.open !== nextOpen) {
          door.open = nextOpen;
          const tWt = this.entities.getWorldTransform(targetEnt);
          const tp = this.coordinates.project25D(tWt.x, tWt.y, tWt.z);
          this.particles.emitBurst(tp.x, tp.y - 40, nextOpen ? 0x38bdf8 : 0xf59e0b, 18, this.maxParticles);
          this.audio.play(door.openSound || 'shrine_activate');
          this.onToast?.(`${targetEnt.name} ${nextOpen ? 'Opened' : 'Closed'} by ${npc.displayName}`);
          if (nextOpen) {
            this.onQuestEvent?.({
              type: 'door_open',
              targetName: targetEnt.name,
              entityId: targetEnt.id,
              detail: npc.displayName,
            });
          }
        }
      } else {
        this.onToast?.(`${npc.displayName}: No target door assigned`);
      }
    } else if (action === 'awaken_shrine') {
      const interact = targetEnt?.getComponent<InteractionComponent>('interaction');
      if (targetEnt && interact?.onInteract) {
        interact.onInteract(ent.id, targetEnt.id);
      } else {
        this.onToast?.(`${npc.displayName}: No shrine target assigned`);
      }
    } else if (action === 'grant_item') {
      const itemId = (npc.interactItemId || `${npc.agentId}_gift`).trim();
      const itemName = (npc.interactItemName || 'Sanctum Token').trim();
      if (this.onGrantItem?.(itemId, itemName)) {
        this.audio.play('shrine_activate');
        this.onToast?.(`${npc.displayName} gave you ${itemName}`);
        this.onQuestEvent?.({
          type: 'item_collect',
          targetName: itemId,
          detail: itemName,
        });
      }
    } else if (action === 'heal_toast') {
      this.audio.play('shrine_activate');
      if (tr) {
        const proj = this.coordinates.project25D(tr.x, tr.y, tr.z);
        this.particles.emitBurst(proj.x, proj.y - 32, 0x34d399, 20, this.maxParticles);
      }
      this.onToast?.(`${npc.displayName} restores your spirit!`);
    } else if (action === 'alert') {
      this.audio.play('shrine_activate');
      this.onEnemyAlert?.(npc.displayName, tr?.x ?? 0, tr?.y ?? 0);
      this.onToast?.(`${npc.displayName} raises an alarm!`);
    }

    const shouldOpenDialogue =
      action === 'dialogue' ||
      action === 'dialogue_and_open_door' ||
      action === 'quest_hint' ||
      npc.dialogueTree.nodes.length > 0 ||
      npc.dialogueLines.length > 0;

    if (!shouldOpenDialogue) {
      this.audio.play('footstep');
    }

    this.onQuestEvent?.({
      type: 'npc_talk',
      targetName: ent.name,
      entityId: ent.id,
      detail: npc.displayName,
    });

    if (shouldOpenDialogue) {
      const lines =
        npc.dialogueLines.length > 0
          ? npc.dialogueLines
          : [
              {
                id: 'default_1',
                speaker: npc.displayName,
                text:
                  npc.role === 'quest_giver'
                    ? 'Awaken the Moonstone shrines and watch for the patrolling Warden to the north.'
                    : 'Safe travels, wanderer.',
              },
            ];
      const tree =
        npc.dialogueTree && npc.dialogueTree.nodes.length > 0
          ? cloneDialogueTree(npc.dialogueTree)
          : buildDialogueTreeFromLines(lines, npc.displayName);

      this.onOpenDialogue?.({
        entityId: ent.id,
        entityName: ent.name,
        speaker: npc.displayName,
        role: npc.role,
        accentColor: npc.accentColor,
        lines,
        tree,
        onPlaySfx: (sfx) => {
          if (sfx && sfx !== 'none') {
            this.audio.play(sfx);
          }
        },
        onChoiceTrigger: (choiceAction, choice) => {
          this.executeChoiceAction(ent, choiceAction, choice);
        },
      });
    }
  }

  private executeChoiceAction(
    ent: Entity,
    action: DialogueChoiceAction,
    _choice: DialogueChoice
  ): void {
    if (!action || action === 'none') return;
    const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
    const tr = ent.getComponent<TransformComponent>('transform');
    if (!npc) return;

    const targetEnt =
      npc.interactTargetEntityId !== null
        ? this.entities.getEntity(npc.interactTargetEntityId)
        : undefined;

    if (action === 'open_door') {
      const door = targetEnt?.getComponent<DoorComponent>('door');
      if (targetEnt && door) {
        door.locked = false;
        if (!door.open) {
          door.open = true;
          const tWt = this.entities.getWorldTransform(targetEnt);
          const tp = this.coordinates.project25D(tWt.x, tWt.y, tWt.z);
          this.particles.emitBurst(tp.x, tp.y - 40, 0x38bdf8, 18, this.maxParticles);
          this.audio.play(door.openSound || 'shrine_activate');
          this.onToast?.(`${targetEnt.name} Opened by ${npc.displayName}`);
          this.onQuestEvent?.({
            type: 'door_open',
            targetName: targetEnt.name,
            entityId: targetEnt.id,
            detail: npc.displayName,
          });
        }
      } else {
        this.onToast?.(`${npc.displayName}: Assign a Target Entity door in Inspector`);
      }
    } else if (action === 'awaken_shrine') {
      const interact = targetEnt?.getComponent<InteractionComponent>('interaction');
      if (targetEnt && interact?.onInteract) {
        interact.onInteract(ent.id, targetEnt.id);
      } else {
        this.onToast?.(`${npc.displayName}: Assign a Target Entity shrine in Inspector`);
      }
    } else if (action === 'grant_item') {
      const itemId = (npc.interactItemId || `${npc.agentId}_gift`).trim();
      const itemName = (npc.interactItemName || 'Sanctum Token').trim();
      if (this.onGrantItem?.(itemId, itemName)) {
        this.audio.play('shrine_activate');
        this.onToast?.(`${npc.displayName} gave you ${itemName}`);
        this.onQuestEvent?.({
          type: 'item_collect',
          targetName: itemId,
          detail: itemName,
        });
      }
    } else if (action === 'quest_hint') {
      this.onToast?.(`${npc.displayName}: Quest hint noted.`);
    } else if (action === 'alert') {
      this.audio.play('shrine_activate');
      this.onEnemyAlert?.(npc.displayName, tr?.x ?? 0, tr?.y ?? 0);
      this.onToast?.(`${npc.displayName} raises an alarm!`);
    }
  }
}
