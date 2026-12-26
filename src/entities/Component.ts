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
  | 'door';

export interface BaseComponent {
  readonly type: ComponentType;
}
