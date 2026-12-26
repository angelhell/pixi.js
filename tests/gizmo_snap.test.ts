import { describe, expect, it } from 'vitest';
import {
  classifyEntityForSnap,
  findNearestAlignTargets,
  getWorldAlignThreshold,
  resolveSnappedPosition,
  snapAngleRad,
  SnapCandidate,
  snapScale,
  snapToGrid,
} from '../src/editor/GizmoSnap';

const SANCTUARY_CANDIDATES: SnapCandidate[] = [
  {
    id: 1,
    name: 'SanctumNorthArch',
    tag: 'landmark',
    x: 1056,
    y: 495,
    isArchOrShrine: true,
  },
  {
    id: 2,
    name: 'SanctumGatePlate',
    tag: 'trigger',
    x: 1056,
    y: 616,
    isTrigger: true,
  },
  {
    id: 3,
    name: 'EastPoolPortal',
    tag: 'portal',
    x: 1580,
    y: 740,
    isPortal: true,
  },
  {
    id: 4,
    name: 'FernProp',
    tag: 'prop',
    x: 1061,
    y: 742,
  },
];

describe('GizmoSnap & Alignment Guides', () => {
  it('snaps coordinates to grid in both top-down 2.5D and isometric modes', () => {
    expect(snapToGrid(1050, 32, 'topdown-25d')).toBe(1056);
    expect(snapToGrid(1010, 64, 'topdown-25d')).toBe(1024);
    expect(snapToGrid(19, 16, 'topdown-25d')).toBe(16);
    expect(snapToGrid(2.38, 32, 'isometric')).toBe(2.5);
    expect(snapToGrid(2.12, 32, 'isometric')).toBe(2);
    expect(snapToGrid(0.6, 32, 'isometric')).toBe(0.5);
  });

  it('prefers alignment guides within threshold and snaps orthogonal axis to grid', () => {
    const res = resolveSnappedPosition({
      rawX: 1059,
      rawY: 505,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      zoom: 1,
      candidates: SANCTUARY_CANDIDATES,
    });

    // X aligns to SanctumNorthArch (1056, structure priority over FernProp at 1061)
    expect(res.x).toBe(1056);
    expect(res.snappedToGridX).toBe(false);
    // Y aligns to SanctumNorthArch (495) because |505 - 495| === 10 <= threshold (10)
    expect(res.y).toBe(495);
    expect(res.snappedToGridY).toBe(false);
    expect(res.guides.length).toBe(2);
    expect(res.guides[0]?.targetName).toBe('SanctumNorthArch');

    // Move Y slightly further away so X stays aligned and Y falls back to grid
    const mixed = resolveSnappedPosition({
      rawX: 1059,
      rawY: 522,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      zoom: 1,
      candidates: SANCTUARY_CANDIDATES,
    });
    expect(mixed.x).toBe(1056);
    expect(mixed.snappedToGridX).toBe(false);
    expect(mixed.y).toBe(512);
    expect(mixed.snappedToGridY).toBe(true);
    expect(mixed.guides.length).toBe(1);
    expect(mixed.guides[0]?.axis).toBe('x');
  });

  it('prioritizes linked portal targets and interactive doors over generic props', () => {
    const candidates: SnapCandidate[] = [
      { id: 10, name: 'RandomBush', tag: 'prop', x: 502, y: 700 },
      { id: 20, name: 'WestGateDoor', tag: 'door', x: 505, y: 690, isDoor: true },
      { id: 30, name: 'LinkedExitPortal', tag: 'portal', x: 506, y: 702, isPortal: true, isLinked: true },
    ];

    const res = resolveSnappedPosition({
      rawX: 504,
      rawY: 705,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      candidates,
      linkedTargetId: 30,
      zoom: 1,
    });

    expect(res.x).toBe(506);
    expect(res.y).toBe(702);
    expect(res.guides.every((g) => g.targetId === 30 && g.isLinked)).toBe(true);
  });

  it('respects axis locking, bypass mode, disabled toggles, and zoom thresholds', () => {
    const lockedX = resolveSnappedPosition({
      rawX: 1060,
      rawY: 738,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      lockX: true,
      candidates: SANCTUARY_CANDIDATES,
    });
    expect(lockedX.x).toBe(1060);
    expect(lockedX.y).toBe(740);
    expect(lockedX.guides.length).toBe(1);
    expect(lockedX.guides[0]?.axis).toBe('y');
    expect(lockedX.guides[0]?.targetName).toBe('EastPoolPortal');

    const bypassed = resolveSnappedPosition({
      rawX: 1059.345,
      rawY: 503.789,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      bypass: true,
      candidates: SANCTUARY_CANDIDATES,
    });
    expect(bypassed.x).toBe(1059.35);
    expect(bypassed.y).toBe(503.79);
    expect(bypassed.snappedToGridX).toBe(false);
    expect(bypassed.snappedToGridY).toBe(false);
    expect(bypassed.guides).toEqual([]);

    const noGuides = resolveSnappedPosition({
      rawX: 1059,
      rawY: 739,
      projectionMode: 'topdown-25d',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: false,
      candidates: SANCTUARY_CANDIDATES,
    });
    expect(noGuides.guides).toEqual([]);
    expect(noGuides.x).toBe(1056);
    expect(noGuides.y).toBe(736);
    expect(noGuides.snappedToGridX).toBe(true);
    expect(noGuides.snappedToGridY).toBe(true);

    expect(getWorldAlignThreshold('topdown-25d', 10, 2)).toBe(5);
    expect(getWorldAlignThreshold('topdown-25d', 10, 0.5)).toBe(20);
    expect(getWorldAlignThreshold('isometric', 10, 1)).toBeCloseTo(0.125, 3);
  });

  it('aligns isometric entities with tile-space alignment guides', () => {
    const isoCandidates: SnapCandidate[] = [
      { id: 7, name: 'TerraceGate', tag: 'door', x: 5, y: 3, isDoor: true },
    ];
    const res = resolveSnappedPosition({
      rawX: 5.08,
      rawY: 6.18,
      projectionMode: 'isometric',
      gridSize: 32,
      snapEnabled: true,
      alignGuidesEnabled: true,
      zoom: 1,
      candidates: isoCandidates,
    });
    expect(res.x).toBe(5);
    expect(res.y).toBe(6.25);
    expect(res.snappedToGridX).toBe(false);
    expect(res.snappedToGridY).toBe(true);
    expect(res.guides.length).toBe(1);
    expect(res.guides[0]?.targetName).toBe('TerraceGate');
  });

  it('classifies interactive entities and picks nearest Inspector align targets', () => {
    expect(classifyEntityForSnap('SanctumNorthGate', 'door', { hasDoor: true }).isDoor).toBe(true);
    expect(classifyEntityForSnap('WestGrovePortal', 'trigger', { hasTrigger: true, isPortal: true }).isPortal).toBe(true);
    expect(classifyEntityForSnap('SanctumNorthArch', 'decor', {}).isArchOrShrine).toBe(true);

    const suggestions = findNearestAlignTargets(
      { id: 99, x: 1040, y: 520 },
      SANCTUARY_CANDIDATES
    );
    expect(suggestions.bestX?.name).toBe('SanctumNorthArch');
    expect(suggestions.bestY?.name).toBe('SanctumNorthArch');
  });

  it('snaps rotation angles and uniform scale values for transform gizmos', () => {
    expect((snapAngleRad((41 * Math.PI) / 180, 15) * 180) / Math.PI).toBeCloseTo(45, 3);
    expect((snapAngleRad((-8 * Math.PI) / 180, 15) * 180) / Math.PI).toBeCloseTo(-15, 3);
    expect(snapScale(1.14, 0.1)).toBe(1.1);
    expect(snapScale(1.16, 0.1)).toBe(1.2);
    expect(snapScale(0.05, 0.1, 0.2, 4)).toBe(0.2);
    expect(snapScale(5.2, 0.1, 0.2, 4)).toBe(4);
  });
});
