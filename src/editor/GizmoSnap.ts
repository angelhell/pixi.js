export type ProjectionKind = 'topdown-25d' | 'isometric';

export interface SnapCandidate {
  id: number;
  name: string;
  tag: string;
  x: number;
  y: number;
  isDoor?: boolean;
  isPortal?: boolean;
  isTrigger?: boolean;
  isArchOrShrine?: boolean;
  isLinked?: boolean;
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  value: number;
  targetId: number;
  targetName: string;
  targetTag: string;
  sourceValue: number;
  targetX: number;
  targetY: number;
  category: 'door' | 'portal' | 'trigger' | 'structure' | 'entity';
  isLinked?: boolean;
}

export interface ResolveSnapParams {
  rawX: number;
  rawY: number;
  projectionMode: ProjectionKind;
  gridSize: number;
  snapEnabled: boolean;
  alignGuidesEnabled: boolean;
  bypass?: boolean;
  lockX?: boolean;
  lockY?: boolean;
  screenThresholdPx?: number;
  zoom?: number;
  candidates?: SnapCandidate[];
  linkedTargetId?: number | null;
}

export interface SnapResult {
  x: number;
  y: number;
  snappedToGridX: boolean;
  snappedToGridY: boolean;
  guides: AlignmentGuide[];
}

export interface NearestAlignTargets {
  bestX: SnapCandidate | null;
  bestY: SnapCandidate | null;
}

export function snapToGrid(
  value: number,
  gridSize: number,
  projectionMode: ProjectionKind
): number {
  if (projectionMode === 'isometric') {
    return Math.round(value * 4) / 4;
  }
  const step = Math.max(1, gridSize);
  return Math.round(value / step) * step;
}

export function snapAngleRad(angleRad: number, stepDeg = 15): number {
  const stepRad = (Math.max(1, stepDeg) * Math.PI) / 180;
  return Math.round(angleRad / stepRad) * stepRad;
}

export function snapScale(scale: number, step = 0.1, min = 0.2, max = 4): number {
  const safeStep = Math.max(0.01, step);
  const snapped = Math.round(scale / safeStep) * safeStep;
  return Math.max(min, Math.min(max, Number(snapped.toFixed(2))));
}

export function getWorldAlignThreshold(
  projectionMode: ProjectionKind,
  screenThresholdPx = 10,
  zoom = 1
): number {
  const safeZoom = Math.max(0.25, zoom);
  if (projectionMode === 'isometric') {
    return Math.max(0.08, Math.min(0.45, screenThresholdPx / 80 / safeZoom));
  }
  return Math.max(4, Math.min(48, screenThresholdPx / safeZoom));
}

function getCandidateCategory(c: SnapCandidate): AlignmentGuide['category'] {
  if (c.isPortal) return 'portal';
  if (c.isDoor) return 'door';
  if (c.isTrigger) return 'trigger';
  if (c.isArchOrShrine) return 'structure';
  return 'entity';
}

function getCandidatePriority(c: SnapCandidate, linkedTargetId?: number | null): number {
  if (c.isLinked || (linkedTargetId !== undefined && linkedTargetId !== null && c.id === linkedTargetId)) {
    return 4;
  }
  if (c.isDoor || c.isPortal) return 3;
  if (c.isArchOrShrine) return 2;
  if (c.isTrigger) return 1;
  return 0;
}

function roundRaw(value: number): number {
  return Math.round(value * 100) / 100;
}

export function classifyEntityForSnap(
  name: string,
  tag: string,
  flags: { hasDoor?: boolean; hasTrigger?: boolean; isPortal?: boolean; isLinked?: boolean }
): Pick<SnapCandidate, 'isDoor' | 'isPortal' | 'isTrigger' | 'isArchOrShrine' | 'isLinked'> {
  const lowerName = name.toLowerCase();
  const lowerTag = tag.toLowerCase();
  const isDoor = Boolean(flags.hasDoor) || lowerTag === 'door' || lowerName.includes('door') || lowerName.includes('gate');
  const isPortal = Boolean(flags.isPortal) || lowerTag === 'portal' || lowerName.includes('portal');
  const isTrigger = Boolean(flags.hasTrigger) || lowerTag === 'trigger' || lowerName.includes('plate');
  const isArchOrShrine =
    lowerTag === 'shrine' ||
    lowerTag === 'landmark' ||
    lowerName.includes('arch') ||
    lowerName.includes('shrine') ||
    lowerName.includes('pillar');
  return {
    isDoor,
    isPortal,
    isTrigger,
    isArchOrShrine,
    isLinked: Boolean(flags.isLinked),
  };
}

export function resolveSnappedPosition(params: ResolveSnapParams): SnapResult {
  const {
    rawX,
    rawY,
    projectionMode,
    gridSize,
    snapEnabled,
    alignGuidesEnabled,
    bypass = false,
    lockX = false,
    lockY = false,
    screenThresholdPx = 10,
    zoom = 1,
    candidates = [],
    linkedTargetId = null,
  } = params;

  if (bypass) {
    return {
      x: lockX ? rawX : roundRaw(rawX),
      y: lockY ? rawY : roundRaw(rawY),
      snappedToGridX: false,
      snappedToGridY: false,
      guides: [],
    };
  }

  const threshold = getWorldAlignThreshold(projectionMode, screenThresholdPx, zoom);
  const guides: AlignmentGuide[] = [];

  let finalX = lockX ? rawX : roundRaw(rawX);
  let finalY = lockY ? rawY : roundRaw(rawY);
  let snappedToGridX = false;
  let snappedToGridY = false;

  const findBestGuide = (axis: 'x' | 'y'): SnapCandidate | null => {
    let best: SnapCandidate | null = null;
    let bestScore = Infinity;
    let bestPriority = -1;

    for (const c of candidates) {
      const dist = axis === 'x' ? Math.abs(c.x - rawX) : Math.abs(c.y - rawY);
      if (dist > threshold) continue;
      const orthoDist = axis === 'x' ? Math.abs(c.y - rawY) : Math.abs(c.x - rawX);
      const priority = getCandidatePriority(c, linkedTargetId);
      // Prefer tighter alignment delta, breaking near-ties with interactive priority and closeness
      const score = dist + orthoDist * 0.0005;
      if (
        !best ||
        priority > bestPriority ||
        (priority === bestPriority && score < bestScore)
      ) {
        best = c;
        bestScore = score;
        bestPriority = priority;
      }
    }
    return best;
  };

  if (alignGuidesEnabled && candidates.length > 0) {
    if (!lockX) {
      const matchX = findBestGuide('x');
      if (matchX) {
        finalX = matchX.x;
        guides.push({
          axis: 'x',
          value: matchX.x,
          targetId: matchX.id,
          targetName: matchX.name,
          targetTag: matchX.tag,
          sourceValue: rawY,
          targetX: matchX.x,
          targetY: matchX.y,
          category: getCandidateCategory(matchX),
          isLinked: Boolean(matchX.isLinked || (linkedTargetId !== null && matchX.id === linkedTargetId)),
        });
      }
    }

    if (!lockY) {
      const matchY = findBestGuide('y');
      if (matchY) {
        finalY = matchY.y;
        guides.push({
          axis: 'y',
          value: matchY.y,
          targetId: matchY.id,
          targetName: matchY.name,
          targetTag: matchY.tag,
          sourceValue: finalX,
          targetX: matchY.x,
          targetY: matchY.y,
          category: getCandidateCategory(matchY),
          isLinked: Boolean(matchY.isLinked || (linkedTargetId !== null && matchY.id === linkedTargetId)),
        });
      }
    }
  }

  // Grid snapping applies on any axis not already locked to an alignment guide
  const hasGuideX = guides.some((g) => g.axis === 'x');
  const hasGuideY = guides.some((g) => g.axis === 'y');

  if (snapEnabled) {
    if (!lockX && !hasGuideX) {
      finalX = snapToGrid(rawX, gridSize, projectionMode);
      snappedToGridX = true;
    }
    if (!lockY && !hasGuideY) {
      finalY = snapToGrid(rawY, gridSize, projectionMode);
      snappedToGridY = true;
    }
  }

  // Keep guide source anchor synced with final resolved position
  for (const g of guides) {
    g.sourceValue = g.axis === 'x' ? finalY : finalX;
  }

  return {
    x: finalX,
    y: finalY,
    snappedToGridX,
    snappedToGridY,
    guides,
  };
}

export function findNearestAlignTargets(
  source: { id: number; x: number; y: number },
  candidates: SnapCandidate[],
  linkedTargetId?: number | null
): NearestAlignTargets {
  const pool = candidates.filter((c) => c.id !== source.id);
  if (pool.length === 0) return { bestX: null, bestY: null };

  const pickBest = (axis: 'x' | 'y'): SnapCandidate | null => {
    let best: SnapCandidate | null = null;
    let bestMetric = Infinity;

    for (const c of pool) {
      const axisDelta = axis === 'x' ? Math.abs(c.x - source.x) : Math.abs(c.y - source.y);
      const orthoDelta = axis === 'x' ? Math.abs(c.y - source.y) : Math.abs(c.x - source.x);
      // Skip targets that are practically identical on both axes
      if (axisDelta < 0.01 && orthoDelta < 0.01) continue;
      // Weight linked / door / portal / arch entities higher while still valuing proximity
      const priority = getCandidatePriority(c, linkedTargetId);
      const bonus = priority * 180;
      const metric = axisDelta * 1.4 + orthoDelta * 0.35 - bonus;
      if (metric < bestMetric) {
        bestMetric = metric;
        best = c;
      }
    }
    return best;
  };

  return {
    bestX: pickBest('x'),
    bestY: pickBest('y'),
  };
}
