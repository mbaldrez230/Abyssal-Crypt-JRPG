export type HeroClass = 'melee' | 'ranged' | 'magic';
export type RarityKey = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type ElementType = 'neutral' | 'fire' | 'water' | 'wind' | 'earth';
export type DamageType = 'physical' | 'elemental' | 'hybrid';
export type MonsterKind = 'physical' | 'elemental' | 'hybrid';
export type MonsterRank = 'mob' | 'miniBoss' | 'boss';
export type ArmorSlot = 'upper' | 'body' | 'lower';
export type AnimPose = 'idle' | 'walk' | 'cast' | 'load' | 'skill' | 'hit';
export type SkillFx =
  | 'slash'
  | 'cleave'
  | 'smash'
  | 'wave'
  | 'whirl'
  | 'thrust'
  | 'smite'
  | 'shot'
  | 'volley'
  | 'snipe'
  | 'dart'
  | 'bolt'
  | 'fire'
  | 'water'
  | 'wind'
  | 'earth'
  | 'nova'
  | 'beam'
  | 'drain'
  | 'poison'
  | 'radiant';

export type StatusEffectType =
  | 'bleed'
  | 'defDown'
  | 'atkDown'
  | 'burn'
  | 'chill'
  | 'shock'
  | 'elemDefDown'
  | 'selfDef'
  | 'drain'
  | 'heavy';

export interface StatBlock {
  str: number;
  dex: number;
  int: number;
  luk: number;
}

export interface PassiveStatBonus {
  physAtkPct?: number;
  elemAtkPct?: number;
  physDefPct?: number;
  elemDefPct?: number;
  hpFlat?: number;
  critBonus?: number;
  evadeBonus?: number;
  critDmgBonus?: number;
  lifesteal?: number;
  startShield?: number;
  physResBonus?: number;
  elemResBonus?: number;
  extraAtkBonus?: number;
  dmgRed?: number;
  burnChance?: number;
  accBonus?: number;
  chargeDiscount?: number;
}

export interface Passive {
  id: string;
  name: string;
  desc: string;
  rank?: number;
  type?: 'passive';
  stat?: PassiveStatBonus;
}

export interface Skill {
  id: string;
  name: string;
  type: 'normal' | 'charged';
  damageType: DamageType;
  element: ElementType;
  mult: number;
  acc: number;
  fx: SkillFx;
  desc: string;
  rank?: number;
  cost?: number;
  ranged?: boolean;
  hits?: number;
  critBonus?: number;
  debuffDef?: number;
  debuffElemDef?: number;
  armorPierce?: number;
  burn?: number;
  bleed?: number;
  chill?: number;
  shock?: number;
  lifesteal?: number;
  shieldPct?: number;
  healPct?: number;
}

export interface WeaponItem {
  id: string;
  kind: 'weapon';
  classReq: HeroClass;
  weaponType: string;
  name: string;
  rarity: RarityKey;
  rarityLabel: string;
  level: number;
  upgradeCount: number;
  floorFound: number;
  physAtk: number;
  elemAtk: number;
  crit: number;
  elements: ElementType[]; // max 2 non-neutral elements; empty = Neutral
  elementMode: 'none' | 'imbue' | 'amplify';
  elemBonusPct: number; // % elemental imbue bonus (melee/ranged) or amp bonus (magic)
  bonusStat: Partial<StatBlock>;
  price: number;
  desc: string;
}

export interface ArmorItem {
  id: string;
  kind: 'armor';
  slot: ArmorSlot;
  name: string;
  rarity: RarityKey;
  rarityLabel: string;
  level: number;
  upgradeCount: number;
  floorFound: number;
  physDef: number;
  elemDef: number;
  hp: number;
  price: number;
  desc: string;
}

export interface HealingItem {
  id: string;
  kind: 'healing';
  name: string;
  rarity: RarityKey;
  rarityLabel: string;
  heal: number;
  price: number;
  qty: number;
  desc: string;
}

export type GameItem = WeaponItem | ArmorItem | HealingItem;

export interface HeroEquipmentVisual {
  weapon?: WeaponItem | null;
  armorUpper?: ArmorItem | null;
  armorBody?: ArmorItem | null;
  armorLower?: ArmorItem | null;
}

export interface Hero {
  id: string;
  name: string;
  titleRole: string;
  heroClass: HeroClass;
  sprite: string;
  isLuckChosen: boolean;
  level: number;
  totalLevelUps: number;
  xp: number;
  xpNext: number;
  gold: number;
  stats: StatBlock;
  unspentPoints: number;
  pendingSkillDrafts: number;
  pendingChargedDrafts: number;
  passive: Passive;
  extraPassives: Passive[];
  skills: Skill[];
  weapon: WeaponItem | null;
  armorUpper: ArmorItem | null;
  armorBody: ArmorItem | null;
  armorLower: ArmorItem | null;
  hp: number;
}

export interface FloorBuffEffect {
  physAtkPct?: number;
  elemAtkPct?: number;
  physDefPct?: number;
  elemDefPct?: number;
  hpPct?: number;
  critBonus?: number;
  evadeBonus?: number;
  critDmgBonus?: number;
  lifesteal?: number;
  dmgRed?: number;
  startShield?: number;
  startCharge?: number;
  postHeal?: number;
  burnChance?: number;
  extraAtkBonus?: number;
}

export interface FloorBuff {
  id: string;
  name: string;
  effect: FloorBuffEffect;
  desc: string;
}

export interface DerivedStats {
  maxHp: number;
  physAtk: number;
  elemAtk: number;
  physDef: number;
  elemDef: number;
  crit: number;
  acc: number;
  evade: number;
  physStatusRes: number; // 0..50% (150 STR = 50%)
  elemStatusRes: number; // 0..50% (150 INT = 50%)
  extraAttackChance: number; // 0..75% (150 DEX = 75%)
  critMult: number;
  lifesteal: number;
  dmgRed: number;
  startShield: number;
  startCharge: number;
  postHeal: number;
  burnChance: number;
  chargeDiscount: number;
  range: number;
  effectiveStats: StatBlock;
}

export interface MonsterTemplate {
  name: string;
  sprite: string;
  kind: MonsterKind;
  element: ElementType;
}

export interface MonsterPassive {
  name: string;
  desc: string;
}

export interface MonsterSkill {
  name: string;
  mult: number;
  damageType: DamageType;
  element: ElementType;
  fx: SkillFx;
  effect: StatusEffectType | null;
}

export interface Monster {
  id: string;
  name: string;
  sprite: string;
  kind: MonsterKind;
  element: ElementType;
  rank: MonsterRank;
  level: number;
  maxHp: number;
  hp: number;
  physAtk: number;
  elemAtk: number;
  physDef: number;
  elemDef: number;
  passive: MonsterPassive;
  skills: MonsterSkill[];
  xp: number;
  gold: number;
  theme?: string;
  x?: number;
  y?: number;
  px?: number;
  py?: number;
  anim?: AnimPose;
  facingLeft?: boolean;
  walkTimer?: number;
  isRecruitDuel?: boolean;
  recruitDungeon?: DungeonDef;
  isOuroboros?: boolean;
  ouroborosFloor?: number;
  ambushCharge?: number; // 0..1 telegraph when ranged/magic monster aims at player
}

export interface RecruitDef {
  id: string;
  name: string;
  title: string;
  baseClass: HeroClass;
  sprite: string;
  weaponName: string;
  element: ElementType;
  passive: Passive;
  skill: Skill;
}

export type PropType =
  | 'lamp'
  | 'torch'
  | 'tree'
  | 'pool'
  | 'grave'
  | 'banner'
  | 'vat'
  | 'coral'
  | 'pillar'
  | 'lava'
  | 'cloud';

export interface DungeonDef {
  id: string;
  name: string;
  theme: string;
  reqLevel: number;
  floors: number;
  baseW: number;
  baseH: number;
  mobsPerFloor: number[];
  minisPerFloor: number[];
  wall: string;
  wallTop: string;
  floorA: string;
  floorB: string;
  accent: string;
  prop: PropType;
  defaultElement: ElementType;
  storyIn: string;
  storyFloors: string[];
  storyOut: string;
  mobs: MonsterTemplate[];
  minis: MonsterTemplate[];
  boss: MonsterTemplate;
  recruit: RecruitDef;
}

export interface Interactible {
  id: string;
  kind: 'plate' | 'obelisk' | 'shrine' | 'chest';
  x: number;
  y: number;
  active?: boolean;
  solved?: boolean;
  used?: boolean;
}

export interface FloorLoot {
  id: string;
  x: number;
  y: number;
  items: GameItem[];
  gold: number;
  cores: number;
}

export interface LocalPreferences {
  sfxEnabled: boolean;
  musicEnabled?: boolean;
  musicVolume?: number;
  hapticsEnabled: boolean;
  dpadLeftHanded: boolean;
}

export interface OuroborosGearSnapshot {
  slot: string;
  name: string;
  rarity: RarityKey;
  level: number;
  upgradeCount: number;
  elements?: ElementType[];
  summary: string;
}

export interface OuroborosRecord {
  highestFloor: number;
  heroName: string;
  heroClass: HeroClass;
  heroLevel: number;
  heroSprite: string;
  weaponsAndArmor: OuroborosGearSnapshot[];
  skills: { name: string; type: 'normal' | 'charged'; rank: number; element: ElementType }[];
  passives: { name: string; rank: number }[];
  totalTimeMs: number;
  recordedAt: number;
}

export interface OuroborosRuntime {
  currentFloor: number; // 1..150
  startedAt: number;
  charge: number;
  currentBoss: Monster;
  stage: 'ready' | 'chest' | 'complete';
  chestRewards?: {
    gold: number;
    cores: number;
    items: GameItem[];
    healedHp: number;
  };
}

export interface GameState {
  activeHeroId: string;
  heroes: Record<string, Hero>;
  unlockedRecruits: string[];
  recruitedIds: string[];
  clearedDungeons: string[];
  inventory: GameItem[];
  storeStock: GameItem[];
  elementalCores: number;
  difficulty: number;
  ouroborosRecord: OuroborosRecord | null;
  lastSavedAt?: number;
  prefs?: LocalPreferences;
}

export type ActiveScreen = 'hub' | 'explore' | 'combat' | 'ouroboros';
export type HubTab = 'camp' | 'realms' | 'palace' | 'bag' | 'roster' | 'store';

export interface ActiveRoom {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface DungeonRuntime {
  dungeon: DungeonDef;
  floorIdx: number;
  map: number[][];
  rooms: ActiveRoom[];
  props: { x: number; y: number }[];
  w: number;
  h: number;
  player: {
    x: number;
    y: number;
    px: number;
    py: number;
    facingLeft: boolean;
    anim: AnimPose;
    moveTimer: number;
  };
  monsters: Monster[];
  interactibles: Interactible[];
  floorLoots: FloorLoot[];
  gateTile: { x: number; y: number };
  gateLocked: boolean;
  exitTile: { x: number; y: number };
  floorBuff: FloorBuff | null;
  charge: number;
  ambushGrace?: number; // brief grace timer (seconds) on floor entry or after fleeing
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'gold' | 'green' | 'red' | 'cyan';
}
