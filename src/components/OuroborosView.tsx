import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Backpack,
  BookOpen,
  Clock,
  Coins,
  Gem,
  Heart,
  Home,
  Infinity as InfinityIcon,
  PackageOpen,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { AudioFX } from '../game/audio';
import { DUNGEONS, ELEMENT_INFO, OUROBOROS_PALACE, RARITY_BY_KEY } from '../game/data';
import { computeHeroDerived, formatDuration } from '../game/engine';
import type { GameItem, Hero, OuroborosRecord, OuroborosRuntime } from '../game/types';
import { BagView } from './HubViews';
import { ItemIcon } from './ItemIcon';
import { ModalSheet } from './ModalSheet';
import { HeroSkillsModal } from './Modals';
import { SpritePreview } from './SpritePreview';

interface OuroborosViewProps {
  runtime: OuroborosRuntime;
  hero: Hero;
  inventory: GameItem[];
  elementalCores: number;
  record: OuroborosRecord | null;
  onChallengeBoss: () => void;
  onAdvanceFloor: () => void;
  onEquipItem: (itemId: string) => void;
  onUseHealingItem: (itemId: string) => void;
  onDropItem: (itemId: string) => void;
  onOpenUpgradeItem: (itemId: string) => void;
  onOpenStats?: () => void;
  onOpenSkillDraft?: (mode: 'normal' | 'charged') => void;
  onRetreat: () => void;
}

export const OuroborosView: React.FC<OuroborosViewProps> = ({
  runtime,
  hero,
  inventory,
  elementalCores,
  record,
  onChallengeBoss,
  onAdvanceFloor,
  onEquipItem,
  onUseHealingItem,
  onDropItem,
  onOpenUpgradeItem,
  onOpenStats,
  onOpenSkillDraft,
  onRetreat,
}) => {
  const [elapsedMs, setElapsedMs] = useState(() => Date.now() - runtime.startedAt);
  const [showBag, setShowBag] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [confirmRetreat, setConfirmRetreat] = useState(false);

  useEffect(() => {
    if (runtime.stage === 'complete') return;
    const id = setInterval(() => {
      setElapsedMs(Date.now() - runtime.startedAt);
    }, 500);
    return () => clearInterval(id);
  }, [runtime.startedAt, runtime.stage]);

  const derived = computeHeroDerived(hero);
  const boss = runtime.currentBoss;
  const bossEl = ELEMENT_INFO[boss.element];
  const srcDungeon = DUNGEONS[(runtime.currentFloor - 1) % DUNGEONS.length];
  const cycle = Math.floor((runtime.currentFloor - 1) / DUNGEONS.length) + 1;
  const pct = (runtime.currentFloor / OUROBOROS_PALACE.maxFloors) * 100;

  return (
    <div className="flex flex-col h-full w-full bg-[#0b0714] text-[#f1eadc] pt-safe pb-safe">
      {/* Header */}
      <div className="shrink-0 bg-[#140d21] border-b border-[#5b3380] px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <InfinityIcon className="w-5 h-5 text-[#c76bff] shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[#e6c2ff] truncate">
                {OUROBOROS_PALACE.name}
              </div>
              <div className="text-[10px] font-mono text-[#a695bd] tabular-nums">
                Floor {runtime.currentFloor} / {OUROBOROS_PALACE.maxFloors} · Cycle {cycle}
              </div>
            </div>
          </div>
          <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
            <div className="text-[#c76bff] flex items-center justify-end gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatDuration(elapsedMs)}
            </div>
            <div className="text-[10px] text-[#ffd452] flex items-center justify-end gap-1">
              <Trophy className="w-3 h-3" />
              Best F{record?.highestFloor || 0}
            </div>
          </div>
        </div>

        <div className="h-1.5 rounded-full bg-[#090611] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#7b3ba8] to-[#ffd452]"
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>

        {/* Hero Status Strip */}
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-0.5">
          <span className="text-[#59e388] flex items-center gap-1">
            <Heart className="w-3.5 h-3.5" />
            {hero.hp}/{derived.maxHp}
          </span>
          <span className="text-[#3ec6ff]">CHG {runtime.charge}/10</span>
          <span className="text-[#ffd452] flex items-center gap-1">
            <Coins className="w-3.5 h-3.5" />
            {hero.gold}g
          </span>
          <span className="text-[#8de8ff] flex items-center gap-1">
            <Gem className="w-3.5 h-3.5 text-[#3ec6ff]" />
            {elementalCores}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5">
        {runtime.stage === 'ready' && (
          <>
            <div className="rounded-2xl bg-gradient-to-b from-[#1e1233] to-[#120b1f] border border-[#6e3ea1] p-4 flex flex-col items-center text-center space-y-2.5 shadow-xl">
              <div className="text-[10px] font-mono uppercase tracking-widest text-[#c76bff]">
                {srcDungeon.name} Guardian · Peak Power
              </div>
              <div
                className="w-28 h-28 rounded-2xl bg-[#0b0714] border-2 flex items-center justify-center"
                style={{ borderColor: bossEl.hex }}
              >
                <SpritePreview spriteKey={boss.sprite} size={102} animated flip />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#ffd452]">{boss.name}</h2>
                <div className="text-xs font-mono mt-0.5">
                  <span className="text-[#f1eadc]">Lv.{boss.level}</span>
                  {' · '}
                  <span className={`font-bold ${bossEl.textClass}`}>{bossEl.label}</span>
                  {' · '}
                  <span className="text-[#9e97b3] capitalize">{boss.kind}</span>
                </div>
                {bossEl.weakAgainst && (
                  <div className="text-[11px] text-[#9e97b3] mt-0.5">
                    Weak to{' '}
                    <strong className={ELEMENT_INFO[bossEl.weakAgainst].textClass}>
                      {ELEMENT_INFO[bossEl.weakAgainst].label}
                    </strong>
                    {bossEl.strongAgainst && (
                      <>
                        {' · Resists '}
                        <strong className={ELEMENT_INFO[bossEl.strongAgainst].textClass}>
                          {ELEMENT_INFO[bossEl.strongAgainst].label}
                        </strong>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="w-full grid grid-cols-5 gap-1.5 pt-1 text-center font-mono tabular-nums text-[11px]">
                <div className="p-1.5 rounded-lg bg-[#0d0917] border border-[#2d2142]">
                  <div className="text-[9px] text-[#9e97b3]">HP</div>
                  <div className="text-[#ff7685] font-bold">{boss.maxHp}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-[#0d0917] border border-[#2d2142]">
                  <div className="text-[9px] text-[#9e97b3]">P.ATK</div>
                  <div className="text-[#f1eadc] font-bold">{boss.physAtk}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-[#0d0917] border border-[#2d2142]">
                  <div className="text-[9px] text-[#9e97b3]">E.ATK</div>
                  <div className="text-[#6ec4ff] font-bold">{boss.elemAtk}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-[#0d0917] border border-[#2d2142]">
                  <div className="text-[9px] text-[#9e97b3]">P.DEF</div>
                  <div className="text-[#f1eadc] font-bold">{boss.physDef}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-[#0d0917] border border-[#2d2142]">
                  <div className="text-[9px] text-[#9e97b3]">E.DEF</div>
                  <div className="text-[#6ec4ff] font-bold">{boss.elemDef}</div>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#130e20] border border-[#34284d] space-y-1.5">
              <div className="text-xs font-semibold text-[#ffd452]">
                Passive: {boss.passive.name}
              </div>
              <p className="text-[11px] text-[#9e97b3]">{boss.passive.desc}</p>
              <div className="pt-1.5 border-t border-[#261d3b] text-[11px] text-[#cfc8dc]">
                <span className="text-[#9e97b3]">Skills: </span>
                {boss.skills.map((s) => s.name).join(' · ')}
              </div>
            </div>
          </>
        )}

        {runtime.stage === 'chest' && runtime.chestRewards && (
          <div className="rounded-2xl bg-gradient-to-b from-[#2b2010] to-[#15101f] border-2 border-[#d4a64a] p-4 space-y-3 text-center">
            <PackageOpen className="w-12 h-12 text-[#ffd452] mx-auto" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#ffd452]">
                Floor {runtime.currentFloor} Chest Opened!
              </h2>
              <p className="text-xs text-[#cfc8dc] mt-0.5">
                {boss.name} defeated · Record saved locally
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
              <div className="p-2 rounded-lg bg-[#100c18] border border-[#3c324f]">
                <div className="text-[10px] text-[#9e97b3]">Gold</div>
                <div className="text-[#ffd452] font-bold">+{runtime.chestRewards.gold}g</div>
              </div>
              <div className="p-2 rounded-lg bg-[#100c18] border border-[#3c324f]">
                <div className="text-[10px] text-[#9e97b3]">Cores</div>
                <div className="text-[#3ec6ff] font-bold">+{runtime.chestRewards.cores}</div>
              </div>
              <div className="p-2 rounded-lg bg-[#100c18] border border-[#3c324f]">
                <div className="text-[10px] text-[#9e97b3]">Recovered</div>
                <div className="text-[#59e388] font-bold">+{runtime.chestRewards.healedHp} HP</div>
              </div>
            </div>

            {runtime.chestRewards.items.length > 0 && (
              <div className="space-y-1.5 text-left">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
                  Spoils Added to Bag
                </div>
                {runtime.chestRewards.items.map((it) => {
                  const rar = RARITY_BY_KEY[it.rarity];
                  return (
                    <div
                      key={it.id}
                      className={`p-2 rounded-lg bg-[#0f0c18] border ${rar.borderClass} flex items-center gap-2.5`}
                    >
                      <ItemIcon item={it} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className={`text-xs font-bold truncate ${rar.textClass}`}>
                          {it.name}
                        </div>
                        <div className="text-[10px] text-[#9e97b3] truncate mt-0.5">{it.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(hero.unspentPoints > 0 ||
              hero.pendingChargedDrafts > 0 ||
              hero.pendingSkillDrafts > 0) && (
              <div className="space-y-1.5 pt-2 border-t border-[#4a3a22] text-left">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#ffd452]">
                  Level-Up Points Ready
                </div>
                {hero.unspentPoints > 0 && onOpenStats && (
                  <button
                    type="button"
                    onClick={() => {
                      AudioFX.click();
                      onOpenStats();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#d4a64a] bg-[#423012] hover:bg-[#574018] text-xs font-bold text-[#ffd452] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <ArrowUpCircle className="w-4 h-4" />
                      Distribute Stat Points
                    </span>
                    <span className="font-mono">+{hero.unspentPoints}</span>
                  </button>
                )}
                {hero.pendingChargedDrafts > 0 && onOpenSkillDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      AudioFX.click();
                      onOpenSkillDraft('charged');
                    }}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#3ec6ff] bg-[#103042] text-xs font-bold text-[#8de8ff] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <Zap className="w-4 h-4" />
                      Charged Skill Mastery
                    </span>
                    <span className="font-mono">×{hero.pendingChargedDrafts}</span>
                  </button>
                )}
                {hero.pendingSkillDrafts > 0 && onOpenSkillDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      AudioFX.click();
                      onOpenSkillDraft('normal');
                    }}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#69e88c] bg-[#113320] text-xs font-bold text-[#9cf5b5] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      Skill Mastery Draft
                    </span>
                    <span className="font-mono">×{hero.pendingSkillDrafts}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {runtime.stage === 'complete' && (
          <div className="rounded-2xl bg-gradient-to-b from-[#2e1b47] to-[#120b1f] border-2 border-[#ffd452] p-5 text-center space-y-3">
            <Trophy className="w-12 h-12 text-[#ffd452] mx-auto" />
            <h2 className="font-display text-xl font-bold text-[#ffd452]">
              Ouroboros Conquered!
            </h2>
            <p className="text-xs text-[#efe7d6] leading-relaxed">
              {OUROBOROS_PALACE.storyComplete}
            </p>
            <div className="font-mono text-sm text-[#c76bff]">
              Clear Time: {formatDuration(elapsedMs)}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="shrink-0 bg-[#140d21] border-t border-[#432a5e] p-3 space-y-2">
        {runtime.stage === 'ready' && (
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onChallengeBoss();
            }}
            className="w-full min-h-[50px] rounded-xl border-2 border-[#d4a64a] bg-[#523b16] hover:bg-[#694d1e] text-sm font-bold text-[#fff3d1] flex items-center justify-center gap-2 shadow-lg"
          >
            <Swords className="w-4 h-4" />
            Challenge Floor {runtime.currentFloor} Boss
          </button>
        )}

        {runtime.stage === 'chest' && (
          <button
            type="button"
            onClick={() => {
              AudioFX.levelUp();
              onAdvanceFloor();
            }}
            className="w-full min-h-[50px] rounded-xl border-2 border-[#c76bff] bg-[#431c66] hover:bg-[#562482] text-sm font-bold text-[#f4e6ff] flex items-center justify-center gap-2 shadow-lg"
          >
            <InfinityIcon className="w-4 h-4" />
            Advance to Floor {runtime.currentFloor + 1}
          </button>
        )}

        {runtime.stage === 'complete' ? (
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              onRetreat();
            }}
            className="w-full min-h-[48px] rounded-xl border border-[#d4a64a] bg-[#523b16] text-sm font-bold text-[#fff3d1]"
          >
            Return to Realms
          </button>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                setShowBag(true);
              }}
              className="min-h-[44px] rounded-xl border border-[#433663] bg-[#1b152b] text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Backpack className="w-4 h-4 text-[#ffd452]" />
              Bag
            </button>
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                setShowSkills(true);
              }}
              className="min-h-[44px] rounded-xl border border-[#433663] bg-[#1b152b] text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <BookOpen className="w-4 h-4 text-[#3ec6ff]" />
              Skills
            </button>
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                setConfirmRetreat(true);
              }}
              className="min-h-[44px] rounded-xl border border-[#752e39] bg-[#2b1218] text-xs font-medium text-[#ffb8c1] flex items-center justify-center gap-1.5"
            >
              <Home className="w-4 h-4" />
              Retreat
            </button>
          </div>
        )}
      </div>

      {/* Bag Sheet */}
      <ModalSheet
        open={showBag}
        title="Bag & Forge"
        size="wide"
        onClose={() => setShowBag(false)}
      >
        <BagView
          hero={hero}
          inventory={inventory}
          elementalCores={elementalCores}
          defaultTab="equipped"
          onEquip={onEquipItem}
          onUseHealing={onUseHealingItem}
          onDrop={onDropItem}
          onUpgradeItem={onOpenUpgradeItem}
        />
      </ModalSheet>

      <HeroSkillsModal open={showSkills} hero={hero} onClose={() => setShowSkills(false)} />

      <ModalSheet
        open={confirmRetreat}
        title="Leave Ouroboros Palace?"
        subtitle="Your highest cleared floor record and all chest loot are kept"
        size="narrow"
        onClose={() => setConfirmRetreat(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmRetreat(false)}
              className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmRetreat(false);
                onRetreat();
              }}
              className="min-h-[44px] px-5 rounded-lg border border-[#a83c49] bg-[#541d26] text-xs font-semibold text-[#ffd5d9]"
            >
              Retreat
            </button>
          </>
        }
      >
        <p className="text-xs text-[#9e97b3] leading-relaxed">
          Returning to Camp heals your hero to full HP and saves all rewards earned during this run.
        </p>
      </ModalSheet>
    </div>
  );
};
