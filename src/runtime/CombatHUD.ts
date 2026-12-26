import { World } from '../world/World';
import { CombatHudSnapshot } from './CombatSystem';

export interface CombatHUDCallbacks {
  onAttack: () => void;
  onUsePotion: () => void;
  onRespawn: () => void;
  onRestart: () => void;
}

export class CombatHUD {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private vitalsEl: HTMLElement | null = null;
  private hpTextEl: HTMLElement | null = null;
  private hpFillEl: HTMLElement | null = null;
  private atkEl: HTMLElement | null = null;
  private weaponEl: HTMLElement | null = null;
  private atkBtnEl: HTMLButtonElement | null = null;
  private atkCdEl: HTMLElement | null = null;
  private healBtnEl: HTMLButtonElement | null = null;
  private healCountEl: HTMLElement | null = null;
  private defeatEl: HTMLElement | null = null;

  constructor(private readonly callbacks: CombatHUDCallbacks) {}

  mount(parent: HTMLElement): void {
    this.unmount();

    const root = document.createElement('div');
    root.className = 'pf-combat-root';
    root.innerHTML = `
      <canvas class="pf-combat-canvas" data-combat-canvas></canvas>
      <div class="pf-combat-vitals hidden" data-combat-hud>
        <div class="pf-combat-hp-row">
          <div class="pf-combat-hp-labels">
            <span class="pf-combat-label">VITALS</span>
            <span class="pf-combat-hp-text pf-num" data-combat-hp-text>100 / 100 HP</span>
          </div>
          <div class="pf-combat-hp-track">
            <div class="pf-combat-hp-fill" data-combat-hp-fill style="width:100%"></div>
          </div>
        </div>
        <div class="pf-combat-meta-row">
          <div class="pf-combat-gear">
            <span class="pf-combat-weapon" data-combat-weapon>Wayfarer Dagger</span>
            <span class="pf-combat-atk pf-num" data-combat-atk>26 ATK</span>
          </div>
          <div class="pf-combat-actions">
            <button type="button" class="pf-combat-btn pf-combat-btn-atk" data-combat-attack-btn title="Melee Strike (J / Left Click)">
              <span class="pf-combat-btn-cd" data-combat-atk-cd style="width:0%"></span>
              <span class="pf-combat-btn-lbl">Strike <kbd>J</kbd></span>
            </button>
            <button type="button" class="pf-combat-btn pf-combat-btn-heal" data-combat-heal-btn title="Drink Healing Potion (H)">
              <span class="pf-combat-btn-lbl" data-combat-heal-label>Potion <kbd>H</kbd></span>
              <span class="pf-combat-potion-qty pf-num" data-combat-potion-qty>1</span>
            </button>
          </div>
        </div>
      </div>
      <div class="pf-combat-defeat hidden" data-combat-defeat role="dialog" aria-label="Player Defeated">
        <div class="pf-combat-defeat-card">
          <div class="pf-combat-defeat-eyebrow">DEFEATED IN BATTLE</div>
          <h3 class="pf-combat-defeat-title">Sanctuary Spirit Shattered</h3>
          <p class="pf-combat-defeat-desc">Rise again at the Moonstone Sanctuary or restart the encounter.</p>
          <div class="pf-combat-defeat-actions">
            <button type="button" class="pf-rt-btn pf-combat-respawn-btn" data-combat-respawn-btn>Respawn at Sanctuary [R]</button>
            <button type="button" class="pf-rt-btn" data-combat-restart-btn>Restart Scene</button>
          </div>
        </div>
      </div>
    `;

    parent.appendChild(root);
    this.root = root;
    this.canvas = root.querySelector('[data-combat-canvas]');
    this.vitalsEl = root.querySelector('[data-combat-hud]');
    this.hpTextEl = root.querySelector('[data-combat-hp-text]');
    this.hpFillEl = root.querySelector('[data-combat-hp-fill]');
    this.atkEl = root.querySelector('[data-combat-atk]');
    this.weaponEl = root.querySelector('[data-combat-weapon]');
    this.atkBtnEl = root.querySelector('[data-combat-attack-btn]');
    this.atkCdEl = root.querySelector('[data-combat-atk-cd]');
    this.healBtnEl = root.querySelector('[data-combat-heal-btn]');
    this.healCountEl = root.querySelector('[data-combat-potion-qty]');
    this.defeatEl = root.querySelector('[data-combat-defeat]');

    this.atkBtnEl?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onAttack();
    });
    this.healBtnEl?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUsePotion();
    });
    root.querySelector('[data-combat-respawn-btn]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onRespawn();
    });
    root.querySelector('[data-combat-restart-btn]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onRestart();
    });
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.canvas = null;
    this.vitalsEl = null;
    this.hpTextEl = null;
    this.hpFillEl = null;
    this.atkEl = null;
    this.weaponEl = null;
    this.atkBtnEl = null;
    this.atkCdEl = null;
    this.healBtnEl = null;
    this.healCountEl = null;
    this.defeatEl = null;
  }

  clear(): void {
    if (this.canvas) {
      const ctx = this.canvas.getContext('2d');
      ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    this.vitalsEl?.classList.add('hidden');
    this.defeatEl?.classList.add('hidden');
  }

  update(snap: CombatHudSnapshot, world: World): void {
    if (!this.root) return;

    this.vitalsEl?.classList.toggle('hidden', !snap.hasPlayerCombat);
    this.defeatEl?.classList.toggle('hidden', !snap.playerDefeated);

    if (snap.hasPlayerCombat) {
      const pct = snap.playerMaxHp > 0 ? Math.max(0, Math.min(100, (snap.playerHp / snap.playerMaxHp) * 100)) : 0;
      if (this.hpTextEl) {
        this.hpTextEl.textContent = `${Math.ceil(snap.playerHp)} / ${Math.round(snap.playerMaxHp)} HP`;
      }
      if (this.hpFillEl) {
        this.hpFillEl.style.width = `${pct.toFixed(1)}%`;
        this.hpFillEl.classList.toggle('low', pct <= 30);
        this.hpFillEl.classList.toggle('mid', pct > 30 && pct <= 60);
      }
      if (this.weaponEl) {
        this.weaponEl.textContent = snap.weaponName;
      }
      if (this.atkEl) {
        this.atkEl.textContent = `${snap.totalAttackDamage} ATK`;
      }
      if (this.atkCdEl) {
        this.atkCdEl.style.width = `${Math.round(snap.attackCooldownRatio * 100)}%`;
      }
      if (this.atkBtnEl) {
        this.atkBtnEl.disabled = snap.playerDefeated || snap.attackCooldownRatio > 0.04;
      }
      if (this.healCountEl) {
        this.healCountEl.textContent = String(snap.potionCount);
      }
      if (this.healBtnEl) {
        const canHeal = !snap.playerDefeated && snap.potionCount > 0 && snap.playerHp < snap.playerMaxHp;
        this.healBtnEl.disabled = snap.potionCount <= 0 || snap.playerDefeated;
        this.healBtnEl.classList.toggle('ready', canHeal);
        this.healBtnEl.title = snap.potionName
          ? `Drink ${snap.potionName} (+${snap.potionHealAmount} HP) [H]`
          : 'No healing potions in inventory [H]';
      }
    }

    this.drawWorldOverlay(snap, world);
  }

  private drawWorldOverlay(snap: CombatHudSnapshot, world: World): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const cam = world.camera;
    const zoom = cam.zoom;

    // 1. Melee slash arcs
    for (const arc of snap.slashArcs) {
      const t = Math.max(0, Math.min(1, arc.age / Math.max(0.01, arc.duration)));
      const p = world.coordinates.worldToScreen(arc.worldX, arc.worldY, cam, 0);
      const ang = Math.atan2(arc.dirY, arc.dirX);
      const radius = Math.max(22, arc.range * 0.72 * zoom);
      const sweep = 1.65;

      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.88;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = Math.max(3, (1 - t * 0.55) * 9 * zoom);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, ang - sweep * 0.5, ang + sweep * 0.5);
      ctx.stroke();

      ctx.globalAlpha = (1 - t) * 0.65;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, 2.5 * zoom);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 0.92, ang - sweep * 0.42, ang + sweep * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Enemy HP bars projected above each living enemy
    for (const enemy of snap.enemies) {
      const p = world.coordinates.worldToScreen(enemy.worldX, enemy.worldY, cam, enemy.worldZ);
      const barW = Math.round(62 * Math.min(1.25, Math.max(0.8, zoom)));
      const barH = 6;
      const bx = Math.round(p.x - barW * 0.5);
      const by = Math.round(p.y - 68 * Math.min(1.25, Math.max(0.75, zoom)));
      const ratio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 0;

      ctx.save();
      ctx.font = 'bold 10px Inter, system-ui, sans-serif';
      const label = `${enemy.name}`;
      const hpTag = `${Math.ceil(enemy.hp)}/${Math.round(enemy.maxHp)}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(11, 13, 18, 0.84)';
      ctx.fillRect(bx - 4, by - 14, barW + 8, 12);
      ctx.fillStyle = enemy.hitFlash ? '#fef08a' : '#fecdd3';
      ctx.fillText(label, p.x, by - 5);

      ctx.fillStyle = 'rgba(11, 13, 18, 0.92)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = enemy.hitFlash ? '#fbbf24' : '#f43f5e';
      ctx.fillRect(bx, by, Math.round(barW * ratio), barH);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);

      ctx.font = '600 9px JetBrains Mono, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(hpTag, p.x, by + barH + 10);
      ctx.restore();
    }

    // 3. Floating damage & heal numbers
    for (const ft of snap.floatingTexts) {
      const t = Math.max(0, Math.min(1, ft.age / Math.max(0.01, ft.duration)));
      const p = world.coordinates.worldToScreen(ft.worldX, ft.worldY, cam, ft.worldZ);
      ctx.save();
      ctx.globalAlpha = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
      ctx.font = '800 13px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(9, 11, 15, 0.92)';
      ctx.strokeText(ft.text, p.x, p.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, p.x, p.y);
      ctx.restore();
    }
  }
}
