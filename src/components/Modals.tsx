import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpCircle,
  BookOpen,
  Clock,
  Coins,
  Download,
  Gem,
  Hammer,
  Minus,
  Music,
  Plus,
  RotateCcw,
  ScrollText,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Vibrate,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioFX } from '../game/audio';
import {
  ARMOR_SLOT_INFO,
  CHANGELOG,
  CLASS_INFO,
  ELEMENT_INFO,
  RARITY_BY_KEY,
} from '../game/data';
import {
  computeHeroDerived,
  formatDuration,
  generateChargedDraftPool,
  generateNormalDraftPool,
  getDiffStats,
  getElementalCoreDropChance,
  getEquipmentUpgradeCost,
  previewUpgradedItem,
  upgradePassive,
  upgradeSkill,
} from '../game/engine';
import { estimateSaveBytes } from '../game/storage';
import type {
  ArmorItem,
  FloorBuff,
  GameItem,
  GameState,
  Hero,
  HeroClass,
  LocalPreferences,
  OuroborosRecord,
  Passive,
  Skill,
  StatBlock,
  WeaponItem,
} from '../game/types';
import { ItemIcon } from './ItemIcon';
import { ModalSheet } from './ModalSheet';
import { SpritePreview } from './SpritePreview';

export type SkillMasterySelection =
  | { kind: 'addSkill'; skill: Skill }
  | { kind: 'addPassive'; passive: Passive }
  | { kind: 'upgradeSkill'; skillId: string }
  | { kind: 'upgradePassive'; passiveId: string; isInnate: boolean };

const STAT_META: {
  key: keyof StatBlock;
  label: string;
  desc: string;
  color: string;
}[] = [
  {
    key: 'str',
    label: 'STR',
    desc: 'Melee P.ATK, Max HP, P.DEF & Phys Status Res (max 50% @ 150)',
    color: 'text-[#ff766b]',
  },
  {
    key: 'dex',
    label: 'DEX',
    desc: 'Ranged P.ATK, ACC, Evade & Extra Attack (max 75% @ 150)',
    color: 'text-[#69e88c]',
  },
  {
    key: 'int',
    label: 'INT',
    desc: 'Magic E.ATK, E.DEF & Elem Status Res (max 50% @ 150)',
    color: 'text-[#6ec4ff]',
  },
  {
    key: 'luk',
    label: 'LUK',
    desc: 'Crit Chance/Dmg, Loot Rarity & Core Drop Rate (max 20%)',
    color: 'text-[#ffd452]',
  },
];

/* =========================================================
   CHARACTER CREATION MODAL
   ========================================================= */
interface CharacterCreationModalProps {
  open: boolean;
  canCancel: boolean;
  onCancel?: () => void;
  onCreate: (name: string, stats: StatBlock) => void;
}

export const CharacterCreationModal: React.FC<CharacterCreationModalProps> = ({
  open,
  canCancel,
  onCancel,
  onCreate,
}) => {
  const [name, setName] = useState('Aldric');
  const [stats, setStats] = useState<StatBlock>({ str: 6, dex: 3, int: 3, luk: 3 });

  useEffect(() => {
    if (open) {
      setName('Aldric');
      setStats({ str: 6, dex: 3, int: 3, luk: 3 });
    }
  }, [open]);

  const total = stats.str + stats.dex + stats.int + stats.luk;
  const remaining = 15 - total;

  const previewClass: { cls: HeroClass; isLuck: boolean } = useMemo(() => {
    const mx = Math.max(stats.str, stats.dex, stats.int, stats.luk);
    if (stats.luk === mx) return { cls: 'ranged', isLuck: true };
    if (stats.str === mx) return { cls: 'melee', isLuck: false };
    if (stats.dex === mx) return { cls: 'ranged', isLuck: false };
    return { cls: 'magic', isLuck: false };
  }, [stats]);

  const adjust = (k: keyof StatBlock, delta: number) => {
    setStats((prev) => {
      const nextVal = prev[k] + delta;
      if (nextVal < 0) return prev;
      if (delta > 0 && remaining <= 0) return prev;
      AudioFX.click();
      return { ...prev, [k]: nextVal };
    });
  };

  return (
    <ModalSheet
      open={open}
      title="Forge Your Hero"
      subtitle="Distribute 15 starting points · Highest stat picks your class"
      locked={!canCancel}
      onClose={canCancel ? onCancel : undefined}
      footer={
        <>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                onCancel();
              }}
              className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs font-medium"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={remaining !== 0}
            onClick={() => {
              AudioFX.levelUp();
              onCreate(name.trim() || 'Aldric', stats);
            }}
            className="min-h-[46px] px-6 rounded-lg border border-[#d4a64a] bg-[#523b16] hover:bg-[#694d1e] text-sm font-semibold text-[#fff3d1] disabled:opacity-40"
          >
            Begin Journey
          </button>
        </>
      }
    >
      <div className="flex items-center gap-3 p-3 rounded-xl bg-[#100e1a] border border-[#342e4d]">
        <div className="w-16 h-16 rounded-xl bg-[#191529] border border-[#3c3659] flex items-center justify-center shrink-0">
          <SpritePreview spriteKey={`hero_${previewClass.cls}`} size={58} animated />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <input
            type="text"
            value={name}
            maxLength={18}
            onChange={(e) => setName(e.target.value)}
            placeholder="Hero name"
            aria-label="Hero name"
            className="w-full min-h-[38px] px-3 rounded-lg bg-[#0b0a10] border border-[#3c3659] text-sm font-semibold text-[#f1eadc]"
          />
          <div className="text-[11px] text-[#9e97b3]">
            Class:{' '}
            <strong
              className={
                previewClass.isLuck ? 'text-[#ffd452]' : CLASS_INFO[previewClass.cls].colorClass
              }
            >
              {previewClass.isLuck
                ? 'Luck-Chosen (Random + Core Bonus)'
                : CLASS_INFO[previewClass.cls].name}
            </strong>
            {' · '}Starts with full basic gear
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs px-1">
        <span className="text-[#9e97b3]">Points Remaining</span>
        <strong
          className={`font-mono text-sm ${remaining === 0 ? 'text-[#59e388]' : 'text-[#ffd452]'}`}
        >
          {remaining} / 15
        </strong>
      </div>

      <div className="space-y-2">
        {STAT_META.map((m) => (
          <div
            key={m.key}
            className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#100e1a] border border-[#2f2947]"
          >
            <div className="min-w-0 flex-1">
              <div className={`text-xs font-bold font-mono ${m.color}`}>{m.label}</div>
              <div className="text-[11px] text-[#9e97b3] leading-snug">{m.desc}</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={`Decrease ${m.label}`}
                disabled={stats[m.key] <= 0}
                onClick={() => adjust(m.key, -1)}
                className="w-10 h-10 rounded-lg border border-[#3c3659] bg-[#1e1a2e] flex items-center justify-center disabled:opacity-35"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-7 text-center font-mono text-sm font-bold tabular-nums">
                {stats[m.key]}
              </span>
              <button
                type="button"
                aria-label={`Increase ${m.label}`}
                disabled={remaining <= 0}
                onClick={() => adjust(m.key, 1)}
                className="w-10 h-10 rounded-lg border border-[#d4a64a]/70 bg-[#2d2314] flex items-center justify-center text-[#ffd452] disabled:opacity-35"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-[#9e97b3] leading-relaxed">
        Every level-up grants <strong className="text-[#ffd452]">3 stat points</strong>. All saves
        stay strictly offline on this device.
      </p>
    </ModalSheet>
  );
};

/* =========================================================
   STAT DISTRIBUTION MODAL (3 PTS / LEVEL)
   ========================================================= */
interface StatDistributionModalProps {
  open: boolean;
  hero: Hero;
  onClose: () => void;
  onConfirm: (add: StatBlock) => void;
}

export const StatDistributionModal: React.FC<StatDistributionModalProps> = ({
  open,
  hero,
  onClose,
  onConfirm,
}) => {
  const [add, setAdd] = useState<StatBlock>({ str: 0, dex: 0, int: 0, luk: 0 });

  useEffect(() => {
    if (open) setAdd({ str: 0, dex: 0, int: 0, luk: 0 });
  }, [open]);

  const spent = add.str + add.dex + add.int + add.luk;
  const left = Math.max(0, hero.unspentPoints - spent);

  const curDerived = useMemo(() => computeHeroDerived(hero), [hero]);
  const nextDerived = useMemo(
    () =>
      computeHeroDerived({
        ...hero,
        stats: {
          str: hero.stats.str + add.str,
          dex: hero.stats.dex + add.dex,
          int: hero.stats.int + add.int,
          luk: hero.stats.luk + add.luk,
        },
      }),
    [hero, add]
  );

  const bump = (k: keyof StatBlock, delta: number) => {
    setAdd((prev) => {
      if (delta < 0 && prev[k] <= 0) return prev;
      if (delta > 0 && left <= 0) return prev;
      AudioFX.click();
      return { ...prev, [k]: prev[k] + delta };
    });
  };

  return (
    <ModalSheet
      open={open}
      title="Allocate Stat Points"
      subtitle={`${hero.name} · Lv.${hero.level} (+3 pts per level-up)`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setAdd({ str: 0, dex: 0, int: 0, luk: 0 });
            }}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
          >
            Reset
          </button>
          <button
            type="button"
            disabled={spent === 0}
            onClick={() => {
              AudioFX.upgrade();
              onConfirm(add);
            }}
            className="min-h-[44px] px-5 rounded-lg border border-[#d4a64a] bg-[#523b16] text-xs font-semibold text-[#fff3d1] disabled:opacity-40"
          >
            Apply ({spent})
          </button>
        </>
      }
    >
      <div className="flex items-center justify-between text-xs px-1">
        <span className="text-[#9e97b3]">Unspent Points</span>
        <strong className="font-mono text-sm text-[#ffd452]">{left}</strong>
      </div>

      <div className="space-y-2">
        {STAT_META.map((m) => (
          <div
            key={m.key}
            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#100e1a] border border-[#2f2947]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <strong className={m.color}>{m.label}</strong>
                <span className="text-[#f1eadc]">{hero.stats[m.key]}</span>
                {add[m.key] > 0 && (
                  <span className="text-[#59e388] font-bold">+{add[m.key]}</span>
                )}
              </div>
              <div className="text-[10px] text-[#9e97b3] leading-snug mt-0.5">{m.desc}</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={`Remove ${m.label}`}
                disabled={add[m.key] <= 0}
                onClick={() => bump(m.key, -1)}
                className="w-10 h-10 rounded-lg border border-[#3c3659] bg-[#1e1a2e] flex items-center justify-center disabled:opacity-35"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={`Add ${m.label}`}
                disabled={left <= 0}
                onClick={() => bump(m.key, 1)}
                className="w-10 h-10 rounded-lg border border-[#d4a64a]/70 bg-[#2d2314] flex items-center justify-center text-[#ffd452] disabled:opacity-35"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Live Derived Stat Preview */}
      <div className="p-3 rounded-xl bg-[#0e0c18] border border-[#2e2845] grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
        {(
          [
            ['HP', curDerived.maxHp, nextDerived.maxHp, ''],
            ['P.ATK', curDerived.physAtk, nextDerived.physAtk, ''],
            ['E.ATK', curDerived.elemAtk, nextDerived.elemAtk, ''],
            ['P.DEF', curDerived.physDef, nextDerived.physDef, ''],
            ['E.DEF', curDerived.elemDef, nextDerived.elemDef, ''],
            ['P.RES', curDerived.physStatusRes, nextDerived.physStatusRes, '%'],
            ['E.RES', curDerived.elemStatusRes, nextDerived.elemStatusRes, '%'],
            ['EXTRA', curDerived.extraAttackChance, nextDerived.extraAttackChance, '%'],
          ] as const
        ).map(([lbl, before, after, suf]) => (
          <div key={lbl} className="flex items-center justify-between">
            <span className="text-[#9e97b3]">{lbl}</span>
            <span>
              <span className="text-[#e6dfcf]">
                {before}
                {suf}
              </span>
              {after !== before && (
                <span className="text-[#59e388] ml-1">
                  →{after}
                  {suf}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </ModalSheet>
  );
};

/* =========================================================
   REVISED SKILL MASTERY DRAFT MODAL
   - mode 'normal' (every 3 level-ups): Add (3 Active + 2 Passive) OR Upgrade existing Active/Passive
   - mode 'charged' (every 5 level-ups, or when both 3 & 5 trigger): Add (3 Charged) OR Upgrade existing Charged
   ========================================================= */
interface SkillDraftModalProps {
  open: boolean;
  mode: 'normal' | 'charged';
  hero: Hero;
  onClose?: () => void;
  onSelect: (selection: SkillMasterySelection) => void;
}

export const SkillDraftModal: React.FC<SkillDraftModalProps> = ({
  open,
  mode,
  hero,
  onClose,
  onSelect,
}) => {
  const [branch, setBranch] = useState<'choose' | 'add' | 'upgrade'>('choose');
  const [draftSeed, setDraftSeed] = useState(0);

  useEffect(() => {
    if (open) {
      setBranch('choose');
      setDraftSeed((s) => s + 1);
    }
  }, [open, mode, hero.id, hero.pendingSkillDrafts, hero.pendingChargedDrafts]);

  const normalPool = useMemo(
    () =>
      open && mode === 'normal'
        ? generateNormalDraftPool(hero.heroClass, hero.level)
        : { actives: [], passives: [] },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, mode, hero.heroClass, hero.level, draftSeed]
  );

  const chargedPool = useMemo(
    () => (open && mode === 'charged' ? generateChargedDraftPool(hero.heroClass) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, mode, hero.heroClass, draftSeed]
  );

  const existingNormals = hero.skills.filter((s) => s.type === 'normal');
  const existingCharged = hero.skills.filter((s) => s.type === 'charged');
  const existingPassives: { passive: Passive; isInnate: boolean }[] = [
    { passive: hero.passive, isInnate: true },
    ...hero.extraPassives.map((p) => ({ passive: p, isInnate: false })),
  ];

  const isCharged = mode === 'charged';
  const title = isCharged ? 'Charged Skill Mastery' : 'Skill Mastery Draft';
  const subtitle = isCharged
    ? `Every 5 level-ups · ${CLASS_INFO[hero.heroClass].name} Charged Skills`
    : `Every 3 level-ups · ${CLASS_INFO[hero.heroClass].name} Active & Passive Skills`;

  return (
    <ModalSheet
      open={open}
      title={title}
      subtitle={subtitle}
      size="wide"
      locked={branch !== 'choose'}
      onClose={branch === 'choose' ? onClose : undefined}
      footer={
        branch === 'choose' && onClose ? (
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
          >
            Decide Later
          </button>
        ) : branch !== 'choose' ? (
          <span className="text-[11px] text-[#9e97b3] mr-auto">
            Choice locked — select 1 option above to complete mastery.
          </span>
        ) : undefined
      }
    >
      {branch === 'choose' && (
        <div className="space-y-3 py-1">
          <p className="text-xs text-[#9e97b3] leading-relaxed">
            {isCharged
              ? 'Choose whether to learn 1 new random Charged Skill (3 choices) or upgrade an existing Charged Skill.'
              : 'Choose whether to learn 1 new Active or Passive Skill (3 Active & 2 Passive choices) or upgrade an existing Active/Passive skill.'}{' '}
            <span className="text-[#ffd452]">Once chosen, you cannot go back.</span>
          </p>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setBranch('add');
            }}
            className={`w-full text-left p-4 rounded-xl border transition-colors ${
              isCharged
                ? 'border-[#3ec6ff] bg-[#102c3d] hover:bg-[#14394f]'
                : 'border-[#d4a64a] bg-[#2e2310] hover:bg-[#3d2e14]'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#ffd452]">
              <Sparkles className={`w-4 h-4 ${isCharged ? 'text-[#3ec6ff]' : 'text-[#ffd452]'}`} />
              <span>{isCharged ? 'Add 1 New Charged Skill' : 'Add 1 Active or Passive Skill'}</span>
            </div>
            <p className="text-xs text-[#cfc8dc] mt-1">
              {isCharged
                ? `Pick from 3 random ${CLASS_INFO[hero.heroClass].name} Charged skills.`
                : `Pick from 3 random Active and 2 random Passive ${CLASS_INFO[hero.heroClass].name} skills.`}
            </p>
          </button>

          <button
            type="button"
            disabled={isCharged ? existingCharged.length === 0 : false}
            onClick={() => {
              AudioFX.click();
              setBranch('upgrade');
            }}
            className="w-full text-left p-4 rounded-xl border border-[#4a426e] bg-[#191628] hover:border-[#d4a64a] transition-colors disabled:opacity-40"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#f1eadc]">
              <ArrowUpCircle className="w-4 h-4 text-[#59e388]" />
              <span>
                {isCharged ? 'Upgrade 1 Existing Charged Skill' : 'Upgrade 1 Active or Passive Skill'}
              </span>
            </div>
            <p className="text-xs text-[#9e97b3] mt-1">
              {isCharged
                ? `Boost multiplier & effects on one of your ${existingCharged.length} Charged skills.`
                : `Boost one of your ${existingNormals.length} Active skills or ${existingPassives.length} Passives.`}
            </p>
          </button>
        </div>
      )}

      {branch === 'add' && !isCharged && (
        <div className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
            Active Skills (3 Random)
          </div>
          <div className="space-y-2">
            {normalPool.actives.map((sk) => (
              <button
                key={sk.id}
                type="button"
                onClick={() => {
                  AudioFX.levelUp();
                  onSelect({ kind: 'addSkill', skill: sk });
                }}
                className="w-full text-left p-3 rounded-xl border border-[#3c3659] bg-[#100e1a] hover:border-[#ffd452] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#f1eadc]">{sk.name}</strong>
                  <span className={`text-[11px] font-mono ${ELEMENT_INFO[sk.element].textClass}`}>
                    {ELEMENT_INFO[sk.element].label} ·{' '}
                    {sk.damageType === 'elemental'
                      ? 'Elem'
                      : sk.damageType === 'hybrid'
                        ? 'Hybrid'
                        : 'Phys'}
                  </span>
                </div>
                <p className="text-xs text-[#9e97b3] mt-1">{sk.desc}</p>
              </button>
            ))}
          </div>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#69e88c] pt-1">
            Passive Skills (2 Random)
          </div>
          <div className="space-y-2">
            {normalPool.passives.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  AudioFX.levelUp();
                  onSelect({ kind: 'addPassive', passive: p });
                }}
                className="w-full text-left p-3 rounded-xl border border-[#2f6e49] bg-[#0e1c15] hover:border-[#69e88c] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#a6f5bd]">{p.name}</strong>
                  <span className="text-[10px] font-mono text-[#69e88c]">Passive</span>
                </div>
                <p className="text-xs text-[#b7cfbf] mt-1">{p.desc}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {branch === 'add' && isCharged && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3ec6ff]">
            Charged Skills (3 Random)
          </div>
          {chargedPool.map((sk) => (
            <button
              key={sk.id}
              type="button"
              onClick={() => {
                AudioFX.levelUp();
                onSelect({ kind: 'addSkill', skill: sk });
              }}
              className="w-full text-left p-3.5 rounded-xl border border-[#2a6585] bg-[#0f1f2b] hover:border-[#3ec6ff] transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-[#e6f8ff]">{sk.name}</strong>
                <span className="text-xs font-mono text-[#3ec6ff]">{sk.cost || 5} Charge</span>
              </div>
              <div className={`text-[11px] font-mono mt-0.5 ${ELEMENT_INFO[sk.element].textClass}`}>
                {ELEMENT_INFO[sk.element].label} ·{' '}
                {sk.damageType === 'elemental'
                  ? 'Elem'
                  : sk.damageType === 'hybrid'
                    ? 'Hybrid'
                    : 'Phys'}
              </div>
              <p className="text-xs text-[#b6d3e3] mt-1">{sk.desc}</p>
            </button>
          ))}
        </div>
      )}

      {branch === 'upgrade' && !isCharged && (
        <div className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
            Active Skills
          </div>
          <div className="space-y-2">
            {existingNormals.map((sk) => {
              const next = upgradeSkill(sk);
              return (
                <button
                  key={sk.id}
                  type="button"
                  onClick={() => {
                    AudioFX.upgrade();
                    onSelect({ kind: 'upgradeSkill', skillId: sk.id });
                  }}
                  className="w-full text-left p-3 rounded-xl border border-[#3c3659] bg-[#100e1a] hover:border-[#ffd452] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-[#f1eadc]">{sk.name}</strong>
                    <span className="text-xs font-mono text-[#59e388]">
                      Lv.{sk.rank || 1} → Lv.{next.rank}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#9e97b3] mt-1">Now: {sk.desc}</p>
                  <p className="text-[11px] text-[#7bf0a7] mt-0.5">Next: {next.desc}</p>
                </button>
              );
            })}
          </div>

          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#69e88c] pt-1">
            Passive Skills
          </div>
          <div className="space-y-2">
            {existingPassives.map(({ passive, isInnate }) => {
              const next = upgradePassive(passive);
              return (
                <button
                  key={`${isInnate ? 'in' : 'ex'}_${passive.id}`}
                  type="button"
                  onClick={() => {
                    AudioFX.upgrade();
                    onSelect({ kind: 'upgradePassive', passiveId: passive.id, isInnate });
                  }}
                  className="w-full text-left p-3 rounded-xl border border-[#2f6e49] bg-[#0e1c15] hover:border-[#69e88c] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-[#a6f5bd]">
                      {passive.name}
                      {isInnate ? ' (Innate)' : ''}
                    </strong>
                    <span className="text-xs font-mono text-[#59e388]">
                      Lv.{passive.rank || 1} → Lv.{next.rank}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#9ebaa6] mt-1">Now: {passive.desc}</p>
                  <p className="text-[11px] text-[#7bf0a7] mt-0.5">Next: {next.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {branch === 'upgrade' && isCharged && (
        <div className="space-y-2">
          {existingCharged.map((sk) => {
            const next = upgradeSkill(sk);
            return (
              <button
                key={sk.id}
                type="button"
                onClick={() => {
                  AudioFX.upgrade();
                  onSelect({ kind: 'upgradeSkill', skillId: sk.id });
                }}
                className="w-full text-left p-3.5 rounded-xl border border-[#2a6585] bg-[#0f1f2b] hover:border-[#3ec6ff] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#e6f8ff]">{sk.name}</strong>
                  <span className="text-xs font-mono text-[#59e388]">
                    Lv.{sk.rank || 1} → Lv.{next.rank}
                  </span>
                </div>
                <p className="text-[11px] text-[#9ab8c9] mt-1">Now: {sk.desc}</p>
                <p className="text-[11px] text-[#7bf0a7] mt-0.5">Next: {next.desc}</p>
              </button>
            );
          })}
        </div>
      )}
    </ModalSheet>
  );
};

/* =========================================================
   HERO SKILLS & PASSIVES MODAL
   ========================================================= */
interface HeroSkillsModalProps {
  open: boolean;
  hero: Hero;
  floorBuff?: FloorBuff | null;
  onClose: () => void;
}

export const HeroSkillsModal: React.FC<HeroSkillsModalProps> = ({
  open,
  hero,
  floorBuff = null,
  onClose,
}) => {
  const derived = computeHeroDerived(hero, floorBuff);
  const normals = hero.skills.filter((s) => s.type === 'normal');
  const charged = hero.skills.filter((s) => s.type === 'charged');

  return (
    <ModalSheet
      open={open}
      title={`${hero.name}'s Skills & Passives`}
      subtitle={`${CLASS_INFO[hero.heroClass].name} · Lv.${hero.level}`}
      onClose={onClose}
    >
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#69e88c]">
          Passives
        </div>
        {[hero.passive, ...hero.extraPassives].map((p, i) => (
          <div
            key={`${p.id}_${i}`}
            className="p-2.5 rounded-lg bg-[#0e1913] border border-[#29573c]"
          >
            <div className="flex items-center justify-between text-xs">
              <strong className="text-[#a6f5bd]">
                {p.name}
                {i === 0 ? ' · Innate' : ''}
              </strong>
              <span className="font-mono text-[#69e88c]">Lv.{p.rank || 1}</span>
            </div>
            <div className="text-[11px] text-[#b7cfbf] mt-0.5">{p.desc}</div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
          Active Skills ({normals.length})
        </div>
        {normals.map((sk) => (
          <div key={sk.id} className="p-2.5 rounded-lg bg-[#100e1a] border border-[#342e4d]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <strong className="text-[#f1eadc] truncate">{sk.name}</strong>
              <span className="font-mono text-[11px] shrink-0">
                <span className={ELEMENT_INFO[sk.element].textClass}>
                  {ELEMENT_INFO[sk.element].short}
                </span>
                <span className="text-[#9e97b3]"> · Lv.{sk.rank || 1}</span>
              </span>
            </div>
            <div className="text-[11px] text-[#9e97b3] mt-0.5">{sk.desc}</div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3ec6ff]">
          Charged Skills ({charged.length})
        </div>
        {charged.map((sk) => {
          const eff = Math.max(1, (sk.cost || 5) - derived.chargeDiscount);
          return (
            <div key={sk.id} className="p-2.5 rounded-lg bg-[#0f1f2b] border border-[#275773]">
              <div className="flex items-center justify-between gap-2 text-xs">
                <strong className="text-[#e6f8ff] truncate">{sk.name}</strong>
                <span className="font-mono text-[11px] text-[#3ec6ff] shrink-0">
                  {eff}⚡ · Lv.{sk.rank || 1}
                </span>
              </div>
              <div className="text-[11px] text-[#b6d3e3] mt-0.5">{sk.desc}</div>
            </div>
          );
        })}
      </div>
    </ModalSheet>
  );
};

/* =========================================================
   EQUIPMENT UPGRADE MODAL (ELEMENTAL CORES)
   - Cost = floor(level / 2) min 1
   - Upgrades ONLY existing stats (> 0)
   ========================================================= */
interface EquipmentUpgradeModalProps {
  open: boolean;
  item: WeaponItem | ArmorItem | null;
  hero: Hero;
  elementalCores: number;
  onClose: () => void;
  onUpgrade: (itemId: string) => void;
}

export const EquipmentUpgradeModal: React.FC<EquipmentUpgradeModalProps> = ({
  open,
  item,
  hero,
  elementalCores,
  onClose,
  onUpgrade,
}) => {
  if (!item) return null;
  const rar = RARITY_BY_KEY[item.rarity];
  const cost = getEquipmentUpgradeCost(item.level);
  const canAfford = elementalCores >= cost;
  const next = previewUpgradedItem(item);
  const dropRate = getElementalCoreDropChance(hero.stats.luk, hero.isLuckChosen);

  const rows: { label: string; before: string; after: string }[] = [
    { label: 'Level', before: `Lv.${item.level}`, after: `Lv.${next.level}` },
  ];

  if (item.kind === 'weapon' && next.kind === 'weapon') {
    if (item.physAtk > 0)
      rows.push({ label: 'Physical ATK', before: `${item.physAtk}`, after: `${next.physAtk}` });
    if (item.elemAtk > 0)
      rows.push({ label: 'Elemental ATK', before: `${item.elemAtk}`, after: `${next.elemAtk}` });
    if (item.crit > 0)
      rows.push({ label: 'Crit Chance', before: `${item.crit}%`, after: `${next.crit}%` });
    if (item.elemBonusPct > 0 && item.elements.length > 0) {
      rows.push({
        label: item.elementMode === 'amplify' ? 'Elem Amplify' : 'Elem Imbue',
        before: `+${item.elemBonusPct}%`,
        after: `+${next.elemBonusPct}%`,
      });
    }
    (['str', 'dex', 'int', 'luk'] as const).forEach((k) => {
      const b = item.bonusStat[k];
      const a = next.bonusStat[k];
      if (b && b > 0 && a) {
        rows.push({ label: k.toUpperCase(), before: `+${b}`, after: `+${a}` });
      }
    });
  } else if (item.kind === 'armor' && next.kind === 'armor') {
    if (item.physDef > 0)
      rows.push({ label: 'Physical DEF', before: `${item.physDef}`, after: `${next.physDef}` });
    if (item.elemDef > 0)
      rows.push({ label: 'Elemental DEF', before: `${item.elemDef}`, after: `${next.elemDef}` });
    if (item.hp > 0) rows.push({ label: 'Max HP', before: `+${item.hp}`, after: `+${next.hp}` });
  }

  return (
    <ModalSheet
      open={open}
      title="Elemental Core Forge"
      subtitle="Reinforce existing equipment stats"
      size="narrow"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!canAfford}
            onClick={() => {
              AudioFX.upgrade();
              onUpgrade(item.id);
            }}
            className="min-h-[44px] px-5 rounded-lg border border-[#3ec6ff] bg-[#12384d] hover:bg-[#194a66] text-xs font-semibold text-[#e6f8ff] flex items-center gap-1.5 disabled:opacity-40"
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>
              Upgrade ({cost} {cost === 1 ? 'Core' : 'Cores'})
            </span>
          </button>
        </>
      }
    >
      <div className={`p-3 rounded-xl bg-[#100e1a] border ${rar.borderClass} flex items-center gap-3`}>
        <div className={`w-12 h-12 rounded-lg bg-[#191529] border ${rar.borderClass} flex items-center justify-center shrink-0`}>
          <ItemIcon item={item} size={40} />
        </div>
        <div className="min-w-0 flex-1">
          <div className={`text-sm font-bold truncate ${rar.textClass}`}>
            {item.name}
            {item.upgradeCount > 0 ? ` +${item.upgradeCount}` : ''}
          </div>
          <div className="text-[11px] text-[#9e97b3] mt-0.5 truncate">
            {rar.label} ·{' '}
            {item.kind === 'weapon'
              ? `${CLASS_INFO[item.classReq].name} ${item.weaponType}`
              : `${ARMOR_SLOT_INFO[item.slot].label} Armor`}
            {item.kind === 'weapon' && item.elements.length > 0
              ? ` · ${item.elements.map((e) => ELEMENT_INFO[e].label).join('/')}`
              : ''}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#0d1924] border border-[#24536e] text-xs">
        <span className="flex items-center gap-1.5 text-[#8de8ff]">
          <Gem className="w-4 h-4 text-[#3ec6ff]" />
          Elemental Cores
        </span>
        <span className="font-mono font-bold tabular-nums">
          <span className={canAfford ? 'text-[#59e388]' : 'text-[#ff766b]'}>{elementalCores}</span>
          <span className="text-[#9e97b3]"> / {cost} needed</span>
        </span>
      </div>

      <div className="space-y-1.5 rounded-xl bg-[#0e0c18] border border-[#2f2947] p-3 text-xs font-mono tabular-nums">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between">
            <span className="text-[#9e97b3] font-sans">{r.label}</span>
            <span className="flex items-center gap-1.5">
              <span className="text-[#f1eadc]">{r.before}</span>
              <ArrowRight className="w-3 h-3 text-[#6c648a]" />
              <span className={r.after !== r.before ? 'text-[#59e388] font-bold' : 'text-[#9e97b3]'}>
                {r.after}
              </span>
            </span>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-[#9e97b3] leading-relaxed">
        Upgrading enhances <strong className="text-[#f1eadc]">only existing stats</strong> (new
        stats or elements cannot be added). Cost equals equipment level ÷ 2. Boss & Mini-Boss core
        drop rate: <strong className="text-[#3ec6ff]">{dropRate}%</strong> (5% base + LUK, max 20%).
      </p>
    </ModalSheet>
  );
};

/* =========================================================
   ITEM DETAIL & ACTION POPUP MODAL (FOR ICON GRIDS)
   ========================================================= */
export interface ItemDetailModalProps {
  open: boolean;
  item: GameItem | null;
  hero: Hero;
  elementalCores?: number;
  context: 'equipped' | 'inventory' | 'buy' | 'sell';
  floorBuff?: FloorBuff | null;
  onClose: () => void;
  onEquip?: (itemId: string) => void;
  onUseHealing?: (itemId: string) => void;
  onUpgrade?: (itemId: string) => void;
  onDrop?: (itemId: string) => void;
  onBuy?: (itemId: string) => void;
  onSell?: (itemId: string) => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  open,
  item,
  hero,
  elementalCores = 0,
  context,
  floorBuff = null,
  onClose,
  onEquip,
  onUseHealing,
  onUpgrade,
  onDrop,
  onBuy,
  onSell,
}) => {
  if (!item) return null;
  const rar = RARITY_BY_KEY[item.rarity];
  const derived = computeHeroDerived(hero, floorBuff);
  const wrongClass = item.kind === 'weapon' && item.classReq !== hero.heroClass;
  const upgradeCost = item.kind !== 'healing' ? getEquipmentUpgradeCost(item.level) : 0;
  const sellVal = Math.max(4, Math.round(item.price * 0.5));
  const canAfford = hero.gold >= item.price;

  const statRows: { label: string; value: string; color?: string }[] = [];
  if (item.kind === 'weapon') {
    statRows.push({ label: 'Level', value: `Lv.${item.level}` });
    if (item.physAtk > 0) statRows.push({ label: 'Physical ATK', value: `+${item.physAtk}` });
    if (item.elemAtk > 0)
      statRows.push({ label: 'Elemental ATK', value: `+${item.elemAtk}`, color: 'text-[#6ec4ff]' });
    if (item.crit > 0)
      statRows.push({ label: 'Crit Chance', value: `+${item.crit}%`, color: 'text-[#ffd452]' });
    if (item.elements.length > 0 && item.elemBonusPct > 0) {
      statRows.push({
        label: item.elementMode === 'amplify' ? 'Elem Amplify' : 'Elem Imbue',
        value: `${item.elements.map((e) => ELEMENT_INFO[e].label).join(' / ')} +${item.elemBonusPct}%`,
        color: ELEMENT_INFO[item.elements[0]].textClass,
      });
    }
    (['str', 'dex', 'int', 'luk'] as const).forEach((k) => {
      const v = item.bonusStat[k];
      if (v && v > 0) {
        statRows.push({ label: k.toUpperCase(), value: `+${v}`, color: 'text-[#69e88c]' });
      }
    });
  } else if (item.kind === 'armor') {
    statRows.push({ label: 'Level', value: `Lv.${item.level}` });
    if (item.physDef > 0) statRows.push({ label: 'Physical DEF', value: `+${item.physDef}` });
    if (item.elemDef > 0)
      statRows.push({ label: 'Elemental DEF', value: `+${item.elemDef}`, color: 'text-[#6ec4ff]' });
    if (item.hp > 0)
      statRows.push({ label: 'Max HP', value: `+${item.hp}`, color: 'text-[#59e388]' });
  } else {
    statRows.push({ label: 'Restores', value: `+${item.heal} HP`, color: 'text-[#59e388]' });
    statRows.push({ label: 'Quantity', value: `×${item.qty}` });
  }

  const subtitle =
    item.kind === 'weapon'
      ? `${rar.label} · ${CLASS_INFO[item.classReq].name} ${item.weaponType}`
      : item.kind === 'armor'
        ? `${rar.label} · ${ARMOR_SLOT_INFO[item.slot].label} Armor`
        : `${rar.label} · Consumable`;

  return (
    <ModalSheet
      open={open}
      title={`${item.name}${item.kind !== 'healing' && item.upgradeCount > 0 ? ` +${item.upgradeCount}` : ''}`}
      subtitle={context === 'equipped' ? `Equipped · ${subtitle}` : subtitle}
      size="narrow"
      onClose={onClose}
      footer={
        <div className="w-full flex flex-wrap items-center justify-end gap-2">
          {context === 'inventory' && onDrop && (
            <button
              type="button"
              onClick={() => {
                onDrop(item.id);
                onClose();
              }}
              aria-label={`Drop ${item.name}`}
              className="min-h-[42px] px-3 rounded-lg border border-[#592630] bg-[#241015] text-xs font-medium text-[#ff9aa6] flex items-center gap-1 mr-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Drop
            </button>
          )}

          {(context === 'equipped' || context === 'inventory') &&
            item.kind !== 'healing' &&
            onUpgrade && (
              <button
                type="button"
                onClick={() => {
                  AudioFX.click();
                  onClose();
                  onUpgrade(item.id);
                }}
                className="min-h-[42px] px-3.5 rounded-lg border border-[#2a6585] bg-[#0f2433] hover:border-[#3ec6ff] text-xs font-mono font-semibold text-[#8de8ff] flex items-center gap-1.5"
              >
                <Hammer className="w-3.5 h-3.5" />
                Forge ({upgradeCost})
              </button>
            )}

          {context === 'inventory' && item.kind !== 'healing' && onEquip && (
            <button
              type="button"
              disabled={wrongClass}
              onClick={() => {
                onEquip(item.id);
                onClose();
              }}
              className="min-h-[42px] px-5 rounded-lg border border-[#d4a64a] bg-[#4a3614] hover:bg-[#5e451a] text-xs font-semibold text-[#fff3d1] disabled:opacity-40"
            >
              {wrongClass ? `${CLASS_INFO[item.classReq].name} Only` : 'Equip'}
            </button>
          )}

          {context === 'inventory' && item.kind === 'healing' && onUseHealing && (
            <button
              type="button"
              disabled={hero.hp >= derived.maxHp}
              onClick={() => {
                onUseHealing(item.id);
                if (item.qty <= 1) onClose();
              }}
              className="min-h-[42px] px-5 rounded-lg border border-[#2f8a52] bg-[#12291c] text-xs font-semibold text-[#7bf0a7] disabled:opacity-40"
            >
              {hero.hp >= derived.maxHp ? 'Full HP' : `Use (+${item.heal} HP)`}
            </button>
          )}

          {context === 'buy' && onBuy && (
            <button
              type="button"
              disabled={!canAfford}
              onClick={() => {
                onBuy(item.id);
                onClose();
              }}
              className="min-h-[42px] px-5 rounded-lg border border-[#d4a64a] bg-[#4a3614] text-xs font-mono font-bold text-[#ffd452] flex items-center gap-1.5 disabled:opacity-40"
            >
              <Coins className="w-3.5 h-3.5" />
              Buy · {item.price}g
            </button>
          )}

          {context === 'sell' && onSell && (
            <button
              type="button"
              onClick={() => {
                onSell(item.id);
                if (item.kind !== 'healing' || item.qty <= 1) onClose();
              }}
              className="min-h-[42px] px-5 rounded-lg border border-[#2f8a52] bg-[#12291c] text-xs font-mono font-bold text-[#7bf0a7] flex items-center gap-1.5"
            >
              <Coins className="w-3.5 h-3.5" />
              Sell · +{sellVal}g
            </button>
          )}

          {context === 'equipped' && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
            >
              Close
            </button>
          )}
        </div>
      }
    >
      <div className="flex items-center gap-3.5 p-3 rounded-xl bg-[#100e1a] border border-[#342e4d]">
        <div
          className={`w-16 h-16 rounded-xl bg-[#191529] border-2 ${rar.borderClass} flex items-center justify-center shrink-0`}
        >
          <ItemIcon item={item} size={52} />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className={`text-sm font-bold leading-snug ${rar.textClass}`}>
            {item.name}
            {item.kind !== 'healing' && item.upgradeCount > 0 ? ` +${item.upgradeCount}` : ''}
          </div>
          <p className="text-[11px] text-[#b8b1c7] leading-snug">{item.desc}</p>
          {item.kind !== 'healing' && context !== 'buy' && (
            <div className="text-[10px] font-mono text-[#8de8ff]">
              Cores: {elementalCores} · Value {sellVal}g
            </div>
          )}
          {wrongClass && (context === 'inventory' || context === 'buy') && (
            <div className="text-[10px] text-[#ff9aa6] font-medium">
              Requires {CLASS_INFO[item.classReq].name} class
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-[#0e0c18] border border-[#2f2947] p-3 space-y-1.5 text-xs font-mono tabular-nums">
        {statRows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-2">
            <span className="text-[#9e97b3] font-sans">{row.label}</span>
            <span className={`font-bold ${row.color || 'text-[#f1eadc]'}`}>{row.value}</span>
          </div>
        ))}
      </div>
    </ModalSheet>
  );
};

/* =========================================================
   STORY WINDOW MODAL (BEFORE/AFTER FLOOR OR DUNGEON)
   ========================================================= */
interface StoryModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  body: string;
  highlight?: string;
  actionLabel?: string;
  onContinue: () => void;
}

export const StoryModal: React.FC<StoryModalProps> = ({
  open,
  title,
  subtitle,
  body,
  highlight,
  actionLabel = 'Continue',
  onContinue,
}) => (
  <ModalSheet
    open={open}
    title={title}
    subtitle={subtitle}
    size="narrow"
    locked
    footer={
      <button
        type="button"
        onClick={() => {
          AudioFX.click();
          onContinue();
        }}
        className="w-full min-h-[46px] rounded-lg border border-[#d4a64a] bg-[#523b16] hover:bg-[#694d1e] text-sm font-semibold text-[#fff3d1]"
      >
        {actionLabel}
      </button>
    }
  >
    <div className="p-3.5 rounded-xl bg-[#100d18] border border-[#4a3e28] space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-display font-bold text-[#ffd452]">
        <ScrollText className="w-4 h-4 shrink-0" />
        <span>Chronicle Entry</span>
      </div>
      <p className="text-sm text-[#efe7d6] leading-relaxed font-display">{body}</p>
      {highlight && (
        <div className="pt-2 border-t border-[#2f2842] text-xs font-semibold text-[#69e88c]">
          {highlight}
        </div>
      )}
    </div>
  </ModalSheet>
);

/* =========================================================
   OUROBOROS PALACE RECORD INFO MODAL
   ========================================================= */
interface OuroborosRecordModalProps {
  open: boolean;
  record: OuroborosRecord | null;
  onClose: () => void;
}

export const OuroborosRecordModal: React.FC<OuroborosRecordModalProps> = ({
  open,
  record,
  onClose,
}) => (
  <ModalSheet
    open={open}
    title="Ouroboros Palace Record"
    subtitle="Highest local boss-gauntlet clear on this device"
    onClose={onClose}
  >
    {!record ? (
      <div className="py-6 text-center space-y-2">
        <Trophy className="w-8 h-8 text-[#6a5d8a] mx-auto" />
        <p className="text-sm text-[#f1eadc] font-semibold">No Record Yet</p>
        <p className="text-xs text-[#9e97b3]">
          Reach Level 25 and defeat Floor 1 of Ouroboros Palace to record your champion, gear,
          skills, and clear time.
        </p>
      </div>
    ) : (
      <div className="space-y-3.5">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-[#181126] border border-[#7b3ba8]">
          <div className="w-16 h-16 rounded-xl bg-[#0e0a17] border border-[#4f326b] flex items-center justify-center shrink-0">
            <SpritePreview spriteKey={record.heroSprite} size={58} animated />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#f1eadc] truncate">{record.heroName}</div>
            <div className="text-xs text-[#9e97b3]">
              <span className={CLASS_INFO[record.heroClass].colorClass}>
                {CLASS_INFO[record.heroClass].name}
              </span>
              {' · '}Lv.{record.heroLevel}
            </div>
            <div className="flex items-center gap-3 mt-1 text-xs font-mono tabular-nums">
              <span className="text-[#ffd452] font-bold flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" /> F{record.highestFloor} / 150
              </span>
              <span className="text-[#c76bff] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {formatDuration(record.totalTimeMs)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
            Weapons & Armor
          </div>
          {record.weaponsAndArmor.map((g, i) => (
            <div key={i} className="p-2.5 rounded-lg bg-[#100e1a] border border-[#342e4d]">
              <div className="flex items-center justify-between gap-2 text-xs">
                <strong className={RARITY_BY_KEY[g.rarity]?.textClass || 'text-[#f1eadc]'}>
                  {g.name}
                  {g.upgradeCount > 0 ? ` +${g.upgradeCount}` : ''}
                </strong>
                <span className="text-[10px] font-mono text-[#9e97b3] shrink-0">
                  {g.slot} · Lv.{g.level}
                </span>
              </div>
              <div className="text-[10px] text-[#9e97b3] mt-0.5">{g.summary}</div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3ec6ff]">
            Skills ({record.skills.length})
          </div>
          <div className="grid grid-cols-1 gap-1 text-xs">
            {record.skills.map((s, i) => (
              <div
                key={i}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-[#100e1a] border border-[#2d2745]"
              >
                <span className="text-[#f1eadc] truncate">
                  {s.name}{' '}
                  <span className="text-[10px] text-[#9e97b3]">
                    ({s.type === 'charged' ? 'Charged' : 'Active'})
                  </span>
                </span>
                <span className="text-[10px] font-mono shrink-0">
                  <span className={ELEMENT_INFO[s.element]?.textClass || 'text-[#cfd4dc]'}>
                    {ELEMENT_INFO[s.element]?.short || 'NEU'}
                  </span>{' '}
                  · Lv.{s.rank}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#69e88c]">
            Passives ({record.passives.length})
          </div>
          <div className="text-xs text-[#b7cfbf] px-1">
            {record.passives.map((p) => `${p.name} (Lv.${p.rank})`).join(' · ')}
          </div>
        </div>
      </div>
    )}
  </ModalSheet>
);

/* =========================================================
   CHANGELOG MODAL
   ========================================================= */
export const ChangelogModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <ModalSheet open={open} title="Chronicle Notes" subtitle="Offline build history" onClose={onClose}>
    <div className="space-y-3">
      {CHANGELOG.map((entry) => (
        <div
          key={entry.ver}
          className="p-3 rounded-xl bg-[#100e1a] border border-[#342e4d] space-y-1.5"
        >
          <div className="text-xs font-bold text-[#ffd452]">{entry.ver}</div>
          <p className="text-[11px] text-[#cfc8dc]">{entry.why}</p>
          <p className="text-[11px] text-[#9e97b3] leading-relaxed">{entry.fix}</p>
        </div>
      ))}
    </div>
  </ModalSheet>
);

/* =========================================================
   SETTINGS & LOCAL DATA MODAL
   ========================================================= */
interface SettingsModalProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onDifficultyChange: (d: number) => void;
  onUpdatePrefs: (prefs: LocalPreferences) => void;
  onExportSave: () => void;
  onImportSave: (json: string) => void;
  onOpenChangelog: () => void;
  onRequestNewHero: () => void;
  onClearAllData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  state,
  onClose,
  onDifficultyChange,
  onUpdatePrefs,
  onExportSave,
  onImportSave,
  onOpenChangelog,
  onRequestNewHero,
  onClearAllData,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  useEffect(() => {
    if (!open) setConfirmWipe(false);
  }, [open]);

  const prefs: LocalPreferences = state.prefs || {
    sfxEnabled: true,
    hapticsEnabled: true,
    dpadLeftHanded: false,
  };
  const diff = getDiffStats(state.difficulty);
  const kb = (estimateSaveBytes(state) / 1024).toFixed(1);

  return (
    <ModalSheet
      open={open}
      title="Settings & Device Data"
      subtitle={`100% offline · Saved locally (${kb} KB)`}
      onClose={onClose}
    >
      {/* Difficulty slider */}
      <div className="p-3 rounded-xl bg-[#100e1a] border border-[#342e4d] space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#f1eadc]">Realm Difficulty</span>
          <strong className="font-mono text-[#ffd452]">
            {diff.level}/10 · {diff.label}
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
        <div className="text-[10px] font-mono text-[#9e97b3]">
          Enemy HP {diff.enemyHpMult}× · ATK {diff.enemyAtkMult}× · Rewards {diff.rewardMult}× · +
          {diff.luckBonus} LUK
        </div>
      </div>

      {/* Audio / Haptics / Controls */}
      <div className="space-y-2">
        <div className="p-3 rounded-xl bg-[#100e1a] border border-[#342e4d] space-y-2">
          <button
            type="button"
            onClick={() =>
              onUpdatePrefs({ ...prefs, musicEnabled: !(prefs.musicEnabled ?? true) })
            }
            className="w-full flex items-center justify-between text-xs min-h-[28px]"
          >
            <span className="flex items-center gap-2 text-[#f1eadc]">
              <Music
                className={`w-4 h-4 ${
                  (prefs.musicEnabled ?? true) ? 'text-[#c76bff]' : 'text-[#9e97b3]'
                }`}
              />
              Background Music
            </span>
            <span
              className={
                (prefs.musicEnabled ?? true)
                  ? 'text-[#59e388] font-mono font-semibold'
                  : 'text-[#9e97b3] font-mono'
              }
            >
              {(prefs.musicEnabled ?? true) ? 'ON' : 'OFF'}
            </span>
          </button>
          {(prefs.musicEnabled ?? true) && (
            <div className="flex items-center gap-2.5 pt-1">
              <span className="text-[10px] text-[#9e97b3] shrink-0">Volume</span>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round((prefs.musicVolume ?? 0.28) * 100)}
                onChange={(e) =>
                  onUpdatePrefs({
                    ...prefs,
                    musicVolume: Number(e.target.value) / 100,
                  })
                }
                className="crypt-slider"
                aria-label="Background music volume"
              />
              <span className="text-[10px] font-mono tabular-nums text-[#cfc8dc] w-8 text-right shrink-0">
                {Math.round((prefs.musicVolume ?? 0.28) * 100)}%
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, sfxEnabled: !prefs.sfxEnabled })}
          className="w-full min-h-[46px] px-3 rounded-xl bg-[#100e1a] border border-[#342e4d] flex items-center justify-between text-xs"
        >
          <span className="flex items-center gap-2 text-[#f1eadc]">
            {prefs.sfxEnabled ? (
              <Volume2 className="w-4 h-4 text-[#ffd452]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#9e97b3]" />
            )}
            Synthesized Sound Effects
          </span>
          <span className={prefs.sfxEnabled ? 'text-[#59e388] font-mono' : 'text-[#9e97b3] font-mono'}>
            {prefs.sfxEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, hapticsEnabled: !prefs.hapticsEnabled })}
          className="w-full min-h-[46px] px-3 rounded-xl bg-[#100e1a] border border-[#342e4d] flex items-center justify-between text-xs"
        >
          <span className="flex items-center gap-2 text-[#f1eadc]">
            <Vibrate className="w-4 h-4 text-[#3ec6ff]" />
            Android Haptic Feedback
          </span>
          <span
            className={prefs.hapticsEnabled ? 'text-[#59e388] font-mono' : 'text-[#9e97b3] font-mono'}
          >
            {prefs.hapticsEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, dpadLeftHanded: !prefs.dpadLeftHanded })}
          className="w-full min-h-[46px] px-3 rounded-xl bg-[#100e1a] border border-[#342e4d] flex items-center justify-between text-xs"
        >
          <span className="text-[#f1eadc]">Explore D-Pad Side</span>
          <span className="font-mono text-[#ffd452]">
            {prefs.dpadLeftHanded ? 'LEFT' : 'RIGHT'}
          </span>
        </button>
      </div>

      {/* Offline Backup / Import */}
      <div className="space-y-2 pt-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9e97b3]">
          Local Backup (No Cloud Sync)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onExportSave();
            }}
            className="min-h-[44px] px-3 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#ffd452]" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              fileRef.current?.click();
            }}
            className="min-h-[44px] px-3 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-[#3ec6ff]" />
            Import JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') onImportSave(reader.result);
              };
              reader.readAsText(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Chronicle & Reset */}
      <div className="space-y-2 pt-1">
        <button
          type="button"
          onClick={() => {
            AudioFX.click();
            onOpenChangelog();
          }}
          className="w-full min-h-[44px] px-3 rounded-lg border border-[#3c3659] bg-[#191626] text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#ffd452]" />
          View Changelog (v3.0)
        </button>

        <button
          type="button"
          onClick={() => {
            AudioFX.click();
            onClose();
            onRequestNewHero();
          }}
          className="w-full min-h-[44px] px-3 rounded-lg border border-[#59462a] bg-[#241b10] text-xs font-medium text-[#ffd452] flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Start Fresh Hero Save
        </button>

        {!confirmWipe ? (
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setConfirmWipe(true);
            }}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#6e2a34] bg-[#291116] text-xs font-medium text-[#ffb3bc] flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Erase Local Save Data
          </button>
        ) : (
          <div className="p-2.5 rounded-lg border border-[#e04858] bg-[#361218] space-y-2">
            <p className="text-[11px] text-[#ffd5d9]">
              Permanently erase all heroes, items, cores, and Ouroboros records from this device?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="min-h-[40px] rounded-md bg-[#1e1a2e] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmWipe(false);
                  onClearAllData();
                }}
                className="min-h-[40px] rounded-md bg-[#8f2432] text-xs font-bold text-white"
              >
                Confirm Erase
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
