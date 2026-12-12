export type ComponentType =
  | 'transform'
  | 'depth'
  | 'sprite'
  | 'animation'
  | 'movement'
  | 'collider'
  | 'interaction'
  | 'lightEmitter';

export interface BaseComponent {
  readonly type: ComponentType;
}
