import {
  ARMOR_SLOT_INFO,
  CLASS_INFO,
  CLASS_PASSIVES,
  DUNGEON_MONSTER_SKILLS,
  DUNGEONS,
  ELEMENT_INFO,
  MONSTER_PASSIVES,
  NON_NEUTRAL_ELEMENTS,
  OUROBOROS_PALACE,
  RARITIES,
  STARTER_SKILLS,
} from './data';
import type {
  ArmorItem,
  ArmorSlot,
  DerivedStats,
  DungeonDef,
  ElementType,
  FloorBuff,
  GameItem,
  GameState,
  HealingItem,
  Hero,
  HeroClass,
  Monster,
  MonsterRank,
  MonsterTemplate,
  OuroborosGearSnapshot,
  OuroborosRecord,
  Passive,
  Skill,
  SkillFx,
  StatBlock,
  WeaponItem,
} from './types';

export const randInt = (a: number, b: number): number =>
  Math.floor(Math.random() * (b - a + 1)) + a;

export const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

export const uid = (): string => 'id_' + Math.random().toString(36).slice(2, 10);

/** Smooth polynomial XP curve playable all the way to Lv.100+ */
export const xpForNextLevel = (lv: number): number =>
  Math.floor(45 + (lv - 1) * 32 + Math.pow(Math.max(0, lv - 1), 1.55) * 8);

export interface DifficultyInfo {
  level: number;
  enemyHpMult: number;
  enemyAtkMult: number;
  enemyDefMult: number;
  rewardMult: number;
  luckBonus: number;
  label: string;
}

export function getDiffStats(difficulty = 1): DifficultyInfo {
  const d = Math.max(1, Math.min(10, Math.round(difficulty || 1)));
  return {
    level: d,
    enemyHpMult: +(1 + (d - 1) * 0.25).toFixed(2),
    enemyAtkMult: +(1 + (d - 1) * 0.2).toFixed(2),
    enemyDefMult: +(1 + (d - 1) * 0.16).toFixed(2),
    rewardMult: +(1 + (d - 1) * 0.15).toFixed(2),
    luckBonus: (d - 1) * 3,
    label:
      d === 1
        ? 'Story'
        : d <= 3
          ? 'Adventurer'
          : d <= 5
            ? 'Veteran'
            : d <= 7
              ? 'Heroic'
              : d <= 9
                ? 'Brutal'
                : 'Nightmare',
  };
}

/** Elemental Core drop rate from Boss / Mini-Boss: starts at 5%, boosted by LUK, max 20% */
export function getElementalCoreDropChance(luk: number, isLuckChosen = false): number {
  return Math.min(20, +(5 + Math.max(0, luk) * 0.2 + (isLuckChosen ? 2.5 : 0)).toFixed(1));
}

/** Upgrade cost in Elemental Cores = current equipment level divided by 2 (min 1) */
export function getEquipmentUpgradeCost(level: number): number {
  return Math.max(1, Math.floor(Math.max(1, level) / 2));
}

export function formatWeaponDesc(w: WeaponItem): string {
  const parts: string[] = [];
  if (w.physAtk > 0) parts.push(`+${w.physAtk} P.ATK`);
  if (w.elemAtk > 0) parts.push(`+${w.elemAtk} E.ATK`);
  if (w.crit > 0) parts.push(`+${w.crit}% Crit`);
  if (w.elements.length > 0 && w.elemBonusPct > 0) {
    const elNames = w.elements.map((e) => ELEMENT_INFO[e].label).join('/');
    parts.push(
      w.elementMode === 'amplify'
        ? `Amp ${elNames} +${w.elemBonusPct}%`
        : `Imbue ${elNames} +${w.elemBonusPct}%`
    );
  }
  (['str', 'dex', 'int', 'luk'] as const).forEach((k) => {
    const v = w.bonusStat[k];
    if (v && v > 0) parts.push(`+${v} ${k.toUpperCase()}`);
  });
  const tag = w.upgradeCount > 0 ? ` (+${w.upgradeCount})` : '';
  return `Lv.${w.level}${tag} ${CLASS_INFO[w.classReq].name} (${w.weaponType}). ${parts.join(', ')}.`;
}

export function formatArmorDesc(a: ArmorItem): string {
  const parts: string[] = [];
  if (a.physDef > 0) parts.push(`+${a.physDef} P.DEF`);
  if (a.elemDef > 0) parts.push(`+${a.elemDef} E.DEF`);
  if (a.hp > 0) parts.push(`+${a.hp} Max HP`);
  const tag = a.upgradeCount > 0 ? ` (+${a.upgradeCount})` : '';
  return `Lv.${a.level}${tag} ${ARMOR_SLOT_INFO[a.slot].label} Armor. ${parts.join(', ')}.`;
}

/** Upgrade ONLY existing stats (> 0). Never adds new stats or new elements. */
export function previewUpgradedItem<T extends WeaponItem | ArmorItem>(item: T): T {
  const rar = RARITIES.find((r) => r.key === item.rarity) || RARITIES[0];
  const scale = rar.mult;

  if (item.kind === 'weapon') {
    const nextBonus: Partial<StatBlock> = {};
    (['str', 'dex', 'int', 'luk'] as const).forEach((k) => {
      const cur = item.bonusStat[k];
      if (typeof cur === 'number' && cur > 0) {
        nextBonus[k] = cur + Math.max(1, Math.round(scale * 0.8));
      }
    });
    const next: WeaponItem = {
      ...item,
      level: item.level + 1,
      upgradeCount: (item.upgradeCount || 0) + 1,
      physAtk:
        item.physAtk > 0
          ? item.physAtk + Math.max(2, Math.round(item.physAtk * 0.08 + 1.5 * scale))
          : 0,
      elemAtk:
        item.elemAtk > 0
          ? item.elemAtk + Math.max(2, Math.round(item.elemAtk * 0.08 + 1.5 * scale))
          : 0,
      crit: item.crit > 0 ? Math.min(35, item.crit + ((item.upgradeCount + 1) % 2 === 1 ? 1 : 0)) : 0,
      elemBonusPct:
        item.elemBonusPct > 0 && item.elements.length > 0
          ? Math.min(80, item.elemBonusPct + 2)
          : item.elemBonusPct,
      bonusStat: nextBonus,
      price: Math.round(item.price * 1.12),
    };
    next.desc = formatWeaponDesc(next);
    return next as T;
  }

  const next: ArmorItem = {
    ...item,
    level: item.level + 1,
    upgradeCount: (item.upgradeCount || 0) + 1,
    physDef:
      item.physDef > 0
        ? item.physDef + Math.max(1, Math.round(item.physDef * 0.08 + scale))
        : 0,
    elemDef:
      item.elemDef > 0
        ? item.elemDef + Math.max(1, Math.round(item.elemDef * 0.08 + scale))
        : 0,
    hp: item.hp > 0 ? item.hp + Math.max(4, Math.round(item.hp * 0.08 + 3 * scale)) : 0,
    price: Math.round(item.price * 1.12),
  };
  next.desc = formatArmorDesc(next);
  return next as T;
}

export function rollRarity(
  floor = 1,
  luck = 0,
  isLuck = false,
  minTier = 0,
  difficulty = 1
) {
  const r =
    Math.random() * 100 +
    luck * 1.15 +
    getDiffStats(difficulty).luckBonus +
    (isLuck ? 14 : 0) +
    (floor - 1) * 11;
  const tier = r > 125 ? 4 : r > 103 ? 3 : r > 80 ? 2 : r > 52 ? 1 : 0;
  return RARITIES[Math.min(4, Math.max(tier, minTier))];
}

function rollWeaponElements(rarityIdx: number, cls: HeroClass, forcedElement?: ElementType | null): ElementType[] {
  if (forcedElement && forcedElement !== 'neutral') {
    const out: ElementType[] = [forcedElement];
    if (rarityIdx >= 3 && Math.random() < 0.45) {
      const others = NON_NEUTRAL_ELEMENTS.filter((e) => e !== forcedElement);
      out.push(pick(others));
    }
    return out;
  }
  const oneChance = cls === 'magic' ? 0.55 + rarityIdx * 0.12 : 0.35 + rarityIdx * 0.15;
  if (Math.random() > oneChance) return [];
  const first = pick(NON_NEUTRAL_ELEMENTS);
  const twoChance = rarityIdx >= 4 ? 0.65 : rarityIdx === 3 ? 0.42 : rarityIdx === 2 ? 0.2 : 0;
  if (Math.random() < twoChance) {
    const others = NON_NEUTRAL_ELEMENTS.filter((e) => e !== first);
    return [first, pick(others)];
  }
  return [first];
}

export function generateWeapon(
  floor: number,
  lv: number,
  cls: HeroClass,
  luk: number,
  isLuck: boolean,
  minR = 0,
  forcedType: string | null = null,
  difficulty = 1,
  forcedElement: ElementType | null = null
): WeaponItem {
  const rar = rollRarity(floor, luk, isLuck, minR, difficulty);
  const ri = RARITIES.indexOf(rar);
  const wt = forcedType || pick(CLASS_INFO[cls].weaponTypes);
  const pre = ['Rusty', 'Tempered', 'Runed', 'Abyssal', 'Celestial'];
  const suf = ['of Might', 'of Precision', 'of Fury', 'of Fortune'];
  const basePower = Math.round(
    (6 + floor * 2) * rar.mult * (1 + (floor - 1) * 0.18) * (1 + (lv - 1) * 0.14)
  );
  const elements = rollWeaponElements(ri, cls, forcedElement).slice(0, 2);
  const hasEl = elements.length > 0;
  const elementMode: WeaponItem['elementMode'] = !hasEl
    ? 'none'
    : cls === 'magic'
      ? 'amplify'
      : 'imbue';
  const elemBonusPct = !hasEl
    ? 0
    : cls === 'magic'
      ? [14, 20, 26, 34, 42][ri]
      : [12, 16, 22, 28, 35][ri];

  const physAtk = cls === 'magic' ? 0 : basePower;
  const elemAtk =
    cls === 'magic'
      ? basePower
      : hasEl
        ? Math.max(2, Math.round(basePower * (0.3 + ri * 0.06)))
        : 0;

  const crit = [2, 4, 7, 10, 14][ri];
  const sb = ri >= 1 ? Math.max(1, Math.round(lv * 0.35 * rar.mult)) : 0;
  const mk: keyof StatBlock = cls === 'melee' ? 'str' : cls === 'ranged' ? 'dex' : 'int';
  const elPrefix = hasEl ? `${ELEMENT_INFO[elements[0]].label}-` : '';

  const item: WeaponItem = {
    id: uid(),
    kind: 'weapon',
    classReq: cls,
    weaponType: wt,
    name: `${pre[ri]} ${elPrefix}${wt}${ri >= 2 ? ' ' + pick(suf) : ''}`,
    rarity: rar.key,
    rarityLabel: rar.label,
    level: Math.max(1, lv),
    upgradeCount: 0,
    floorFound: floor,
    physAtk,
    elemAtk,
    crit,
    elements,
    elementMode,
    elemBonusPct,
    bonusStat: sb ? { [mk]: sb } : {},
    price: Math.round((32 + lv * 14 + floor * 18) * rar.priceMult),
    desc: '',
  };
  item.desc = formatWeaponDesc(item);
  return item;
}

export function generateArmor(
  floor: number,
  lv: number,
  luk: number,
  isLuck: boolean,
  minR = 0,
  difficulty = 1,
  forcedSlot: ArmorSlot | null = null
): ArmorItem {
  const slot: ArmorSlot = forcedSlot || pick<ArmorSlot>(['upper', 'body', 'lower']);
  const rar = rollRarity(floor, luk, isLuck, minR, difficulty);
  const ri = RARITIES.indexOf(rar);
  const bases = ARMOR_SLOT_INFO[slot].bases;
  const base =
    bases[Math.min(4, Math.max(0, Math.floor((floor - 1) / 2) + (Math.random() > 0.5 ? 1 : 0)))];

  // Slot budget weights so 3 pieces together feel crisp and distinct
  const slotDefW = slot === 'body' ? 0.52 : slot === 'lower' ? 0.3 : 0.26;
  const slotHpW = slot === 'body' ? 0.5 : slot === 'lower' ? 0.28 : 0.26;
  const totalDef = (5 + floor * 2.2) * rar.mult * (1 + (floor - 1) * 0.16) * (1 + (lv - 1) * 0.13);
  const physBias = slot === 'upper' ? 0.42 : slot === 'body' ? 0.58 : 0.5;
  const physDef = Math.max(1, Math.round(totalDef * slotDefW * (physBias + (Math.random() * 0.2 - 0.1))));
  const elemDef = Math.max(
    1,
    Math.round(totalDef * slotDefW * (1 - physBias + (Math.random() * 0.2 - 0.1)))
  );
  const hp = Math.max(4, Math.round((16 + floor * 9) * slotHpW * rar.mult * (1 + (lv - 1) * 0.13)));
  const pre = ['Worn', 'Sturdy', 'Blessed', 'Phantom', 'Sovereign'];

  const item: ArmorItem = {
    id: uid(),
    kind: 'armor',
    slot,
    name: `${pre[ri]} ${base}`,
    rarity: rar.key,
    rarityLabel: rar.label,
    level: Math.max(1, lv),
    upgradeCount: 0,
    floorFound: floor,
    physDef,
    elemDef,
    hp,
    price: Math.round((24 + lv * 10 + floor * 12) * rar.priceMult),
    desc: '',
  };
  item.desc = formatArmorDesc(item);
  return item;
}

export function createStarterEquipment(cls: HeroClass, forcedWeapon?: string, forcedEl?: ElementType) {
  const upperNames: Record<HeroClass, string> = {
    melee: 'Basic Iron Cap',
    ranged: 'Basic Scout Hood',
    magic: 'Basic Apprentice Hat',
  };
  const bodyNames: Record<HeroClass, string> = {
    melee: 'Basic Iron Brigandine',
    ranged: 'Basic Leather Jerkin',
    magic: 'Basic Initiate Robe',
  };
  const lowerNames: Record<HeroClass, string> = {
    melee: 'Basic Steel Greaves',
    ranged: 'Basic Ranger Boots',
    magic: 'Basic Cloth Leggings',
  };
  const makeBasicArmor = (slot: ArmorSlot, name: string, pDef: number, eDef: number, hp: number): ArmorItem => {
    const a: ArmorItem = {
      id: uid(),
      kind: 'armor',
      slot,
      name,
      rarity: 'common',
      rarityLabel: 'Common',
      level: 1,
      upgradeCount: 0,
      floorFound: 1,
      physDef: pDef,
      elemDef: eDef,
      hp,
      price: 18,
      desc: '',
    };
    a.desc = formatArmorDesc(a);
    return a;
  };

  const w = generateWeapon(
    1,
    1,
    cls,
    0,
    false,
    0,
    forcedWeapon || CLASS_INFO[cls].weaponTypes[0],
    1,
    forcedEl || null
  );

  return {
    weapon: w,
    armorUpper: makeBasicArmor(
      'upper',
      upperNames[cls],
      cls === 'melee' ? 2 : 1,
      cls === 'magic' ? 3 : 1,
      6
    ),
    armorBody: makeBasicArmor(
      'body',
      bodyNames[cls],
      cls === 'melee' ? 4 : cls === 'ranged' ? 3 : 2,
      cls === 'magic' ? 4 : 2,
      12
    ),
    armorLower: makeBasicArmor(
      'lower',
      lowerNames[cls],
      cls === 'melee' ? 3 : 2,
      cls === 'magic' ? 3 : 1,
      8
    ),
  };
}

export function generateHealingItem(floor: number, lv: number): HealingItem {
  const t = Math.min(3, Math.max(1, Math.ceil(floor / 2) + (Math.random() < 0.25 ? 1 : 0)));
  const defs = [
    null,
    { name: 'Minor Healing Potion', rarity: 'common' as const, heal: 48 + lv * 10, price: 24 },
    { name: 'Greater Crimson Vial', rarity: 'uncommon' as const, heal: 96 + lv * 16, price: 52 },
    { name: 'Elixir of Renewal', rarity: 'rare' as const, heal: 185 + lv * 24, price: 95 },
  ];
  const d = defs[t]!;
  const r = RARITIES.find((x) => x.key === d.rarity)!;
  return {
    id: uid(),
    kind: 'healing',
    name: d.name,
    rarity: r.key,
    rarityLabel: r.label,
    heal: d.heal,
    price: d.price,
    qty: 1,
    desc: `Restores ${d.heal} HP. Usable in combat & exploration.`,
  };
}

export function generateStoreOrLootItem(
  fl: number,
  lv: number,
  cls: HeroClass,
  luk: number,
  isLuck: boolean,
  forceEq = false,
  difficulty = 1
): GameItem {
  const eq = forceEq ? 100 : Math.min(54, 26 + luk * 0.9 + (isLuck ? 8 : 0) + (fl - 1) * 3);
  if (Math.random() * 100 < eq) {
    return Math.random() < 0.44
      ? generateWeapon(fl, lv, cls, luk, isLuck, 0, null, difficulty)
      : generateArmor(fl, lv, luk, isLuck, 0, difficulty);
  }
  return generateHealingItem(fl, lv);
}

export function generateFloorBuffs(cls: HeroClass): FloorBuff[] {
  const pools: Record<HeroClass, Omit<FloorBuff, 'id'>[]> = {
    melee: [
      { name: 'Titan Strength', effect: { physAtkPct: 0.16 }, desc: '+16% Phys ATK on this floor.' },
      { name: 'Iron Bulwark', effect: { physDefPct: 0.22, elemDefPct: 0.14 }, desc: '+22% Phys DEF & +14% Elem DEF.' },
      { name: 'Vampiric Edge', effect: { lifesteal: 0.1 }, desc: 'Heal 10% dmg dealt.' },
      { name: 'Warlord Vigor', effect: { hpPct: 0.22 }, desc: '+22% Max HP & heal.' },
      { name: 'Savage Momentum', effect: { critBonus: 12 }, desc: '+12% Crit Chance.' },
      { name: 'Stone Skin', effect: { dmgRed: 0.12 }, desc: 'Take 12% less dmg.' },
      { name: 'Battle Cry', effect: { startCharge: 3 }, desc: 'Start fights with +3 Charge.' },
    ],
    ranged: [
      { name: 'Eagle Eye', effect: { critBonus: 14 }, desc: '+14% Crit Chance.' },
      { name: 'Windstride', effect: { evadeBonus: 12, extraAtkBonus: 8 }, desc: '+12% Evasion & +8% Extra Atk.' },
      { name: 'Piercing Quiver', effect: { physAtkPct: 0.16 }, desc: '+16% Phys ATK.' },
      { name: 'Lethal Precision', effect: { critDmgBonus: 0.3 }, desc: '+30% Crit Damage.' },
      { name: 'Scout Vitality', effect: { hpPct: 0.18 }, desc: '+18% Max HP & heal.' },
      { name: 'Quick Reflex', effect: { startCharge: 3 }, desc: 'Start fights with +3 Charge.' },
      { name: 'Hunter Recovery', effect: { postHeal: 0.12 }, desc: 'Heal 12% HP after battle.' },
    ],
    magic: [
      { name: 'Arcane Surge', effect: { elemAtkPct: 0.18 }, desc: '+18% Elem ATK.' },
      { name: 'Astral Barrier', effect: { startShield: 0.24 }, desc: 'Start fights with 24% Shield.' },
      { name: 'Mana Font', effect: { startCharge: 4 }, desc: 'Start fights with +4 Charge.' },
      { name: 'Pyromancer Spark', effect: { burnChance: 0.3 }, desc: '30% Burn chance.' },
      { name: 'Runic Ward', effect: { dmgRed: 0.12, elemDefPct: 0.18 }, desc: '-12% dmg taken & +18% Elem DEF.' },
      { name: 'Spellweaver Crit', effect: { critBonus: 12 }, desc: '+12% Crit Chance.' },
      { name: 'Soul Mend', effect: { postHeal: 0.12 }, desc: 'Heal 12% HP after battle.' },
    ],
  };
  return [...pools[cls]]
    .sort(() => Math.random() - 0.5)
    .slice(0, 5)
    .map((b) => ({ ...b, id: uid() }));
}

/* =========================================================
   REVISED SKILL MASTERY DRAFT POOLS & UPGRADES
   - Every 3 level-ups: Add (3 random active + 2 random passive) OR Upgrade 1 existing active/passive
   - Every 5 level-ups (or both 3 & 5): Add (3 random charged) OR Upgrade 1 existing charged
   ========================================================= */
export function formatSkillDesc(sk: Skill): string {
  const elLabel = ELEMENT_INFO[sk.element].label;
  const dtLabel =
    sk.damageType === 'elemental' ? 'Elem' : sk.damageType === 'hybrid' ? 'Hybrid' : 'Phys';
  const pct = Math.round(sk.mult * 100);
  const parts: string[] = [];
  if (sk.hits && sk.hits > 1) {
    parts.push(`Hits ${sk.hits}x for ${pct}% ${elLabel} ${dtLabel}`);
  } else {
    parts.push(`${pct}% ${elLabel} ${dtLabel}${sk.ranged ? ' (ranged)' : ''}`);
  }
  if (sk.critBonus) parts.push(`+${sk.critBonus}% Crit`);
  if (sk.armorPierce) parts.push(`ignores ${Math.round(sk.armorPierce * 100)}% DEF`);
  if (sk.debuffDef) parts.push(`-${Math.round(sk.debuffDef * 100)}% P.DEF (2t)`);
  if (sk.debuffElemDef) parts.push(`-${Math.round(sk.debuffElemDef * 100)}% E.DEF (2t)`);
  if (sk.lifesteal) parts.push(`${Math.round(sk.lifesteal * 100)}% Lifesteal`);
  if (sk.burn) parts.push(`Burn (${sk.burn}t)`);
  if (sk.bleed) parts.push(`Bleed (${sk.bleed}t)`);
  if (sk.chill) parts.push(`Chill (${sk.chill}t)`);
  if (sk.shock) parts.push(`Shock (${sk.shock}t)`);
  if (sk.shieldPct) parts.push(`+${Math.round(sk.shieldPct * 100)}% Shield`);
  if (sk.healPct) parts.push(`Heal ${Math.round(sk.healPct * 100)}% HP`);
  return parts.join(' · ') + '.';
}

export function formatPassiveDesc(p: Passive): string {
  const st = p.stat;
  if (!st) return p.desc;
  const parts: string[] = [];
  if (st.physAtkPct) parts.push(`+${Math.round(st.physAtkPct * 100)}% P.ATK`);
  if (st.elemAtkPct) parts.push(`+${Math.round(st.elemAtkPct * 100)}% E.ATK`);
  if (st.physDefPct) parts.push(`+${Math.round(st.physDefPct * 100)}% P.DEF`);
  if (st.elemDefPct) parts.push(`+${Math.round(st.elemDefPct * 100)}% E.DEF`);
  if (st.hpFlat) parts.push(`+${Math.round(st.hpFlat)} Max HP`);
  if (st.critBonus) parts.push(`+${Math.round(st.critBonus)}% Crit`);
  if (st.critDmgBonus) parts.push(`+${Math.round(st.critDmgBonus * 100)}% Crit Dmg`);
  if (st.evadeBonus) parts.push(`+${Math.round(st.evadeBonus)}% Evade`);
  if (st.accBonus) parts.push(`+${Math.round(st.accBonus)}% ACC`);
  if (st.extraAtkBonus) parts.push(`+${Math.round(st.extraAtkBonus)}% Extra Atk`);
  if (st.lifesteal) parts.push(`${Math.round(st.lifesteal * 100)}% Lifesteal`);
  if (st.startShield) parts.push(`${Math.round(st.startShield * 100)}% Start Shield`);
  if (st.dmgRed) parts.push(`-${Math.round(st.dmgRed * 100)}% Dmg Taken`);
  if (st.physResBonus) parts.push(`+${Math.round(st.physResBonus)}% Phys Res`);
  if (st.elemResBonus) parts.push(`+${Math.round(st.elemResBonus)}% Elem Res`);
  if (st.burnChance) parts.push(`${Math.round(st.burnChance * 100)}% Burn`);
  if (st.chargeDiscount) parts.push(`-${st.chargeDiscount} Charge Cost`);
  if (p.id === 'rp3') parts.unshift('Crits Bleed (2t)');
  if (p.id === 'ap4') parts.unshift('Heal 5% on Charged');
  return parts.length > 0 ? parts.join(' · ') + '.' : p.desc;
}

export function generateNormalDraftPool(
  cls: HeroClass,
  lv: number
): { actives: Skill[]; passives: Passive[] } {
  const elemPrefixes: Record<ElementType, string[]> = {
    neutral: ['Iron', 'Steel', 'Valor', 'Vanguard'],
    fire: ['Pyro', 'Blazing', 'Cinder', 'Solar'],
    water: ['Tidal', 'Frost', 'Glacial', 'Abyssal'],
    wind: ['Gale', 'Zephyr', 'Tempest', 'Phantom'],
    earth: ['Terra', 'Quake', 'Granite', 'Shatter'],
  };

  const makeActive = (idx: number): Skill => {
    const el: ElementType =
      cls === 'magic'
        ? pick<ElementType>(['fire', 'water', 'wind', 'earth', 'neutral'])
        : pick<ElementType>(['neutral', 'fire', 'water', 'wind', 'earth']);
    const pre = pick(elemPrefixes[el]);
    const dmgType: Skill['damageType'] =
      cls === 'magic' ? 'elemental' : el === 'neutral' ? 'physical' : Math.random() < 0.5 ? 'hybrid' : 'physical';

    const meleeVariants: { noun: string; fx: SkillFx; ranged?: boolean }[] = [
      { noun: 'Slash', fx: 'slash' },
      { noun: 'Cleave', fx: 'cleave' },
      { noun: 'Smash', fx: el === 'earth' ? 'earth' : 'smash' },
      { noun: 'Thrust', fx: 'thrust' },
      { noun: 'Wave', fx: 'wave', ranged: true },
      { noun: 'Smite', fx: 'smite' },
    ];
    const rangedVariants: { noun: string; fx: SkillFx }[] = [
      { noun: 'Shot', fx: 'shot' },
      { noun: 'Volley', fx: 'volley' },
      { noun: 'Snipe', fx: 'snipe' },
      { noun: 'Dart', fx: 'dart' },
      { noun: 'Barrage', fx: 'volley' },
    ];
    const magicVariants: { noun: string; fx: SkillFx }[] = [
      { noun: 'Bolt', fx: el === 'fire' ? 'fire' : el === 'water' ? 'water' : el === 'wind' ? 'wind' : el === 'earth' ? 'earth' : 'bolt' },
      { noun: 'Nova', fx: 'nova' },
      { noun: 'Lance', fx: el === 'fire' ? 'fire' : el === 'water' ? 'water' : 'beam' },
      { noun: 'Siphon', fx: 'drain' },
      { noun: 'Miasma', fx: 'poison' },
    ];

    const v =
      cls === 'melee'
        ? meleeVariants[idx % meleeVariants.length]
        : cls === 'ranged'
          ? rangedVariants[idx % rangedVariants.length]
          : magicVariants[idx % magicVariants.length];

    const sk: Skill = {
      id: uid(),
      name: `${pre} ${v.noun}`,
      type: 'normal',
      damageType: dmgType,
      element: el,
      rank: 1,
      mult: 1.24,
      acc: randInt(92, 99),
      fx: v.fx,
      ranged: cls === 'melee' && 'ranged' in v ? Boolean(v.ranged) : undefined,
      desc: '',
    };

    const roll = idx % 5;
    if (roll === 0) {
      sk.mult = +(1.26 + Math.random() * 0.22).toFixed(2);
      sk.critBonus = randInt(8, 18);
    } else if (roll === 1) {
      sk.hits = 2;
      sk.mult = +(0.68 + Math.random() * 0.12).toFixed(2);
    } else if (roll === 2) {
      sk.mult = +(1.16 + Math.random() * 0.18).toFixed(2);
      if (cls === 'magic') sk.debuffElemDef = 0.26;
      else sk.debuffDef = 0.26;
    } else if (roll === 3) {
      sk.mult = +(1.14 + Math.random() * 0.18).toFixed(2);
      sk.lifesteal = 0.24;
    } else {
      sk.mult = +(1.18 + Math.random() * 0.18).toFixed(2);
      if (el === 'fire') sk.burn = 2;
      else if (el === 'water') sk.chill = 2;
      else if (el === 'wind') sk.shock = 2;
      else sk.bleed = 2;
    }
    sk.desc = formatSkillDesc(sk);
    return sk;
  };

  const passiveTemplates: Record<HeroClass, Omit<Passive, 'id' | 'type' | 'desc'>[]> = {
    melee: [
      { name: 'Berserk Heart', rank: 1, stat: { physAtkPct: 0.12 } },
      { name: 'Plate Mastery', rank: 1, stat: { physDefPct: 0.16, physResBonus: 5 } },
      { name: 'Juggernaut Vigor', rank: 1, stat: { hpFlat: 28 + lv * 4 } },
      { name: 'Executioner Edge', rank: 1, stat: { critBonus: 9 } },
      { name: 'Siphoning Steel', rank: 1, stat: { lifesteal: 0.06 } },
      { name: 'Spellbreaker Guard', rank: 1, stat: { elemDefPct: 0.16, elemResBonus: 5 } },
    ],
    ranged: [
      { name: 'Keen Sight', rank: 1, stat: { critBonus: 10, accBonus: 4 } },
      { name: 'Acrobatics', rank: 1, stat: { evadeBonus: 8, extraAtkBonus: 5 } },
      { name: 'Bowcraft', rank: 1, stat: { physAtkPct: 0.12 } },
      { name: 'Heartseeker', rank: 1, stat: { critDmgBonus: 0.22 } },
      { name: 'Ranger Resilience', rank: 1, stat: { hpFlat: 24 + lv * 3, physDefPct: 0.1 } },
      { name: 'Twin-String Tempo', rank: 1, stat: { extraAtkBonus: 9 } },
    ],
    magic: [
      { name: 'Arcane Amp', rank: 1, stat: { elemAtkPct: 0.14 } },
      { name: 'Rune Shielding', rank: 1, stat: { startShield: 0.15 } },
      { name: 'Crystal Mind', rank: 1, stat: { critBonus: 9, elemResBonus: 6 } },
      { name: 'Ward Mastery', rank: 1, stat: { elemDefPct: 0.18, physDefPct: 0.1 } },
      { name: 'Vital Infusion', rank: 1, stat: { hpFlat: 26 + lv * 3 } },
      { name: 'Ember Channeler', rank: 1, stat: { burnChance: 0.15, elemAtkPct: 0.08 } },
    ],
  };

  const shuffledIdxs = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5).slice(0, 3);
  const actives = shuffledIdxs.map((i) => makeActive(i));
  const passives = [...passiveTemplates[cls]]
    .sort(() => Math.random() - 0.5)
    .slice(0, 2)
    .map((p) => {
      const full: Passive = { id: uid(), type: 'passive', ...p, desc: '' };
      full.desc = formatPassiveDesc(full);
      return full;
    });

  return { actives, passives };
}

export function generateChargedDraftPool(cls: HeroClass): Skill[] {
  const els = [...NON_NEUTRAL_ELEMENTS, 'neutral' as const].sort(() => Math.random() - 0.5);
  const el0 = els[0];
  const el1 = els[1];
  const el2 = els[2];

  const makeCharged = (
    el: ElementType,
    tier: 5 | 7 | 10,
    noun: string,
    fx: SkillFx
  ): Skill => {
    const dt: Skill['damageType'] =
      cls === 'magic' ? 'elemental' : el === 'neutral' ? 'physical' : 'hybrid';
    const sk: Skill = {
      id: uid(),
      type: 'charged',
      name: `${el === 'neutral' ? 'Astral' : ELEMENT_INFO[el].label} ${noun}`,
      damageType: dt,
      element: el,
      rank: 1,
      cost: tier,
      mult: tier === 5 ? 1.55 : tier === 7 ? 2.2 : 3.05,
      acc: 100,
      fx,
      critBonus: tier === 5 ? 10 : tier === 7 ? 25 : 35,
      shieldPct: tier === 5 ? 0.2 : undefined,
      armorPierce: tier === 7 ? 0.3 : undefined,
      healPct: tier === 10 ? 0.22 : undefined,
      burn: el === 'fire' ? 3 : undefined,
      chill: el === 'water' ? 2 : undefined,
      shock: el === 'wind' ? 2 : undefined,
      debuffDef: el === 'earth' ? 0.3 : undefined,
      desc: '',
    };
    sk.desc = formatSkillDesc(sk);
    return sk;
  };

  if (cls === 'melee') {
    return [
      makeCharged(el0, 5, 'Bulwark Whirl', 'whirl'),
      makeCharged(el1, 7, 'Sunder Tempest', 'cleave'),
      makeCharged(el2, 10, 'Cataclysm Smash', 'earth'),
    ];
  }
  if (cls === 'ranged') {
    return [
      makeCharged(el0, 5, 'Cyclone Volley', 'volley'),
      makeCharged(el1, 7, 'Starfall Snipe', 'snipe'),
      makeCharged(el2, 10, 'Meteor Railshot', 'beam'),
    ];
  }
  return [
    makeCharged(el0, 5, 'Aegis Nova', 'nova'),
    makeCharged(el1, 7, 'Prismatic Beam', 'beam'),
    makeCharged(el2, 10, 'Eclipse Judgment', 'radiant'),
  ];
}

export function upgradeSkill(sk: Skill): Skill {
  const nextRank = (sk.rank || 1) + 1;
  const multStep = sk.type === 'charged' ? 0.28 : sk.hits && sk.hits > 1 ? 0.1 : 0.16;
  const next: Skill = {
    ...sk,
    rank: nextRank,
    mult: +(sk.mult + multStep).toFixed(2),
    critBonus: sk.critBonus ? Math.min(60, sk.critBonus + 4) : sk.critBonus,
    armorPierce: sk.armorPierce ? Math.min(0.75, +(sk.armorPierce + 0.05).toFixed(2)) : sk.armorPierce,
    debuffDef: sk.debuffDef ? Math.min(0.55, +(sk.debuffDef + 0.04).toFixed(2)) : sk.debuffDef,
    debuffElemDef: sk.debuffElemDef
      ? Math.min(0.55, +(sk.debuffElemDef + 0.04).toFixed(2))
      : sk.debuffElemDef,
    lifesteal: sk.lifesteal ? Math.min(0.65, +(sk.lifesteal + 0.05).toFixed(2)) : sk.lifesteal,
    shieldPct: sk.shieldPct ? Math.min(0.55, +(sk.shieldPct + 0.05).toFixed(2)) : sk.shieldPct,
    healPct: sk.healPct ? Math.min(0.5, +(sk.healPct + 0.04).toFixed(2)) : sk.healPct,
  };
  next.desc = formatSkillDesc(next);
  return next;
}

export function upgradePassive(p: Passive): Passive {
  const nextRank = (p.rank || 1) + 1;
  const st = { ...(p.stat || {}) };
  if (st.physAtkPct) st.physAtkPct = +(st.physAtkPct + 0.05).toFixed(2);
  if (st.elemAtkPct) st.elemAtkPct = +(st.elemAtkPct + 0.05).toFixed(2);
  if (st.physDefPct) st.physDefPct = +(st.physDefPct + 0.06).toFixed(2);
  if (st.elemDefPct) st.elemDefPct = +(st.elemDefPct + 0.06).toFixed(2);
  if (st.hpFlat) st.hpFlat = Math.round(st.hpFlat + 16);
  if (st.critBonus) st.critBonus = Math.min(40, st.critBonus + 3);
  if (st.critDmgBonus) st.critDmgBonus = +(st.critDmgBonus + 0.08).toFixed(2);
  if (st.evadeBonus) st.evadeBonus = Math.min(25, st.evadeBonus + 3);
  if (st.accBonus) st.accBonus = Math.min(30, st.accBonus + 3);
  if (st.extraAtkBonus) st.extraAtkBonus = Math.min(30, st.extraAtkBonus + 3);
  if (st.lifesteal) st.lifesteal = +(st.lifesteal + 0.03).toFixed(2);
  if (st.startShield) st.startShield = Math.min(0.6, +(st.startShield + 0.06).toFixed(2));
  if (st.dmgRed) st.dmgRed = Math.min(0.3, +(st.dmgRed + 0.03).toFixed(2));
  if (st.physResBonus) st.physResBonus = Math.min(25, st.physResBonus + 3);
  if (st.elemResBonus) st.elemResBonus = Math.min(25, st.elemResBonus + 3);
  if (st.burnChance) st.burnChance = Math.min(0.65, +(st.burnChance + 0.06).toFixed(2));
  if (st.chargeDiscount && nextRank % 2 === 0) st.chargeDiscount = Math.min(3, st.chargeDiscount + 1);
  const next: Passive = { ...p, rank: nextRank, stat: st };
  next.desc = formatPassiveDesc(next);
  return next;
}

/* =========================================================
   MONSTERS & OUROBOROS PALACE BOSSES
   ========================================================= */
export function generateMonster(
  fl: number,
  rank: MonsterRank,
  tmpl: MonsterTemplate,
  lv: number,
  difficulty = 1,
  theme = 'crypt',
  overrideElement?: ElementType
): Monster {
  const mini = rank === 'miniBoss';
  const boss = rank === 'boss';
  const df = getDiffStats(difficulty);
  const rm = boss ? 3.25 : mini ? 2.05 : 1;
  const el = overrideElement || tmpl.element;
  const maxHp = Math.round(
    (38 + lv * 18 + fl * 9) * rm * (tmpl.kind === 'physical' ? 1.08 : tmpl.kind === 'hybrid' ? 1.02 : 0.96) * df.enemyHpMult
  );
  const baseAtk =
    (9 + lv * 3.4 + fl * 1.6) * (boss ? 1.55 : mini ? 1.3 : 1) * df.enemyAtkMult;
  const physAtk = Math.round(
    baseAtk * (tmpl.kind === 'physical' ? 1.12 : tmpl.kind === 'hybrid' ? 1.0 : 0.65)
  );
  const elemAtk = Math.round(
    baseAtk * (tmpl.kind === 'elemental' ? 1.12 : tmpl.kind === 'hybrid' ? 1.0 : 0.65)
  );
  const baseDef =
    (2 + lv * 1.2 + fl * 0.7) * (boss ? 1.45 : mini ? 1.24 : 1) * df.enemyDefMult;
  const physDef = Math.round(
    baseDef * (tmpl.kind === 'physical' ? 1.15 : tmpl.kind === 'hybrid' ? 1.0 : 0.84)
  );
  const elemDef = Math.round(
    baseDef * (tmpl.kind === 'elemental' ? 1.15 : tmpl.kind === 'hybrid' ? 1.0 : 0.84)
  );

  const themePool = DUNGEON_MONSTER_SKILLS[theme] || DUNGEON_MONSTER_SKILLS.crypt;
  const sc = boss ? 5 : mini ? 4 : randInt(2, 3);
  const skills = themePool.slice(0, sc).map((sk) => ({
    ...sk,
    element: overrideElement && sk.element !== 'neutral' ? overrideElement : sk.element,
    damageType:
      tmpl.kind === 'physical' && sk.damageType === 'elemental'
        ? ('hybrid' as const)
        : tmpl.kind === 'elemental' && sk.damageType === 'physical'
          ? ('elemental' as const)
          : sk.damageType,
  }));

  const xpBase = 18 + lv * 12 + Math.pow(lv, 1.35) * 3;
  return {
    id: uid(),
    name: tmpl.name,
    sprite: tmpl.sprite,
    kind: tmpl.kind,
    element: el,
    rank,
    level: lv,
    maxHp,
    hp: maxHp,
    physAtk,
    elemAtk,
    physDef,
    elemDef,
    passive: pick(MONSTER_PASSIVES[tmpl.kind]),
    skills,
    xp: Math.round(xpBase * (boss ? 6 : mini ? 3.2 : 1) * df.rewardMult),
    gold: Math.round((12 + lv * 5) * (boss ? 6 : mini ? 2.8 : 1) * df.rewardMult),
    theme,
  };
}

/**
 * Generates an Ouroboros Palace boss for floors 1..150.
 * Floor 1 = Dungeon 1 Boss at max possible Dungeon 1 Boss stats (diff 10 equivalent) + random element.
 * Floor 2 = Dungeon 2 Boss ... Floor 11 = Dungeon 11 Boss.
 * Cycles 2+ (Floors 12..150) loop through the 11 bosses with escalating ascension multipliers.
 */
export function generateOuroborosBoss(floor: number): { boss: Monster; sourceDungeon: DungeonDef } {
  const safeFloor = Math.max(1, Math.min(OUROBOROS_PALACE.maxFloors, floor));
  const idx = (safeFloor - 1) % DUNGEONS.length;
  const cycle = Math.floor((safeFloor - 1) / DUNGEONS.length);
  const dg = DUNGEONS[idx];
  const randomEl = pick<ElementType>(['neutral', 'fire', 'water', 'wind', 'earth']);

  // Boss level: starts at that dungeon's exact boss level (reqLevel + 5), scaling upward each cycle
  const bossLv = dg.reqLevel + 5 + cycle * 14;
  // Max possible stats of the dungeon's boss = difficulty 10 on its final floor
  const m = generateMonster(dg.floors, 'boss', dg.boss, bossLv, 10, dg.theme, randomEl);

  if (cycle > 0) {
    const scale = 1 + cycle * 0.22;
    m.maxHp = Math.round(m.maxHp * scale);
    m.hp = m.maxHp;
    m.physAtk = Math.round(m.physAtk * (1 + cycle * 0.16));
    m.elemAtk = Math.round(m.elemAtk * (1 + cycle * 0.16));
    m.physDef = Math.round(m.physDef * (1 + cycle * 0.14));
    m.elemDef = Math.round(m.elemDef * (1 + cycle * 0.14));
  }

  // Ensure all 5 dynamic dungeon skills are loaded (max skill kit)
  m.skills = (DUNGEON_MONSTER_SKILLS[dg.theme] || DUNGEON_MONSTER_SKILLS.crypt).map((sk) => ({
    ...sk,
    element: sk.damageType === 'physical' && sk.element === 'neutral' ? 'neutral' : randomEl,
  }));
  m.isOuroboros = true;
  m.ouroborosFloor = safeFloor;
  return { boss: m, sourceDungeon: dg };
}

export function rollOuroborosChest(hero: Hero, floor: number): {
  gold: number;
  cores: number;
  items: GameItem[];
  healedHp: number;
} {
  const gold = Math.round(60 + floor * 18 * (1 + hero.stats.luk * 0.015));
  const dropChance = getElementalCoreDropChance(hero.stats.luk, hero.isLuckChosen);
  const cores = (Math.random() * 100 < dropChance ? 1 : 0) + (floor % 5 === 0 ? 1 : 0);
  const effFloor = Math.min(12, 1 + Math.floor(floor / 3));
  const items: GameItem[] = [];
  const minR = floor >= 40 ? 3 : floor >= 15 ? 2 : 1;
  items.push(
    Math.random() < 0.48
      ? generateWeapon(effFloor, Math.max(hero.level, Math.min(120, floor * 2)), hero.heroClass, hero.stats.luk, hero.isLuckChosen, minR, null, 8)
      : generateArmor(effFloor, Math.max(hero.level, Math.min(120, floor * 2)), hero.stats.luk, hero.isLuckChosen, minR, 8)
  );
  if (Math.random() < 0.7) {
    items.push(generateHealingItem(effFloor, hero.level));
  }
  const maxHp = computeHeroDerived(hero).maxHp;
  const healedHp = Math.round(maxHp * 0.35);
  return { gold, cores, items, healedHp };
}

export function buildOuroborosRecord(
  hero: Hero,
  floorCleared: number,
  totalTimeMs: number
): OuroborosRecord {
  const gear: OuroborosGearSnapshot[] = [];
  if (hero.weapon) {
    gear.push({
      slot: 'Weapon',
      name: hero.weapon.name,
      rarity: hero.weapon.rarity,
      level: hero.weapon.level,
      upgradeCount: hero.weapon.upgradeCount || 0,
      elements: hero.weapon.elements,
      summary: hero.weapon.desc,
    });
  }
  (
    [
      ['Upper', hero.armorUpper],
      ['Body', hero.armorBody],
      ['Lower', hero.armorLower],
    ] as const
  ).forEach(([label, arm]) => {
    if (arm) {
      gear.push({
        slot: label,
        name: arm.name,
        rarity: arm.rarity,
        level: arm.level,
        upgradeCount: arm.upgradeCount || 0,
        summary: arm.desc,
      });
    }
  });

  return {
    highestFloor: floorCleared,
    heroName: hero.name,
    heroClass: hero.heroClass,
    heroLevel: hero.level,
    heroSprite: hero.sprite,
    weaponsAndArmor: gear,
    skills: hero.skills.map((s) => ({
      name: s.name,
      type: s.type,
      rank: s.rank || 1,
      element: s.element,
    })),
    passives: [hero.passive, ...hero.extraPassives].map((p) => ({
      name: p.name,
      rank: p.rank || 1,
    })),
    totalTimeMs: Math.max(1000, Math.round(totalTimeMs)),
    recordedAt: Date.now(),
  };
}

export function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* =========================================================
   DERIVED HERO STATS
   ========================================================= */
export function computeHeroDerived(hero: Hero, fb: FloorBuff | null = null): DerivedStats {
  const s: StatBlock = { ...hero.stats };
  if (hero.weapon?.bonusStat) {
    (['str', 'dex', 'int', 'luk'] as const).forEach((k) => {
      const v = hero.weapon?.bonusStat?.[k];
      if (typeof v === 'number') s[k] = (s[k] || 0) + v;
    });
  }

  const armors = [hero.armorUpper, hero.armorBody, hero.armorLower].filter(
    (a): a is ArmorItem => a !== null && a !== undefined
  );
  const armorHp = armors.reduce((sum, a) => sum + (a.hp || 0), 0);
  const armorPhysDef = armors.reduce((sum, a) => sum + (a.physDef || 0), 0);
  const armorElemDef = armors.reduce((sum, a) => sum + (a.elemDef || 0), 0);

  let maxHp = 75 + hero.level * 16 + s.str * 3 + armorHp;

  let physAtk =
    8 +
    hero.level * 2.2 +
    (hero.weapon ? hero.weapon.physAtk : 0) +
    (hero.heroClass === 'melee'
      ? s.str * 1.9 + s.dex * 0.4
      : hero.heroClass === 'ranged'
        ? s.dex * 1.9 + s.str * 0.4
        : s.str * 0.5);

  let elemAtk =
    6 +
    hero.level * 2.2 +
    (hero.weapon ? hero.weapon.elemAtk : 0) +
    (hero.heroClass === 'magic' ? s.int * 2.05 + s.luk * 0.35 : s.int * 0.9);

  let physDef = 3 + hero.level * 1.1 + s.str * 0.55 + armorPhysDef;
  let elemDef = 3 + hero.level * 1.1 + s.int * 0.55 + armorElemDef;

  let crit = 5 + s.luk * 1.15 + (hero.weapon ? hero.weapon.crit : 0);
  let acc = 91 + s.dex * 0.5;
  let evade =
    hero.heroClass === 'ranged' ? Math.min(25, s.dex * 0.55) : Math.min(14, s.dex * 0.25);

  // Requested stat mechanics:
  // STR: physical status resistance, max 50% at 150 STR
  let physStatusRes = Math.min(50, (s.str / 150) * 50);
  // INT: elemental status resistance, max 50% at 150 INT
  let elemStatusRes = Math.min(50, (s.int / 150) * 50);
  // DEX: extra attack chance on your turn, max 75% at 150 DEX
  let extraAttackChance = Math.min(75, (s.dex / 150) * 75);

  let critMult = 1.75 + s.luk * 0.008;
  let lifesteal = 0;
  let dmgRed = 0;
  let startShield = 0;
  let startCharge = 0;
  let postHeal = 0;
  let burnChance = 0;
  let chargeDiscount = 0;

  const applyPassive = (p?: Passive | null) => {
    const st = p?.stat;
    if (!st) return;
    if (st.physAtkPct) physAtk *= 1 + st.physAtkPct;
    if (st.elemAtkPct) elemAtk *= 1 + st.elemAtkPct;
    if (st.physDefPct) physDef *= 1 + st.physDefPct;
    if (st.elemDefPct) elemDef *= 1 + st.elemDefPct;
    if (st.hpFlat) maxHp += st.hpFlat;
    if (st.critBonus) crit += st.critBonus;
    if (st.evadeBonus) evade += st.evadeBonus;
    if (st.accBonus) acc += st.accBonus;
    if (st.critDmgBonus) critMult += st.critDmgBonus;
    if (st.lifesteal) lifesteal += st.lifesteal;
    if (st.startShield) startShield += st.startShield;
    if (st.dmgRed) dmgRed += st.dmgRed;
    if (st.burnChance) burnChance += st.burnChance;
    if (st.chargeDiscount) chargeDiscount += st.chargeDiscount;
    if (st.physResBonus) physStatusRes += st.physResBonus;
    if (st.elemResBonus) elemStatusRes += st.elemResBonus;
    if (st.extraAtkBonus) extraAttackChance += st.extraAtkBonus;
  };

  applyPassive(hero.passive);
  (hero.extraPassives || []).forEach(applyPassive);

  if (fb?.effect) {
    const e = fb.effect;
    if (e.physAtkPct) physAtk *= 1 + e.physAtkPct;
    if (e.elemAtkPct) elemAtk *= 1 + e.elemAtkPct;
    if (e.physDefPct) physDef *= 1 + e.physDefPct;
    if (e.elemDefPct) elemDef *= 1 + e.elemDefPct;
    if (e.hpPct) maxHp *= 1 + e.hpPct;
    if (e.critBonus) crit += e.critBonus;
    if (e.evadeBonus) evade += e.evadeBonus;
    if (e.critDmgBonus) critMult += e.critDmgBonus;
    if (e.lifesteal) lifesteal += e.lifesteal;
    if (e.dmgRed) dmgRed += e.dmgRed;
    if (e.startShield) startShield += e.startShield;
    if (e.startCharge) startCharge += e.startCharge;
    if (e.postHeal) postHeal += e.postHeal;
    if (e.burnChance) burnChance += e.burnChance;
    if (e.extraAtkBonus) extraAttackChance += e.extraAtkBonus;
  }

  return {
    maxHp: Math.round(maxHp),
    physAtk: Math.round(physAtk),
    elemAtk: Math.round(elemAtk),
    physDef: Math.round(physDef),
    elemDef: Math.round(elemDef),
    crit: Math.min(75, Math.round(crit)),
    acc: Math.min(100, Math.round(acc)),
    evade: Math.min(40, Math.round(evade)),
    physStatusRes: Math.min(50, +physStatusRes.toFixed(1)),
    elemStatusRes: Math.min(50, +elemStatusRes.toFixed(1)),
    extraAttackChance: Math.min(75, +extraAttackChance.toFixed(1)),
    critMult,
    lifesteal,
    dmgRed: Math.min(0.45, dmgRed),
    startShield,
    startCharge,
    postHeal,
    burnChance,
    chargeDiscount,
    range: CLASS_INFO[hero.heroClass].range,
    effectiveStats: s,
  };
}

/* =========================================================
   HERO CREATION & RECRUITS
   ========================================================= */
export function createHeroObject(name: string, stats: StatBlock): Hero {
  const { str, dex, int, luk } = stats;
  const mx = Math.max(str, dex, int, luk);
  let cls: HeroClass = 'melee';
  let isLuck = false;
  if (luk === mx) {
    isLuck = true;
    cls = pick<HeroClass>(['melee', 'ranged', 'magic']);
  } else if (str === mx) {
    cls = 'melee';
  } else if (dex === mx) {
    cls = 'ranged';
  } else {
    cls = 'magic';
  }
  const cleanName = name.trim().slice(0, 18) || 'Aldric';
  const starter = createStarterEquipment(cls);
  const chosenPassive = pick(CLASS_PASSIVES[cls]);
  const h: Hero = {
    id: 'main_hero',
    name: cleanName,
    titleRole: 'Wanderer',
    heroClass: cls,
    sprite: `hero_${cls}`,
    isLuckChosen: isLuck,
    level: 1,
    totalLevelUps: 0,
    xp: 0,
    xpNext: xpForNextLevel(1),
    gold: 95,
    stats: { ...stats },
    unspentPoints: 0,
    pendingSkillDrafts: 0,
    pendingChargedDrafts: 0,
    passive: { ...chosenPassive, stat: { ...(chosenPassive.stat || {}) } },
    extraPassives: [],
    skills: [
      ...STARTER_SKILLS[cls].normal.map((s) => ({ ...s })),
      ...STARTER_SKILLS[cls].charged.map((s) => ({ ...s })),
    ],
    weapon: starter.weapon,
    armorUpper: starter.armorUpper,
    armorBody: starter.armorBody,
    armorLower: starter.armorLower,
    hp: 100,
  };
  h.hp = computeHeroDerived(h).maxHp;
  return h;
}

export function createRecruitedHeroAtLv1(dg: DungeonDef, currentGold: number): Hero {
  const r = dg.recruit;
  const c = r.baseClass;
  const st: StatBlock =
    c === 'melee'
      ? { str: 7, dex: 3, int: 2, luk: 3 }
      : c === 'ranged'
        ? { str: 2, dex: 7, int: 2, luk: 4 }
        : { str: 2, dex: 3, int: 7, luk: 3 };
  const starter = createStarterEquipment(c, r.weaponName, r.element);
  const h: Hero = {
    id: r.id,
    name: r.name,
    titleRole: r.title,
    heroClass: c,
    sprite: r.sprite,
    isLuckChosen: false,
    level: 1,
    totalLevelUps: 0,
    xp: 0,
    xpNext: xpForNextLevel(1),
    gold: currentGold,
    stats: st,
    unspentPoints: 0,
    pendingSkillDrafts: 0,
    pendingChargedDrafts: 0,
    passive: { ...r.passive, stat: { ...(r.passive.stat || {}) } },
    extraPassives: [],
    skills: [
      ...STARTER_SKILLS[c].normal.map((s) => ({ ...s })),
      { ...r.skill },
      ...STARTER_SKILLS[c].charged.map((s) => ({ ...s })),
    ],
    weapon: starter.weapon,
    armorUpper: starter.armorUpper,
    armorBody: starter.armorBody,
    armorLower: starter.armorLower,
    hp: 100,
  };
  h.hp = computeHeroDerived(h).maxHp;
  return h;
}

export function createRecruitDuelRival(activeHero: Hero, dg: DungeonDef): Monster {
  const pd = computeHeroDerived(activeHero);
  const r = dg.recruit;
  const themeSkills = DUNGEON_MONSTER_SKILLS[dg.theme] || DUNGEON_MONSTER_SKILLS.crypt;
  const maxHp = Math.round(pd.maxHp * 1.45);
  return {
    id: r.id,
    name: `${r.name}, ${r.title}`,
    sprite: r.sprite,
    kind: r.baseClass === 'magic' ? 'elemental' : 'hybrid',
    element: r.element,
    rank: 'boss',
    level: activeHero.level,
    maxHp,
    hp: maxHp,
    physAtk: Math.round(Math.max(pd.physAtk, pd.elemAtk * 0.85) * 0.92),
    elemAtk: Math.round(Math.max(pd.elemAtk, pd.physAtk * 0.85) * 0.92),
    physDef: Math.round(pd.physDef * 0.92),
    elemDef: Math.round(pd.elemDef * 0.92),
    passive: { name: r.passive.name, desc: r.passive.desc },
    skills: [
      {
        name: r.skill.name,
        mult: r.skill.mult,
        damageType: r.skill.damageType,
        element: r.skill.element,
        fx: r.skill.fx,
        effect: r.skill.burn ? 'burn' : r.skill.debuffDef ? 'defDown' : null,
      },
      ...themeSkills.slice(0, 3),
    ],
    xp: 60 + activeHero.level * 25,
    gold: 80 + activeHero.level * 15,
    theme: dg.theme,
    isRecruitDuel: true,
    recruitDungeon: dg,
  };
}

/* =========================================================
   DUNGEON UNLOCK CHECK (SEQUENTIAL + LEVEL)
   ========================================================= */
export function getDungeonUnlockStatus(
  dg: DungeonDef,
  heroLevel: number,
  clearedDungeons: string[]
): { unlocked: boolean; needsPrev: DungeonDef | null; needsLevel: boolean } {
  const idx = DUNGEONS.findIndex((d) => d.id === dg.id);
  const prev = idx > 0 ? DUNGEONS[idx - 1] : null;
  const needsPrev = prev && !clearedDungeons.includes(prev.id) ? prev : null;
  const needsLevel = heroLevel < dg.reqLevel;
  return { unlocked: !needsPrev && !needsLevel, needsPrev, needsLevel };
}

/* =========================================================
   INVENTORY, STORE & SAVE MIGRATION
   ========================================================= */
export function addItemToList(list: GameItem[], item: GameItem): GameItem[] {
  const next = list.map((x) => ({ ...x }));
  if (item.kind === 'healing') {
    const existing = next.find(
      (i): i is HealingItem =>
        i.kind === 'healing' && i.name === item.name && i.heal === item.heal
    );
    if (existing) {
      existing.qty = (existing.qty || 1) + (item.qty || 1);
      return next;
    }
  }
  next.push({ ...item });
  return next;
}

export function buildFreshStoreStock(
  hero: Hero,
  clearedCount: number,
  difficulty: number
): GameItem[] {
  const fl = Math.max(1, clearedCount + 1);
  return Array.from({ length: 8 }, () =>
    generateStoreOrLootItem(
      fl,
      hero.level,
      hero.heroClass,
      hero.stats.luk,
      hero.isLuckChosen,
      false,
      difficulty
    )
  );
}

export function createNewGameState(name: string, stats: StatBlock): GameState {
  const hero = createHeroObject(name, stats);
  let inventory: GameItem[] = [];
  for (let i = 0; i < 3; i++) {
    inventory = addItemToList(inventory, generateHealingItem(1, 1));
  }
  return {
    activeHeroId: 'main_hero',
    heroes: { main_hero: hero },
    unlockedRecruits: [],
    recruitedIds: [],
    clearedDungeons: [],
    inventory,
    storeStock: buildFreshStoreStock(hero, 0, 1),
    elementalCores: 0,
    difficulty: 1,
    ouroborosRecord: null,
    lastSavedAt: Date.now(),
    prefs: {
      sfxEnabled: true,
      musicEnabled: true,
      musicVolume: 0.28,
      hapticsEnabled: true,
      dpadLeftHanded: false,
    },
  };
}

export function getActiveHero(state: GameState): Hero {
  return state.heroes[state.activeHeroId] || Object.values(state.heroes)[0];
}

export function syncHeroGold(heroes: Record<string, Hero>, gold: number): Record<string, Hero> {
  const safeGold = Math.max(0, Math.round(gold));
  const next: Record<string, Hero> = {};
  Object.entries(heroes).forEach(([k, h]) => {
    next[k] = { ...h, gold: safeGold };
  });
  return next;
}

function normalizeWeapon(raw: Record<string, unknown>, fallbackClass: HeroClass): WeaponItem {
  const cls: HeroClass =
    raw.classReq === 'melee' || raw.classReq === 'ranged' || raw.classReq === 'magic'
      ? raw.classReq
      : fallbackClass;
  const legacyAtk = typeof raw.atk === 'number' ? raw.atk : 8;
  const physAtk =
    typeof raw.physAtk === 'number' ? raw.physAtk : cls === 'magic' ? 0 : legacyAtk;
  const elemAtk =
    typeof raw.elemAtk === 'number' ? raw.elemAtk : cls === 'magic' ? legacyAtk : 0;
  const elements = Array.isArray(raw.elements)
    ? (raw.elements.filter((e) =>
        ['fire', 'water', 'wind', 'earth'].includes(String(e))
      ) as ElementType[]).slice(0, 2)
    : [];
  const w: WeaponItem = {
    id: typeof raw.id === 'string' ? raw.id : uid(),
    kind: 'weapon',
    classReq: cls,
    weaponType: typeof raw.weaponType === 'string' ? raw.weaponType : CLASS_INFO[cls].weaponTypes[0],
    name: typeof raw.name === 'string' ? raw.name.slice(0, 48) : 'Weapon',
    rarity: (['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(String(raw.rarity))
      ? raw.rarity
      : 'common') as WeaponItem['rarity'],
    rarityLabel: typeof raw.rarityLabel === 'string' ? raw.rarityLabel : 'Common',
    level: Math.max(1, Math.floor(Number(raw.level) || 1)),
    upgradeCount: Math.max(0, Math.floor(Number(raw.upgradeCount) || 0)),
    floorFound: Math.max(1, Math.floor(Number(raw.floorFound) || 1)),
    physAtk: Math.max(0, Math.round(physAtk)),
    elemAtk: Math.max(0, Math.round(elemAtk)),
    crit: Math.max(0, Math.round(Number(raw.crit) || 0)),
    elements,
    elementMode:
      elements.length === 0 ? 'none' : cls === 'magic' ? 'amplify' : 'imbue',
    elemBonusPct: elements.length > 0 ? Math.max(10, Math.round(Number(raw.elemBonusPct) || 14)) : 0,
    bonusStat:
      raw.bonusStat && typeof raw.bonusStat === 'object'
        ? (raw.bonusStat as Partial<StatBlock>)
        : {},
    price: Math.max(1, Math.round(Number(raw.price) || 25)),
    desc: '',
  };
  w.desc = formatWeaponDesc(w);
  return w;
}

function normalizeArmor(raw: Record<string, unknown>, fallbackSlot: ArmorSlot = 'body'): ArmorItem {
  const slot: ArmorSlot =
    raw.slot === 'upper' || raw.slot === 'body' || raw.slot === 'lower' ? raw.slot : fallbackSlot;
  const legacyDef = typeof raw.def === 'number' ? raw.def : 4;
  const physDef =
    typeof raw.physDef === 'number' ? raw.physDef : Math.max(1, Math.round(legacyDef * 0.6));
  const elemDef =
    typeof raw.elemDef === 'number' ? raw.elemDef : Math.max(1, Math.round(legacyDef * 0.4));
  const a: ArmorItem = {
    id: typeof raw.id === 'string' ? raw.id : uid(),
    kind: 'armor',
    slot,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 48) : 'Armor',
    rarity: (['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(String(raw.rarity))
      ? raw.rarity
      : 'common') as ArmorItem['rarity'],
    rarityLabel: typeof raw.rarityLabel === 'string' ? raw.rarityLabel : 'Common',
    level: Math.max(1, Math.floor(Number(raw.level) || 1)),
    upgradeCount: Math.max(0, Math.floor(Number(raw.upgradeCount) || 0)),
    floorFound: Math.max(1, Math.floor(Number(raw.floorFound) || 1)),
    physDef: Math.max(0, Math.round(physDef)),
    elemDef: Math.max(0, Math.round(elemDef)),
    hp: Math.max(0, Math.round(Number(raw.hp) || 0)),
    price: Math.max(1, Math.round(Number(raw.price) || 20)),
    desc: '',
  };
  a.desc = formatArmorDesc(a);
  return a;
}

function normalizeSkill(raw: Record<string, unknown>, cls: HeroClass): Skill {
  const el = (['neutral', 'fire', 'water', 'wind', 'earth'].includes(String(raw.element))
    ? raw.element
    : raw.fx === 'fire'
      ? 'fire'
      : 'neutral') as ElementType;
  const dt = (['physical', 'elemental', 'hybrid'].includes(String(raw.damageType))
    ? raw.damageType
    : cls === 'magic'
      ? 'elemental'
      : 'physical') as Skill['damageType'];
  const sk: Skill = {
    id: typeof raw.id === 'string' ? raw.id : uid(),
    name: typeof raw.name === 'string' ? raw.name : 'Strike',
    type: raw.type === 'charged' ? 'charged' : 'normal',
    damageType: dt,
    element: el,
    rank: Math.max(1, Math.floor(Number(raw.rank) || 1)),
    mult: Math.max(0.3, Number(raw.mult) || 1),
    acc: Math.min(100, Math.max(50, Number(raw.acc) || 95)),
    fx: (typeof raw.fx === 'string' ? (raw.fx === 'arcane' ? 'bolt' : raw.fx) : 'slash') as SkillFx,
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    cost: typeof raw.cost === 'number' ? raw.cost : undefined,
    ranged: typeof raw.ranged === 'boolean' ? raw.ranged : undefined,
    hits: typeof raw.hits === 'number' ? raw.hits : undefined,
    critBonus: typeof raw.critBonus === 'number' ? raw.critBonus : undefined,
    debuffDef: typeof raw.debuffDef === 'number' ? raw.debuffDef : undefined,
    debuffElemDef: typeof raw.debuffElemDef === 'number' ? raw.debuffElemDef : undefined,
    armorPierce: typeof raw.armorPierce === 'number' ? raw.armorPierce : undefined,
    burn: typeof raw.burn === 'number' ? raw.burn : undefined,
    bleed: typeof raw.bleed === 'number' ? raw.bleed : undefined,
    chill: typeof raw.chill === 'number' ? raw.chill : undefined,
    shock: typeof raw.shock === 'number' ? raw.shock : undefined,
    lifesteal: typeof raw.lifesteal === 'number' ? raw.lifesteal : undefined,
    shieldPct: typeof raw.shieldPct === 'number' ? raw.shieldPct : undefined,
    healPct: typeof raw.healPct === 'number' ? raw.healPct : undefined,
  };
  sk.desc = formatSkillDesc(sk);
  return sk;
}

function normalizePassive(raw: Record<string, unknown> | undefined, cls: HeroClass): Passive {
  if (!raw || typeof raw !== 'object') {
    const def = CLASS_PASSIVES[cls][0];
    return { ...def, stat: { ...(def.stat || {}) } };
  }
  const id = typeof raw.id === 'string' ? raw.id : uid();
  const known =
    CLASS_PASSIVES[cls].find((p) => p.id === id) ||
    DUNGEONS.map((d) => d.recruit.passive).find((p) => p.id === id);
  const rawStat = (raw.stat && typeof raw.stat === 'object'
    ? (raw.stat as Record<string, number>)
    : null);
  const stat = rawStat
    ? {
        ...rawStat,
        ...(typeof rawStat.atkPct === 'number'
          ? cls === 'magic'
            ? { elemAtkPct: rawStat.atkPct }
            : { physAtkPct: rawStat.atkPct }
          : {}),
        ...(typeof rawStat.defPct === 'number'
          ? { physDefPct: rawStat.defPct, elemDefPct: rawStat.defPct }
          : {}),
      }
    : known?.stat
      ? { ...known.stat }
      : { hpFlat: 15 };
  const p: Passive = {
    id,
    name: typeof raw.name === 'string' ? raw.name : known?.name || 'Resolve',
    rank: Math.max(1, Math.floor(Number(raw.rank) || 1)),
    type: raw.type === 'passive' ? 'passive' : undefined,
    stat,
    desc: typeof raw.desc === 'string' ? raw.desc : '',
  };
  p.desc = formatPassiveDesc(p);
  return p;
}

export function validateSaveData(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.activeHeroId !== 'string' || !obj.heroes || typeof obj.heroes !== 'object') {
    return null;
  }
  const rawHeroes = obj.heroes as Record<string, Record<string, unknown>>;
  const keys = Object.keys(rawHeroes);
  if (keys.length === 0) return null;

  const heroes: Record<string, Hero> = {};
  for (const k of keys) {
    const rh = rawHeroes[k];
    if (
      !rh ||
      typeof rh !== 'object' ||
      typeof rh.name !== 'string' ||
      !['melee', 'ranged', 'magic'].includes(String(rh.heroClass)) ||
      typeof rh.level !== 'number' ||
      !rh.stats ||
      typeof (rh.stats as StatBlock).str !== 'number'
    ) {
      return null;
    }
    const cls = rh.heroClass as HeroClass;
    const starter = createStarterEquipment(cls);
    const level = Math.max(1, Math.floor(rh.level));
    const st = rh.stats as StatBlock;
    const legacyArmor =
      rh.armor && typeof rh.armor === 'object'
        ? normalizeArmor(rh.armor as Record<string, unknown>, 'body')
        : null;

    const h: Hero = {
      id: typeof rh.id === 'string' ? rh.id : k,
      name: rh.name.slice(0, 18) || 'Hero',
      titleRole: typeof rh.titleRole === 'string' ? rh.titleRole : 'Wanderer',
      heroClass: cls,
      sprite: typeof rh.sprite === 'string' ? rh.sprite : `hero_${cls}`,
      isLuckChosen: Boolean(rh.isLuckChosen),
      level,
      totalLevelUps: Math.max(0, Math.floor(Number(rh.totalLevelUps) || level - 1)),
      xp: Math.max(0, Math.floor(Number(rh.xp) || 0)),
      xpNext: xpForNextLevel(level),
      gold: Math.max(0, Math.floor(Number(rh.gold) || 0)),
      stats: {
        str: Math.max(0, Math.floor(Number(st.str) || 0)),
        dex: Math.max(0, Math.floor(Number(st.dex) || 0)),
        int: Math.max(0, Math.floor(Number(st.int) || 0)),
        luk: Math.max(0, Math.floor(Number(st.luk) || 0)),
      },
      unspentPoints: Math.max(0, Math.floor(Number(rh.unspentPoints) || 0)),
      pendingSkillDrafts: Math.max(0, Math.floor(Number(rh.pendingSkillDrafts) || 0)),
      pendingChargedDrafts: Math.max(0, Math.floor(Number(rh.pendingChargedDrafts) || 0)),
      passive: normalizePassive(rh.passive as Record<string, unknown> | undefined, cls),
      extraPassives: Array.isArray(rh.extraPassives)
        ? rh.extraPassives.map((ep) => normalizePassive(ep as Record<string, unknown>, cls))
        : [],
      skills: Array.isArray(rh.skills)
        ? rh.skills.map((sk) => normalizeSkill(sk as Record<string, unknown>, cls))
        : [...STARTER_SKILLS[cls].normal, ...STARTER_SKILLS[cls].charged].map((s) => ({ ...s })),
      weapon:
        rh.weapon && typeof rh.weapon === 'object'
          ? normalizeWeapon(rh.weapon as Record<string, unknown>, cls)
          : starter.weapon,
      armorUpper:
        rh.armorUpper && typeof rh.armorUpper === 'object'
          ? normalizeArmor(rh.armorUpper as Record<string, unknown>, 'upper')
          : starter.armorUpper,
      armorBody:
        rh.armorBody && typeof rh.armorBody === 'object'
          ? normalizeArmor(rh.armorBody as Record<string, unknown>, 'body')
          : legacyArmor || starter.armorBody,
      armorLower:
        rh.armorLower && typeof rh.armorLower === 'object'
          ? normalizeArmor(rh.armorLower as Record<string, unknown>, 'lower')
          : starter.armorLower,
      hp: 100,
    };
    const maxHp = computeHeroDerived(h).maxHp;
    h.hp = Math.max(1, Math.min(maxHp, Math.floor(Number(rh.hp) || maxHp)));
    heroes[k] = h;
  }

  const activeHeroId = heroes[obj.activeHeroId] ? obj.activeHeroId : keys[0];
  const fallbackCls = heroes[activeHeroId].heroClass;

  const normalizeItemList = (list: unknown): GameItem[] => {
    if (!Array.isArray(list)) return [];
    const out: GameItem[] = [];
    for (const rawIt of list) {
      if (!rawIt || typeof rawIt !== 'object') continue;
      const it = rawIt as Record<string, unknown>;
      if (it.kind === 'weapon') out.push(normalizeWeapon(it, fallbackCls));
      else if (it.kind === 'armor') out.push(normalizeArmor(it));
      else if (it.kind === 'healing') {
        out.push({
          id: typeof it.id === 'string' ? it.id : uid(),
          kind: 'healing',
          name: typeof it.name === 'string' ? it.name : 'Healing Potion',
          rarity: (['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(String(it.rarity))
            ? it.rarity
            : 'common') as HealingItem['rarity'],
          rarityLabel: typeof it.rarityLabel === 'string' ? it.rarityLabel : 'Common',
          heal: Math.max(10, Math.round(Number(it.heal) || 40)),
          price: Math.max(1, Math.round(Number(it.price) || 20)),
          qty: Math.max(1, Math.floor(Number(it.qty) || 1)),
          desc:
            typeof it.desc === 'string'
              ? it.desc
              : `Restores ${Math.round(Number(it.heal) || 40)} HP.`,
        });
      }
    }
    return out;
  };

  return {
    activeHeroId,
    heroes,
    unlockedRecruits: Array.isArray(obj.unlockedRecruits)
      ? obj.unlockedRecruits.filter((x): x is string => typeof x === 'string')
      : [],
    recruitedIds: Array.isArray(obj.recruitedIds)
      ? obj.recruitedIds.filter((x): x is string => typeof x === 'string')
      : [],
    clearedDungeons: Array.isArray(obj.clearedDungeons)
      ? obj.clearedDungeons.filter((x): x is string => typeof x === 'string')
      : [],
    inventory: normalizeItemList(obj.inventory),
    storeStock: normalizeItemList(obj.storeStock),
    elementalCores: Math.max(0, Math.floor(Number(obj.elementalCores) || 0)),
    difficulty: Math.max(1, Math.min(10, Math.round(Number(obj.difficulty) || 1))),
    ouroborosRecord:
      obj.ouroborosRecord &&
      typeof obj.ouroborosRecord === 'object' &&
      typeof (obj.ouroborosRecord as OuroborosRecord).highestFloor === 'number'
        ? (obj.ouroborosRecord as OuroborosRecord)
        : null,
    lastSavedAt: typeof obj.lastSavedAt === 'number' ? obj.lastSavedAt : Date.now(),
    prefs: {
      sfxEnabled:
        typeof (obj.prefs as { sfxEnabled?: unknown })?.sfxEnabled === 'boolean'
          ? Boolean((obj.prefs as { sfxEnabled: boolean }).sfxEnabled)
          : true,
      musicEnabled:
        typeof (obj.prefs as { musicEnabled?: unknown })?.musicEnabled === 'boolean'
          ? Boolean((obj.prefs as { musicEnabled: boolean }).musicEnabled)
          : true,
      musicVolume:
        typeof (obj.prefs as { musicVolume?: unknown })?.musicVolume === 'number'
          ? Math.max(0.05, Math.min(0.65, Number((obj.prefs as { musicVolume: number }).musicVolume)))
          : 0.28,
      hapticsEnabled:
        typeof (obj.prefs as { hapticsEnabled?: unknown })?.hapticsEnabled === 'boolean'
          ? Boolean((obj.prefs as { hapticsEnabled: boolean }).hapticsEnabled)
          : true,
      dpadLeftHanded:
        typeof (obj.prefs as { dpadLeftHanded?: unknown })?.dpadLeftHanded === 'boolean'
          ? Boolean((obj.prefs as { dpadLeftHanded: boolean }).dpadLeftHanded)
          : false,
    },
  };
}
