import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Backpack,
  BookOpen,
  Check,
  Clock,
  Coins,
  Crown,
  Flame,
  Gem,
  Heart,
  Infinity as InfinityIcon,
  Info,
  Lock,
  PackageOpen,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { AudioFX } from '../game/audio';
import {
  CLASS_INFO,
  DUNGEONS,
  ELEMENT_INFO,
  OUROBOROS_PALACE,
  RARITY_BY_KEY,
} from '../game/data';
import {
  computeHeroDerived,
  formatDuration,
  getDiffStats,
  getDungeonUnlockStatus,
  getElementalCoreDropChance,
  getEquipmentUpgradeCost,
} from '../game/engine';
import type {
  ArmorItem,
  DungeonDef,
  FloorBuff,
  GameItem,
  GameState,
  Hero,
  HeroEquipmentVisual,
  OuroborosRecord,
  WeaponItem,
} from '../game/types';
import { ItemIcon } from './ItemIcon';
import { ItemDetailModal } from './Modals';
import { SpritePreview } from './SpritePreview';

function heroEq(hero: Hero): HeroEquipmentVisual {
  return {
    weapon: hero.weapon,
    armorUpper: hero.armorUpper,
    armorBody: hero.armorBody,
    armorLower: hero.armorLower,
  };
}

/* =========================================================
   COMPACT PIXEL-ART ICON TILE (BAG & STORE GRIDS)
   ========================================================= */
interface ItemIconTileProps {
  item: GameItem;
  wrongClass?: boolean;
  muted?: boolean;
  bottomTag?: string;
  bottomTagColor?: string;
  topLeftTag?: string;
  onClick: () => void;
}

const ItemIconTile: React.FC<ItemIconTileProps> = ({
  item,
  wrongClass = false,
  muted = false,
  bottomTag,
  bottomTagColor = 'text-[#ffd452]',
  topLeftTag,
  onClick,
}) => {
  const rar = RARITY_BY_KEY[item.rarity];
  const cornerLeft =
    topLeftTag ??
    (item.kind === 'healing'
      ? 'HP'
      : item.kind === 'weapon'
        ? `L${item.level}`
        : `L${item.level}`);
  const cornerRight =
    bottomTag ??
    (item.kind === 'healing'
      ? `×${item.qty}`
      : item.upgradeCount > 0
        ? `+${item.upgradeCount}`
        : '');
  const cornerRightCol =
    bottomTag !== undefined
      ? bottomTagColor
      : item.kind === 'healing'
        ? 'text-[#7bf0a7]'
        : 'text-[#8de8ff]';

  return (
    <button
      type="button"
      onClick={() => {
        AudioFX.click();
        onClick();
      }}
      aria-label={item.name}
      title={item.name}
      className={`aspect-square rounded-xl border-2 ${rar.borderClass} bg-[#110e1c] hover:bg-[#191529] active:scale-[0.96] transition-all relative flex items-center justify-center p-1.5 overflow-hidden ${
        muted ? 'opacity-50' : ''
      }`}
    >
      <ItemIcon item={item} size={42} className={wrongClass ? 'opacity-65' : ''} />

      {/* Top-left micro level tag */}
      <span className="absolute top-1 left-1 text-[9px] font-mono font-bold leading-none text-[#cfc8dc] bg-[#09070f]/80 px-1 py-0.5 rounded-xs tabular-nums">
        {cornerLeft}
      </span>

      {/* Top-right element dot(s) for weapons */}
      {item.kind === 'weapon' && item.elements.length > 0 && (
        <span className="absolute top-1 right-1 flex items-center gap-0.5">
          {item.elements.map((el) => (
            <span
              key={el}
              className="w-2 h-2 rounded-full border border-[#09070f]"
              style={{ backgroundColor: ELEMENT_INFO[el].hex }}
            />
          ))}
        </span>
      )}

      {/* Wrong-class indicator */}
      {wrongClass && (
        <span className="absolute bottom-1 left-1 text-[#ff7685] bg-[#09070f]/85 rounded-xs p-0.5">
          <Lock className="w-2.5 h-2.5" />
        </span>
      )}

      {/* Bottom-right upgrade / qty / price tag */}
      {cornerRight && (
        <span
          className={`absolute bottom-1 right-1 text-[9px] font-mono font-bold leading-none bg-[#09070f]/85 px-1 py-0.5 rounded-xs tabular-nums ${cornerRightCol}`}
        >
          {cornerRight}
        </span>
      )}
    </button>
  );
};

/* =========================================================
   CAMP VIEW (HERO SUMMARY, SPLIT STATS & 4 GRAPHIC SLOTS)
   ========================================================= */
interface CampViewProps {
  hero: Hero;
  elementalCores: number;
  clearedCount: number;
  onOpenStats: () => void;
  onOpenSkillDraft: (mode: 'normal' | 'charged') => void;
  onOpenSkills: () => void;
  onOpenBag: () => void;
  onUpgradeItem: (itemId: string) => void;
  onRest: () => void;
}

export const CampView: React.FC<CampViewProps> = ({
  hero,
  elementalCores,
  clearedCount,
  onOpenStats,
  onOpenSkillDraft,
  onOpenSkills,
  onOpenBag,
  onUpgradeItem,
  onRest,
}) => {
  const [inspectedSlotItem, setInspectedSlotItem] = useState<WeaponItem | ArmorItem | null>(null);
  const derived = useMemo(() => computeHeroDerived(hero), [hero]);
  const cls = CLASS_INFO[hero.heroClass];
  const hpPct = Math.max(0, Math.min(100, (hero.hp / Math.max(1, derived.maxHp)) * 100));
  const xpPct = Math.max(0, Math.min(100, (hero.xp / Math.max(1, hero.xpNext)) * 100));
  const coreDropRate = getElementalCoreDropChance(hero.stats.luk, hero.isLuckChosen);
  const eq = heroEq(hero);

  const slots: { label: string; item: WeaponItem | ArmorItem | null }[] = [
    { label: 'Weapon', item: hero.weapon },
    { label: 'Upper', item: hero.armorUpper },
    { label: 'Body', item: hero.armorBody },
    { label: 'Lower', item: hero.armorLower },
  ];

  // Keep inspected item fresh if upgraded
  const liveInspected = useMemo(() => {
    if (!inspectedSlotItem) return null;
    return (
      [hero.weapon, hero.armorUpper, hero.armorBody, hero.armorLower].find(
        (x) => x && x.id === inspectedSlotItem.id
      ) || null
    );
  }, [hero.armorBody, hero.armorLower, hero.armorUpper, hero.weapon, inspectedSlotItem]);

  return (
    <div className="space-y-3 pb-4">
      {/* Hero Banner */}
      <div className="crypt-frame rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-[74px] h-[74px] rounded-xl bg-[#0c0a14] border border-[#4a426e] flex items-center justify-center shrink-0">
            <SpritePreview spriteKey={hero.sprite} size={68} animated equipment={eq} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#ffd452] truncate">
                {hero.name}
              </h2>
              <span className="font-mono text-xs font-bold text-[#f1eadc] shrink-0">
                Lv.{hero.level}
              </span>
            </div>
            <div className="text-xs text-[#9e97b3] truncate">
              <span className={`font-semibold ${cls.colorClass}`}>{cls.name}</span>
              {' · '}
              {hero.titleRole}
              {hero.isLuckChosen ? ' · Luck-Chosen' : ''}
            </div>
            <div className="flex items-center gap-3 mt-1.5 text-xs font-mono tabular-nums">
              <span className="text-[#ffd452] flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" />
                {hero.gold}g
              </span>
              <span className="text-[#8de8ff] flex items-center gap-1">
                <Gem className="w-3.5 h-3.5 text-[#3ec6ff]" />
                {elementalCores} {elementalCores === 1 ? 'Core' : 'Cores'}
              </span>
              <span className="text-[#9e97b3] ml-auto text-[11px]">{clearedCount}/11</span>
            </div>
          </div>
        </div>

        {/* HP & XP bars */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums">
              <span className="text-[#9e97b3]">HP</span>
              <span className="text-[#59e388]">
                {hero.hp}/{derived.maxHp}
              </span>
            </div>
            <div className="h-2 rounded-sm bg-[#090710] overflow-hidden">
              <div className="h-full bg-[#42c97a]" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums">
              <span className="text-[#9e97b3]">XP</span>
              <span className="text-[#c799ff]">
                {hero.xp}/{hero.xpNext}
              </span>
            </div>
            <div className="h-2 rounded-sm bg-[#090710] overflow-hidden">
              <div className="h-full bg-[#a86bff]" style={{ width: `${xpPct}%` }} />
            </div>
          </div>
        </div>

        {/* Pending progression prompts */}
        {(hero.unspentPoints > 0 ||
          hero.pendingSkillDrafts > 0 ||
          hero.pendingChargedDrafts > 0) && (
          <div className="space-y-1.5 pt-1">
            {hero.unspentPoints > 0 && (
              <button
                type="button"
                onClick={() => {
                  AudioFX.click();
                  onOpenStats();
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#d4a64a] bg-[#423012] hover:bg-[#574018] text-xs font-bold text-[#ffd452] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <ArrowUpCircle className="w-4 h-4" />
                  Allocate Stat Points
                </span>
                <span className="font-mono">+{hero.unspentPoints} pts</span>
              </button>
            )}
            {hero.pendingChargedDrafts > 0 && (
              <button
                type="button"
                onClick={() => {
                  AudioFX.click();
                  onOpenSkillDraft('charged');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#3ec6ff] bg-[#103042] hover:bg-[#17435c] text-xs font-bold text-[#8de8ff] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Zap className="w-4 h-4" />
                  Charged Skill Mastery (Lv.5)
                </span>
                <span className="font-mono">×{hero.pendingChargedDrafts}</span>
              </button>
            )}
            {hero.pendingSkillDrafts > 0 && (
              <button
                type="button"
                onClick={() => {
                  AudioFX.click();
                  onOpenSkillDraft('normal');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#69e88c] bg-[#113320] hover:bg-[#18472d] text-xs font-bold text-[#9cf5b5] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  Skill Mastery Draft (Lv.3)
                </span>
                <span className="font-mono">×{hero.pendingSkillDrafts}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Graphic 4-Slot Equipped Bar */}
      <div className="crypt-surface rounded-2xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ffd452]">
            Equipped Gear
          </h3>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onOpenBag();
            }}
            className="text-xs text-[#3ec6ff] font-medium"
          >
            Open Bag
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {slots.map(({ label, item }) => {
            if (!item) {
              return (
                <div
                  key={label}
                  className="aspect-square rounded-xl border border-dashed border-[#342e4d] bg-[#0b0914] flex flex-col items-center justify-center text-[10px] text-[#6d6587]"
                >
                  <span>{label}</span>
                </div>
              );
            }
            const rar = RARITY_BY_KEY[item.rarity];
            return (
              <div key={label} className="space-y-1 text-center">
                <ItemIconTile
                  item={item}
                  topLeftTag={label.slice(0, 3).toUpperCase()}
                  onClick={() => setInspectedSlotItem(item)}
                />
                <div className={`text-[10px] font-semibold truncate px-0.5 ${rar.textClass}`}>
                  Lv.{item.level}
                  {item.upgradeCount > 0 ? ` +${item.upgradeCount}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Attributes & Split Combat Stats */}
      <div className="crypt-surface rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#ffd452]">
            Attributes & Combat Stats
          </h3>
          <span className="text-[10px] font-mono text-[#3ec6ff]">Core Drop {coreDropRate}%</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
          {(
            [
              ['STR', derived.effectiveStats.str, 'text-[#ff766b]'],
              ['DEX', derived.effectiveStats.dex, 'text-[#69e88c]'],
              ['INT', derived.effectiveStats.int, 'text-[#6ec4ff]'],
              ['LUK', derived.effectiveStats.luk, 'text-[#ffd452]'],
            ] as const
          ).map(([lbl, val, col]) => (
            <div
              key={lbl}
              className="py-1.5 px-1 rounded-lg bg-[#0d0b16] border border-[#2c2742]"
            >
              <div className={`text-[10px] font-bold ${col}`}>{lbl}</div>
              <div className="text-sm font-bold text-[#f1eadc]">{val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono tabular-nums pt-0.5">
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">P.ATK</span>
            <span className="text-[#f1eadc] font-semibold">{derived.physAtk}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">E.ATK</span>
            <span className="text-[#6ec4ff] font-semibold">{derived.elemAtk}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">P.DEF</span>
            <span className="text-[#f1eadc] font-semibold">{derived.physDef}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">E.DEF</span>
            <span className="text-[#6ec4ff] font-semibold">{derived.elemDef}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">CRIT</span>
            <span className="text-[#ffd452]">{derived.crit}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">EVADE</span>
            <span className="text-[#69e88c]">{derived.evade}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">P.RES (STR)</span>
            <span className="text-[#ff9d76]">{derived.physStatusRes}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">E.RES (INT)</span>
            <span className="text-[#6ec4ff]">{derived.elemStatusRes}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">EXTRA (DEX)</span>
            <span className="text-[#69e88c]">{derived.extraAttackChance}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9e97b3]">RANGE</span>
            <span className="text-[#e6dfcf]">{derived.range} tiles</span>
          </div>
        </div>

        <div className="pt-2 border-t border-[#2b2640] text-[10px] text-[#9e97b3] flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-[#ff7d4d] shrink-0" />
          <span>
            <span className="text-[#ff7d4d]">Fire</span> ›{' '}
            <span className="text-[#69e88c]">Wind</span> ›{' '}
            <span className="text-[#e3b06f]">Earth</span> ›{' '}
            <span className="text-[#5cd1ff]">Water</span> ›{' '}
            <span className="text-[#ff7d4d]">Fire</span> (1.35×) · Neutral 1.0×
          </span>
        </div>
      </div>

      {/* Quick Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            AudioFX.click();
            onOpenSkills();
          }}
          className="min-h-[46px] rounded-xl border border-[#3c3659] bg-[#191628] hover:border-[#d4a64a] text-xs font-semibold text-[#f1eadc] flex items-center justify-center gap-1.5"
        >
          <BookOpen className="w-4 h-4 text-[#3ec6ff]" />
          Skills ({hero.skills.length})
        </button>
        <button
          type="button"
          disabled={hero.hp >= derived.maxHp}
          onClick={() => {
            AudioFX.heal();
            onRest();
          }}
          className="min-h-[46px] rounded-xl border border-[#2f8a52] bg-[#12291c] hover:bg-[#173625] text-xs font-semibold text-[#7bf0a7] flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <Heart className="w-4 h-4" />
          {hero.hp >= derived.maxHp ? 'Full HP' : 'Rest & Heal'}
        </button>
      </div>

      <ItemDetailModal
        open={liveInspected !== null}
        item={liveInspected}
        hero={hero}
        elementalCores={elementalCores}
        context="equipped"
        onClose={() => setInspectedSlotItem(null)}
        onUpgrade={onUpgradeItem}
      />
    </div>
  );
};

/* =========================================================
   REALMS VIEW (STORY DUNGEONS 1 – 11 SEQUENTIAL)
   ========================================================= */
interface RealmsViewProps {
  hero: Hero;
  clearedDungeons: string[];
  difficulty: number;
  onDifficultyChange: (d: number) => void;
  onEnterDungeon: (dg: DungeonDef) => void;
}

export const RealmsView: React.FC<RealmsViewProps> = ({
  hero,
  clearedDungeons,
  difficulty,
  onDifficultyChange,
  onEnterDungeon,
}) => {
  const diff = getDiffStats(difficulty);

  return (
    <div className="space-y-3 pb-4">
      {/* Compact Difficulty Strip */}
      <div className="crypt-surface rounded-xl px-3.5 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#9e97b3]">Realm Difficulty</span>
          <strong className="font-mono text-[#ffd452]">
            {diff.level}/10 · {diff.label} ({diff.rewardMult}×)
          </strong>
        </div>
        <input
          type="range"
          min={1}
          max={10}
          value={diff.level}
          onChange={(e) => onDifficultyChange(Number(e.target.value))}
          className="crypt-slider"
          aria-label="Realm difficulty"
        />
      </div>

      {/* Story Realms 1 - 11 (Sequential + Level Requirement) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9e97b3] px-0.5">
          <span>Story Realms (1 – 11)</span>
          <span className="font-mono text-[#ffd452]">{clearedDungeons.length}/11 Cleared</span>
        </div>
        {DUNGEONS.map((dg, idx) => {
          const cleared = clearedDungeons.includes(dg.id);
          const status = getDungeonUnlockStatus(dg, hero.level, clearedDungeons);
          const elInfo = ELEMENT_INFO[dg.defaultElement];
          const lockReasons: string[] = [];
          if (status.needsPrev) lockReasons.push(`Clear ${status.needsPrev.name}`);
          if (status.needsLevel) lockReasons.push(`Reach Lv.${dg.reqLevel}`);

          return (
            <div
              key={dg.id}
              className={`rounded-xl p-3 border transition-colors ${
                status.unlocked
                  ? 'bg-[#141121] border-[#3d365c]'
                  : 'bg-[#0e0c17] border-[#262238] opacity-75'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="w-11 h-11 rounded-lg bg-[#0a0812] border border-[#342e4d] flex items-center justify-center shrink-0">
                  <SpritePreview spriteKey={dg.boss.sprite} size={40} flip />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-[#9e97b3] shrink-0">
                      #{idx + 1}
                    </span>
                    <strong className="font-display text-sm text-[#f1eadc] truncate">
                      {dg.name}
                    </strong>
                    {cleared && (
                      <Check
                        className="w-3.5 h-3.5 text-[#59e388] shrink-0"
                        aria-label="Cleared"
                      />
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-[#9e97b3] mt-0.5 truncate">
                    Lv.{dg.reqLevel} · {dg.floors}F ·{' '}
                    <span className={elInfo.textClass}>{elInfo.label}</span> · Boss Lv.
                    {dg.reqLevel + 5}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!status.unlocked}
                  onClick={() => {
                    AudioFX.click();
                    onEnterDungeon(dg);
                  }}
                  className={`min-h-[42px] px-3.5 rounded-lg border text-xs font-semibold shrink-0 flex items-center gap-1 ${
                    status.unlocked
                      ? 'border-[#d4a64a] bg-[#453213] hover:bg-[#5c431a] text-[#fff3d1]'
                      : 'border-[#2f2a45] bg-[#14111f] text-[#7a7391]'
                  }`}
                >
                  {status.unlocked ? (
                    'Enter'
                  ) : (
                    <>
                      <Lock className="w-3 h-3" />
                      Locked
                    </>
                  )}
                </button>
              </div>
              {!status.unlocked && lockReasons.length > 0 && (
                <div className="mt-1.5 text-[10px] text-[#e0989f] font-medium">
                  Unlock: {lockReasons.join(' & ')}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================
   OUROBOROS PALACE TAB VIEW (DEDICATED DUNGEON 12 HUB TAB)
   ========================================================= */
interface OuroborosTabViewProps {
  hero: Hero;
  record: OuroborosRecord | null;
  onEnterOuroboros: () => void;
  onOpenRecordModal: () => void;
}

const SPIRE_MILESTONES = [1, 11, 22, 50, 75, 100, 150];

export const OuroborosTabView: React.FC<OuroborosTabViewProps> = ({
  hero,
  record,
  onEnterOuroboros,
  onOpenRecordModal,
}) => {
  const unlocked = hero.level >= OUROBOROS_PALACE.reqLevel;
  const bestFloor = record?.highestFloor || 0;
  const climbPct = Math.min(100, (bestFloor / OUROBOROS_PALACE.maxFloors) * 100);
  const unlockPct = Math.min(100, (hero.level / OUROBOROS_PALACE.reqLevel) * 100);
  const coreDropRate = getElementalCoreDropChance(hero.stats.luk, hero.isLuckChosen);

  return (
    <div className="space-y-3 pb-4">
      {/* Heroic Spire Header Card */}
      <div className="rounded-2xl bg-gradient-to-b from-[#2b1544] via-[#1a0f2b] to-[#110a1c] border-2 border-[#9e52d9] p-4 space-y-3 shadow-xl relative overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#d299ff]">
              <InfinityIcon className="w-3.5 h-3.5" />
              <span>Dungeon 12 · Endless Boss Spire</span>
            </div>
            <h2 className="font-display text-xl font-bold text-[#ffd452] mt-0.5 leading-tight">
              {OUROBOROS_PALACE.name}
            </h2>
            <div className="text-[11px] font-mono text-[#cfc2e0] mt-0.5">
              Req Lv.{OUROBOROS_PALACE.reqLevel} · 150 Floors · Peak Difficulty 10
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#12091f] border border-[#7b3ba8] flex items-center justify-center shrink-0">
            <SpritePreview spriteKey={DUNGEONS[10].boss.sprite} size={42} animated flip />
          </div>
        </div>

        <p className="text-xs text-[#e6dcf2]/90 leading-relaxed">{OUROBOROS_PALACE.storyIn}</p>

        {!unlocked && (
          <div className="space-y-1 p-2.5 rounded-xl bg-[#0e0818]/90 border border-[#4a3066]">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[#c7b3de]">Unlock Progress</span>
              <span className="text-[#ffd452] font-bold">
                Lv.{hero.level} / {OUROBOROS_PALACE.reqLevel}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#07040d] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#7b3ba8] to-[#ffd452]"
                style={{ width: `${unlockPct}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={!unlocked}
          onClick={() => {
            AudioFX.click();
            onEnterOuroboros();
          }}
          className={`w-full min-h-[48px] rounded-xl border-2 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
            unlocked
              ? 'border-[#d4a64a] bg-gradient-to-r from-[#4f2178] to-[#632996] hover:brightness-110 text-[#fff3d1] shadow-lg'
              : 'border-[#3a2d4d] bg-[#161021] text-[#8a7ea1]'
          }`}
        >
          {unlocked ? (
            <>
              <Swords className="w-4 h-4 text-[#ffd452]" />
              Enter Ouroboros Palace
            </>
          ) : (
            <>
              <Lock className="w-4 h-4" />
              Requires Level {OUROBOROS_PALACE.reqLevel}
            </>
          )}
        </button>
      </div>

      {/* Spire Milestone Track */}
      <div className="rounded-2xl bg-[#130e20] border border-[#3d2959] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold uppercase tracking-wider text-[#e0b8ff] flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#ffd452]" />
            Ascension Progress
          </span>
          <span className="font-mono font-bold text-[#ffd452] tabular-nums">
            F{bestFloor} / {OUROBOROS_PALACE.maxFloors} ({Math.round(climbPct)}%)
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-[#090611] border border-[#2d1f42] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#7b3ba8] via-[#c76bff] to-[#ffd452]"
            style={{ width: `${climbPct}%` }}
          />
        </div>
        <div className="grid grid-cols-7 gap-1 text-center font-mono text-[9px] tabular-nums">
          {SPIRE_MILESTONES.map((fl) => {
            const reached = bestFloor >= fl;
            return (
              <div
                key={fl}
                className={`py-1 rounded-md border ${
                  reached
                    ? 'border-[#d4a64a] bg-[#362812] text-[#ffd452] font-bold'
                    : 'border-[#2b2040] bg-[#0c0814] text-[#7c7094]'
                }`}
              >
                F{fl}
              </div>
            );
          })}
        </div>
      </div>

      {/* 11-Boss Rotation Preview */}
      <div className="rounded-2xl bg-[#130e20] border border-[#3d2959] p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#ffd452]">
            Boss Rotation (11 Guardians)
          </span>
          <span className="text-[10px] font-mono text-[#a695bd]">14 Cycles · Random Elem</span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {DUNGEONS.map((dg, i) => (
            <div
              key={dg.id}
              className="w-[88px] shrink-0 rounded-xl bg-[#0c0815] border border-[#302247] p-2 flex flex-col items-center text-center gap-1"
            >
              <span className="text-[9px] font-mono text-[#c76bff] font-bold">F{i + 1}+</span>
              <SpritePreview spriteKey={dg.boss.sprite} size={38} flip />
              <div className="text-[10px] font-bold text-[#f1eadc] truncate w-full">
                {dg.boss.name}
              </div>
              <div className="text-[9px] font-mono text-[#9e97b3]">Lv.{dg.reqLevel + 5}+</div>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-[#a695bd] leading-relaxed">
          Starts at the {DUNGEONS[0].boss.name} (Cycle 1) and ascends through all 11 Realm Bosses at
          maximum stats. Each completed cycle scales boss HP, ATK, DEF, and level further while
          re-rolling their element every floor.
        </p>
      </div>

      {/* Gauntlet Rules & Chest Reward Tiers */}
      <div className="rounded-2xl bg-[#130e20] border border-[#3d2959] p-3.5 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#8de8ff] flex items-center gap-1.5">
          <PackageOpen className="w-3.5 h-3.5 text-[#3ec6ff]" />
          Chest Rewards & Rules
        </div>
        <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
          <div className="p-2 rounded-lg bg-[#0d0917] border border-[#2f6e49]">
            <div className="font-mono text-[#59e388] font-bold">F1 – F14</div>
            <div className="text-[#cfc8dc] mt-0.5">Uncommon+</div>
          </div>
          <div className="p-2 rounded-lg bg-[#0d0917] border border-[#2a6585]">
            <div className="font-mono text-[#3ec6ff] font-bold">F15 – F39</div>
            <div className="text-[#cfc8dc] mt-0.5">Rare+</div>
          </div>
          <div className="p-2 rounded-lg bg-[#0d0917] border border-[#7b3ba8]">
            <div className="font-mono text-[#d299ff] font-bold">F40 – F150</div>
            <div className="text-[#cfc8dc] mt-0.5">Epic+ Gear</div>
          </div>
        </div>
        <div className="space-y-1 text-[11px] text-[#b9aecb] pt-1">
          <div>
            · <strong className="text-[#f1eadc]">Guaranteed Chest</strong> after every boss victory
            (auto-looted with +35% Max HP recovery).
          </div>
          <div>
            · <strong className="text-[#3ec6ff]">Elemental Core</strong> guaranteed every 5th floor,
            plus <span className="font-mono text-[#8de8ff]">{coreDropRate}%</span> LUK drop chance.
          </div>
          <div>
            · <strong className="text-[#ff9aa6]">10s Boss Turn Timer</strong> during combat ·{' '}
            <strong className="text-[#59e388]">0g lost</strong> on defeat.
          </div>
        </div>
      </div>

      {/* Embedded Local Hall of Records */}
      <div className="rounded-2xl bg-[#160f26] border border-[#6e3ea1] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#ffd452]">
            Hall of Records (Device Local)
          </span>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onOpenRecordModal();
            }}
            className="text-[11px] text-[#e0b8ff] hover:text-[#ffd452] font-medium flex items-center gap-1"
          >
            <Info className="w-3.5 h-3.5" />
            Full Loadout
          </button>
        </div>

        {!record ? (
          <div className="py-3 text-center text-xs text-[#9e97b3]">
            No champion has cleared Floor 1 yet. Defeat a Palace boss to etch your build and clear
            time here.
          </div>
        ) : (
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#0c0815] border border-[#4a2e6b]">
            <div className="w-14 h-14 rounded-lg bg-[#181029] border border-[#6e3ea1] flex items-center justify-center shrink-0">
              <SpritePreview spriteKey={record.heroSprite} size={48} animated />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-[#f1eadc] truncate">{record.heroName}</div>
              <div className="text-[11px] text-[#9e97b3]">
                <span className={CLASS_INFO[record.heroClass].colorClass}>
                  {CLASS_INFO[record.heroClass].name}
                </span>{' '}
                · Lv.{record.heroLevel} · {record.skills.length} skills
              </div>
              <div className="flex items-center gap-3 mt-1 text-xs font-mono tabular-nums">
                <span className="text-[#ffd452] font-bold">F{record.highestFloor} / 150</span>
                <span className="text-[#c76bff] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDuration(record.totalTimeMs)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================
   BAG & FORGE VIEW (GRAPHIC EQUIPPED TAB + 4-COL ICON GRID)
   ========================================================= */
interface BagViewProps {
  hero: Hero;
  inventory: GameItem[];
  elementalCores: number;
  floorBuff?: FloorBuff | null;
  defaultTab?: 'equipped' | 'bag';
  onEquip: (itemId: string) => void;
  onUseHealing: (itemId: string) => void;
  onDrop: (itemId: string) => void;
  onUpgradeItem: (itemId: string) => void;
}

type BagFilter = 'all' | 'weapon' | 'upper' | 'body' | 'lower' | 'healing';

export const BagView: React.FC<BagViewProps> = ({
  hero,
  inventory,
  elementalCores,
  floorBuff = null,
  defaultTab = 'bag',
  onEquip,
  onUseHealing,
  onDrop,
  onUpgradeItem,
}) => {
  const [section, setSection] = useState<'equipped' | 'bag'>(defaultTab);
  const [filter, setFilter] = useState<BagFilter>('all');
  const [selectedRef, setSelectedRef] = useState<{
    id: string;
    context: 'equipped' | 'inventory';
  } | null>(null);

  useEffect(() => {
    setSection(defaultTab);
  }, [defaultTab]);

  const derived = useMemo(() => computeHeroDerived(hero, floorBuff), [hero, floorBuff]);
  const eq = heroEq(hero);

  const filtered = inventory.filter((it) => {
    if (filter === 'all') return true;
    if (filter === 'weapon') return it.kind === 'weapon';
    if (filter === 'healing') return it.kind === 'healing';
    return it.kind === 'armor' && it.slot === filter;
  });

  // Always resolve the live item from hero/inventory so quantities & upgrades stay synced
  const selectedItem = useMemo<GameItem | null>(() => {
    if (!selectedRef) return null;
    if (selectedRef.context === 'equipped') {
      return (
        [hero.weapon, hero.armorUpper, hero.armorBody, hero.armorLower].find(
          (x) => x && x.id === selectedRef.id
        ) || null
      );
    }
    return inventory.find((i) => i.id === selectedRef.id) || null;
  }, [hero.armorBody, hero.armorLower, hero.armorUpper, hero.weapon, inventory, selectedRef]);

  const renderPaperDollSlot = (label: string, item: WeaponItem | ArmorItem | null) => {
    if (!item) {
      return (
        <div className="flex flex-col items-center gap-1 w-[76px]">
          <div className="w-[68px] h-[68px] rounded-xl border-2 border-dashed border-[#342e4d] bg-[#0b0914] flex items-center justify-center text-[10px] text-[#6a6285]">
            Empty
          </div>
          <span className="text-[10px] font-mono uppercase text-[#7a7391]">{label}</span>
        </div>
      );
    }
    const rar = RARITY_BY_KEY[item.rarity];
    const cost = getEquipmentUpgradeCost(item.level);
    return (
      <button
        type="button"
        onClick={() => {
          AudioFX.click();
          setSelectedRef({ id: item.id, context: 'equipped' });
        }}
        className="flex flex-col items-center gap-1 w-[76px] group"
      >
        <div
          className={`w-[68px] h-[68px] rounded-xl border-2 ${rar.borderClass} bg-[#131022] group-hover:bg-[#1c1730] active:scale-[0.96] transition-all relative flex items-center justify-center shadow-lg`}
        >
          <ItemIcon item={item} size={46} />
          <span className="absolute top-1 left-1 text-[8px] font-mono font-bold text-[#cfc8dc] bg-[#09070f]/85 px-1 py-0.5 rounded-xs leading-none">
            L{item.level}
          </span>
          {item.kind === 'weapon' && item.elements.length > 0 && (
            <span className="absolute top-1 right-1 flex gap-0.5">
              {item.elements.map((el) => (
                <span
                  key={el}
                  className="w-2 h-2 rounded-full border border-[#09070f]"
                  style={{ backgroundColor: ELEMENT_INFO[el].hex }}
                />
              ))}
            </span>
          )}
          {item.upgradeCount > 0 && (
            <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold text-[#8de8ff] bg-[#09070f]/85 px-1 py-0.5 rounded-xs leading-none">
              +{item.upgradeCount}
            </span>
          )}
          {elementalCores >= cost && (
            <span
              className="absolute bottom-1 left-1 w-2 h-2 rounded-full bg-[#3ec6ff]"
              title="Ready to upgrade"
            />
          )}
        </div>
        <span className={`text-[10px] font-semibold truncate w-full text-center ${rar.textClass}`}>
          {label}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-3 pb-4">
      {/* Cores Banner */}
      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0d1a26] border border-[#275773] text-xs">
        <span className="flex items-center gap-1.5 text-[#8de8ff] font-semibold">
          <Gem className="w-4 h-4 text-[#3ec6ff]" />
          Elemental Cores: <strong className="font-mono text-white">{elementalCores}</strong>
        </span>
        <span className="text-[10px] font-mono text-[#9e97b3]">Forge = Lv ÷ 2</span>
      </div>

      {/* Dedicated Equipped vs Inventory Tab Switcher */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            AudioFX.click();
            setSection('equipped');
          }}
          className={`min-h-[40px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            section === 'equipped'
              ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
              : 'border-[#342e4d] bg-[#141121] text-[#9e97b3]'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          Equipped
        </button>
        <button
          type="button"
          onClick={() => {
            AudioFX.click();
            setSection('bag');
          }}
          className={`min-h-[40px] rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            section === 'bag'
              ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
              : 'border-[#342e4d] bg-[#141121] text-[#9e97b3]'
          }`}
        >
          <Backpack className="w-3.5 h-3.5" />
          Inventory ({inventory.length})
        </button>
      </div>

      {section === 'equipped' ? (
        <div className="space-y-3">
          {/* Graphic Character Paper-Doll */}
          <div className="rounded-2xl bg-gradient-to-b from-[#1a152c] to-[#0e0b18] border border-[#463d66] p-4 flex flex-col items-center gap-3">
            {/* Upper (Helm) */}
            {renderPaperDollSlot('Upper', hero.armorUpper)}

            {/* Middle Row: Weapon — Animated Hero — Body */}
            <div className="w-full flex items-center justify-around gap-2">
              {renderPaperDollSlot('Weapon', hero.weapon)}

              <div className="w-[108px] h-[108px] rounded-2xl bg-[#090710] border-2 border-[#d4a64a]/65 flex flex-col items-center justify-center relative shadow-inner shrink-0">
                <div className="absolute inset-2 rounded-full border border-[#d4a64a]/15 pointer-events-none" />
                <SpritePreview spriteKey={hero.sprite} size={88} animated equipment={eq} />
              </div>

              {renderPaperDollSlot('Body', hero.armorBody)}
            </div>

            {/* Lower (Greaves/Boots) */}
            {renderPaperDollSlot('Lower', hero.armorLower)}

            <div className="text-[10px] text-[#9e97b3] pt-0.5">
              Tap any slot to inspect stats or reinforce with Cores
            </div>
          </div>

          {/* Compact Live Combat Totals */}
          <div className="grid grid-cols-5 gap-1.5 text-center font-mono tabular-nums text-[11px]">
            <div className="p-2 rounded-lg bg-[#100e1a] border border-[#2d2745]">
              <div className="text-[9px] text-[#9e97b3]">HP</div>
              <div className="text-[#59e388] font-bold">{derived.maxHp}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#100e1a] border border-[#2d2745]">
              <div className="text-[9px] text-[#9e97b3]">P.ATK</div>
              <div className="text-[#f1eadc] font-bold">{derived.physAtk}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#100e1a] border border-[#2d2745]">
              <div className="text-[9px] text-[#9e97b3]">E.ATK</div>
              <div className="text-[#6ec4ff] font-bold">{derived.elemAtk}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#100e1a] border border-[#2d2745]">
              <div className="text-[9px] text-[#9e97b3]">P.DEF</div>
              <div className="text-[#f1eadc] font-bold">{derived.physDef}</div>
            </div>
            <div className="p-2 rounded-lg bg-[#100e1a] border border-[#2d2745]">
              <div className="text-[9px] text-[#9e97b3]">E.DEF</div>
              <div className="text-[#6ec4ff] font-bold">{derived.elemDef}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Compact Category Filter Row */}
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {(
              [
                ['all', 'All'],
                ['weapon', 'Wpn'],
                ['upper', 'Upper'],
                ['body', 'Body'],
                ['lower', 'Lower'],
                ['healing', 'Heal'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  AudioFX.click();
                  setFilter(k);
                }}
                className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 ${
                  filter === k
                    ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
                    : 'border-[#342e4d] bg-[#141121] text-[#9e97b3]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Compact 4-Column Icon Grid */}
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#9e97b3] rounded-xl bg-[#100e1a] border border-[#2c2742]">
              No items in this category.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2">
                {filtered.map((it) => {
                  const wrongClass = it.kind === 'weapon' && it.classReq !== hero.heroClass;
                  return (
                    <ItemIconTile
                      key={it.id}
                      item={it}
                      wrongClass={wrongClass}
                      onClick={() => setSelectedRef({ id: it.id, context: 'inventory' })}
                    />
                  );
                })}
              </div>
              <div className="text-[10px] text-[#7a7391] text-center">
                Tap an item icon to view details & actions
              </div>
            </>
          )}
        </div>
      )}

      {/* Popup Window for Details & Actions */}
      <ItemDetailModal
        open={selectedItem !== null}
        item={selectedItem}
        hero={hero}
        elementalCores={elementalCores}
        context={selectedRef?.context || 'inventory'}
        floorBuff={floorBuff}
        onClose={() => setSelectedRef(null)}
        onEquip={onEquip}
        onUseHealing={onUseHealing}
        onUpgrade={onUpgradeItem}
        onDrop={onDrop}
      />
    </div>
  );
};

/* =========================================================
   ROSTER VIEW (SWITCH HERO & DUEL CHAMPIONS)
   ========================================================= */
interface RosterViewProps {
  state: GameState;
  onSwitchHero: (heroId: string) => void;
  onDuelRecruit: (dg: DungeonDef) => void;
}

export const RosterView: React.FC<RosterViewProps> = ({
  state,
  onSwitchHero,
  onDuelRecruit,
}) => {
  const heroes = Object.values(state.heroes);

  return (
    <div className="space-y-4 pb-4">
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
          Active Roster ({heroes.length})
        </div>
        {heroes.map((h) => {
          const active = h.id === state.activeHeroId;
          const d = computeHeroDerived(h);
          return (
            <div
              key={h.id}
              className={`p-3 rounded-xl border flex items-center gap-3 ${
                active ? 'bg-[#1d182d] border-[#d4a64a]' : 'bg-[#12101d] border-[#342e4d]'
              }`}
            >
              <div className="w-12 h-12 rounded-lg bg-[#0b0914] border border-[#3c3659] flex items-center justify-center shrink-0">
                <SpritePreview spriteKey={h.sprite} size={44} equipment={heroEq(h)} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#f1eadc] truncate flex items-center gap-1.5">
                  {h.name}
                  {active && <Crown className="w-3.5 h-3.5 text-[#ffd452] shrink-0" />}
                </div>
                <div className="text-[11px] font-mono text-[#9e97b3]">
                  <span className={CLASS_INFO[h.heroClass].colorClass}>
                    {CLASS_INFO[h.heroClass].name}
                  </span>{' '}
                  · Lv.{h.level} · HP {d.maxHp}
                </div>
              </div>
              <button
                type="button"
                disabled={active}
                onClick={() => {
                  AudioFX.click();
                  onSwitchHero(h.id);
                }}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold shrink-0 ${
                  active
                    ? 'border-[#d4a64a]/50 bg-[#2d2312] text-[#ffd452]'
                    : 'border-[#3c3659] bg-[#1e1a2e] text-[#f1eadc]'
                }`}
              >
                {active ? 'Active' : 'Select'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9e97b3]">
          Realm Champions
        </div>
        {DUNGEONS.map((dg) => {
          const r = dg.recruit;
          const recruited = state.recruitedIds.includes(r.id);
          const unlocked = state.unlockedRecruits.includes(dg.id);
          if (recruited) return null;
          return (
            <div
              key={r.id}
              className="p-3 rounded-xl bg-[#110f1c] border border-[#2f2947] flex items-center gap-3"
            >
              <div className="w-11 h-11 rounded-lg bg-[#0a0812] border border-[#342e4d] flex items-center justify-center shrink-0">
                <SpritePreview spriteKey={r.sprite} size={40} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#f1eadc] truncate">
                  {r.name} · {r.title}
                </div>
                <div className="text-[10px] text-[#9e97b3] truncate">
                  <span className={CLASS_INFO[r.baseClass].colorClass}>
                    {CLASS_INFO[r.baseClass].name}
                  </span>{' '}
                  ·{' '}
                  <span className={ELEMENT_INFO[r.element].textClass}>
                    {ELEMENT_INFO[r.element].label}
                  </span>{' '}
                  · {unlocked ? r.skill.name : `Clear ${dg.name}`}
                </div>
              </div>
              {unlocked ? (
                <button
                  type="button"
                  onClick={() => {
                    AudioFX.click();
                    onDuelRecruit(dg);
                  }}
                  className="min-h-[40px] px-3 rounded-lg border border-[#d4a64a] bg-[#453213] text-xs font-semibold text-[#fff3d1] shrink-0"
                >
                  Duel
                </button>
              ) : (
                <span className="text-[10px] font-mono text-[#7a7391] flex items-center gap-1 shrink-0">
                  <Lock className="w-3 h-3" /> Locked
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* =========================================================
   STORE VIEW (COMPACT ICON GRIDS FOR BUY & SELL)
   ========================================================= */
interface StoreViewProps {
  hero: Hero;
  stock: GameItem[];
  inventory: GameItem[];
  onBuy: (itemId: string) => void;
  onSell: (itemId: string) => void;
  onRefresh: () => void;
}

export const StoreView: React.FC<StoreViewProps> = ({
  hero,
  stock,
  inventory,
  onBuy,
  onSell,
  onRefresh,
}) => {
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedItem = useMemo(() => {
    if (!selectedId) return null;
    return (mode === 'buy' ? stock : inventory).find((i) => i.id === selectedId) || null;
  }, [inventory, mode, selectedId, stock]);

  return (
    <div className="space-y-3 pb-4">
      <div className="flex items-center justify-between gap-2 p-3 rounded-xl crypt-surface">
        <span className="text-xs font-mono font-bold text-[#ffd452] flex items-center gap-1.5">
          <Coins className="w-4 h-4" />
          {hero.gold}g
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setSelectedId(null);
              setMode('buy');
            }}
            className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold ${
              mode === 'buy'
                ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
                : 'border-[#342e4d] bg-[#141121] text-[#9e97b3]'
            }`}
          >
            Buy ({stock.length})
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setSelectedId(null);
              setMode('sell');
            }}
            className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold ${
              mode === 'sell'
                ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
                : 'border-[#342e4d] bg-[#141121] text-[#9e97b3]'
            }`}
          >
            Sell ({inventory.length})
          </button>
          {mode === 'buy' && (
            <button
              type="button"
              disabled={hero.gold < 30}
              onClick={onRefresh}
              aria-label="Restock store for 30 gold"
              className="min-h-[36px] px-2.5 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-[11px] font-mono text-[#f1eadc] flex items-center gap-1 disabled:opacity-40"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#ffd452]" />
              30g
            </button>
          )}
        </div>
      </div>

      {mode === 'buy' ? (
        stock.length === 0 ? (
          <p className="text-xs text-[#9e97b3] text-center py-8 rounded-xl bg-[#100e1a] border border-[#2c2742]">
            Sold out! Tap restock for fresh wares.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              {stock.map((it) => {
                const canAfford = hero.gold >= it.price;
                const wrongClass = it.kind === 'weapon' && it.classReq !== hero.heroClass;
                return (
                  <ItemIconTile
                    key={it.id}
                    item={it}
                    wrongClass={wrongClass}
                    muted={!canAfford}
                    bottomTag={`${it.price}g`}
                    bottomTagColor={canAfford ? 'text-[#ffd452]' : 'text-[#ff7685]'}
                    onClick={() => setSelectedId(it.id)}
                  />
                );
              })}
            </div>
            <div className="text-[10px] text-[#7a7391] text-center">
              Tap any ware to inspect & purchase
            </div>
          </>
        )
      ) : inventory.length === 0 ? (
        <p className="text-xs text-[#9e97b3] text-center py-8 rounded-xl bg-[#100e1a] border border-[#2c2742]">
          Your bag is empty.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {inventory.map((it) => {
              const val = Math.max(4, Math.round(it.price * 0.5));
              return (
                <ItemIconTile
                  key={it.id}
                  item={it}
                  topLeftTag={it.kind === 'healing' ? `×${it.qty}` : `L${it.level}`}
                  bottomTag={`+${val}g`}
                  bottomTagColor="text-[#7bf0a7]"
                  onClick={() => setSelectedId(it.id)}
                />
              );
            })}
          </div>
          <div className="text-[10px] text-[#7a7391] text-center">
            Tap any item to inspect & sell for gold
          </div>
        </>
      )}

      <ItemDetailModal
        open={selectedItem !== null}
        item={selectedItem}
        hero={hero}
        context={mode}
        onClose={() => setSelectedId(null)}
        onBuy={onBuy}
        onSell={onSell}
      />
    </div>
  );
};
