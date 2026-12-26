import { AudioManager } from '../audio/AudioManager';
import { ParticleSystem } from '../effects/Particles/ParticleSystem';
import {
  createEmptyInventoryState,
  InventoryEquipSlot,
  InventoryItem,
  InventoryItemCategory,
  InventoryState,
  ItemPickupComponent,
  MovementComponent,
  TransformComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { EntityManager } from '../entities/EntityManager';
import { InputManager } from '../input/InputManager';
import { CoordinateSystem } from '../world/CoordinateSystem';

export interface ActivePickupPrompt {
  entityId: number;
  itemId: string;
  name: string;
  prompt: string;
}

export function getDefaultSlotForCategory(category: InventoryItemCategory): InventoryEquipSlot {
  if (category === 'weapon') return 'weapon';
  if (category === 'key') return 'key';
  return 'relic';
}

export function canEquipInSlot(category: InventoryItemCategory, slot: InventoryEquipSlot): boolean {
  if (slot === 'weapon') return category === 'weapon';
  if (slot === 'key') return category === 'key';
  return category === 'relic' || category === 'consumable';
}

export function cloneInventoryState(state?: InventoryState | null): InventoryState {
  if (!state) return createEmptyInventoryState();
  return {
    items: state.items.map((item) => ({ ...item })),
    equipped: {
      weapon: state.equipped?.weapon ?? null,
      key: state.equipped?.key ?? null,
      relic: state.equipped?.relic ?? null,
    },
  };
}

export class InventorySystem {
  private state: InventoryState = createEmptyInventoryState();
  private listeners = new Set<(state: InventoryState) => void>();
  private activePrompt: ActivePickupPrompt | null = null;
  private pickupCooldown = 0;

  constructor(
    private readonly entities: EntityManager,
    private readonly input: InputManager,
    private readonly coordinates: CoordinateSystem,
    private readonly audio?: AudioManager,
    private readonly particles?: ParticleSystem,
    private readonly onNotify?: (message: string) => void,
    private readonly maxParticles = 320,
    private readonly onItemCollected?: (itemId: string, itemName: string) => void
  ) {}

  subscribe(cb: (state: InventoryState) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snap = this.getState();
    for (const cb of this.listeners) cb(snap);
  }

  getState(): InventoryState {
    return cloneInventoryState(this.state);
  }

  getItems(): InventoryItem[] {
    return this.state.items.map((item) => ({ ...item }));
  }

  getTotalItemCount(): number {
    return this.state.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  getEquippedItem(slot: InventoryEquipSlot): InventoryItem | null {
    const id = this.state.equipped[slot];
    if (!id) return null;
    const found = this.state.items.find((it) => it.id === id);
    return found ? { ...found } : null;
  }

  getEquippedSlotForItem(itemId: string): InventoryEquipSlot | null {
    const slots: InventoryEquipSlot[] = ['weapon', 'key', 'relic'];
    for (const slot of slots) {
      if (this.state.equipped[slot] === itemId) return slot;
    }
    return null;
  }

  getActivePrompt(): ActivePickupPrompt | null {
    return this.activePrompt;
  }

  loadState(nextState?: InventoryState | null): void {
    this.state = cloneInventoryState(nextState);
    // Sanitize equipped refs if an item ID no longer exists in items
    const validIds = new Set(this.state.items.map((i) => i.id));
    (['weapon', 'key', 'relic'] as InventoryEquipSlot[]).forEach((slot) => {
      const ref = this.state.equipped[slot];
      if (ref && !validIds.has(ref)) {
        this.state.equipped[slot] = null;
      }
    });
    this.activePrompt = null;
    this.emit();
  }

  reset(): void {
    this.activePrompt = null;
    this.pickupCooldown = 0;
  }

  clear(): void {
    this.state = createEmptyInventoryState();
    this.activePrompt = null;
    this.pickupCooldown = 0;
    this.emit();
  }

  addItem(item: InventoryItem): void {
    const qty = Math.max(1, Math.floor(item.quantity));
    const existing = this.state.items.find((it) => it.id === item.id);
    if (existing) {
      existing.quantity += qty;
    } else {
      this.state.items.push({ ...item, quantity: qty });
    }
    this.emit();
  }

  removeItem(itemId: string, quantity = 1): boolean {
    const idx = this.state.items.findIndex((it) => it.id === itemId);
    if (idx < 0) return false;
    const item = this.state.items[idx]!;
    item.quantity -= Math.max(1, Math.floor(quantity));
    if (item.quantity <= 0) {
      this.state.items.splice(idx, 1);
      (['weapon', 'key', 'relic'] as InventoryEquipSlot[]).forEach((slot) => {
        if (this.state.equipped[slot] === itemId) {
          this.state.equipped[slot] = null;
        }
      });
    }
    this.emit();
    return true;
  }

  equipItem(itemId: string, targetSlot?: InventoryEquipSlot): boolean {
    const item = this.state.items.find((it) => it.id === itemId);
    if (!item) return false;
    const slot = targetSlot ?? getDefaultSlotForCategory(item.category);
    if (!canEquipInSlot(item.category, slot)) return false;

    // Remove item from any other slot first
    (['weapon', 'key', 'relic'] as InventoryEquipSlot[]).forEach((s) => {
      if (this.state.equipped[s] === itemId) this.state.equipped[s] = null;
    });
    this.state.equipped[slot] = itemId;
    this.emit();
    return true;
  }

  unequipSlot(slot: InventoryEquipSlot): boolean {
    if (!this.state.equipped[slot]) return false;
    this.state.equipped[slot] = null;
    this.emit();
    return true;
  }

  private findPlayer(): Entity | undefined {
    const tagged = this.entities.findByTag('player')[0];
    if (tagged) return tagged;
    return this.entities.getAll().find((e) => e.getComponent<MovementComponent>('movement')?.isPlayerControlled);
  }

  update(dt: number, active: boolean): boolean {
    this.activePrompt = null;
    if (!active) return false;

    this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
    const player = this.findPlayer();
    const pTr = player?.getComponent<TransformComponent>('transform');
    if (!player || !pTr) return false;

    const pProj = this.coordinates.project25D(pTr.x, pTr.y, 0);
    const interactPressed = this.input.wasActionJustPressed('interact');
    let nearest: { entity: Entity; pickup: ItemPickupComponent; dist: number } | null = null;
    let collectedAny = false;

    for (const ent of this.entities.getAll()) {
      if (!ent.active || !ent.visible) continue;
      const pickup = ent.getComponent<ItemPickupComponent>('itemPickup');
      const tr = ent.getComponent<TransformComponent>('transform');
      if (!pickup || !tr || pickup.collected) continue;

      const iProj = this.coordinates.project25D(tr.x, tr.y, 0);
      const dist = Math.hypot(pProj.x - iProj.x, pProj.y - iProj.y);
      if (dist > pickup.radius) continue;

      if (pickup.autoPickup && this.pickupCooldown <= 0) {
        this.collectEntity(ent, pickup, tr);
        collectedAny = true;
        continue;
      }

      if (!nearest || dist < nearest.dist) {
        nearest = { entity: ent, pickup, dist };
      }
    }

    if (nearest) {
      if (interactPressed && this.pickupCooldown <= 0) {
        const tr = nearest.entity.getComponent<TransformComponent>('transform');
        this.collectEntity(nearest.entity, nearest.pickup, tr);
        collectedAny = true;
      } else {
        this.activePrompt = {
          entityId: nearest.entity.id,
          itemId: nearest.pickup.itemId,
          name: nearest.pickup.name,
          prompt: `Collect ${nearest.pickup.name} [E]`,
        };
      }
    }

    return collectedAny;
  }

  collectEntity(entity: Entity, pickup: ItemPickupComponent, tr?: TransformComponent): void {
    pickup.collected = true;
    entity.visible = false;
    this.pickupCooldown = 0.08;

    this.addItem({
      id: pickup.itemId,
      name: pickup.name,
      category: pickup.category,
      iconKey: pickup.iconKey,
      quantity: pickup.quantity,
      description: pickup.description,
      color: pickup.color,
      healAmount: pickup.healAmount,
      attackBonus: pickup.attackBonus,
    });

    if (tr && this.particles) {
      const p = this.coordinates.project25D(tr.x, tr.y, tr.z);
      this.particles.emitBurst(p.x, p.y - 18, pickup.color, 18, this.maxParticles);
    }
    this.audio?.play('shrine_activate');
    const qtyText = pickup.quantity > 1 ? ` (x${pickup.quantity})` : '';
    this.onNotify?.(`Collected ${pickup.name}${qtyText}`);
    this.onItemCollected?.(pickup.itemId, pickup.name);
  }
}
