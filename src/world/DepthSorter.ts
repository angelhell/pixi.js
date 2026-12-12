export interface DepthSortable {
  id: number | string;
  worldX: number;
  worldY: number;
  elevationZ?: number;
  depthOffset?: number;
  layerBias?: number;
  zIndex: number;
}

export class DepthSorter {
  /**
   * Computes deterministic depth sort key from ground Y position, optional elevation/depth offset, and tie-break bias.
   */
  computeDepthKey(worldY: number, depthOffset = 0, layerBias = 0): number {
    return worldY + depthOffset + layerBias * 0.001;
  }

  /**
   * Sorts renderables in-place and updates their zIndex values stably.
   */
  sort<T extends DepthSortable>(items: T[]): T[] {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;
      item.zIndex = this.computeDepthKey(
        item.worldY,
        item.depthOffset ?? 0,
        item.layerBias ?? 0
      );
    }

    items.sort((a, b) => {
      if (a.zIndex !== b.zIndex) {
        return a.zIndex - b.zIndex;
      }
      if (a.worldX !== b.worldX) {
        return a.worldX - b.worldX;
      }
      return String(a.id).localeCompare(String(b.id));
    });

    return items;
  }
}
