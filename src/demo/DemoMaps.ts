import { TiledMapJSON } from '../world/TiledLoader';

export function buildElderwoodTiledMap(): TiledMapJSON {
  const width = 24;
  const height = 16;
  const data: number[] = [];

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const inPlaza = c >= 8 && c <= 15 && r >= 5 && r <= 10;
      const onPath = (r === 8 && c >= 3 && c <= 20) || (c === 12 && r >= 3 && r <= 13);
      data.push(inPlaza || onPath ? 2 : 1);
    }
  }

  return {
    version: '1.10',
    tiledversion: '1.10.2',
    type: 'map',
    orientation: 'orthogonal',
    renderorder: 'right-down',
    width,
    height,
    tilewidth: 96,
    tileheight: 96,
    infinite: false,
    backgroundcolor: '#070b14',
    tilesets: [
      { firstgid: 1, name: 'elderwood_terrain', tilewidth: 96, tileheight: 96, tilecount: 2, columns: 2 },
    ],
    layers: [
      {
        id: 1,
        name: 'ground',
        type: 'tilelayer',
        width,
        height,
        data,
      },
      {
        id: 2,
        name: 'entities',
        type: 'objectgroup',
        objects: [
          { id: 1, name: 'PlayerSpawn', type: 'spawn', x: 1152, y: 816, width: 32, height: 32, point: true },
          { id: 2, name: 'ShrineWest', type: 'shrine', x: 640, y: 760, width: 64, height: 64 },
          { id: 3, name: 'ShrineNorth', type: 'shrine', x: 1152, y: 420, width: 64, height: 64 },
          { id: 4, name: 'ShrineEast', type: 'shrine', x: 1680, y: 780, width: 64, height: 64 },
          { id: 5, name: 'LanternPlazaW', type: 'lantern', x: 870, y: 690, width: 24, height: 24 },
          { id: 6, name: 'LanternPlazaE', type: 'lantern', x: 1430, y: 690, width: 24, height: 24 },
          { id: 7, name: 'LanternSouth', type: 'lantern', x: 1152, y: 1090, width: 24, height: 24 },
          { id: 8, name: 'LanternWestRoad', type: 'lantern', x: 520, y: 810, width: 24, height: 24 },
          { id: 9, name: 'RuinPillarNW', type: 'pillar', x: 920, y: 540, width: 36, height: 28 },
          { id: 10, name: 'RuinPillarNE', type: 'pillar', x: 1380, y: 540, width: 36, height: 28 },
          { id: 11, name: 'RuinPillarSW', type: 'pillar', x: 920, y: 980, width: 36, height: 28 },
          { id: 12, name: 'RuinPillarSE', type: 'pillar', x: 1380, y: 980, width: 36, height: 28 },
          { id: 13, name: 'ElderTree1', type: 'tree', x: 410, y: 560, width: 42, height: 32 },
          { id: 14, name: 'ElderTree2', type: 'tree', x: 740, y: 430, width: 42, height: 32 },
          { id: 15, name: 'ElderTree3', type: 'tree', x: 1560, y: 430, width: 42, height: 32 },
          { id: 16, name: 'ElderTree4', type: 'tree', x: 1860, y: 610, width: 42, height: 32 },
          { id: 17, name: 'ElderTree5', type: 'tree', x: 560, y: 1120, width: 42, height: 32 },
          { id: 18, name: 'ElderTree6', type: 'tree', x: 1720, y: 1120, width: 42, height: 32 },
          { id: 19, name: 'ElderTree7', type: 'tree', x: 1290, y: 1240, width: 42, height: 32 },
          { id: 20, name: 'ElderTree8', type: 'tree', x: 990, y: 1220, width: 42, height: 32 },
        ],
      },
    ],
  };
}

export function buildSanctumIsoTiledMap(): TiledMapJSON {
  const width = 12;
  const height = 12;
  const data: number[] = [];

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const inner = c >= 2 && c <= 9 && r >= 2 && r <= 9;
      data.push(inner ? 1 : 2);
    }
  }

  return {
    version: '1.10',
    tiledversion: '1.10.2',
    type: 'map',
    orientation: 'isometric',
    renderorder: 'right-down',
    width,
    height,
    tilewidth: 128,
    tileheight: 64,
    infinite: false,
    backgroundcolor: '#0e111f',
    tilesets: [
      { firstgid: 1, name: 'sanctum_iso_tiles', tilewidth: 128, tileheight: 64, tilecount: 2, columns: 2 },
    ],
    layers: [
      {
        id: 1,
        name: 'ground',
        type: 'tilelayer',
        width,
        height,
        data,
      },
      {
        id: 2,
        name: 'entities',
        type: 'objectgroup',
        objects: [
          { id: 101, name: 'PlayerSpawn', type: 'spawn', x: 5.5, y: 5.5, width: 1, height: 1, point: true },
          { id: 102, name: 'SanctumAltarCenter', type: 'shrine', x: 5.5, y: 3.5, width: 1, height: 1 },
          { id: 103, name: 'SanctumAltarEast', type: 'shrine', x: 8.2, y: 6.2, width: 1, height: 1 },
          { id: 104, name: 'IsoPillar1', type: 'pillar', x: 3.0, y: 3.0, width: 1, height: 1 },
          { id: 105, name: 'IsoPillar2', type: 'pillar', x: 8.0, y: 3.0, width: 1, height: 1 },
          { id: 106, name: 'IsoPillar3', type: 'pillar', x: 3.0, y: 8.0, width: 1, height: 1 },
          { id: 107, name: 'IsoPillar4', type: 'pillar', x: 8.0, y: 8.0, width: 1, height: 1 },
          { id: 108, name: 'IsoLanternA', type: 'lantern', x: 4.0, y: 5.5, width: 1, height: 1 },
          { id: 109, name: 'IsoLanternB', type: 'lantern', x: 7.0, y: 5.5, width: 1, height: 1 },
        ],
      },
    ],
  };
}
