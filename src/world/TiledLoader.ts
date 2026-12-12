import { ProjectionMode } from '../core/EngineConfig';

export interface TiledProperty {
  name: string;
  type: 'string' | 'int' | 'float' | 'bool' | 'color' | 'file' | 'object';
  value: string | number | boolean;
}

export interface TiledObjectJSON {
  id: number;
  name: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  visible?: boolean;
  gid?: number;
  point?: boolean;
  ellipse?: boolean;
  properties?: TiledProperty[];
}

export interface TiledTileLayerJSON {
  id: number;
  name: string;
  type: 'tilelayer';
  width: number;
  height: number;
  data: number[];
  opacity?: number;
  visible?: boolean;
  offsetx?: number;
  offsety?: number;
  parallaxx?: number;
  parallaxy?: number;
  properties?: TiledProperty[];
}

export interface TiledObjectLayerJSON {
  id: number;
  name: string;
  type: 'objectgroup';
  objects: TiledObjectJSON[];
  opacity?: number;
  visible?: boolean;
  offsetx?: number;
  offsety?: number;
  parallaxx?: number;
  parallaxy?: number;
  properties?: TiledProperty[];
}

export type TiledLayerJSON = TiledTileLayerJSON | TiledObjectLayerJSON;

export interface TiledTilesetJSON {
  firstgid: number;
  name: string;
  tilewidth: number;
  tileheight: number;
  tilecount: number;
  columns: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
}

export interface TiledMapJSON {
  version?: string;
  tiledversion?: string;
  type?: 'map';
  orientation: 'orthogonal' | 'isometric' | 'staggered' | 'hexagonal';
  renderorder?: string;
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  infinite?: boolean;
  backgroundcolor?: string;
  layers: TiledLayerJSON[];
  tilesets: TiledTilesetJSON[];
  properties?: TiledProperty[];
}

export interface ParsedTiledObject {
  id: number;
  name: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  gid?: number;
  isPoint: boolean;
  isEllipse: boolean;
  properties: Record<string, string | number | boolean>;
}

export interface ParsedTiledTileLayer {
  id: number;
  name: string;
  width: number;
  height: number;
  data: number[];
  opacity: number;
  visible: boolean;
  parallaxX: number;
  parallaxY: number;
  properties: Record<string, string | number | boolean>;
}

export interface ParsedTiledObjectLayer {
  id: number;
  name: string;
  objects: ParsedTiledObject[];
  opacity: number;
  visible: boolean;
  parallaxX: number;
  parallaxY: number;
  properties: Record<string, string | number | boolean>;
}

export interface ParsedTiledMap {
  name: string;
  projectionMode: ProjectionMode;
  orientation: 'orthogonal' | 'isometric';
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  pixelWidth: number;
  pixelHeight: number;
  backgroundColor?: string;
  tileLayers: ParsedTiledTileLayer[];
  objectLayers: ParsedTiledObjectLayer[];
  tilesets: TiledTilesetJSON[];
  properties: Record<string, string | number | boolean>;
}

function propsArrayToRecord(props?: TiledProperty[]): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  if (!props) return result;
  for (const p of props) {
    result[p.name] = p.value;
  }
  return result;
}

function recordToPropsArray(record: Record<string, string | number | boolean>): TiledProperty[] {
  const props: TiledProperty[] = [];
  for (const [name, value] of Object.entries(record)) {
    let type: TiledProperty['type'] = 'string';
    if (typeof value === 'boolean') {
      type = 'bool';
    } else if (typeof value === 'number') {
      type = Number.isInteger(value) ? 'int' : 'float';
    }
    props.push({ name, type, value });
  }
  return props;
}

export class TiledLoader {
  parse(input: string | TiledMapJSON, mapName = 'untitled-map'): ParsedTiledMap {
    const raw: TiledMapJSON = typeof input === 'string' ? (JSON.parse(input) as TiledMapJSON) : input;

    if (!raw || typeof raw.width !== 'number' || typeof raw.height !== 'number' || !Array.isArray(raw.layers)) {
      throw new Error('Invalid Tiled JSON map: missing width, height, or layers array.');
    }

    const orientation: 'orthogonal' | 'isometric' =
      raw.orientation === 'isometric' ? 'isometric' : 'orthogonal';
    const projectionMode: ProjectionMode =
      orientation === 'isometric' ? 'isometric' : 'topdown-25d';

    const tileLayers: ParsedTiledTileLayer[] = [];
    const objectLayers: ParsedTiledObjectLayer[] = [];

    for (const layer of raw.layers) {
      if (layer.type === 'tilelayer') {
        tileLayers.push({
          id: layer.id,
          name: layer.name,
          width: layer.width,
          height: layer.height,
          data: [...layer.data],
          opacity: layer.opacity ?? 1,
          visible: layer.visible ?? true,
          parallaxX: layer.parallaxx ?? 1,
          parallaxY: layer.parallaxy ?? 1,
          properties: propsArrayToRecord(layer.properties),
        });
      } else if (layer.type === 'objectgroup') {
        objectLayers.push({
          id: layer.id,
          name: layer.name,
          objects: layer.objects.map((obj) => ({
            id: obj.id,
            name: obj.name,
            kind: obj.type ?? obj.class ?? 'prop',
            x: obj.x,
            y: obj.y,
            width: obj.width,
            height: obj.height,
            rotation: obj.rotation ?? 0,
            visible: obj.visible ?? true,
            gid: obj.gid,
            isPoint: Boolean(obj.point),
            isEllipse: Boolean(obj.ellipse),
            properties: propsArrayToRecord(obj.properties),
          })),
          opacity: layer.opacity ?? 1,
          visible: layer.visible ?? true,
          parallaxX: layer.parallaxx ?? 1,
          parallaxY: layer.parallaxy ?? 1,
          properties: propsArrayToRecord(layer.properties),
        });
      }
    }

    return {
      name: mapName,
      projectionMode,
      orientation,
      width: raw.width,
      height: raw.height,
      tileWidth: raw.tilewidth,
      tileHeight: raw.tileheight,
      pixelWidth: raw.width * raw.tilewidth,
      pixelHeight: raw.height * raw.tileheight,
      backgroundColor: raw.backgroundcolor,
      tileLayers,
      objectLayers,
      tilesets: (raw.tilesets ?? []).map((ts) => ({ ...ts })),
      properties: propsArrayToRecord(raw.properties),
    };
  }

  export(map: ParsedTiledMap): TiledMapJSON {
    const layers: TiledLayerJSON[] = [];

    for (const tl of map.tileLayers) {
      layers.push({
        id: tl.id,
        name: tl.name,
        type: 'tilelayer',
        width: tl.width,
        height: tl.height,
        data: [...tl.data],
        opacity: tl.opacity,
        visible: tl.visible,
        parallaxx: tl.parallaxX,
        parallaxy: tl.parallaxY,
        properties: recordToPropsArray(tl.properties),
      });
    }

    for (const ol of map.objectLayers) {
      layers.push({
        id: ol.id,
        name: ol.name,
        type: 'objectgroup',
        opacity: ol.opacity,
        visible: ol.visible,
        parallaxx: ol.parallaxX,
        parallaxy: ol.parallaxY,
        properties: recordToPropsArray(ol.properties),
        objects: ol.objects.map((obj) => ({
          id: obj.id,
          name: obj.name,
          type: obj.kind,
          x: obj.x,
          y: obj.y,
          width: obj.width,
          height: obj.height,
          rotation: obj.rotation,
          visible: obj.visible,
          gid: obj.gid,
          point: obj.isPoint || undefined,
          ellipse: obj.isEllipse || undefined,
          properties: recordToPropsArray(obj.properties),
        })),
      });
    }

    return {
      version: '1.10',
      tiledversion: '1.10.2',
      type: 'map',
      orientation: map.orientation,
      renderorder: 'right-down',
      width: map.width,
      height: map.height,
      tilewidth: map.tileWidth,
      tileheight: map.tileHeight,
      infinite: false,
      backgroundcolor: map.backgroundColor,
      layers,
      tilesets: map.tilesets.map((ts) => ({ ...ts })),
      properties: recordToPropsArray(map.properties),
    };
  }

  stringify(map: ParsedTiledMap, pretty = true): string {
    return JSON.stringify(this.export(map), null, pretty ? 2 : 0);
  }
}
