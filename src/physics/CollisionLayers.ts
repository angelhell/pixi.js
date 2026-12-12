export const COLLISION_CATEGORIES = {
  DEFAULT: 0x0001,
  PLAYER: 0x0002,
  WORLD_STATIC: 0x0004,
  PROP: 0x0008,
  TRIGGER: 0x0010,
} as const;

export type CollisionLayerName = keyof typeof COLLISION_CATEGORIES;
