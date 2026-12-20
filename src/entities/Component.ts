export type ComponentType =
  | 'transform'
  | 'depth'
  | 'sprite'
  | 'animation'
  | 'movement'
  | 'collider'
  | 'interaction'
  | 'lightEmitter'
  | 'particleEmitter';

export interface BaseComponent {
  readonly type: ComponentType;
}
