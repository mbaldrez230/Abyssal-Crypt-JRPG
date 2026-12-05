import { ELEMENT_INFO } from './data';
import type {
  AnimPose,
  ArmorItem,
  GameItem,
  HeroEquipmentVisual,
  WeaponItem,
} from './types';

/**
 * Native 32x32 hand-crafted procedural pixel-art sprite engine.
 * Features unmistakable silhouettes for all 3 starter heroes, 11 realm champions,
 * and 20 distinct monsters — plus live layered rendering of equipped Upper, Body,
 * and Lower armor and elemental-imbued / amplifier weapons in combat & exploration.
 */
const S = 32;
const COLS = 4;
const ROWS = 6; // idle, walk, cast, load, skill, hit
const cache: Record<string, HTMLCanvasElement> = {};
const armorCache: Record<string, HTMLCanvasElement> = {};
const itemCache: Record<string, HTMLCanvasElement> = {};
let initialized = false;

const RARITY_PAL: Record<
  string,
  { main: string; hi: string; lo: string; trim: string }
> = {
  common: { main: '#8e97a8', hi: '#cfd6e3', lo: '#525969', trim: '#b08d57' },
  uncommon: { main: '#3ca367', hi: '#7be8a4', lo: '#1f5e3b', trim: '#d4c37b' },
  rare: { main: '#3882c9', hi: '#82c5ff', lo: '#1c446e', trim: '#e2eaf5' },
  epic: { main: '#8e45c9', hi: '#d699ff', lo: '#4b1f70', trim: '#ffd452' },
  legendary: { main: '#d97b24', hi: '#ffc966', lo: '#783a0b', trim: '#fff4c2' },
};

const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** Crisp integer 32x32 pixel buffer with automatic 1px dark silhouette outline */
class PixelGrid {
  public data: (string | null)[];
  public w: number;
  public h: number;

  constructor(w = S, h = S) {
    this.w = w;
    this.h = h;
    this.data = new Array<string | null>(w * h).fill(null);
  }

  public px(x: number, y: number, col: string | null): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.data[iy * this.w + ix] = col;
  }

  public get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.data[y * this.w + x];
  }

  public rect(x: number, y: number, w: number, h: number, col: string | null): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = x0 + Math.round(w);
    const y1 = y0 + Math.round(h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.px(px, py, col);
      }
    }
  }

  public symRect(x: number, y: number, w: number, h: number, col: string | null): void {
    this.rect(x, y, w, h, col);
    this.rect(this.w - x - w, y, w, h, col);
  }

  public oval(cx: number, cy: number, rx: number, ry: number, col: string | null): void {
    if (rx <= 0 || ry <= 0) return;
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) this.px(x, y, col);
      }
    }
  }

  public line(x0: number, y0: number, x1: number, y1: number, col: string | null): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    for (let i = 0; i < 120; i++) {
      this.px(ix0, iy0, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  public toCanvas(outlineColor: string | null = '#0b0812'): HTMLCanvasElement {
    const c = makeCanvas(this.w, this.h);
    const ctx = c.getContext('2d')!;
    if (outlineColor) {
      ctx.fillStyle = outlineColor;
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          if (this.get(x, y) !== null) continue;
          if (
            this.get(x - 1, y) !== null ||
            this.get(x + 1, y) !== null ||
            this.get(x, y - 1) !== null ||
            this.get(x, y + 1) !== null
          ) {
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const col = this.get(x, y);
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  }
}

/* =========================================================
   BESPOKE 32x32 HUMANOID HERO & CHAMPION BUILDER
   Consistent torso/head/leg anchors so equipped armor aligns!
   Head center: y=5..13, Torso: y=14..22, Legs/Boots: y=23..29
   ========================================================= */
interface HeroSpec {
  skin: string;
  skinLo: string;
  eye: string;
  hair: string;
  cloak: string;
  cloakLo: string;
  tunic: string;
  tunicHi: string;
  tunicLo: string;
  boots: string;
  accent: string;
  headStyle:
    | 'knight'
    | 'hood'
    | 'wizard'
    | 'tricorn'
    | 'skullHelm'
    | 'elf'
    | 'witch'
    | 'necro'
    | 'crown'
    | 'goggles'
    | 'fin'
    | 'turban'
    | 'demon'
    | 'angel';
  wings?: 'angel' | 'demon';
  fx: string;
}

function drawHumanoidBase(spec: HeroSpec): HTMLCanvasElement {
  const g = new PixelGrid(S, S);

  // Back wings (for Angel / Demon champions)
  if (spec.wings === 'angel') {
    for (let i = 0; i < 6; i++) {
      g.line(11, 14 + Math.floor(i * 0.7), 2 + i, 6 + i * 2, i % 2 === 0 ? '#ffffff' : '#dce8ff');
      g.line(20, 14 + Math.floor(i * 0.7), 29 - i, 6 + i * 2, i % 2 === 0 ? '#ffffff' : '#dce8ff');
    }
    g.rect(3, 8, 5, 6, '#eef4ff');
    g.rect(24, 8, 5, 6, '#eef4ff');
    g.rect(4, 14, 4, 4, '#c4d8f7');
    g.rect(24, 14, 4, 4, '#c4d8f7');
  } else if (spec.wings === 'demon') {
    g.line(11, 15, 2, 7, '#4a1220');
    g.line(2, 7, 4, 17, '#4a1220');
    g.rect(4, 10, 6, 7, '#6e1d30');
    g.rect(5, 11, 4, 4, '#8f2940');
    g.line(20, 15, 29, 7, '#4a1220');
    g.line(29, 7, 27, 17, '#4a1220');
    g.rect(22, 10, 6, 7, '#6e1d30');
    g.rect(23, 11, 4, 4, '#8f2940');
  }

  // Flowing back cloak
  g.rect(9, 14, 14, 11, spec.cloakLo);
  g.rect(8, 17, 16, 8, spec.cloak);
  g.rect(9, 24, 3, 2, spec.cloakLo);
  g.rect(20, 24, 3, 2, spec.cloakLo);

  // Legs & boots (default before lower armor overlay)
  g.rect(11, 22, 4, 5, spec.tunicLo);
  g.rect(17, 22, 4, 5, spec.tunicLo);
  g.rect(10, 26, 5, 4, spec.boots);
  g.rect(17, 26, 5, 4, spec.boots);
  g.rect(10, 26, 5, 1, '#ffffff44');
  g.rect(17, 26, 5, 1, '#ffffff44');

  // Torso tunic / base armor
  g.rect(11, 14, 10, 9, spec.tunic);
  g.rect(12, 14, 6, 3, spec.tunicHi);
  g.rect(18, 15, 3, 7, spec.tunicLo);
  // Belt + buckle
  g.rect(11, 20, 10, 2, '#3d281a');
  g.rect(15, 20, 2, 2, spec.accent);

  // Shoulders & arms + hands
  g.rect(8, 14, 3, 6, spec.tunic);
  g.rect(21, 14, 3, 6, spec.tunicLo);
  g.rect(8, 14, 3, 2, spec.tunicHi);
  g.rect(21, 14, 3, 2, spec.tunic);
  g.rect(8, 20, 3, 2, spec.skin);
  g.rect(21, 20, 3, 2, spec.skin);

  // Neck
  g.rect(14, 12, 4, 2, spec.skinLo);

  // Head & expressive face (slightly facing right for RPG stance)
  g.oval(16, 9, 5, 4.6, spec.skin);
  g.rect(11, 11, 10, 2, spec.skinLo);
  g.rect(12, 6, 8, 5, spec.skin);
  // Eyes (facing right slightly: x=14 and x=18)
  g.rect(13, 9, 2, 2, spec.eye);
  g.rect(18, 9, 2, 2, spec.eye);
  g.px(13, 9, '#ffffff');
  g.px(18, 9, '#ffffff');
  // Hair sides
  g.rect(11, 6, 2, 5, spec.hair);
  g.rect(19, 6, 2, 4, spec.hair);

  // Signature headgear per hero class / champion
  switch (spec.headStyle) {
    case 'knight':
      g.oval(16, 6.5, 5.5, 3.6, '#9aa7b8');
      g.rect(11, 5, 10, 3, '#c8d4e3');
      g.rect(12, 8, 9, 1, '#262b38'); // visor brow
      // Red plume crest
      g.rect(14, 1, 4, 3, '#c93847');
      g.rect(12, 2, 3, 2, '#ff6370');
      break;
    case 'hood':
      g.oval(16, 6.5, 6, 4.2, spec.cloak);
      g.rect(10, 6, 2, 7, spec.cloakLo);
      g.rect(20, 7, 2, 5, spec.cloakLo);
      g.rect(12, 4, 8, 3, spec.tunicHi);
      g.rect(12, 12, 8, 2, spec.accent); // scarf clasp
      // Quiver arrow tips over left shoulder
      g.px(9, 10, '#f1eadc');
      g.px(10, 11, '#d9534f');
      g.px(8, 12, '#f1eadc');
      break;
    case 'wizard':
      // Wide brim + tall crooked pointed hat
      g.rect(8, 7, 16, 2, spec.cloakLo);
      g.rect(9, 6, 14, 1, spec.cloak);
      g.rect(11, 5, 10, 1, spec.accent); // gold hatband
      g.rect(12, 3, 7, 2, spec.cloak);
      g.rect(14, 1, 5, 2, spec.cloak);
      g.rect(17, 0, 3, 2, spec.tunicHi);
      g.px(15, 4, '#ffd452');
      break;
    case 'tricorn':
      g.rect(8, 6, 16, 2, '#2d3142');
      g.rect(10, 4, 12, 2, '#3f455c');
      g.rect(11, 5, 10, 1, spec.accent);
      g.rect(18, 2, 3, 3, '#e07a38'); // feather
      break;
    case 'skullHelm':
      g.oval(16, 7, 5.5, 4, '#5a6278');
      g.rect(12, 8, 8, 4, '#20222e');
      g.rect(13, 9, 2, 2, '#4de1ff');
      g.rect(18, 9, 2, 2, '#4de1ff');
      g.rect(11, 2, 2, 3, '#cfd4dc');
      g.rect(19, 2, 2, 3, '#cfd4dc');
      break;
    case 'elf':
      // Pointed ears & leaf circlet
      g.rect(9, 8, 2, 2, spec.skin);
      g.rect(21, 8, 2, 2, spec.skin);
      g.rect(11, 4, 10, 3, '#4f9e3d');
      g.rect(12, 5, 8, 1, '#ffd452');
      g.px(11, 3, '#7aff8a');
      g.px(20, 3, '#7aff8a');
      break;
    case 'witch':
      g.rect(8, 7, 16, 2, '#2b473c');
      g.rect(11, 4, 10, 3, '#3b6152');
      g.rect(13, 2, 6, 2, '#3b6152');
      g.rect(11, 6, 10, 1, '#9e5ad9');
      g.rect(9, 20, 2, 3, '#8cff52'); // bubbling vial
      break;
    case 'necro':
      g.oval(16, 7, 6, 4.2, '#2d3847');
      g.rect(12, 8, 8, 4, '#e6edea'); // pale skull mask
      g.rect(13, 9, 2, 2, '#6bffad');
      g.rect(18, 9, 2, 2, '#6bffad');
      g.px(15, 11, '#1a2029');
      g.px(17, 11, '#1a2029');
      break;
    case 'crown':
      g.rect(11, 4, 10, 3, '#ffd452');
      g.px(11, 3, '#fff2a6');
      g.px(15, 2, '#fff2a6');
      g.px(16, 2, '#fff2a6');
      g.px(20, 3, '#fff2a6');
      g.px(15, 5, '#3b82f6');
      break;
    case 'goggles':
      g.rect(11, 4, 10, 3, '#546b7d');
      g.rect(12, 6, 3, 2, '#3ec6ff');
      g.rect(17, 6, 3, 2, '#3ec6ff');
      g.rect(15, 6, 2, 1, '#d4a64a');
      break;
    case 'fin':
      g.oval(16, 6.5, 5.2, 3.2, '#247591');
      g.rect(15, 1, 2, 5, '#59f0eb');
      g.rect(14, 2, 1, 3, '#30b5c7');
      g.px(9, 8, '#59f0eb');
      g.px(22, 8, '#59f0eb');
      break;
    case 'turban':
      g.oval(16, 5.5, 6, 3.5, '#e8d7b5');
      g.rect(11, 5, 10, 2, '#c9973e');
      g.rect(15, 4, 2, 2, '#d93848');
      g.rect(11, 11, 10, 2, '#a63a3a'); // desert scarf
      break;
    case 'demon':
      g.line(12, 6, 8, 2, '#2e0d14');
      g.line(11, 5, 9, 1, '#ffd452');
      g.line(20, 6, 24, 2, '#2e0d14');
      g.line(21, 5, 23, 1, '#ffd452');
      g.rect(13, 9, 2, 2, '#ffd452');
      g.rect(18, 9, 2, 2, '#ffd452');
      break;
    case 'angel':
      // Floating golden halo
      g.rect(11, 1, 10, 1, '#ffd452');
      g.rect(12, 0, 8, 1, '#fff6bd');
      g.rect(11, 5, 10, 2, '#fff0a8');
      break;
  }

  return g.toCanvas();
}

/* =========================================================
   BESPOKE 32x32 MONSTER BUILDERS (ICONIC SILHOUETTES!)
   ========================================================= */
function drawSlime(main: string, dark: string, hi: string, eye: string): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Wide gelatinous puddle base
  g.oval(16, 25, 11.5, 3.8, dark);
  // Wobbling bouncy dome
  g.oval(16, 20, 10.5, 8.2, main);
  g.oval(16, 22, 9.8, 5.5, dark);
  g.oval(16, 19, 9.5, 6.8, main);
  // Translucent inner core & bubbles
  g.oval(16, 21, 5.5, 3.5, hi);
  g.oval(16, 20.5, 4.5, 2.5, main);
  g.rect(20, 22, 2, 2, hi);
  g.px(11, 24, hi);
  // Glossy top-left specular highlight
  g.rect(10, 14, 4, 2, '#ffffff');
  g.rect(9, 16, 2, 2, '#ffffff');
  // Expressive eyes + tiny grin
  g.rect(11, 19, 3, 4, eye);
  g.rect(18, 19, 3, 4, eye);
  g.px(11, 19, '#ffffff');
  g.px(18, 19, '#ffffff');
  g.rect(14, 23, 4, 1, eye);
  // Cute drip
  g.rect(25, 26, 2, 2, main);
  return g.toCanvas();
}

function drawGoblin(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Pointed sideways goblin ears!
  g.line(10, 10, 3, 7, '#4c943d');
  g.line(10, 11, 4, 9, '#62b350');
  g.line(9, 12, 6, 10, '#3a752e');
  g.line(21, 10, 28, 7, '#4c943d');
  g.line(21, 11, 27, 9, '#62b350');
  g.line(22, 12, 25, 10, '#3a752e');
  // Legs & bare/wrapped feet
  g.rect(11, 22, 3, 6, '#4c943d');
  g.rect(18, 22, 3, 6, '#4c943d');
  g.rect(10, 27, 4, 2, '#5c3d24');
  g.rect(18, 27, 4, 2, '#5c3d24');
  // Hunched body & ragged leather loincloth
  g.oval(16, 18, 5.5, 4.8, '#62b350');
  g.rect(11, 17, 10, 6, '#7a5434');
  g.rect(12, 18, 8, 2, '#9e7248');
  g.rect(11, 21, 10, 2, '#4a311c');
  // Arms & jagged dagger
  g.rect(8, 16, 3, 5, '#55a144');
  g.rect(21, 16, 3, 5, '#55a144');
  g.line(6, 19, 3, 12, '#cfd6e3'); // rusty blade in hand
  g.rect(5, 19, 3, 2, '#5e3c20');
  // Big mischievous head
  g.oval(16, 11, 6, 5, '#62b350');
  g.oval(15, 9, 4, 2.5, '#82cf6b');
  // Angry glowing red eyes
  g.rect(12, 10, 3, 2, '#ff3b30');
  g.rect(17, 10, 3, 2, '#ff3b30');
  g.px(12, 10, '#ffd452');
  g.px(17, 10, '#ffd452');
  // Pointy nose & toothy grin
  g.rect(15, 11, 2, 2, '#438535');
  g.rect(12, 14, 8, 1, '#1d2b16');
  g.px(13, 14, '#f5f2e6');
  g.px(15, 14, '#f5f2e6');
  g.px(18, 14, '#f5f2e6');
  return g.toCanvas();
}

function drawBandit(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Rogue dark cloak
  g.rect(9, 14, 14, 12, '#2a2233');
  g.rect(11, 22, 4, 5, '#3b3347');
  g.rect(17, 22, 4, 5, '#3b3347');
  g.rect(10, 26, 5, 3, '#1d1821');
  g.rect(17, 26, 5, 3, '#1d1821');
  // Leather vest & crossed bandolier
  g.rect(11, 14, 10, 8, '#4e4259');
  g.line(11, 14, 20, 21, '#8c6239');
  g.line(20, 14, 11, 21, '#8c6239');
  g.rect(15, 17, 2, 2, '#d4a64a');
  // Arms & twin curved daggers
  g.rect(8, 15, 3, 5, '#3d3347');
  g.rect(21, 15, 3, 5, '#3d3347');
  g.line(7, 19, 3, 14, '#d9e0eb');
  g.line(24, 19, 28, 14, '#d9e0eb');
  // Hood + eyes + crimson bandana mask
  g.oval(16, 8, 5.5, 4.8, '#362e42');
  g.rect(12, 7, 8, 3, '#e8bfa0');
  g.rect(13, 8, 2, 1, '#14121c');
  g.rect(17, 8, 2, 1, '#14121c');
  g.rect(11, 10, 10, 3, '#a8293a'); // red bandit mask
  g.rect(12, 10, 8, 1, '#d94558');
  g.rect(21, 11, 3, 2, '#a8293a'); // fluttering knot
  return g.toCanvas();
}

function drawSkeleton(isMummy = false): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  const bone = isMummy ? '#d9c08c' : '#ece9dc';
  const boneLo = isMummy ? '#9e8452' : '#b8b3a4';
  const dark = isMummy ? '#362912' : '#181421';

  // Bony legs / wrapped mummy legs
  g.rect(12, 22, 2, 6, bone);
  g.rect(18, 22, 2, 6, bone);
  g.rect(11, 27, 4, 2, boneLo);
  g.rect(17, 27, 4, 2, boneLo);

  if (isMummy) {
    // Bandage-wrapped torso + trailing cloth strips
    g.rect(11, 13, 10, 10, bone);
    for (let y = 14; y < 22; y += 2) {
      g.rect(11, y, 10, 1, boneLo);
    }
    g.rect(7, 15, 4, 3, bone); // outstretched zombie arms
    g.rect(5, 16, 3, 2, boneLo);
    g.rect(21, 15, 4, 3, bone);
    g.line(7, 18, 6, 24, bone); // dangling bandage
    g.line(23, 18, 24, 23, boneLo);
    g.rect(12, 22, 3, 6, bone);
    g.rect(17, 22, 3, 6, bone);
    g.px(12, 24, boneLo);
    g.px(18, 25, boneLo);
    // Bandaged head with glowing amber eyes
    g.oval(16, 8, 5, 4.8, bone);
    g.rect(11, 6, 10, 1, boneLo);
    g.rect(11, 10, 10, 1, boneLo);
    g.rect(12, 7, 8, 3, dark);
    g.rect(13, 8, 2, 1, '#ffd452');
    g.rect(17, 8, 2, 1, '#ffd452');
  } else {
    // Pelvis
    g.rect(12, 20, 8, 2, bone);
    g.rect(14, 21, 4, 1, boneLo);
    // Spine & curved anatomical ribcage!
    g.rect(15, 13, 2, 8, boneLo);
    for (let ry = 14; ry <= 18; ry += 2) {
      g.rect(11, ry, 10, 1, bone);
      g.px(11, ry + 1, boneLo);
      g.px(20, ry + 1, boneLo);
    }
    // Bony arms + rusty sword
    g.line(11, 14, 8, 20, bone);
    g.line(20, 14, 23, 20, bone);
    g.line(7, 20, 4, 11, '#b8c4d4');
    g.rect(5, 19, 4, 1, '#a67c37');
    // Anatomical skull with cheekbones, hollow eyes, nose & teeth
    g.oval(16, 7.5, 5, 4.2, bone);
    g.rect(13, 10, 6, 3, bone);
    g.rect(12, 7, 3, 2, dark);
    g.rect(17, 7, 3, 2, dark);
    g.px(13, 7, '#ff5c70'); // faint red pinpoint glow
    g.px(18, 7, '#ff5c70');
    g.px(15, 9, dark);
    g.px(16, 9, dark);
    g.px(14, 12, dark);
    g.px(16, 12, dark);
    g.px(18, 12, dark);
  }
  return g.toCanvas();
}

function drawWisp(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Flickering ethereal flame wisps rising above
  g.line(16, 3, 14, 8, '#3ec6ff');
  g.line(16, 4, 18, 9, '#8ae8ff');
  g.px(16, 2, '#ffffff');
  // Floating teardrop spirit body
  g.oval(16, 14, 7.5, 7, '#1d8ec9');
  g.oval(16, 13.5, 6, 5.5, '#4fd6ff');
  g.oval(16, 13, 3.8, 3.6, '#d9faff');
  // Ghostly trailing tail
  g.rect(13, 20, 6, 3, '#3ec6ff');
  g.rect(14, 23, 4, 2, '#1d8ec9');
  g.px(15, 26, '#3ec6ff');
  // Orbiting mini sparks
  g.rect(6, 12, 2, 2, '#99f0ff');
  g.rect(24, 16, 2, 2, '#99f0ff');
  g.px(9, 21, '#4fd6ff');
  // Haunting eyes
  g.rect(13, 12, 2, 3, '#0a2236');
  g.rect(17, 12, 2, 3, '#0a2236');
  g.px(13, 12, '#ffffff');
  g.px(17, 12, '#ffffff');
  return g.toCanvas();
}

function drawImp(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Jagged red/purple bat wings
  g.line(12, 15, 3, 8, '#6e1414');
  g.line(3, 8, 5, 17, '#6e1414');
  g.rect(5, 11, 6, 6, '#9c2020');
  g.line(20, 15, 28, 8, '#6e1414');
  g.line(28, 8, 26, 17, '#6e1414');
  g.rect(21, 11, 6, 6, '#9c2020');
  // Arrow-tipped devil tail
  g.line(18, 22, 25, 25, '#a8221e');
  g.line(25, 25, 27, 21, '#a8221e');
  g.rect(26, 19, 3, 2, '#ff6338');
  // Compact fiery body
  g.oval(16, 18, 4.5, 4.5, '#d93829');
  g.oval(16, 18, 2.5, 2.8, '#ff7847');
  g.rect(12, 22, 2, 4, '#a8221e');
  g.rect(18, 22, 2, 4, '#a8221e');
  // Horned mischievous head
  g.oval(16, 11, 5, 4.2, '#e8432e');
  g.line(12, 7, 9, 3, '#ffd452');
  g.line(20, 7, 23, 3, '#ffd452');
  g.rect(10, 10, 2, 2, '#d93829');
  g.rect(20, 10, 2, 2, '#d93829');
  g.rect(13, 10, 2, 2, '#ffd452');
  g.rect(17, 10, 2, 2, '#ffd452');
  g.rect(14, 13, 4, 1, '#260806');
  return g.toCanvas();
}

function drawVoid(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Eldritch swirling outer ring & tendrils
  g.line(6, 8, 25, 23, '#521b8a');
  g.line(25, 8, 6, 23, '#521b8a');
  g.oval(16, 15, 9.5, 9.5, '#2b0d4d');
  g.oval(16, 15, 7.5, 7.5, '#6b22b8');
  g.oval(16, 15, 5.8, 5.8, '#160629');
  // Giant glowing abyssal eye in center!
  g.oval(16, 15, 5, 3, '#f3d4ff');
  g.oval(16, 15, 2.2, 2.8, '#a83bff');
  g.rect(15, 13, 2, 4, '#0c0314');
  g.px(14, 14, '#ffffff');
  // Floating orbiting rune shards
  g.rect(4, 14, 2, 3, '#d08aff');
  g.rect(26, 13, 2, 3, '#d08aff');
  g.rect(15, 3, 2, 2, '#ffd452');
  g.rect(15, 26, 2, 3, '#9b47ff');
  return g.toCanvas();
}

function drawOrc(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Thick brute legs
  g.rect(9, 22, 5, 7, '#3d6e31');
  g.rect(18, 22, 5, 7, '#3d6e31');
  g.rect(8, 26, 6, 3, '#3b2618');
  g.rect(18, 26, 6, 3, '#3b2618');
  // Hulking muscular torso + leather harness
  g.oval(16, 17, 8.5, 6.8, '#4e8a3e');
  g.rect(10, 13, 12, 5, '#67ab54');
  g.line(9, 12, 22, 21, '#5c3c22');
  g.rect(9, 20, 14, 3, '#4a311c');
  g.rect(14, 20, 4, 3, '#a6adb8'); // iron skull buckle
  // Spiked iron shoulder pauldron!
  g.oval(8, 13, 4, 3.2, '#5a6170');
  g.px(6, 9, '#d6dce6');
  g.px(9, 9, '#d6dce6');
  // Thick fists
  g.rect(5, 16, 4, 7, '#457d36');
  g.rect(23, 15, 4, 7, '#457d36');
  // Broad jawed head + HUGE underbite tusks
  g.oval(16, 9, 5.5, 4.5, '#4e8a3e');
  g.rect(11, 10, 10, 4, '#3f7331');
  g.rect(12, 8, 3, 2, '#ff453a');
  g.rect(17, 8, 3, 2, '#ff453a');
  g.rect(12, 12, 8, 1, '#1d2616');
  // Underbite tusks pointing UP!
  g.rect(12, 10, 2, 3, '#f5efe0');
  g.rect(18, 10, 2, 3, '#f5efe0');
  return g.toCanvas();
}

function drawSeaBeast(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Sweeping dorsal crest & tail fin
  g.line(16, 2, 16, 11, '#52f0e8');
  g.line(14, 4, 14, 10, '#27a3ad');
  g.line(18, 4, 18, 10, '#27a3ad');
  g.line(21, 22, 28, 25, '#1d6c82');
  g.rect(26, 22, 4, 5, '#4fd6cf');
  // Scaled muscular torso & pale belly
  g.oval(16, 18, 7.5, 6.5, '#206b80');
  g.oval(16, 19, 4.5, 5, '#8ee6eb');
  for (let y = 16; y <= 22; y += 2) g.rect(13, y, 6, 1, '#4db8c4');
  // Legs & webbed feet
  g.rect(10, 23, 4, 5, '#1b5a6e');
  g.rect(18, 23, 4, 5, '#1b5a6e');
  g.rect(8, 27, 6, 2, '#4fd6cf');
  g.rect(18, 27, 6, 2, '#4fd6cf');
  // Finned clawed arms
  g.rect(6, 15, 4, 6, '#23788f');
  g.rect(22, 15, 4, 6, '#23788f');
  g.px(5, 19, '#e6ffff');
  g.px(26, 19, '#e6ffff');
  // Reptilian abyssal head + glowing yellow eyes + gills
  g.oval(16, 10, 6.2, 4.5, '#2a879e');
  g.rect(9, 10, 2, 2, '#52f0e8'); // gill fins
  g.rect(21, 10, 2, 2, '#52f0e8');
  g.rect(12, 9, 3, 2, '#ffef6b');
  g.rect(17, 9, 3, 2, '#ffef6b');
  g.px(13, 9, '#0e242b');
  g.px(18, 9, '#0e242b');
  g.rect(12, 12, 8, 1, '#c9fbff');
  return g.toCanvas();
}

function drawTreant(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Spreading wooden root feet
  g.rect(8, 25, 6, 4, '#47321f');
  g.rect(18, 25, 6, 4, '#47321f');
  g.rect(13, 26, 6, 3, '#3b2817');
  // Thick gnarled tree trunk
  g.rect(10, 12, 12, 15, '#61442a');
  g.rect(12, 13, 3, 13, '#7a5738');
  g.rect(18, 13, 3, 13, '#47311d');
  // Branching wooden arms with leaves
  g.line(10, 17, 4, 13, '#573c24');
  g.line(4, 13, 3, 19, '#47311d');
  g.line(21, 17, 27, 13, '#573c24');
  g.line(27, 13, 28, 19, '#47311d');
  g.oval(4, 12, 3, 2.5, '#3b8c3e');
  g.oval(27, 12, 3, 2.5, '#3b8c3e');
  // Lush layered leafy canopy crown!
  g.oval(16, 7.5, 10.5, 5.5, '#2b6b2f');
  g.oval(11, 7, 5.5, 4, '#3e9141');
  g.oval(20, 7, 5.5, 4, '#368039');
  g.oval(16, 5, 6, 3.8, '#58b856');
  g.px(13, 4, '#92e87d');
  g.px(19, 5, '#92e87d');
  // Glowing emerald spirit eyes & hollow mouth in bark
  g.rect(12, 15, 3, 2, '#70ff66');
  g.rect(17, 15, 3, 2, '#70ff66');
  g.oval(16, 20, 2.5, 1.8, '#26180c');
  return g.toCanvas();
}

function drawGolem(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Massive pillar legs
  g.rect(8, 22, 6, 7, '#646b7d');
  g.rect(18, 22, 6, 7, '#515766');
  // Huge stacked boulder torso
  g.rect(7, 10, 18, 13, '#7c8599');
  g.rect(8, 10, 10, 4, '#a2abbf');
  g.rect(20, 11, 5, 12, '#545b6b');
  // Thick hanging boulder fists
  g.rect(2, 13, 5, 12, '#6c7487');
  g.rect(2, 13, 3, 4, '#969fb3');
  g.rect(25, 13, 5, 12, '#596070');
  // Carved cracks
  g.line(10, 12, 13, 18, '#363b47');
  g.line(21, 14, 19, 21, '#363b47');
  // Glowing amber/emerald rune core in chest
  g.oval(16, 16, 3, 3, '#ffd452');
  g.rect(15, 15, 2, 2, '#ffffff');
  // Recessed monolithic stone head
  g.rect(11, 4, 10, 6, '#8b94a8');
  g.rect(12, 4, 6, 2, '#b5bfd4');
  g.rect(13, 7, 2, 2, '#ffd452');
  g.rect(17, 7, 2, 2, '#ffd452');
  return g.toCanvas();
}

function drawGargoyle(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Tall jagged stone wings
  g.line(12, 14, 2, 4, '#4e5566');
  g.line(2, 4, 3, 18, '#4e5566');
  g.rect(4, 8, 7, 9, '#6e768c');
  g.line(20, 14, 29, 4, '#4e5566');
  g.line(29, 4, 28, 18, '#4e5566');
  g.rect(21, 8, 7, 9, '#5a6173');
  // Crouched stone torso & clawed legs
  g.oval(16, 17, 5.8, 5.5, '#7e869c');
  g.rect(10, 22, 4, 6, '#5c6375');
  g.rect(18, 22, 4, 6, '#5c6375');
  g.rect(9, 27, 5, 2, '#434857');
  g.rect(18, 27, 5, 2, '#434857');
  // Horned stone head + ember eyes
  g.oval(16, 10, 4.8, 4.2, '#8e97ad');
  g.line(12, 6, 9, 2, '#a7b0c7');
  g.line(20, 6, 23, 2, '#a7b0c7');
  g.rect(13, 9, 2, 2, '#ff6947');
  g.rect(17, 9, 2, 2, '#ff6947');
  g.rect(14, 12, 4, 1, '#2c303b');
  return g.toCanvas();
}

function drawBot(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Antenna with glowing tip
  g.rect(15, 1, 2, 4, '#7a8f9e');
  g.rect(15, 0, 2, 2, '#ff5c5c');
  // Steel dome head with wide cyan visor screen
  g.oval(16, 8, 6, 4.5, '#8da4b8');
  g.rect(12, 5, 6, 2, '#c5d7e6');
  g.rect(11, 7, 10, 3, '#102433');
  g.rect(12, 8, 8, 1, '#3ec6ff');
  g.px(14, 8, '#ffffff');
  // Riveted chassis + glowing cyan reactor core
  g.rect(9, 13, 14, 10, '#62798c');
  g.rect(10, 14, 12, 8, '#7c94a8');
  g.px(10, 14, '#d4e2ed');
  g.px(21, 14, '#d4e2ed');
  g.px(10, 21, '#3b4a57');
  g.px(21, 21, '#3b4a57');
  g.oval(16, 18, 3, 3, '#112a3b');
  g.oval(16, 18, 2, 2, '#3ec6ff');
  g.px(15, 17, '#ffffff');
  // Piston arms & claw pincers
  g.rect(5, 14, 4, 7, '#516575');
  g.rect(4, 21, 5, 2, '#d4a64a');
  g.rect(23, 14, 4, 7, '#516575');
  g.rect(23, 21, 5, 2, '#d4a64a');
  // Heavy treaded feet
  g.rect(10, 23, 4, 4, '#445563');
  g.rect(18, 23, 4, 4, '#445563');
  g.rect(9, 27, 6, 2, '#2d3945');
  g.rect(17, 27, 6, 2, '#2d3945');
  return g.toCanvas();
}

function drawWraith(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Spectral reaper scythe behind/side
  g.line(25, 6, 22, 26, '#5c4938');
  g.line(25, 6, 16, 4, '#b8e8ff');
  g.line(24, 7, 18, 6, '#62c4f0');
  // Floating tattered phantom cloak (no solid feet!)
  g.oval(15, 16, 7, 8, '#3f2c66');
  g.rect(8, 16, 14, 9, '#563c8a');
  g.rect(10, 15, 6, 8, '#6e4eb0');
  // Wispy ragged bottom edge
  g.rect(8, 24, 2, 4, '#3f2c66');
  g.rect(12, 25, 3, 4, '#563c8a');
  g.rect(17, 24, 2, 5, '#3f2c66');
  g.rect(20, 24, 2, 3, '#563c8a');
  // Deep shadowed reaper hood & glowing eyes
  g.oval(15, 8.5, 5.5, 4.8, '#4a3375');
  g.px(15, 3, '#6e4eb0');
  g.oval(15, 9, 3.6, 3.2, '#0d071a');
  g.rect(13, 8, 2, 2, '#4de1ff');
  g.rect(16, 8, 2, 2, '#4de1ff');
  return g.toCanvas();
}

function drawLich(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Royal tattered sorcerer robes + purple stole
  g.rect(8, 13, 16, 15, '#1d4d54');
  g.rect(10, 14, 12, 13, '#2f6e78');
  g.rect(14, 14, 4, 14, '#6d39ab');
  g.rect(15, 15, 2, 12, '#ffd452'); // gold embroidery
  // High collared mantle
  g.line(9, 13, 6, 7, '#5d348f');
  g.line(22, 13, 25, 7, '#5d348f');
  g.rect(7, 10, 3, 4, '#6d39ab');
  g.rect(22, 10, 3, 4, '#6d39ab');
  // Floating glowing skull + golden crown
  g.oval(16, 9, 4.6, 4.2, '#e1f2ed');
  g.rect(13, 8, 2, 2, '#0b1b21');
  g.rect(17, 8, 2, 2, '#0b1b21');
  g.px(13, 8, '#75ff9e');
  g.px(17, 8, '#75ff9e');
  g.rect(14, 11, 4, 1, '#0b1b21');
  // Crown spikes
  g.rect(11, 4, 10, 2, '#ffd452');
  g.px(12, 2, '#fff099');
  g.px(16, 1, '#fff099');
  g.px(20, 2, '#fff099');
  g.px(16, 4, '#75ff9e');
  // Orbiting soul flame in hand
  g.oval(6, 18, 2.2, 2.6, '#75ff9e');
  g.px(6, 17, '#ffffff');
  return g.toCanvas();
}

function drawDreadKnight(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Billowing crimson cape
  g.rect(7, 13, 18, 14, '#6e1d2b');
  g.rect(6, 20, 20, 6, '#8f2436');
  // Armored dark plate legs
  g.rect(10, 22, 4, 7, '#3c4252');
  g.rect(18, 22, 4, 7, '#2d313d');
  g.rect(9, 27, 5, 2, '#1f222b');
  g.rect(18, 27, 5, 2, '#1f222b');
  // Heavy spiked pauldrons & breastplate
  g.rect(10, 12, 12, 10, '#4f566b');
  g.rect(11, 13, 6, 4, '#737c96');
  g.rect(15, 14, 2, 6, '#ffd452');
  g.oval(8, 13, 3.6, 3, '#3c4252');
  g.oval(24, 13, 3.6, 3, '#3c4252');
  g.px(5, 10, '#cfd4dc');
  g.px(26, 10, '#cfd4dc');
  // Greatblade held at side
  g.rect(3, 6, 3, 16, '#cfd6e3');
  g.rect(2, 20, 5, 2, '#d4a64a');
  // Horned dark greathelm + crimson visor glow
  g.rect(11, 5, 10, 7, '#4f566b');
  g.rect(12, 5, 5, 2, '#7d87a3');
  g.rect(12, 8, 8, 2, '#111217');
  g.rect(13, 8, 6, 1, '#ff3352');
  g.line(11, 6, 7, 1, '#cfd6e3');
  g.line(20, 6, 24, 1, '#cfd6e3');
  return g.toCanvas();
}

function drawSeraph(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Four majestic feathered golden-white wings!
  for (let i = 0; i < 6; i++) {
    g.line(12, 13 + i, 1 + i, 4 + i * 2, i % 2 === 0 ? '#ffffff' : '#dceaff');
    g.line(20, 13 + i, 30 - i, 4 + i * 2, i % 2 === 0 ? '#ffffff' : '#dceaff');
  }
  g.rect(2, 7, 7, 7, '#f2f7ff');
  g.rect(23, 7, 7, 7, '#f2f7ff');
  g.rect(5, 18, 5, 5, '#ffd452');
  g.rect(22, 18, 5, 5, '#ffd452');
  // Radiant white/gold armored robe
  g.rect(11, 13, 10, 15, '#e6ecfa');
  g.rect(12, 14, 5, 13, '#ffffff');
  g.rect(14, 13, 4, 14, '#ffd452');
  g.rect(15, 15, 2, 2, '#3ec6ff');
  // Halo + serene face
  g.rect(10, 1, 12, 1, '#ffd452');
  g.rect(12, 0, 8, 1, '#fff9c4');
  g.oval(16, 8.5, 4.5, 4, '#fff0d6');
  g.rect(11, 5, 10, 2, '#ffd452');
  g.rect(13, 8, 2, 2, '#ff4d79');
  g.rect(17, 8, 2, 2, '#ff4d79');
  return g.toCanvas();
}

function drawAbyssalBoss(): HTMLCanvasElement {
  const g = new PixelGrid(S, S);
  // Massive spread dragon/demon wings!
  g.line(12, 14, 1, 3, '#3b154d');
  g.line(1, 3, 2, 20, '#3b154d');
  g.line(1, 3, 11, 10, '#6e288a');
  g.rect(3, 8, 8, 11, '#541d6e');
  g.line(20, 14, 30, 3, '#3b154d');
  g.line(30, 3, 29, 20, '#3b154d');
  g.line(30, 3, 21, 10, '#6e288a');
  g.rect(21, 8, 8, 11, '#541d6e');
  // Towering crimson-armored overlord torso
  g.rect(9, 11, 14, 12, '#691529');
  g.rect(10, 12, 7, 5, '#99223d');
  g.rect(11, 22, 4, 7, '#45101d');
  g.rect(17, 22, 4, 7, '#45101d');
  g.rect(9, 27, 6, 3, '#1f080e');
  g.rect(17, 27, 6, 3, '#1f080e');
  // Glowing golden furnace core on chest
  g.oval(16, 16, 3.2, 3, '#ff6b35');
  g.rect(15, 15, 2, 2, '#ffd452');
  // Spiked crown & huge curved horns
  g.oval(16, 8, 5, 4, '#8f1f34');
  g.line(11, 6, 6, 1, '#ffd452');
  g.line(12, 5, 8, 0, '#fff2a6');
  g.line(20, 6, 25, 1, '#ffd452');
  g.line(19, 5, 23, 0, '#fff2a6');
  g.rect(13, 3, 6, 2, '#ffd452');
  g.px(16, 2, '#ffffff');
  // Blazing eyes & maw
  g.rect(12, 7, 3, 2, '#ffd452');
  g.rect(17, 7, 3, 2, '#ffd452');
  g.rect(13, 10, 6, 1, '#ff9d3b');
  return g.toCanvas();
}

const HERO_SPECS: Record<string, HeroSpec> = {
  hero_melee: {
    skin: '#f5cfa8',
    skinLo: '#d4a67d',
    eye: '#1c2030',
    hair: '#4a3525',
    cloak: '#a8333f',
    cloakLo: '#6e1e28',
    tunic: '#5c6980',
    tunicHi: '#8a99b3',
    tunicLo: '#3a4254',
    boots: '#3b2d26',
    accent: '#ffd452',
    headStyle: 'knight',
    fx: '#d6ecff',
  },
  hero_ranged: {
    skin: '#f2c8a0',
    skinLo: '#cf9f74',
    eye: '#1c2420',
    hair: '#5c3c24',
    cloak: '#2f7046',
    cloakLo: '#1d4a2d',
    tunic: '#499e63',
    tunicHi: '#74c98d',
    tunicLo: '#2f6640',
    boots: '#4d3320',
    accent: '#d4a64a',
    headStyle: 'hood',
    fx: '#a6ff9e',
  },
  hero_magic: {
    skin: '#f2cba7',
    skinLo: '#cfa27a',
    eye: '#1a2547',
    hair: '#cfd6e3',
    cloak: '#3a52b8',
    cloakLo: '#233275',
    tunic: '#6240ba',
    tunicHi: '#8e6ce6',
    tunicLo: '#3e2678',
    boots: '#2a2240',
    accent: '#ffd452',
    headStyle: 'wizard',
    fx: '#7be3ff',
  },
  hero_city: {
    skin: '#f2c8a0',
    skinLo: '#cf9f74',
    eye: '#1c1d2b',
    hair: '#3a2c24',
    cloak: '#b86d28',
    cloakLo: '#754215',
    tunic: '#464f69',
    tunicHi: '#6b7799',
    tunicLo: '#2c3245',
    boots: '#2a201b',
    accent: '#ffd452',
    headStyle: 'tricorn',
    fx: '#ffd452',
  },
  hero_crypt: {
    skin: '#d4d8e0',
    skinLo: '#a1a7b5',
    eye: '#4de1ff',
    hair: '#2b2d3b',
    cloak: '#5d348f',
    cloakLo: '#381e59',
    tunic: '#464d66',
    tunicHi: '#6d7799',
    tunicLo: '#292d3d',
    boots: '#1f202b',
    accent: '#4de1ff',
    headStyle: 'skullHelm',
    fx: '#99d6ff',
  },
  hero_forest: {
    skin: '#f5cfa8',
    skinLo: '#d4a67d',
    eye: '#1f4726',
    hair: '#e6c97a',
    cloak: '#276b37',
    cloakLo: '#174522',
    tunic: '#54ab46',
    tunicHi: '#82d672',
    tunicLo: '#326e28',
    boots: '#4f3622',
    accent: '#ffd452',
    headStyle: 'elf',
    fx: '#7aff8a',
  },
  hero_swamp: {
    skin: '#cbe3c1',
    skinLo: '#99b88d',
    eye: '#1d3326',
    hair: '#382a4a',
    cloak: '#723fa1',
    cloakLo: '#472569',
    tunic: '#355c4d',
    tunicHi: '#538773',
    tunicLo: '#203b31',
    boots: '#22302a',
    accent: '#a5ff70',
    headStyle: 'witch',
    fx: '#a5ff70',
  },
  hero_cem: {
    skin: '#d8ebe4',
    skinLo: '#a3bdb3',
    eye: '#70ffad',
    hair: '#232c38',
    cloak: '#3c4a5e',
    cloakLo: '#232c38',
    tunic: '#523482',
    tunicHi: '#7b54ba',
    tunicLo: '#311e52',
    boots: '#181e26',
    accent: '#70ffad',
    headStyle: 'necro',
    fx: '#70ffad',
  },
  hero_castle: {
    skin: '#f5cfa8',
    skinLo: '#d4a67d',
    eye: '#1c2b4a',
    hair: '#d4a64a',
    cloak: '#2b5bb5',
    cloakLo: '#193875',
    tunic: '#c8d4e8',
    tunicHi: '#f0f5ff',
    tunicLo: '#8596b3',
    boots: '#5e4729',
    accent: '#ffd452',
    headStyle: 'crown',
    fx: '#ffe680',
  },
  hero_lab: {
    skin: '#f2cba7',
    skinLo: '#cfa27a',
    eye: '#2de0ff',
    hair: '#694024',
    cloak: '#d96432',
    cloakLo: '#8f3b18',
    tunic: '#4a6073',
    tunicHi: '#7492ab',
    tunicLo: '#2d3c4a',
    boots: '#262d36',
    accent: '#ffd452',
    headStyle: 'goggles',
    fx: '#5ce6ff',
  },
  hero_sea: {
    skin: '#9ee6f0',
    skinLo: '#64b8c7',
    eye: '#0c2a38',
    hair: '#1f6482',
    cloak: '#39c2c9',
    cloakLo: '#1e7885',
    tunic: '#236685',
    tunicHi: '#489ec4',
    tunicLo: '#144157',
    boots: '#163a4d',
    accent: '#ffd452',
    headStyle: 'fin',
    fx: '#75f6ff',
  },
  hero_ruins: {
    skin: '#e0b489',
    skinLo: '#b5875c',
    eye: '#1e1810',
    hair: '#2b2016',
    cloak: '#a63a3a',
    cloakLo: '#6b2020',
    tunic: '#b88f46',
    tunicHi: '#e0bc72',
    tunicLo: '#785a26',
    boots: '#4a361a',
    accent: '#ffd452',
    headStyle: 'turban',
    fx: '#ffcf6b',
  },
  hero_hell: {
    skin: '#e89b8e',
    skinLo: '#b56c60',
    eye: '#ffd452',
    hair: '#240c11',
    cloak: '#a8283b',
    cloakLo: '#61131f',
    tunic: '#4a1822',
    tunicHi: '#78293a',
    tunicLo: '#290b12',
    boots: '#240c11',
    accent: '#ff6b35',
    headStyle: 'demon',
    wings: 'demon',
    fx: '#ff6b35',
  },
  hero_heaven: {
    skin: '#f7dec8',
    skinLo: '#d9b89c',
    eye: '#47a8ff',
    hair: '#fff0a8',
    cloak: '#8ad8ff',
    cloakLo: '#4fa3d9',
    tunic: '#e6ecf7',
    tunicHi: '#ffffff',
    tunicLo: '#b0bed9',
    boots: '#b89d58',
    accent: '#ffd452',
    headStyle: 'angel',
    wings: 'angel',
    fx: '#fff6b8',
  },
};

function compileSheet(base: HTMLCanvasElement, fx = '#d8e3f0', isFloating = false): HTMLCanvasElement {
  const sh = makeCanvas(S * COLS, S * ROWS);
  const ctx = sh.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const paintFrame = (col: number, row: number, dx: number, dy: number, pose: AnimPose, fi: number) => {
    const t = makeCanvas(S, S);
    const tx = t.getContext('2d')!;
    tx.imageSmoothingEnabled = false;
    tx.drawImage(base, dx, dy);

    if (pose === 'walk' && !isFloating) {
      // Subtle stride shift on lower legs (y >= 25)
      const leftLift = fi % 2 === 0 ? -1 : 1;
      const rightLift = fi % 2 === 0 ? 1 : -1;
      tx.clearRect(8, 25, 8, 7);
      tx.clearRect(16, 25, 8, 7);
      tx.drawImage(base, 8, 25, 8, 7, 8 + dx, 25 + dy + leftLift, 8, 7);
      tx.drawImage(base, 16, 25, 8, 7, 16 + dx, 25 + dy + rightLift, 8, 7);
    } else if (pose === 'cast') {
      const pulse = fi % 2;
      tx.fillStyle = fx;
      tx.fillRect(4 + pulse, 11 - fi * 2, 2, 2);
      tx.fillRect(26 - pulse, 13 - fi * 2, 2, 2);
      tx.fillStyle = '#ffffff';
      tx.fillRect(22, 16 - pulse, 3, 3);
    } else if (pose === 'load') {
      if (fi >= 1) {
        tx.fillStyle = '#ffd452';
        tx.fillRect(23, 16, 2, 2);
        if (fi >= 2) {
          tx.fillStyle = '#ffffff';
          tx.fillRect(21, 17, 6, 1);
          tx.fillRect(24, 14, 1, 6);
        }
      }
    } else if (pose === 'skill') {
      tx.fillStyle = fx;
      tx.globalAlpha = 0.7;
      tx.fillRect(26, 8 + fi * 2, 2, 10);
      tx.globalAlpha = 1;
    } else if (pose === 'hit') {
      tx.globalCompositeOperation = 'source-atop';
      tx.fillStyle = fi % 2 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(255,80,95,0.55)';
      tx.fillRect(0, 0, S, S);
    }

    ctx.drawImage(t, col * S, row * S);
  };

  // Row 0: idle
  const idleY = isFloating ? [-2, -1, 0, -1] : [0, -1, 0, 0];
  for (let i = 0; i < 4; i++) paintFrame(i, 0, 0, idleY[i], 'idle', i);
  // Row 1: walk
  for (let i = 0; i < 4; i++) paintFrame(i, 1, 0, i % 2 === 0 ? 0 : -1, 'walk', i);
  // Row 2: cast
  for (let i = 0; i < 4; i++) paintFrame(i, 2, 0, i % 2 === 0 ? -1 : -2, 'cast', i);
  // Row 3: load
  for (let i = 0; i < 4; i++) paintFrame(i, 3, i >= 2 ? -1 : 0, 1, 'load', i);
  // Row 4: skill
  for (let i = 0; i < 4; i++) paintFrame(i, 4, i === 1 || i === 2 ? 2 : 0, 0, 'skill', i);
  // Row 5: hit
  for (let i = 0; i < 3; i++) paintFrame(i, 5, i === 1 ? -2 : -1, 0, 'hit', i);

  return sh;
}

function ensureInit(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  Object.entries(HERO_SPECS).forEach(([k, spec]) => {
    cache[k] = compileSheet(drawHumanoidBase(spec), spec.fx, k === 'hero_heaven');
  });

  cache.slime = compileSheet(drawSlime('#47db87', '#1f8a4d', '#99ffcb', '#0e2919'), '#6bffb0');
  cache.bog_slime = compileSheet(drawSlime('#88bd3c', '#456b17', '#c8ff75', '#1b290a'), '#b7ff59');
  cache.goblin = compileSheet(drawGoblin(), '#ffb870');
  cache.bandit = compileSheet(drawBandit(), '#cfd4dc');
  cache.skeleton = compileSheet(drawSkeleton(false), '#e8e5d8');
  cache.mummy = compileSheet(drawSkeleton(true), '#ffd270');
  cache.wisp = compileSheet(drawWisp(), '#7ee6ff', true);
  cache.imp = compileSheet(drawImp(), '#ff8247', true);
  cache.void = compileSheet(drawVoid(), '#d08aff', true);
  cache.orc = compileSheet(drawOrc(), '#ff7b52');
  cache.sea_beast = compileSheet(drawSeaBeast(), '#4fd6cf');
  cache.treant = compileSheet(drawTreant(), '#70ff66');
  cache.golem = compileSheet(drawGolem(), '#ffd452');
  cache.gargoyle = compileSheet(drawGargoyle(), '#a2b0d4', true);
  cache.bot = compileSheet(drawBot(), '#3ec6ff');
  cache.wraith = compileSheet(drawWraith(), '#996bff', true);
  cache.lich = compileSheet(drawLich(), '#75ff9e');
  cache.knight = compileSheet(drawDreadKnight(), '#ff5978');
  cache.seraph = compileSheet(drawSeraph(), '#ffd452', true);
  cache.boss = compileSheet(drawAbyssalBoss(), '#ff4769');
}

/* =========================================================
   VISIBLE EQUIPPED ARMOR OVERLAYS ON CHARACTER (32x32)
   ========================================================= */
function getArmorOverlayCanvas(armor: ArmorItem): HTMLCanvasElement {
  const nameKey = /crown/i.test(armor.name)
    ? 'crown'
    : /circlet/i.test(armor.name)
      ? 'circlet'
      : /greathelm/i.test(armor.name)
        ? 'greathelm'
        : /helm|cap/i.test(armor.name)
          ? 'helm'
          : /hat/i.test(armor.name)
            ? 'hat'
            : /hood/i.test(armor.name)
              ? 'hood'
              : /aegis|plate/i.test(armor.name)
                ? 'plate'
                : /vestment|robe/i.test(armor.name)
                  ? 'robe'
                  : /chain|hauberk|brigandine/i.test(armor.name)
                    ? 'chain'
                    : /sabaton|greaves|cuisses/i.test(armor.name)
                      ? 'greaves'
                      : 'cloth';

  const cacheKey = `${armor.slot}_${armor.rarity}_${nameKey}`;
  if (armorCache[cacheKey]) return armorCache[cacheKey];

  const pal = RARITY_PAL[armor.rarity] || RARITY_PAL.common;
  const g = new PixelGrid(S, S);

  if (armor.slot === 'lower') {
    if (nameKey === 'greaves') {
      g.rect(10, 22, 5, 5, pal.main);
      g.rect(17, 22, 5, 5, pal.lo);
      g.rect(11, 22, 2, 4, pal.hi);
      g.rect(18, 22, 2, 4, pal.main);
      g.rect(10, 26, 5, 4, pal.lo);
      g.rect(17, 26, 5, 4, pal.lo);
      g.rect(10, 26, 5, 1, pal.trim);
      g.rect(17, 26, 5, 1, pal.trim);
    } else {
      g.rect(11, 22, 4, 4, pal.main);
      g.rect(17, 22, 4, 4, pal.lo);
      g.rect(10, 26, 5, 3, pal.lo);
      g.rect(17, 26, 5, 3, pal.lo);
      g.rect(10, 26, 2, 1, pal.hi);
      g.rect(17, 26, 2, 1, pal.hi);
    }
  } else if (armor.slot === 'body') {
    if (nameKey === 'plate') {
      // Heavy chestplate + pauldrons + trim
      g.rect(10, 14, 12, 8, pal.main);
      g.rect(11, 14, 6, 4, pal.hi);
      g.rect(18, 15, 4, 7, pal.lo);
      g.rect(15, 14, 2, 7, pal.trim);
      // Pauldrons
      g.rect(7, 13, 4, 4, pal.main);
      g.rect(7, 13, 3, 2, pal.hi);
      g.rect(21, 13, 4, 4, pal.lo);
      g.rect(21, 13, 3, 1, pal.main);
      g.rect(10, 20, 12, 2, pal.trim);
    } else if (nameKey === 'robe') {
      // Flowing ornate mage vestments
      g.rect(10, 14, 12, 10, pal.main);
      g.rect(11, 14, 4, 9, pal.hi);
      g.rect(18, 14, 4, 10, pal.lo);
      g.rect(15, 14, 2, 10, pal.trim);
      g.rect(8, 14, 3, 5, pal.main);
      g.rect(21, 14, 3, 5, pal.lo);
      g.rect(10, 20, 12, 1, pal.trim);
    } else if (nameKey === 'chain') {
      g.rect(10, 14, 12, 8, pal.main);
      for (let y = 14; y < 21; y++) {
        for (let x = 11; x < 21; x++) {
          if ((x + y) % 2 === 0) g.px(x, y, pal.hi);
        }
      }
      g.rect(8, 14, 3, 3, pal.main);
      g.rect(21, 14, 3, 3, pal.lo);
      g.rect(10, 20, 12, 2, '#3d281a');
      g.rect(15, 20, 2, 2, pal.trim);
    } else {
      // Tunic / jerkin with stitched trim
      g.rect(11, 14, 10, 8, pal.main);
      g.rect(12, 14, 5, 3, pal.hi);
      g.rect(11, 20, 10, 2, '#3d281a');
      g.rect(15, 20, 2, 2, pal.trim);
      g.line(11, 14, 20, 20, pal.trim);
    }
  } else {
    // Upper armor (headgear)
    if (nameKey === 'crown') {
      g.rect(11, 3, 10, 3, pal.main);
      g.rect(11, 4, 10, 1, pal.trim);
      g.px(11, 2, pal.hi);
      g.px(15, 1, pal.hi);
      g.px(16, 1, pal.hi);
      g.px(20, 2, pal.hi);
      g.px(15, 4, '#ffffff');
    } else if (nameKey === 'circlet') {
      g.rect(11, 5, 10, 2, pal.main);
      g.rect(12, 5, 8, 1, pal.hi);
      g.rect(15, 4, 2, 3, pal.trim);
    } else if (nameKey === 'greathelm') {
      g.rect(10, 3, 12, 6, pal.main);
      g.rect(11, 3, 7, 2, pal.hi);
      g.rect(11, 7, 10, 1, pal.trim);
      g.line(10, 5, 7, 2, pal.hi);
      g.line(21, 5, 24, 2, pal.hi);
      g.rect(15, 1, 2, 3, pal.trim);
    } else if (nameKey === 'helm') {
      g.oval(16, 5.5, 5.8, 3, pal.main);
      g.rect(12, 3, 6, 2, pal.hi);
      g.rect(11, 7, 10, 1, pal.trim);
    } else if (nameKey === 'hat') {
      g.rect(7, 6, 18, 2, pal.lo);
      g.rect(9, 5, 14, 1, pal.main);
      g.rect(11, 4, 10, 1, pal.trim);
      g.rect(12, 2, 7, 2, pal.main);
      g.rect(15, 0, 4, 2, pal.hi);
    } else {
      // Hood
      g.oval(16, 5.5, 6.2, 3.3, pal.main);
      g.rect(10, 6, 2, 5, pal.lo);
      g.rect(20, 6, 2, 4, pal.lo);
      g.rect(12, 3, 7, 2, pal.hi);
      g.rect(12, 12, 8, 2, pal.trim);
    }
  }

  const cv = g.toCanvas('#0b0812');
  armorCache[cacheKey] = cv;
  return cv;
}

/* =========================================================
   VISIBLE EQUIPPED WEAPON DRAWING (32x32 SCALE)
   ========================================================= */
function drawWeaponOnHero(
  ctx: CanvasRenderingContext2D,
  w: WeaponItem,
  x: number,
  y: number,
  size: number,
  flip = false,
  pose: AnimPose = 'idle',
  animT = 0
): void {
  const wt = w.weaponType || w.name || '';
  const pal = RARITY_PAL[w.rarity] || RARITY_PAL.common;
  const el0 = w.elements?.[0] ? ELEMENT_INFO[w.elements[0]].hex : null;
  const el1 = w.elements?.[1] ? ELEMENT_INFO[w.elements[1]].hex : null;
  const s = size / 32;

  ctx.save();
  const handY =
    y + size * (pose === 'load' ? 0.61 : pose === 'cast' ? 0.5 : 0.58) +
    (pose === 'idle' ? Math.sin(animT * 0.9) * s * 0.6 : 0);
  ctx.translate(x + (flip ? size * 0.24 : size * 0.76), handY);
  if (flip) ctx.scale(-1, 1);

  let rot =
    pose === 'skill'
      ? Math.sin(animT * 2.5) * 1.2 - 0.3
      : pose === 'cast'
        ? -0.35 + Math.sin(animT * 3) * 0.08
        : pose === 'load'
          ? -0.18
          : pose === 'walk'
            ? Math.sin(animT * 1.8) * 0.16
            : 0.08;
  if (/bow|gun|rifle|pistol|crossbow/i.test(wt)) {
    rot = pose === 'load' ? -0.04 : pose === 'skill' ? -0.12 : 0.03;
  }
  ctx.rotate(rot);

  if (el0) {
    ctx.shadowColor = el0;
    ctx.shadowBlur = pose === 'cast' || pose === 'load' || pose === 'skill' ? 9 : 4;
  }

  const outline = '#0b0812';
  const fillOutlined = (rx: number, ry: number, rw: number, rh: number, c: string) => {
    ctx.fillStyle = outline;
    ctx.fillRect((rx - 0.7) * s, (ry - 0.7) * s, (rw + 1.4) * s, (rh + 1.4) * s);
    ctx.fillStyle = c;
    ctx.fillRect(rx * s, ry * s, rw * s, rh * s);
  };

  if (/gun|rifle|pistol/i.test(wt)) {
    const isRifle = /rifle/i.test(wt);
    const len = isRifle ? 14 : 9.5;
    fillOutlined(-2, 0, 3.2, 4.5, '#5e3c20');
    fillOutlined(-1.5, -2.5, len, 3.2, pal.lo);
    ctx.fillStyle = pal.hi;
    ctx.fillRect(-1 * s, -2.2 * s, (len - 1) * s, 1.1 * s);
    if (el0) {
      ctx.fillStyle = el0;
      ctx.fillRect(2 * s, -1.6 * s, 3.5 * s, 1.3 * s);
    }
    if (pose === 'load') {
      ctx.fillStyle = '#ffd452';
      ctx.fillRect((len - 1) * s, -3 * s, 2.5 * s, 2.5 * s);
    }
  } else if (/crossbow/i.test(wt)) {
    fillOutlined(-2, -1, 12, 2.6, '#6e4524');
    fillOutlined(6.5, -6, 2.4, 12, pal.main);
    ctx.strokeStyle = '#f1eadc';
    ctx.lineWidth = Math.max(1, s * 0.7);
    const pull = pose === 'load' ? 0 : 4.5;
    ctx.beginPath();
    ctx.moveTo(7.5 * s, -5.5 * s);
    ctx.lineTo(pull * s, 0.3 * s);
    ctx.lineTo(7.5 * s, 5.8 * s);
    ctx.stroke();
    ctx.fillStyle = el0 || '#ffffff';
    ctx.fillRect(pull * s, -0.4 * s, 9 * s, 1.2 * s);
  } else if (/bow/i.test(wt)) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(3, s * 3.1);
    ctx.beginPath();
    ctx.arc(0, 0, 8.6 * s, -1.25, 1.25);
    ctx.stroke();
    ctx.strokeStyle = '#754822';
    ctx.lineWidth = Math.max(2, s * 1.9);
    ctx.stroke();
    ctx.strokeStyle = pal.hi;
    ctx.lineWidth = Math.max(1, s * 0.8);
    ctx.beginPath();
    ctx.arc(0, 0, 8.6 * s, -0.7, 0.7);
    ctx.stroke();
    const pull = pose === 'load' ? -5.2 : 2.5;
    ctx.strokeStyle = '#f1eadc';
    ctx.lineWidth = Math.max(1, s * 0.65);
    ctx.beginPath();
    ctx.moveTo(2.7 * s, -8 * s);
    ctx.lineTo(pull * s, 0);
    ctx.lineTo(2.7 * s, 8 * s);
    ctx.stroke();
    if (pose === 'load' || pose === 'skill') {
      ctx.fillStyle = '#e8e5d8';
      ctx.fillRect(pull * s, -0.6 * s, 12 * s, 1.2 * s);
      ctx.fillStyle = el0 || pal.hi;
      ctx.fillRect((pull + 10.8) * s, -1.8 * s, 3 * s, 3.6 * s);
    }
  } else if (/knives|dagger/i.test(wt) && w.classReq === 'ranged') {
    if (pose === 'load') ctx.rotate(animT * 4.5);
    fillOutlined(-1, 0, 2.2, 3.6, '#5c3c22');
    fillOutlined(-0.8, -7.5, 2.6, 7.5, el0 || pal.main);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-0.5 * s, -7 * s, 1 * s, 6 * s);
  } else if (/staff/i.test(wt)) {
    fillOutlined(-1.2, -13, 2.4, 21, '#5e3c20');
    ctx.fillStyle = '#8f6239';
    ctx.fillRect(-0.6 * s, -13 * s, 0.9 * s, 20 * s);
    fillOutlined(-3.2, -15, 6.4, 2, pal.trim);
    const orbR = (pose === 'cast' ? 4.6 : 3.6) * s;
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(0, -16.8 * s, orbR + 0.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = el0 || pal.hi;
    ctx.beginPath();
    ctx.arc(0, -16.8 * s, orbR, 0, Math.PI * 2);
    ctx.fill();
    if (el1) {
      ctx.fillStyle = el1;
      ctx.beginPath();
      ctx.arc(1.2 * s, -16.8 * s, orbR * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1.3 * s, -18.6 * s, 1.6 * s, 1.6 * s);
  } else if (/grimoire|tome/i.test(wt)) {
    fillOutlined(-2.5, -5, 7.8, 9.5, pal.lo);
    ctx.fillStyle = pal.trim;
    ctx.fillRect(-2.5 * s, -5 * s, 1.4 * s, 9.5 * s);
    ctx.fillStyle = el0 || pal.hi;
    ctx.fillRect(-0.2 * s, -3 * s, 4 * s, 5.6 * s);
    if (el1) {
      ctx.fillStyle = el1;
      ctx.fillRect(1.5 * s, -1.5 * s, 1.8 * s, 3 * s);
    }
  } else if (/orb/i.test(wt)) {
    const fy = (pose === 'cast' ? -6.5 : -4) * s;
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(2 * s, fy, 4.9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = el0 || pal.hi;
    ctx.beginPath();
    ctx.arc(2 * s, fy, 4.1 * s, 0, Math.PI * 2);
    ctx.fill();
    if (el1) {
      ctx.strokeStyle = el1;
      ctx.lineWidth = Math.max(1, s);
      ctx.beginPath();
      ctx.ellipse(2 * s, fy, 6.4 * s, 2 * s, animT * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0.5 * s, fy - 2 * s, 1.7 * s, 1.7 * s);
  } else if (/wand/i.test(wt)) {
    fillOutlined(-0.9, -9, 1.9, 12.5, '#754e2c');
    fillOutlined(-2, -12, 4, 3.6, el0 || pal.hi);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-0.8 * s, -11.2 * s, 1.4 * s, 1.4 * s);
  } else if (/axe/i.test(wt)) {
    fillOutlined(-1.1, -13, 2.3, 19, '#5e3e24');
    fillOutlined(0.8, -14, 7.6, 7.6, pal.main);
    ctx.fillStyle = el0 || pal.hi;
    ctx.fillRect(6.4 * s, -14 * s, 2 * s, 7.6 * s);
    if (el1) {
      ctx.fillStyle = el1;
      ctx.fillRect(3 * s, -11.5 * s, 2 * s, 3 * s);
    }
  } else if (/hammer/i.test(wt)) {
    fillOutlined(-1.1, -13, 2.3, 19, '#5e3e24');
    fillOutlined(-4.8, -15, 9.8, 5.8, pal.main);
    ctx.fillStyle = el0 || pal.trim;
    ctx.fillRect(-4.8 * s, -13 * s, 9.8 * s, 1.8 * s);
    if (el1) {
      ctx.fillStyle = el1;
      ctx.fillRect(-1 * s, -14.5 * s, 2 * s, 4.8 * s);
    }
  } else if (/spear|trident/i.test(wt)) {
    fillOutlined(-0.9, -16, 1.9, 23, '#6b4728');
    fillOutlined(-2.2, -21, 4.5, 5, pal.main);
    ctx.fillStyle = el0 || pal.hi;
    ctx.fillRect(-0.8 * s, -23 * s, 1.8 * s, 5 * s);
  } else {
    // Broadsword / greatsword
    fillOutlined(-1.1, 0, 2.2, 4.6, '#5c3c22');
    fillOutlined(-4, -1.7, 8, 2, pal.trim);
    fillOutlined(-1.6, -15.8, 3.4, 14.2, pal.main);
    ctx.fillStyle = pal.hi;
    ctx.fillRect(-1.2 * s, -15.6 * s, 1.1 * s, 13.5 * s);
    if (el0) {
      ctx.fillStyle = el0;
      ctx.fillRect(0.2 * s, -14 * s, 1.1 * s, 5.5 * s);
    }
    if (el1) {
      ctx.fillStyle = el1;
      ctx.fillRect(0.2 * s, -7.8 * s, 1.1 * s, 4.8 * s);
    }
  }

  ctx.restore();
}

/* =========================================================
   32x32 PROCEDURAL PIXEL-ART INVENTORY ITEM ICONS
   ========================================================= */
export function getItemIconCanvas(item: GameItem): HTMLCanvasElement {
  const key =
    item.kind === 'weapon'
      ? `w_${item.rarity}_${item.weaponType}_${item.elements.join('-')}`
      : item.kind === 'armor'
        ? `a_${item.slot}_${item.rarity}_${item.name.split(' ').pop()}`
        : `h_${item.rarity}_${item.name}`;

  if (itemCache[key]) return itemCache[key];

  const g = new PixelGrid(24, 24);
  const pal = RARITY_PAL[item.rarity] || RARITY_PAL.common;

  if (item.kind === 'healing') {
    const liq =
      item.rarity === 'rare'
        ? '#c76bff'
        : item.rarity === 'uncommon'
          ? '#ff4769'
          : '#42c97a';
    const hi =
      item.rarity === 'rare'
        ? '#f2d4ff'
        : item.rarity === 'uncommon'
          ? '#ff9eb0'
          : '#9effc4';
    // Cork & glass neck
    g.rect(10, 3, 4, 2, '#9e7040');
    g.rect(9, 5, 6, 2, '#b8d8e8');
    g.rect(10, 7, 4, 3, '#d4eef7');
    // Rounded flask body
    g.oval(12, 15, 6.5, 6, '#9fc7d9');
    g.oval(12, 16, 5.4, 4.6, liq);
    g.rect(8, 12, 8, 2, '#d4eef7');
    // Specular shine
    g.rect(8, 14, 2, 3, '#ffffff');
    g.px(14, 17, hi);
  } else if (item.kind === 'armor') {
    if (item.slot === 'upper') {
      if (/crown/i.test(item.name)) {
        g.rect(4, 11, 16, 7, pal.main);
        g.rect(4, 15, 16, 2, pal.trim);
        g.rect(4, 7, 3, 4, pal.hi);
        g.rect(10, 5, 4, 6, pal.hi);
        g.rect(17, 7, 3, 4, pal.hi);
        g.rect(11, 12, 2, 2, '#ff4d6d');
        g.px(6, 13, '#3ec6ff');
        g.px(17, 13, '#3ec6ff');
      } else if (/circlet/i.test(item.name)) {
        g.oval(12, 13, 8, 5, pal.main);
        g.oval(12, 13, 5.5, 3, null);
        g.rect(10, 6, 4, 4, pal.trim);
        g.rect(11, 7, 2, 2, '#ffffff');
      } else if (/hat/i.test(item.name)) {
        g.oval(12, 17, 9.5, 2.5, pal.lo);
        g.rect(7, 12, 10, 4, pal.main);
        g.rect(7, 14, 10, 2, pal.trim);
        g.rect(9, 8, 6, 4, pal.main);
        g.rect(11, 4, 5, 4, pal.hi);
      } else if (/hood/i.test(item.name)) {
        g.oval(12, 12, 7.5, 7, pal.main);
        g.oval(12, 10, 5, 3, pal.hi);
        g.oval(12, 13, 4, 4, '#14101f');
        g.rect(6, 17, 12, 3, pal.lo);
        g.rect(10, 17, 4, 2, pal.trim);
      } else {
        // Iron helm / greathelm
        g.oval(12, 11, 7, 6.5, pal.main);
        g.rect(6, 11, 12, 8, pal.main);
        g.rect(7, 6, 6, 5, pal.hi);
        g.rect(7, 12, 10, 2, '#14121f'); // visor
        g.rect(11, 12, 2, 6, pal.trim);
        if (/greathelm/i.test(item.name)) {
          g.line(5, 9, 2, 4, pal.hi);
          g.line(18, 9, 21, 4, pal.hi);
        }
      }
    } else if (item.slot === 'body') {
      if (/robe|vestment/i.test(item.name)) {
        g.rect(6, 5, 12, 15, pal.main);
        g.rect(3, 6, 4, 7, pal.main);
        g.rect(17, 6, 4, 7, pal.lo);
        g.rect(7, 6, 4, 13, pal.hi);
        g.rect(11, 5, 2, 15, pal.trim);
        g.rect(6, 12, 12, 2, pal.trim);
      } else {
        // Chestplate / brigandine / hauberk
        g.rect(6, 6, 12, 13, pal.main);
        g.rect(3, 6, 4, 5, pal.hi);
        g.rect(17, 6, 4, 5, pal.lo);
        g.rect(7, 7, 5, 6, pal.hi);
        g.rect(14, 7, 4, 11, pal.lo);
        g.rect(10, 5, 4, 2, null); // collar cutout
        g.rect(11, 7, 2, 10, pal.trim);
        g.rect(6, 15, 12, 2, pal.trim);
      }
    } else {
      // Lower armor (greaves / boots / leggings)
      g.rect(5, 4, 6, 15, pal.main);
      g.rect(13, 4, 6, 15, pal.lo);
      g.rect(6, 5, 2, 12, pal.hi);
      g.rect(14, 5, 2, 12, pal.main);
      g.rect(5, 4, 14, 3, pal.trim);
      g.rect(3, 17, 8, 3, pal.lo);
      g.rect(13, 17, 8, 3, pal.lo);
      g.rect(5, 15, 6, 1, pal.trim);
      g.rect(13, 15, 6, 1, pal.trim);
    }
  } else {
    // Weapon icons
    const wt = item.weaponType;
    const el0 = item.elements?.[0] ? ELEMENT_INFO[item.elements[0]].hex : null;
    const el1 = item.elements?.[1] ? ELEMENT_INFO[item.elements[1]].hex : null;

    if (/bow/i.test(wt) && !/crossbow/i.test(wt)) {
      g.line(7, 4, 15, 7, '#7a4b25');
      g.line(15, 7, 17, 12, '#7a4b25');
      g.line(17, 12, 15, 17, '#7a4b25');
      g.line(15, 17, 7, 20, '#7a4b25');
      g.line(7, 4, 7, 20, '#f1eadc');
      g.line(5, 12, 20, 12, el0 || pal.hi);
      g.rect(18, 10, 3, 4, el0 || pal.hi);
    } else if (/crossbow/i.test(wt)) {
      g.line(5, 19, 18, 6, '#7a4b25');
      g.line(7, 6, 19, 18, pal.main);
      g.line(7, 6, 8, 16, '#f1eadc');
      g.line(19, 18, 8, 16, '#f1eadc');
      g.rect(16, 5, 4, 3, el0 || pal.hi);
    } else if (/gun|rifle|pistol/i.test(wt)) {
      g.rect(4, 12, 4, 7, '#6b4222');
      g.rect(6, 9, /rifle/i.test(wt) ? 15 : 12, 4, pal.main);
      g.rect(7, 9, /rifle/i.test(wt) ? 13 : 10, 1, pal.hi);
      if (el0) g.rect(10, 10, 4, 2, el0);
    } else if (/knives|dagger/i.test(wt)) {
      g.line(5, 19, 9, 15, '#6b4222');
      g.line(9, 15, 17, 7, el0 || pal.hi);
      g.line(10, 16, 18, 8, pal.main);
      g.line(8, 12, 12, 16, pal.trim);
    } else if (/staff/i.test(wt)) {
      g.line(5, 20, 16, 9, '#6b4222');
      g.oval(17, 7, 4, 4, el0 || pal.hi);
      if (el1) g.oval(18, 7, 2, 2, el1);
      g.px(15, 5, '#ffffff');
    } else if (/wand/i.test(wt)) {
      g.line(5, 19, 15, 9, '#7a4e2a');
      g.rect(14, 5, 5, 5, el0 || pal.hi);
      g.px(15, 6, '#ffffff');
    } else if (/grimoire|tome/i.test(wt)) {
      g.rect(5, 4, 14, 16, pal.lo);
      g.rect(5, 4, 3, 16, pal.trim);
      g.rect(10, 7, 6, 9, el0 || pal.hi);
      if (el1) g.rect(12, 9, 3, 5, el1);
      g.rect(17, 6, 2, 12, '#efe7d6');
    } else if (/orb/i.test(wt)) {
      g.oval(12, 12, 7, 7, el0 || pal.main);
      g.oval(12, 12, 5, 5, el1 || pal.hi);
      g.rect(8, 8, 3, 2, '#ffffff');
    } else if (/axe/i.test(wt)) {
      g.line(5, 20, 18, 6, '#6b4222');
      g.oval(16, 8, 5, 5, pal.main);
      g.rect(17, 4, 3, 8, el0 || pal.hi);
    } else if (/hammer/i.test(wt)) {
      g.line(5, 20, 16, 9, '#6b4222');
      g.rect(10, 4, 10, 7, pal.main);
      g.rect(10, 6, 10, 2, el0 || pal.trim);
      if (el1) g.rect(14, 4, 2, 7, el1);
    } else if (/spear|trident/i.test(wt)) {
      g.line(4, 20, 16, 8, '#6b4222');
      g.rect(14, 4, 6, 6, pal.main);
      g.line(16, 8, 20, 4, el0 || pal.hi);
    } else {
      // Diagonal classic RPG broadsword
      g.line(5, 19, 9, 15, '#5c3c22');
      g.line(6, 13, 11, 18, pal.trim);
      g.line(9, 14, 19, 4, pal.hi);
      g.line(10, 15, 20, 5, pal.main);
      g.line(11, 15, 19, 7, el0 || pal.lo);
      if (el1) g.line(11, 13, 15, 9, el1);
    }
  }

  const cv = g.toCanvas('#0b0812');
  itemCache[key] = cv;
  return cv;
}

export const SpriteEngine = {
  drawFrame(
    ctx: CanvasRenderingContext2D,
    key: string,
    anim: AnimPose,
    frame: number,
    x: number,
    y: number,
    size: number,
    flip = false,
    weaponOrGear: WeaponItem | HeroEquipmentVisual | null = null
  ): void {
    if (size <= 0) return;
    ensureInit();
    const sh = cache[key] || cache.goblin;
    if (!sh) return;

    const gear: HeroEquipmentVisual =
      weaponOrGear && 'kind' in weaponOrGear
        ? { weapon: weaponOrGear }
        : weaponOrGear || {};

    const rowMap: Record<AnimPose, number> = {
      idle: 0,
      walk: 1,
      cast: 2,
      load: 3,
      skill: 4,
      hit: 5,
    };
    const row = rowMap[anim] ?? 0;
    const col = Math.floor(Math.max(0, frame)) % (anim === 'hit' ? 3 : 4);
    const isHero = key.startsWith('hero_');
    const isFloating = key === 'hero_heaven';
    const dyPx =
      anim === 'idle'
        ? isFloating
          ? [-2, -1, 0, -1][col]
          : [0, -1, 0, 0][col]
        : anim === 'walk'
          ? col % 2 === 0
            ? 0
            : -1
          : anim === 'cast'
            ? col % 2 === 0
              ? -1
              : -2
            : anim === 'load'
              ? 1
              : 0;
    const dxPx =
      anim === 'skill' && (col === 1 || col === 2)
        ? 2
        : anim === 'load' && col >= 2
          ? -1
          : anim === 'hit'
            ? col === 1
              ? -2
              : -1
            : 0;

    const s = size / S;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (flip) {
      ctx.translate(x + size, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }

    // 1. Base character / monster sprite
    ctx.drawImage(sh, col * S, row * S, S, S, 0, 0, size, size);

    // 2. Live equipped armor overlays (Lower -> Body -> Upper) on humanoid heroes!
    if (isHero) {
      if (gear.armorLower) {
        const lowCv = getArmorOverlayCanvas(gear.armorLower);
        if (anim === 'walk' && !isFloating) {
          const ll = col % 2 === 0 ? -1 : 1;
          const rl = col % 2 === 0 ? 1 : -1;
          ctx.drawImage(lowCv, 8, 22, 8, 10, (8 + dxPx) * s, (22 + dyPx + ll) * s, 8 * s, 10 * s);
          ctx.drawImage(lowCv, 16, 22, 8, 10, (16 + dxPx) * s, (22 + dyPx + rl) * s, 8 * s, 10 * s);
        } else {
          ctx.drawImage(lowCv, 0, 0, S, S, dxPx * s, dyPx * s, size, size);
        }
      }
      if (gear.armorBody) {
        const bodyCv = getArmorOverlayCanvas(gear.armorBody);
        ctx.drawImage(bodyCv, 0, 0, S, S, dxPx * s, dyPx * s, size, size);
      }
      if (gear.armorUpper) {
        const upCv = getArmorOverlayCanvas(gear.armorUpper);
        ctx.drawImage(upCv, 0, 0, S, S, dxPx * s, dyPx * s, size, size);
      }
    }

    ctx.restore();

    // 3. Live equipped weapon held in hand
    if (gear.weapon) {
      drawWeaponOnHero(ctx, gear.weapon, x, y, size, flip, anim, frame);
    }
  },
};
