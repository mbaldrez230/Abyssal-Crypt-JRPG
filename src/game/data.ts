import type {
  ArmorSlot,
  DungeonDef,
  ElementType,
  HeroClass,
  MonsterKind,
  MonsterPassive,
  MonsterSkill,
  Passive,
  RarityKey,
  Skill,
} from './types';

export const ELEMENTS: ElementType[] = ['neutral', 'fire', 'water', 'wind', 'earth'];
export const NON_NEUTRAL_ELEMENTS: ElementType[] = ['fire', 'water', 'wind', 'earth'];

export const ELEMENT_INFO: Record<
  ElementType,
  {
    label: string;
    short: string;
    hex: string;
    textClass: string;
    strongAgainst: ElementType | null;
    weakAgainst: ElementType | null;
  }
> = {
  neutral: {
    label: 'Neutral',
    short: 'NEU',
    hex: '#cfd4dc',
    textClass: 'text-[#cfd4dc]',
    strongAgainst: null,
    weakAgainst: null,
  },
  fire: {
    label: 'Fire',
    short: 'FIR',
    hex: '#ff6b35',
    textClass: 'text-[#ff7d4d]',
    strongAgainst: 'wind',
    weakAgainst: 'water',
  },
  water: {
    label: 'Water',
    short: 'WAT',
    hex: '#3ec6ff',
    textClass: 'text-[#5cd1ff]',
    strongAgainst: 'fire',
    weakAgainst: 'earth',
  },
  wind: {
    label: 'Wind',
    short: 'WND',
    hex: '#69e88c',
    textClass: 'text-[#69e88c]',
    strongAgainst: 'earth',
    weakAgainst: 'fire',
  },
  earth: {
    label: 'Earth',
    short: 'EAR',
    hex: '#d9a05b',
    textClass: 'text-[#e3b06f]',
    strongAgainst: 'water',
    weakAgainst: 'wind',
  },
};

export interface ElementReactionResult {
  mult: number;
  label: string | null;
  color: string;
  bonusStatus?: 'burn' | 'chill' | 'shock' | 'elemDefDown' | null;
}

/**
 * 5-Element Advantage & Reaction system:
 * Fire > Wind (Ignite 1.35x)
 * Wind > Earth (Erosion 1.35x)
 * Earth > Water (Quagmire 1.35x)
 * Water > Fire (Vaporize 1.35x)
 * Opposite pairings resist at 0.75x.
 * Neutral hits all elements at 1.0x (still depends on accuracy).
 */
export function getElementalReaction(
  attackEl: ElementType,
  defenderEl: ElementType
): ElementReactionResult {
  if (attackEl === 'neutral' || defenderEl === 'neutral') {
    return { mult: 1, label: null, color: '#cfd4dc' };
  }
  if (attackEl === 'fire' && defenderEl === 'wind') {
    return { mult: 1.35, label: 'IGNITE', color: '#ff8a4c', bonusStatus: 'burn' };
  }
  if (attackEl === 'water' && defenderEl === 'fire') {
    return { mult: 1.35, label: 'VAPORIZE', color: '#5cd1ff', bonusStatus: 'chill' };
  }
  if (attackEl === 'earth' && defenderEl === 'water') {
    return { mult: 1.35, label: 'QUAGMIRE', color: '#e3b06f', bonusStatus: 'elemDefDown' };
  }
  if (attackEl === 'wind' && defenderEl === 'earth') {
    return { mult: 1.35, label: 'EROSION', color: '#69e88c', bonusStatus: 'shock' };
  }
  if (
    (attackEl === 'wind' && defenderEl === 'fire') ||
    (attackEl === 'fire' && defenderEl === 'water') ||
    (attackEl === 'water' && defenderEl === 'earth') ||
    (attackEl === 'earth' && defenderEl === 'wind')
  ) {
    return { mult: 0.75, label: 'RESISTED', color: '#9e97b3' };
  }
  return { mult: 1, label: null, color: ELEMENT_INFO[attackEl].hex };
}

export const ARMOR_SLOT_INFO: Record<ArmorSlot, { label: string; bases: string[] }> = {
  upper: {
    label: 'Upper',
    bases: ['Leather Hood', 'Iron Helm', 'Runed Circlet', 'Crypt Greathelm', 'Sovereign Crown'],
  },
  body: {
    label: 'Body',
    bases: ['Padded Tunic', 'Chain Hauberk', 'Runed Vestments', 'Crypt Plate', 'Abyssal Aegis'],
  },
  lower: {
    label: 'Lower',
    bases: ['Worn Trousers', 'Reinforced Greaves', 'Runed Leggings', 'Phantom Cuisses', 'Sovereign Sabatons'],
  },
};

export const CLASS_INFO: Record<
  HeroClass,
  { name: string; colorClass: string; hex: string; range: number; weaponTypes: string[] }
> = {
  melee: {
    name: 'Melee',
    colorClass: 'text-[#ff766b]',
    hex: '#ff766b',
    range: 1,
    weaponTypes: ['Broadsword', 'Battleaxe', 'Warhammer', 'Greatspear'],
  },
  ranged: {
    name: 'Ranged',
    colorClass: 'text-[#69e88c]',
    hex: '#69e88c',
    range: 5,
    weaponTypes: ['Longbow', 'Crossbow', 'Throwing Knives', 'Flintlock Pistol', 'Arcane Rifle'],
  },
  magic: {
    name: 'Magic',
    colorClass: 'text-[#6ec4ff]',
    hex: '#6ec4ff',
    range: 3,
    weaponTypes: ['Arcane Staff', 'Runed Wand', 'Grimoire', 'Astral Orb'],
  },
};

export const CLASS_PASSIVES: Record<HeroClass, Passive[]> = {
  melee: [
    {
      id: 'mp1',
      name: 'Iron Bastion',
      rank: 1,
      stat: { physDefPct: 0.18, hpFlat: 18 },
      desc: '+18% Phys DEF and +18 Max HP.',
    },
    {
      id: 'mp2',
      name: 'Relentless Cleave',
      rank: 1,
      stat: { physAtkPct: 0.12, critBonus: 5 },
      desc: '+12% Phys ATK & +5% Crit.',
    },
    {
      id: 'mp3',
      name: 'Bloodforged Grit',
      rank: 1,
      stat: { lifesteal: 0.06, hpFlat: 10 },
      desc: 'Heal 6% dmg dealt & +10 Max HP.',
    },
    {
      id: 'mp4',
      name: 'Titan Resolve',
      rank: 1,
      stat: { hpFlat: 26, dmgRed: 0.1, physResBonus: 6 },
      desc: '+26 Max HP, 10% dmg reduction & +6% Phys Res.',
    },
  ],
  ranged: [
    {
      id: 'rp1',
      name: 'Hawkeye Precision',
      rank: 1,
      stat: { accBonus: 8, critBonus: 10 },
      desc: '+8% ACC & +10% Crit.',
    },
    {
      id: 'rp2',
      name: 'Windstep',
      rank: 1,
      stat: { evadeBonus: 10, physAtkPct: 0.1 },
      desc: '+10% Evasion & +10% Phys ATK.',
    },
    {
      id: 'rp3',
      name: 'Barbed Volleys',
      rank: 1,
      stat: { critBonus: 6, extraAtkBonus: 4 },
      desc: 'Crits inflict Bleed (2t), +6% Crit & +4% Extra Atk.',
    },
    {
      id: 'rp4',
      name: 'Quickdraw Reflex',
      rank: 1,
      stat: { critDmgBonus: 0.14, physAtkPct: 0.06 },
      desc: '+14% Crit Dmg & +6% Phys ATK.',
    },
  ],
  magic: [
    {
      id: 'ap1',
      name: 'Astral Ward',
      rank: 1,
      stat: { startShield: 0.22, elemDefPct: 0.1 },
      desc: 'Start battle with 22% HP Shield & +10% Elem DEF.',
    },
    {
      id: 'ap2',
      name: 'Elemental Resonance',
      rank: 1,
      stat: { elemAtkPct: 0.15, burnChance: 0.08 },
      desc: '+15% Elem ATK & +8% Burn chance.',
    },
    {
      id: 'ap3',
      name: 'Mana Conduit',
      rank: 1,
      stat: { chargeDiscount: 1, elemResBonus: 6 },
      desc: 'Charged skills cost 1 less Charge (min 5) & +6% Elem Res.',
    },
    {
      id: 'ap4',
      name: 'Arcane Recovery',
      rank: 1,
      stat: { elemAtkPct: 0.08, hpFlat: 15 },
      desc: 'Heal 5% Max HP on Charged skill, +8% Elem ATK & +15 HP.',
    },
  ],
};

export const STARTER_SKILLS: Record<HeroClass, { normal: Skill[]; charged: Skill[] }> = {
  melee: {
    normal: [
      {
        id: 'sn_m1',
        name: 'Heavy Slash',
        type: 'normal',
        damageType: 'physical',
        element: 'neutral',
        rank: 1,
        mult: 1.15,
        acc: 95,
        fx: 'slash',
        desc: '115% Neutral Phys slash. +1 Charge (+2 Crit).',
      },
      {
        id: 'sn_m2',
        name: 'Shockwave Edge',
        type: 'normal',
        damageType: 'physical',
        element: 'wind',
        rank: 1,
        mult: 0.98,
        acc: 95,
        ranged: true,
        debuffDef: 0.25,
        fx: 'wave',
        desc: '98% Wind wave (ranged). -25% Phys DEF (2t).',
      },
    ],
    charged: [
      {
        id: 'si_m1',
        name: 'Whirlwind Breaker',
        type: 'charged',
        damageType: 'physical',
        element: 'wind',
        rank: 1,
        cost: 6,
        mult: 1.85,
        acc: 100,
        critBonus: 20,
        fx: 'whirl',
        desc: 'Charged 185% Wind cyclone cleave (+20% Crit).',
      },
    ],
  },
  ranged: {
    normal: [
      {
        id: 'sn_r1',
        name: 'Piercing Shot',
        type: 'normal',
        damageType: 'physical',
        element: 'neutral',
        rank: 1,
        mult: 1.12,
        acc: 97,
        armorPierce: 0.3,
        fx: 'shot',
        desc: '112% Neutral Phys shot. Ignores 30% Phys DEF.',
      },
      {
        id: 'sn_r2',
        name: 'Twin Volley',
        type: 'normal',
        damageType: 'physical',
        element: 'neutral',
        rank: 1,
        mult: 0.62,
        hits: 2,
        acc: 93,
        fx: 'volley',
        desc: 'Fires 2x 62% Neutral shots. Builds extra Charge!',
      },
    ],
    charged: [
      {
        id: 'si_r1',
        name: 'Deadeye Snipe',
        type: 'charged',
        damageType: 'physical',
        element: 'neutral',
        rank: 1,
        cost: 6,
        mult: 1.9,
        acc: 100,
        critBonus: 25,
        armorPierce: 0.25,
        fx: 'snipe',
        desc: 'Charged 190% Neutral precision shot (+25% Crit).',
      },
    ],
  },
  magic: {
    normal: [
      {
        id: 'sn_a1',
        name: 'Arcane Bolt',
        type: 'normal',
        damageType: 'elemental',
        element: 'neutral',
        rank: 1,
        mult: 1.18,
        acc: 96,
        fx: 'bolt',
        desc: '118% Neutral Elem bolt. Hits all elements evenly.',
      },
      {
        id: 'sn_a2',
        name: 'Ember Pulse',
        type: 'normal',
        damageType: 'elemental',
        element: 'fire',
        rank: 1,
        mult: 1.04,
        acc: 95,
        burn: 2,
        fx: 'fire',
        desc: '104% Fire pulse. Scorches foe with Burn (2t).',
      },
    ],
    charged: [
      {
        id: 'si_a1',
        name: 'Tidal Aegis Nova',
        type: 'charged',
        damageType: 'elemental',
        element: 'water',
        rank: 1,
        cost: 6,
        mult: 1.65,
        acc: 100,
        shieldPct: 0.2,
        fx: 'nova',
        desc: 'Charged 165% Water blast + 20% HP Shield.',
      },
    ],
  },
};

/* Dynamic dungeon-themed monster skills */
export const DUNGEON_MONSTER_SKILLS: Record<string, MonsterSkill[]> = {
  city: [
    { name: 'Baton Sweep', mult: 1.0, damageType: 'physical', element: 'neutral', fx: 'slash', effect: null },
    { name: 'Riot Shield Bash', mult: 1.18, damageType: 'physical', element: 'earth', fx: 'smash', effect: 'defDown' },
    { name: 'Lantern Flare', mult: 1.12, damageType: 'elemental', element: 'fire', fx: 'fire', effect: 'burn' },
    { name: 'Iron Garrison', mult: 0.72, damageType: 'physical', element: 'neutral', fx: 'smite', effect: 'selfDef' },
    { name: 'Blackpowder Volley', mult: 1.48, damageType: 'hybrid', element: 'fire', fx: 'volley', effect: 'burn' },
  ],
  crypt: [
    { name: 'Bone Shatter', mult: 1.04, damageType: 'physical', element: 'neutral', fx: 'smash', effect: 'defDown' },
    { name: 'Grave Chill', mult: 1.14, damageType: 'elemental', element: 'water', fx: 'water', effect: 'chill' },
    { name: 'Rusted Cleave', mult: 1.16, damageType: 'physical', element: 'neutral', fx: 'cleave', effect: 'bleed' },
    { name: 'Crypt Siphon', mult: 1.18, damageType: 'elemental', element: 'earth', fx: 'drain', effect: 'drain' },
    { name: 'Sovereign Requiem', mult: 1.54, damageType: 'hybrid', element: 'water', fx: 'nova', effect: 'elemDefDown' },
  ],
  forest: [
    { name: 'Thorn Lash', mult: 1.05, damageType: 'physical', element: 'earth', fx: 'slash', effect: 'bleed' },
    { name: 'Gale Claw', mult: 1.12, damageType: 'physical', element: 'wind', fx: 'wind', effect: null },
    { name: 'Spore Tempest', mult: 1.2, damageType: 'elemental', element: 'wind', fx: 'poison', effect: 'shock' },
    { name: 'Bark Bulwark', mult: 0.72, damageType: 'physical', element: 'earth', fx: 'earth', effect: 'selfDef' },
    { name: 'Elder Rootquake', mult: 1.56, damageType: 'hybrid', element: 'earth', fx: 'earth', effect: 'defDown' },
  ],
  swamp: [
    { name: 'Bog Slam', mult: 1.05, damageType: 'physical', element: 'earth', fx: 'smash', effect: 'atkDown' },
    { name: 'Venom Mire', mult: 1.18, damageType: 'elemental', element: 'water', fx: 'poison', effect: 'burn' },
    { name: 'Acid Deluge', mult: 1.24, damageType: 'elemental', element: 'water', fx: 'water', effect: 'elemDefDown' },
    { name: 'Leech Bite', mult: 1.12, damageType: 'hybrid', element: 'earth', fx: 'drain', effect: 'drain' },
    { name: 'Miasma Cataclysm', mult: 1.58, damageType: 'elemental', element: 'water', fx: 'nova', effect: 'chill' },
  ],
  cemetery: [
    { name: 'Soul Scythe', mult: 1.08, damageType: 'hybrid', element: 'wind', fx: 'cleave', effect: 'bleed' },
    { name: 'Wailing Gale', mult: 1.18, damageType: 'elemental', element: 'wind', fx: 'wind', effect: 'shock' },
    { name: 'Tombstone Crush', mult: 1.25, damageType: 'physical', element: 'earth', fx: 'earth', effect: 'defDown' },
    { name: 'Necro Harvest', mult: 1.16, damageType: 'elemental', element: 'water', fx: 'drain', effect: 'drain' },
    { name: 'Choir of Doom', mult: 1.6, damageType: 'elemental', element: 'wind', fx: 'beam', effect: 'elemDefDown' },
  ],
  castle: [
    { name: 'Royal Halberd', mult: 1.08, damageType: 'physical', element: 'neutral', fx: 'thrust', effect: 'bleed' },
    { name: 'Bastion Guard', mult: 0.75, damageType: 'physical', element: 'earth', fx: 'smite', effect: 'selfDef' },
    { name: 'Sigil Flare', mult: 1.22, damageType: 'elemental', element: 'fire', fx: 'fire', effect: 'burn' },
    { name: 'Crushing Pommel', mult: 1.28, damageType: 'physical', element: 'neutral', fx: 'smash', effect: 'defDown' },
    { name: 'Sovereign Execution', mult: 1.62, damageType: 'hybrid', element: 'fire', fx: 'cleave', effect: 'atkDown' },
  ],
  lab: [
    { name: 'Piston Crush', mult: 1.08, damageType: 'physical', element: 'earth', fx: 'smash', effect: 'defDown' },
    { name: 'Plasma Arc', mult: 1.22, damageType: 'elemental', element: 'wind', fx: 'beam', effect: 'shock' },
    { name: 'Cryo Vent', mult: 1.18, damageType: 'elemental', element: 'water', fx: 'water', effect: 'chill' },
    { name: 'Thermal Exhaust', mult: 1.26, damageType: 'elemental', element: 'fire', fx: 'fire', effect: 'burn' },
    { name: 'Omega Overdrive', mult: 1.64, damageType: 'hybrid', element: 'wind', fx: 'beam', effect: 'elemDefDown' },
  ],
  sea: [
    { name: 'Trident Rend', mult: 1.08, damageType: 'physical', element: 'water', fx: 'thrust', effect: 'bleed' },
    { name: 'Tidal Surge', mult: 1.22, damageType: 'elemental', element: 'water', fx: 'water', effect: 'chill' },
    { name: 'Abyssal Pressure', mult: 1.26, damageType: 'hybrid', element: 'water', fx: 'wave', effect: 'defDown' },
    { name: 'Siren Tempest', mult: 1.2, damageType: 'elemental', element: 'wind', fx: 'wind', effect: 'shock' },
    { name: 'Maelstrom Wrath', mult: 1.65, damageType: 'elemental', element: 'water', fx: 'nova', effect: 'elemDefDown' },
  ],
  ruins: [
    { name: 'Sandstone Smash', mult: 1.1, damageType: 'physical', element: 'earth', fx: 'earth', effect: 'defDown' },
    { name: 'Sandstorm Lash', mult: 1.2, damageType: 'hybrid', element: 'wind', fx: 'wind', effect: 'atkDown' },
    { name: 'Solar Flare', mult: 1.26, damageType: 'elemental', element: 'fire', fx: 'fire', effect: 'burn' },
    { name: 'Scarab Siphon', mult: 1.15, damageType: 'elemental', element: 'earth', fx: 'drain', effect: 'drain' },
    { name: 'Pharaoh Verdict', mult: 1.66, damageType: 'hybrid', element: 'earth', fx: 'radiant', effect: 'bleed' },
  ],
  hell: [
    { name: 'Brimstone Cleave', mult: 1.12, damageType: 'hybrid', element: 'fire', fx: 'cleave', effect: 'burn' },
    { name: 'Ash Rend', mult: 1.22, damageType: 'physical', element: 'fire', fx: 'slash', effect: 'bleed' },
    { name: 'Magma Eruption', mult: 1.3, damageType: 'elemental', element: 'earth', fx: 'earth', effect: 'defDown' },
    { name: 'Hellfire Nova', mult: 1.32, damageType: 'elemental', element: 'fire', fx: 'fire', effect: 'elemDefDown' },
    { name: 'Abyssal Eclipse', mult: 1.7, damageType: 'hybrid', element: 'fire', fx: 'beam', effect: 'burn' },
  ],
  heaven: [
    { name: 'Astral Lance', mult: 1.14, damageType: 'hybrid', element: 'wind', fx: 'thrust', effect: 'shock' },
    { name: 'Seraph Gale', mult: 1.25, damageType: 'elemental', element: 'wind', fx: 'wind', effect: 'elemDefDown' },
    { name: 'Solar Halo', mult: 1.3, damageType: 'elemental', element: 'fire', fx: 'radiant', effect: 'burn' },
    { name: 'Aegis Ward', mult: 0.78, damageType: 'physical', element: 'earth', fx: 'smite', effect: 'selfDef' },
    { name: 'Celestial Judgment', mult: 1.74, damageType: 'hybrid', element: 'fire', fx: 'radiant', effect: 'defDown' },
  ],
};

export const DUNGEONS: DungeonDef[] = [
  {
    id: 'city',
    name: 'Ashenveil City',
    theme: 'city',
    reqLevel: 1,
    floors: 3,
    baseW: 30,
    baseH: 22,
    mobsPerFloor: [10, 14, 18],
    minisPerFloor: [1, 1, 2],
    wall: '#4a4259',
    wallTop: '#6e6382',
    floorA: '#272530',
    floorB: '#2d2b38',
    accent: '#ffcf5c',
    prop: 'lamp',
    defaultElement: 'neutral',
    storyIn:
      'Act I — The Fallen Gate: Crimson mist engulfs Ashenveil City. Rogue watchmen guard the breach leading beneath the cathedral.',
    storyFloors: [
      'Lower Market District: Shattered lanterns flicker over slick cobblestones as riot horns echo in the fog.',
      'Cathedral Ramparts: Iron barricades block the descent. Riot Captain Voss awaits inside the sealed sanctum.',
    ],
    storyOut:
      'With Riot Captain Voss defeated, iron keys unlock the ancient crypts beneath Ashenveil.',
    mobs: [
      { name: 'Corrupt Watchman', sprite: 'bandit', kind: 'physical', element: 'neutral' },
      { name: 'Alley Goblin', sprite: 'goblin', kind: 'physical', element: 'earth' },
      { name: 'Lantern Wisp', sprite: 'wisp', kind: 'elemental', element: 'fire' },
    ],
    minis: [{ name: 'Ironfist Enforcer', sprite: 'knight', kind: 'hybrid', element: 'earth' }],
    boss: { name: 'Voss, Riot Captain', sprite: 'knight', kind: 'hybrid', element: 'fire' },
    recruit: {
      id: 'hero_city',
      name: 'Kaelen',
      title: 'Ashen Gunslinger',
      baseClass: 'ranged',
      sprite: 'hero_city',
      weaponName: 'Flintlock Pistol',
      element: 'fire',
      passive: {
        id: 'uc_city',
        name: 'Blackpowder Reflex',
        rank: 1,
        stat: { critBonus: 12, physAtkPct: 0.1 },
        desc: '+12% Crit & +10% Phys ATK.',
      },
      skill: {
        id: 'us_city',
        name: 'Silver Barrage',
        type: 'normal',
        damageType: 'physical',
        element: 'fire',
        rank: 1,
        mult: 0.78,
        hits: 2,
        acc: 97,
        critBonus: 15,
        fx: 'volley',
        desc: 'Fires 2x 78% Fire-imbued rounds (+15% Crit).',
      },
    },
  },
  {
    id: 'crypt',
    name: 'The Abyssal Crypt',
    theme: 'crypt',
    reqLevel: 10,
    floors: 3,
    baseW: 34,
    baseH: 26,
    mobsPerFloor: [14, 22, 28],
    minisPerFloor: [1, 2, 3],
    wall: '#39364f',
    wallTop: '#565175',
    floorA: '#1d1b29',
    floorB: '#222030',
    accent: '#99d6ff',
    prop: 'torch',
    defaultElement: 'water',
    storyIn:
      'Act II — Echoes Beneath: Beneath the city lies the Abyssal Crypt, where Malakor commands relentless undead swarms.',
    storyFloors: [
      'Ossuary Halls: Frost-slick sarcophagi groan open as restless bones drag rusted iron across the slate.',
      'Sovereign Vault: Cold violet fire circles the final altar. Malakor rises to judge the living.',
    ],
    storyOut:
      'Malakor shatters, dropping a blighted root-map pointing toward Whisperwood beyond the walls.',
    mobs: [
      { name: 'Crypt Slime', sprite: 'slime', kind: 'elemental', element: 'water' },
      { name: 'Goblin Raider', sprite: 'goblin', kind: 'physical', element: 'neutral' },
      { name: 'Bone Scout', sprite: 'skeleton', kind: 'physical', element: 'earth' },
      { name: 'Crypt Wisp', sprite: 'wisp', kind: 'elemental', element: 'water' },
    ],
    minis: [
      { name: 'Goblin Warlord', sprite: 'orc', kind: 'physical', element: 'earth' },
      { name: 'Dread Gargoyle', sprite: 'gargoyle', kind: 'hybrid', element: 'earth' },
    ],
    boss: { name: 'Malakor, Crypt Sovereign', sprite: 'boss', kind: 'hybrid', element: 'water' },
    recruit: {
      id: 'hero_crypt',
      name: 'Dorian',
      title: 'Crypt Warden',
      baseClass: 'melee',
      sprite: 'hero_crypt',
      weaponName: 'Broadsword',
      element: 'earth',
      passive: {
        id: 'uc_crypt',
        name: 'Graveguard Ward',
        rank: 1,
        stat: { physDefPct: 0.2, elemDefPct: 0.1, hpFlat: 24 },
        desc: '+20% Phys DEF, +10% Elem DEF & +24 HP.',
      },
      skill: {
        id: 'us_crypt',
        name: 'Tomb Breaker',
        type: 'normal',
        damageType: 'physical',
        element: 'earth',
        rank: 1,
        mult: 1.35,
        acc: 96,
        debuffDef: 0.3,
        fx: 'smash',
        desc: '135% Earth smash breaking 30% Phys DEF (2t).',
      },
    },
  },
  {
    id: 'forest',
    name: 'Whisperwood Blight',
    theme: 'forest',
    reqLevel: 20,
    floors: 3,
    baseW: 36,
    baseH: 28,
    mobsPerFloor: [16, 22, 26],
    minisPerFloor: [1, 2, 2],
    wall: '#1f4528',
    wallTop: '#346e42',
    floorA: '#132418',
    floorB: '#172b1d',
    accent: '#70ff66',
    prop: 'tree',
    defaultElement: 'wind',
    storyIn:
      'Act III — Roots of Rot: Crypt blight twists Whisperwood into a feral thicket blocking the road to the marshes.',
    storyFloors: [
      'Tangled Canopy: Howling spores drift between ancient trunks, sharpening the claws of feral hunters.',
      'Heartwood Glade: The blighted roots converge at a trembling hollow where Sylvanus keeps vigil.',
    ],
    storyOut:
      'The Elder Treant purified, the canopy parts toward the noxious Mire of Sorrow.',
    mobs: [
      { name: 'Blight Slime', sprite: 'bog_slime', kind: 'elemental', element: 'water' },
      { name: 'Forest Orc', sprite: 'orc', kind: 'physical', element: 'earth' },
      { name: 'Blighted Treant', sprite: 'treant', kind: 'hybrid', element: 'earth' },
      { name: 'Spore Wisp', sprite: 'wisp', kind: 'elemental', element: 'wind' },
    ],
    minis: [
      { name: 'Thornback Hulk', sprite: 'treant', kind: 'physical', element: 'earth' },
      { name: 'Verdant Stalker', sprite: 'orc', kind: 'hybrid', element: 'wind' },
    ],
    boss: { name: 'Sylvanus, Blighted Elder', sprite: 'treant', kind: 'hybrid', element: 'earth' },
    recruit: {
      id: 'hero_forest',
      name: 'Lyra',
      title: 'Verdant Ranger',
      baseClass: 'ranged',
      sprite: 'hero_forest',
      weaponName: 'Longbow',
      element: 'wind',
      passive: {
        id: 'uc_forest',
        name: 'Canopy Agility',
        rank: 1,
        stat: { evadeBonus: 12, accBonus: 10 },
        desc: '+12% Evasion & +10% ACC.',
      },
      skill: {
        id: 'us_forest',
        name: 'Gale Piercer',
        type: 'normal',
        damageType: 'physical',
        element: 'wind',
        rank: 1,
        mult: 1.32,
        acc: 99,
        armorPierce: 0.4,
        fx: 'wind',
        desc: '132% Wind arrow ignoring 40% Phys DEF.',
      },
    },
  },
  {
    id: 'swamp',
    name: 'Mire of Sorrow',
    theme: 'swamp',
    reqLevel: 30,
    floors: 3,
    baseW: 40,
    baseH: 30,
    mobsPerFloor: [18, 24, 28],
    minisPerFloor: [1, 2, 3],
    wall: '#2b3d28',
    wallTop: '#435e3e',
    floorA: '#182118',
    floorB: '#1c2920',
    accent: '#a5ff70',
    prop: 'pool',
    defaultElement: 'water',
    storyIn:
      'Act IV — Drowned Secrets: Cultists channel dark alchemy in the venomous bog, feeding power to an ancient cemetery.',
    storyFloors: [
      'Alchemist Causeway: Bubbling vats bleed emerald toxin across sunken flagstones.',
      'Cauldron Basin: Mist parts around Miremother Vexia’s ritual sanctum.',
    ],
    storyOut:
      'Miremother Vexia falls, exposing a stone causeway into Hollowbone Necropolis.',
    mobs: [
      { name: 'Mire Slime', sprite: 'bog_slime', kind: 'elemental', element: 'water' },
      { name: 'Swamp Brute', sprite: 'orc', kind: 'physical', element: 'earth' },
      { name: 'Mire Wraith', sprite: 'wraith', kind: 'elemental', element: 'water' },
    ],
    minis: [
      { name: 'Plague Fiend', sprite: 'bog_slime', kind: 'elemental', element: 'water' },
      { name: 'Marsh Stalker', sprite: 'gargoyle', kind: 'hybrid', element: 'earth' },
    ],
    boss: { name: 'Miremother Vexia', sprite: 'boss', kind: 'elemental', element: 'water' },
    recruit: {
      id: 'hero_swamp',
      name: 'Morven',
      title: 'Plague Alchemist',
      baseClass: 'magic',
      sprite: 'hero_swamp',
      weaponName: 'Runed Wand',
      element: 'water',
      passive: {
        id: 'uc_swamp',
        name: 'Venom Brew',
        rank: 1,
        stat: { burnChance: 0.25, elemAtkPct: 0.08 },
        desc: '25% Burn chance on hit & +8% Elem ATK.',
      },
      skill: {
        id: 'us_swamp',
        name: 'Miasma Burst',
        type: 'normal',
        damageType: 'elemental',
        element: 'water',
        rank: 1,
        mult: 1.25,
        acc: 96,
        burn: 3,
        fx: 'poison',
        desc: '125% Water toxin blast inflicting Burn (3t).',
      },
    },
  },
  {
    id: 'cemetery',
    name: 'Hollowbone Necropolis',
    theme: 'cemetery',
    reqLevel: 40,
    floors: 4,
    baseW: 42,
    baseH: 32,
    mobsPerFloor: [18, 22, 26, 30],
    minisPerFloor: [1, 2, 2, 3],
    wall: '#363b47',
    wallTop: '#545c6e',
    floorA: '#181b21',
    floorB: '#1e222b',
    accent: '#70ffad',
    prop: 'grave',
    defaultElement: 'wind',
    storyIn:
      'Act V — The Risen Choir: Fallen champions rise from Hollowbone wearing the crest of Ironclad Bastion.',
    storyFloors: [
      'Weeping Cloister: Pale bells toll in an unnatural gale as grave spirits drift between headstones.',
      'Choir Catacombs: Hollow hymns resonate off cracked granite pillars.',
      'Bellfry of Ash: Lord Nazaroth conducts the silent legion from the high mausoleum.',
    ],
    storyOut:
      'Nazaroth falls silent. You claim the Royal Signet needed to breach Ironclad Bastion.',
    mobs: [
      { name: 'Risen Skeleton', sprite: 'skeleton', kind: 'physical', element: 'earth' },
      { name: 'Grave Wraith', sprite: 'wraith', kind: 'elemental', element: 'wind' },
      { name: 'Tomb Lich', sprite: 'lich', kind: 'elemental', element: 'water' },
    ],
    minis: [
      { name: 'Crypt Champion', sprite: 'knight', kind: 'hybrid', element: 'earth' },
      { name: 'Pale Cantor', sprite: 'lich', kind: 'elemental', element: 'wind' },
    ],
    boss: { name: 'Nazaroth, Lord of Graves', sprite: 'lich', kind: 'elemental', element: 'wind' },
    recruit: {
      id: 'hero_cem',
      name: 'Vesper',
      title: 'Soul Necromancer',
      baseClass: 'magic',
      sprite: 'hero_cem',
      weaponName: 'Grimoire',
      element: 'wind',
      passive: {
        id: 'uc_cem',
        name: 'Soul Siphon',
        rank: 1,
        stat: { lifesteal: 0.1, elemResBonus: 8 },
        desc: 'Heal 10% of skill dmg & +8% Elem Res.',
      },
      skill: {
        id: 'us_cem',
        name: 'Grave Harvest',
        type: 'normal',
        damageType: 'elemental',
        element: 'wind',
        rank: 1,
        mult: 1.24,
        acc: 97,
        lifesteal: 0.35,
        fx: 'drain',
        desc: '124% Wind drain healing 35% of dmg dealt.',
      },
    },
  },
  {
    id: 'castle',
    name: 'Ironclad Bastion',
    theme: 'castle',
    reqLevel: 50,
    floors: 4,
    baseW: 44,
    baseH: 34,
    mobsPerFloor: [20, 24, 28, 32],
    minisPerFloor: [1, 2, 2, 3],
    wall: '#453a4f',
    wallTop: '#6b5a7a',
    floorA: '#241b26',
    floorB: '#2b202e',
    accent: '#ffd452',
    prop: 'banner',
    defaultElement: 'fire',
    storyIn:
      "Act VI — The Usurper's Keep: Royal knights are enslaved by mind-control sigils forged in a secret subterranean lab.",
    storyFloors: [
      'Crimson Ward: Torn royal tapestries flank halls patrolled by cursed halberdiers.',
      'Inner Garrison: Arcane shackles pulse beneath the marble floor tiles.',
      'Throne Gallery: Regent Aurelius stands entranced before the shattered crown.',
    ],
    storyOut:
      'Regent Aurelius breaks free of his curse, revealing the hidden lift to Chronos Bio-Lab.',
    mobs: [
      { name: 'Cursed Knight', sprite: 'knight', kind: 'physical', element: 'neutral' },
      { name: 'Castle Gargoyle', sprite: 'gargoyle', kind: 'hybrid', element: 'earth' },
      { name: 'Court Warlock', sprite: 'wraith', kind: 'elemental', element: 'fire' },
    ],
    minis: [
      { name: 'Royal Guard', sprite: 'knight', kind: 'physical', element: 'earth' },
      { name: 'Tower Gargoyle', sprite: 'gargoyle', kind: 'hybrid', element: 'fire' },
    ],
    boss: { name: 'Regent Aurelius', sprite: 'boss', kind: 'hybrid', element: 'fire' },
    recruit: {
      id: 'hero_castle',
      name: 'Seraphine',
      title: 'Royal Paladin',
      baseClass: 'melee',
      sprite: 'hero_castle',
      weaponName: 'Warhammer',
      element: 'fire',
      passive: {
        id: 'uc_castle',
        name: 'Aegis Oath',
        rank: 1,
        stat: { physDefPct: 0.15, elemDefPct: 0.15, physAtkPct: 0.1 },
        desc: '+15% Phys/Elem DEF & +10% Phys ATK.',
      },
      skill: {
        id: 'us_castle',
        name: 'Radiant Smite',
        type: 'normal',
        damageType: 'hybrid',
        element: 'fire',
        rank: 1,
        mult: 1.38,
        acc: 98,
        lifesteal: 0.15,
        fx: 'smite',
        desc: '138% Fire hybrid strike & heals 15%.',
      },
    },
  },
  {
    id: 'lab',
    name: 'Chronos Bio-Lab',
    theme: 'lab',
    reqLevel: 60,
    floors: 4,
    baseW: 46,
    baseH: 36,
    mobsPerFloor: [20, 25, 30, 34],
    minisPerFloor: [2, 2, 3, 3],
    wall: '#2c4654',
    wallTop: '#487187',
    floorA: '#162129',
    floorB: '#1b2933',
    accent: '#3ec6ff',
    prop: 'vat',
    defaultElement: 'wind',
    storyIn:
      'Act VII — Forbidden Synthesis: Clockwork sentries and arcane reactors guard the bathysphere bound for the Sunken Trench.',
    storyFloors: [
      'Specimen Wing: Stasis vats hum behind riveted bulkheads as containment alarms blink.',
      'Reactor Conduit: Arcing plasma coils charge the steel walkway beneath your boots.',
      'Core Chamber: Omega Protocol-09 initializes full defensive lockdown.',
    ],
    storyOut:
      'Omega Protocol powers down, launching the bathysphere down to the Sunken Trench of Thalassa.',
    mobs: [
      { name: 'Chronos Bot', sprite: 'bot', kind: 'hybrid', element: 'earth' },
      { name: 'Plasma Wisp', sprite: 'wisp', kind: 'elemental', element: 'wind' },
      { name: 'Mutant Slime', sprite: 'slime', kind: 'elemental', element: 'water' },
    ],
    minis: [
      { name: 'Siege Automaton', sprite: 'bot', kind: 'physical', element: 'earth' },
      { name: 'Arcane Core', sprite: 'void', kind: 'elemental', element: 'wind' },
    ],
    boss: { name: 'Omega Protocol-09', sprite: 'bot', kind: 'hybrid', element: 'wind' },
    recruit: {
      id: 'hero_lab',
      name: 'Dr. Zeke',
      title: 'Techno-Machinist',
      baseClass: 'ranged',
      sprite: 'hero_lab',
      weaponName: 'Arcane Rifle',
      element: 'wind',
      passive: {
        id: 'uc_lab',
        name: 'Overclocked Optics',
        rank: 1,
        stat: { critBonus: 12, critDmgBonus: 0.18 },
        desc: '+12% Crit & +18% Crit Dmg.',
      },
      skill: {
        id: 'us_lab',
        name: 'Railgun Pierce',
        type: 'normal',
        damageType: 'hybrid',
        element: 'wind',
        rank: 1,
        mult: 1.4,
        acc: 98,
        armorPierce: 0.45,
        fx: 'snipe',
        desc: '140% Wind railgun shot ignoring 45% DEF.',
      },
    },
  },
  {
    id: 'sea',
    name: 'Sunken Trench of Thalassa',
    theme: 'sea',
    reqLevel: 70,
    floors: 4,
    baseW: 48,
    baseH: 36,
    mobsPerFloor: [22, 26, 30, 36],
    minisPerFloor: [2, 2, 3, 3],
    wall: '#194b5e',
    wallTop: '#2a7996',
    floorA: '#0e2530',
    floorB: '#112d3b',
    accent: '#4fd6cf',
    prop: 'coral',
    defaultElement: 'water',
    storyIn:
      'Act VIII — Beneath the Tide: Abyssal leviathans guard the First Primeval Shard inside the sunken sea temple.',
    storyFloors: [
      'Coral Antechamber: Bioluminescent reefs illuminate drowned statues of sea kings.',
      'Pressure Vault: Crushing currents rattle ancient bronze aqueducts.',
      'Empress Sanctum: Thalassa commands the abyssal tide from a pearl dais.',
    ],
    storyOut:
      'Thalassa yields the Primeval Shard, warping you to the Sunbleached Sandvault.',
    mobs: [
      { name: 'Abyssal Kraken', sprite: 'sea_beast', kind: 'hybrid', element: 'water' },
      { name: 'Tide Elemental', sprite: 'wisp', kind: 'elemental', element: 'water' },
      { name: 'Drowned Knight', sprite: 'knight', kind: 'physical', element: 'water' },
    ],
    minis: [
      { name: 'Trench Leviathan', sprite: 'sea_beast', kind: 'hybrid', element: 'water' },
      { name: 'Siren Archon', sprite: 'wraith', kind: 'elemental', element: 'wind' },
    ],
    boss: { name: 'Thalassa, Tide Empress', sprite: 'boss', kind: 'elemental', element: 'water' },
    recruit: {
      id: 'hero_sea',
      name: 'Nerissa',
      title: 'Tide Lancer',
      baseClass: 'melee',
      sprite: 'hero_sea',
      weaponName: 'Greatspear',
      element: 'water',
      passive: {
        id: 'uc_sea',
        name: 'Flowing Guard',
        rank: 1,
        stat: { evadeBonus: 10, physAtkPct: 0.15 },
        desc: '+10% Evasion & +15% Phys ATK.',
      },
      skill: {
        id: 'us_sea',
        name: 'Riptide Thrust',
        type: 'normal',
        damageType: 'hybrid',
        element: 'water',
        rank: 1,
        mult: 1.34,
        acc: 97,
        ranged: true,
        fx: 'wave',
        desc: '134% Water tidal wave spear (ranged).',
      },
    },
  },
  {
    id: 'ruins',
    name: 'Sunbleached Sandvault',
    theme: 'ruins',
    reqLevel: 80,
    floors: 5,
    baseW: 50,
    baseH: 38,
    mobsPerFloor: [22, 26, 30, 34, 38],
    minisPerFloor: [2, 2, 3, 3, 4],
    wall: '#6e5530',
    wallTop: '#9e7c49',
    floorA: '#302516',
    floorB: '#382b1a',
    accent: '#ffcf6b',
    prop: 'pillar',
    defaultElement: 'earth',
    storyIn:
      'Act IX — Memory of Kings: Ancient desert ruins seal the Planar Gate between the mortal world and Hell.',
    storyFloors: [
      'Hall of Scarabs: Shifting dunes pour through collapsed sandstone arches.',
      'Obelisk Court: Sun-glyphs blaze softly across weathered limestone.',
      'Buried Treasury: Gilded sentinels wake from a thousand-year slumber.',
      'Solar Chamber: Eternal Pharaoh Khepri guards the Planar Gate.',
    ],
    storyOut:
      'Pharaoh Khepri crumbles, opening the Planar Gate straight into Cinderpit Inferno.',
    mobs: [
      { name: 'Risen Mummy', sprite: 'mummy', kind: 'physical', element: 'earth' },
      { name: 'Sand Golem', sprite: 'golem', kind: 'physical', element: 'earth' },
      { name: 'Solar Wisp', sprite: 'imp', kind: 'elemental', element: 'fire' },
    ],
    minis: [
      { name: 'Anubis Sentinel', sprite: 'knight', kind: 'hybrid', element: 'earth' },
      { name: 'Dune Lich', sprite: 'lich', kind: 'elemental', element: 'wind' },
    ],
    boss: { name: 'Khepri, Eternal Pharaoh', sprite: 'boss', kind: 'hybrid', element: 'earth' },
    recruit: {
      id: 'hero_ruins',
      name: 'Zahir',
      title: 'Dune Stalker',
      baseClass: 'ranged',
      sprite: 'hero_ruins',
      weaponName: 'Crossbow',
      element: 'earth',
      passive: {
        id: 'uc_ruins',
        name: 'Mirage Step',
        rank: 1,
        stat: { evadeBonus: 14, critBonus: 10 },
        desc: '+14% Evasion & +10% Crit.',
      },
      skill: {
        id: 'us_ruins',
        name: 'Sunburst Bolt',
        type: 'normal',
        damageType: 'hybrid',
        element: 'fire',
        rank: 1,
        mult: 1.36,
        acc: 98,
        burn: 2,
        fx: 'fire',
        desc: '136% Fire bolt inflicting Burn (2t).',
      },
    },
  },
  {
    id: 'hell',
    name: 'Cinderpit Inferno',
    theme: 'hell',
    reqLevel: 90,
    floors: 5,
    baseW: 52,
    baseH: 40,
    mobsPerFloor: [24, 28, 32, 36, 40],
    minisPerFloor: [2, 3, 3, 4, 4],
    wall: '#541b24',
    wallTop: '#852b39',
    floorA: '#210d11',
    floorB: '#291015',
    accent: '#ff6b35',
    prop: 'lava',
    defaultElement: 'fire',
    storyIn:
      'Act X — Crucible of Ash: In the depths of Hell, Archfiend Azazel guards the Key of Ascension to Heaven.',
    storyFloors: [
      'Brimstone Bridge: Magma fissures split the basalt path beneath swirling cinders.',
      'Ashen Foundry: Demon smiths temper cursed steel over roaring pits.',
      'Abyssal Crucible: Heat warps the air as infernal warlocks chant in unison.',
      'Throne of Cinders: Archfiend Azazel unfurls burning wings.',
    ],
    storyOut:
      'Azazel falls! Golden wings lift you upward toward the corrupted Celestial Spire.',
    mobs: [
      { name: 'Hellfire Imp', sprite: 'imp', kind: 'elemental', element: 'fire' },
      { name: 'Abyssal Knight', sprite: 'knight', kind: 'hybrid', element: 'fire' },
      { name: 'Void Demon', sprite: 'void', kind: 'elemental', element: 'earth' },
    ],
    minis: [
      { name: 'Pit Behemoth', sprite: 'orc', kind: 'hybrid', element: 'earth' },
      { name: 'Infernal Warlock', sprite: 'lich', kind: 'elemental', element: 'fire' },
    ],
    boss: { name: 'Azazel, Cinder Archfiend', sprite: 'boss', kind: 'hybrid', element: 'fire' },
    recruit: {
      id: 'hero_hell',
      name: 'Ignis',
      title: 'Hellfire Reaver',
      baseClass: 'melee',
      sprite: 'hero_hell',
      weaponName: 'Battleaxe',
      element: 'fire',
      passive: {
        id: 'uc_hell',
        name: 'Infernal Fury',
        rank: 1,
        stat: { physAtkPct: 0.18, critBonus: 10 },
        desc: '+18% Phys ATK & +10% Crit.',
      },
      skill: {
        id: 'us_hell',
        name: 'Hellcleaver',
        type: 'normal',
        damageType: 'hybrid',
        element: 'fire',
        rank: 1,
        mult: 1.45,
        acc: 96,
        burn: 3,
        fx: 'cleave',
        desc: '145% Fire cleave inflicting Burn (3t).',
      },
    },
  },
  {
    id: 'heaven',
    name: 'Celestial Spire of Aethelgard',
    theme: 'heaven',
    reqLevel: 100,
    floors: 5,
    baseW: 54,
    baseH: 42,
    mobsPerFloor: [26, 30, 34, 38, 42],
    minisPerFloor: [2, 3, 3, 4, 4],
    wall: '#596387',
    wallTop: '#8c9bd1',
    floorA: '#23283d',
    floorB: '#2b314a',
    accent: '#fff0a8',
    prop: 'cloud',
    defaultElement: 'wind',
    storyIn:
      'Finale — Dawn of Eternity: Corrupted seraphs guard the Astral Throne. Purge Metatron to restore harmony across all realms!',
    storyFloors: [
      'Cloudwalk Promenade: Gilded marble floats above a boundless violet sky.',
      'Hall of Halos: Shattered starlight reflects across silent celestial mirrors.',
      'Choir of Dawn: Corrupted archons bar the climb to the summit.',
      'Astral Throne: Metatron awaits where fire and storm meet eternity.',
    ],
    storyOut:
      'Light floods every realm from Ashenveil City to the Celestial Spire. Harmony is restored across eternity!',
    mobs: [
      { name: 'Astral Sentinel', sprite: 'seraph', kind: 'hybrid', element: 'wind' },
      { name: 'Radiant Wisp', sprite: 'wisp', kind: 'elemental', element: 'fire' },
      { name: 'Void Seraph', sprite: 'void', kind: 'elemental', element: 'water' },
    ],
    minis: [
      { name: 'Throne Guardian', sprite: 'seraph', kind: 'hybrid', element: 'earth' },
      { name: 'Eclipse Archon', sprite: 'lich', kind: 'elemental', element: 'wind' },
    ],
    boss: { name: 'Metatron, Fallen Seraph', sprite: 'seraph', kind: 'hybrid', element: 'wind' },
    recruit: {
      id: 'hero_heaven',
      name: 'Aurelia',
      title: 'Celestial Seraph',
      baseClass: 'magic',
      sprite: 'hero_heaven',
      weaponName: 'Astral Orb',
      element: 'wind',
      passive: {
        id: 'uc_heaven',
        name: 'Divine Halo',
        rank: 1,
        stat: { startShield: 0.28, elemAtkPct: 0.15 },
        desc: 'Start with 28% HP Shield & +15% Elem ATK.',
      },
      skill: {
        id: 'us_heaven',
        name: 'Starlight Judgment',
        type: 'normal',
        damageType: 'elemental',
        element: 'fire',
        rank: 1,
        mult: 1.5,
        acc: 100,
        healPct: 0.1,
        fx: 'radiant',
        desc: '150% Fire radiant pillar healing 10% HP!',
      },
    },
  },
];

export const OUROBOROS_PALACE = {
  id: 'ouroboros',
  name: 'Ouroboros Palace',
  reqLevel: 25,
  maxFloors: 150,
  storyIn:
    'Endless Sanctum — Ouroboros Palace: Beyond time coils a 150-floor spire where every Realm Boss manifests at peak power with shifting elements. Defeat each guardian to claim a Treasure Chest and push your local record ever higher.',
  storyComplete:
    'Floor 150 Conquered! You broke the infinite coil of Ouroboros Palace and etched your name into eternal legend.',
  wall: '#3d244d',
  wallTop: '#7a4a99',
  floorA: '#171024',
  floorB: '#211633',
};

export const MONSTER_PASSIVES: Record<MonsterKind, MonsterPassive[]> = {
  physical: [
    { name: 'Thick Carapace', desc: 'Reduces incoming physical damage by 14%.' },
    { name: 'Brutal Ferocity', desc: '+15% Physical Attack power.' },
    { name: 'Thorns Mail', desc: 'Reflects 10% close melee damage back.' },
    { name: 'Bloodied Rage', desc: '+25% Physical Attack below 50% HP.' },
  ],
  elemental: [
    { name: 'Arcane Shell', desc: 'Starts battle with an elemental barrier.' },
    { name: 'Searing Aura', desc: 'Skills have 25% chance to inflict Burn.' },
    { name: 'Mana Siphon', desc: 'Heals 18% of elemental damage dealt.' },
    { name: 'Unstable Core', desc: '+22% Elemental power below 50% HP.' },
  ],
  hybrid: [
    { name: 'Twin Aspect', desc: '+10% Phys & Elem Attack power.' },
    { name: 'Runic Plate', desc: 'Reduces all incoming damage by 10%.' },
    { name: 'Arcane Shell', desc: 'Starts battle with an elemental barrier.' },
    { name: 'Bloodied Rage', desc: '+22% Attack below 50% HP.' },
  ],
};

export interface RarityDef {
  key: RarityKey;
  label: string;
  textClass: string;
  borderClass: string;
  hex: string;
  mult: number;
  priceMult: number;
}

export const RARITIES: RarityDef[] = [
  {
    key: 'common',
    label: 'Common',
    textClass: 'text-[#cfd4dc]',
    borderClass: 'border-[#5b6170]',
    hex: '#cfd4dc',
    mult: 1,
    priceMult: 1,
  },
  {
    key: 'uncommon',
    label: 'Uncommon',
    textClass: 'text-[#59e388]',
    borderClass: 'border-[#2f8a52]',
    hex: '#59e388',
    mult: 1.25,
    priceMult: 1.6,
  },
  {
    key: 'rare',
    label: 'Rare',
    textClass: 'text-[#4da6ff]',
    borderClass: 'border-[#2d6ca8]',
    hex: '#4da6ff',
    mult: 1.55,
    priceMult: 2.5,
  },
  {
    key: 'epic',
    label: 'Epic',
    textClass: 'text-[#c76bff]',
    borderClass: 'border-[#7b3ba8]',
    hex: '#c76bff',
    mult: 1.95,
    priceMult: 4,
  },
  {
    key: 'legendary',
    label: 'Legendary',
    textClass: 'text-[#ff9d3b]',
    borderClass: 'border-[#b56822]',
    hex: '#ff9d3b',
    mult: 2.45,
    priceMult: 6.5,
  },
];

export const RARITY_BY_KEY: Record<RarityKey, RarityDef> = {
  common: RARITIES[0],
  uncommon: RARITIES[1],
  rare: RARITIES[2],
  epic: RARITIES[3],
  legendary: RARITIES[4],
};

export const CHANGELOG = [
  {
    ver: 'v3.0 — Ouroboros, Elements & 32×32 HD Pixel Overhaul',
    why: 'Major portrait Android evolution expanding visual fidelity, elemental strategy, gear crafting, and endgame replayability.',
    fix: 'Doubled procedural pixel resolution to 32×32 with textured exploration tiles & object sprites; added melee dash-return, magic casting circles, and ranged loading animations plus skill-accurate VFX; locked app to Portrait mode; split Physical/Elemental ATK & DEF with 5-element reactions (Neutral, Fire, Water, Wind, Earth); added 2-element imbued/amplifier weapons, Upper/Body/Lower armor slots, Elemental Core forging (5–20% drop rate, cost = Lv/2); STR/INT status resist (50% @ 150) & DEX extra attack (75% @ 150); 3 stat pts/level; revised Lv3/Lv5 Add-or-Upgrade Skill Mastery; Lv1–100 sequential realm progression with level-capped mobs & themed skills; and the 150-floor Ouroboros Palace boss gauntlet with local record snapshots.',
  },
  {
    ver: 'v2.1 — Android Offline Edition',
    why: 'Rebuilt for standalone Android play with strict device-only storage and touch ergonomics.',
    fix: 'Offline Service Worker precaching, dual IndexedDB + localStorage persistence with zero cloud sync, hold-to-walk thumb D-pad, haptics, safe-area layout, and validated JSON save export/import.',
  },
];
