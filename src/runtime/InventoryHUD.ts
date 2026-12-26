import {
  InventoryEquipSlot,
  InventoryItem,
  InventoryItemCategory,
  InventoryState,
} from '../entities/components';
import { resolvePotionHealAmount, resolveWeaponAttackBonus } from './CombatSystem';
import { canEquipInSlot, getDefaultSlotForCategory } from './InventorySystem';

export type InventoryFilterTab = 'all' | 'key' | 'weapon' | 'items';

export interface InventoryHUDCallbacks {
  onEquipItem: (itemId: string, slot?: InventoryEquipSlot) => void;
  onUnequipSlot: (slot: InventoryEquipSlot) => void;
  onUseItem?: (itemId: string) => void;
  onOpenChange?: (open: boolean) => void;
}

const SLOT_META: Array<{ slot: InventoryEquipSlot; label: string; hint: string }> = [
  { slot: 'weapon', label: 'Weapon', hint: 'Drop weapon' },
  { slot: 'key', label: 'Key', hint: 'Drop key' },
  { slot: 'relic', label: 'Relic / Item', hint: 'Drop item' },
];

export class InventoryHUD {
  private container: HTMLElement | null = null;
  private state: InventoryState = {
    items: [],
    equipped: { weapon: null, key: null, relic: null },
  };
  private isOpen = false;
  private activeFilter: InventoryFilterTab = 'all';
  private selectedItemId: string | null = null;
  private draggingItem: { id: string; category: InventoryItemCategory; fromSlot: InventoryEquipSlot | null } | null = null;

  constructor(private readonly callbacks: InventoryHUDCallbacks) {}

  mount(parent: HTMLElement): void {
    this.unmount();
    const el = document.createElement('div');
    el.className = 'pf-inv-root';
    parent.appendChild(el);
    this.container = el;
    this.render();
  }

  unmount(): void {
    this.container?.remove();
    this.container = null;
  }

  setState(state: InventoryState): void {
    this.state = state;
    if (this.selectedItemId && !state.items.some((i) => i.id === this.selectedItemId)) {
      this.selectedItemId = state.items[0]?.id ?? null;
    } else if (!this.selectedItemId && state.items.length > 0) {
      this.selectedItemId = state.items[0]!.id;
    }
    this.render();
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.callbacks.onOpenChange?.(this.isOpen);
    this.render();
  }

  getOpen(): boolean {
    return this.isOpen;
  }

  toggle(): boolean {
    this.isOpen = !this.isOpen;
    this.callbacks.onOpenChange?.(this.isOpen);
    this.render();
    return this.isOpen;
  }

  private getFilteredItems(): InventoryItem[] {
    if (this.activeFilter === 'all') return this.state.items;
    if (this.activeFilter === 'items') {
      return this.state.items.filter((i) => i.category === 'relic' || i.category === 'consumable');
    }
    return this.state.items.filter((i) => i.category === this.activeFilter);
  }

  private getEquippedSlot(itemId: string): InventoryEquipSlot | null {
    for (const s of ['weapon', 'key', 'relic'] as InventoryEquipSlot[]) {
      if (this.state.equipped[s] === itemId) return s;
    }
    return null;
  }

  private render(): void {
    if (!this.container) return;

    const totalCount = this.state.items.reduce((sum, i) => sum + i.quantity, 0);
    const filtered = this.getFilteredItems();
    const selectedItem = this.state.items.find((i) => i.id === this.selectedItemId) ?? null;
    const selectedSlot = selectedItem ? this.getEquippedSlot(selectedItem.id) : null;

    if (!this.isOpen) {
      // Compact equipped quick-bar so players always see equipped gear at a glance
      this.container.innerHTML = `
        <div class="pf-inv-quickbar" data-inv-quickbar>
          ${SLOT_META.map(({ slot, label }) => {
            const eqId = this.state.equipped[slot];
            const item = eqId ? this.state.items.find((i) => i.id === eqId) : null;
            return `
              <button type="button" class="pf-inv-quickslot ${item ? 'filled' : ''}" data-inv-open title="${
                item ? `${label}: ${escapeAttr(item.name)} (Click to open Inventory)` : `${label}: Empty (Click to open Inventory)`
              }" aria-label="Open Inventory (${label})">
                <span class="pf-inv-quickslot-icon" style="${item ? `color:${numToHex(item.color)}` : ''}">
                  ${item ? categorySvg(item.category) : slotPlaceholderSvg(slot)}
                </span>
                <span class="pf-inv-quickslot-label">${label === 'Relic / Item' ? 'Relic' : label}</span>
              </button>
            `;
          }).join('')}
          <button type="button" class="pf-inv-quicktoggle" data-inv-open aria-label="Open Inventory Panel">
            <span>Bag</span>
            <span class="pf-inv-count">${totalCount}</span>
          </button>
        </div>
      `;
      this.container.querySelectorAll('[data-inv-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.isOpen = true;
          this.callbacks.onOpenChange?.(true);
          this.render();
        });
      });
      return;
    }

    this.container.innerHTML = `
      <aside class="pf-inv-panel" aria-label="Play Mode Inventory">
        <div class="pf-inv-header">
          <div class="pf-inv-title-group">
            <span class="pf-inv-title">Inventory</span>
            <span class="pf-inv-count">${totalCount}</span>
          </div>
          <button type="button" class="pf-icon-btn" data-inv-close aria-label="Close Inventory" title="Close (I)">&times;</button>
        </div>

        <div class="pf-inv-section">
          <div class="pf-inv-section-label">Equipped Loadout <span class="pf-inv-drag-hint">Drag items into slots</span></div>
          <div class="pf-inv-equip-row">
            ${SLOT_META.map(({ slot, label, hint }) => {
              const eqId = this.state.equipped[slot];
              const item = eqId ? this.state.items.find((i) => i.id === eqId) : null;
              return `
                <div class="pf-inv-slot ${item ? 'filled' : ''}" data-inv-slot="${slot}" aria-label="${label} slot">
                  <span class="pf-inv-slot-title">${label}</span>
                  ${
                    item
                      ? `<button type="button" class="pf-inv-slot-item" draggable="true" data-inv-slot-item="${escapeAttr(item.id)}" data-inv-slot-cat="${item.category}" data-inv-from-slot="${slot}" title="Click or drag out to unequip ${escapeAttr(item.name)}">
                           <span class="pf-inv-icon" style="color:${numToHex(item.color)}">${categorySvg(item.category)}</span>
                           <span class="pf-inv-slot-name">${escapeHtml(item.name)}</span>
                         </button>`
                      : `<div class="pf-inv-slot-empty">
                           <span class="pf-inv-icon-muted">${slotPlaceholderSvg(slot)}</span>
                           <span>${hint}</span>
                         </div>`
                  }
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="pf-inv-tabs" role="tablist" aria-label="Inventory Categories">
          ${(
            [
              ['all', 'All'],
              ['key', 'Keys'],
              ['weapon', 'Weapons'],
              ['items', 'Items'],
            ] as Array<[InventoryFilterTab, string]>
          )
            .map(
              ([tab, label]) =>
                `<button type="button" role="tab" aria-selected="${this.activeFilter === tab}" class="pf-inv-tab ${
                  this.activeFilter === tab ? 'active' : ''
                }" data-inv-filter="${tab}">${label}</button>`
            )
            .join('')}
        </div>

        <div class="pf-inv-bag" data-inv-bag>
          ${
            filtered.length === 0
              ? `<div class="pf-inv-empty">No ${
                  this.activeFilter === 'all' ? 'items' : this.activeFilter === 'items' ? 'consumables or relics' : `${this.activeFilter}s`
                } collected yet.</div>`
              : `<div class="pf-inv-grid">
                  ${filtered
                    .map((item) => {
                      const eqSlot = this.getEquippedSlot(item.id);
                      const isSel = selectedItem?.id === item.id;
                      const hex = numToHex(item.color);
                      return `
                        <button
                          type="button"
                          class="pf-inv-card ${isSel ? 'selected' : ''} ${eqSlot ? 'equipped' : ''}"
                          draggable="true"
                          data-inv-item="${escapeAttr(item.id)}"
                          data-inv-cat="${item.category}"
                          title="${escapeAttr(item.name)} — Drag to equip or double-click"
                          aria-label="${escapeAttr(item.name)}, quantity ${item.quantity}${eqSlot ? `, equipped in ${eqSlot}` : ''}"
                        >
                          <div class="pf-inv-card-top">
                            <span class="pf-inv-icon" style="color:${hex}">${categorySvg(item.category)}</span>
                            ${item.quantity > 1 ? `<span class="pf-inv-qty">&times;${item.quantity}</span>` : ''}
                          </div>
                          <span class="pf-inv-card-name">${escapeHtml(item.name)}</span>
                          <span class="pf-inv-card-meta">${eqSlot ? `Equipped` : categoryLabel(item.category)}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        ${
          selectedItem
            ? `<div class="pf-inv-detail">
                <div class="pf-inv-detail-head">
                  <span class="pf-inv-detail-icon" style="color:${numToHex(selectedItem.color)}">${categorySvg(selectedItem.category)}</span>
                  <div class="pf-inv-detail-meta">
                    <div class="pf-inv-detail-name">${escapeHtml(selectedItem.name)}</div>
                    <div class="pf-inv-detail-cat">${categoryLabel(selectedItem.category)} &middot; Qty ${selectedItem.quantity}${
                      selectedItem.category === 'weapon'
                        ? ` &middot; +${resolveWeaponAttackBonus(selectedItem)} ATK`
                        : selectedItem.category === 'consumable'
                        ? ` &middot; +${resolvePotionHealAmount(selectedItem)} HP`
                        : ''
                    }</div>
                  </div>
                </div>
                <p class="pf-inv-detail-desc">${escapeHtml(selectedItem.description)}</p>
                <div class="pf-inv-detail-actions">
                  ${
                    selectedItem.category === 'consumable'
                      ? `<button type="button" class="pf-rt-btn pf-inv-use-btn" data-inv-use="${escapeAttr(selectedItem.id)}">Use (+${resolvePotionHealAmount(selectedItem)} HP)</button>`
                      : ''
                  }
                  ${
                    selectedSlot
                      ? `<button type="button" class="pf-rt-btn" data-inv-unequip="${selectedSlot}">Unequip (${selectedSlot})</button>`
                      : `<button type="button" class="pf-rt-btn pf-inv-equip-btn" data-inv-equip="${escapeAttr(selectedItem.id)}">Equip to ${slotDisplayLabel(getDefaultSlotForCategory(selectedItem.category))}</button>`
                  }
                </div>
              </div>`
            : `<div class="pf-inv-detail pf-inv-detail-empty">Select an item to inspect or drag it onto an equipment slot.</div>`
        }
      </aside>
    `;

    this.wirePanelListeners();
  }

  private wirePanelListeners(): void {
    if (!this.container) return;

    this.container.querySelector('[data-inv-close]')?.addEventListener('click', () => {
      this.isOpen = false;
      this.callbacks.onOpenChange?.(false);
      this.render();
    });

    this.container.querySelectorAll('[data-inv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilter = (btn.getAttribute('data-inv-filter') as InventoryFilterTab) ?? 'all';
        this.render();
      });
    });

    // Item cards: select, double-click quick equip/unequip, drag start
    this.container.querySelectorAll<HTMLElement>('[data-inv-item]').forEach((card) => {
      const id = card.getAttribute('data-inv-item') ?? '';
      const cat = (card.getAttribute('data-inv-cat') as InventoryItemCategory) ?? 'relic';

      card.addEventListener('click', () => {
        this.selectedItemId = id;
        this.render();
      });

      card.addEventListener('dblclick', () => {
        const eq = this.getEquippedSlot(id);
        if (eq) this.callbacks.onUnequipSlot(eq);
        else this.callbacks.onEquipItem(id, getDefaultSlotForCategory(cat));
      });

      card.addEventListener('dragstart', (ev) => {
        this.draggingItem = { id, category: cat, fromSlot: null };
        ev.dataTransfer?.setData('text/plain', id);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
        this.highlightCompatibleSlots(cat);
      });

      card.addEventListener('dragend', () => {
        this.draggingItem = null;
        this.clearSlotHighlights();
      });
    });

    // Equipped slot items: click to unequip or drag out to bag
    this.container.querySelectorAll<HTMLElement>('[data-inv-slot-item]').forEach((btn) => {
      const id = btn.getAttribute('data-inv-slot-item') ?? '';
      const cat = (btn.getAttribute('data-inv-slot-cat') as InventoryItemCategory) ?? 'relic';
      const slot = btn.getAttribute('data-inv-from-slot') as InventoryEquipSlot;

      btn.addEventListener('click', () => {
        this.selectedItemId = id;
        this.callbacks.onUnequipSlot(slot);
      });

      btn.addEventListener('dragstart', (ev) => {
        this.draggingItem = { id, category: cat, fromSlot: slot };
        ev.dataTransfer?.setData('text/plain', id);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
        this.highlightCompatibleSlots(cat);
      });

      btn.addEventListener('dragend', () => {
        this.draggingItem = null;
        this.clearSlotHighlights();
      });
    });

    // Equipment slot drop targets
    this.container.querySelectorAll<HTMLElement>('[data-inv-slot]').forEach((slotEl) => {
      const slot = slotEl.getAttribute('data-inv-slot') as InventoryEquipSlot;

      slotEl.addEventListener('dragover', (ev) => {
        const drag = this.draggingItem;
        if (!drag || !canEquipInSlot(drag.category, slot)) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
        slotEl.classList.add('pf-inv-slot-over');
      });

      slotEl.addEventListener('dragleave', () => {
        slotEl.classList.remove('pf-inv-slot-over');
      });

      slotEl.addEventListener('drop', (ev) => {
        ev.preventDefault();
        slotEl.classList.remove('pf-inv-slot-over');
        const id = this.draggingItem?.id ?? ev.dataTransfer?.getData('text/plain') ?? '';
        this.draggingItem = null;
        this.clearSlotHighlights();
        if (!id) return;
        const item = this.state.items.find((i) => i.id === id);
        if (!item || !canEquipInSlot(item.category, slot)) return;
        this.selectedItemId = id;
        this.callbacks.onEquipItem(id, slot);
      });
    });

    // Bag drop target to unequip dragged slot item
    const bagEl = this.container.querySelector<HTMLElement>('[data-inv-bag]');
    bagEl?.addEventListener('dragover', (ev) => {
      if (this.draggingItem?.fromSlot) {
        ev.preventDefault();
        bagEl.classList.add('pf-inv-bag-over');
      }
    });
    bagEl?.addEventListener('dragleave', () => {
      bagEl.classList.remove('pf-inv-bag-over');
    });
    bagEl?.addEventListener('drop', (ev) => {
      ev.preventDefault();
      bagEl.classList.remove('pf-inv-bag-over');
      const fromSlot = this.draggingItem?.fromSlot;
      this.draggingItem = null;
      this.clearSlotHighlights();
      if (fromSlot) this.callbacks.onUnequipSlot(fromSlot);
    });

    this.container.querySelector('[data-inv-use]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-inv-use');
      if (id) this.callbacks.onUseItem?.(id);
    });

    this.container.querySelector('[data-inv-equip]')?.addEventListener('click', (ev) => {
      const id = (ev.currentTarget as HTMLElement).getAttribute('data-inv-equip');
      if (id) this.callbacks.onEquipItem(id);
    });

    this.container.querySelector('[data-inv-unequip]')?.addEventListener('click', (ev) => {
      const slot = (ev.currentTarget as HTMLElement).getAttribute('data-inv-unequip') as InventoryEquipSlot | null;
      if (slot) this.callbacks.onUnequipSlot(slot);
    });
  }

  private highlightCompatibleSlots(category: InventoryItemCategory): void {
    this.container?.querySelectorAll<HTMLElement>('[data-inv-slot]').forEach((slotEl) => {
      const slot = slotEl.getAttribute('data-inv-slot') as InventoryEquipSlot;
      if (canEquipInSlot(category, slot)) {
        slotEl.classList.add('pf-inv-slot-valid');
        slotEl.classList.remove('pf-inv-slot-invalid');
      } else {
        slotEl.classList.add('pf-inv-slot-invalid');
        slotEl.classList.remove('pf-inv-slot-valid');
      }
    });
  }

  private clearSlotHighlights(): void {
    this.container?.querySelectorAll<HTMLElement>('[data-inv-slot]').forEach((slotEl) => {
      slotEl.classList.remove('pf-inv-slot-valid', 'pf-inv-slot-invalid', 'pf-inv-slot-over');
    });
    this.container?.querySelector('[data-inv-bag]')?.classList.remove('pf-inv-bag-over');
  }
}

function categoryLabel(cat: InventoryItemCategory): string {
  if (cat === 'key') return 'Key';
  if (cat === 'weapon') return 'Weapon';
  if (cat === 'consumable') return 'Consumable';
  return 'Relic';
}

function slotDisplayLabel(slot: InventoryEquipSlot): string {
  if (slot === 'weapon') return 'Weapon';
  if (slot === 'key') return 'Key';
  return 'Relic';
}

function categorySvg(cat: InventoryItemCategory): string {
  if (cat === 'key') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 9.2-9.2"/><path d="m17 6 3 3"/><path d="m14.5 8.5 2.5 2.5"/></svg>`;
  }
  if (cat === 'weapon') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/></svg>`;
  }
  if (cat === 'consumable') {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3h4"/><path d="M12 3v5"/><path d="M9 8h6l3 7a4 4 0 0 1-3.7 5.5H9.7A4 4 0 0 1 6 15l3-7Z"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 20 12 12 22 4 12 12 2"/><circle cx="12" cy="12" r="2.5"/></svg>`;
}

function slotPlaceholderSvg(slot: InventoryEquipSlot): string {
  if (slot === 'key') return categorySvg('key');
  if (slot === 'weapon') return categorySvg('weapon');
  return categorySvg('relic');
}

function numToHex(num: number): string {
  return `#${(num >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
