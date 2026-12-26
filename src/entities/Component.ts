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
  | 'itemPickup';

export interface BaseComponent {
  readonly type: ComponentType;
}
