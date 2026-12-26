import { AudioManager } from '../audio/AudioManager';
import { ParticleSystem } from '../effects/Particles/ParticleSystem';
import {
  CombatStatsComponent,
  InventoryItem,
  MovementComponent,
  NpcAgentComponent,
  SpriteComponent,
  TransformComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import { InputManager } from '../input/InputManager';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { clamp } from '../utils/MathUtils';
import { CoordinateSystem } from '../world/CoordinateSystem';
import { InventorySystem } from './InventorySystem';
import { QuestEventPayload } from './QuestSystem';

export interface FloatingCombatText {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface MeleeSlashArc {
  worldX: number;
  worldY: number;
  dirX: number;
  dirY: number;
  range: number;
  color: string;
  age: number;
  duration: number;
}

export interface EnemyCombatBarEntry {
  entityId: number;
  name: string;
  hp: number;
  maxHp: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  hitFlash: boolean;
  aiState?: string;
}

export interface CombatHudSnapshot {
  hasPlayerCombat: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerDefeated: boolean;
  attackCooldownRatio: number;
  weaponName: string;
  totalAttackDamage: number;
  potionCount: number;
  potionName: string | null;
  potionHealAmount: number;
  enemies: EnemyCombatBarEntry[];
  floatingTexts: FloatingCombatText[];
  slashArcs: MeleeSlashArc[];
}

export function resolveWeaponAttackBonus(item: InventoryItem | null | undefined): number {
  if (!item || item.category !== 'weapon') return 0;
  if (typeof item.attackBonus === 'number' && Number.isFinite(item.attackBonus)) {
    return Math.max(0, Math.round(item.attackBonus));
  }
  if (item.id === 'moonblade_sword') return 18;
  if (item.id === 'wayfarer_dagger') return 8;
  return 10;
}

export function resolvePotionHealAmount(item: InventoryItem | null | undefined): number {
  if (!item || item.category !== 'consumable') return 0;
  if (typeof item.healAmount === 'number' && Number.isFinite(item.healAmount)) {
    return Math.max(1, Math.round(item.healAmount));
  }
  if (item.id === 'starlight_elixir') return 45;
  return 35;
}

export function applyDamage(
  combat: CombatStatsComponent,
  rawDamage: number
): { applied: number; remainingHp: number; defeatedNow: boolean } {
  if (!combat.enabled || combat.defeated) {
    return { applied: 0, remainingHp: combat.hp, defeatedNow: false };
  }
  const applied = Math.max(1, Math.round(rawDamage));
  const nextHp = Math.max(0, combat.hp - applied);
  combat.hp = nextHp;
  combat.hitFlashTimer = 0.16;
  const defeatedNow = nextHp <= 0;
  if (defeatedNow) {
    combat.defeated = true;
    combat.respawnTimer = combat.respawnDelay > 0 ? combat.respawnDelay : 0;
  }
  return { applied, remainingHp: nextHp, defeatedNow };
}

export function applyHealing(
  combat: CombatStatsComponent,
  amount: number
): { healed: number; hp: number } {
  const prevHp = combat.hp;
  const nextHp = Math.min(combat.maxHp, prevHp + Math.max(0, Math.round(amount)));
  combat.hp = nextHp;
  if (nextHp > 0) {
    combat.defeated = false;
  }
  return { healed: Math.max(0, nextHp - prevHp), hp: nextHp };
}

export function computeTargetInStrikeRange(
  px: number,
  py: number,
  tx: number,
  ty: number,
  dirX: number,
  dirY: number,
  range: number
): { inRange: boolean; dist: number } {
  const dx = tx - px;
  const dy = ty - py;
  const dist = Math.hypot(dx, dy);
  if (dist > range) {
    return { inRange: false, dist };
  }
  // Point-blank strikes always connect regardless of facing
  if (dist <= range * 0.48 || dist < 1e-3) {
    return { inRange: true, dist };
  }
  const dirLen = Math.hypot(dirX, dirY) || 1;
  const dot = (dx / dist) * (dirX / dirLen) + (dy / dist) * (dirY / dirLen);
  return { inRange: dot >= -0.25, dist };
}

export class CombatSystem {
  public worldBounds = { minX: 48, minY: 48, maxX: 2352, maxY: 1552 };

  private listeners = new Set<(snap: CombatHudSnapshot) => void>();
  private floatingTexts: FloatingCombatText[] = [];
  private slashArcs: MeleeSlashArc[] = [];
  private nextFloatId = 1;
  private baseTintByEntityId = new Map<number, number>();
  private playerSpawn: { x: number; y: number } | null = null;
  private lastAimDir = { x: 1, y: 0 };

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly inventory: InventorySystem,
    private readonly audio?: AudioManager,
    private readonly particles?: ParticleSystem,
    private readonly onNotify?: (message: string) => void,
    private readonly maxParticles = 320,
    private readonly onShake?: (intensity: number) => void,
    private readonly onQuestEvent?: (event: QuestEventPayload) => void,
    private readonly isDialogueOpen?: () => boolean,
    private readonly physics?: PhysicsWorld,
    private readonly onPlayerPositionChanged?: () => void
  ) {}

  subscribe(cb: (snap: CombatHudSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  setWorldBounds(minX: number, minY: number, maxX: number, maxY: number): void {
    this.worldBounds = { minX, minY, maxX, maxY };
  }

  reset(): void {
    this.floatingTexts = [];
    this.slashArcs = [];
    this.playerSpawn = null;
    this.lastAimDir = { x: 1, y: 0 };

    for (const ent of this.entities.query('combat')) {
      const c = ent.getComponent<CombatStatsComponent>('combat');
      if (!c) continue;
      if (this.baseTintByEntityId.has(ent.id)) {
        const spr = ent.getComponent<SpriteComponent>('sprite');
        if (spr) spr.tint = this.baseTintByEntityId.get(ent.id)!;
      }
      c.hp = c.maxHp;
      c.cooldownTimer = 0;
      c.invulnTimer = 0;
      c.hitFlashTimer = 0;
      c.attackSwingTimer = 0;
      c.defeated = false;
      c.respawnTimer = 0;
      if (c.faction === 'enemy') {
        ent.visible = true;
      }
      if (c.faction === 'player') {
        const tr = ent.getComponent<TransformComponent>('transform');
        if (tr) this.playerSpawn = { x: tr.x, y: tr.y };
      }
    }
    this.baseTintByEntityId.clear();
    this.emit();
  }

  getSnapshot(): CombatHudSnapshot {
    const player = this.findPlayer();
    const pCombat = player?.getComponent<CombatStatsComponent>('combat');
    const equippedWeapon = this.inventory.getEquippedItem('weapon');
    const weaponBonus = resolveWeaponAttackBonus(equippedWeapon);
    const consumables = this.inventory.getItems().filter((it) => it.category === 'consumable' && it.quantity > 0);
    const primaryPotion = consumables[0] ?? null;
    const potionCount = consumables.reduce((sum, it) => sum + it.quantity, 0);

    const enemies: EnemyCombatBarEntry[] = [];
    for (const ent of this.entities.query('transform', 'combat')) {
      const c = ent.getComponent<CombatStatsComponent>('combat');
      const tr = ent.getComponent<TransformComponent>('transform');
      if (!c || !tr || !c.enabled || c.faction !== 'enemy' || c.defeated || !ent.visible) continue;
      const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
      enemies.push({
        entityId: ent.id,
        name: npc?.displayName || ent.name,
        hp: c.hp,
        maxHp: c.maxHp,
        worldX: tr.x,
        worldY: tr.y,
        worldZ: tr.z,
        hitFlash: c.hitFlashTimer > 0,
        aiState: npc?.aiState,
      });
    }

    return {
      hasPlayerCombat: Boolean(pCombat && pCombat.enabled),
      playerHp: pCombat?.hp ?? 0,
      playerMaxHp: pCombat?.maxHp ?? 100,
      playerDefeated: pCombat?.defeated ?? false,
      attackCooldownRatio:
        pCombat && pCombat.attackCooldown > 0
          ? clamp(pCombat.cooldownTimer / pCombat.attackCooldown, 0, 1)
          : 0,
      weaponName: equippedWeapon?.name ?? 'Bare Hands',
      totalAttackDamage: (pCombat?.attackDamage ?? 18) + weaponBonus,
      potionCount,
      potionName: primaryPotion?.name ?? null,
      potionHealAmount: resolvePotionHealAmount(primaryPotion),
      enemies,
      floatingTexts: this.floatingTexts.map((f) => ({ ...f })),
      slashArcs: this.slashArcs.map((s) => ({ ...s })),
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) cb(snap);
  }

  private findPlayer(): Entity | undefined {
    const tagged = this.entities.findByTag('player')[0];
    if (tagged) return tagged;
    return this.entities.getAll().find((e) => e.getComponent<MovementComponent>('movement')?.isPlayerControlled);
  }

  update(dt: number, isPlaying: boolean): void {
    // Advance floating combat text & slash arc VFX
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i]!;
      f.age += dt;
      f.worldY -= 24 * dt;
      if (f.age >= f.duration) {
        this.floatingTexts.splice(i, 1);
      }
    }
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const s = this.slashArcs[i]!;
      s.age += dt;
      if (s.age >= s.duration) {
        this.slashArcs.splice(i, 1);
      }
    }

    const combatants = this.entities.query('transform', 'combat');
    for (const ent of combatants) {
      const c = ent.getComponent<CombatStatsComponent>('combat');
      if (!c) continue;
      if (c.cooldownTimer > 0) c.cooldownTimer = Math.max(0, c.cooldownTimer - dt);
      if (c.invulnTimer > 0) c.invulnTimer = Math.max(0, c.invulnTimer - dt);
      if (c.attackSwingTimer > 0) c.attackSwingTimer = Math.max(0, c.attackSwingTimer - dt);

      if (c.hitFlashTimer > 0) {
        c.hitFlashTimer = Math.max(0, c.hitFlashTimer - dt);
        const spr = ent.getComponent<SpriteComponent>('sprite');
        if (spr) {
          if (!this.baseTintByEntityId.has(ent.id)) {
            this.baseTintByEntityId.set(ent.id, spr.tint);
          }
          spr.tint = c.hitFlashTimer > 0 ? 0xfca5a5 : (this.baseTintByEntityId.get(ent.id) ?? spr.tint);
        }
      }

      if (c.defeated && c.respawnDelay > 0) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.defeated = false;
          c.hp = c.maxHp;
          c.invulnTimer = 0.5;
          ent.visible = true;
          const npc = ent.getComponent<NpcAgentComponent>('npcAgent');
          const tr = ent.getComponent<TransformComponent>('transform');
          if (npc && tr && npc.homeX !== null && npc.homeY !== null) {
            tr.x = npc.homeX;
            tr.y = npc.homeY;
          }
        }
      }
    }

    if (!isPlaying) {
      this.emit();
      return;
    }

    const player = this.findPlayer();
    const pTr = player?.getComponent<TransformComponent>('transform');
    const pCombat = player?.getComponent<CombatStatsComponent>('combat');
    const pMove = player?.getComponent<MovementComponent>('movement');

    if (player && pTr && !this.playerSpawn) {
      this.playerSpawn = { x: pTr.x, y: pTr.y };
    }

    if (pMove) {
      const axes = this.input.getMovementAxes();
      if (Math.hypot(axes.x, axes.y) > 0.15) {
        const len = Math.hypot(axes.x, axes.y);
        this.lastAimDir = { x: axes.x / len, y: axes.y / len };
      } else {
        this.lastAimDir = { x: pMove.facing === 'left' ? -1 : 1, y: 0 };
      }
    }

    const dialogueOpen = this.isDialogueOpen?.() ?? false;
    if (player && pTr && pCombat && pCombat.enabled && !pCombat.defeated && !dialogueOpen) {
      if (this.input.wasActionJustPressed('attack')) {
        this.triggerPlayerAttack();
      }
      if (this.input.wasActionJustPressed('usePotion')) {
        this.useBestPotion();
      }

      // Hostile enemy strikes against player
      const pProj = this.coordinates.project25D(pTr.x, pTr.y, 0);
      for (const enemyEnt of combatants) {
        if (enemyEnt.id === player.id || !enemyEnt.active || !enemyEnt.visible) continue;
        const eCombat = enemyEnt.getComponent<CombatStatsComponent>('combat');
        const eTr = enemyEnt.getComponent<TransformComponent>('transform');
        if (!eCombat || !eTr || !eCombat.enabled || eCombat.defeated || eCombat.faction !== 'enemy') continue;

        const eProj = this.coordinates.project25D(eTr.x, eTr.y, 0);
        const dist = Math.hypot(pProj.x - eProj.x, pProj.y - eProj.y);

        if (dist <= eCombat.attackRange && eCombat.cooldownTimer <= 0 && pCombat.invulnTimer <= 0) {
          eCombat.cooldownTimer = eCombat.attackCooldown;
          eCombat.attackSwingTimer = 0.22;
          const dx = pProj.x - eProj.x;
          const dy = pProj.y - eProj.y;
          const dLen = Math.hypot(dx, dy) || 1;
          eCombat.swingDirX = dx / dLen;
          eCombat.swingDirY = dy / dLen;

          const dmgRes = applyDamage(pCombat, eCombat.attackDamage);
          pCombat.invulnTimer = 0.55;

          // Knockback stagger on player
          this.applyKnockback(player, pTr, eTr.x, eTr.y, eCombat.knockback);
          this.spawnFloatingText(pTr.x, pTr.y - 34, pTr.z, `-${dmgRes.applied}`, '#fca5a5');
          this.slashArcs.push({
            worldX: eTr.x,
            worldY: eTr.y - 16,
            dirX: eCombat.swingDirX,
            dirY: eCombat.swingDirY,
            range: eCombat.attackRange,
            color: '#f43f5e',
            age: 0,
            duration: 0.2,
          });

          if (this.particles) {
            this.particles.emitBurst(pProj.x, pProj.y - 24, 0xf43f5e, 14, this.maxParticles);
          }
          this.audio?.play('hit_player');
          this.onShake?.(0.32);

          if (dmgRes.defeatedNow) {
            this.audio?.play('enemy_defeat');
            this.onNotify?.(`${player.name} fell in battle! Press Respawn to continue.`);
          }
          break;
        }
      }
    }

    this.emit();
  }

  triggerPlayerAttack(aimWorldX?: number, aimWorldY?: number): boolean {
    const player = this.findPlayer();
    const pTr = player?.getComponent<TransformComponent>('transform');
    const pCombat = player?.getComponent<CombatStatsComponent>('combat');
    const pMove = player?.getComponent<MovementComponent>('movement');
    const pSpr = player?.getComponent<SpriteComponent>('sprite');

    if (!player || !pTr || !pCombat || !pCombat.enabled || pCombat.defeated) return false;
    if (pCombat.cooldownTimer > 0) return false;

    let dirX = this.lastAimDir.x;
    let dirY = this.lastAimDir.y;
    if (typeof aimWorldX === 'number' && typeof aimWorldY === 'number') {
      const dx = aimWorldX - pTr.x;
      const dy = aimWorldY - pTr.y;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        dirX = dx / d;
        dirY = dy / d;
        this.lastAimDir = { x: dirX, y: dirY };
        if (pMove && Math.abs(dirX) > 0.1) {
          pMove.facing = dirX < 0 ? 'left' : 'right';
          if (pSpr) pSpr.flipX = dirX < 0;
        }
      }
    }

    pCombat.cooldownTimer = pCombat.attackCooldown;
    pCombat.attackSwingTimer = 0.22;
    pCombat.swingDirX = dirX;
    pCombat.swingDirY = dirY;

    const equippedWeapon = this.inventory.getEquippedItem('weapon');
    const totalDamage = pCombat.attackDamage + resolveWeaponAttackBonus(equippedWeapon);
    const pProj = this.coordinates.project25D(pTr.x, pTr.y, 0);
    const arcColor = equippedWeapon
      ? `#${(equippedWeapon.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`
      : '#38bdf8';

    this.slashArcs.push({
      worldX: pTr.x,
      worldY: pTr.y - 16,
      dirX,
      dirY,
      range: pCombat.attackRange,
      color: arcColor,
      age: 0,
      duration: 0.22,
    });
    this.audio?.play('sword_swing');

    let hitAny = false;
    for (const enemyEnt of this.entities.query('transform', 'combat')) {
      if (enemyEnt.id === player.id || !enemyEnt.active || !enemyEnt.visible) continue;
      const eCombat = enemyEnt.getComponent<CombatStatsComponent>('combat');
      const eTr = enemyEnt.getComponent<TransformComponent>('transform');
      if (!eCombat || !eTr || !eCombat.enabled || eCombat.defeated || eCombat.faction !== 'enemy') continue;

      const eProj = this.coordinates.project25D(eTr.x, eTr.y, 0);
      const hitCheck = computeTargetInStrikeRange(
        pProj.x,
        pProj.y,
        eProj.x,
        eProj.y,
        dirX,
        dirY,
        pCombat.attackRange
      );
      if (!hitCheck.inRange) continue;

      hitAny = true;
      const res = applyDamage(eCombat, totalDamage);
      this.applyKnockback(enemyEnt, eTr, pTr.x, pTr.y, pCombat.knockback);

      const npc = enemyEnt.getComponent<NpcAgentComponent>('npcAgent');
      const label = npc?.displayName || enemyEnt.name;

      this.spawnFloatingText(eTr.x, eTr.y - 36, eTr.z, `-${res.applied}`, '#fde047');
      if (this.particles) {
        this.particles.emitBurst(eProj.x, eProj.y - 24, 0xfbbf24, 16, this.maxParticles);
      }

      if (res.defeatedNow) {
        enemyEnt.visible = false;
        this.audio?.play('enemy_defeat');
        this.onShake?.(0.28);
        this.onNotify?.(`Defeated ${label}!`);
        if (this.particles) {
          this.particles.emitBurst(eProj.x, eProj.y - 22, 0xf43f5e, 24, this.maxParticles);
        }
        this.onQuestEvent?.({
          type: 'enemy_defeat',
          targetName: enemyEnt.name,
          entityId: enemyEnt.id,
          detail: label,
        });
      } else {
        this.audio?.play('hit_enemy');
        this.onShake?.(0.14);
      }
    }

    this.emit();
    return hitAny || true;
  }

  useBestPotion(specificItemId?: string): boolean {
    const player = this.findPlayer();
    const pTr = player?.getComponent<TransformComponent>('transform');
    const pCombat = player?.getComponent<CombatStatsComponent>('combat');
    if (!player || !pCombat || !pCombat.enabled || pCombat.defeated) return false;

    const consumables = this.inventory
      .getItems()
      .filter((it) => it.category === 'consumable' && it.quantity > 0);
    const potion = specificItemId
      ? consumables.find((it) => it.id === specificItemId)
      : consumables[0];

    if (!potion) {
      this.onNotify?.('No healing potions remaining');
      return false;
    }

    if (pCombat.hp >= pCombat.maxHp) {
      this.onNotify?.('HP is already full');
      return false;
    }

    const healVal = resolvePotionHealAmount(potion);
    if (!this.inventory.removeItem(potion.id, 1)) return false;

    const res = applyHealing(pCombat, healVal);
    if (pTr) {
      this.spawnFloatingText(pTr.x, pTr.y - 38, pTr.z, `+${res.healed} HP`, '#34d399');
      if (this.particles) {
        const proj = this.coordinates.project25D(pTr.x, pTr.y, pTr.z);
        this.particles.emitBurst(proj.x, proj.y - 24, 0x34d399, 20, this.maxParticles);
      }
    }
    this.audio?.play('potion_heal');
    this.onNotify?.(`Used ${potion.name} (+${res.healed} HP)`);
    this.emit();
    return true;
  }

  respawnPlayer(): boolean {
    const player = this.findPlayer();
    const pTr = player?.getComponent<TransformComponent>('transform');
    const pCombat = player?.getComponent<CombatStatsComponent>('combat');
    if (!player || !pTr || !pCombat) return false;

    pCombat.hp = pCombat.maxHp;
    pCombat.defeated = false;
    pCombat.invulnTimer = 1.0;
    pCombat.cooldownTimer = 0;
    pCombat.hitFlashTimer = 0;
    player.visible = true;

    if (this.playerSpawn) {
      pTr.x = this.playerSpawn.x;
      pTr.y = this.playerSpawn.y;
      this.onPlayerPositionChanged?.();
    }

    if (this.particles) {
      const proj = this.coordinates.project25D(pTr.x, pTr.y, pTr.z);
      this.particles.emitBurst(proj.x, proj.y - 24, 0x38bdf8, 22, this.maxParticles);
    }
    this.audio?.play('potion_heal');
    this.onNotify?.(`${player.name} revived at the sanctuary`);
    this.emit();
    return true;
  }

  private applyKnockback(
    targetEnt: Entity,
    targetTr: TransformComponent,
    srcX: number,
    srcY: number,
    knockbackPx: number
  ): void {
    if (knockbackPx <= 0) return;
    const dx = targetTr.x - srcX;
    const dy = targetTr.y - srcY;
    const len = Math.hypot(dx, dy) || 1;
    const step = (this.coordinates.mode === 'isometric' ? knockbackPx / 64 : knockbackPx) * 0.15;
    targetTr.x = clamp(targetTr.x + (dx / len) * step, this.worldBounds.minX, this.worldBounds.maxX);
    targetTr.y = clamp(targetTr.y + (dy / len) * step, this.worldBounds.minY, this.worldBounds.maxY);

    if (this.physics) {
      const col = targetEnt.getComponent('collider') as { bodyId?: string } | undefined;
      if (col?.bodyId) {
        this.onPlayerPositionChanged?.();
      }
    }
  }

  private spawnFloatingText(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    color: string
  ): void {
    this.floatingTexts.push({
      id: this.nextFloatId++,
      worldX,
      worldY,
      worldZ,
      text,
      color,
      age: 0,
      duration: 0.85,
    });
    if (this.floatingTexts.length > 24) {
      this.floatingTexts.shift();
    }
  }
}
