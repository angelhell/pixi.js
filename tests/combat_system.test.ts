import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { buildDefaultForgeProject } from '../src/demo/DefaultProject';
import { EntityManager } from '../src/entities/EntityManager';
import {
  CombatStatsComponent,
  createCombat,
  createItemPickup,
  createMovement,
  createTransform,
  ItemPickupComponent,
} from '../src/entities/components';
import { InputManager } from '../src/input/InputManager';
import {
  applyDamage,
  applyHealing,
  CombatSystem,
  computeTargetInStrikeRange,
  resolvePotionHealAmount,
  resolveWeaponAttackBonus,
} from '../src/runtime/CombatSystem';
import { InventorySystem } from '../src/runtime/InventorySystem';
import { QuestEventPayload, QuestSystem } from '../src/runtime/QuestSystem';
import { CoordinateSystem } from '../src/world/CoordinateSystem';
import { hydrateEntity, serializeEntity } from '../src/world/SceneSerializer';

describe('Combat Math Helpers', () => {
  it('resolves weapon ATK bonuses and potion heal amounts', () => {
    expect(resolveWeaponAttackBonus(null)).toBe(0);
    expect(
      resolveWeaponAttackBonus({
        id: 'wayfarer_dagger',
        name: 'Wayfarer Dagger',
        category: 'weapon',
        iconKey: 'item_weapon_dagger',
        quantity: 1,
        description: '',
        color: 0x94a3b8,
        attackBonus: 8,
      })
    ).toBe(8);
    expect(
      resolveWeaponAttackBonus({
        id: 'moonblade_sword',
        name: 'Moonblade',
        category: 'weapon',
        iconKey: 'item_weapon_sword',
        quantity: 1,
        description: '',
        color: 0x38bdf8,
        attackBonus: 18,
      })
    ).toBe(18);
    expect(
      resolvePotionHealAmount({
        id: 'starlight_elixir',
        name: 'Starlight Elixir',
        category: 'consumable',
        iconKey: 'item_relic_charm',
        quantity: 1,
        description: '',
        color: 0x34d399,
        healAmount: 45,
      })
    ).toBe(45);
  });

  it('clamps damage, sets defeated flag, and heals without exceeding maxHp', () => {
    const combat = createCombat({ hp: 40, maxHp: 100, respawnDelay: 3 });
    const hit1 = applyDamage(combat, 15);
    expect(hit1).toEqual({ applied: 15, remainingHp: 25, defeatedNow: false });
    expect(combat.hitFlashTimer).toBeGreaterThan(0);

    const heal1 = applyHealing(combat, 50);
    expect(heal1).toEqual({ healed: 50, hp: 75 });

    const heal2 = applyHealing(combat, 50);
    expect(heal2).toEqual({ healed: 25, hp: 100 });

    const lethal = applyDamage(combat, 140);
    expect(lethal).toEqual({ applied: 140, remainingHp: 0, defeatedNow: true });
    expect(combat.defeated).toBe(true);
    expect(combat.respawnTimer).toBe(3);
  });

  it('evaluates melee strike range with facing cone and point-blank forgiveness', () => {
    expect(computeTargetInStrikeRange(100, 100, 150, 100, 1, 0, 78).inRange).toBe(true);
    expect(computeTargetInStrikeRange(100, 100, 170, 100, -1, 0, 78).inRange).toBe(false);
    expect(computeTargetInStrikeRange(100, 100, 80, 100, 1, 0, 78).inRange).toBe(true);
    expect(computeTargetInStrikeRange(100, 100, 220, 100, 1, 0, 78).inRange).toBe(false);
  });
});

describe('CombatSystem Runtime Flow & Serialization', () => {
  it('deals melee damage with equipped weapon bonus, defeats enemy, records quest progress, heals with potions, and respawns', () => {
    const bus = new EventBus();
    const entities = new EntityManager(bus);
    const input = new InputManager(bus);
    const coordinates = new CoordinateSystem({ mode: 'topdown-25d' });
    const questEvents: QuestEventPayload[] = [];
    const inventory = new InventorySystem(entities, input, coordinates);
    const quests = new QuestSystem();

    const project = buildDefaultForgeProject();
    const sanctuary = project.scenes[0]!;
    quests.loadState(sanctuary.quests);

    inventory.loadState({
      items: [
        {
          id: 'moonblade_sword',
          name: 'Moonblade',
          category: 'weapon',
          iconKey: 'item_weapon_sword',
          quantity: 1,
          description: 'Radiant blade',
          color: 0x38bdf8,
          attackBonus: 18,
        },
        {
          id: 'starlight_elixir',
          name: 'Starlight Elixir',
          category: 'consumable',
          iconKey: 'item_relic_charm',
          quantity: 2,
          description: 'Heals 45 HP',
          color: 0x34d399,
          healAmount: 45,
        },
      ],
      equipped: { weapon: 'moonblade_sword', key: null, relic: null },
    });

    const combat = new CombatSystem(
      entities,
      input,
      coordinates,
      inventory,
      undefined,
      undefined,
      undefined,
      100,
      undefined,
      (ev) => {
        questEvents.push(ev);
        quests.recordEvent(ev);
      }
    );

    const player = entities.createEntity('Wanderer', 'player');
    player.addComponent(createTransform(100, 100));
    player.addComponent(createMovement({ isPlayerControlled: true }));
    player.addComponent(
      createCombat({ faction: 'player', hp: 100, maxHp: 100, attackDamage: 18, attackRange: 80, attackCooldown: 0.3 })
    );

    const enemy = entities.createEntity('SanctumWarden', 'enemy');
    enemy.addComponent(createTransform(140, 100));
    enemy.addComponent(
      createCombat({ faction: 'enemy', hp: 70, maxHp: 70, attackDamage: 14, attackRange: 52, attackCooldown: 0.5 })
    );

    combat.reset();

    // Verify Moonblade bonus (18 base + 18 weapon = 36 ATK)
    expect(combat.getSnapshot().totalAttackDamage).toBe(36);

    // Enemy counter-attacks player when update runs in range
    combat.update(0.016, true);
    expect(player.getComponent<CombatStatsComponent>('combat')!.hp).toBe(86);

    // Starlight Elixir heals injured player back to 100 and decrements stack
    expect(combat.useBestPotion()).toBe(true);
    expect(player.getComponent<CombatStatsComponent>('combat')!.hp).toBe(100);
    expect(combat.getSnapshot().potionCount).toBe(1);
    // Wasting potion at full HP is prevented
    expect(combat.useBestPotion()).toBe(false);
    expect(combat.getSnapshot().potionCount).toBe(1);

    // First melee strike: 70 - 36 = 34 HP and knocks enemy back
    expect(combat.triggerPlayerAttack(140, 100)).toBe(true);
    expect(enemy.getComponent<CombatStatsComponent>('combat')!.hp).toBe(34);
    expect(enemy.visible).toBe(true);
    const enemyTr = enemy.getComponent<{ type: 'transform'; x: number; y: number }>('transform')!;
    const playerTr = player.getComponent<{ type: 'transform'; x: number; y: number }>('transform')!;
    expect(enemyTr.x).toBeGreaterThan(140);

    // Step in after knockback & land finishing strike
    playerTr.x = enemyTr.x - 40;
    combat.update(0.35, true);
    expect(combat.triggerPlayerAttack(enemyTr.x, enemyTr.y)).toBe(true);
    expect(enemy.getComponent<CombatStatsComponent>('combat')!.defeated).toBe(true);
    expect(enemy.visible).toBe(false);
    expect(questEvents.some((e) => e.type === 'enemy_defeat' && e.targetName === 'SanctumWarden')).toBe(true);
    const wardenObj = quests
      .getState()
      .quests.find((q) => q.id === 'awaken_shrines')
      ?.objectives.find((o) => o.id === 'defeat_sanctum_warden');
    expect(wardenObj?.completed).toBe(true);

    // Player defeat & respawn restores HP & spawn coordinates
    const pCombat = player.getComponent<CombatStatsComponent>('combat')!;
    applyDamage(pCombat, 999);
    expect(pCombat.defeated).toBe(true);
    expect(combat.respawnPlayer()).toBe(true);
    expect(pCombat.defeated).toBe(false);
    expect(pCombat.hp).toBe(100);
  });

  it('round-trips combat stats and item healAmount / attackBonus through SceneSerializer', () => {
    const bus = new EventBus();
    const entities = new EntityManager(bus);

    const warden = entities.createEntity('Warden');
    warden.addComponent(createTransform(640, 420));
    warden.addComponent(
      createCombat({
        faction: 'enemy',
        hp: 95,
        maxHp: 95,
        attackDamage: 16,
        attackRange: 64,
        attackCooldown: 0.9,
        knockback: 130,
        respawnDelay: 12,
      })
    );

    const elixir = entities.createEntity('Elixir');
    elixir.addComponent(createTransform(300, 300));
    elixir.addComponent(
      createItemPickup({
        itemId: 'elixir_plus',
        name: 'Greater Elixir',
        category: 'consumable',
        healAmount: 60,
        attackBonus: 0,
      })
    );

    const serializedWarden = serializeEntity(warden);
    const hydratedWarden = hydrateEntity(serializedWarden, entities);
    const cb = hydratedWarden.getComponent<CombatStatsComponent>('combat');
    expect(cb?.faction).toBe('enemy');
    expect(cb?.maxHp).toBe(95);
    expect(cb?.attackDamage).toBe(16);
    expect(cb?.attackRange).toBe(64);
    expect(cb?.respawnDelay).toBe(12);

    const serializedElixir = serializeEntity(elixir);
    const hydratedElixir = hydrateEntity(serializedElixir, entities);
    expect(hydratedElixir.getComponent<ItemPickupComponent>('itemPickup')?.healAmount).toBe(60);
  });
});
