export type ComponentType =
  | 'transform'
  | 'depth'
  | 'sprite'
  | 'animation'
  | 'movement'
  | 'collider'
  | 'interaction'
  | 'lightEmitter'
  | 'particleEmitter'
  | 'triggerVolume'
  | 'door'
  | 'itemPickup'
  | 'npcAgent'
  | 'combat';

export interface BaseComponent {
  readonly type: ComponentType;
}
