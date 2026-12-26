import {
  DialogueChoiceAction,
  DialogueEmotion,
  DialogueSfxId,
  DialogueTreeNode,
  NpcAgentComponent,
  NpcDialogueTree,
  syncDialogueLinesFromTree,
} from '../entities/components';
import { Entity } from '../entities/Entity';
import {
  DIALOGUE_EMOTION_OPTIONS,
  getEmotionDisplayLabel,
} from '../runtime/DialogueAnimation';
import { EditorStore } from './EditorStore';

export const DIALOGUE_SFX_OPTIONS: Array<{ id: DialogueSfxId; label: string; short: string }> = [
  { id: 'none', label: 'None (Silent)', short: 'Silent' },
  { id: 'dialogue_blip', label: 'Speech Blip', short: 'Blip' },
  { id: 'dialogue_warm', label: 'Warm Chime', short: 'Warm' },
  { id: 'dialogue_chime', label: 'Crystal Chime', short: 'Chime' },
  { id: 'dialogue_warn', label: 'Warning Pulse', short: 'Warn' },
  { id: 'dialogue_magic', label: 'Arcane Spark', short: 'Magic' },
  { id: 'dialogue_select', label: 'Choice Click', short: 'Select' },
  { id: 'shrine_activate', label: 'Shrine Awaken', short: 'Shrine' },
  { id: 'footstep', label: 'Footstep', short: 'Step' },
  { id: 'dash', label: 'Dash Whoosh', short: 'Dash' },
];

export const DIALOGUE_NODE_WIDTH = 110;
export const DIALOGUE_NODE_HEIGHT = 60;

export function computeDialogueEdgePath(x1: number, y1: number, x2: number, y2: number): string {
  const dy = Math.abs(y2 - y1);
  const ctrl = Math.max(26, Math.min(72, dy * 0.55));
  if (y2 >= y1 - 8) {
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${(y1 + ctrl).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - ctrl).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  // Loop-back curve routed cleanly to the side when target sits above source
  const sideOffset = x1 <= x2 ? -42 : 42;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + sideOffset).toFixed(1)} ${(y1 + 28).toFixed(1)}, ${(x2 + sideOffset).toFixed(1)} ${(y2 - 28).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function autoLayoutDialogueTree(tree: NpcDialogueTree): void {
  if (tree.nodes.length === 0) return;
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const rootId =
    tree.rootNodeId && byId.has(tree.rootNodeId) ? tree.rootNodeId : tree.nodes[0]!.id;
  tree.rootNodeId = rootId;

  const levels = new Map<string, number>();
  const queue: Array<{ id: string; level: number }> = [{ id: rootId, level: 0 }];
  levels.set(rootId, 0);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const node = byId.get(cur.id);
    if (!node) continue;
    const targets: string[] = [];
    for (const ch of node.choices) {
      if (ch.targetNodeId && byId.has(ch.targetNodeId)) targets.push(ch.targetNodeId);
    }
    if (node.nextNodeId && byId.has(node.nextNodeId)) {
      targets.push(node.nextNodeId);
    }
    for (const tId of targets) {
      if (!levels.has(tId)) {
        levels.set(tId, cur.level + 1);
        queue.push({ id: tId, level: cur.level + 1 });
      }
    }
  }

  let maxLevel = 0;
  for (const lvl of levels.values()) {
    if (lvl > maxLevel) maxLevel = lvl;
  }
  for (const node of tree.nodes) {
    if (!levels.has(node.id)) {
      maxLevel += 1;
      levels.set(node.id, maxLevel);
    }
  }

  const buckets = new Map<number, DialogueTreeNode[]>();
  for (const node of tree.nodes) {
    const lvl = levels.get(node.id) ?? 0;
    const list = buckets.get(lvl) ?? [];
    list.push(node);
    buckets.set(lvl, list);
  }

  const maxCols = Math.max(1, ...Array.from(buckets.values()).map((b) => b.length));
  const gap = 16;
  const canvasCenter = Math.max(134, (maxCols * (DIALOGUE_NODE_WIDTH + gap)) / 2);

  for (const [lvl, list] of buckets.entries()) {
    const rowWidth = list.length * DIALOGUE_NODE_WIDTH + Math.max(0, list.length - 1) * gap;
    const startX = Math.max(10, Math.round(canvasCenter - rowWidth / 2));
    list.forEach((node, idx) => {
      node.x = startX + idx * (DIALOGUE_NODE_WIDTH + gap);
      node.y = 12 + lvl * 86;
    });
  }
}

export class DialogueTreeEditor {
  private selectedNodeByEntity = new Map<number, string>();

  constructor(private readonly store: EditorStore) {}

  getSelectedNodeId(entityId: number, npc: NpcAgentComponent): string | null {
    const nodes = npc.dialogueTree.nodes;
    if (nodes.length === 0) return null;
    const cached = this.selectedNodeByEntity.get(entityId);
    if (cached && nodes.some((n) => n.id === cached)) return cached;
    const fallback =
      npc.dialogueTree.rootNodeId && nodes.some((n) => n.id === npc.dialogueTree.rootNodeId)
        ? npc.dialogueTree.rootNodeId
        : nodes[0]!.id;
    this.selectedNodeByEntity.set(entityId, fallback);
    return fallback;
  }

  setSelectedNodeId(entityId: number, nodeId: string | null): void {
    if (nodeId) {
      this.selectedNodeByEntity.set(entityId, nodeId);
    } else {
      this.selectedNodeByEntity.delete(entityId);
    }
  }

  renderMarkup(entity: Entity, npc: NpcAgentComponent): string {
    const tree = npc.dialogueTree;
    const nodes = tree.nodes;
    const selectedId = this.getSelectedNodeId(entity.id, npc);
    const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

    const maxX = nodes.reduce((m, n) => Math.max(m, n.x), 0);
    const maxY = nodes.reduce((m, n) => Math.max(m, n.y), 0);
    const stageW = Math.max(274, maxX + DIALOGUE_NODE_WIDTH + 14);
    const stageH = Math.max(232, maxY + DIALOGUE_NODE_HEIGHT + 20);

    const edgesSvg = this.buildEdgesSvg(tree, stageW, stageH);

    return `
      <div class="mt-2 pt-2 border-t border-[var(--pf-border)] space-y-2" data-dlg-tree-section>
        <div class="flex items-center justify-between gap-1.5">
          <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Dialogue Tree (${nodes.length})</span>
          <div class="flex items-center gap-1">
            <button type="button" class="pf-btn pf-btn-surface !h-[19px] !px-1.5 !text-[10px]" data-dt-layout ${nodes.length < 2 ? 'disabled' : ''} title="Auto-arrange dialogue graph">Layout</button>
            <button type="button" class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px]" data-dt-add>+ Node</button>
          </div>
        </div>

        ${
          nodes.length === 0
            ? `<div class="p-3 rounded border border-dashed border-[var(--pf-border-strong)] bg-[var(--pf-void)] text-center space-y-1.5">
                <div class="text-[10px] text-[var(--pf-text-muted)]">No dialogue nodes yet. Create a root node to author branching conversations with sound effects.</div>
                <button type="button" class="pf-btn pf-btn-surface !h-[22px] !px-2.5 !text-[10px]" data-dt-add>Create Root Node</button>
              </div>`
            : `<div class="relative w-full h-[250px] overflow-auto rounded bg-[#0a0d13] border border-[var(--pf-border)] select-none" style="background-image: radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px); background-size: 16px 16px;" data-dt-canvas>
                <div class="relative" style="width:${stageW}px; height:${stageH}px;" data-dt-stage>
                  <svg class="absolute inset-0 pointer-events-none" width="${stageW}" height="${stageH}" data-dt-edges>
                    ${edgesSvg}
                  </svg>
                  ${nodes
                    .map((n, idx) => {
                      const isRoot = tree.rootNodeId === n.id;
                      const isSel = selectedNode?.id === n.id;
                      const sfxMeta = DIALOGUE_SFX_OPTIONS.find((s) => s.id === n.sfx);
                      const emotionLabel = getEmotionDisplayLabel(n.emotion);
                      const branchCount = n.choices.length;
                      const borderCls = isSel
                        ? 'border-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.45)]'
                        : isRoot
                        ? 'border-emerald-400/65'
                        : 'border-[var(--pf-border-strong)]';
                      return `
                        <div
                          class="absolute rounded bg-[#141821] border ${borderCls} px-2 py-1.5 cursor-grab active:cursor-grabbing transition-colors"
                          style="left:${Math.round(n.x)}px; top:${Math.round(n.y)}px; width:${DIALOGUE_NODE_WIDTH}px; min-height:${DIALOGUE_NODE_HEIGHT}px;"
                          data-dt-node="${escapeAttr(n.id)}"
                          role="button"
                          tabindex="0"
                          aria-label="Dialogue node ${idx + 1}: ${escapeAttr(n.speaker || 'Speaker')}"
                        >
                          <div class="flex items-center justify-between gap-1 text-[9px] leading-none mb-1">
                            <span class="pf-num font-semibold ${isRoot ? 'text-emerald-300' : 'text-[var(--pf-text-dim)]'}">${isRoot ? 'START' : `#${idx + 1}`}</span>
                            <span class="text-[var(--pf-text-muted)] truncate">${escapeHtml(emotionLabel)}${sfxMeta && sfxMeta.id !== 'none' ? ` · ${escapeHtml(sfxMeta.short)}` : ''}</span>
                          </div>
                          <div class="text-[10px] font-semibold text-slate-200 truncate leading-tight">${escapeHtml(n.speaker || npc.displayName)}</div>
                          <div class="text-[9.5px] text-[var(--pf-text-dim)] truncate leading-tight mt-0.5">${escapeHtml(n.text || '(Empty line)')}</div>
                          <div class="flex items-center justify-between text-[8.5px] mt-1 pt-0.5 border-t border-white/5">
                            <span class="${branchCount > 0 ? 'text-amber-300' : n.nextNodeId ? 'text-sky-300' : 'text-[var(--pf-text-muted)]'}">
                              ${branchCount > 0 ? `${branchCount} Choice${branchCount > 1 ? 's' : ''}` : n.nextNodeId ? '→ Next' : 'End'}
                            </span>
                            <span class="pf-num text-[var(--pf-text-muted)]">${Math.round(n.x)},${Math.round(n.y)}</span>
                          </div>
                        </div>`;
                    })
                    .join('')}
                </div>
              </div>`
        }

        ${
          selectedNode
            ? this.renderSelectedNodeEditor(selectedNode, tree, npc)
            : ''
        }
      </div>
    `;
  }

  private renderSelectedNodeEditor(
    node: DialogueTreeNode,
    tree: NpcDialogueTree,
    npc: NpcAgentComponent
  ): string {
    const isRoot = tree.rootNodeId === node.id;
    const nodeIndex = tree.nodes.findIndex((n) => n.id === node.id);

    const targetSelectOptions = (selectedTargetId: string | null): string => {
      const opts = tree.nodes
        .filter((n) => n.id !== node.id)
        .map((n) => {
          const idx = tree.nodes.findIndex((x) => x.id === n.id) + 1;
          const preview = (n.text || n.speaker || n.id).slice(0, 24);
          return `<option value="${escapeAttr(n.id)}" ${selectedTargetId === n.id ? 'selected' : ''}>#${idx} ${escapeHtml(preview)}</option>`;
        })
        .join('');
      return `<option value="" ${!selectedTargetId ? 'selected' : ''}>End Conversation</option>${opts}`;
    };

    const sfxSelectOptions = (current: DialogueSfxId): string =>
      DIALOGUE_SFX_OPTIONS.map(
        (opt) =>
          `<option value="${opt.id}" ${current === opt.id ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
      ).join('');

    return `
      <div class="p-2 rounded bg-[var(--pf-surface)] border border-[var(--pf-border)] space-y-1.5" data-dt-node-editor>
        <div class="flex items-center justify-between gap-1.5">
          <span class="text-[10px] font-semibold text-sky-300">
            Node #${nodeIndex + 1} ${isRoot ? '· Start Node' : ''}
          </span>
          <div class="flex items-center gap-1">
            ${
              isRoot
                ? ''
                : `<button type="button" class="pf-btn pf-btn-surface !h-[18px] !px-1.5 !text-[9px]" data-dn-set-root>Set Start</button>`
            }
            <button type="button" class="pf-btn !h-[18px] !px-1.5 !text-[9px] text-red-400" data-dn-del>Delete</button>
          </div>
        </div>

        <div class="pf-field-row">
          <span class="pf-field-label">Speaker</span>
          <input class="pf-input !h-[21px] !text-[10px]" type="text" value="${escapeAttr(node.speaker)}" data-dn-speaker placeholder="${escapeAttr(npc.displayName)}" />
        </div>

        <div>
          <textarea class="pf-input !h-auto !py-1.5 !text-[10px] leading-snug w-full resize-y min-h-[54px]" rows="3" data-dn-text placeholder="Enter NPC dialogue...">${escapeHtml(node.text)}</textarea>
        </div>

        <div class="pf-field-row">
          <span class="pf-field-label">Node SFX</span>
          <div class="flex items-center gap-1">
            <select class="pf-select !h-[21px] !text-[10px] flex-1 min-w-0" data-dn-sfx aria-label="Node sound effect">
              ${sfxSelectOptions(node.sfx)}
            </select>
            <button type="button" class="pf-btn pf-btn-surface !h-[21px] !px-1.5 !text-[9px] shrink-0" data-dn-sfx-play aria-label="Preview node sound effect" title="Preview sound effect">Play</button>
          </div>
        </div>

        <div class="pf-field-row">
          <span class="pf-field-label">Emotion</span>
          <select class="pf-select !h-[21px] !text-[10px]" data-dn-emotion aria-label="Portrait emotion">
            ${DIALOGUE_EMOTION_OPTIONS.map(
              (opt) =>
                `<option value="${opt.id}" ${(node.emotion ?? 'neutral') === opt.id ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
            ).join('')}
          </select>
        </div>

        <div class="pf-field-row">
          <span class="pf-field-label">Type Speed</span>
          <div class="flex items-center gap-1.5">
            <input class="pf-input pf-num !h-[21px] !text-[10px] flex-1 min-w-0" type="number" min="12" max="140" step="2" value="${Math.round(node.typewriterSpeed ?? 42)}" data-dn-speed aria-label="Typewriter speed in characters per second" />
            <span class="text-[9.5px] text-[var(--pf-text-dim)] shrink-0">cps</span>
          </div>
        </div>

        <div class="pf-field-row">
          <span class="pf-field-label">Next Node</span>
          <select class="pf-select !h-[21px] !text-[10px]" data-dn-next ${node.choices.length > 0 ? 'disabled title="Choices override Next Node"' : ''}>
            ${targetSelectOptions(node.nextNodeId)}
          </select>
        </div>

        <div class="pt-1.5 border-t border-[var(--pf-border)] space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--pf-text-dim)]">Branch Choices (${node.choices.length})</span>
            <button type="button" class="pf-btn pf-btn-surface !h-[19px] !px-2 !text-[10px]" data-dn-add-choice>+ Choice</button>
          </div>
          ${
            node.choices.length === 0
              ? `<div class="text-[10px] text-[var(--pf-text-muted)]">Linear node. Add choices to create dialogue branches.</div>`
              : node.choices
                  .map(
                    (ch, cIdx) => `
                  <div class="p-1.5 rounded bg-[var(--pf-void)] border border-[var(--pf-border)] space-y-1" data-dc-row="${cIdx}">
                    <div class="flex items-center gap-1">
                      <span class="pf-num text-[9.5px] font-semibold text-amber-300 shrink-0">[${cIdx + 1}]</span>
                      <input class="pf-input !h-[20px] !px-1.5 !text-[10px] flex-1 min-w-0" type="text" value="${escapeAttr(ch.label)}" data-dc-label="${cIdx}" placeholder="Choice text..." />
                      <button type="button" class="pf-btn !h-[20px] !w-[18px] !p-0 text-red-400 shrink-0" data-dc-del="${cIdx}" aria-label="Delete choice ${cIdx + 1}" title="Delete choice">&times;</button>
                    </div>
                    <div class="grid grid-cols-[1fr_1fr] gap-1">
                      <select class="pf-select !h-[20px] !text-[10px] !px-1" data-dc-target="${cIdx}" aria-label="Choice ${cIdx + 1} target node" title="Target Dialogue Node">
                        ${targetSelectOptions(ch.targetNodeId)}
                      </select>
                      <div class="flex items-center gap-1 min-w-0">
                        <select class="pf-select !h-[20px] !text-[10px] !px-1 flex-1 min-w-0" data-dc-sfx="${cIdx}" aria-label="Choice ${cIdx + 1} sound effect" title="Choice Sound Effect">
                          ${sfxSelectOptions(ch.sfx)}
                        </select>
                        <button type="button" class="pf-btn pf-btn-surface !h-[20px] !px-1 !text-[9px] shrink-0" data-dc-sfx-play="${cIdx}" aria-label="Preview choice ${cIdx + 1} sound" title="Preview choice SFX">▶</button>
                      </div>
                    </div>
                    <select class="pf-select !h-[20px] !text-[10px] !px-1" data-dc-action="${cIdx}" aria-label="Choice ${cIdx + 1} trigger action" title="Optional Trigger Action">
                      <option value="none" ${(ch.action ?? 'none') === 'none' ? 'selected' : ''}>Action: None (Branch Only)</option>
                      <option value="open_door" ${ch.action === 'open_door' ? 'selected' : ''}>Action: Open Target Door</option>
                      <option value="awaken_shrine" ${ch.action === 'awaken_shrine' ? 'selected' : ''}>Action: Awaken Target Shrine</option>
                      <option value="grant_item" ${ch.action === 'grant_item' ? 'selected' : ''}>Action: Grant Gift Item</option>
                      <option value="quest_hint" ${ch.action === 'quest_hint' ? 'selected' : ''}>Action: Quest Hint Toast</option>
                      <option value="alert" ${ch.action === 'alert' ? 'selected' : ''}>Action: Raise Alert</option>
                    </select>
                  </div>`
                  )
                  .join('')
          }
        </div>
      </div>
    `;
  }

  private buildEdgesSvg(tree: NpcDialogueTree, width: number, height: number): string {
    const byId = new Map(tree.nodes.map((n) => [n.id, n]));
    const branchColors = ['#f59e0b', '#34d399', '#c084fc', '#fb7185'];
    const parts: string[] = [
      `<defs>
        <marker id="dt-arrow-next" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#38bdf8" />
        </marker>
        <marker id="dt-arrow-choice" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#f59e0b" />
        </marker>
      </defs>`,
    ];

    for (const node of tree.nodes) {
      if (node.choices.length > 0) {
        node.choices.forEach((ch, idx) => {
          if (!ch.targetNodeId) return;
          const target = byId.get(ch.targetNodeId);
          if (!target) return;
          const x1 = node.x + ((idx + 1) / (node.choices.length + 1)) * DIALOGUE_NODE_WIDTH;
          const y1 = node.y + DIALOGUE_NODE_HEIGHT;
          const x2 = target.x + DIALOGUE_NODE_WIDTH / 2;
          const y2 = target.y;
          const d = computeDialogueEdgePath(x1, y1, x2, y2);
          const color = branchColors[idx % branchColors.length]!;
          parts.push(
            `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-opacity="0.85" marker-end="url(#dt-arrow-choice)" />`,
            `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="2.6" fill="${color}" />`
          );
        });
      } else if (node.nextNodeId) {
        const target = byId.get(node.nextNodeId);
        if (target) {
          const x1 = node.x + DIALOGUE_NODE_WIDTH / 2;
          const y1 = node.y + DIALOGUE_NODE_HEIGHT;
          const x2 = target.x + DIALOGUE_NODE_WIDTH / 2;
          const y2 = target.y;
          const d = computeDialogueEdgePath(x1, y1, x2, y2);
          parts.push(
            `<path d="${d}" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-opacity="0.78" marker-end="url(#dt-arrow-next)" />`,
            `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="2.4" fill="#38bdf8" />`
          );
        }
      }
    }

    if (width <= 0 || height <= 0) return '';
    return parts.join('');
  }

  bindEvents(
    root: HTMLElement,
    entity: Entity,
    commit: (label: string, mutator: (e: Entity) => void) => void,
    reRender: () => void
  ): void {
    const npc = entity.getComponent<NpcAgentComponent>('npcAgent');
    if (!npc) return;

    const syncLegacyLines = (a: NpcAgentComponent): void => {
      a.dialogueLines = syncDialogueLinesFromTree(a.dialogueTree);
    };

    root.querySelectorAll('[data-dt-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const newId = `dlg_${Date.now()}_${npc.dialogueTree.nodes.length}`;
        const prevSelId = this.getSelectedNodeId(entity.id, npc);
        commit('Add Dialogue Node', (e) => {
          const a = e.getComponent<NpcAgentComponent>('npcAgent');
          if (!a) return;
          const count = a.dialogueTree.nodes.length;
          const prevNode = prevSelId ? a.dialogueTree.nodes.find((n) => n.id === prevSelId) : undefined;
          const nx = prevNode ? Math.min(320, prevNode.x + 28) : 92;
          const ny = prevNode ? prevNode.y + 88 : 16 + count * 82;
          a.dialogueTree.nodes.push({
            id: newId,
            speaker: a.displayName,
            text: count === 0 ? `Greetings, traveler. What brings you to ${a.displayName}?` : 'New dialogue branch.',
            x: nx,
            y: ny,
            sfx: count === 0 ? 'dialogue_warm' : 'dialogue_blip',
            emotion: count === 0 ? 'warm' : 'neutral',
            typewriterSpeed: 42,
            nextNodeId: null,
            choices: [],
          });
          if (!a.dialogueTree.rootNodeId) {
            a.dialogueTree.rootNodeId = newId;
          }
          this.setSelectedNodeId(entity.id, newId);
          syncLegacyLines(a);
        });
      });
    });

    root.querySelector('[data-dt-layout]')?.addEventListener('click', () => {
      commit('Auto-Layout Dialogue Tree', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (!a) return;
        autoLayoutDialogueTree(a.dialogueTree);
      });
    });

    // Visual Node Selection & Dragging on Graph Canvas
    const svgEdges = root.querySelector<SVGSVGElement>('[data-dt-edges]');
    const stageEl = root.querySelector<HTMLElement>('[data-dt-stage]');
    root.querySelectorAll<HTMLElement>('[data-dt-node]').forEach((nodeEl) => {
      const nodeId = nodeEl.getAttribute('data-dt-node');
      if (!nodeId) return;

      nodeEl.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        const nodeObj = npc.dialogueTree.nodes.find((n) => n.id === nodeId);
        if (!nodeObj) return;

        const startClientX = ev.clientX;
        const startClientY = ev.clientY;
        const origX = nodeObj.x;
        const origY = nodeObj.y;
        let moved = false;

        const onMove = (mv: PointerEvent): void => {
          const dx = mv.clientX - startClientX;
          const dy = mv.clientY - startClientY;
          if (!moved && Math.hypot(dx, dy) < 4) return;
          moved = true;
          nodeObj.x = Math.max(8, Math.round(origX + dx));
          nodeObj.y = Math.max(8, Math.round(origY + dy));
          nodeEl.style.left = `${nodeObj.x}px`;
          nodeEl.style.top = `${nodeObj.y}px`;
          if (svgEdges && stageEl) {
            const nextW = Math.max(stageEl.clientWidth, nodeObj.x + DIALOGUE_NODE_WIDTH + 24);
            const nextH = Math.max(stageEl.clientHeight, nodeObj.y + DIALOGUE_NODE_HEIGHT + 28);
            stageEl.style.width = `${nextW}px`;
            stageEl.style.height = `${nextH}px`;
            svgEdges.setAttribute('width', `${nextW}`);
            svgEdges.setAttribute('height', `${nextH}`);
            svgEdges.innerHTML = this.buildEdgesSvg(npc.dialogueTree, nextW, nextH);
          }
        };

        const onUp = (): void => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          this.setSelectedNodeId(entity.id, nodeId);
          if (moved) {
            const finalX = nodeObj.x;
            const finalY = nodeObj.y;
            nodeObj.x = origX;
            nodeObj.y = origY;
            commit('Move Dialogue Node', (e) => {
              const target = e
                .getComponent<NpcAgentComponent>('npcAgent')
                ?.dialogueTree.nodes.find((n) => n.id === nodeId);
              if (target) {
                target.x = finalX;
                target.y = finalY;
              }
            });
          } else {
            reRender();
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });

    const selectedId = this.getSelectedNodeId(entity.id, npc);
    if (!selectedId) return;

    root.querySelector('[data-dn-set-root]')?.addEventListener('click', () => {
      commit('Set Dialogue Start Node', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (a) a.dialogueTree.rootNodeId = selectedId;
      });
    });

    root.querySelector('[data-dn-del]')?.addEventListener('click', () => {
      commit('Delete Dialogue Node', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        if (!a) return;
        const t = a.dialogueTree;
        t.nodes = t.nodes.filter((n) => n.id !== selectedId);
        for (const other of t.nodes) {
          if (other.nextNodeId === selectedId) other.nextNodeId = null;
          for (const ch of other.choices) {
            if (ch.targetNodeId === selectedId) ch.targetNodeId = null;
          }
        }
        if (t.rootNodeId === selectedId) {
          t.rootNodeId = t.nodes[0]?.id ?? null;
        }
        this.setSelectedNodeId(entity.id, t.rootNodeId ?? t.nodes[0]?.id ?? null);
        syncLegacyLines(a);
      });
    });

    const findSelected = (e: Entity): DialogueTreeNode | undefined =>
      e.getComponent<NpcAgentComponent>('npcAgent')?.dialogueTree.nodes.find((n) => n.id === selectedId);

    root.querySelector<HTMLInputElement>('[data-dn-speaker]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLInputElement).value;
      commit('Edit Dialogue Node Speaker', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        const n = findSelected(e);
        if (a && n) {
          n.speaker = val;
          syncLegacyLines(a);
        }
      });
    });

    root.querySelector<HTMLTextAreaElement>('[data-dn-text]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLTextAreaElement).value;
      commit('Edit Dialogue Node Text', (e) => {
        const a = e.getComponent<NpcAgentComponent>('npcAgent');
        const n = findSelected(e);
        if (a && n) {
          n.text = val;
          syncLegacyLines(a);
        }
      });
    });

    root.querySelector<HTMLSelectElement>('[data-dn-sfx]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as DialogueSfxId;
      commit('Change Dialogue Node SFX', (e) => {
        const n = findSelected(e);
        if (n) n.sfx = val;
      });
      this.store.services.audio.play(val);
    });

    root.querySelector('[data-dn-sfx-play]')?.addEventListener('click', () => {
      const selNode = npc.dialogueTree.nodes.find((n) => n.id === selectedId);
      if (selNode) {
        this.store.services.audio.play(selNode.sfx === 'none' ? 'dialogue_blip' : selNode.sfx);
      }
    });

    root.querySelector<HTMLSelectElement>('[data-dn-emotion]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value as DialogueEmotion;
      commit('Edit Dialogue Node Emotion', (e) => {
        const n = findSelected(e);
        if (n) n.emotion = val;
      });
    });

    root.querySelector<HTMLInputElement>('[data-dn-speed]')?.addEventListener('change', (ev) => {
      const parsed = Number((ev.target as HTMLInputElement).value);
      const clamped = Math.max(12, Math.min(140, Math.round(Number.isFinite(parsed) ? parsed : 42)));
      commit('Edit Dialogue Typewriter Speed', (e) => {
        const n = findSelected(e);
        if (n) n.typewriterSpeed = clamped;
      });
    });

    root.querySelector<HTMLSelectElement>('[data-dn-next]')?.addEventListener('change', (ev) => {
      const val = (ev.target as HTMLSelectElement).value || null;
      commit('Link Dialogue Next Node', (e) => {
        const n = findSelected(e);
        if (n) n.nextNodeId = val;
      });
    });

    root.querySelector('[data-dn-add-choice]')?.addEventListener('click', () => {
      commit('Add Dialogue Choice Branch', (e) => {
        const n = findSelected(e);
        if (!n) return;
        n.choices.push({
          id: `ch_${Date.now()}_${n.choices.length}`,
          label: `Option ${n.choices.length + 1}`,
          targetNodeId: null,
          sfx: 'dialogue_select',
          action: 'none',
        });
      });
    });

    root.querySelectorAll<HTMLInputElement>('[data-dc-label]').forEach((el) => {
      const idx = Number(el.getAttribute('data-dc-label'));
      el.addEventListener('change', () => {
        commit(`Edit Dialogue Choice ${idx + 1}`, (e) => {
          const ch = findSelected(e)?.choices[idx];
          if (ch) ch.label = el.value;
        });
      });
    });

    root.querySelectorAll<HTMLSelectElement>('[data-dc-target]').forEach((el) => {
      const idx = Number(el.getAttribute('data-dc-target'));
      el.addEventListener('change', () => {
        commit(`Link Dialogue Choice ${idx + 1}`, (e) => {
          const ch = findSelected(e)?.choices[idx];
          if (ch) ch.targetNodeId = el.value || null;
        });
      });
    });

    root.querySelectorAll<HTMLSelectElement>('[data-dc-sfx]').forEach((el) => {
      const idx = Number(el.getAttribute('data-dc-sfx'));
      el.addEventListener('change', () => {
        const sfx = el.value as DialogueSfxId;
        commit(`Dialogue Choice ${idx + 1} SFX`, (e) => {
          const ch = findSelected(e)?.choices[idx];
          if (ch) ch.sfx = sfx;
        });
        this.store.services.audio.play(sfx);
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-dc-sfx-play]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-dc-sfx-play'));
      btn.addEventListener('click', () => {
        const ch = npc.dialogueTree.nodes.find((n) => n.id === selectedId)?.choices[idx];
        if (ch) {
          this.store.services.audio.play(ch.sfx === 'none' ? 'dialogue_select' : ch.sfx);
        }
      });
    });

    root.querySelectorAll<HTMLSelectElement>('[data-dc-action]').forEach((el) => {
      const idx = Number(el.getAttribute('data-dc-action'));
      el.addEventListener('change', () => {
        const act = el.value as DialogueChoiceAction;
        commit(`Dialogue Choice ${idx + 1} Trigger`, (e) => {
          const ch = findSelected(e)?.choices[idx];
          if (ch) ch.action = act;
        });
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-dc-del]').forEach((btn) => {
      const idx = Number(btn.getAttribute('data-dc-del'));
      btn.addEventListener('click', () => {
        commit(`Delete Dialogue Choice ${idx + 1}`, (e) => {
          const n = findSelected(e);
          if (n) n.choices.splice(idx, 1);
        });
      });
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}
