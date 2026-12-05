import { CLASS_INFO, ELEMENT_INFO } from './data';
import { generateMonster, pick, randInt, uid } from './engine';
import { SpriteEngine } from './sprites';
import type {
  ActiveRoom,
  DungeonDef,
  DungeonRuntime,
  Hero,
  Interactible,
  Monster,
  PropType,
} from './types';

export const TILE_SIZE = 48;

const LOOT_RARITY_HEX: Record<string, string> = {
  common: '#d6d0c4',
  uncommon: '#42c97a',
  rare: '#3ec6ff',
  epic: '#c07aff',
  legendary: '#ffd452',
};

const LOOT_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function isWithinCircularRange(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rng: number
): boolean {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const r = rng + 0.35;
  return dx * dx + dy * dy <= r * r;
}

export function hasLineOfSight(
  map: number[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (cx !== x1 || cy !== y1) {
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
    if (cx === x1 && cy === y1) return true;
    if (!map[cy] || map[cy][cx] === 1) return false;
  }
  return true;
}

export function getMonsterAmbushRange(m: Monster): number {
  if (m.kind === 'physical') return 0;
  if (m.kind === 'elemental') return 3;
  // Hybrid monsters: clearly ranged/arcane silhouettes reach 3 tiles, others 2 tiles
  if (
    m.sprite === 'bot' ||
    m.sprite === 'seraph' ||
    m.sprite === 'wraith' ||
    m.sprite === 'lich' ||
    m.sprite === 'void'
  ) {
    return 3;
  }
  return 2;
}

export interface MapProjectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  p: number;
  color: string;
  onHit: () => void;
}

/* =========================================================
   OFFSCREEN 32x32 PROCEDURAL PIXEL-ART TILESET & SPRITES
   Cached once per theme for silky 60fps portrait rendering
   ========================================================= */
interface ThemeTileAtlas {
  wall: HTMLCanvasElement;
  wallAlt: HTMLCanvasElement;
  floors: HTMLCanvasElement[];
  prop: HTMLCanvasElement;
}

const atlasCache: Record<string, ThemeTileAtlas> = {};
const objectSpriteCache: Record<string, HTMLCanvasElement> = {};

const makeOff = (w = 32, h = 32): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
};

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, d: number): string {
  const [r, g, b] = parseHex(hex);
  const cl = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${cl(r + d)},${cl(g + d)},${cl(b + d)})`;
}

function buildWallTile(dg: DungeonDef, alt: boolean): HTMLCanvasElement {
  const [c, ctx] = makeOff(32, 32);
  ctx.fillStyle = dg.wall;
  ctx.fillRect(0, 0, 32, 32);

  // Beveled top cap (0..8)
  ctx.fillStyle = dg.wallTop;
  ctx.fillRect(0, 0, 32, 8);
  ctx.fillStyle = shade(dg.wallTop, 26);
  ctx.fillRect(0, 0, 32, 2);
  ctx.fillStyle = shade(dg.wallTop, -24);
  ctx.fillRect(0, 7, 32, 1);

  // Drop shadow under lip
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(0, 8, 32, 2);

  // Masonry brick courses or theme-specific texture
  const mortar = shade(dg.wall, -30);
  const brickHi = shade(dg.wall, 15);
  const brickLo = shade(dg.wall, -12);

  if (dg.theme === 'forest') {
    // Vertical bark grooves & canopy leaf tufts
    for (let x = 2; x < 32; x += 5) {
      ctx.fillStyle = mortar;
      ctx.fillRect(x, 8, 1, 24);
      ctx.fillStyle = brickHi;
      ctx.fillRect(x + 1, 10, 1, 18);
    }
    ctx.fillStyle = '#3d8a4b';
    ctx.fillRect(2, 1, 10, 4);
    ctx.fillRect(18, 2, 11, 4);
    ctx.fillStyle = '#5ab868';
    ctx.fillRect(4, 1, 5, 2);
    ctx.fillRect(21, 2, 5, 2);
  } else if (dg.theme === 'lab') {
    // Riveted steel bulkhead panels
    ctx.strokeStyle = mortar;
    ctx.strokeRect(1.5, 10.5, 13, 19);
    ctx.strokeRect(17.5, 10.5, 13, 19);
    ctx.fillStyle = '#7bb0c7';
    [3, 12, 19, 28].forEach((rx) => {
      ctx.fillRect(rx, 12, 1, 1);
      ctx.fillRect(rx, 27, 1, 1);
    });
    if (alt) {
      ctx.fillStyle = dg.accent;
      ctx.fillRect(6, 18, 4, 2);
      ctx.fillRect(22, 18, 4, 2);
    }
  } else {
    // Detailed brick / ashlar courses
    const rows = [10, 17, 24];
    rows.forEach((ry, ri) => {
      ctx.fillStyle = mortar;
      ctx.fillRect(0, ry + 6, 32, 1);
      const off = ri % 2 === 0 ? 0 : 8;
      for (let bx = off; bx < 32; bx += 16) {
        ctx.fillStyle = (bx + ri) % 3 === 0 ? brickLo : dg.wall;
        ctx.fillRect(bx + 1, ry, 14, 6);
        ctx.fillStyle = brickHi;
        ctx.fillRect(bx + 1, ry, 14, 1);
        ctx.fillStyle = mortar;
        ctx.fillRect(bx, ry, 1, 7);
      }
    });
    if (alt) {
      if (dg.theme === 'hell') {
        ctx.fillStyle = '#ff6b35';
        ctx.fillRect(10, 16, 8, 1);
        ctx.fillRect(14, 17, 2, 5);
      } else if (dg.theme === 'swamp' || dg.theme === 'crypt') {
        ctx.fillStyle = dg.theme === 'swamp' ? '#4f8242' : '#2e5745';
        ctx.fillRect(4, 7, 5, 4);
        ctx.fillRect(6, 11, 2, 3);
      } else if (dg.theme === 'heaven' || dg.theme === 'castle') {
        ctx.fillStyle = '#ffd452';
        ctx.fillRect(0, 4, 32, 1);
      } else if (dg.theme === 'ruins') {
        ctx.fillStyle = '#d9b571';
        ctx.fillRect(11, 13, 10, 1);
        ctx.fillRect(15, 11, 2, 5);
      } else if (dg.theme === 'sea') {
        ctx.fillStyle = '#4fd6cf';
        ctx.fillRect(20, 19, 3, 2);
        ctx.fillRect(8, 12, 2, 2);
      }
    }
  }
  return c;
}

function buildFloorTile(dg: DungeonDef, variant: number): HTMLCanvasElement {
  const [c, ctx] = makeOff(32, 32);
  const base = variant % 2 === 0 ? dg.floorA : dg.floorB;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 32, 32);

  // Subtle flagstone grid
  const seam = shade(base, -12);
  const speckHi = shade(base, 12);
  const speckLo = shade(base, -8);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 15, 32, 1);
  ctx.fillRect(0, 31, 32, 1);
  ctx.fillRect(15, 0, 1, 16);
  ctx.fillRect(31, 16, 1, 16);
  ctx.fillRect(7, 16, 1, 16);

  // Micro stone bevel highlights
  ctx.fillStyle = speckHi;
  ctx.fillRect(1, 1, 12, 1);
  ctx.fillRect(17, 1, 12, 1);
  ctx.fillRect(9, 17, 14, 1);

  // Deterministic pixel grit
  const pts = [
    [4, 6],
    [11, 11],
    [22, 5],
    [27, 12],
    [5, 24],
    [18, 22],
    [25, 27],
    [12, 28],
  ];
  pts.forEach(([px, py], i) => {
    if ((i + variant) % 2 === 0) {
      ctx.fillStyle = i % 3 === 0 ? speckHi : speckLo;
      ctx.fillRect((px + variant * 3) % 30, (py + variant * 5) % 30, 2, 1);
    }
  });

  // Theme flavor accents on variant 2 & 3
  if (variant === 2) {
    if (dg.theme === 'forest') {
      ctx.fillStyle = '#2d6b38';
      ctx.fillRect(6, 10, 2, 3);
      ctx.fillRect(8, 11, 2, 2);
      ctx.fillRect(22, 24, 3, 2);
    } else if (dg.theme === 'swamp') {
      ctx.fillStyle = 'rgba(130,210,75,0.25)';
      ctx.fillRect(5, 19, 10, 4);
      ctx.fillRect(7, 18, 6, 6);
    } else if (dg.theme === 'sea') {
      ctx.fillStyle = 'rgba(79,214,207,0.18)';
      ctx.fillRect(4, 10, 12, 2);
      ctx.fillRect(14, 22, 14, 2);
    } else if (dg.theme === 'hell') {
      ctx.fillStyle = 'rgba(255,95,40,0.38)';
      ctx.fillRect(4, 14, 11, 2);
      ctx.fillRect(13, 15, 2, 6);
    } else if (dg.theme === 'lab') {
      ctx.fillStyle = 'rgba(62,198,255,0.22)';
      ctx.fillRect(0, 14, 32, 2);
    } else if (dg.theme === 'heaven') {
      ctx.fillStyle = 'rgba(255,224,130,0.22)';
      ctx.fillRect(13, 13, 6, 6);
      ctx.fillStyle = base;
      ctx.fillRect(14, 14, 4, 4);
    } else if (dg.theme === 'cemetery' || dg.theme === 'crypt') {
      ctx.fillStyle = '#cfc9b8';
      ctx.fillRect(19, 22, 4, 1);
      ctx.fillRect(22, 21, 1, 3);
    } else if (dg.theme === 'castle') {
      ctx.fillStyle = 'rgba(155,40,60,0.24)';
      ctx.fillRect(11, 0, 10, 32);
    } else if (dg.theme === 'ruins') {
      ctx.fillStyle = 'rgba(217,160,91,0.24)';
      ctx.fillRect(6, 7, 8, 2);
      ctx.fillRect(18, 23, 7, 2);
    }
  } else if (variant === 3) {
    // Cracked tile
    ctx.fillStyle = shade(base, -18);
    ctx.fillRect(10, 6, 1, 5);
    ctx.fillRect(11, 10, 4, 1);
    ctx.fillRect(14, 11, 1, 4);
  }
  return c;
}

function buildPropSprite(prop: PropType): HTMLCanvasElement {
  const [c, ctx] = makeOff(32, 32);
  if (prop === 'lamp' || prop === 'torch') {
    ctx.fillStyle = '#252130';
    ctx.fillRect(14, 18, 4, 10);
    ctx.fillStyle = '#5e566e';
    ctx.fillRect(12, 16, 8, 3);
    ctx.fillStyle = prop === 'lamp' ? '#ffd452' : '#ff6b35';
    ctx.fillRect(13, 10, 6, 6);
    ctx.fillStyle = '#fff8cf';
    ctx.fillRect(14, 12, 4, 3);
  } else if (prop === 'tree') {
    ctx.fillStyle = '#47301e';
    ctx.fillRect(13, 20, 6, 10);
    ctx.fillStyle = '#1b4f26';
    ctx.fillRect(6, 10, 20, 12);
    ctx.fillStyle = '#2e7d3d';
    ctx.fillRect(8, 6, 16, 12);
    ctx.fillStyle = '#54b863';
    ctx.fillRect(10, 7, 8, 5);
  } else if (prop === 'pool') {
    ctx.fillStyle = '#244522';
    ctx.fillRect(5, 16, 22, 10);
    ctx.fillStyle = '#73c73e';
    ctx.fillRect(7, 18, 18, 6);
    ctx.fillStyle = '#c8ff8a';
    ctx.fillRect(10, 19, 3, 2);
    ctx.fillRect(19, 21, 2, 2);
  } else if (prop === 'grave') {
    ctx.fillStyle = '#2b2f3b';
    ctx.fillRect(8, 25, 16, 4);
    ctx.fillStyle = '#7c8499';
    ctx.fillRect(10, 10, 12, 16);
    ctx.fillRect(12, 8, 8, 2);
    ctx.fillStyle = '#a9b2c9';
    ctx.fillRect(10, 10, 2, 15);
    ctx.fillStyle = '#454b5c';
    ctx.fillRect(15, 13, 2, 7);
    ctx.fillRect(13, 15, 6, 2);
  } else if (prop === 'banner') {
    ctx.fillStyle = '#ffd452';
    ctx.fillRect(9, 7, 14, 2);
    ctx.fillStyle = '#8f2234';
    ctx.fillRect(11, 9, 10, 16);
    ctx.fillRect(13, 25, 6, 3);
    ctx.fillStyle = '#ffd452';
    ctx.fillRect(15, 13, 2, 7);
    ctx.fillRect(13, 15, 6, 2);
  } else if (prop === 'vat') {
    ctx.fillStyle = '#334652';
    ctx.fillRect(9, 7, 14, 3);
    ctx.fillRect(9, 24, 14, 4);
    ctx.fillStyle = '#185e7a';
    ctx.fillRect(10, 10, 12, 14);
    ctx.fillStyle = '#4de1ff';
    ctx.fillRect(11, 11, 4, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(13, 14, 2, 2);
    ctx.fillRect(17, 19, 2, 2);
  } else if (prop === 'coral') {
    ctx.fillStyle = '#1d7578';
    ctx.fillRect(13, 18, 6, 10);
    ctx.fillStyle = '#4fd6cf';
    ctx.fillRect(8, 13, 5, 8);
    ctx.fillRect(19, 11, 5, 10);
    ctx.fillRect(13, 9, 6, 11);
    ctx.fillStyle = '#bffffb';
    ctx.fillRect(14, 10, 2, 3);
  } else if (prop === 'pillar') {
    ctx.fillStyle = '#b38d52';
    ctx.fillRect(9, 7, 14, 3);
    ctx.fillRect(9, 25, 14, 4);
    ctx.fillStyle = '#8a6b3b';
    ctx.fillRect(11, 10, 10, 15);
    ctx.fillStyle = '#cfb07a';
    ctx.fillRect(12, 10, 2, 15);
    ctx.fillRect(16, 10, 2, 15);
  } else if (prop === 'lava') {
    ctx.fillStyle = '#3d1016';
    ctx.fillRect(6, 15, 20, 11);
    ctx.fillStyle = '#e84a1e';
    ctx.fillRect(8, 17, 16, 7);
    ctx.fillStyle = '#ffd452';
    ctx.fillRect(11, 19, 6, 3);
    ctx.fillRect(19, 20, 3, 2);
  } else {
    // Celestial cloud brazier
    ctx.fillStyle = '#b8c7ed';
    ctx.fillRect(7, 16, 18, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(10, 12, 12, 8);
    ctx.fillStyle = '#ffd452';
    ctx.fillRect(14, 9, 4, 4);
  }
  return c;
}

function getThemeAtlas(dg: DungeonDef): ThemeTileAtlas {
  if (!atlasCache[dg.theme]) {
    atlasCache[dg.theme] = {
      wall: buildWallTile(dg, false),
      wallAlt: buildWallTile(dg, true),
      floors: [0, 1, 2, 3].map((v) => buildFloorTile(dg, v)),
      prop: buildPropSprite(dg.prop),
    };
  }
  return atlasCache[dg.theme];
}

function getObjectSprite(key: string): HTMLCanvasElement {
  if (objectSpriteCache[key]) return objectSpriteCache[key];
  const [c, ctx] = makeOff(32, 32);

  if (key === 'plate_off' || key === 'plate_on') {
    const on = key === 'plate_on';
    ctx.fillStyle = '#181524';
    ctx.fillRect(4, 4, 24, 24);
    ctx.fillStyle = '#47415e';
    ctx.fillRect(5, 5, 22, 22);
    ctx.fillStyle = '#252136';
    ctx.fillRect(8, 8, 16, 16);
    ctx.fillStyle = on ? '#42c97a' : '#ffd452';
    ctx.fillRect(10, 10, 12, 2);
    ctx.fillRect(10, 20, 12, 2);
    ctx.fillRect(10, 10, 2, 12);
    ctx.fillRect(20, 10, 2, 12);
    ctx.fillStyle = on ? '#b8ffd6' : '#fff5c2';
    ctx.fillRect(14, 14, 4, 4);
  } else if (key === 'obelisk_off' || key === 'obelisk_on') {
    const on = key === 'obelisk_on';
    ctx.fillStyle = '#181426';
    ctx.fillRect(8, 25, 16, 5);
    ctx.fillStyle = '#453d5c';
    ctx.fillRect(10, 8, 12, 18);
    ctx.fillRect(12, 4, 8, 4);
    ctx.fillRect(14, 2, 4, 2);
    ctx.fillStyle = '#6c628a';
    ctx.fillRect(11, 8, 2, 17);
    ctx.fillStyle = on ? '#42c97a' : '#b77aff';
    ctx.fillRect(15, 7, 2, 4);
    ctx.fillRect(14, 13, 4, 2);
    ctx.fillRect(15, 17, 2, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(15, 8, 2, 1);
  } else if (key === 'shrine_on' || key === 'shrine_off') {
    const on = key === 'shrine_on';
    ctx.fillStyle = '#3d4154';
    ctx.fillRect(5, 19, 22, 9);
    ctx.fillStyle = '#686e8a';
    ctx.fillRect(7, 17, 18, 4);
    ctx.fillStyle = on ? '#2eb8e6' : '#262936';
    ctx.fillRect(9, 18, 14, 4);
    // Floating crystal above basin
    ctx.fillStyle = on ? '#5ce6ff' : '#474c61';
    ctx.fillRect(14, 5, 4, 10);
    ctx.fillRect(12, 8, 8, 4);
    if (on) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15, 7, 2, 5);
      ctx.fillRect(11, 19, 4, 1);
    }
  } else if (key === 'chest_closed' || key === 'chest_open') {
    const open = key === 'chest_open';
    ctx.fillStyle = '#120d08';
    ctx.fillRect(4, open ? 7 : 10, 24, open ? 20 : 17);
    // Wood base
    ctx.fillStyle = '#855320';
    ctx.fillRect(6, 16, 20, 9);
    ctx.fillStyle = '#613a13';
    ctx.fillRect(6, 21, 20, 4);
    if (open) {
      ctx.fillStyle = '#261708';
      ctx.fillRect(7, 13, 18, 4);
      ctx.fillStyle = '#a36a2c';
      ctx.fillRect(6, 8, 20, 5);
      ctx.fillStyle = '#ffd452';
      ctx.fillRect(6, 8, 20, 1);
    } else {
      ctx.fillStyle = '#a66b2b';
      ctx.fillRect(6, 11, 20, 6);
      ctx.fillStyle = '#ffd452';
      ctx.fillRect(6, 11, 20, 2);
      ctx.fillRect(6, 16, 20, 2);
      ctx.fillRect(6, 11, 2, 14);
      ctx.fillRect(24, 11, 2, 14);
      // Lock clasp
      ctx.fillStyle = '#fff5b8';
      ctx.fillRect(14, 15, 4, 5);
      ctx.fillStyle = '#362308';
      ctx.fillRect(15, 17, 2, 2);
    }
  } else if (key === 'gate_locked') {
    ctx.fillStyle = 'rgba(200,35,65,0.28)';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#403c4d';
    ctx.fillRect(0, 2, 32, 4);
    ctx.fillRect(0, 26, 32, 4);
    for (let bx = 3; bx < 30; bx += 6) {
      ctx.fillStyle = '#25222e';
      ctx.fillRect(bx, 2, 3, 28);
      ctx.fillStyle = '#706a82';
      ctx.fillRect(bx, 2, 1, 28);
    }
    ctx.fillStyle = '#ff4d6d';
    ctx.fillRect(12, 12, 8, 8);
    ctx.fillStyle = '#ffd4dc';
    ctx.fillRect(14, 14, 4, 4);
  } else if (key === 'stairs_open' || key === 'stairs_locked') {
    const open = key === 'stairs_open';
    ctx.fillStyle = '#09080f';
    ctx.fillRect(3, 3, 26, 26);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = open ? shade('#3c5e78', -i * 10) : shade('#5c2e38', -i * 8);
      ctx.fillRect(5 + i * 2, 5 + i * 4, 22 - i * 4, 4);
      ctx.fillStyle = open ? '#7be3ff' : '#ff6b7d';
      ctx.fillRect(5 + i * 2, 5 + i * 4, 22 - i * 4, 1);
    }
    ctx.strokeStyle = open ? '#3ec6ff' : '#ff4d6d';
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, 26, 26);
  } else if (key === 'altar') {
    ctx.fillStyle = '#2b1b2e';
    ctx.fillRect(3, 3, 26, 26);
    ctx.strokeStyle = '#ffd452';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 24, 24);
    ctx.fillStyle = '#ff4d6d';
    ctx.fillRect(11, 11, 10, 10);
    ctx.fillStyle = '#ffd452';
    ctx.fillRect(14, 8, 4, 16);
    ctx.fillRect(8, 14, 16, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(15, 15, 2, 2);
  }

  objectSpriteCache[key] = c;
  return c;
}

/* =========================================================
   PROCEDURAL FLOOR GENERATOR (LEVEL-CAPPED MONSTERS)
   - Mobs <= dg.reqLevel
   - Mini-bosses <= dg.reqLevel (at or below max)
   - Bosses === dg.reqLevel + 5
   ========================================================= */
export function createFloorRuntime(
  dg: DungeonDef,
  floorIdx: number,
  difficulty: number,
  carryCharge = 0
): DungeonRuntime {
  const W = dg.baseW + floorIdx * 4;
  const H = dg.baseH + floorIdx * 3;
  const g = Array.from({ length: H }, () => Array<number>(W).fill(1));
  const rooms: ActiveRoom[] = [];

  const carve = (rx: number, ry: number, rw: number, rh: number) => {
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        if (x > 0 && y > 0 && x < W - 1 && y < H - 1) g[y][x] = 0;
      }
    }
    rooms.push({
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      cx: Math.floor(rx + rw / 2),
      cy: Math.floor(ry + rh / 2),
    });
  };

  carve(2, H - 8, 6, 6);
  carve(W - 10, 2, 8, 8);

  const targetRooms = 9 + floorIdx * 3 + Math.floor(W / 10);
  for (let i = 0; i < 140 && rooms.length < targetRooms; i++) {
    const rw = randInt(4, 7);
    const rh = randInt(4, 6);
    const rx = randInt(2, W - rw - 11);
    const ry = randInt(2, H - rh - 3);
    if (
      !rooms.some(
        (r) => rx < r.x + r.w + 2 && rx + rw + 2 > r.x && ry < r.y + r.h + 2 && ry + rh + 2 > r.y
      )
    ) {
      carve(rx, ry, rw, rh);
    }
  }

  const mr = [rooms[0], ...rooms.slice(2)];
  for (let i = 1; i < mr.length; i++) {
    const a = mr[i - 1];
    const b = mr[i];
    let cx = a.cx;
    let cy = a.cy;
    while (cx !== b.cx) {
      g[cy][cx] = 0;
      if (cy + 1 < H - 1) g[cy + 1][cx] = 0;
      cx += cx < b.cx ? 1 : -1;
    }
    while (cy !== b.cy) {
      g[cy][cx] = 0;
      if (cx + 1 < W - 1) g[cy][cx + 1] = 0;
      cy += cy < b.cy ? 1 : -1;
    }
  }

  for (let k = 0; k < 4 && mr.length > 2; k++) {
    const a = pick(mr);
    const b = pick(mr);
    let cx = a.cx;
    let cy = a.cy;
    while (cx !== b.cx) {
      g[cy][cx] = 0;
      cx += cx < b.cx ? 1 : -1;
    }
    while (cy !== b.cy) {
      g[cy][cx] = 0;
      cy += cy < b.cy ? 1 : -1;
    }
  }

  const sc = rooms[1];
  const gs = mr[mr.length - 1];
  let cx = gs.cx;
  let cy = gs.cy;
  while (cy !== sc.cy) {
    g[cy][cx] = 0;
    cy += cy < sc.cy ? 1 : -1;
  }
  while (cx < sc.x) {
    g[cy][cx] = 0;
    cx++;
  }

  const gateTile = { x: sc.x - 1, y: sc.cy };
  g[gateTile.y][gateTile.x] = 0;
  if (gateTile.y - 1 > 0) g[gateTile.y - 1][gateTile.x] = 1;
  if (gateTile.y + 1 < H - 1) g[gateTile.y + 1][gateTile.x] = 1;

  const exitTile = { x: sc.cx + 2, y: sc.cy - 2 };
  g[exitTile.y][exitTile.x] = 0;

  const props: { x: number; y: number }[] = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (g[y][x] === 0 && g[y - 1][x] === 1 && Math.random() < 0.14) {
        props.push({ x, y: y - 1 });
      }
    }
  }

  const player = {
    x: rooms[0].cx,
    y: rooms[0].cy,
    px: rooms[0].cx,
    py: rooms[0].cy,
    facingLeft: false,
    anim: 'idle' as const,
    moveTimer: 0,
  };

  const monsters: Monster[] = [];
  const interactibles: Interactible[] = [];
  const occ = new Set<string>([
    `${player.x},${player.y}`,
    `${exitTile.x},${exitTile.y}`,
    `${gateTile.x},${gateTile.y}`,
  ]);

  // Mini-bosses: strictly at or below dg.reqLevel
  const spots = [
    { x: sc.cx - 1, y: sc.cy },
    { x: sc.cx + 1, y: sc.cy },
    { x: sc.cx, y: sc.cy + 1 },
    { x: sc.cx, y: sc.cy - 1 },
    { x: sc.cx - 2, y: sc.cy - 1 },
  ];
  const mc = dg.minisPerFloor[floorIdx] || 1;
  const maxLv = dg.reqLevel;
  const miniStep = Math.max(0, dg.floors - 1 - floorIdx);
  for (let i = 0; i < mc; i++) {
    const sp = spots[i % spots.length];
    const mlv = Math.min(maxLv, Math.max(1, maxLv - randInt(0, Math.min(2, miniStep))));
    const m = generateMonster(
      floorIdx + 1,
      'miniBoss',
      dg.minis[i % dg.minis.length],
      mlv,
      difficulty,
      dg.theme
    );
    m.x = m.px = sp.x;
    m.y = m.py = sp.y;
    m.anim = 'idle';
    m.facingLeft = true;
    occ.add(`${m.x},${m.y}`);
    monsters.push(m);
  }

  // Boss: ALWAYS reqLevel + 5
  if (floorIdx === dg.floors - 1) {
    const bossLv = dg.reqLevel + 5;
    const b = generateMonster(floorIdx + 1, 'boss', dg.boss, bossLv, difficulty, dg.theme);
    b.x = b.px = exitTile.x;
    b.y = b.py = exitTile.y;
    b.anim = 'idle';
    b.facingLeft = true;
    occ.add(`${b.x},${b.y}`);
    monsters.push(b);
  }

  const free: { x: number; y: number }[] = [];
  const sr = rooms[0];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (g[y][x] !== 0 || occ.has(`${x},${y}`)) continue;
      const inSanctum = x >= sc.x - 1 && x < sc.x + sc.w && y >= sc.y && y < sc.y + sc.h;
      const inStart = x >= sr.x && x < sr.x + sr.w && y >= sr.y && y < sr.y + sr.h;
      if (!inSanctum && !inStart) free.push({ x, y });
    }
  }
  free.sort(() => Math.random() - 0.5);

  if (floorIdx % 2 === 1 && free.length > 0) {
    const ob = free.pop()!;
    occ.add(`${ob.x},${ob.y}`);
    interactibles.push({ id: uid(), kind: 'obelisk', x: ob.x, y: ob.y, solved: false });
  } else {
    const pc = Math.min(3, 2 + Math.floor(floorIdx / 2));
    for (let p = 0; p < pc && free.length > 0; p++) {
      const pt = free.pop()!;
      occ.add(`${pt.x},${pt.y}`);
      interactibles.push({ id: uid(), kind: 'plate', x: pt.x, y: pt.y, active: false });
    }
  }

  if (free.length > 0) {
    const sh = free.pop()!;
    occ.add(`${sh.x},${sh.y}`);
    interactibles.push({ id: uid(), kind: 'shrine', x: sh.x, y: sh.y, used: false });
  }
  if (free.length > 0) {
    const ch = free.pop()!;
    occ.add(`${ch.x},${ch.y}`);
    interactibles.push({ id: uid(), kind: 'chest', x: ch.x, y: ch.y, used: false });
  }

  // Regular mobs: strictly capped at <= dg.reqLevel
  const floorBandSpan = Math.min(4, Math.max(0, Math.floor(maxLv * 0.35)));
  const floorProgress = dg.floors > 1 ? floorIdx / (dg.floors - 1) : 1;
  const mobMin = Math.max(1, Math.min(maxLv, Math.round(maxLv - floorBandSpan * (1 - floorProgress * 0.75))));
  const mobMax = Math.max(mobMin, Math.min(maxLv, Math.round(maxLv - Math.max(0, (1 - floorProgress) * 2))));

  const mobCount = dg.mobsPerFloor[floorIdx] || 15;
  for (let i = 0; i < mobCount && free.length > 0; i++) {
    const t = free.pop()!;
    const lv = Math.min(maxLv, randInt(mobMin, mobMax));
    const mob = generateMonster(floorIdx + 1, 'mob', pick(dg.mobs), lv, difficulty, dg.theme);
    mob.x = mob.px = t.x;
    mob.y = mob.py = t.y;
    mob.anim = 'idle';
    mob.facingLeft = Math.random() < 0.5;
    monsters.push(mob);
  }

  return {
    dungeon: dg,
    floorIdx,
    map: g,
    rooms,
    props,
    w: W,
    h: H,
    player,
    monsters,
    interactibles,
    floorLoots: [],
    gateTile,
    gateLocked: true,
    exitTile,
    floorBuff: null,
    charge: carryCharge,
    ambushGrace: 2.0,
  };
}

export function findTilePath(
  rt: DungeonRuntime,
  tx: number,
  ty: number
): { x: number; y: number }[] {
  if (tx < 0 || ty < 0 || tx >= rt.w || ty >= rt.h || rt.map[ty][tx] !== 0) return [];
  const startKey = `${rt.player.x},${rt.player.y}`;
  const targetKey = `${tx},${ty}`;
  if (startKey === targetKey) return [];
  const q: [number, number][] = [[rt.player.x, rt.player.y]];
  const prev = new Map<string, string | null>();
  prev.set(startKey, null);

  let qi = 0;
  while (qi < q.length) {
    const [cx, cy] = q[qi++];
    if (cx === tx && cy === ty) {
      const path: { x: number; y: number }[] = [];
      let cur: string | null = targetKey;
      while (cur && prev.get(cur) !== null) {
        const [px, py] = cur.split(',').map(Number);
        path.unshift({ x: px, y: py });
        cur = prev.get(cur) || null;
      }
      return path;
    }
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const k = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= rt.w || ny >= rt.h || rt.map[ny][nx] !== 0 || prev.has(k)) {
        continue;
      }
      if (rt.gateLocked && nx === rt.gateTile.x && ny === rt.gateTile.y) continue;
      prev.set(k, `${cx},${cy}`);
      q.push([nx, ny]);
    }
  }
  return [];
}

export function renderDungeonCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rt: DungeonRuntime,
  hero: Hero,
  pathQueue: { x: number; y: number }[],
  projectiles: MapProjectile[],
  timeSec: number,
  showMinimap: boolean,
  minimapTopOffset: number
): void {
  const TILE = TILE_SIZE;
  const dg = rt.dungeon;
  const atlas = getThemeAtlas(dg);

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#07060b';
  ctx.fillRect(0, 0, width, height);

  const camX = Math.floor(rt.player.px * TILE - width / 2 + TILE / 2);
  const camY = Math.floor(rt.player.py * TILE - height / 2 + TILE / 2);

  const sx0 = Math.max(0, Math.floor(camX / TILE) - 1);
  const sx1 = Math.min(rt.w - 1, Math.ceil((camX + width) / TILE) + 1);
  const sy0 = Math.max(0, Math.floor(camY / TILE) - 1);
  const sy1 = Math.min(rt.h - 1, Math.ceil((camY + height) / TILE) + 1);

  for (let y = sy0; y <= sy1; y++) {
    for (let x = sx0; x <= sx1; x++) {
      const sx = x * TILE - camX;
      const sy = y * TILE - camY;
      const dist = Math.hypot(x - rt.player.px, y - rt.player.py);
      if (dist > 11.5) continue;

      const hash = (x * 31 + y * 17) & 15;
      if (rt.map[y][x] === 1) {
        ctx.drawImage(hash % 5 === 0 ? atlas.wallAlt : atlas.wall, sx, sy, TILE, TILE);
      } else {
        const fv = hash === 0 ? 3 : hash % 5 === 0 ? 2 : (x + y) % 2;
        ctx.drawImage(atlas.floors[fv], sx, sy, TILE, TILE);
        // Ambient wall-base contact shadow if tile above is a wall
        if (y > 0 && rt.map[y - 1][x] === 1) {
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(sx, sy, TILE, 7);
        }
      }

      if (dist > 7.2) {
        ctx.fillStyle = `rgba(7,6,11,${Math.min(0.86, (dist - 7.2) / 4.2)})`;
        ctx.fillRect(sx, sy, TILE, TILE);
      }
    }
  }

  // Tap-to-move path trail
  if (pathQueue.length > 0) {
    ctx.save();
    for (let i = 0; i < pathQueue.length; i++) {
      const node = pathQueue[i];
      const px = node.x * TILE - camX + TILE / 2;
      const py = node.y * TILE - camY + TILE / 2;
      ctx.fillStyle = i === pathQueue.length - 1 ? 'rgba(255,212,82,0.65)' : 'rgba(255,212,82,0.26)';
      ctx.beginPath();
      ctx.arc(px, py, i === pathQueue.length - 1 ? 6 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 32x32 Pixel-art wall props + subtle animated light halos
  const flicker = 0.85 + Math.sin(timeSec * 7) * 0.15;
  for (const pr of rt.props) {
    const dist = Math.hypot(pr.x - rt.player.px, pr.y - rt.player.py);
    if (dist > 10.8) continue;
    const px = pr.x * TILE - camX;
    const py = pr.y * TILE - camY;
    ctx.drawImage(atlas.prop, px, py + 4, TILE, TILE);
    if (dg.prop === 'lamp' || dg.prop === 'torch' || dg.prop === 'lava' || dg.prop === 'vat') {
      ctx.save();
      ctx.globalAlpha = 0.16 * flicker;
      ctx.fillStyle = dg.accent;
      ctx.beginPath();
      ctx.arc(px + TILE / 2, py + TILE * 0.55, TILE * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 32x32 Pixel-art interactible object sprites
  const bob = Math.sin(timeSec * 3.8) * 2;
  for (const o of rt.interactibles) {
    if (Math.hypot(o.x - rt.player.px, o.y - rt.player.py) > 11.2) continue;
    const ox = o.x * TILE - camX;
    const oy = o.y * TILE - camY;
    if (o.kind === 'plate') {
      ctx.drawImage(getObjectSprite(o.active ? 'plate_on' : 'plate_off'), ox, oy, TILE, TILE);
    } else if (o.kind === 'obelisk') {
      ctx.drawImage(getObjectSprite(o.solved ? 'obelisk_on' : 'obelisk_off'), ox, oy - 4, TILE, TILE);
      if (!o.solved) {
        ctx.fillStyle = 'rgba(183,122,255,0.22)';
        ctx.beginPath();
        ctx.arc(ox + TILE / 2, oy + TILE / 2 - 4, 16 + bob, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (o.kind === 'shrine') {
      ctx.drawImage(getObjectSprite(o.used ? 'shrine_off' : 'shrine_on'), ox, oy + (o.used ? 0 : bob * 0.4), TILE, TILE);
    } else if (o.kind === 'chest') {
      ctx.drawImage(getObjectSprite(o.used ? 'chest_open' : 'chest_closed'), ox, oy, TILE, TILE);
      if (!o.used && Math.floor(timeSec * 3) % 3 === 0) {
        ctx.fillStyle = '#fff9c4';
        ctx.fillRect(ox + TILE * 0.68, oy + TILE * 0.34, 3, 3);
      }
    }
  }

  // Sanctum Gate
  if (rt.gateLocked && Math.hypot(rt.gateTile.x - rt.player.px, rt.gateTile.y - rt.player.py) <= 11.5) {
    const gx = rt.gateTile.x * TILE - camX;
    const gy = rt.gateTile.y * TILE - camY;
    ctx.drawImage(getObjectSprite('gate_locked'), gx, gy, TILE, TILE);
  }

  // Exit Stairs / Boss Altar
  const guards = rt.monsters.filter((m) => m.rank === 'miniBoss' || m.rank === 'boss').length;
  const exX = rt.exitTile.x * TILE - camX;
  const exY = rt.exitTile.y * TILE - camY;
  if (Math.hypot(rt.exitTile.x - rt.player.px, rt.exitTile.y - rt.player.py) <= 11.5) {
    const key =
      rt.floorIdx < dg.floors - 1 ? (guards === 0 ? 'stairs_open' : 'stairs_locked') : 'altar';
    ctx.drawImage(getObjectSprite(key), exX, exY, TILE, TILE);
    ctx.fillStyle = guards === 0 ? '#d9f6ff' : '#ffd5dc';
    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      rt.floorIdx < dg.floors - 1 ? (guards ? 'SEALED' : 'STAIRS') : 'ALTAR',
      exX + TILE / 2,
      exY + TILE + 9
    );
  }

  // Subtle circular tile range perimeter for ranged & magic heroes
  const rng = CLASS_INFO[hero.heroClass].range;
  if (rng > 1) {
    const baseRgb = hero.heroClass === 'ranged' ? '120,232,155' : '118,204,255';
    ctx.save();
    // Soft stepped circular tile boundary segments
    ctx.strokeStyle = `rgba(${baseRgb},0.16)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const pxTile = rt.player.x;
    const pyTile = rt.player.y;
    const rCeil = Math.ceil(rng + 0.5);
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (!isWithinCircularRange(0, 0, dx, dy, rng)) continue;
        const gx = pxTile + dx;
        const gy = pyTile + dy;
        if (gx < 0 || gy < 0 || gx >= rt.w || gy >= rt.h || rt.map[gy][gx] !== 0) continue;
        const tx = gx * TILE - camX;
        const ty = gy * TILE - camY;
        if (!isWithinCircularRange(0, 0, dx, dy - 1, rng)) {
          ctx.moveTo(tx, ty + 0.5);
          ctx.lineTo(tx + TILE, ty + 0.5);
        }
        if (!isWithinCircularRange(0, 0, dx, dy + 1, rng)) {
          ctx.moveTo(tx, ty + TILE - 0.5);
          ctx.lineTo(tx + TILE, ty + TILE - 0.5);
        }
        if (!isWithinCircularRange(0, 0, dx - 1, dy, rng)) {
          ctx.moveTo(tx + 0.5, ty);
          ctx.lineTo(tx + 0.5, ty + TILE);
        }
        if (!isWithinCircularRange(0, 0, dx + 1, dy, rng)) {
          ctx.moveTo(tx + TILE - 0.5, ty);
          ctx.lineTo(tx + TILE - 0.5, ty + TILE);
        }
      }
    }
    ctx.stroke();

    // Very subtle dashed circular arc gliding with hero
    ctx.strokeStyle = `rgba(${baseRgb},0.12)`;
    ctx.setLineDash([4, 7]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(
      rt.player.px * TILE - camX + TILE / 2,
      rt.player.py * TILE - camY + TILE / 2,
      (rng + 0.35) * TILE,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();
  }

  // Dropped Floor Loots (from distant ranged/magic kills)
  for (const drop of rt.floorLoots || []) {
    if (Math.hypot(drop.x - rt.player.px, drop.y - rt.player.py) > 11.2) continue;
    const lx = drop.x * TILE - camX;
    const ly = drop.y * TILE - camY;
    const bestIdx = drop.items.reduce(
      (best, it) => Math.max(best, LOOT_RARITY_ORDER.indexOf(it.rarity)),
      -1
    );
    const glowHex =
      drop.cores > 0 && bestIdx < 3
        ? '#3ec6ff'
        : bestIdx >= 0
          ? LOOT_RARITY_HEX[LOOT_RARITY_ORDER[bestIdx]] || '#ffd452'
          : '#ffd452';
    const pulse = 0.65 + Math.sin(timeSec * 5 + drop.x * 1.7 + drop.y) * 0.35;
    const floatY = Math.sin(timeSec * 4 + drop.x) * 1.5;

    ctx.save();
    // Soft ground glow
    ctx.fillStyle = glowHex;
    ctx.globalAlpha = 0.22 * pulse;
    ctx.beginPath();
    ctx.ellipse(lx + TILE / 2, ly + TILE * 0.66, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pixel-art loot satchel / chestlet
    ctx.globalAlpha = 1;
    const bx = Math.round(lx + TILE / 2 - 7);
    const by = Math.round(ly + TILE * 0.44 + floatY);
    ctx.fillStyle = '#120e16';
    ctx.fillRect(bx - 1, by + 2, 16, 12);
    ctx.fillRect(bx + 2, by - 1, 10, 4);
    ctx.fillStyle = '#8a5724';
    ctx.fillRect(bx, by + 3, 14, 10);
    ctx.fillStyle = '#b37634';
    ctx.fillRect(bx + 1, by + 4, 12, 4);
    ctx.fillRect(bx + 3, by, 8, 3);
    // Rarity tie ribbon & gem clasp
    ctx.fillStyle = glowHex;
    ctx.fillRect(bx + 2, by + 3, 10, 2);
    ctx.fillRect(bx + 5, by + 6, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx + 6, by + 7, 2, 1);

    // Rising sparkle pixel
    if (Math.floor(timeSec * 4 + drop.x + drop.y) % 2 === 0) {
      ctx.fillStyle = glowHex;
      ctx.fillRect(bx + 12, by - 3, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx - 2, by + 1, 2, 2);
    }
    ctx.restore();
  }

  const frame = Math.floor(timeSec * 6);

  // Monsters (32x32 HD pixel sprites + subtle in-range ring + ambush telegraph)
  for (const m of rt.monsters) {
    const mpx = m.px ?? m.x ?? 0;
    const mpy = m.py ?? m.y ?? 0;
    const mxTile = m.x ?? 0;
    const myTile = m.y ?? 0;
    if (Math.hypot(mpx - rt.player.px, mpy - rt.player.py) > 11.2) continue;
    const mx = mpx * TILE - camX;
    const my = mpy * TILE - camY;

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(
      mx + TILE / 2,
      my + TILE - 4,
      m.rank === 'boss' ? 18 : 13,
      5,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Subtle in-range ground reticle ring (replaces harsh square box)
    if (rng > 1 && isWithinCircularRange(mxTile, myTile, rt.player.x, rt.player.y, rng)) {
      const hintPulse = 0.34 + Math.sin(timeSec * 4.5 + mxTile) * 0.12;
      const hintRgb = hero.heroClass === 'ranged' ? '120,232,155' : '118,204,255';
      ctx.save();
      ctx.strokeStyle = `rgba(${hintRgb},${hintPulse.toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        mx + TILE / 2,
        my + TILE - 5,
        m.rank === 'boss' ? 20 : 15,
        6.5,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      // Tiny quiet diamond pip beneath shadow
      ctx.fillStyle = `rgba(${hintRgb},${(hintPulse + 0.14).toFixed(2)})`;
      ctx.fillRect(mx + TILE / 2 - 1.5, my + TILE + 1, 3, 3);
      ctx.restore();
    }

    // Ranged / magic monster ambush charge telegraph ring
    const charge = m.ambushCharge ?? 0;
    if (charge > 0.02) {
      ctx.save();
      const cx = mx + TILE / 2;
      const cy = my + TILE - 5;
      const rx = m.rank === 'boss' ? 22 : 17;
      ctx.strokeStyle = charge > 0.7 ? 'rgba(255,77,109,0.88)' : 'rgba(255,183,77,0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy - 16, rx * 0.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, charge));
      ctx.stroke();
      if (charge > 0.45) {
        ctx.fillStyle = charge > 0.78 ? '#ff4d6d' : '#ffd452';
        ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', cx, my - 13);
      }
      ctx.restore();
    }

    const sz = m.rank === 'boss' ? TILE + 12 : m.rank === 'miniBoss' ? TILE + 5 : TILE - 2;
    const off = (TILE - sz) / 2;
    SpriteEngine.drawFrame(
      ctx,
      m.sprite,
      m.anim || 'idle',
      frame,
      mx + off,
      my + off - 2,
      sz,
      !!m.facingLeft
    );

    // Compact level + element tag
    const elHex = ELEMENT_INFO[m.element].hex;
    ctx.fillStyle = elHex;
    ctx.fillRect(mx + TILE / 2 - 19, my - 9, 4, 4);
    ctx.fillStyle =
      m.rank === 'boss' ? '#ff5277' : m.rank === 'miniBoss' ? '#ffb74d' : '#f1eadc';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Lv${m.level}`, mx + TILE / 2 + 2, my - 3);
  }

  // Player Hero (32x32 sprite + live equipped Upper/Body/Lower armor & weapon)
  const hx = rt.player.px * TILE - camX;
  const hy = rt.player.py * TILE - camY;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(hx + TILE / 2, hy + TILE - 4, 14, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  SpriteEngine.drawFrame(
    ctx,
    hero.sprite,
    rt.player.anim,
    frame,
    hx + 1,
    hy - 2,
    TILE - 2,
    rt.player.facingLeft,
    {
      weapon: hero.weapon,
      armorUpper: hero.armorUpper,
      armorBody: hero.armorBody,
      armorLower: hero.armorLower,
    }
  );

  // Projectiles
  for (const pr of projectiles) {
    const px = (pr.x + (pr.tx - pr.x) * pr.p) * TILE - camX + TILE / 2;
    const py = (pr.y + (pr.ty - pr.y) * pr.p) * TILE - camY + TILE / 2;
    ctx.fillStyle = pr.color;
    ctx.beginPath();
    ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Compact portrait minimap
  if (showMinimap && width > 220 && height > 220) {
    const mw = 104;
    const mh = Math.round((mw * rt.h) / rt.w);
    const mx = width - mw - 10;
    const my = minimapTopOffset;
    ctx.save();
    ctx.fillStyle = 'rgba(10,9,18,0.88)';
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 1.5;
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeRect(mx, my, mw, mh);
    const sx = mw / rt.w;
    const sy = mh / rt.h;
    ctx.fillStyle = '#332e4d';
    for (let y = 0; y < rt.h; y++) {
      for (let x = 0; x < rt.w; x++) {
        if (rt.map[y][x] === 0) {
          ctx.fillRect(mx + x * sx, my + y * sy, Math.ceil(sx), Math.ceil(sy));
        }
      }
    }
    ctx.fillStyle = '#3ec6ff';
    ctx.fillRect(mx + rt.exitTile.x * sx - 1, my + rt.exitTile.y * sy - 1, 4, 4);
    for (const o of rt.interactibles) {
      if (o.kind === 'plate' && !o.active) {
        ctx.fillStyle = '#ffd452';
        ctx.fillRect(mx + o.x * sx, my + o.y * sy, 3, 3);
      } else if (o.kind === 'obelisk' && !o.solved) {
        ctx.fillStyle = '#a86bff';
        ctx.fillRect(mx + o.x * sx, my + o.y * sy, 3, 3);
      } else if (o.kind === 'chest' && !o.used) {
        ctx.fillStyle = '#ff9d3b';
        ctx.fillRect(mx + o.x * sx, my + o.y * sy, 2.5, 2.5);
      } else if (o.kind === 'shrine' && !o.used) {
        ctx.fillStyle = '#4de1ff';
        ctx.fillRect(mx + o.x * sx, my + o.y * sy, 2.5, 2.5);
      }
    }
    for (const drop of rt.floorLoots || []) {
      ctx.fillStyle = '#ffe066';
      ctx.fillRect(mx + drop.x * sx, my + drop.y * sy, 2.5, 2.5);
    }
    for (const m of rt.monsters) {
      ctx.fillStyle =
        m.rank === 'boss' ? '#ff3860' : m.rank === 'miniBoss' ? '#ffa726' : '#d65a6e';
      const s = m.rank === 'mob' ? 2 : 4;
      ctx.fillRect(mx + (m.x ?? 0) * sx, my + (m.y ?? 0) * sy, s, s);
    }
    ctx.fillStyle = '#59ff96';
    ctx.fillRect(mx + rt.player.x * sx - 1, my + rt.player.y * sy - 1, 4, 4);
    ctx.restore();
  }
}
