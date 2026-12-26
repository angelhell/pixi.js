import { CollisionLayerName } from '../physics/CollisionLayers';
import { RenderLayerId } from '../rendering/RenderLayers';
import {
  AnimationComponent,
  BehaviorTreeAction,
  BehaviorTreeComposite,
  BehaviorTreeCondition,
  buildDefaultBehaviorTree,
  ColliderComponent,
  CombatFaction,
  CombatStatsComponent,
  createCollider,
  createCombat,
  createDepth,
  createDoor,
  createItemPickup,
  createLightEmitter,
  createNpcAgent,
  createParticleEmitter,
  createSprite,
  createTriggerVolume,
  DepthComponent,
  DoorAnimationStyle,
  DoorComponent,
  InventoryItemCategory,
  ItemPickupComponent,
  LightEmitterComponent,
  NpcAgentComponent,
  NpcBehaviorMode,
  NpcInteractAction,
  NpcRole,
  NpcRouteMode,
  PARTICLE_EMITTER_PRESETS,
  ParticleEmitterComponent,
  ParticleEmitterPreset,
  SpriteComponent,
  TransformComponent,
  TriggerAction,
  TriggerMode,
  TriggerVolumeComponent,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import { ColorGradePreset } from '../rendering/Filters/ColorGradingFilter';
import { serializeEntity, SerializedScene } from '../world/SceneSerializer';
import { DialogueTreeEditor } from './DialogueTreeEditor';
import { EditorStore } from './EditorStore';
import { findNearestAlignTargets } from './GizmoSnap';

const RENDER_LAYERS: RenderLayerId[] = [
  'ground',
  'decals',
  'shadows',
  'world25D',
  'foreground',
  'lighting',
];

const COLLISION_LAYERS: CollisionLayerName[] = [
  'DEFAULT',
  'PLAYER',
  'WORLD_STATIC',
  'PROP',
  'TRIGGER',
];

export class Inspector {
  private root: HTMLElement | null = null;
  private unsub: (() => void) | null = null;
  private lastRenderedEntityId: number | null = null;
  private readonly dialogueTreeEditor: DialogueTreeEditor;

  constructor(private readonly store: EditorStore) {
    this.dialogueTreeEditor = new DialogueTreeEditor(store);
  }

  mount(parent: HTMLElement): void {
    this.root = parent;
    this.unsub = this.store.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsub?.();
    this.unsub = null;
    this.root = null;
  }

  private render(): void {
    if (!this.root) return;
    const entity = this.store.getSelectedEntity();

    if (!entity) {
      this.lastRenderedEntityId = null;
      this.renderSceneInspector();
      return;
    }

    const prevBody = this.root.querySelector<HTMLElement>('.pf-panel-body');
    const savedScrollTop =
      this.lastRenderedEntityId === entity.id && prevBody ? prevBody.scrollTop : 0;
    this.lastRenderedEntityId = entity.id;

    const tr = entity.getComponent<TransformComponent>('transform');
    const spr = entity.getComponent<SpriteComponent>('sprite');
    const depth = entity.getComponent<DepthComponent>('depth');
    const col = entity.getComponent<ColliderComponent>('collider');
    const light = entity.getComponent<LightEmitterComponent>('lightEmitter');
    const emitter = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
    const trigger = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
    const door = entity.getComponent<DoorComponent>('door');
    const pickup = entity.getComponent<ItemPickupComponent>('itemPickup');
    const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
    const combat = entity.getComponent<CombatStatsComponent>('combat');
    const anim = entity.getComponent<AnimationComponent>('animation');

    const textureKeys = this.store.services.renderer.textures.listIds();
    const isTexMissing = spr ? !this.store.services.renderer.textures.has(spr.textureKey) : false;

    const allEntities = this.store.services.entities.getAll();
    const candidateParents = allEntities.filter(
      (p) => p.id !== entity.id && !this.store.services.entities.isDescendantOf(p.id, entity.id)
    );
    const candidateTargets = allEntities
      .filter((t) => t.id !== entity.id)
      .sort((a, b) => Number(b.hasComponent('door')) - Number(a.hasComponent('door')) || a.name.localeCompare(b.name));

    const snapEnabled = this.store.isSnapEnabled();
    const guidesEnabled = this.store.isAlignGuidesEnabled();
    const gridSize = this.store.getGridSize();
    const isIso = this.store.services.world.getProjectionMode() === 'isometric';
    const snapCandidates = tr ? this.store.getSnapCandidatesForEntity(entity.id, trigger?.targetEntityId ?? null) : [];
    const entityWt = tr ? this.store.services.entities.getWorldTransform(entity) : { x: 0, y: 0, z: 0 };
    const alignSuggestions = tr
      ? findNearestAlignTargets(
          { id: entity.id, x: entityWt.x, y: entityWt.y },
          snapCandidates,
          trigger?.targetEntityId ?? null
        )
      : { bestX: null, bestY: null };
    const portalAlignSuggestions =
      trigger && trigger.action === 'teleport' && !trigger.portalUseEntityTarget
        ? findNearestAlignTargets(
            { id: entity.id, x: trigger.portalTargetX, y: trigger.portalTargetY },
            snapCandidates,
            trigger.targetEntityId
          )
        : { bestX: null, bestY: null };

    this.root.innerHTML = `
      <div class="pf-panel-header">
        <span>Inspector</span>
        <div class="flex items-center gap-2">
          <button class="pf-btn pf-btn-surface !h-[20px]" data-ins-scene title="Inspect Scene Atmosphere &amp; World">Scene</button>
          <span class="pf-num text-[10px] text-blue-400">ID #${entity.id}</span>
        </div>
      </div>
      <div class="pf-panel-body !p-0">
        <div class="pf-section">
          <div class="pf-section-title"><span>Entity</span></div>
          <div class="pf-field-row">
            <span class="pf-field-label">Name</span>
            <input class="pf-input" type="text" value="${escapeAttr(entity.name)}" data-ins="name" />
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Tag / Folder</span>
            <div class="grid grid-cols-2 gap-1.5">
              <input class="pf-input" type="text" value="${escapeAttr(entity.tag)}" data-ins="tag" />
              <input class="pf-input" type="text" value="${escapeAttr(entity.folder)}" data-ins="folder" />
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Parent</span>
            <select class="pf-select" data-ins="parent">
              <option value="">None (Root)</option>
              ${candidateParents
                .map(
                  (p) =>
                    `<option value="${p.id}" ${entity.parentId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="flex items-center gap-4 text-[11px] pt-1">
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" ${entity.visible ? 'checked' : ''} data-ins="visible" /> Visible
            </label>
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" ${entity.locked ? 'checked' : ''} data-ins="locked" /> Locked
            </label>
          </div>
        </div>

        ${
          tr
            ? `<div class="pf-section">
                <div class="pf-section-title"><span>Transform</span></div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Position (X/Y)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="1" value="${tr.x}" data-ins="tx" />
                    <input class="pf-input" type="number" step="1" value="${tr.y}" data-ins="ty" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Elevation Z</span>
                  <input class="pf-input" type="number" step="1" value="${tr.z}" data-ins="tz" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Rotation (deg)</span>
                  <input class="pf-input" type="number" step="1" value="${Math.round((tr.rotation * 180) / Math.PI)}" data-ins="trot" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Scale (X/Y)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="0.05" min="0.1" max="5" value="${tr.scaleX}" data-ins="tsx" />
                    <input class="pf-input" type="number" step="0.05" min="0.1" max="5" value="${tr.scaleY}" data-ins="tsy" />
                  </div>
                </div>
                <div class="mt-2 pt-2 border-t border-[var(--pf-border)] space-y-1.5">
                  <div class="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">
                    <span>Gizmo Snap &amp; Guides</span>
                    <span class="font-normal text-[var(--pf-text-muted)]">${isIso ? '0.25 tile' : `${gridSize}px`}</span>
                  </div>
                  <div class="flex items-center justify-between gap-2 text-[11px]">
                    <label class="flex items-center gap-1 cursor-pointer whitespace-nowrap">
                      <input type="checkbox" ${snapEnabled ? 'checked' : ''} data-ins-snap /> Grid Snap
                    </label>
                    <label class="flex items-center gap-1 cursor-pointer whitespace-nowrap">
                      <input type="checkbox" ${guidesEnabled ? 'checked' : ''} data-ins-guides /> Guides
                    </label>
                    ${
                      !isIso
                        ? `<select class="pf-select !w-[62px] !h-[21px] !text-[10px] !px-1" aria-label="Grid Snap Size" data-ins-gridsize>
                             ${[16, 32, 48, 64, 96]
                               .map((s) => `<option value="${s}" ${gridSize === s ? 'selected' : ''}>${s}px</option>`)
                               .join('')}
                           </select>`
                        : ''
                    }
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button class="pf-btn pf-btn-surface !h-[21px] flex-1" data-ins-snap-now ${entity.locked ? 'disabled' : ''} title="Snap entity X/Y position to the active grid">Snap to Grid</button>
                    ${
                      alignSuggestions.bestX
                        ? `<button class="pf-btn pf-btn-surface !h-[21px] !px-2" data-ins-align-x="${alignSuggestions.bestX.id}" ${entity.locked ? 'disabled' : ''} title="Align X with ${escapeAttr(alignSuggestions.bestX.name)} (${Math.round(alignSuggestions.bestX.x)})">Align X</button>`
                        : ''
                    }
                    ${
                      alignSuggestions.bestY
                        ? `<button class="pf-btn pf-btn-surface !h-[21px] !px-2" data-ins-align-y="${alignSuggestions.bestY.id}" ${entity.locked ? 'disabled' : ''} title="Align Y with ${escapeAttr(alignSuggestions.bestY.name)} (${Math.round(alignSuggestions.bestY.y)})">Align Y</button>`
                        : ''
                    }
                  </div>
                  ${
                    alignSuggestions.bestX || alignSuggestions.bestY
                      ? `<div class="text-[10px] text-[var(--pf-text-dim)] truncate">Guides: ${[
                          alignSuggestions.bestX ? `X→${escapeHtml(alignSuggestions.bestX.name)}` : '',
                          alignSuggestions.bestY ? `Y→${escapeHtml(alignSuggestions.bestY.name)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}</div>`
                      : `<div class="text-[10px] text-[var(--pf-text-muted)]">Hold Alt while dragging to bypass snap.</div>`
                  }
                </div>
              </div>`
            : ''
        }

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Sprite &amp; Layer</span>
            ${
              !spr
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="sprite">Add Sprite</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="sprite">Remove</button>`
            }
          </div>
          ${
            spr
              ? `${
                  isTexMissing
                    ? `<div class="mb-2 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/40 text-[10px] text-amber-300 flex items-center justify-between gap-2">
                         <span>Missing texture "${escapeHtml(spr.textureKey)}"</span>
                         <button class="pf-btn pf-btn-surface !h-[18px] !px-1.5" data-ins-fixasset>Assets</button>
                       </div>`
                    : ''
                }
                <div class="pf-field-row">
                  <span class="pf-field-label">Texture</span>
                  <select class="pf-select" data-ins="tex">
                    ${
                      isTexMissing
                        ? `<option value="${escapeAttr(spr.textureKey)}" selected>[Missing] ${escapeHtml(spr.textureKey)}</option>`
                        : ''
                    }
                    ${textureKeys
                      .map((k) => `<option value="${escapeAttr(k)}" ${k === spr.textureKey ? 'selected' : ''}>${escapeHtml(k)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Render Layer</span>
                  <select class="pf-select" data-ins="layer">
                    ${RENDER_LAYERS.map((l) => `<option value="${l}" ${l === spr.layer ? 'selected' : ''}>${l}</option>`).join('')}
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Anchor (X/Y)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="0.05" min="0" max="1" value="${spr.anchorX}" data-ins="ax" />
                    <input class="pf-input" type="number" step="0.05" min="0" max="1" value="${spr.anchorY}" data-ins="ay" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Tint / Alpha</span>
                  <div class="flex items-center gap-2">
                    <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer" value="${numToHex(spr.tint)}" data-ins="tint" />
                    <input class="pf-input" type="number" step="0.05" min="0" max="1" value="${spr.alpha}" data-ins="alpha" />
                  </div>
                </div>
                <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input type="checkbox" ${spr.flipX ? 'checked' : ''} data-ins="flipX" /> Flip Horizontal
                </label>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No sprite component attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>2.5D Depth &amp; Shadow</span>
            ${
              !depth
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="depth">Add Depth</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="depth">Remove</button>`
            }
          </div>
          ${
            depth
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Depth Offset</span>
                  <input class="pf-input" type="number" step="1" value="${depth.offset}" data-ins="doff" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Layer Bias</span>
                  <input class="pf-input" type="number" step="1" value="${depth.layerBias}" data-ins="dbias" />
                </div>
                <div class="flex items-center gap-4 text-[11px] pt-0.5">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${depth.perspectiveScale ? 'checked' : ''} data-ins="dpersp" /> Perspective
                  </label>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${depth.castShadow ? 'checked' : ''} data-ins="dshad" /> Cast Shadow
                  </label>
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No 2.5D depth sorting attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Light Emitter</span>
            ${
              !light
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="light">Add Light</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="lightEmitter">Remove</button>`
            }
          </div>
          ${
            light
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Color / On</span>
                  <div class="flex items-center gap-2">
                    <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer" value="${numToHex(light.color)}" data-ins="lcol" />
                    <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input type="checkbox" ${light.enabled ? 'checked' : ''} data-ins="lon" /> Enabled
                    </label>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Radius</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-amber-400 cursor-pointer" type="range" step="5" min="20" max="600" value="${light.radius}" data-ins="lrad" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="lrad">${Math.round(light.radius)}px</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Falloff</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-amber-400 cursor-pointer" type="range" step="0.05" min="0.25" max="2.5" value="${(light.falloff ?? 1).toFixed(2)}" data-ins="lfalloff" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="lfalloff">${(light.falloff ?? 1).toFixed(2)}</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Intensity</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-amber-400 cursor-pointer" type="range" step="0.02" min="0" max="1" value="${light.intensity.toFixed(2)}" data-ins="lint" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="lint">${light.intensity.toFixed(2)}</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Y Offset</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-amber-400 cursor-pointer" type="range" step="2" min="-160" max="60" value="${light.offsetY}" data-ins="loffy" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="loffy">${Math.round(light.offsetY)}px</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Flicker Spd/Amt</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="0.5" min="0" max="20" value="${light.flickerSpeed}" data-ins="lfspd" />
                    <input class="pf-input" type="number" step="0.02" min="0" max="0.5" value="${light.flickerAmount}" data-ins="lfamt" />
                  </div>
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No point light attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Particle Emitter</span>
            ${
              !emitter
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="emitter">Add Emitter</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="particleEmitter">Remove</button>`
            }
          </div>
          ${
            emitter
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Preset</span>
                  <select class="pf-select" data-ins="ppreset">
                    <option value="embers" ${emitter.preset === 'embers' ? 'selected' : ''}>Embers (Rising Glow)</option>
                    <option value="smoke" ${emitter.preset === 'smoke' ? 'selected' : ''}>Smoke (Soft Plume)</option>
                    <option value="aura" ${emitter.preset === 'aura' ? 'selected' : ''}>Aura (Shrine Halo)</option>
                    <option value="sparks" ${emitter.preset === 'sparks' ? 'selected' : ''}>Sparks (Burst Arc)</option>
                    <option value="mist" ${emitter.preset === 'mist' ? 'selected' : ''}>Mist (Drifting Fog)</option>
                    <option value="custom" ${emitter.preset === 'custom' ? 'selected' : ''}>Custom</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Colors / On</span>
                  <div class="flex items-center gap-1.5">
                    <input type="color" class="h-6 w-8 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer" title="Start Color" value="${numToHex(emitter.color)}" data-ins="pcol" />
                    <input type="color" class="h-6 w-8 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer" title="End Color" value="${numToHex(emitter.secondaryColor)}" data-ins="pcol2" />
                    <label class="flex items-center gap-1 text-[11px] ml-1 cursor-pointer">
                      <input type="checkbox" ${emitter.enabled ? 'checked' : ''} data-ins="pon" /> On
                    </label>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Blend Mode</span>
                  <select class="pf-select" data-ins="pblend">
                    <option value="add" ${emitter.blendMode === 'add' ? 'selected' : ''}>Additive (Bloom Glow)</option>
                    <option value="normal" ${emitter.blendMode === 'normal' ? 'selected' : ''}>Normal (Soft Puff)</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Rate</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="1" min="1" max="60" value="${Math.round(emitter.rate)}" data-ins="prate" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="prate">${Math.round(emitter.rate)}/s</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Radius</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="2" min="0" max="160" value="${Math.round(emitter.radius)}" data-ins="prad" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="prad">${Math.round(emitter.radius)}px</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Lifetime</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="0.1" min="0.2" max="5.0" value="${emitter.life.toFixed(1)}" data-ins="plife" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="plife">${emitter.life.toFixed(1)}s</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Speed</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="2" min="0" max="180" value="${Math.round(emitter.speed)}" data-ins="pspd" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="pspd">${Math.round(emitter.speed)}</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Direction</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="5" min="-180" max="180" value="${Math.round((emitter.direction * 180) / Math.PI)}" data-ins="pdir" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="pdir">${Math.round((emitter.direction * 180) / Math.PI)}&deg;</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Spread</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="5" min="0" max="360" value="${Math.round((emitter.spread * 180) / Math.PI)}" data-ins="pspread" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="pspread">${Math.round((emitter.spread * 180) / Math.PI)}&deg;</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Gravity</span>
                  <div class="flex items-center gap-2 min-w-0">
                    <input class="flex-1 min-w-0 accent-teal-400 cursor-pointer" type="range" step="5" min="-180" max="220" value="${Math.round(emitter.gravity)}" data-ins="pgrav" />
                    <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="pgrav">${Math.round(emitter.gravity)}</span>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Size / Alpha</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="0.05" min="0.12" max="2.5" value="${emitter.size.toFixed(2)}" data-ins="psize" title="Particle Scale" />
                    <input class="pf-input" type="number" step="0.05" min="0.05" max="1" value="${emitter.alpha.toFixed(2)}" data-ins="palpha" title="Peak Opacity" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Offset (X/Y)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="2" min="-160" max="160" value="${Math.round(emitter.offsetX)}" data-ins="poffx" title="Emitter X Offset" />
                    <input class="pf-input" type="number" step="2" min="-200" max="100" value="${Math.round(emitter.offsetY)}" data-ins="poffy" title="Emitter Y Offset" />
                  </div>
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No particle emitter attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Physics Collider</span>
            ${
              !col
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="collider">Add Collider</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="collider">Remove</button>`
            }
          </div>
          ${
            col
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Shape / Layer</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <select class="pf-select" data-ins="cshape">
                      <option value="rect" ${col.shape === 'rect' ? 'selected' : ''}>Rect</option>
                      <option value="circle" ${col.shape === 'circle' ? 'selected' : ''}>Circle</option>
                    </select>
                    <select class="pf-select" data-ins="clayer">
                      ${COLLISION_LAYERS.map((l) => `<option value="${l}" ${l === col.layer ? 'selected' : ''}>${l}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">${col.shape === 'circle' ? 'Radius' : 'Size (W/H)'}</span>
                  ${
                    col.shape === 'circle'
                      ? `<input class="pf-input" type="number" step="1" min="4" max="200" value="${col.radius}" data-ins="crad" />`
                      : `<div class="grid grid-cols-2 gap-1.5">
                          <input class="pf-input" type="number" step="2" min="4" max="400" value="${col.width}" data-ins="cw" />
                          <input class="pf-input" type="number" step="2" min="4" max="400" value="${col.height}" data-ins="ch" />
                        </div>`
                  }
                </div>
                <div class="flex items-center gap-4 text-[11px]">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${col.isStatic ? 'checked' : ''} data-ins="cstatic" /> Static
                  </label>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${col.isSensor ? 'checked' : ''} data-ins="csensor" /> Sensor
                  </label>
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No collider attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Trigger Volume</span>
            ${
              !trigger
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="trigger">Add Trigger</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="triggerVolume">Remove</button>`
            }
          </div>
          ${
            trigger
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Enabled / Once</span>
                  <div class="flex items-center gap-4 text-[11px]">
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" ${trigger.enabled ? 'checked' : ''} data-ins="trgen" /> Enabled
                    </label>
                    <label class="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" ${trigger.once ? 'checked' : ''} data-ins="trgonce" /> Once
                    </label>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Shape / Color</span>
                  <div class="flex items-center gap-2">
                    <select class="pf-select flex-1" data-ins="trgshape">
                      <option value="rect" ${trigger.shape === 'rect' ? 'selected' : ''}>Rectangle</option>
                      <option value="circle" ${trigger.shape === 'circle' ? 'selected' : ''}>Circle</option>
                    </select>
                    <input type="color" class="h-6 w-9 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer shrink-0" value="${numToHex(trigger.color)}" data-ins="trgcol" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">${trigger.shape === 'circle' ? 'Radius' : 'Bounds (W/H)'}</span>
                  ${
                    trigger.shape === 'circle'
                      ? `<div class="flex items-center gap-2 min-w-0">
                           <input class="flex-1 min-w-0 accent-sky-400 cursor-pointer" type="range" step="2" min="16" max="320" value="${Math.round(trigger.radius)}" data-ins="trgrad" />
                           <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[38px] text-right shrink-0" data-ins-val="trgrad">${Math.round(trigger.radius)}px</span>
                         </div>`
                      : `<div class="grid grid-cols-2 gap-1.5">
                           <input class="pf-input" type="number" step="4" min="16" max="640" value="${Math.round(trigger.width)}" data-ins="trgw" title="Trigger Width" />
                           <input class="pf-input" type="number" step="4" min="16" max="640" value="${Math.round(trigger.height)}" data-ins="trgh" title="Trigger Height" />
                         </div>`
                  }
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Offset (X/Y)</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="2" min="-320" max="320" value="${Math.round(trigger.offsetX)}" data-ins="trgoffx" title="Trigger X Offset" />
                    <input class="pf-input" type="number" step="2" min="-320" max="320" value="${Math.round(trigger.offsetY)}" data-ins="trgoffy" title="Trigger Y Offset" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Mode</span>
                  <select class="pf-select" data-ins="trgmode">
                    <option value="enter" ${trigger.mode === 'enter' ? 'selected' : ''}>On Enter</option>
                    <option value="stay" ${trigger.mode === 'stay' ? 'selected' : ''}>Pressure Plate (Stay)</option>
                    <option value="exit" ${trigger.mode === 'exit' ? 'selected' : ''}>On Exit</option>
                    <option value="interact" ${trigger.mode === 'interact' ? 'selected' : ''}>Interact [E]</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Action</span>
                  <select class="pf-select" data-ins="trgact">
                    <option value="toggle_door" ${trigger.action === 'toggle_door' ? 'selected' : ''}>Toggle Door</option>
                    <option value="open_door" ${trigger.action === 'open_door' ? 'selected' : ''}>Open Door</option>
                    <option value="close_door" ${trigger.action === 'close_door' ? 'selected' : ''}>Close Door</option>
                    <option value="awaken_shrine" ${trigger.action === 'awaken_shrine' ? 'selected' : ''}>Awaken Shrine</option>
                    <option value="emit_burst" ${trigger.action === 'emit_burst' ? 'selected' : ''}>Emit Particle Burst</option>
                    <option value="teleport" ${trigger.action === 'teleport' ? 'selected' : ''}>Teleport (Portal)</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Target Entity</span>
                  <select class="pf-select" data-ins="trgtarget">
                    <option value="">None (Unlinked)</option>
                    ${candidateTargets
                      .map((t) => {
                        const tTrg = t.getComponent<TriggerVolumeComponent>('triggerVolume');
                        const suffix = t.hasComponent('door')
                          ? ' [Door]'
                          : tTrg?.action === 'teleport'
                          ? ' [Portal]'
                          : t.hasComponent('interaction')
                          ? ' [Interact]'
                          : '';
                        return `<option value="${t.id}" ${trigger.targetEntityId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}${suffix}</option>`;
                      })
                      .join('')}
                  </select>
                </div>
                ${
                  trigger.action === 'teleport'
                    ? `<div class="mt-1.5 pt-2 border-t border-purple-500/30 space-y-1.5">
                        <div class="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                          <span>Portal Destination</span>
                          ${
                            !trigger.portalUseEntityTarget
                              ? `<div class="flex items-center gap-1">
                                   <button class="pf-btn pf-btn-surface !h-[18px] !px-1.5 !text-[10px]" data-ins-portal-snap ${entity.locked ? 'disabled' : ''} title="Snap portal destination coordinates to grid">Snap</button>
                                   <button class="pf-btn pf-btn-surface !h-[18px] !px-1.5 !text-[10px]" data-ins-portal-cam title="Copy current Editor Camera coordinates">Set to Cam</button>
                                 </div>`
                              : ''
                          }
                        </div>
                        <div class="pf-field-row">
                          <span class="pf-field-label">Dest Source</span>
                          <select class="pf-select" data-ins="prtuseent">
                            <option value="coords" ${!trigger.portalUseEntityTarget ? 'selected' : ''}>Level Coordinates (X/Y)</option>
                            <option value="entity" ${trigger.portalUseEntityTarget ? 'selected' : ''}>Linked Target Entity</option>
                          </select>
                        </div>
                        ${
                          !trigger.portalUseEntityTarget
                            ? `<div class="pf-field-row">
                                <span class="pf-field-label">Target (X/Y)</span>
                                <div class="grid grid-cols-2 gap-1.5">
                                  <input class="pf-input" type="number" step="8" value="${Math.round(trigger.portalTargetX)}" data-ins="prtx" title="Destination World X" />
                                  <input class="pf-input" type="number" step="8" value="${Math.round(trigger.portalTargetY)}" data-ins="prty" title="Destination World Y" />
                                </div>
                              </div>
                              ${
                                portalAlignSuggestions.bestX || portalAlignSuggestions.bestY
                                  ? `<div class="flex items-center gap-1.5">
                                       ${
                                         portalAlignSuggestions.bestX
                                           ? `<button class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px] flex-1" data-ins-portal-align-x="${portalAlignSuggestions.bestX.id}" ${entity.locked ? 'disabled' : ''} title="Align destination X with ${escapeAttr(portalAlignSuggestions.bestX.name)}">Align Dst X</button>`
                                           : ''
                                       }
                                       ${
                                         portalAlignSuggestions.bestY
                                           ? `<button class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px] flex-1" data-ins-portal-align-y="${portalAlignSuggestions.bestY.id}" ${entity.locked ? 'disabled' : ''} title="Align destination Y with ${escapeAttr(portalAlignSuggestions.bestY.name)}">Align Dst Y</button>`
                                           : ''
                                       }
                                     </div>`
                                  : ''
                              }
                              <div class="text-[10px] text-[var(--pf-text-muted)]">Drag purple beacon to snap &amp; align landing coords.</div>`
                            : `<div class="pf-field-row">
                                <span class="pf-field-label">Offset (X/Y)</span>
                                <div class="grid grid-cols-2 gap-1.5">
                                  <input class="pf-input" type="number" step="4" min="-320" max="320" value="${Math.round(trigger.portalOffsetX)}" data-ins="prtoffx" title="Arrival X Offset" />
                                  <input class="pf-input" type="number" step="4" min="-320" max="320" value="${Math.round(trigger.portalOffsetY)}" data-ins="prtoffy" title="Arrival Y Offset" />
                                </div>
                              </div>
                              ${
                                trigger.targetEntityId === null
                                  ? `<div class="text-[10px] text-amber-300">Link a Target Entity above to activate this portal.</div>`
                                  : ''
                              }`
                        }
                      </div>`
                    : ''
                }
                <div class="pf-field-row">
                  <span class="pf-field-label">Prompt</span>
                  <input class="pf-input" type="text" value="${escapeAttr(trigger.prompt)}" data-ins="trgprompt" placeholder="Activate [E]" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Cooldown (s)</span>
                  <input class="pf-input" type="number" step="0.05" min="0" max="10" value="${trigger.cooldown}" data-ins="trgcool" />
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No trigger volume attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Interactive Door</span>
            ${
              !door
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="door">Add Door</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="door">Remove</button>`
            }
          </div>
          ${
            door
              ? `<div class="flex items-center gap-4 text-[11px] pb-1">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${door.open ? 'checked' : ''} data-ins="dooropen" /> Open
                  </label>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" ${door.locked ? 'checked' : ''} data-ins="doorlock" /> Locked
                  </label>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Animation</span>
                  <select class="pf-select" data-ins="dooranim">
                    <option value="slide_up" ${door.animationStyle === 'slide_up' ? 'selected' : ''}>Slide Up (Lift)</option>
                    <option value="fade" ${door.animationStyle === 'fade' ? 'selected' : ''}>Fade Out</option>
                    <option value="swap" ${door.animationStyle === 'swap' ? 'selected' : ''}>Texture Swap</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Lift Z / Speed</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" step="4" min="0" max="180" value="${Math.round(door.openOffsetZ)}" data-ins="doorz" title="Open Lift Height (Z)" />
                    <input class="pf-input" type="number" step="0.5" min="0.5" max="15" value="${door.speed}" data-ins="doorspd" title="Transition Speed" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Closed Tex</span>
                  <select class="pf-select" data-ins="doortexc">
                    ${textureKeys
                      .map((k) => `<option value="${escapeAttr(k)}" ${k === door.closedTextureKey ? 'selected' : ''}>${escapeHtml(k)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Open Tex</span>
                  <select class="pf-select" data-ins="doortexo">
                    ${textureKeys
                      .map((k) => `<option value="${escapeAttr(k)}" ${k === door.openTextureKey ? 'selected' : ''}>${escapeHtml(k)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Sound</span>
                  <input class="pf-input" type="text" value="${escapeAttr(door.openSound)}" data-ins="doorsnd" placeholder="shrine_activate" />
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No door component attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Inventory Item Pickup</span>
            ${
              !pickup
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="itemPickup">Add Item</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="itemPickup">Remove</button>`
            }
          </div>
          ${
            pickup
              ? `<div class="pf-field-row">
                  <span class="pf-field-label">Item ID</span>
                  <input class="pf-input" type="text" value="${escapeAttr(pickup.itemId)}" data-ins="itemid" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Name</span>
                  <input class="pf-input" type="text" value="${escapeAttr(pickup.name)}" data-ins="itemname" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Category</span>
                  <select class="pf-select" data-ins="itemcat">
                    <option value="key" ${pickup.category === 'key' ? 'selected' : ''}>Key</option>
                    <option value="weapon" ${pickup.category === 'weapon' ? 'selected' : ''}>Weapon</option>
                    <option value="consumable" ${pickup.category === 'consumable' ? 'selected' : ''}>Consumable</option>
                    <option value="relic" ${pickup.category === 'relic' ? 'selected' : ''}>Relic</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Icon Texture</span>
                  <select class="pf-select" data-ins="itemicon">
                    ${textureKeys
                      .map((k) => `<option value="${escapeAttr(k)}" ${k === pickup.iconKey ? 'selected' : ''}>${escapeHtml(k)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Qty / Radius</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="1" max="99" step="1" value="${pickup.quantity}" data-ins="itemqty" title="Stack Quantity" />
                    <input class="pf-input" type="number" min="16" max="200" step="4" value="${Math.round(pickup.radius)}" data-ins="itemrad" title="Pickup Radius" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Accent Color</span>
                  <div class="flex items-center gap-3">
                    <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer" value="${numToHex(pickup.color)}" data-ins="itemcol" />
                    <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input type="checkbox" ${pickup.autoPickup ? 'checked' : ''} data-ins="itemauto" /> Auto-Pickup
                    </label>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Description</span>
                  <input class="pf-input" type="text" value="${escapeAttr(pickup.description)}" data-ins="itemdesc" />
                </div>
                ${
                  pickup.category === 'consumable'
                    ? `<div class="pf-field-row">
                        <span class="pf-field-label">Heal HP</span>
                        <input class="pf-input" type="number" min="1" max="500" step="5" value="${Math.round(pickup.healAmount ?? 45)}" data-ins="itemheal" title="HP restored when consumed" />
                      </div>`
                    : pickup.category === 'weapon'
                    ? `<div class="pf-field-row">
                        <span class="pf-field-label">ATK Bonus</span>
                        <input class="pf-input" type="number" min="0" max="250" step="1" value="${Math.round(pickup.attackBonus ?? 10)}" data-ins="itematk" title="Bonus melee damage when equipped" />
                      </div>`
                    : ''
                }`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No item pickup attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>NPC AI, Behavior Tree &amp; Route</span>
            ${
              !npc
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="npcAgent">Add NPC / AI</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="npcAgent">Remove</button>`
            }
          </div>
          ${
            npc
              ? `<div class="flex items-center justify-between gap-2 pb-1">
                  <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input type="checkbox" ${npc.enabled ? 'checked' : ''} data-ins="npcon" /> Enabled
                  </label>
                  <span class="pf-num text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--pf-surface)] border border-[var(--pf-border)]" style="color:${numToHex(npc.accentColor)}">${escapeHtml(npc.aiState)}</span>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Display Name</span>
                  <input class="pf-input" type="text" value="${escapeAttr(npc.displayName)}" data-ins="npcname" />
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Role / Mode</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <select class="pf-select" data-ins="npcrole" title="NPC Role">
                      <option value="friendly" ${npc.role === 'friendly' ? 'selected' : ''}>Friendly</option>
                      <option value="quest_giver" ${npc.role === 'quest_giver' ? 'selected' : ''}>Quest Giver</option>
                      <option value="merchant" ${npc.role === 'merchant' ? 'selected' : ''}>Merchant</option>
                      <option value="guard" ${npc.role === 'guard' ? 'selected' : ''}>Guard</option>
                      <option value="enemy" ${npc.role === 'enemy' ? 'selected' : ''}>Enemy AI</option>
                    </select>
                    <select class="pf-select" data-ins="npcbehav" title="Base AI Behavior">
                      <option value="idle" ${npc.behavior === 'idle' ? 'selected' : ''}>Idle</option>
                      <option value="patrol" ${npc.behavior === 'patrol' ? 'selected' : ''}>Patrol Route</option>
                      <option value="chase" ${npc.behavior === 'chase' ? 'selected' : ''}>Chase Player</option>
                      <option value="flee" ${npc.behavior === 'flee' ? 'selected' : ''}>Flee Player</option>
                    </select>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Speed / Route</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="20" max="400" step="5" value="${Math.round(npc.moveSpeed)}" data-ins="npcspeed" title="Patrol Speed (px/s)" />
                    <select class="pf-select" data-ins="npcroute" title="Waypoint Route Mode">
                      <option value="pingpong" ${npc.routeMode === 'pingpong' ? 'selected' : ''}>Ping-Pong</option>
                      <option value="loop" ${npc.routeMode === 'loop' ? 'selected' : ''}>Loop</option>
                      <option value="once" ${npc.routeMode === 'once' ? 'selected' : ''}>Once</option>
                    </select>
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Aggro / Attack</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="30" max="520" step="5" value="${Math.round(npc.aggroRadius)}" data-ins="npcaggro" title="Aggro / Sight Radius" />
                    <input class="pf-input" type="number" min="20" max="200" step="4" value="${Math.round(npc.attackRadius)}" data-ins="npcatk" title="Alert / Attack Radius" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Talk Radius</span>
                  <div class="flex items-center gap-2">
                    <input class="pf-input flex-1" type="number" min="30" max="260" step="5" value="${Math.round(npc.interactRadius)}" data-ins="npcintrad" title="Interaction Radius" />
                    <input type="color" class="h-6 w-10 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer shrink-0" value="${numToHex(npc.accentColor)}" data-ins="npccol" title="Gizmo &amp; Dialogue Accent Color" />
                  </div>
                </div>

                <div class="mt-2 pt-2 border-t border-[var(--pf-border)] space-y-1.5">
                  <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Behavior Tree (${npc.behaviorTree.length})</span>
                    <div class="flex items-center gap-1">
                      <button class="pf-btn pf-btn-surface !h-[19px] !px-1.5 !text-[10px]" data-bt-reset title="Rebuild default tree for current role">Reset</button>
                      <button class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px]" data-bt-add>+ Node</button>
                    </div>
                  </div>
                  <div class="pf-field-row">
                    <span class="pf-field-label">Root Node</span>
                    <select class="pf-select !h-[21px] !text-[10px]" data-ins="btroot" title="Composite Evaluation Mode">
                      <option value="selector" ${npc.treeRootType === 'selector' ? 'selected' : ''}>Selector (?) First Match</option>
                      <option value="sequence" ${npc.treeRootType === 'sequence' ? 'selected' : ''}>Sequence (&rarr;) All Pass</option>
                    </select>
                  </div>
                  ${
                    npc.behaviorTree.length === 0
                      ? `<div class="text-[10px] text-[var(--pf-text-muted)]">No tree nodes. Click + Node or Reset.</div>`
                      : `<div class="space-y-1 pl-1.5 border-l-2 border-[var(--pf-border)]">
                          ${npc.behaviorTree
                            .map((node, idx) => {
                              const isActiveNode = npc.activeTreeNodeId === node.id;
                              return `
                            <div class="p-1.5 rounded bg-[var(--pf-surface)] border ${isActiveNode ? 'border-sky-400/80' : 'border-[var(--pf-border)]'} space-y-1" data-bt-row="${idx}">
                              <div class="flex items-center gap-1">
                                <input type="checkbox" ${node.enabled ? 'checked' : ''} data-bt-on="${idx}" title="Enable branch" />
                                <span class="pf-num text-[9px] text-[var(--pf-text-muted)]">#${idx + 1}</span>
                                <input class="pf-input !h-[19px] !px-1 !text-[10px] flex-1 min-w-0" type="text" value="${escapeAttr(node.label)}" data-bt-label="${idx}" placeholder="Node label" />
                                <button class="pf-btn pf-btn-surface !h-[18px] !w-[16px] !p-0 !text-[9px]" data-bt-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move priority up">&uarr;</button>
                                <button class="pf-btn pf-btn-surface !h-[18px] !w-[16px] !p-0 !text-[9px]" data-bt-dn="${idx}" ${idx === npc.behaviorTree.length - 1 ? 'disabled' : ''} title="Move priority down">&darr;</button>
                                <button class="pf-btn !h-[18px] !w-[16px] !p-0 text-red-400" data-bt-del="${idx}" title="Delete node">&times;</button>
                              </div>
                              <div class="grid grid-cols-2 gap-1">
                                <select class="pf-select !h-[20px] !text-[10px] !px-1" data-bt-cond="${idx}" title="Condition">
                                  <option value="always" ${node.condition === 'always' ? 'selected' : ''}>If: Always</option>
                                  <option value="player_in_aggro" ${node.condition === 'player_in_aggro' ? 'selected' : ''}>If: In Aggro</option>
                                  <option value="player_in_attack" ${node.condition === 'player_in_attack' ? 'selected' : ''}>If: In Attack</option>
                                  <option value="player_in_interact" ${node.condition === 'player_in_interact' ? 'selected' : ''}>If: In Talk Range</option>
                                  <option value="has_waypoints" ${node.condition === 'has_waypoints' ? 'selected' : ''}>If: Has Route</option>
                                  <option value="not_waiting" ${node.condition === 'not_waiting' ? 'selected' : ''}>If: Not Waiting</option>
                                </select>
                                <select class="pf-select !h-[20px] !text-[10px] !px-1" data-bt-act="${idx}" title="Action">
                                  <option value="patrol" ${node.action === 'patrol' ? 'selected' : ''}>Do: Patrol</option>
                                  <option value="chase" ${node.action === 'chase' ? 'selected' : ''}>Do: Chase</option>
                                  <option value="flee" ${node.action === 'flee' ? 'selected' : ''}>Do: Flee</option>
                                  <option value="alert" ${node.action === 'alert' ? 'selected' : ''}>Do: Alert Burst</option>
                                  <option value="wait" ${node.action === 'wait' ? 'selected' : ''}>Do: Wait</option>
                                  <option value="return_home" ${node.action === 'return_home' ? 'selected' : ''}>Do: Return Home</option>
                                  <option value="idle" ${node.action === 'idle' ? 'selected' : ''}>Do: Idle</option>
                                </select>
                              </div>
                            </div>`;
                            })
                            .join('')}
                        </div>`
                  }
                </div>

                <div class="mt-2 pt-2 border-t border-[var(--pf-border)] space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Patrol Route (${npc.waypoints.length})</span>
                    <button class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px]" data-npc-add-wp>+ Add Waypoint</button>
                  </div>
                  ${
                    npc.waypoints.length === 0
                      ? `<div class="text-[10px] text-[var(--pf-text-muted)]">No waypoints yet. Add points to draw a route.</div>`
                      : `<div class="grid grid-cols-[14px_minmax(0,1fr)_minmax(0,1fr)_44px_auto_16px] items-center gap-1 px-0.5 text-[9px] uppercase tracking-wider text-[var(--pf-text-muted)]">
                           <span class="text-center">#</span>
                           <span class="text-center">X</span>
                           <span class="text-center">Y</span>
                           <span class="text-center">Wait</span>
                           <span></span>
                           <span></span>
                         </div>` +
                        npc.waypoints
                          .map(
                            (wp, idx) => `
                        <div class="grid grid-cols-[14px_minmax(0,1fr)_minmax(0,1fr)_44px_auto_16px] items-center gap-1" data-wp-row="${idx}">
                          <span class="pf-num text-[10px] text-center font-semibold" style="color:${numToHex(npc.accentColor)}">${idx + 1}</span>
                          <input class="pf-input !h-[21px] !px-1 !text-[10px] text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" type="number" step="8" value="${Math.round(wp.x)}" data-wp-x="${idx}" aria-label="Waypoint ${idx + 1} X" title="Waypoint X" />
                          <input class="pf-input !h-[21px] !px-1 !text-[10px] text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" type="number" step="8" value="${Math.round(wp.y)}" data-wp-y="${idx}" aria-label="Waypoint ${idx + 1} Y" title="Waypoint Y" />
                          <input class="pf-input !h-[21px] !px-1 !text-[10px] text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" type="number" min="0" max="15" step="0.2" value="${Number(wp.waitTime.toFixed(1))}" data-wp-wait="${idx}" aria-label="Waypoint ${idx + 1} wait seconds" title="Wait seconds" />
                          <button class="pf-btn pf-btn-surface !h-[21px] !px-1 !text-[9px]" data-wp-snap="${idx}" aria-label="Snap waypoint ${idx + 1} to grid" title="Snap waypoint to grid">Snap</button>
                          <button class="pf-btn !h-[21px] !w-[16px] !p-0 text-red-400" data-wp-del="${idx}" aria-label="Remove waypoint ${idx + 1}" title="Remove waypoint">&times;</button>
                        </div>`
                          )
                          .join('')
                  }
                  <div class="text-[10px] text-[var(--pf-text-muted)]">Drag numbered nodes in the viewport to edit routes.</div>
                </div>

                <div class="mt-2 pt-2 border-t border-[var(--pf-border)] space-y-1.5">
                  <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Custom Interaction Trigger</div>
                  <div class="pf-field-row">
                    <span class="pf-field-label">Prompt</span>
                    <input class="pf-input" type="text" value="${escapeAttr(npc.dialoguePrompt)}" data-ins="npcprompt" placeholder="Speak [E]" />
                  </div>
                  <div class="pf-field-row">
                    <span class="pf-field-label">On [E] Trigger</span>
                    <select class="pf-select" data-ins="npcinteract">
                      <option value="dialogue" ${npc.onInteractAction === 'dialogue' ? 'selected' : ''}>Open Dialogue</option>
                      <option value="dialogue_and_open_door" ${npc.onInteractAction === 'dialogue_and_open_door' ? 'selected' : ''}>Dialogue + Open Door</option>
                      <option value="toggle_door" ${npc.onInteractAction === 'toggle_door' ? 'selected' : ''}>Toggle Target Door</option>
                      <option value="awaken_shrine" ${npc.onInteractAction === 'awaken_shrine' ? 'selected' : ''}>Awaken Target Shrine</option>
                      <option value="grant_item" ${npc.onInteractAction === 'grant_item' ? 'selected' : ''}>Grant Inventory Item</option>
                      <option value="quest_hint" ${npc.onInteractAction === 'quest_hint' ? 'selected' : ''}>Quest Dialogue Hint</option>
                      <option value="heal_toast" ${npc.onInteractAction === 'heal_toast' ? 'selected' : ''}>Spirit Restore Burst</option>
                      <option value="alert" ${npc.onInteractAction === 'alert' ? 'selected' : ''}>Raise Alert</option>
                    </select>
                  </div>
                  ${
                    npc.onInteractAction === 'dialogue_and_open_door' ||
                    npc.onInteractAction === 'toggle_door' ||
                    npc.onInteractAction === 'awaken_shrine'
                      ? `<div class="pf-field-row">
                          <span class="pf-field-label">Target Entity</span>
                          <select class="pf-select" data-ins="npctarget">
                            <option value="">None</option>
                            ${candidateTargets
                              .map(
                                (t) =>
                                  `<option value="${t.id}" ${npc.interactTargetEntityId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}${t.hasComponent('door') ? ' [Door]' : t.hasComponent('interaction') ? ' [Shrine]' : ''}</option>`
                              )
                              .join('')}
                          </select>
                        </div>`
                      : ''
                  }
                  ${
                    npc.onInteractAction === 'grant_item'
                      ? `<div class="pf-field-row">
                          <span class="pf-field-label">Gift Item</span>
                          <div class="grid grid-cols-2 gap-1.5">
                            <input class="pf-input" type="text" value="${escapeAttr(npc.interactItemId)}" data-ins="npcitemid" placeholder="item_id" title="Item ID" />
                            <input class="pf-input" type="text" value="${escapeAttr(npc.interactItemName)}" data-ins="npcitemname" placeholder="Item Name" title="Display Name" />
                          </div>
                        </div>`
                      : ''
                  }
                  <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input type="checkbox" ${npc.interactOnce ? 'checked' : ''} data-ins="npconce" /> Trigger Once Only
                  </label>
                </div>

                ${this.dialogueTreeEditor.renderMarkup(entity, npc)}`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No NPC or enemy AI behavior attached.</div>`
          }
        </div>

        <div class="pf-section">
          <div class="pf-section-title">
            <span>Combat &amp; Vitals</span>
            ${
              !combat
                ? `<button class="pf-btn pf-btn-surface !h-[20px]" data-ins-add="combat">Add Combat</button>`
                : `<button class="pf-btn !h-[20px] text-red-400" data-ins-rem="combat">Remove</button>`
            }
          </div>
          ${
            combat
              ? `<div class="flex items-center justify-between gap-2 pb-1">
                  <label class="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input type="checkbox" ${combat.enabled ? 'checked' : ''} data-ins="cbon" /> Enabled
                  </label>
                  <span class="pf-num text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--pf-surface)] border border-[var(--pf-border)] ${
                    combat.faction === 'enemy' ? 'text-rose-400' : combat.faction === 'player' ? 'text-sky-400' : 'text-slate-300'
                  }">${Math.round(combat.hp)}/${Math.round(combat.maxHp)} HP</span>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Faction</span>
                  <select class="pf-select" data-ins="cbfaction">
                    <option value="player" ${combat.faction === 'player' ? 'selected' : ''}>Player</option>
                    <option value="enemy" ${combat.faction === 'enemy' ? 'selected' : ''}>Enemy</option>
                    <option value="neutral" ${combat.faction === 'neutral' ? 'selected' : ''}>Neutral</option>
                  </select>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">HP / Max HP</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="0" max="9999" step="5" value="${Math.round(combat.hp)}" data-ins="cbhp" title="Current HP" />
                    <input class="pf-input" type="number" min="5" max="9999" step="5" value="${Math.round(combat.maxHp)}" data-ins="cbmaxhp" title="Max HP" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Damage / Range</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="1" max="500" step="1" value="${Math.round(combat.attackDamage)}" data-ins="cbdmg" title="Base Attack Damage" />
                    <input class="pf-input" type="number" min="24" max="360" step="4" value="${Math.round(combat.attackRange)}" data-ins="cbrange" title="Melee Strike Range (px)" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Cooldown / Knock</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <input class="pf-input" type="number" min="0.15" max="5" step="0.05" value="${Number(combat.attackCooldown.toFixed(2))}" data-ins="cbcd" title="Attack Cooldown (seconds)" />
                    <input class="pf-input" type="number" min="0" max="400" step="10" value="${Math.round(combat.knockback)}" data-ins="cbkb" title="Knockback Impulse" />
                  </div>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Respawn (s)</span>
                  <input class="pf-input" type="number" min="0" max="120" step="1" value="${Number(combat.respawnDelay.toFixed(1))}" data-ins="cbrespawn" title="Respawn delay in seconds (0 = stays defeated)" />
                </div>`
              : `<div class="text-[11px] text-[var(--pf-text-muted)]">No combat stats attached.</div>`
          }
        </div>

        ${
          anim
            ? `<div class="pf-section">
                <div class="pf-section-title">
                  <span>Animation</span>
                  <button class="pf-btn pf-btn-surface !h-[20px]" data-open-anim-tab>Open Editor</button>
                </div>
                <div class="pf-field-row">
                  <span class="pf-field-label">Active Clip</span>
                  <select class="pf-select" data-ins="aclip">
                    ${anim.player
                      .listClipNames()
                      .map((c) => `<option value="${c}" ${c === anim.player.getCurrentClipName() ? 'selected' : ''}>${c}</option>`)
                      .join('')}
                  </select>
                </div>
              </div>`
            : ''
        }
      </div>
    `;

    this.wireEntityListeners(entity);
    if (savedScrollTop > 0) {
      const nextBody = this.root.querySelector<HTMLElement>('.pf-panel-body');
      if (nextBody) nextBody.scrollTop = savedScrollTop;
    }
  }

  private renderSceneInspector(): void {
    if (!this.root) return;
    const meta = this.store.runtimeScene.getActiveSceneData() ?? this.store.getActiveSceneMeta();
    const world = this.store.services.world;
    const bounds = world.getBounds();
    const lighting = this.store.services.lighting;
    const fog = this.store.services.fog;
    const ambient = lighting.getAmbient();
    const dir = lighting.getDirectionalLight();
    const shadow = lighting.getShadowConfig();
    const bloom = fog.getBloomConfig();
    const dirDeg = Math.round((dir.angleRad * 180) / Math.PI);
    const activePreset = fog.getColorGradePreset();

    this.root.innerHTML = `
      <div class="pf-panel-header">
        <span>Scene Inspector</span>
        <span class="text-[10px] text-[var(--pf-text-muted)]">Atmosphere &amp; World</span>
      </div>
      <div class="pf-panel-body !p-0">
        <div class="pf-section">
          <div class="pf-section-title">
            <span>Atmosphere &amp; Lighting</span>
            <button class="pf-btn pf-btn-surface !h-[20px]" data-sc-lighting-tab>Full Dock</button>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Preset</span>
            <select class="pf-select" data-sc-mood>
              <option value="twilight" ${activePreset === 'twilight' ? 'selected' : ''}>Twilight Sanctum</option>
              <option value="golden" ${activePreset === 'golden' ? 'selected' : ''}>Citadel Golden</option>
              <option value="storm" ${activePreset === 'storm' ? 'selected' : ''}>Moonlit Storm</option>
              <option value="clear" ${activePreset === 'clear' ? 'selected' : ''}>Clear Dawn</option>
            </select>
          </div>
          <label class="flex items-center gap-1.5 text-[11px] pb-1 cursor-pointer">
            <input type="checkbox" ${lighting.isEnabled() ? 'checked' : ''} data-sc-light-on /> Dynamic Lighting Enabled
          </label>
          <div class="pf-field-row">
            <span class="pf-field-label">Ambient Light</span>
            <div class="flex items-center gap-2 min-w-0">
              <input type="color" class="h-6 w-9 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer shrink-0" value="${numToHex(ambient.color)}" data-sc-ambcol />
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="0.85" step="0.01" value="${ambient.alpha.toFixed(2)}" data-sc-ambalpha />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-ambalpha-val>${ambient.alpha.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Sun / Moon</span>
            <div class="flex items-center gap-2 min-w-0">
              <input type="color" class="h-6 w-9 bg-transparent border border-[var(--pf-border)] rounded cursor-pointer shrink-0" value="${numToHex(dir.color)}" data-sc-dircol />
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="0.65" step="0.01" value="${dir.intensity.toFixed(2)}" data-sc-dirint />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-dirint-val>${dir.intensity.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Light Angle</span>
            <div class="flex items-center gap-2 min-w-0">
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="-180" max="180" step="1" value="${dirDeg}" data-sc-dirang />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[36px] text-right shrink-0" data-sc-dirang-val>${dirDeg}&deg;</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Shadow Opacity</span>
            <div class="flex items-center gap-2 min-w-0">
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="0.9" step="0.02" value="${shadow.opacity.toFixed(2)}" data-sc-shadop />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-shadop-val>${shadow.opacity.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Shadow Length</span>
            <div class="flex items-center gap-2 min-w-0">
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0.4" max="2.2" step="0.05" value="${shadow.length.toFixed(2)}" data-sc-shadlen />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-shadlen-val>${shadow.length.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Shadow Softness</span>
            <div class="flex items-center gap-2 min-w-0">
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="1" step="0.02" value="${shadow.softness.toFixed(2)}" data-sc-shadsoft />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-shadsoft-val>${shadow.softness.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Light Falloff</span>
            <div class="flex items-center gap-2 min-w-0">
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0.4" max="2.0" step="0.05" value="${shadow.falloff.toFixed(2)}" data-sc-falloff />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-falloff-val>${shadow.falloff.toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Fog Density</span>
            <div class="flex items-center gap-2 min-w-0">
              <input type="checkbox" ${fog.isFogEnabled() ? 'checked' : ''} data-sc-fogon />
              <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="0.65" step="0.01" value="${fog.getDensity().toFixed(2)}" data-sc-fogdens />
              <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-fogdens-val>${fog.getDensity().toFixed(2)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Color Grade</span>
            <select class="pf-select" data-sc-grade>
              ${(['twilight', 'golden', 'storm', 'clear'] as ColorGradePreset[])
                .map((p) => `<option value="${p}" ${activePreset === p ? 'selected' : ''}>${p}</option>`)
                .join('')}
            </select>
          </div>
          <div class="pt-1 mt-1 border-t border-[var(--pf-border)]/70">
            <label class="flex items-center gap-1.5 text-[11px] py-1 cursor-pointer">
              <input type="checkbox" ${bloom.enabled ? 'checked' : ''} data-sc-bloom-on /> Bloom Glow Post-Process
            </label>
            <div class="pf-field-row">
              <span class="pf-field-label">Bloom Intensity</span>
              <div class="flex items-center gap-2 min-w-0">
                <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0" max="1.8" step="0.02" value="${bloom.intensity.toFixed(2)}" data-sc-bloomint />
                <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-bloomint-val>${bloom.intensity.toFixed(2)}</span>
              </div>
            </div>
            <div class="pf-field-row">
              <span class="pf-field-label">Bloom Threshold</span>
              <div class="flex items-center gap-2 min-w-0">
                <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="0.15" max="0.95" step="0.02" value="${bloom.threshold.toFixed(2)}" data-sc-bloomthresh />
                <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-bloomthresh-val>${bloom.threshold.toFixed(2)}</span>
              </div>
            </div>
            <div class="pf-field-row">
              <span class="pf-field-label">Bloom Radius</span>
              <div class="flex items-center gap-2 min-w-0">
                <input class="flex-1 min-w-0 accent-blue-500 cursor-pointer" type="range" min="1.0" max="10.0" step="0.2" value="${bloom.radius.toFixed(1)}" data-sc-bloomrad />
                <span class="pf-num text-[10px] text-[var(--pf-text-dim)] w-[30px] text-right shrink-0" data-sc-bloomrad-val>${bloom.radius.toFixed(1)}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="pf-section">
          <div class="pf-section-title"><span>World &amp; Projection</span></div>
          <div class="pf-field-row">
            <span class="pf-field-label">Scene Name</span>
            <span class="text-[11px] font-medium truncate">${escapeHtml(meta?.name ?? 'Scene')}</span>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Projection</span>
            <select class="pf-select" data-sc-proj>
              <option value="topdown-25d" ${world.getProjectionMode() === 'topdown-25d' ? 'selected' : ''}>Top-Down 2.5D</option>
              <option value="isometric" ${world.getProjectionMode() === 'isometric' ? 'selected' : ''}>Isometric 2:1</option>
            </select>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Bounds (W/H)</span>
            <div class="grid grid-cols-2 gap-1.5">
              <input class="pf-input" type="number" step="64" value="${bounds.width}" data-sc-bw />
              <input class="pf-input" type="number" step="64" value="${bounds.height}" data-sc-bh />
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Tile Grid</span>
            <span class="pf-num text-[11px] text-[var(--pf-text-dim)]">${meta?.tileLayer.width ?? 0} x ${meta?.tileLayer.height ?? 0} (${meta?.tileLayer.tileWidth ?? 0}px)</span>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Parallax</span>
            <span class="pf-num text-[11px] text-[var(--pf-text-dim)]">Far ${meta?.parallax.farFactorX ?? 0} / Mid ${meta?.parallax.midFactorX ?? 0}</span>
          </div>
        </div>
        <div class="pf-section">
          <div class="pf-section-title"><span>Editor Camera</span></div>
          <div class="pf-field-row">
            <span class="pf-field-label">Position</span>
            <div class="grid grid-cols-2 gap-1.5 pf-num text-[11px] text-[var(--pf-text-dim)]">
              <span>X: ${world.camera.x.toFixed(0)}</span>
              <span>Y: ${world.camera.y.toFixed(0)}</span>
            </div>
          </div>
          <div class="pf-field-row">
            <span class="pf-field-label">Zoom</span>
            <input class="pf-input" type="number" step="0.1" min="0.4" max="2.5" value="${world.camera.zoom.toFixed(2)}" data-sc-zoom />
          </div>
        </div>
        <div class="pf-section">
          <div class="pf-section-title">
            <span>Grid &amp; Alignment Guides</span>
            <span class="text-[10px] font-normal text-[var(--pf-text-muted)]">${world.getProjectionMode() === 'isometric' ? '0.25 tile' : `${this.store.getGridSize()}px`}</span>
          </div>
          <div class="flex items-center justify-between gap-2 text-[11px] pb-1">
            <label class="flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <input type="checkbox" ${this.store.isGridEnabled() ? 'checked' : ''} data-sc-grid-on /> Grid
            </label>
            <label class="flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <input type="checkbox" ${this.store.isSnapEnabled() ? 'checked' : ''} data-sc-snap-on /> Snap
            </label>
            <label class="flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <input type="checkbox" ${this.store.isAlignGuidesEnabled() ? 'checked' : ''} data-sc-guides-on /> Guides
            </label>
          </div>
          ${
            world.getProjectionMode() !== 'isometric'
              ? `<div class="pf-field-row">
                   <span class="pf-field-label">Grid Size</span>
                   <select class="pf-select" aria-label="Grid Snap Size" data-sc-gridsize>
                     ${[16, 32, 48, 64, 96]
                       .map((s) => `<option value="${s}" ${this.store.getGridSize() === s ? 'selected' : ''}>${s}px</option>`)
                       .join('')}
                   </select>
                 </div>`
              : ''
          }
          <div class="text-[10px] text-[var(--pf-text-muted)]">Hold Alt while dragging gizmos to bypass snap &amp; guides.</div>
        </div>
        <div class="pf-section">
          <div class="pf-section-title"><span>Tile Brush Palette (T)</span></div>
          <div class="flex flex-wrap gap-1.5">
            <button class="pf-btn pf-btn-surface ${this.store.getActiveTileGid() === 1 ? 'pf-btn-active' : ''}" data-si-tile="1">Moss</button>
            <button class="pf-btn pf-btn-surface ${this.store.getActiveTileGid() === 2 ? 'pf-btn-active' : ''}" data-si-tile="2">Cobble</button>
            <button class="pf-btn pf-btn-surface ${this.store.getActiveTileGid() === 3 ? 'pf-btn-active' : ''}" data-si-tile="3">Runic Slate</button>
          </div>
        </div>
        <div class="pf-section text-[11px] text-[var(--pf-text-muted)] space-y-1">
          <div class="text-[var(--pf-text-dim)] font-semibold">Studio Controls</div>
          <div>Right-click Viewport or Hierarchy rows for context actions.</div>
          <div>Press F to focus selected, F2 to rename, F5 to play.</div>
        </div>
      </div>
    `;

    this.wireSceneListeners(bounds);
  }

  private wireSceneListeners(bounds: { width: number; height: number }): void {
    if (!this.root) return;

    const bindRealtime = (
      selector: string,
      label: string,
      applyVal: (s: SerializedScene, el: HTMLInputElement) => void,
      readoutSelector?: string,
      formatReadout?: (el: HTMLInputElement) => string
    ): void => {
      const el = this.root?.querySelector<HTMLInputElement>(selector);
      if (!el) return;
      const readout = readoutSelector ? this.root?.querySelector<HTMLElement>(readoutSelector) : null;
      let startSnap: SerializedScene | null = null;

      const begin = (): void => {
        if (!startSnap) startSnap = this.store.runtimeScene.exportSnapshot(this.store.services);
      };

      el.addEventListener('pointerdown', begin);
      el.addEventListener('focus', begin);
      el.addEventListener('input', () => {
        begin();
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        this.store.previewSceneEnvironment((s) => applyVal(s, el));
      });
      el.addEventListener('change', () => {
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const before = startSnap ?? undefined;
        startSnap = null;
        this.store.updateSceneEnvironment((s) => applyVal(s, el), label, before);
      });
    };

    this.root.querySelector('[data-sc-lighting-tab]')?.addEventListener('click', () => {
      this.store.setBottomTab('lighting');
    });

    this.root.querySelector<HTMLSelectElement>('[data-sc-mood]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as ColorGradePreset;
      this.store.applyAtmospherePreset(val);
    });

    this.root.querySelector<HTMLInputElement>('[data-sc-light-on]')?.addEventListener('change', (ev) => {
      const checked = (ev.target as HTMLInputElement).checked;
      this.store.updateSceneEnvironment((s) => {
        s.lighting.enabled = checked;
      }, 'Toggle Dynamic Lighting');
    });

    bindRealtime('[data-sc-ambcol]', 'Ambient Color', (s, el) => {
      s.lighting.ambientColor = hexToNum(el.value);
    });
    bindRealtime(
      '[data-sc-ambalpha]',
      'Ambient Intensity',
      (s, el) => {
        s.lighting.ambientAlpha = Number(el.value);
      },
      '[data-sc-ambalpha-val]',
      (el) => Number(el.value).toFixed(2)
    );

    bindRealtime('[data-sc-dircol]', 'Directional Color', (s, el) => {
      s.lighting.directionalColor = hexToNum(el.value);
    });
    bindRealtime(
      '[data-sc-dirint]',
      'Directional Intensity',
      (s, el) => {
        s.lighting.directionalIntensity = Number(el.value);
      },
      '[data-sc-dirint-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-dirang]',
      'Directional Angle',
      (s, el) => {
        s.lighting.directionalAngle = (Number(el.value) * Math.PI) / 180;
      },
      '[data-sc-dirang-val]',
      (el) => `${Math.round(Number(el.value))}\u00b0`
    );

    bindRealtime(
      '[data-sc-shadop]',
      'Shadow Opacity',
      (s, el) => {
        s.lighting.shadowOpacity = Number(el.value);
      },
      '[data-sc-shadop-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-shadlen]',
      'Shadow Length',
      (s, el) => {
        s.lighting.shadowLength = Number(el.value);
      },
      '[data-sc-shadlen-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-shadsoft]',
      'Shadow Softness',
      (s, el) => {
        s.lighting.shadowSoftness = Number(el.value);
      },
      '[data-sc-shadsoft-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-falloff]',
      'Light Falloff',
      (s, el) => {
        s.lighting.lightFalloff = Number(el.value);
      },
      '[data-sc-falloff-val]',
      (el) => Number(el.value).toFixed(2)
    );

    this.root.querySelector<HTMLInputElement>('[data-sc-fogon]')?.addEventListener('change', (ev) => {
      const checked = (ev.target as HTMLInputElement).checked;
      this.store.updateSceneEnvironment((s) => {
        s.lighting.fogEnabled = checked;
      }, 'Toggle Fog');
    });
    bindRealtime(
      '[data-sc-fogdens]',
      'Fog Density',
      (s, el) => {
        s.lighting.fogDensity = Number(el.value);
      },
      '[data-sc-fogdens-val]',
      (el) => Number(el.value).toFixed(2)
    );

    this.root.querySelector<HTMLSelectElement>('[data-sc-grade]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as ColorGradePreset;
      this.store.updateSceneEnvironment((s) => {
        s.lighting.gradingPreset = val;
      }, 'Color Grading Preset');
    });

    this.root.querySelector<HTMLInputElement>('[data-sc-bloom-on]')?.addEventListener('change', (ev) => {
      const checked = (ev.target as HTMLInputElement).checked;
      this.store.updateSceneEnvironment((s) => {
        s.lighting.bloomEnabled = checked;
      }, 'Toggle Bloom Glow');
    });
    bindRealtime(
      '[data-sc-bloomint]',
      'Bloom Intensity',
      (s, el) => {
        s.lighting.bloomIntensity = Number(el.value);
      },
      '[data-sc-bloomint-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-bloomthresh]',
      'Bloom Threshold',
      (s, el) => {
        s.lighting.bloomThreshold = Number(el.value);
      },
      '[data-sc-bloomthresh-val]',
      (el) => Number(el.value).toFixed(2)
    );
    bindRealtime(
      '[data-sc-bloomrad]',
      'Bloom Radius',
      (s, el) => {
        s.lighting.bloomRadius = Number(el.value);
      },
      '[data-sc-bloomrad-val]',
      (el) => Number(el.value).toFixed(1)
    );

    this.root.querySelector<HTMLSelectElement>('[data-sc-proj]')?.addEventListener('change', (ev) => {
      const mode = (ev.target as HTMLSelectElement).value as 'topdown-25d' | 'isometric';
      this.store.updateSceneEnvironment((s) => {
        s.projectionMode = mode;
      }, `Set Projection ${mode}`);
      const active = this.store.runtimeScene.getActiveSceneData();
      if (active) this.store.runtimeScene.rebuildTiles(active, this.store.services);
    });

    const bwInput = this.root.querySelector<HTMLInputElement>('[data-sc-bw]');
    const bhInput = this.root.querySelector<HTMLInputElement>('[data-sc-bh]');
    const applyBounds = (): void => {
      const w = Number(bwInput?.value ?? bounds.width);
      const h = Number(bhInput?.value ?? bounds.height);
      this.store.updateSceneEnvironment((s) => {
        s.bounds = { width: Math.max(256, w), height: Math.max(256, h) };
      }, 'Resize World Bounds');
    };
    bwInput?.addEventListener('change', applyBounds);
    bhInput?.addEventListener('change', applyBounds);

    this.root.querySelector<HTMLInputElement>('[data-sc-zoom]')?.addEventListener('change', (ev) => {
      this.store.setCameraZoom(Number((ev.target as HTMLInputElement).value));
    });

    this.root.querySelector<HTMLInputElement>('[data-sc-grid-on]')?.addEventListener('change', () => {
      this.store.toggleGrid();
    });
    this.root.querySelector<HTMLInputElement>('[data-sc-snap-on]')?.addEventListener('change', () => {
      this.store.toggleSnap();
    });
    this.root.querySelector<HTMLInputElement>('[data-sc-guides-on]')?.addEventListener('change', () => {
      this.store.toggleAlignGuides();
    });
    this.root.querySelector<HTMLSelectElement>('[data-sc-gridsize]')?.addEventListener('change', (ev) => {
      this.store.setGridSize(Number((ev.target as HTMLSelectElement).value));
    });

    this.root.querySelectorAll('[data-si-tile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setActiveTileGid(Number(btn.getAttribute('data-si-tile')));
        this.store.setTool('tile');
      });
    });
  }

  private wireEntityListeners(entity: Entity): void {
    if (!this.root) return;
    const commit = (label: string, mutator: (e: Entity) => void): void => {
      const before = serializeEntity(entity);
      this.store.commitEntitySnapshotChange(entity.id, label, before, mutator);
    };

    const bindVal = (sel: string, event: 'change' | 'input', handler: (el: HTMLInputElement | HTMLSelectElement) => void): void => {
      const el = this.root?.querySelector<HTMLInputElement | HTMLSelectElement>(sel);
      el?.addEventListener(event, () => handler(el));
    };

    bindVal('[data-ins="name"]', 'change', (el) => commit(`Rename ${entity.name}`, (e) => { e.name = el.value.trim() || e.name; }));
    bindVal('[data-ins="tag"]', 'change', (el) => commit(`Change Tag`, (e) => { e.tag = el.value.trim() || 'default'; }));
    bindVal('[data-ins="folder"]', 'change', (el) => commit(`Change Folder`, (e) => { e.folder = el.value.trim() || 'Scene'; }));
    bindVal('[data-ins="parent"]', 'change', (el) => {
      const raw = el.value;
      const nextParentId = raw ? Number(raw) : null;
      const childWorld = this.store.services.entities.getWorldTransform(entity);
      const nextParent = nextParentId !== null ? this.store.services.entities.getEntity(nextParentId) : undefined;
      const parentWorld = nextParent ? this.store.services.entities.getWorldTransform(nextParent) : { x: 0, y: 0, z: 0 };

      commit(`Set Parent`, (e) => {
        e.parentId = nextParentId;
        if (nextParent) e.folder = nextParent.folder;
        const tr = e.getComponent<TransformComponent>('transform');
        if (tr) {
          tr.x = Number((childWorld.x - parentWorld.x).toFixed(2));
          tr.y = Number((childWorld.y - parentWorld.y).toFixed(2));
          tr.z = Number((childWorld.z - parentWorld.z).toFixed(2));
        }
      });
    });
    bindVal('[data-ins="visible"]', 'change', (el) => commit(`Toggle Visible`, (e) => { e.visible = (el as HTMLInputElement).checked; }));
    bindVal('[data-ins="locked"]', 'change', (el) => commit(`Toggle Locked`, (e) => { e.locked = (el as HTMLInputElement).checked; }));

    bindVal('[data-ins="tx"]', 'change', (el) => commit(`Edit Position X`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.x = Number(el.value); }));
    bindVal('[data-ins="ty"]', 'change', (el) => commit(`Edit Position Y`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.y = Number(el.value); }));
    bindVal('[data-ins="tz"]', 'change', (el) => commit(`Edit Elevation Z`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.z = Number(el.value); }));
    bindVal('[data-ins="trot"]', 'change', (el) => commit(`Edit Rotation`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.rotation = (Number(el.value) * Math.PI) / 180; }));
    bindVal('[data-ins="tsx"]', 'change', (el) => commit(`Edit Scale X`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.scaleX = Number(el.value); }));
    bindVal('[data-ins="tsy"]', 'change', (el) => commit(`Edit Scale Y`, (e) => { const t = e.getComponent<TransformComponent>('transform'); if (t) t.scaleY = Number(el.value); }));

    this.root.querySelector<HTMLInputElement>('[data-ins-snap]')?.addEventListener('change', () => {
      this.store.toggleSnap();
    });
    this.root.querySelector<HTMLInputElement>('[data-ins-guides]')?.addEventListener('change', () => {
      this.store.toggleAlignGuides();
    });
    this.root.querySelector<HTMLSelectElement>('[data-ins-gridsize]')?.addEventListener('change', (ev) => {
      this.store.setGridSize(Number((ev.target as HTMLSelectElement).value));
    });
    this.root.querySelector('[data-ins-snap-now]')?.addEventListener('click', () => {
      this.store.snapEntityToGrid(entity.id);
    });
    this.root.querySelector<HTMLButtonElement>('[data-ins-align-x]')?.addEventListener('click', (ev) => {
      const targetId = Number((ev.currentTarget as HTMLButtonElement).getAttribute('data-ins-align-x'));
      if (targetId) this.store.alignEntityToTarget(entity.id, targetId, 'x');
    });
    this.root.querySelector<HTMLButtonElement>('[data-ins-align-y]')?.addEventListener('click', (ev) => {
      const targetId = Number((ev.currentTarget as HTMLButtonElement).getAttribute('data-ins-align-y'));
      if (targetId) this.store.alignEntityToTarget(entity.id, targetId, 'y');
    });

    bindVal('[data-ins="tex"]', 'change', (el) => commit(`Change Texture`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.textureKey = el.value; }));
    bindVal('[data-ins="layer"]', 'change', (el) => commit(`Change Layer`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.layer = el.value as RenderLayerId; }));
    bindVal('[data-ins="ax"]', 'change', (el) => commit(`Edit Anchor X`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.anchorX = Number(el.value); }));
    bindVal('[data-ins="ay"]', 'change', (el) => commit(`Edit Anchor Y`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.anchorY = Number(el.value); }));
    bindVal('[data-ins="tint"]', 'change', (el) => commit(`Change Tint`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.tint = hexToNum(el.value); }));
    bindVal('[data-ins="alpha"]', 'change', (el) => commit(`Change Alpha`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.alpha = Math.min(1, Math.max(0, Number(el.value))); }));
    bindVal('[data-ins="flipX"]', 'change', (el) => commit(`Toggle FlipX`, (e) => { const s = e.getComponent<SpriteComponent>('sprite'); if (s) s.flipX = (el as HTMLInputElement).checked; }));

    bindVal('[data-ins="doff"]', 'change', (el) => commit(`Edit Depth Offset`, (e) => { const d = e.getComponent<DepthComponent>('depth'); if (d) d.offset = Number(el.value); }));
    bindVal('[data-ins="dbias"]', 'change', (el) => commit(`Edit Layer Bias`, (e) => { const d = e.getComponent<DepthComponent>('depth'); if (d) d.layerBias = Number(el.value); }));
    bindVal('[data-ins="dpersp"]', 'change', (el) => commit(`Toggle Perspective`, (e) => { const d = e.getComponent<DepthComponent>('depth'); if (d) d.perspectiveScale = (el as HTMLInputElement).checked; }));
    bindVal('[data-ins="dshad"]', 'change', (el) => commit(`Toggle Shadow`, (e) => { const d = e.getComponent<DepthComponent>('depth'); if (d) d.castShadow = (el as HTMLInputElement).checked; }));

    const bindEntityLightRealtime = (
      selector: string,
      label: string,
      applyLight: (l: LightEmitterComponent, el: HTMLInputElement) => void,
      readoutSelector?: string,
      formatReadout?: (el: HTMLInputElement) => string
    ): void => {
      const el = this.root?.querySelector<HTMLInputElement>(selector);
      if (!el) return;
      const readout = readoutSelector ? this.root?.querySelector<HTMLElement>(readoutSelector) : null;
      let startSnap: ReturnType<typeof serializeEntity> | null = null;
      const begin = (): void => {
        if (!startSnap) startSnap = serializeEntity(entity);
      };
      el.addEventListener('pointerdown', begin);
      el.addEventListener('focus', begin);
      el.addEventListener('input', () => {
        begin();
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const l = entity.getComponent<LightEmitterComponent>('lightEmitter');
        if (l) applyLight(l, el);
      });
      el.addEventListener('change', () => {
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const before = startSnap ?? serializeEntity(entity);
        startSnap = null;
        this.store.commitEntitySnapshotChange(entity.id, label, before, (e) => {
          const l = e.getComponent<LightEmitterComponent>('lightEmitter');
          if (l) applyLight(l, el);
        });
      });
    };

    bindEntityLightRealtime('[data-ins="lcol"]', 'Light Color', (l, el) => {
      l.color = hexToNum(el.value);
    });
    bindVal('[data-ins="lon"]', 'change', (el) => commit(`Light Toggle`, (e) => { const l = e.getComponent<LightEmitterComponent>('lightEmitter'); if (l) l.enabled = (el as HTMLInputElement).checked; }));
    bindEntityLightRealtime(
      '[data-ins="lrad"]',
      'Light Radius',
      (l, el) => {
        l.radius = Number(el.value);
      },
      '[data-ins-val="lrad"]',
      (el) => `${Math.round(Number(el.value))}px`
    );
    bindEntityLightRealtime(
      '[data-ins="lfalloff"]',
      'Light Falloff',
      (l, el) => {
        l.falloff = Number(el.value);
      },
      '[data-ins-val="lfalloff"]',
      (el) => Number(el.value).toFixed(2)
    );
    bindEntityLightRealtime(
      '[data-ins="lint"]',
      'Light Intensity',
      (l, el) => {
        l.intensity = Number(el.value);
      },
      '[data-ins-val="lint"]',
      (el) => Number(el.value).toFixed(2)
    );
    bindEntityLightRealtime(
      '[data-ins="loffy"]',
      'Light Y Offset',
      (l, el) => {
        l.offsetY = Number(el.value);
      },
      '[data-ins-val="loffy"]',
      (el) => `${Math.round(Number(el.value))}px`
    );
    bindVal('[data-ins="lfspd"]', 'change', (el) => commit(`Light Flicker Speed`, (e) => { const l = e.getComponent<LightEmitterComponent>('lightEmitter'); if (l) l.flickerSpeed = Number(el.value); }));
    bindVal('[data-ins="lfamt"]', 'change', (el) => commit(`Light Flicker Amount`, (e) => { const l = e.getComponent<LightEmitterComponent>('lightEmitter'); if (l) l.flickerAmount = Number(el.value); }));

    const bindEntityEmitterRealtime = (
      selector: string,
      label: string,
      applyEmitter: (em: ParticleEmitterComponent, el: HTMLInputElement) => void,
      readoutSelector?: string,
      formatReadout?: (el: HTMLInputElement) => string
    ): void => {
      const el = this.root?.querySelector<HTMLInputElement>(selector);
      if (!el) return;
      const readout = readoutSelector ? this.root?.querySelector<HTMLElement>(readoutSelector) : null;
      let startSnap: ReturnType<typeof serializeEntity> | null = null;
      const begin = (): void => {
        if (!startSnap) startSnap = serializeEntity(entity);
      };
      el.addEventListener('pointerdown', begin);
      el.addEventListener('focus', begin);
      el.addEventListener('input', () => {
        begin();
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const em = entity.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) applyEmitter(em, el);
      });
      el.addEventListener('change', () => {
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const before = startSnap ?? serializeEntity(entity);
        startSnap = null;
        this.store.commitEntitySnapshotChange(entity.id, label, before, (e) => {
          const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
          if (em) applyEmitter(em, el);
        });
      });
    };

    bindVal('[data-ins="ppreset"]', 'change', (el) => {
      const preset = el.value as ParticleEmitterPreset;
      commit(`Emitter Preset: ${preset}`, (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (!em) return;
        em.preset = preset;
        if (preset !== 'custom') {
          Object.assign(em, PARTICLE_EMITTER_PRESETS[preset]);
        }
      });
    });
    bindVal('[data-ins="pon"]', 'change', (el) =>
      commit('Toggle Particle Emitter', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) em.enabled = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="pblend"]', 'change', (el) =>
      commit('Emitter Blend Mode', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) {
          em.blendMode = el.value as 'add' | 'normal';
          em.preset = 'custom';
        }
      })
    );
    bindEntityEmitterRealtime('[data-ins="pcol"]', 'Emitter Start Color', (em, el) => {
      em.color = hexToNum(el.value);
      em.preset = 'custom';
    });
    bindEntityEmitterRealtime('[data-ins="pcol2"]', 'Emitter End Color', (em, el) => {
      em.secondaryColor = hexToNum(el.value);
      em.preset = 'custom';
    });
    bindEntityEmitterRealtime(
      '[data-ins="prate"]',
      'Emitter Rate',
      (em, el) => {
        em.rate = Number(el.value);
        em.preset = 'custom';
      },
      '[data-ins-val="prate"]',
      (el) => `${Math.round(Number(el.value))}/s`
    );
    bindEntityEmitterRealtime(
      '[data-ins="prad"]',
      'Emitter Radius',
      (em, el) => {
        em.radius = Number(el.value);
      },
      '[data-ins-val="prad"]',
      (el) => `${Math.round(Number(el.value))}px`
    );
    bindEntityEmitterRealtime(
      '[data-ins="plife"]',
      'Emitter Lifetime',
      (em, el) => {
        em.life = Number(el.value);
        em.preset = 'custom';
      },
      '[data-ins-val="plife"]',
      (el) => `${Number(el.value).toFixed(1)}s`
    );
    bindEntityEmitterRealtime(
      '[data-ins="pspd"]',
      'Emitter Speed',
      (em, el) => {
        em.speed = Number(el.value);
        em.preset = 'custom';
      },
      '[data-ins-val="pspd"]',
      (el) => `${Math.round(Number(el.value))}`
    );
    bindEntityEmitterRealtime(
      '[data-ins="pdir"]',
      'Emitter Direction',
      (em, el) => {
        em.direction = (Number(el.value) * Math.PI) / 180;
      },
      '[data-ins-val="pdir"]',
      (el) => `${Math.round(Number(el.value))}\u00b0`
    );
    bindEntityEmitterRealtime(
      '[data-ins="pspread"]',
      'Emitter Spread',
      (em, el) => {
        em.spread = (Number(el.value) * Math.PI) / 180;
        em.preset = 'custom';
      },
      '[data-ins-val="pspread"]',
      (el) => `${Math.round(Number(el.value))}\u00b0`
    );
    bindEntityEmitterRealtime(
      '[data-ins="pgrav"]',
      'Emitter Gravity',
      (em, el) => {
        em.gravity = Number(el.value);
        em.preset = 'custom';
      },
      '[data-ins-val="pgrav"]',
      (el) => `${Math.round(Number(el.value))}`
    );
    bindVal('[data-ins="psize"]', 'change', (el) =>
      commit('Emitter Particle Size', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) {
          em.size = Math.max(0.12, Math.min(2.5, Number(el.value)));
          em.preset = 'custom';
        }
      })
    );
    bindVal('[data-ins="palpha"]', 'change', (el) =>
      commit('Emitter Opacity', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) {
          em.alpha = Math.max(0.05, Math.min(1, Number(el.value)));
          em.preset = 'custom';
        }
      })
    );
    bindVal('[data-ins="poffx"]', 'change', (el) =>
      commit('Emitter X Offset', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) em.offsetX = Number(el.value);
      })
    );
    bindVal('[data-ins="poffy"]', 'change', (el) =>
      commit('Emitter Y Offset', (e) => {
        const em = e.getComponent<ParticleEmitterComponent>('particleEmitter');
        if (em) em.offsetY = Number(el.value);
      })
    );

    bindVal('[data-ins="cshape"]', 'change', (el) => commit(`Collider Shape`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.shape = el.value as 'rect' | 'circle'; }));
    bindVal('[data-ins="clayer"]', 'change', (el) => commit(`Collider Layer`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.layer = el.value as CollisionLayerName; }));
    bindVal('[data-ins="crad"]', 'change', (el) => commit(`Collider Radius`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.radius = Number(el.value); }));
    bindVal('[data-ins="cw"]', 'change', (el) => commit(`Collider Width`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.width = Number(el.value); }));
    bindVal('[data-ins="ch"]', 'change', (el) => commit(`Collider Height`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.height = Number(el.value); }));
    bindVal('[data-ins="cstatic"]', 'change', (el) => commit(`Collider Static`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.isStatic = (el as HTMLInputElement).checked; }));
    bindVal('[data-ins="csensor"]', 'change', (el) => commit(`Collider Sensor`, (e) => { const c = e.getComponent<ColliderComponent>('collider'); if (c) c.isSensor = (el as HTMLInputElement).checked; }));

    const bindEntityTriggerRealtime = (
      selector: string,
      label: string,
      applyTrigger: (t: TriggerVolumeComponent, el: HTMLInputElement) => void,
      readoutSelector?: string,
      formatReadout?: (el: HTMLInputElement) => string
    ): void => {
      const el = this.root?.querySelector<HTMLInputElement>(selector);
      if (!el) return;
      const readout = readoutSelector ? this.root?.querySelector<HTMLElement>(readoutSelector) : null;
      let startSnap: ReturnType<typeof serializeEntity> | null = null;
      const begin = (): void => {
        if (!startSnap) startSnap = serializeEntity(entity);
      };
      el.addEventListener('pointerdown', begin);
      el.addEventListener('focus', begin);
      el.addEventListener('input', () => {
        begin();
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const t = entity.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) applyTrigger(t, el);
      });
      el.addEventListener('change', () => {
        if (readout && formatReadout) readout.textContent = formatReadout(el);
        const before = startSnap ?? serializeEntity(entity);
        startSnap = null;
        this.store.commitEntitySnapshotChange(entity.id, label, before, (e) => {
          const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
          if (t) applyTrigger(t, el);
        });
      });
    };

    bindVal('[data-ins="trgen"]', 'change', (el) =>
      commit('Toggle Trigger Volume', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.enabled = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="trgonce"]', 'change', (el) =>
      commit('Trigger Once', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.once = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="trgshape"]', 'change', (el) =>
      commit('Trigger Shape', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.shape = el.value as 'rect' | 'circle';
      })
    );
    bindEntityTriggerRealtime('[data-ins="trgcol"]', 'Trigger Color', (t, el) => {
      t.color = hexToNum(el.value);
    });
    bindEntityTriggerRealtime(
      '[data-ins="trgrad"]',
      'Trigger Radius',
      (t, el) => {
        t.radius = Math.max(16, Math.min(320, Number(el.value)));
      },
      '[data-ins-val="trgrad"]',
      (el) => `${Math.round(Number(el.value))}px`
    );
    bindVal('[data-ins="trgw"]', 'change', (el) =>
      commit('Trigger Width', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.width = Math.max(16, Math.min(640, Number(el.value)));
      })
    );
    bindVal('[data-ins="trgh"]', 'change', (el) =>
      commit('Trigger Height', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.height = Math.max(16, Math.min(640, Number(el.value)));
      })
    );
    bindVal('[data-ins="trgoffx"]', 'change', (el) =>
      commit('Trigger X Offset', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.offsetX = Number(el.value);
      })
    );
    bindVal('[data-ins="trgoffy"]', 'change', (el) =>
      commit('Trigger Y Offset', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.offsetY = Number(el.value);
      })
    );
    bindVal('[data-ins="trgmode"]', 'change', (el) =>
      commit('Trigger Mode', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.mode = el.value as TriggerMode;
      })
    );
    bindVal('[data-ins="trgact"]', 'change', (el) =>
      commit('Trigger Action', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.action = el.value as TriggerAction;
      })
    );
    bindVal('[data-ins="trgtarget"]', 'change', (el) =>
      commit('Trigger Target', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.targetEntityId = el.value ? Number(el.value) : null;
      })
    );
    bindVal('[data-ins="trgprompt"]', 'change', (el) =>
      commit('Trigger Prompt', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.prompt = el.value;
      })
    );
    bindVal('[data-ins="trgcool"]', 'change', (el) =>
      commit('Trigger Cooldown', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.cooldown = Math.max(0, Number(el.value));
      })
    );

    bindVal('[data-ins="prtuseent"]', 'change', (el) =>
      commit('Portal Destination Source', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.portalUseEntityTarget = el.value === 'entity';
      })
    );
    bindVal('[data-ins="prtx"]', 'change', (el) =>
      commit('Portal Target X', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.portalTargetX = Number(el.value);
      })
    );
    bindVal('[data-ins="prty"]', 'change', (el) =>
      commit('Portal Target Y', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.portalTargetY = Number(el.value);
      })
    );
    bindVal('[data-ins="prtoffx"]', 'change', (el) =>
      commit('Portal Offset X', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.portalOffsetX = Number(el.value);
      })
    );
    bindVal('[data-ins="prtoffy"]', 'change', (el) =>
      commit('Portal Offset Y', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) t.portalOffsetY = Number(el.value);
      })
    );
    this.root.querySelector('[data-ins-portal-snap]')?.addEventListener('click', () => {
      this.store.snapPortalTargetToGrid(entity.id);
    });
    this.root.querySelector<HTMLButtonElement>('[data-ins-portal-align-x]')?.addEventListener('click', (ev) => {
      const targetId = Number((ev.currentTarget as HTMLButtonElement).getAttribute('data-ins-portal-align-x'));
      if (targetId) this.store.alignPortalTargetToEntity(entity.id, targetId, 'x');
    });
    this.root.querySelector<HTMLButtonElement>('[data-ins-portal-align-y]')?.addEventListener('click', (ev) => {
      const targetId = Number((ev.currentTarget as HTMLButtonElement).getAttribute('data-ins-portal-align-y'));
      if (targetId) this.store.alignPortalTargetToEntity(entity.id, targetId, 'y');
    });
    this.root.querySelector('[data-ins-portal-cam]')?.addEventListener('click', () => {
      const world = this.store.services.world;
      const camPos =
        world.getProjectionMode() === 'isometric'
          ? world.coordinates.isoToWorld(world.camera.x, world.camera.y)
          : { x: world.camera.x, y: world.camera.y };
      commit('Set Portal Target to Camera', (e) => {
        const t = e.getComponent<TriggerVolumeComponent>('triggerVolume');
        if (t) {
          t.portalTargetX = Math.round(camPos.x);
          t.portalTargetY = Math.round(camPos.y);
          t.portalUseEntityTarget = false;
        }
      });
    });

    bindVal('[data-ins="dooropen"]', 'change', (el) =>
      commit('Toggle Door Open', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.open = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="doorlock"]', 'change', (el) =>
      commit('Toggle Door Locked', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.locked = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="dooranim"]', 'change', (el) =>
      commit('Door Animation', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.animationStyle = el.value as DoorAnimationStyle;
      })
    );
    bindVal('[data-ins="doorz"]', 'change', (el) =>
      commit('Door Lift Height', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.openOffsetZ = Math.max(0, Number(el.value));
      })
    );
    bindVal('[data-ins="doorspd"]', 'change', (el) =>
      commit('Door Speed', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.speed = Math.max(0.5, Number(el.value));
      })
    );
    bindVal('[data-ins="doortexc"]', 'change', (el) =>
      commit('Door Closed Texture', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.closedTextureKey = el.value;
      })
    );
    bindVal('[data-ins="doortexo"]', 'change', (el) =>
      commit('Door Open Texture', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.openTextureKey = el.value;
      })
    );
    bindVal('[data-ins="doorsnd"]', 'change', (el) =>
      commit('Door Sound', (e) => {
        const d = e.getComponent<DoorComponent>('door');
        if (d) d.openSound = el.value;
      })
    );

    bindVal('[data-ins="aclip"]', 'change', (el) => {
      const a = entity.getComponent<AnimationComponent>('animation');
      if (a) {
        a.player.play(el.value, true);
        this.store.services.renderSync.sync();
      }
    });

    this.root.querySelector('[data-ins-scene]')?.addEventListener('click', () => {
      this.store.selectEntity(null);
    });

    this.root.querySelector('[data-ins-fixasset]')?.addEventListener('click', () => {
      this.store.setBottomTab('assets');
    });

    this.root.querySelector('[data-ins-add="sprite"]')?.addEventListener('click', () => {
      commit(`Add Sprite`, (e) => {
        e.addComponent(createSprite('fern_cluster', { anchorX: 0.5, anchorY: 0.88 }));
      });
    });

    this.root.querySelector('[data-ins-add="depth"]')?.addEventListener('click', () => {
      commit(`Add Depth`, (e) => {
        e.addComponent(createDepth({ offset: 2, perspectiveScale: true, castShadow: true }));
      });
    });

    this.root.querySelector('[data-ins-add="light"]')?.addEventListener('click', () => {
      commit(`Add Light Emitter`, (e) => {
        e.addComponent(
          createLightEmitter({
            lightId: `ent_light_${e.id}`,
            color: 0xf59e0b,
            radius: 190,
            intensity: 0.72,
          })
        );
      });
    });

    this.root.querySelector('[data-ins-add="emitter"]')?.addEventListener('click', () => {
      commit(`Add Particle Emitter`, (e) => {
        e.addComponent(
          createParticleEmitter({
            emitterId: `ent_fx_${e.id}`,
            preset: 'embers',
          })
        );
      });
    });

    this.root.querySelector('[data-ins-add="collider"]')?.addEventListener('click', () => {
      commit(`Add Collider`, (e) => {
        e.addComponent(
          createCollider({
            bodyId: `ent_col_${e.id}`,
            shape: 'rect',
            width: 36,
            height: 24,
            radius: 18,
            offsetX: 0,
            offsetY: -4,
            isStatic: true,
            isSensor: false,
            layer: 'PROP',
          })
        );
      });
    });

    this.root.querySelector('[data-ins-add="trigger"]')?.addEventListener('click', () => {
      commit('Add Trigger Volume', (e) => {
        e.addComponent(createTriggerVolume({ triggerId: `ent_trg_${e.id}` }));
      });
    });

    this.root.querySelector('[data-ins-add="door"]')?.addEventListener('click', () => {
      commit('Add Interactive Door', (e) => {
        e.addComponent(createDoor({ doorId: `ent_door_${e.id}` }));
      });
    });

    this.root.querySelector('[data-ins-add="itemPickup"]')?.addEventListener('click', () => {
      commit('Add Inventory Item', (e) => {
        e.addComponent(createItemPickup({ itemId: `item_${e.id}`, name: e.name || 'Relic Item' }));
      });
    });

    bindVal('[data-ins="itemid"]', 'change', (el) =>
      commit('Item ID', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p && el.value.trim()) p.itemId = el.value.trim();
      })
    );
    bindVal('[data-ins="itemname"]', 'change', (el) =>
      commit('Item Name', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p && el.value.trim()) p.name = el.value.trim();
      })
    );
    bindVal('[data-ins="itemcat"]', 'change', (el) =>
      commit('Item Category', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.category = el.value as InventoryItemCategory;
      })
    );
    bindVal('[data-ins="itemicon"]', 'change', (el) =>
      commit('Item Icon', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.iconKey = el.value;
      })
    );
    bindVal('[data-ins="itemqty"]', 'change', (el) =>
      commit('Item Quantity', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.quantity = Math.max(1, Math.floor(Number(el.value)));
      })
    );
    bindVal('[data-ins="itemrad"]', 'change', (el) =>
      commit('Item Pickup Radius', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.radius = Math.max(16, Math.min(200, Number(el.value)));
      })
    );
    bindVal('[data-ins="itemcol"]', 'change', (el) =>
      commit('Item Color', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.color = hexToNum(el.value);
      })
    );
    bindVal('[data-ins="itemauto"]', 'change', (el) =>
      commit('Item Auto-Pickup', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.autoPickup = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="itemdesc"]', 'change', (el) =>
      commit('Item Description', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.description = el.value;
      })
    );
    bindVal('[data-ins="itemheal"]', 'change', (el) =>
      commit('Item Heal HP', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.healAmount = Math.max(1, Math.min(500, Math.round(Number(el.value) || 45)));
      })
    );
    bindVal('[data-ins="itematk"]', 'change', (el) =>
      commit('Item ATK Bonus', (e) => {
        const p = e.getComponent<ItemPickupComponent>('itemPickup');
        if (p) p.attackBonus = Math.max(0, Math.min(250, Math.round(Number(el.value) || 0)));
      })
    );

    this.root.querySelector('[data-ins-add="combat"]')?.addEventListener('click', () => {
      commit('Add Combat & Vitals', (e) => {
        const npcComp = e.getComponent<NpcAgentComponent>('npcAgent');
        const isEnemy = npcComp?.role === 'enemy';
        const isPlayer = e.tag === 'player';
        e.addComponent(
          createCombat({
            faction: isEnemy ? 'enemy' : isPlayer ? 'player' : 'neutral',
            hp: isEnemy ? 90 : 100,
            maxHp: isEnemy ? 90 : 100,
            attackDamage: isEnemy ? 14 : 18,
            attackRange: isEnemy ? 52 : 78,
            attackCooldown: isEnemy ? 1.05 : 0.36,
          })
        );
      });
    });
    bindVal('[data-ins="cbon"]', 'change', (el) =>
      commit('Toggle Combat Enabled', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.enabled = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="cbfaction"]', 'change', (el) =>
      commit('Combat Faction', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.faction = el.value as CombatFaction;
      })
    );
    bindVal('[data-ins="cbhp"]', 'change', (el) =>
      commit('Combat HP', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.hp = Math.max(0, Math.min(c.maxHp, Math.round(Number(el.value) || 0)));
      })
    );
    bindVal('[data-ins="cbmaxhp"]', 'change', (el) =>
      commit('Combat Max HP', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) {
          c.maxHp = Math.max(5, Math.min(9999, Math.round(Number(el.value) || 100)));
          c.hp = Math.min(c.hp, c.maxHp);
        }
      })
    );
    bindVal('[data-ins="cbdmg"]', 'change', (el) =>
      commit('Combat Attack Damage', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.attackDamage = Math.max(1, Math.min(500, Math.round(Number(el.value) || 1)));
      })
    );
    bindVal('[data-ins="cbrange"]', 'change', (el) =>
      commit('Combat Attack Range', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.attackRange = Math.max(24, Math.min(360, Math.round(Number(el.value) || 52)));
      })
    );
    bindVal('[data-ins="cbcd"]', 'change', (el) =>
      commit('Combat Attack Cooldown', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.attackCooldown = Math.max(0.15, Math.min(5, Number(el.value) || 0.4));
      })
    );
    bindVal('[data-ins="cbkb"]', 'change', (el) =>
      commit('Combat Knockback', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.knockback = Math.max(0, Math.min(400, Math.round(Number(el.value) || 0)));
      })
    );
    bindVal('[data-ins="cbrespawn"]', 'change', (el) =>
      commit('Combat Respawn Delay', (e) => {
        const c = e.getComponent<CombatStatsComponent>('combat');
        if (c) c.respawnDelay = Math.max(0, Math.min(120, Number(el.value) || 0));
      })
    );

    this.root.querySelector('[data-ins-add="npcAgent"]')?.addEventListener('click', () => {
      commit('Add NPC / AI Agent', (e) => {
        const trComp = e.getComponent<TransformComponent>('transform');
        const baseX = trComp?.x ?? 0;
        const baseY = trComp?.y ?? 0;
        e.addComponent(
          createNpcAgent({
            agentId: `npc_${e.id}`,
            displayName: e.name || 'Wanderer NPC',
            waypoints: [
              { x: Math.round(baseX), y: Math.round(baseY), waitTime: 1.0 },
              { x: Math.round(baseX + 128), y: Math.round(baseY), waitTime: 1.0 },
            ],
          })
        );
      });
    });

    bindVal('[data-ins="npcon"]', 'change', (el) =>
      commit('Toggle NPC Enabled', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.enabled = (el as HTMLInputElement).checked;
      })
    );
    bindVal('[data-ins="npcname"]', 'change', (el) =>
      commit('NPC Display Name', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a && el.value.trim()) a.displayName = el.value.trim();
      })
    );
    bindVal('[data-ins="npcrole"]', 'change', (el) =>
      commit('NPC Role', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (!a) return;
        const nextRole = el.value as NpcRole;
        a.role = nextRole;
        if (nextRole === 'enemy') {
          a.accentColor = 0xf43f5e;
          if (a.behavior === 'idle') a.behavior = 'patrol';
        } else if (nextRole === 'quest_giver') {
          a.accentColor = 0x38bdf8;
        } else if (nextRole === 'merchant') {
          a.accentColor = 0xfbbf24;
        } else if (nextRole === 'guard') {
          a.accentColor = 0xf59e0b;
        } else {
          a.accentColor = 0x34d399;
        }
      })
    );
    bindVal('[data-ins="npcbehav"]', 'change', (el) =>
      commit('NPC Behavior', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.behavior = el.value as NpcBehaviorMode;
      })
    );
    bindVal('[data-ins="npcspeed"]', 'change', (el) =>
      commit('NPC Speed', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.moveSpeed = Math.max(20, Math.min(400, Number(el.value) || 96));
      })
    );
    bindVal('[data-ins="npcroute"]', 'change', (el) =>
      commit('NPC Route Mode', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.routeMode = el.value as NpcRouteMode;
      })
    );
    bindVal('[data-ins="npcaggro"]', 'change', (el) =>
      commit('NPC Aggro Radius', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.aggroRadius = Math.max(30, Math.min(520, Number(el.value) || 140));
      })
    );
    bindVal('[data-ins="npcatk"]', 'change', (el) =>
      commit('NPC Attack Radius', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.attackRadius = Math.max(20, Math.min(200, Number(el.value) || 40));
      })
    );
    bindVal('[data-ins="npcintrad"]', 'change', (el) =>
      commit('NPC Interact Radius', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.interactRadius = Math.max(30, Math.min(260, Number(el.value) || 96));
      })
    );
    bindVal('[data-ins="npccol"]', 'change', (el) =>
      commit('NPC Accent Color', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.accentColor = hexToNum(el.value);
      })
    );
    bindVal('[data-ins="npcprompt"]', 'change', (el) =>
      commit('NPC Dialogue Prompt', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.dialoguePrompt = el.value;
      })
    );
    bindVal('[data-ins="btroot"]', 'change', (el) =>
      commit('Behavior Tree Root Type', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.treeRootType = el.value as BehaviorTreeComposite;
      })
    );
    bindVal('[data-ins="npcinteract"]', 'change', (el) =>
      commit('NPC Interaction Trigger Action', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.onInteractAction = el.value as NpcInteractAction;
      })
    );
    bindVal('[data-ins="npctarget"]', 'change', (el) =>
      commit('NPC Trigger Target Entity', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.interactTargetEntityId = el.value ? Number(el.value) : null;
      })
    );
    bindVal('[data-ins="npcitemid"]', 'change', (el) =>
      commit('NPC Gift Item ID', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.interactItemId = el.value.trim();
      })
    );
    bindVal('[data-ins="npcitemname"]', 'change', (el) =>
      commit('NPC Gift Item Name', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.interactItemName = el.value;
      })
    );
    bindVal('[data-ins="npconce"]', 'change', (el) =>
      commit('Toggle NPC Interact Once', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.interactOnce = (el as HTMLInputElement).checked;
      })
    );

    this.root.querySelector('[data-bt-reset]')?.addEventListener('click', () => {
      commit('Reset Behavior Tree', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.behaviorTree = buildDefaultBehaviorTree(a.role, a.behavior);
      });
    });
    this.root.querySelector('[data-bt-add]')?.addEventListener('click', () => {
      commit('Add Behavior Tree Node', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (!a) return;
        a.behaviorTree.push({
          id: `bt_${Date.now()}_${a.behaviorTree.length}`,
          label: 'Custom Branch',
          enabled: true,
          condition: 'player_in_aggro',
          action: a.role === 'enemy' ? 'chase' : 'patrol',
        });
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-bt-on]').forEach((el) => {
      const idx = Number(el.getAttribute('data-bt-on'));
      el.addEventListener('change', () => {
        commit(`Toggle Behavior Node ${idx + 1}`, (e) => {
          const n = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree[idx];
          if (n) n.enabled = el.checked;
        });
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-bt-label]').forEach((el) => {
      const idx = Number(el.getAttribute('data-bt-label'));
      el.addEventListener('change', () => {
        commit(`Rename Behavior Node ${idx + 1}`, (e) => {
          const n = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree[idx];
          if (n && el.value.trim()) n.label = el.value.trim();
        });
      });
    });
    this.root.querySelectorAll<HTMLSelectElement>('[data-bt-cond]').forEach((el) => {
      const idx = Number(el.getAttribute('data-bt-cond'));
      el.addEventListener('change', () => {
        commit(`Behavior Node ${idx + 1} Condition`, (e) => {
          const n = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree[idx];
          if (n) n.condition = el.value as BehaviorTreeCondition;
        });
      });
    });
    this.root.querySelectorAll<HTMLSelectElement>('[data-bt-act]').forEach((el) => {
      const idx = Number(el.getAttribute('data-bt-act'));
      el.addEventListener('change', () => {
        commit(`Behavior Node ${idx + 1} Action`, (e) => {
          const n = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree[idx];
          if (n) n.action = el.value as BehaviorTreeAction;
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-bt-up]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-bt-up'));
      btn.addEventListener('click', () => {
        commit(`Move Behavior Node ${idx + 1} Up`, (e) => {
          const tree = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree;
          if (!tree || idx <= 0 || idx >= tree.length) return;
          const [item] = tree.splice(idx, 1);
          if (item) tree.splice(idx - 1, 0, item);
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-bt-dn]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-bt-dn'));
      btn.addEventListener('click', () => {
        commit(`Move Behavior Node ${idx + 1} Down`, (e) => {
          const tree = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree;
          if (!tree || idx < 0 || idx >= tree.length - 1) return;
          const [item] = tree.splice(idx, 1);
          if (item) tree.splice(idx + 1, 0, item);
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-bt-del]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-bt-del'));
      btn.addEventListener('click', () => {
        commit(`Delete Behavior Node ${idx + 1}`, (e) => {
          const tree = e.getComponent<NpcAgentComponent>('npcAgent')?.behaviorTree;
          if (tree) tree.splice(idx, 1);
        });
      });
    });

    this.root.querySelector('[data-npc-add-wp]')?.addEventListener('click', () => {
      commit('Add Patrol Waypoint', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        const t = e.getComponent<TransformComponent>('transform');
        if (!a) return;
        const last = a.waypoints[a.waypoints.length - 1];
        const gs = Math.max(16, this.store.getGridSize());
        const rx = last ? last.x + gs * 2 : (t?.x ?? 0) + gs * 2;
        const ry = last ? last.y : t?.y ?? 0;
        const isIsoMode = this.store.services.world.getProjectionMode() === 'isometric';
        const nx = isIsoMode ? Math.round(rx * 4) / 4 : Math.round(rx / gs) * gs;
        const ny = isIsoMode ? Math.round(ry * 4) / 4 : Math.round(ry / gs) * gs;
        a.waypoints.push({ x: nx, y: ny, waitTime: 1.0 });
        if (a.behavior === 'idle') a.behavior = 'patrol';
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-wp-x]').forEach((el) => {
      const idx = Number(el.getAttribute('data-wp-x'));
      el.addEventListener('change', () => {
        commit(`Edit Waypoint ${idx + 1} X`, (e) => {
          const wp = e.getComponent<NpcAgentComponent>('npcAgent')?.waypoints[idx];
          if (wp) wp.x = Number(el.value) || 0;
        });
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-wp-y]').forEach((el) => {
      const idx = Number(el.getAttribute('data-wp-y'));
      el.addEventListener('change', () => {
        commit(`Edit Waypoint ${idx + 1} Y`, (e) => {
          const wp = e.getComponent<NpcAgentComponent>('npcAgent')?.waypoints[idx];
          if (wp) wp.y = Number(el.value) || 0;
        });
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-wp-wait]').forEach((el) => {
      const idx = Number(el.getAttribute('data-wp-wait'));
      el.addEventListener('change', () => {
        commit(`Edit Waypoint ${idx + 1} Wait`, (e) => {
          const wp = e.getComponent<NpcAgentComponent>('npcAgent')?.waypoints[idx];
          if (wp) wp.waitTime = Math.max(0, Math.min(15, Number(el.value) || 0));
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-wp-snap]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-wp-snap'));
      btn.addEventListener('click', () => {
        commit(`Snap Waypoint ${idx + 1}`, (e) => {
          const wp = e.getComponent<NpcAgentComponent>('npcAgent')?.waypoints[idx];
          if (!wp) return;
          const isIsoMode = this.store.services.world.getProjectionMode() === 'isometric';
          const gs = Math.max(16, this.store.getGridSize());
          wp.x = isIsoMode ? Math.round(wp.x * 4) / 4 : Math.round(wp.x / gs) * gs;
          wp.y = isIsoMode ? Math.round(wp.y * 4) / 4 : Math.round(wp.y / gs) * gs;
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-wp-del]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-wp-del'));
      btn.addEventListener('click', () => {
        commit(`Delete Waypoint ${idx + 1}`, (e) => {
          const a = e.getComponent<NpcAgentComponent>('npcAgent');
          if (a) a.waypoints.splice(idx, 1);
        });
      });
    });

    if (this.root) {
      this.dialogueTreeEditor.bindEvents(this.root, entity, commit, () => this.render());
    }

    this.root.querySelectorAll('[data-ins-rem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const comp = btn.getAttribute('data-ins-rem') as
          | 'sprite'
          | 'depth'
          | 'lightEmitter'
          | 'particleEmitter'
          | 'collider'
          | 'triggerVolume'
          | 'door'
          | 'itemPickup'
          | 'npcAgent'
          | 'combat';
        commit(`Remove ${comp}`, (e) => e.removeComponent(comp));
      });
    });

    this.root.querySelector('[data-open-anim-tab]')?.addEventListener('click', () => {
      this.store.setBottomTab('animation');
    });
  }
}

function numToHex(num: number): string {
  return `#${(num >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0xffffff;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
