export type RenderLayerId =
  | 'skybox'
  | 'parallaxFar'
  | 'parallaxMid'
  | 'ground'
  | 'decals'
  | 'shadows'
  | 'world25D'
  | 'foreground'
  | 'lighting'
  | 'weather'
  | 'screenFX'
  | 'debugOverlay';

export interface RenderLayerDefinition {
  id: RenderLayerId;
  order: number;
  space: 'screen' | 'world';
  sortable: boolean;
  parallaxX: number;
  parallaxY: number;
}

export const DEFAULT_RENDER_LAYERS: readonly RenderLayerDefinition[] = [
  { id: 'skybox', order: 0, space: 'screen', sortable: false, parallaxX: 0, parallaxY: 0 },
  { id: 'parallaxFar', order: 1, space: 'world', sortable: false, parallaxX: 0.18, parallaxY: 0.1 },
  { id: 'parallaxMid', order: 2, space: 'world', sortable: false, parallaxX: 0.45, parallaxY: 0.25 },
  { id: 'ground', order: 3, space: 'world', sortable: false, parallaxX: 1, parallaxY: 1 },
  { id: 'decals', order: 4, space: 'world', sortable: false, parallaxX: 1, parallaxY: 1 },
  { id: 'shadows', order: 5, space: 'world', sortable: false, parallaxX: 1, parallaxY: 1 },
  { id: 'world25D', order: 6, space: 'world', sortable: true, parallaxX: 1, parallaxY: 1 },
  { id: 'foreground', order: 7, space: 'world', sortable: false, parallaxX: 1.18, parallaxY: 1.05 },
  { id: 'lighting', order: 8, space: 'world', sortable: false, parallaxX: 1, parallaxY: 1 },
  { id: 'weather', order: 9, space: 'world', sortable: false, parallaxX: 1.08, parallaxY: 1.04 },
  { id: 'screenFX', order: 10, space: 'screen', sortable: false, parallaxX: 0, parallaxY: 0 },
  { id: 'debugOverlay', order: 11, space: 'world', sortable: false, parallaxX: 1, parallaxY: 1 },
];
