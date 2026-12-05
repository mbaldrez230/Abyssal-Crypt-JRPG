import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Axe,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplet,
  Flag,
  Flame,
  Hammer,
  Heart,
  Mountain,
  Shield,
  ShieldAlert,
  ShieldOff,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Timer,
  TrendingDown,
  Wand2,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import { AudioFX } from '../game/audio';
import {
  CLASS_INFO,
  ELEMENT_INFO,
  getElementalReaction,
  OUROBOROS_PALACE,
} from '../game/data';
import { computeHeroDerived, pick } from '../game/engine';
import { SpriteEngine } from '../game/sprites';
import type {
  AnimPose,
  DungeonDef,
  ElementType,
  FloorBuff,
  GameItem,
  HealingItem,
  Hero,
  HeroEquipmentVisual,
  Monster,
  MonsterSkill,
  Skill,
  SkillFx,
} from '../game/types';
import { ItemIcon } from './ItemIcon';
import { ModalSheet } from './ModalSheet';

interface CombatViewProps {
  hero: Hero;
  monster: Monster;
  dungeon: DungeonDef;
  floorBuff: FloorBuff | null;
  initialCharge: number;
  inventory: GameItem[];
  ambushMessage?: string | null;
  onConsumeHealingItem: (itemId: string) => void;
  onVictory: (remainingHp: number, remainingCharge: number) => void;
  onDefeat: () => void;
  onFlee: (remainingHp: number, remainingCharge: number) => void;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  age: number;
  dur: number;
}

interface ActiveVfx {
  fx: SkillFx;
  color: string;
  accent: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  age: number;
  dur: number;
  fromHero: boolean;
  seed: number;
}

interface GhostImage {
  xOffset: number;
  alpha: number;
  pose: AnimPose;
}

interface CombatParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  dur: number;
  gravity?: number;
}

interface StatusState {
  // Physical negative statuses (resisted by STR)
  bleed: number;
  defDown: number;
  defDownVal: number;
  atkDown: number;
  // Elemental negative statuses (resisted by INT)
  burn: number;
  chill: number;
  shock: number;
  elemDefDown: number;
  elemDefDownVal: number;
  // Positive self buff
  selfDef: number;
}

const emptyStatus = (): StatusState => ({
  bleed: 0,
  defDown: 0,
  defDownVal: 0,
  atkDown: 0,
  burn: 0,
  chill: 0,
  shock: 0,
  elemDefDown: 0,
  elemDefDownVal: 0,
  selfDef: 0,
});

const easeOutCubic = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const easeInOutQuad = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
};

type ActionTab = 'normal' | 'charged' | 'heal';

export const CombatView: React.FC<CombatViewProps> = ({
  hero,
  monster,
  dungeon,
  floorBuff,
  initialCharge,
  inventory,
  ambushMessage,
  onConsumeHealingItem,
  onVictory,
  onDefeat,
  onFlee,
}) => {
  const derived = useMemo(() => computeHeroDerived(hero, floorBuff), [hero, floorBuff]);
  const heroEquipment = useMemo<HeroEquipmentVisual>(
    () => ({
      weapon: hero.weapon,
      armorUpper: hero.armorUpper,
      armorBody: hero.armorBody,
      armorLower: hero.armorLower,
    }),
    [hero.weapon, hero.armorUpper, hero.armorBody, hero.armorLower]
  );
  const isOuroboros = Boolean(monster.isOuroboros);
  const canFlee =
    !isOuroboros &&
    !monster.isRecruitDuel &&
    monster.rank === 'mob';

  // Idle turn limit: Normal 30s, Mini-Boss 15s, Boss 10s
  const turnLimitSec =
    monster.rank === 'boss' || isOuroboros || monster.isRecruitDuel
      ? 10
      : monster.rank === 'miniBoss'
        ? 15
        : 30;

  const startShield = Math.round(derived.maxHp * derived.startShield);
  const enemyStartShield =
    monster.passive.name === 'Arcane Shell' ? Math.round(monster.maxHp * 0.16) : 0;

  const [heroHp, setHeroHp] = useState(() => Math.min(derived.maxHp, Math.max(1, hero.hp)));
  const [heroShield, setHeroShield] = useState(startShield);
  const [enemyHp, setEnemyHp] = useState(() => Math.max(1, monster.hp));
  const [enemyShield, setEnemyShield] = useState(enemyStartShield);
  const [charge, setCharge] = useState(() =>
    Math.min(10, Math.max(0, initialCharge + derived.startCharge))
  );
  const [heroStatus, setHeroStatus] = useState<StatusState>(emptyStatus);
  const [enemyStatus, setEnemyStatus] = useState<StatusState>(emptyStatus);
  const [busy, setBusy] = useState(false);
  const [turnNum, setTurnNum] = useState(1);
  const [timeLeftSec, setTimeLeftSec] = useState(turnLimitSec);
  const [tab, setTab] = useState<ActionTab>('normal');
  const [logExpanded, setLogExpanded] = useState(false);
  const [inspectedSkill, setInspectedSkill] = useState<Skill | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const timeoutTriggeredRef = useRef(false);
  const executeEnemyTurnRef = useRef<() => Promise<void>>(async () => {});
  const [logs, setLogs] = useState<string[]>(() => {
    const out: string[] = [];
    if (isOuroboros) {
      out.push(
        `Ouroboros Floor ${monster.ouroborosFloor}: ${monster.name} (${ELEMENT_INFO[monster.element].label}) awakens!`
      );
    } else if (monster.isRecruitDuel) {
      out.push(`Duel started against ${monster.name}!`);
    } else {
      out.push(
        `Encountered Lv.${monster.level} ${monster.name} (${ELEMENT_INFO[monster.element].label} ${monster.kind}).`
      );
    }
    if (ambushMessage) out.unshift(ambushMessage);
    if (startShield > 0) out.unshift(`Barrier active: +${startShield} Shield.`);
    return out;
  });

  // Live mutable refs so async animations never see stale React values
  const stateRef = useRef({
    heroHp: Math.min(derived.maxHp, Math.max(1, hero.hp)),
    heroShield: startShield,
    enemyHp: Math.max(1, monster.hp),
    enemyShield: enemyStartShield,
    charge: Math.min(10, Math.max(0, initialCharge + derived.startCharge)),
    heroStatus: emptyStatus(),
    enemyStatus: emptyStatus(),
    ended: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mountedRef = useRef(true);

  const animRef = useRef({
    heroPose: 'idle' as AnimPose,
    enemyPose: 'idle' as AnimPose,
    heroOffsetX: 0, // fraction of canvas width (0 = home, ~0.37 = melee strike spot)
    heroOffsetY: 0,
    enemyOffsetX: 0,
    heroFlash: 0,
    enemyFlash: 0,
    shake: 0,
    // Casting ring (Magic)
    castProgress: 0,
    castActive: false,
    castColor: '#6ec4ff',
    // Loading reticle / tension (Ranged)
    loadProgress: 0,
    loadActive: false,
    loadColor: '#69e88c',
    loadIsGun: false,
    // Dash afterimages
    ghosts: [] as GhostImage[],
    // VFX, particles, popups
    vfxs: [] as ActiveVfx[],
    particles: [] as CombatParticle[],
    popups: [] as FloatingText[],
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pushLog = (msg: string) => {
    setLogs((prev) => [msg, ...prev].slice(0, 18));
  };

  const syncUiFromRef = () => {
    const s = stateRef.current;
    setHeroHp(Math.max(0, Math.round(s.heroHp)));
    setHeroShield(Math.max(0, Math.round(s.heroShield)));
    setEnemyHp(Math.max(0, Math.round(s.enemyHp)));
    setEnemyShield(Math.max(0, Math.round(s.enemyShield)));
    setCharge(Math.max(0, Math.min(10, Math.round(s.charge))));
    setHeroStatus({ ...s.heroStatus });
    setEnemyStatus({ ...s.enemyStatus });
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(() => resolve(), ms);
    });

  const tweenValue = (
    durMs: number,
    onFrame: (t: number) => void
  ): Promise<void> =>
    new Promise((resolve) => {
      const start = performance.now();
      const step = (now: number) => {
        if (!mountedRef.current) {
          resolve();
          return;
        }
        const t = Math.min(1, (now - start) / Math.max(1, durMs));
        onFrame(t);
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });

  const getAnchors = () => {
    const cv = canvasRef.current;
    const w = cv?.width || 420;
    const h = cv?.height || 260;
    const groundY = Math.round(h * 0.72);
    return {
      w,
      h,
      groundY,
      heroX: Math.round(w * 0.24),
      heroY: groundY - Math.round(h * 0.17),
      enemyX: Math.round(w * 0.76),
      enemyY: groundY - Math.round(h * 0.19),
    };
  };

  const spawnPopup = (
    target: 'hero' | 'enemy',
    text: string,
    color: string,
    size = 15,
    yShift = 0
  ) => {
    const { heroX, heroY, enemyX, enemyY } = getAnchors();
    const jitter = (Math.random() - 0.5) * 24;
    animRef.current.popups.push({
      x: (target === 'hero' ? heroX : enemyX) + jitter,
      y: (target === 'hero' ? heroY : enemyY) - 34 + yShift,
      text,
      color,
      size,
      age: 0,
      dur: 1.05,
    });
  };

  const spawnBurst = (
    x: number,
    y: number,
    color: string,
    count = 14,
    speed = 110,
    gravity = 160
  ) => {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      animRef.current.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 25,
        color,
        size: 2.5 + Math.random() * 3.5,
        age: 0,
        dur: 0.35 + Math.random() * 0.35,
        gravity,
      });
    }
  };

  const triggerVfx = (fx: SkillFx, element: ElementType, fromHero: boolean, dur = 0.46) => {
    const a = getAnchors();
    const hCurX = a.heroX + animRef.current.heroOffsetX * a.w;
    const eCurX = a.enemyX + animRef.current.enemyOffsetX * a.w;
    const elHex =
      fx === 'poison'
        ? '#7ae85b'
        : fx === 'radiant'
          ? '#ffe066'
          : fx === 'drain'
            ? '#c76bff'
            : ELEMENT_INFO[element].hex;
    const accent =
      element === 'fire'
        ? '#ffe066'
        : element === 'water'
          ? '#d9f7ff'
          : element === 'wind'
            ? '#dcffe6'
            : element === 'earth'
              ? '#f5deb3'
              : '#ffffff';

    animRef.current.vfxs.push({
      fx,
      color: elHex,
      accent,
      sx: fromHero ? hCurX + 18 : eCurX - 18,
      sy: fromHero ? a.heroY - 4 : a.enemyY - 4,
      tx: fromHero ? eCurX : hCurX,
      ty: fromHero ? a.enemyY : a.heroY,
      age: 0,
      dur,
      fromHero,
      seed: Math.random() * 100,
    });
  };

  // Determine hero's effective weapon element if imbue active
  const pickBestHeroElement = (sk: Skill): { attackEl: ElementType; imbueApplied: boolean; ampMult: number } => {
    const w = hero.weapon;
    if (!w || w.elements.length === 0) {
      return { attackEl: sk.element, imbueApplied: false, ampMult: 1 };
    }
    if (w.elementMode === 'amplify') {
      const matched = w.elements.includes(sk.element);
      return {
        attackEl: sk.element,
        imbueApplied: false,
        ampMult: matched ? 1 + w.elemBonusPct / 100 : 1,
      };
    }
    if (w.elementMode === 'imbue') {
      if (sk.element === 'neutral') {
        // Choose whichever imbued element reacts best against enemy
        let best = w.elements[0];
        let bestMult = getElementalReaction(best, monster.element).mult;
        for (const el of w.elements) {
          const m = getElementalReaction(el, monster.element).mult;
          if (m > bestMult) {
            best = el;
            bestMult = m;
          }
        }
        return { attackEl: best, imbueApplied: true, ampMult: 1 };
      }
      return {
        attackEl: sk.element,
        imbueApplied: w.elements.includes(sk.element),
        ampMult: 1,
      };
    }
    return { attackEl: sk.element, imbueApplied: false, ampMult: 1 };
  };

  // Hero defensive element (derived from first weapon element if any, else neutral)
  const heroDefElement: ElementType = hero.weapon?.elements?.[0] || 'neutral';

  // Calculate single hit damage from hero -> monster
  const executeHeroStrike = async (sk: Skill, isExtraAttack = false): Promise<boolean> => {
    const s = stateRef.current;
    if (s.ended || s.enemyHp <= 0) return true;

    const a = getAnchors();
    const { attackEl, imbueApplied, ampMult } = pickBestHeroElement(sk);
    const elHex = ELEMENT_INFO[attackEl].hex;
    const isMeleeDash = hero.heroClass === 'melee' && !sk.ranged;
    const isMagicCast = hero.heroClass === 'magic';
    const isRangedLoad = hero.heroClass === 'ranged' || (hero.heroClass === 'melee' && Boolean(sk.ranged));

    // Pre-attack class animation
    if (isMeleeDash) {
      AudioFX.dash();
      animRef.current.heroPose = 'walk';
      let lastGhost = 0;
      await tweenValue(220, (t) => {
        const cur = easeOutCubic(t) * 0.36;
        animRef.current.heroOffsetX = cur;
        if (t - lastGhost > 0.24) {
          lastGhost = t;
          animRef.current.ghosts.push({ xOffset: cur, alpha: 0.45, pose: 'walk' });
        }
      });
    } else if (isMagicCast) {
      AudioFX.cast();
      animRef.current.heroPose = 'cast';
      animRef.current.castActive = true;
      animRef.current.castColor = elHex;
      animRef.current.castProgress = 0;
      await tweenValue(isExtraAttack ? 280 : 390, (t) => {
        animRef.current.castProgress = t;
        if (Math.random() < 0.35) {
          const ang = Math.random() * Math.PI * 2;
          const r = 42 * (1 - t * 0.7);
          animRef.current.particles.push({
            x: a.heroX + Math.cos(ang) * r,
            y: a.heroY + Math.sin(ang) * r * 0.65,
            vx: -Math.cos(ang) * 45,
            vy: -Math.sin(ang) * 30 - 15,
            color: elHex,
            size: 2.6,
            age: 0,
            dur: 0.28,
            gravity: 0,
          });
        }
      });
      animRef.current.castActive = false;
    } else if (isRangedLoad) {
      const wt = hero.weapon?.weaponType || '';
      AudioFX.load(wt);
      animRef.current.heroPose = 'load';
      animRef.current.loadActive = true;
      animRef.current.loadColor = elHex;
      animRef.current.loadIsGun = /gun|rifle|pistol/i.test(wt) || sk.fx === 'snipe';
      animRef.current.loadProgress = 0;
      await tweenValue(isExtraAttack ? 250 : 340, (t) => {
        animRef.current.loadProgress = t;
      });
      animRef.current.loadActive = false;
    }

    if (!mountedRef.current || s.ended) return true;

    // Self shields / heals on skill launch
    if (sk.shieldPct && !isExtraAttack) {
      const add = Math.round(derived.maxHp * sk.shieldPct);
      s.heroShield += add;
      spawnPopup('hero', `+${add} SHD`, '#3ec6ff', 13, -12);
    }
    if (sk.healPct && !isExtraAttack) {
      const hl = Math.round(derived.maxHp * sk.healPct);
      s.heroHp = Math.min(derived.maxHp, s.heroHp + hl);
      AudioFX.heal();
      spawnPopup('hero', `+${hl} HP`, '#59e388', 14, -4);
    }
    if (sk.type === 'charged' && hero.passive.id === 'ap4' && !isExtraAttack) {
      const hl = Math.round(derived.maxHp * 0.05);
      s.heroHp = Math.min(derived.maxHp, s.heroHp + hl);
      spawnPopup('hero', `+${hl} HP`, '#59e388', 12, 10);
    }

    const hits = Math.max(1, sk.hits || 1);
    const totalMult = isExtraAttack ? sk.mult * 0.78 : sk.mult;
    let totalDmgDealt = 0;
    let anyCrit = false;
    let reactionShown = false;

    for (let hIdx = 0; hIdx < hits; hIdx++) {
      if (!mountedRef.current || s.enemyHp <= 0) break;

      animRef.current.heroPose = 'skill';
      AudioFX.attack(hero.heroClass, hero.weapon?.weaponType || '');
      triggerVfx(sk.fx, attackEl, true, sk.fx === 'beam' || sk.fx === 'radiant' ? 0.56 : 0.42);

      // Wait briefly for projectile/swing travel
      await wait(isMeleeDash ? 110 : 185);
      if (!mountedRef.current) return true;

      // Accuracy check (Neutral hits all elements at 1.0x, still subject to accuracy)
      const chillPenalty = s.heroStatus.chill > 0 ? 6 : 0;
      const hitChance = Math.min(100, Math.max(45, (sk.acc || 95) + (derived.acc - 91) - chillPenalty));
      if (Math.random() * 100 > hitChance) {
        spawnPopup('enemy', 'MISS', '#9e97b3', 14, -hIdx * 16);
        pushLog(`${hero.name}'s ${sk.name} missed!`);
        continue;
      }

      // Crit check
      const shockBonus = s.enemyStatus.shock > 0 ? 10 : 0;
      const critChance = Math.min(90, derived.crit + (sk.critBonus || 0) + shockBonus);
      const isCrit = Math.random() * 100 < critChance;
      if (isCrit) anyCrit = true;

      // Effective enemy defenses
      const pierce = sk.armorPierce || 0;
      const ePhysDef =
        monster.physDef *
        (1 - (s.enemyStatus.defDown > 0 ? s.enemyStatus.defDownVal : 0)) *
        (1 - pierce);
      const eElemDef =
        monster.elemDef *
        (1 - (s.enemyStatus.elemDefDown > 0 ? s.enemyStatus.elemDefDownVal : 0)) *
        (1 - pierce);
      const atkPenalty = s.heroStatus.atkDown > 0 ? 0.84 : 1;

      const reaction = getElementalReaction(attackEl, monster.element);

      // Compute separate Physical and Elemental damage components
      let physPart = 0;
      let elemPart = 0;

      if (sk.damageType === 'physical') {
        physPart = Math.max(
          2,
          derived.physAtk * atkPenalty * totalMult - ePhysDef * 0.52
        );
        if (imbueApplied && hero.weapon) {
          const bonusPct = hero.weapon.elemBonusPct / 100;
          const rawImbue =
            (derived.physAtk * bonusPct * 0.55 + derived.elemAtk * 0.45) *
            totalMult *
            reaction.mult;
          elemPart = Math.max(1, rawImbue - eElemDef * 0.35);
        } else if (sk.element !== 'neutral') {
          physPart *= reaction.mult;
        }
      } else if (sk.damageType === 'elemental') {
        elemPart = Math.max(
          2,
          derived.elemAtk * atkPenalty * totalMult * ampMult * reaction.mult - eElemDef * 0.5
        );
      } else {
        // Hybrid splits 50% Physical + 50% Elemental
        physPart = Math.max(
          1,
          derived.physAtk * atkPenalty * totalMult * 0.55 - ePhysDef * 0.35
        );
        const imbueBoost = imbueApplied && hero.weapon ? 1 + hero.weapon.elemBonusPct / 140 : 1;
        elemPart = Math.max(
          1,
          derived.elemAtk * atkPenalty * totalMult * 0.65 * ampMult * imbueBoost * reaction.mult -
            eElemDef * 0.35
        );
      }

      // Monster defensive passives
      if (monster.passive.name === 'Thick Carapace') {
        physPart *= 0.86;
      }
      if (monster.passive.name === 'Runic Plate') {
        physPart *= 0.9;
        elemPart *= 0.9;
      }
      if (s.enemyStatus.selfDef > 0) {
        physPart *= 0.78;
        elemPart *= 0.78;
      }

      const variance = 0.94 + Math.random() * 0.12;
      let dmg = Math.max(
        2,
        Math.round((physPart + elemPart) * (isCrit ? derived.critMult : 1) * variance)
      );

      // Apply to shield then HP
      let absorbed = 0;
      if (s.enemyShield > 0) {
        absorbed = Math.min(s.enemyShield, dmg);
        s.enemyShield -= absorbed;
        dmg -= absorbed;
      }
      s.enemyHp = Math.max(0, s.enemyHp - dmg);
      totalDmgDealt += dmg + absorbed;

      AudioFX.hit(isCrit);
      animRef.current.enemyPose = 'hit';
      animRef.current.enemyFlash = 1;
      animRef.current.shake = isCrit ? 9 : sk.type === 'charged' ? 8 : 5;
      spawnBurst(a.enemyX, a.enemyY, isCrit ? '#ffd452' : elHex, isCrit ? 18 : 11, isCrit ? 150 : 110);

      const dmgColor = isCrit ? '#ffd452' : sk.damageType === 'elemental' ? elHex : '#f1eadc';
      spawnPopup(
        'enemy',
        `${isCrit ? 'CRIT ' : ''}-${dmg + absorbed}`,
        dmgColor,
        isCrit ? 18 : 15,
        -hIdx * 18
      );

      if (reaction.label && !reactionShown && (sk.damageType !== 'physical' || imbueApplied || sk.element !== 'neutral')) {
        reactionShown = true;
        if (reaction.mult > 1) {
          AudioFX.reaction();
          spawnPopup('enemy', `${reaction.label} 1.35×`, reaction.color, 13, -38);
          if (reaction.bonusStatus === 'burn') s.enemyStatus.burn = Math.max(s.enemyStatus.burn, 2);
          if (reaction.bonusStatus === 'chill') s.enemyStatus.chill = Math.max(s.enemyStatus.chill, 2);
          if (reaction.bonusStatus === 'shock') s.enemyStatus.shock = Math.max(s.enemyStatus.shock, 2);
          if (reaction.bonusStatus === 'elemDefDown') {
            s.enemyStatus.elemDefDown = Math.max(s.enemyStatus.elemDefDown, 2);
            s.enemyStatus.elemDefDownVal = Math.max(s.enemyStatus.elemDefDownVal, 0.2);
          }
        } else {
          spawnPopup('enemy', 'RESISTED 0.75×', '#9e97b3', 11, -34);
        }
      }

      // Thorns Mail reflection on close melee hits
      if (isMeleeDash && monster.passive.name === 'Thorns Mail' && dmg > 0) {
        const refl = Math.max(1, Math.round((dmg + absorbed) * 0.1));
        s.heroHp = Math.max(1, s.heroHp - refl);
        spawnPopup('hero', `-${refl} THORN`, '#e06c75', 11, 14);
      }

      syncUiFromRef();
      await wait(hits > 1 ? 150 : 120);
      animRef.current.enemyPose = 'idle';
    }

    // Apply lifesteal & status effects after hit sequence
    if (totalDmgDealt > 0 && s.enemyHp > 0) {
      const ls = derived.lifesteal + (sk.lifesteal || 0);
      if (ls > 0) {
        const hl = Math.max(1, Math.round(totalDmgDealt * ls));
        s.heroHp = Math.min(derived.maxHp, s.heroHp + hl);
        spawnPopup('hero', `+${hl}`, '#59e388', 12, 8);
      }
      if (sk.debuffDef) {
        s.enemyStatus.defDown = Math.max(s.enemyStatus.defDown, 2);
        s.enemyStatus.defDownVal = Math.max(s.enemyStatus.defDownVal, sk.debuffDef);
      }
      if (sk.debuffElemDef) {
        s.enemyStatus.elemDefDown = Math.max(s.enemyStatus.elemDefDown, 2);
        s.enemyStatus.elemDefDownVal = Math.max(s.enemyStatus.elemDefDownVal, sk.debuffElemDef);
      }
      if (sk.burn) s.enemyStatus.burn = Math.max(s.enemyStatus.burn, sk.burn);
      if (sk.bleed || (anyCrit && hero.passive.id === 'rp3')) {
        s.enemyStatus.bleed = Math.max(s.enemyStatus.bleed, sk.bleed || 2);
      }
      if (sk.chill) s.enemyStatus.chill = Math.max(s.enemyStatus.chill, sk.chill);
      if (sk.shock) s.enemyStatus.shock = Math.max(s.enemyStatus.shock, sk.shock);
      if (derived.burnChance > 0 && Math.random() < derived.burnChance) {
        s.enemyStatus.burn = Math.max(s.enemyStatus.burn, 2);
      }

      const tag = isExtraAttack ? 'Extra Attack ' : '';
      const ampTag = ampMult > 1 ? ' [Amp]' : imbueApplied ? ' [Imbue]' : '';
      pushLog(
        `${tag}${sk.name}${ampTag} dealt ${totalDmgDealt}${anyCrit ? ' CRIT' : ''} ${ELEMENT_INFO[attackEl].label} dmg.`
      );
    } else if (totalDmgDealt > 0 && s.enemyHp <= 0) {
      const ls = derived.lifesteal + (sk.lifesteal || 0);
      if (ls > 0) {
        s.heroHp = Math.min(derived.maxHp, s.heroHp + Math.max(1, Math.round(totalDmgDealt * ls)));
      }
      pushLog(`${hero.name} defeated ${monster.name} with ${sk.name} (${totalDmgDealt} dmg)!`);
    }

    // Melee smooth return to home position
    if (isMeleeDash) {
      await wait(70);
      animRef.current.heroPose = 'walk';
      await tweenValue(230, (t) => {
        animRef.current.heroOffsetX = (1 - easeInOutQuad(t)) * 0.36;
      });
      animRef.current.heroOffsetX = 0;
    }

    animRef.current.heroPose = 'idle';
    syncUiFromRef();

    if (s.enemyHp <= 0 && !s.ended) {
      s.ended = true;
      await wait(360);
      if (mountedRef.current) {
        const postHealAmt = derived.postHeal > 0 ? Math.round(derived.maxHp * derived.postHeal) : 0;
        const finalHp = Math.min(derived.maxHp, Math.max(1, Math.round(s.heroHp + postHealAmt)));
        onVictory(finalHp, Math.round(s.charge));
      }
      return true;
    }
    return false;
  };

  // Try applying a negative status to the Hero with STR (physical) / INT (elemental) resistance
  const tryApplyHeroStatus = (
    kind: 'bleed' | 'defDown' | 'atkDown' | 'burn' | 'chill' | 'shock' | 'elemDefDown'
  ) => {
    const s = stateRef.current;
    const isPhysical = kind === 'bleed' || kind === 'defDown' || kind === 'atkDown';
    const resChance = isPhysical ? derived.physStatusRes : derived.elemStatusRes;
    if (resChance > 0 && Math.random() * 100 < resChance) {
      AudioFX.resist();
      spawnPopup(
        'hero',
        isPhysical ? 'PHYS RESIST!' : 'ELEM RESIST!',
        isPhysical ? '#ff9d76' : '#6ec4ff',
        11,
        -32
      );
      pushLog(
        `${hero.name} resisted ${kind} (${Math.round(resChance)}% ${isPhysical ? 'STR' : 'INT'} resist).`
      );
      return;
    }
    if (kind === 'bleed') {
      s.heroStatus.bleed = Math.max(s.heroStatus.bleed, 2);
      spawnPopup('hero', 'BLEED', '#ff6b6b', 11, -28);
    } else if (kind === 'defDown') {
      s.heroStatus.defDown = Math.max(s.heroStatus.defDown, 2);
      s.heroStatus.defDownVal = 0.22;
      spawnPopup('hero', 'P.DEF DOWN', '#ff9d76', 11, -28);
    } else if (kind === 'atkDown') {
      s.heroStatus.atkDown = Math.max(s.heroStatus.atkDown, 2);
      spawnPopup('hero', 'ATK DOWN', '#ff9d76', 11, -28);
    } else if (kind === 'burn') {
      s.heroStatus.burn = Math.max(s.heroStatus.burn, 2);
      spawnPopup('hero', 'BURN', '#ff7d4d', 11, -28);
    } else if (kind === 'chill') {
      s.heroStatus.chill = Math.max(s.heroStatus.chill, 2);
      spawnPopup('hero', 'CHILL', '#5cd1ff', 11, -28);
    } else if (kind === 'shock') {
      s.heroStatus.shock = Math.max(s.heroStatus.shock, 2);
      spawnPopup('hero', 'SHOCK', '#69e88c', 11, -28);
    } else if (kind === 'elemDefDown') {
      s.heroStatus.elemDefDown = Math.max(s.heroStatus.elemDefDown, 2);
      s.heroStatus.elemDefDownVal = 0.22;
      spawnPopup('hero', 'E.DEF DOWN', '#c76bff', 11, -28);
    }
  };

  // Enemy turn + DoT ticks
  const executeEnemyTurn = async () => {
    const s = stateRef.current;
    if (!mountedRef.current || s.ended || s.enemyHp <= 0) return;

    // 1) Tick DoTs on enemy
    let enemyDot = 0;
    if (s.enemyStatus.burn > 0) {
      const b = Math.max(3, Math.round(monster.maxHp * 0.045));
      enemyDot += b;
      s.enemyStatus.burn--;
      spawnPopup('enemy', `-${b} BURN`, '#ff7d4d', 12, -8);
    }
    if (s.enemyStatus.bleed > 0) {
      const bl = Math.max(3, Math.round(monster.maxHp * 0.04));
      enemyDot += bl;
      s.enemyStatus.bleed--;
      spawnPopup('enemy', `-${bl} BLEED`, '#ff5e73', 12, 8);
    }
    if (enemyDot > 0) {
      s.enemyHp = Math.max(0, s.enemyHp - enemyDot);
      pushLog(`${monster.name} took ${enemyDot} status damage.`);
      syncUiFromRef();
      await wait(240);
      if (s.enemyHp <= 0 && !s.ended) {
        s.ended = true;
        await wait(300);
        if (mountedRef.current) {
          const postHealAmt = derived.postHeal > 0 ? Math.round(derived.maxHp * derived.postHeal) : 0;
          onVictory(Math.min(derived.maxHp, Math.max(1, Math.round(s.heroHp + postHealAmt))), Math.round(s.charge));
        }
        return;
      }
    }
    if (s.enemyStatus.defDown > 0) s.enemyStatus.defDown--;
    if (s.enemyStatus.elemDefDown > 0) s.enemyStatus.elemDefDown--;
    if (s.enemyStatus.chill > 0) s.enemyStatus.chill--;
    if (s.enemyStatus.shock > 0) s.enemyStatus.shock--;
    if (s.enemyStatus.selfDef > 0) s.enemyStatus.selfDef--;

    await wait(160);
    if (!mountedRef.current || s.ended) return;

    // 2) Enemy picks a themed skill
    const msk: MonsterSkill = pick(monster.skills);
    const isPhysLunge = msk.damageType === 'physical' && !['wave', 'shot', 'volley', 'snipe', 'dart'].includes(msk.fx);
    const lowHp = s.enemyHp < monster.maxHp * 0.5;
    const a = getAnchors();

    if (isPhysLunge) {
      AudioFX.dash();
      animRef.current.enemyPose = 'walk';
      await tweenValue(200, (t) => {
        animRef.current.enemyOffsetX = -easeOutCubic(t) * 0.34;
      });
    } else {
      animRef.current.enemyPose = 'cast';
      AudioFX.cast();
      await wait(240);
    }

    if (!mountedRef.current || s.ended) return;

    animRef.current.enemyPose = 'skill';
    triggerVfx(msk.fx, msk.element, false, 0.42);
    await wait(isPhysLunge ? 110 : 190);

    // Hero evasion check
    const enemyChillBonus = s.enemyStatus.chill > 0 ? 8 : 0;
    const evd = Math.min(50, derived.evade + enemyChillBonus);
    if (Math.random() * 100 < evd) {
      spawnPopup('hero', 'EVADE!', '#69e88c', 14);
      pushLog(`${hero.name} evaded ${monster.name}'s ${msk.name}!`);
    } else {
      let ePhysAtk = monster.physAtk;
      let eElemAtk = monster.elemAtk;
      if (monster.passive.name === 'Brutal Ferocity') ePhysAtk *= 1.15;
      if (monster.passive.name === 'Twin Aspect') {
        ePhysAtk *= 1.1;
        eElemAtk *= 1.1;
      }
      if (monster.passive.name === 'Bloodied Rage' && lowHp) {
        ePhysAtk *= 1.24;
        eElemAtk *= 1.18;
      }
      if (monster.passive.name === 'Unstable Core' && lowHp) eElemAtk *= 1.22;

      const hPhysDef =
        derived.physDef * (1 - (s.heroStatus.defDown > 0 ? s.heroStatus.defDownVal : 0));
      const hElemDef =
        derived.elemDef * (1 - (s.heroStatus.elemDefDown > 0 ? s.heroStatus.elemDefDownVal : 0));

      const reaction = getElementalReaction(msk.element, heroDefElement);
      let raw = 0;
      if (msk.damageType === 'physical') {
        raw = Math.max(2, ePhysAtk * msk.mult - hPhysDef * 0.56);
      } else if (msk.damageType === 'elemental') {
        raw = Math.max(2, eElemAtk * msk.mult * reaction.mult - hElemDef * 0.56);
      } else {
        raw =
          Math.max(1, ePhysAtk * msk.mult * 0.52 - hPhysDef * 0.34) +
          Math.max(1, eElemAtk * msk.mult * 0.56 * reaction.mult - hElemDef * 0.34);
      }

      const shockMult = s.heroStatus.shock > 0 ? 1.12 : 1;
      const variance = 0.92 + Math.random() * 0.16;
      let dmg = Math.max(1, Math.round(raw * (1 - derived.dmgRed) * shockMult * variance));

      let absorbed = 0;
      if (s.heroShield > 0) {
        absorbed = Math.min(s.heroShield, dmg);
        s.heroShield -= absorbed;
        dmg -= absorbed;
      }
      s.heroHp = Math.max(0, s.heroHp - dmg);

      AudioFX.hit(false);
      animRef.current.heroPose = 'hit';
      animRef.current.heroFlash = 1;
      animRef.current.shake = 6;
      spawnBurst(a.heroX, a.heroY, ELEMENT_INFO[msk.element].hex, 12, 110);
      spawnPopup(
        'hero',
        absorbed > 0 && dmg === 0 ? `BLOCKED (${absorbed})` : `-${dmg}`,
        absorbed > 0 && dmg === 0 ? '#3ec6ff' : '#ff6b7a',
        15
      );

      pushLog(
        `${monster.name} used ${msk.name} (${ELEMENT_INFO[msk.element].label}) for ${dmg + absorbed} dmg.`
      );

      // Enemy lifesteal / drain
      if (msk.effect === 'drain' || (monster.passive.name === 'Mana Siphon' && msk.damageType !== 'physical')) {
        const hl = Math.max(2, Math.round((dmg + absorbed) * (msk.effect === 'drain' ? 0.32 : 0.18)));
        s.enemyHp = Math.min(monster.maxHp, s.enemyHp + hl);
        spawnPopup('enemy', `+${hl} HP`, '#c76bff', 12, 12);
      }
      if (msk.effect === 'selfDef') {
        s.enemyStatus.selfDef = 2;
        spawnPopup('enemy', 'GUARD UP', '#d4a64a', 11, -24);
      }

      // Negative status effects (checked against STR / INT resistance!)
      if (s.heroHp > 0) {
        if (
          msk.effect === 'bleed' ||
          msk.effect === 'defDown' ||
          msk.effect === 'atkDown' ||
          msk.effect === 'burn' ||
          msk.effect === 'chill' ||
          msk.effect === 'shock' ||
          msk.effect === 'elemDefDown'
        ) {
          if (Math.random() < 0.72) {
            tryApplyHeroStatus(msk.effect);
          }
        }
        if (monster.passive.name === 'Searing Aura' && Math.random() < 0.25) {
          tryApplyHeroStatus('burn');
        }
      }
    }

    if (isPhysLunge) {
      await wait(70);
      animRef.current.enemyPose = 'walk';
      await tweenValue(210, (t) => {
        animRef.current.enemyOffsetX = -(1 - easeInOutQuad(t)) * 0.34;
      });
      animRef.current.enemyOffsetX = 0;
    } else {
      await wait(140);
    }

    animRef.current.enemyPose = 'idle';
    animRef.current.heroPose = 'idle';

    // 3) Tick DoTs on Hero
    if (s.heroHp > 0) {
      let heroDot = 0;
      if (s.heroStatus.burn > 0) {
        const b = Math.max(2, Math.round(derived.maxHp * 0.04));
        heroDot += b;
        s.heroStatus.burn--;
        spawnPopup('hero', `-${b} BURN`, '#ff7d4d', 11, 14);
      }
      if (s.heroStatus.bleed > 0) {
        const bl = Math.max(2, Math.round(derived.maxHp * 0.04));
        heroDot += bl;
        s.heroStatus.bleed--;
        spawnPopup('hero', `-${bl} BLEED`, '#ff5e73', 11, 26);
      }
      if (heroDot > 0) {
        s.heroHp = Math.max(0, s.heroHp - heroDot);
        pushLog(`${hero.name} suffered ${heroDot} status damage.`);
      }
      if (s.heroStatus.defDown > 0) s.heroStatus.defDown--;
      if (s.heroStatus.elemDefDown > 0) s.heroStatus.elemDefDown--;
      if (s.heroStatus.atkDown > 0) s.heroStatus.atkDown--;
      if (s.heroStatus.chill > 0) s.heroStatus.chill--;
      if (s.heroStatus.shock > 0) s.heroStatus.shock--;
    }

    syncUiFromRef();

    if (s.heroHp <= 0 && !s.ended) {
      s.ended = true;
      await wait(360);
      if (mountedRef.current) onDefeat();
      return;
    }

    setTurnNum((n) => n + 1);
  };

  const handleUseSkill = async (sk: Skill) => {
    if (busy || stateRef.current.ended) return;
    const effCost =
      sk.type === 'charged' ? Math.max(1, (sk.cost || 5) - derived.chargeDiscount) : 0;
    if (sk.type === 'charged' && stateRef.current.charge < effCost) {
      AudioFX.hit(false);
      return;
    }

    setBusy(true);
    if (sk.type === 'charged') {
      stateRef.current.charge -= effCost;
    } else {
      stateRef.current.charge = Math.min(10, stateRef.current.charge + 1);
    }
    syncUiFromRef();

    const won = await executeHeroStrike(sk, false);
    if (won || !mountedRef.current || stateRef.current.ended) return;

    // DEX Extra Attack roll (up to 75% at 150 DEX) on Normal skills
    if (sk.type === 'normal' && derived.extraAttackChance > 0) {
      if (Math.random() * 100 < derived.extraAttackChance) {
        spawnPopup('hero', 'EXTRA ATTACK!', '#ffd452', 13, -44);
        AudioFX.reaction();
        pushLog(`${hero.name}'s DEX triggered an Extra Attack!`);
        await wait(220);
        const wonExtra = await executeHeroStrike(sk, true);
        if (wonExtra || !mountedRef.current || stateRef.current.ended) return;
      }
    }

    await executeEnemyTurn();
    if (mountedRef.current && !stateRef.current.ended) {
      setBusy(false);
    }
  };

  const handleUsePotion = async (item: HealingItem) => {
    if (busy || stateRef.current.ended) return;
    setBusy(true);
    AudioFX.heal();
    onConsumeHealingItem(item.id);
    const before = stateRef.current.heroHp;
    stateRef.current.heroHp = Math.min(derived.maxHp, before + item.heal);
    const gained = Math.round(stateRef.current.heroHp - before);
    const a = getAnchors();
    spawnBurst(a.heroX, a.heroY, '#59e388', 14, 90, -60);
    spawnPopup('hero', `+${gained} HP`, '#59e388', 16);
    pushLog(`Used ${item.name} (+${gained} HP).`);
    syncUiFromRef();
    await wait(320);
    await executeEnemyTurn();
    if (mountedRef.current && !stateRef.current.ended) {
      setBusy(false);
    }
  };

  executeEnemyTurnRef.current = executeEnemyTurn;

  // Idle turn timer: triggers enemy attack if player hesitates for 30s / 15s / 10s
  useEffect(() => {
    if (busy || stateRef.current.ended) {
      timeoutTriggeredRef.current = false;
      return;
    }
    setTimeLeftSec(turnLimitSec);
    timeoutTriggeredRef.current = false;
    const deadline = performance.now() + turnLimitSec * 1000;

    const id = window.setInterval(() => {
      if (!mountedRef.current || stateRef.current.ended || timeoutTriggeredRef.current) return;
      const rem = Math.max(0, (deadline - performance.now()) / 1000);
      setTimeLeftSec(rem);
      if (rem <= 0) {
        timeoutTriggeredRef.current = true;
        window.clearInterval(id);
        setInspectedSkill(null);
        setBusy(true);
        spawnPopup('enemy', 'TIME UP!', '#ff6b7a', 14, -22);
        pushLog(`Hesitated ${turnLimitSec}s! ${monster.name} seizes the turn.`);
        executeEnemyTurnRef.current().finally(() => {
          if (mountedRef.current && !stateRef.current.ended) {
            setBusy(false);
          }
        });
      }
    }, 100);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, turnNum, turnLimitSec]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  const startSkillPress = (sk: Skill) => (e: React.PointerEvent<HTMLButtonElement>) => {
    longPressFiredRef.current = false;
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    clearLongPress();
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      longPressTimerRef.current = null;
      AudioFX.click();
      setInspectedSkill(sk);
    }, 420);
  };

  const moveSkillPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = pressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      clearLongPress();
    }
  };

  const handleFlee = () => {
    if (busy || !canFlee || stateRef.current.ended) return;
    AudioFX.click();
    if (Math.random() < 0.72) {
      stateRef.current.ended = true;
      onFlee(Math.max(1, Math.round(stateRef.current.heroHp)), Math.round(stateRef.current.charge));
    } else {
      setBusy(true);
      pushLog('Failed to escape! The enemy strikes.');
      spawnPopup('hero', 'BLOCKED!', '#ff7d4d', 13);
      executeEnemyTurn().finally(() => {
        if (mountedRef.current && !stateRef.current.ended) setBusy(false);
      });
    }
  };

  // High-FPS pixel-art combat stage renderer
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();

    const drawVfx = (ctx: CanvasRenderingContext2D, v: ActiveVfx) => {
      const p = Math.min(1, v.age / v.dur);
      const inv = 1 - p;
      const dir = v.fromHero ? 1 : -1;
      const lx = v.sx + (v.tx - v.sx) * easeOutCubic(Math.min(1, p * 1.45));
      const ly = v.sy + (v.ty - v.sy) * easeOutCubic(Math.min(1, p * 1.45));

      ctx.save();
      ctx.lineCap = 'round';

      switch (v.fx) {
        case 'slash': {
          ctx.translate(v.tx, v.ty);
          ctx.scale(dir, 1);
          ctx.globalAlpha = inv;
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 7 * inv + 2;
          ctx.beginPath();
          ctx.arc(-8, 0, 44, -Math.PI * 0.45, -Math.PI * 0.45 + Math.PI * 0.95 * easeOutCubic(p));
          ctx.stroke();
          ctx.strokeStyle = v.accent;
          ctx.lineWidth = 3 * inv + 1;
          ctx.beginPath();
          ctx.arc(-8, 0, 44, -Math.PI * 0.4, -Math.PI * 0.4 + Math.PI * 0.85 * easeOutCubic(p));
          ctx.stroke();
          break;
        }
        case 'cleave': {
          ctx.translate(v.tx, v.ty);
          ctx.scale(dir, 1);
          ctx.globalAlpha = inv;
          for (let i = -1; i <= 1; i++) {
            ctx.strokeStyle = i === 0 ? v.accent : v.color;
            ctx.lineWidth = (i === 0 ? 8 : 5) * inv + 1;
            ctx.beginPath();
            ctx.arc(-14 + i * 7, i * 5, 52 + i * 6, -Math.PI * 0.55, Math.PI * 0.52 * easeOutCubic(p));
            ctx.stroke();
          }
          break;
        }
        case 'thrust': {
          ctx.globalAlpha = inv;
          const tipX = v.tx + dir * 24 * p;
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 6 * inv + 1;
          ctx.beginPath();
          ctx.moveTo(v.tx - dir * 56, v.ty);
          ctx.lineTo(tipX, v.ty);
          ctx.stroke();
          ctx.strokeStyle = v.accent;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(v.tx - dir * 48, v.ty);
          ctx.lineTo(tipX + dir * 6, v.ty);
          ctx.stroke();
          // Shockwave cone ring
          ctx.beginPath();
          ctx.ellipse(v.tx - dir * 6, v.ty, 7, 22 * easeOutCubic(p), 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'smash': {
          ctx.globalAlpha = inv;
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(v.tx, v.ty + 28, 56 * easeOutCubic(p), 16 * easeOutCubic(p), 0, 0, Math.PI * 2);
          ctx.stroke();
          // Debris chunks + vertical impact lines
          for (let i = 0; i < 6; i++) {
            const ang = -Math.PI * 0.15 - (i / 5) * Math.PI * 0.7;
            const r = 46 * easeOutCubic(p);
            ctx.fillStyle = i % 2 === 0 ? v.color : '#8b7d70';
            ctx.fillRect(v.tx + Math.cos(ang) * r - 3, v.ty + 24 + Math.sin(ang) * r - 3, 6, 6);
          }
          break;
        }
        case 'whirl': {
          ctx.translate(v.tx, v.ty);
          ctx.globalAlpha = inv;
          for (let ring = 0; ring < 3; ring++) {
            ctx.strokeStyle = ring === 1 ? v.accent : v.color;
            ctx.lineWidth = 4.5 - ring;
            const rot = p * Math.PI * 4 + ring * 2.1;
            ctx.beginPath();
            ctx.ellipse(0, (ring - 1) * 14, 48 * (0.4 + p * 0.65), 16, 0, rot, rot + Math.PI * 1.25);
            ctx.stroke();
          }
          break;
        }
        case 'wave': {
          ctx.translate(lx, ly);
          ctx.scale(dir, 1);
          ctx.globalAlpha = Math.min(1, inv * 1.4);
          ctx.fillStyle = v.color;
          ctx.beginPath();
          ctx.arc(-10, 0, 32, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.arc(-22, 0, 30, Math.PI * 0.42, -Math.PI * 0.42, true);
          ctx.fill();
          ctx.strokeStyle = v.accent;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          break;
        }
        case 'smite': {
          ctx.globalAlpha = inv;
          ctx.fillStyle = v.color;
          const bw = 28 * inv + 6;
          ctx.fillRect(v.tx - bw / 2, 0, bw, v.ty + 30);
          ctx.fillStyle = v.accent;
          ctx.fillRect(v.tx - bw / 5, 0, bw / 2.5, v.ty + 30);
          ctx.strokeStyle = v.accent;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(v.tx, v.ty + 28, 42 * p, 12 * p, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'shot':
        case 'dart': {
          ctx.globalAlpha = Math.min(1, inv * 1.5);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = v.fx === 'dart' ? 2.5 : 3.5;
          ctx.beginPath();
          ctx.moveTo(lx - dir * 24, ly);
          ctx.lineTo(lx + dir * 10, ly);
          ctx.stroke();
          ctx.fillStyle = v.accent;
          ctx.beginPath();
          ctx.arc(lx + dir * 10, ly, v.fx === 'dart' ? 2.5 : 4, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'volley': {
          ctx.globalAlpha = Math.min(1, inv * 1.4);
          for (let i = 0; i < 5; i++) {
            const delay = i * 0.09;
            const sp = Math.min(1, Math.max(0, (p - delay) / 0.55));
            if (sp <= 0) continue;
            const px = v.sx + (v.tx - v.sx) * sp;
            const arc = Math.sin(sp * Math.PI) * -(28 + (i % 3) * 14);
            const py = v.sy + (v.ty - v.sy) * sp + arc + (i - 2) * 7;
            ctx.strokeStyle = i % 2 === 0 ? v.color : v.accent;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(px - dir * 16, py - arc * 0.08);
            ctx.lineTo(px + dir * 6, py);
            ctx.stroke();
          }
          break;
        }
        case 'snipe': {
          ctx.globalAlpha = inv;
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 5 * inv + 1;
          ctx.beginPath();
          ctx.moveTo(v.sx, v.sy);
          ctx.lineTo(v.tx + dir * 24, v.ty);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Sonic rings along path
          for (let r = 1; r <= 3; r++) {
            const rx = v.sx + (v.tx - v.sx) * (r * 0.28);
            const ry = v.sy + (v.ty - v.sy) * (r * 0.28);
            ctx.strokeStyle = v.accent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(rx, ry, 5, 18 * p, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          break;
        }
        case 'bolt': {
          ctx.globalAlpha = Math.min(1, inv * 1.4);
          ctx.fillStyle = v.color;
          ctx.beginPath();
          ctx.arc(lx, ly, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = v.accent;
          ctx.beginPath();
          ctx.arc(lx, ly, 5, 0, Math.PI * 2);
          ctx.fill();
          // Orbiting sparks
          for (let k = 0; k < 3; k++) {
            const a2 = p * 18 + k * 2.1;
            ctx.fillRect(lx + Math.cos(a2) * 14 - 2, ly + Math.sin(a2) * 14 - 2, 4, 4);
          }
          break;
        }
        case 'fire': {
          ctx.globalAlpha = inv;
          // Flame vortex on target + trailing ember ball
          if (p < 0.45) {
            ctx.fillStyle = '#ff6b35';
            ctx.beginPath();
            ctx.arc(lx, ly, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffe066';
            ctx.beginPath();
            ctx.arc(lx, ly, 7, 0, Math.PI * 2);
            ctx.fill();
          }
          for (let i = 0; i < 6; i++) {
            const ang = p * 8 + (i * Math.PI * 2) / 6;
            const r = 34 * easeOutCubic(p);
            ctx.fillStyle = i % 2 === 0 ? '#ff5722' : '#ffd452';
            ctx.beginPath();
            ctx.arc(v.tx + Math.cos(ang) * r, v.ty + Math.sin(ang) * r * 0.7 - p * 18, 9 * inv + 3, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'water': {
          ctx.globalAlpha = inv;
          // Crashing tidal crest + droplets
          ctx.strokeStyle = '#3ec6ff';
          ctx.lineWidth = 7 * inv + 2;
          ctx.beginPath();
          ctx.ellipse(v.tx, v.ty + 22, 48 * easeOutCubic(p), 15 * easeOutCubic(p), 0, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 7; i++) {
            const sx = v.tx + (i - 3) * 12 * easeOutCubic(p);
            const sy = v.ty + 20 - Math.sin(p * Math.PI) * (38 + (i % 3) * 14);
            ctx.fillStyle = i % 2 === 0 ? '#3ec6ff' : '#d6f7ff';
            ctx.beginPath();
            ctx.arc(sx, sy, 5 * inv + 2, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'wind': {
          ctx.globalAlpha = inv;
          for (let i = 0; i < 4; i++) {
            const yy = v.ty - 24 + i * 16;
            ctx.strokeStyle = i % 2 === 0 ? '#69e88c' : '#dcffe6';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            for (let s = 0; s <= 12; s++) {
              const st = s / 12;
              const xx = v.tx - 46 * dir + st * 92 * dir;
              const wy = yy + Math.sin(st * Math.PI * 3 + p * 16 + i) * 7;
              if (s === 0) ctx.moveTo(xx, wy);
              else ctx.lineTo(xx, wy);
            }
            ctx.stroke();
          }
          break;
        }
        case 'earth': {
          ctx.globalAlpha = inv;
          // Rising stone spikes from ground
          const spikeOffsets = [-28, -10, 10, 28];
          spikeOffsets.forEach((ox, idx) => {
            const h = (idx === 1 || idx === 2 ? 56 : 38) * easeOutCubic(Math.min(1, p * 1.6));
            ctx.fillStyle = idx % 2 === 0 ? '#b88346' : '#d9a05b';
            ctx.beginPath();
            ctx.moveTo(v.tx + ox - 9, v.ty + 34);
            ctx.lineTo(v.tx + ox, v.ty + 34 - h);
            ctx.lineTo(v.tx + ox + 9, v.ty + 34);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#4a3118';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          });
          break;
        }
        case 'nova': {
          ctx.globalAlpha = inv;
          const rad = 64 * easeOutCubic(p);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = 7 * inv + 1;
          ctx.beginPath();
          ctx.arc(v.tx, v.ty, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = v.accent;
          ctx.lineWidth = 3 * inv + 1;
          ctx.beginPath();
          ctx.arc(v.tx, v.ty, rad * 0.65, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 8; i++) {
            const ang = (i * Math.PI) / 4 + p * 1.4;
            ctx.beginPath();
            ctx.moveTo(v.tx + Math.cos(ang) * rad * 0.4, v.ty + Math.sin(ang) * rad * 0.4);
            ctx.lineTo(v.tx + Math.cos(ang) * rad * 1.15, v.ty + Math.sin(ang) * rad * 1.15);
            ctx.stroke();
          }
          break;
        }
        case 'beam': {
          const width = (p < 0.2 ? p / 0.2 : inv / 0.8) * 26;
          ctx.globalAlpha = Math.min(1, inv * 1.6);
          ctx.strokeStyle = v.color;
          ctx.lineWidth = Math.max(2, width);
          ctx.beginPath();
          ctx.moveTo(v.sx, v.sy);
          ctx.lineTo(v.tx + dir * 28, v.ty);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, width * 0.42);
          ctx.stroke();
          ctx.fillStyle = v.accent;
          ctx.beginPath();
          ctx.arc(v.tx, v.ty, Math.max(4, width * 0.9), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'drain': {
          ctx.globalAlpha = Math.min(1, inv * 1.5);
          // Curved wisps flying from target back to caster
          for (let i = 0; i < 4; i++) {
            const sp = Math.min(1, Math.max(0, p * 1.25 - i * 0.08));
            const wx = v.tx + (v.sx - v.tx) * sp;
            const arc = Math.sin(sp * Math.PI) * (i % 2 === 0 ? -34 : 26);
            const wy = v.ty + (v.sy - v.ty) * sp + arc;
            ctx.fillStyle = i % 2 === 0 ? '#c76bff' : '#f2c7ff';
            ctx.beginPath();
            ctx.arc(wx, wy, 6 * (1 - sp * 0.4), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'poison': {
          ctx.globalAlpha = inv;
          for (let i = 0; i < 8; i++) {
            const ang = (i * Math.PI * 2) / 8 + v.seed;
            const r = 10 + (i % 3) * 14;
            const bx = v.tx + Math.cos(ang) * r;
            const by = v.ty + 18 - p * 44 - (i % 2) * 12;
            ctx.fillStyle = i % 2 === 0 ? '#69e864' : '#a86bff';
            ctx.beginPath();
            ctx.arc(bx, by, 5 + (i % 3) * 2, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'radiant': {
          ctx.globalAlpha = inv;
          const bw = 44 * (p < 0.25 ? p / 0.25 : inv / 0.75) + 4;
          const grad = ctx.createLinearGradient(v.tx - bw, 0, v.tx + bw, 0);
          grad.addColorStop(0, 'rgba(255,224,102,0)');
          grad.addColorStop(0.5, v.color);
          grad.addColorStop(1, 'rgba(255,224,102,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(v.tx - bw, 0, bw * 2, v.ty + 34);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(v.tx - bw * 0.22, 0, bw * 0.44, v.ty + 34);
          ctx.strokeStyle = '#ffe066';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(v.tx, v.ty + 30, 56 * p, 14 * p, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      const cv = canvasRef.current;
      if (!cv || cv.clientWidth === 0 || cv.clientHeight === 0) return;
      if (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight) {
        cv.width = cv.clientWidth;
        cv.height = cv.clientHeight;
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;

      const an = animRef.current;
      an.heroFlash = Math.max(0, an.heroFlash - dt * 4.5);
      an.enemyFlash = Math.max(0, an.enemyFlash - dt * 4.5);
      an.shake = Math.max(0, an.shake - dt * 28);

      const w = cv.width;
      const h = cv.height;
      const groundY = Math.round(h * 0.72);
      const time = now / 1000;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (an.shake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * an.shake * 2,
          (Math.random() - 0.5) * an.shake * 1.4
        );
      }

      // Arena backdrop themed to dungeon or Ouroboros Palace
      const wallCol = isOuroboros ? OUROBOROS_PALACE.wall : dungeon.wall;
      const wallTop = isOuroboros ? OUROBOROS_PALACE.wallTop : dungeon.wallTop;
      const flA = isOuroboros ? OUROBOROS_PALACE.floorA : dungeon.floorA;
      const flB = isOuroboros ? OUROBOROS_PALACE.floorB : dungeon.floorB;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
      skyGrad.addColorStop(0, '#090711');
      skyGrad.addColorStop(0.55, wallCol);
      skyGrad.addColorStop(1, wallTop);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, groundY);

      // Subtle architectural pillars in background
      ctx.fillStyle = 'rgba(8,6,14,0.38)';
      const pCount = 5;
      for (let i = 0; i < pCount; i++) {
        const px = Math.round(((i + 0.5) / pCount) * w) - 14;
        ctx.fillRect(px, 0, 28, groundY);
      }

      // Ouroboros cosmic coil watermark
      if (isOuroboros) {
        ctx.save();
        ctx.translate(w / 2, groundY * 0.45);
        ctx.rotate(time * 0.25);
        ctx.strokeStyle = 'rgba(199,107,255,0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(w, h) * 0.22, 0, Math.PI * 1.82);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(w, h) * 0.15, Math.PI * 0.2, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Checkered textured stone arena floor
      const flGrad = ctx.createLinearGradient(0, groundY, 0, h);
      flGrad.addColorStop(0, flB);
      flGrad.addColorStop(1, '#09070f');
      ctx.fillStyle = flGrad;
      ctx.fillRect(0, groundY, w, h - groundY);

      const tileW = 32;
      for (let row = 0; row < 4; row++) {
        const ry = groundY + row * 22;
        for (let col = 0; col < Math.ceil(w / tileW) + 1; col++) {
          if ((row + col) % 2 === 0) {
            ctx.fillStyle = flA;
            ctx.globalAlpha = 0.45 - row * 0.08;
            ctx.fillRect(col * tileW, ry, tileW, 22);
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(212,166,74,0.35)';
      ctx.fillRect(0, groundY, w, 2);

      // Ambient drifting motes
      for (let i = 0; i < 10; i++) {
        const mx = ((i * 73 + time * 14 * (i % 2 ? 1 : -0.6)) % w + w) % w;
        const my = ((i * 41 - time * 10) % groundY + groundY) % groundY;
        ctx.fillStyle = isOuroboros ? 'rgba(199,107,255,0.32)' : 'rgba(255,212,82,0.2)';
        ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
      }

      const spriteSize = Math.min(108, Math.max(76, Math.round(Math.min(w * 0.25, h * 0.44))));
      const bossScale = monster.rank === 'boss' ? 1.24 : monster.rank === 'miniBoss' ? 1.12 : 1;
      const eSize = Math.round(spriteSize * bossScale);

      const heroBaseX = Math.round(w * 0.24);
      const enemyBaseX = Math.round(w * 0.76);
      const heroDrawX = heroBaseX + Math.round(an.heroOffsetX * w);
      const enemyDrawX = enemyBaseX + Math.round(an.enemyOffsetX * w);

      // Ground shadows
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(heroDrawX, groundY + 12, spriteSize * 0.34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(enemyDrawX, groundY + 12, eSize * 0.36, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Magic class rotating casting circle under Hero
      if (an.castActive) {
        const cp = an.castProgress;
        ctx.save();
        ctx.translate(heroDrawX, groundY + 10);
        ctx.scale(1, 0.34);
        ctx.rotate(time * 4.5);
        ctx.strokeStyle = an.castColor;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.85;
        const rad = spriteSize * (0.48 + cp * 0.2);
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        // Runic inscribed star
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI * 2) / 3;
          const x2 = Math.cos(ang) * rad;
          const y2 = Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(x2, y2);
          else ctx.lineTo(x2, y2);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        // Orbiting rune diamonds floating around hero
        for (let k = 0; k < 4; k++) {
          const ang = time * 6 + (k * Math.PI) / 2;
          const rx = heroDrawX + Math.cos(ang) * (spriteSize * 0.45);
          const ry = groundY - spriteSize * 0.42 + Math.sin(ang) * 14 - cp * 12;
          ctx.fillStyle = an.castColor;
          ctx.beginPath();
          ctx.moveTo(rx, ry - 5);
          ctx.lineTo(rx + 4, ry);
          ctx.lineTo(rx, ry + 5);
          ctx.lineTo(rx - 4, ry);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Ranged class loading reticle & tension line
      if (an.loadActive) {
        const lp = an.loadProgress;
        const eCenterY = groundY - eSize * 0.44;
        const hCenterY = groundY - spriteSize * 0.44;
        ctx.save();
        if (an.loadIsGun) {
          ctx.strokeStyle = an.loadColor;
          ctx.globalAlpha = 0.28 + lp * 0.4;
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(heroDrawX + 20, hCenterY);
          ctx.lineTo(enemyDrawX, eCenterY);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Converging lock-on crosshair on enemy
        const r = 34 * (1 - lp * 0.52);
        ctx.strokeStyle = an.loadColor;
        ctx.globalAlpha = 0.45 + lp * 0.55;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(enemyDrawX, eCenterY, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(enemyDrawX - r - 6, eCenterY);
        ctx.lineTo(enemyDrawX - r + 5, eCenterY);
        ctx.moveTo(enemyDrawX + r - 5, eCenterY);
        ctx.lineTo(enemyDrawX + r + 6, eCenterY);
        ctx.moveTo(enemyDrawX, eCenterY - r - 6);
        ctx.lineTo(enemyDrawX, eCenterY - r + 5);
        ctx.moveTo(enemyDrawX, eCenterY + r - 5);
        ctx.lineTo(enemyDrawX, eCenterY + r + 6);
        ctx.stroke();
        // Tiny draw charge arc near hero
        ctx.beginPath();
        ctx.arc(heroDrawX + 12, hCenterY, 18, -Math.PI * 0.4, -Math.PI * 0.4 + Math.PI * 0.8 * lp);
        ctx.stroke();
        ctx.restore();
      }

      // Melee dash ghost afterimages
      for (let i = an.ghosts.length - 1; i >= 0; i--) {
        const g = an.ghosts[i];
        g.alpha -= dt * 2.4;
        if (g.alpha <= 0) {
          an.ghosts.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = g.alpha;
        SpriteEngine.drawFrame(
          ctx,
          hero.sprite,
          g.pose,
          time * 9,
          heroBaseX + Math.round(g.xOffset * w) - spriteSize / 2,
          groundY - spriteSize + 12,
          spriteSize,
          false,
          heroEquipment
        );
        ctx.restore();
      }

      // Enemy elemental aura ring (subtle)
      if (monster.element !== 'neutral') {
        ctx.save();
        ctx.strokeStyle = ELEMENT_INFO[monster.element].hex;
        ctx.globalAlpha = 0.24 + Math.sin(time * 3.5) * 0.08;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(enemyDrawX, groundY + 12, eSize * 0.4, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Hero sprite (32×32 HD pixelated + live equipped armor & weapon)
      ctx.save();
      if (an.heroFlash > 0.25) {
        ctx.filter = 'brightness(2.2)';
      }
      SpriteEngine.drawFrame(
        ctx,
        hero.sprite,
        an.heroPose,
        time * (an.heroPose === 'walk' ? 11 : an.heroPose === 'cast' || an.heroPose === 'load' ? 7 : 5),
        heroDrawX - spriteSize / 2,
        groundY - spriteSize + 14 + an.heroOffsetY,
        spriteSize,
        false,
        heroEquipment
      );
      ctx.restore();

      // Hero shield dome shimmer
      if (stateRef.current.heroShield > 0) {
        ctx.save();
        ctx.strokeStyle = '#3ec6ff';
        ctx.globalAlpha = 0.35 + Math.sin(time * 4) * 0.1;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(heroDrawX, groundY - spriteSize * 0.38, spriteSize * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Enemy sprite (32×32 HD pixelated)
      if (stateRef.current.enemyHp > 0 || an.enemyFlash > 0) {
        ctx.save();
        if (stateRef.current.enemyHp <= 0) {
          ctx.globalAlpha = Math.max(0, an.enemyFlash);
        }
        if (an.enemyFlash > 0.25) {
          ctx.filter = 'brightness(2.3)';
        }
        SpriteEngine.drawFrame(
          ctx,
          monster.sprite,
          an.enemyPose,
          time * (an.enemyPose === 'walk' ? 10 : 4.5),
          enemyDrawX - eSize / 2,
          groundY - eSize + 14,
          eSize,
          true,
          null
        );
        ctx.restore();
      }

      // Enemy shield shimmer
      if (stateRef.current.enemyShield > 0 && stateRef.current.enemyHp > 0) {
        ctx.save();
        ctx.strokeStyle = '#c76bff';
        ctx.globalAlpha = 0.35 + Math.sin(time * 4) * 0.1;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(enemyDrawX, groundY - eSize * 0.38, eSize * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw active skill VFX
      for (let i = an.vfxs.length - 1; i >= 0; i--) {
        const v = an.vfxs[i];
        v.age += dt;
        if (v.age >= v.dur) {
          an.vfxs.splice(i, 1);
          continue;
        }
        drawVfx(ctx, v);
      }

      // Draw particles
      for (let i = an.particles.length - 1; i >= 0; i--) {
        const pt = an.particles[i];
        pt.age += dt;
        if (pt.age >= pt.dur) {
          an.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += (pt.gravity ?? 150) * dt;
        ctx.save();
        ctx.globalAlpha = 1 - pt.age / pt.dur;
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), Math.round(pt.size), Math.round(pt.size));
        ctx.restore();
      }

      // Draw floating combat numbers & reaction popups
      for (let i = an.popups.length - 1; i >= 0; i--) {
        const pop = an.popups[i];
        pop.age += dt;
        if (pop.age >= pop.dur) {
          an.popups.splice(i, 1);
          continue;
        }
        const t = pop.age / pop.dur;
        const py = pop.y - easeOutCubic(t) * 34;
        ctx.save();
        ctx.globalAlpha = t > 0.72 ? (1 - t) / 0.28 : 1;
        ctx.font = `800 ${pop.size}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#09070f';
        ctx.strokeText(pop.text, pop.x, py);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, py);
        ctx.restore();
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dungeon, hero.sprite, heroEquipment, isOuroboros, monster.element, monster.rank, monster.sprite]);

  const normalSkills = hero.skills.filter((s) => s.type === 'normal');
  const chargedSkills = hero.skills.filter((s) => s.type === 'charged');
  const healingItems = inventory.filter((i): i is HealingItem => i.kind === 'healing' && i.qty > 0);
  const totalPotions = healingItems.reduce((sum, item) => sum + item.qty, 0);

  const renderStatusIcons = (st: StatusState) => {
    const items: { key: string; icon: React.ReactNode; turns: number; color: string; label: string }[] = [];
    if (st.burn > 0)
      items.push({ key: 'burn', icon: <Flame className="w-3 h-3" />, turns: st.burn, color: '#ff7d4d', label: 'Burn' });
    if (st.bleed > 0)
      items.push({ key: 'bleed', icon: <Droplet className="w-3 h-3" />, turns: st.bleed, color: '#ff5e73', label: 'Bleed' });
    if (st.chill > 0)
      items.push({ key: 'chill', icon: <Snowflake className="w-3 h-3" />, turns: st.chill, color: '#5cd1ff', label: 'Chill' });
    if (st.shock > 0)
      items.push({ key: 'shock', icon: <Zap className="w-3 h-3" />, turns: st.shock, color: '#69e88c', label: 'Shock' });
    if (st.defDown > 0)
      items.push({ key: 'defDown', icon: <ShieldOff className="w-3 h-3" />, turns: st.defDown, color: '#ff9d76', label: 'Physical DEF Down' });
    if (st.elemDefDown > 0)
      items.push({ key: 'elemDefDown', icon: <ShieldAlert className="w-3 h-3" />, turns: st.elemDefDown, color: '#c76bff', label: 'Elemental DEF Down' });
    if (st.atkDown > 0)
      items.push({ key: 'atkDown', icon: <TrendingDown className="w-3 h-3" />, turns: st.atkDown, color: '#ff9aa6', label: 'ATK Down' });
    if (st.selfDef > 0)
      items.push({ key: 'selfDef', icon: <Shield className="w-3 h-3" />, turns: st.selfDef, color: '#ffd452', label: 'Guard Up' });

    return (
      <div className="h-[18px] flex items-center gap-1.5 overflow-hidden">
        {items.map((it) => (
          <span
            key={it.key}
            title={`${it.label} (${it.turns}t)`}
            aria-label={`${it.label} ${it.turns} turns`}
            className="inline-flex items-center gap-0.5 shrink-0"
            style={{ color: it.color }}
          >
            {it.icon}
            <span className="text-[9px] font-mono font-bold leading-none tabular-nums">
              {it.turns}
            </span>
          </span>
        ))}
      </div>
    );
  };

  const renderSkillIcon = (sk: Skill, color: string) => {
    const cls = 'w-4 h-4 shrink-0';
    const style = { color };
    switch (sk.fx) {
      case 'fire':
        return <Flame className={cls} style={style} />;
      case 'water':
        return <Waves className={cls} style={style} />;
      case 'wind':
      case 'whirl':
      case 'wave':
        return <Wind className={cls} style={style} />;
      case 'earth':
        return <Mountain className={cls} style={style} />;
      case 'smash':
        return <Hammer className={cls} style={style} />;
      case 'cleave':
        return <Axe className={cls} style={style} />;
      case 'shot':
      case 'volley':
      case 'snipe':
      case 'dart':
        return <Crosshair className={cls} style={style} />;
      case 'beam':
      case 'bolt':
        return <Zap className={cls} style={style} />;
      case 'radiant':
      case 'smite':
        return <Sun className={cls} style={style} />;
      case 'poison':
      case 'drain':
        return <Skull className={cls} style={style} />;
      case 'nova':
        return <Sparkles className={cls} style={style} />;
      default:
        return sk.damageType === 'elemental' ? (
          <Wand2 className={cls} style={style} />
        ) : (
          <Swords className={cls} style={style} />
        );
    }
  };

  const enemyElInfo = ELEMENT_INFO[monster.element];
  const timerPct = Math.max(0, Math.min(100, (timeLeftSec / Math.max(1, turnLimitSec)) * 100));
  const timerColor =
    busy ? '#6a6285' : timerPct <= 25 ? '#ff4d6d' : timerPct <= 45 ? '#ffb74d' : '#ffd452';
  const inspectedMeta = inspectedSkill ? pickBestHeroElement(inspectedSkill) : null;
  const inspectedRx =
    inspectedSkill && inspectedMeta
      ? getElementalReaction(inspectedMeta.attackEl, monster.element)
      : null;

  return (
    <div className="flex flex-col h-full w-full bg-[#09070f] text-[#f1eadc] pt-safe pb-safe overflow-hidden">
      {/* Fixed-Height Compact Top Combatant HUD (never resizes mid-combat) */}
      <div className="h-[118px] shrink-0 overflow-hidden bg-[#100e1a] border-b border-[#342e4d] px-3 py-1.5 flex flex-col justify-between">
        <div className="space-y-1 shrink-0">
          <div className="h-[18px] flex items-center justify-between gap-2 text-[11px] text-[#9e97b3]">
            <span className="font-display font-bold text-[#ffd452] truncate">
              {isOuroboros
                ? `Ouroboros · F${monster.ouroborosFloor}`
                : monster.isRecruitDuel
                  ? 'Champion Duel'
                  : dungeon.name}
            </span>
            <div className="flex items-center gap-2 font-mono tabular-nums shrink-0 text-[10px]">
              <span
                className={`inline-flex items-center gap-0.5 font-bold ${
                  !busy && timerPct <= 25 ? 'animate-pulse' : ''
                }`}
                style={{ color: timerColor }}
                title={`Enemy attacks after ${turnLimitSec}s idle`}
              >
                <Timer className="w-3 h-3" />
                {busy ? '…' : `${Math.ceil(timeLeftSec)}s`}
              </span>
              <span className="text-[#9e97b3]">T{turnNum}</span>
            </div>
          </div>
          {/* Thin Enemy-Turn Idle Countdown Bar */}
          <div className="h-[3px] w-full rounded-full bg-[#07060b] overflow-hidden">
            <div
              className="h-full transition-[width] duration-100 ease-linear"
              style={{ width: `${busy ? 0 : timerPct}%`, backgroundColor: timerColor }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 flex-1 min-h-0 pt-1 overflow-hidden">
          {/* Hero Card */}
          <div className="min-w-0 flex flex-col justify-between overflow-hidden">
            <div className="h-[16px] flex items-center justify-between gap-1 text-xs">
              <span className="font-semibold text-[#f1eadc] truncate leading-none">{hero.name}</span>
              <span
                className={`text-[10px] font-mono shrink-0 leading-none ${CLASS_INFO[hero.heroClass].colorClass}`}
              >
                Lv.{hero.level}
              </span>
            </div>
            <div className="h-2.5 rounded-sm bg-[#07060b] border border-[#2c2742] overflow-hidden relative shrink-0">
              <div
                className="h-full bg-[#42c97a] transition-[width] duration-200"
                style={{ width: `${Math.max(0, (heroHp / Math.max(1, derived.maxHp)) * 100)}%` }}
              />
              {heroShield > 0 && (
                <div
                  className="absolute inset-y-0 left-0 bg-[#3ec6ff]/55 border-r border-[#3ec6ff]"
                  style={{
                    width: `${Math.min(100, (heroShield / Math.max(1, derived.maxHp)) * 100)}%`,
                  }}
                />
              )}
            </div>
            <div className="h-[13px] flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums text-[#9e97b3] overflow-hidden">
              <span className="truncate leading-none">
                {heroHp}/{derived.maxHp}
                {heroShield > 0 ? `+${heroShield}` : ''}
              </span>
              <span className="text-[#3ec6ff] shrink-0 leading-none">{charge}/10⚡</span>
            </div>
            <div className="h-1 rounded-sm bg-[#07060b] overflow-hidden shrink-0">
              <div
                className="h-full bg-[#3ec6ff] transition-[width] duration-200"
                style={{ width: `${(charge / 10) * 100}%` }}
              />
            </div>
            {renderStatusIcons(heroStatus)}
          </div>

          {/* Enemy Card */}
          <div className="min-w-0 flex flex-col justify-between overflow-hidden">
            <div className="h-[16px] flex items-center justify-between gap-1 text-xs">
              <span className="font-semibold text-[#ffd5d9] truncate leading-none">
                {monster.name}
              </span>
              <span className="text-[10px] font-mono text-[#9e97b3] shrink-0 leading-none">
                Lv.{monster.level}
              </span>
            </div>
            <div className="h-2.5 rounded-sm bg-[#07060b] border border-[#2c2742] overflow-hidden relative shrink-0">
              <div
                className="h-full bg-[#e04858] transition-[width] duration-200"
                style={{ width: `${Math.max(0, (enemyHp / Math.max(1, monster.maxHp)) * 100)}%` }}
              />
              {enemyShield > 0 && (
                <div
                  className="absolute inset-y-0 left-0 bg-[#c76bff]/55 border-r border-[#c76bff]"
                  style={{
                    width: `${Math.min(100, (enemyShield / Math.max(1, monster.maxHp)) * 100)}%`,
                  }}
                />
              )}
            </div>
            <div className="h-[13px] flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums overflow-hidden">
              <span className="text-[#9e97b3] truncate leading-none">
                {enemyHp}/{monster.maxHp}
                {enemyShield > 0 ? `+${enemyShield}` : ''}
              </span>
              <span className={`font-semibold shrink-0 leading-none ${enemyElInfo.textClass}`}>
                {enemyElInfo.short}·
                {monster.kind === 'physical' ? 'PHY' : monster.kind === 'elemental' ? 'ELM' : 'HYB'}
              </span>
            </div>
            <div className="h-[12px] text-[9px] text-[#9e97b3] truncate leading-none flex items-center">
              <span className="truncate">
                {monster.passive.name}
                {enemyElInfo.weakAgainst
                  ? ` · Weak ${ELEMENT_INFO[enemyElInfo.weakAgainst].short}`
                  : ''}
              </span>
            </div>
            {renderStatusIcons(enemyStatus)}
          </div>
        </div>
      </div>

      {/* Center Animated 32x32 Combat Stage (dynamic flex fills exact remaining viewport) */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full block pixelated" />

        {/* Subtle weapon / extra-attack readout pinned inside stage */}
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none text-[10px] font-mono text-[#f1eadc]/80">
          <span className="bg-[#0b0a10]/65 px-2 py-0.5 rounded-sm truncate max-w-[68%]">
            {hero.weapon?.elements.length
              ? `${hero.weapon.elementMode === 'amplify' ? 'Amp' : 'Imbue'} ${hero.weapon.elements
                  .map((e) => ELEMENT_INFO[e].short)
                  .join('/')} +${hero.weapon.elemBonusPct}%`
              : 'Neutral Armament'}
          </span>
          <span className="bg-[#0b0a10]/65 px-2 py-0.5 rounded-sm text-[#ffd452] shrink-0">
            EX {Math.round(derived.extraAttackChance)}%
          </span>
        </div>
      </div>

      {/* Fixed-Height Single-Line Log Strip (history expands as overlay above — zero resizing!) */}
      <div className="relative shrink-0 h-[28px] bg-[#0d0b16] border-y border-[#2d2745]">
        {logExpanded && (
          <div className="absolute bottom-full left-0 right-0 z-20 max-h-36 overflow-y-auto px-3 py-2 space-y-1 bg-[#0d0b16]/96 border-t border-[#433a63] backdrop-blur-xs shadow-2xl text-[11px] text-[#c7c0d6]">
            {logs.map((line, i) => (
              <div
                key={i}
                className={`leading-snug ${i === 0 ? 'text-[#f1eadc] font-medium' : 'text-[#9e97b3]'}`}
              >
                {line}
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setLogExpanded((v) => !v)}
          className="w-full h-full px-3 flex items-center justify-between gap-2 text-left text-[11px] text-[#e2dbcc]"
        >
          <span className="truncate">{logs[0] || 'Choose your action.'}</span>
          {logExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#9e97b3] shrink-0" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#9e97b3] shrink-0" />
          )}
        </button>
      </div>

      {/* Fixed-Height Compact Bottom Action Deck (never resizes on text overflow) */}
      <div className="h-[208px] shrink-0 bg-[#12101d] px-2.5 pt-2 pb-2 flex flex-col gap-1.5 overflow-hidden">
        <div className="h-[38px] shrink-0 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setTab('normal');
            }}
            className={`h-full rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              tab === 'normal'
                ? 'border-[#d4a64a] bg-[#362811] text-[#ffd452]'
                : 'border-[#342e4d] bg-[#191626] text-[#9e97b3]'
            }`}
          >
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Skills</span>
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setTab('charged');
            }}
            className={`h-full rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              tab === 'charged'
                ? 'border-[#3ec6ff] bg-[#103042] text-[#8de8ff]'
                : 'border-[#342e4d] bg-[#191626] text-[#9e97b3]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Charged</span>
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setTab('heal');
            }}
            className={`h-full rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              tab === 'heal'
                ? 'border-[#42c97a] bg-[#123623] text-[#7bf0a7]'
                : 'border-[#342e4d] bg-[#191626] text-[#9e97b3]'
            }`}
          >
            <Heart className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{totalPotions > 0 ? `Heal ${totalPotions}` : 'Heal'}</span>
          </button>
          <button
            type="button"
            disabled={!canFlee || busy}
            onClick={handleFlee}
            className="h-full rounded-lg border border-[#592630] bg-[#261116] text-[11px] font-semibold text-[#ffb3bc] flex items-center justify-center gap-1 disabled:opacity-35"
          >
            <Flag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Flee</span>
          </button>
        </div>

        {/* Scrollable Uniform Fixed-Height Skill Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 select-none">
          {tab === 'normal' && (
            <div className="grid grid-cols-2 gap-1.5">
              {normalSkills.map((sk) => {
                const { attackEl } = pickBestHeroElement(sk);
                const rx = getElementalReaction(attackEl, monster.element);
                const elInfo = ELEMENT_INFO[attackEl];
                return (
                  <button
                    key={sk.id}
                    type="button"
                    disabled={busy}
                    onPointerDown={startSkillPress(sk)}
                    onPointerMove={moveSkillPress}
                    onPointerUp={clearLongPress}
                    onPointerLeave={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      clearLongPress();
                      AudioFX.click();
                      setInspectedSkill(sk);
                    }}
                    onClick={() => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      handleUseSkill(sk);
                    }}
                    style={{
                      borderColor: `${elInfo.hex}55`,
                      borderLeftColor: elInfo.hex,
                    }}
                    className="h-[46px] text-left rounded-lg border border-l-[3px] bg-[#1a1728] active:brightness-125 px-2.5 flex items-center gap-2 transition-all disabled:opacity-45 overflow-hidden"
                  >
                    {renderSkillIcon(sk, elInfo.hex)}
                    <span className={`text-[12px] font-bold truncate flex-1 ${elInfo.textClass}`}>
                      {sk.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 font-mono">
                      {(sk.rank || 1) > 1 && (
                        <span className="text-[9px] text-[#ffd452] font-bold">+{sk.rank}</span>
                      )}
                      {rx.label && (
                        <span
                          className="text-[9px] font-extrabold leading-none"
                          style={{ color: rx.color }}
                          aria-label={rx.mult > 1 ? 'Strong element' : 'Resisted element'}
                        >
                          {rx.mult > 1 ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'charged' && (
            <div className="grid grid-cols-2 gap-1.5">
              {chargedSkills.map((sk) => {
                const effCost = Math.max(1, (sk.cost || 5) - derived.chargeDiscount);
                const ready = charge >= effCost;
                const { attackEl } = pickBestHeroElement(sk);
                const rx = getElementalReaction(attackEl, monster.element);
                const elInfo = ELEMENT_INFO[attackEl];
                return (
                  <button
                    key={sk.id}
                    type="button"
                    aria-disabled={busy || !ready}
                    onPointerDown={startSkillPress(sk)}
                    onPointerMove={moveSkillPress}
                    onPointerUp={clearLongPress}
                    onPointerLeave={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      clearLongPress();
                      AudioFX.click();
                      setInspectedSkill(sk);
                    }}
                    onClick={() => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      if (busy || !ready) {
                        if (!busy) AudioFX.hit(false);
                        return;
                      }
                      handleUseSkill(sk);
                    }}
                    style={{
                      borderColor: ready ? `${elInfo.hex}b5` : '#2c2742',
                      borderLeftColor: elInfo.hex,
                    }}
                    className={`h-[46px] text-left rounded-lg border border-l-[3px] px-2.5 flex items-center gap-2 transition-all overflow-hidden ${
                      ready && !busy
                        ? 'bg-[#102838] active:brightness-125'
                        : 'bg-[#14111f] opacity-45'
                    }`}
                  >
                    {renderSkillIcon(sk, elInfo.hex)}
                    <span className={`text-[12px] font-bold truncate flex-1 ${elInfo.textClass}`}>
                      {sk.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 font-mono">
                      {rx.label && (
                        <span
                          className="text-[9px] font-extrabold leading-none"
                          style={{ color: rx.color }}
                        >
                          {rx.mult > 1 ? '▲' : '▼'}
                        </span>
                      )}
                      <span className="text-[10px] font-bold text-[#3ec6ff]">{effCost}⚡</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'heal' && (
            <div className="space-y-1.5">
              {healingItems.length === 0 ? (
                <p className="text-xs text-[#9e97b3] text-center py-6">
                  No healing potions in your bag.
                </p>
              ) : (
                healingItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleUsePotion(it)}
                    className="w-full h-[46px] flex items-center justify-between gap-2.5 rounded-lg border border-[#2f8a52] bg-[#12291c] px-2.5 text-left disabled:opacity-45"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ItemIcon item={it} size={28} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#7bf0a7] truncate leading-tight">
                          {it.name} ×{it.qty}
                        </div>
                        <div className="text-[10px] font-mono text-[#9e97b3] leading-tight">
                          +{it.heal} HP
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#d6ffe4] shrink-0">Use</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Quiet fixed-height micro hint */}
        <div className="h-[12px] shrink-0 flex items-center justify-between text-[9px] text-[#7a7391] px-0.5">
          <span>{tab === 'heal' ? 'Tap potion to restore HP' : 'Hold skill to view details'}</span>
          <span className="font-mono tabular-nums">Idle limit {turnLimitSec}s</span>
        </div>
      </div>

      {/* Long-Press Skill Detail Modal */}
      <ModalSheet
        open={inspectedSkill !== null}
        title={inspectedSkill?.name || ''}
        subtitle={
          inspectedSkill && inspectedMeta
            ? `${inspectedSkill.type === 'charged' ? 'Charged' : 'Active'} · Lv.${inspectedSkill.rank || 1} · ${ELEMENT_INFO[inspectedMeta.attackEl].label}`
            : undefined
        }
        size="narrow"
        onClose={() => setInspectedSkill(null)}
        footer={
          inspectedSkill && (
            <>
              <button
                type="button"
                onClick={() => setInspectedSkill(null)}
                className="min-h-[42px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
              >
                Close
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  (inspectedSkill.type === 'charged' &&
                    charge < Math.max(1, (inspectedSkill.cost || 5) - derived.chargeDiscount))
                }
                onClick={() => {
                  const sk = inspectedSkill;
                  setInspectedSkill(null);
                  handleUseSkill(sk);
                }}
                className="min-h-[42px] px-5 rounded-lg border border-[#d4a64a] bg-[#523b16] text-xs font-semibold text-[#fff3d1] disabled:opacity-40"
              >
                Use Skill
              </button>
            </>
          )
        }
      >
        {inspectedSkill && inspectedMeta && inspectedRx && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[#100e1a] border border-[#342e4d]">
              <div
                className="w-10 h-10 rounded-lg bg-[#191529] border flex items-center justify-center shrink-0"
                style={{ borderColor: ELEMENT_INFO[inspectedMeta.attackEl].hex }}
              >
                {renderSkillIcon(inspectedSkill, ELEMENT_INFO[inspectedMeta.attackEl].hex)}
              </div>
              <p className="text-xs text-[#e8e1d1] leading-relaxed">{inspectedSkill.desc}</p>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 p-3 rounded-xl bg-[#0e0c18] border border-[#2d2745] text-xs font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#9e97b3] font-sans">Power</span>
                <span className="text-[#f1eadc] font-bold">
                  {Math.round(inspectedSkill.mult * 100)}%
                  {inspectedSkill.hits && inspectedSkill.hits > 1 ? ` ×${inspectedSkill.hits}` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9e97b3] font-sans">Type</span>
                <span className="text-[#f1eadc] capitalize">{inspectedSkill.damageType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9e97b3] font-sans">Accuracy</span>
                <span className="text-[#f1eadc]">{inspectedSkill.acc}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9e97b3] font-sans">Element</span>
                <span className={ELEMENT_INFO[inspectedMeta.attackEl].textClass}>
                  {ELEMENT_INFO[inspectedMeta.attackEl].label}
                </span>
              </div>
              {inspectedSkill.type === 'charged' && (
                <div className="flex justify-between">
                  <span className="text-[#9e97b3] font-sans">Cost</span>
                  <span className="text-[#3ec6ff]">
                    {Math.max(1, (inspectedSkill.cost || 5) - derived.chargeDiscount)}⚡
                  </span>
                </div>
              )}
              {inspectedSkill.critBonus ? (
                <div className="flex justify-between">
                  <span className="text-[#9e97b3] font-sans">Crit Bonus</span>
                  <span className="text-[#ffd452]">+{inspectedSkill.critBonus}%</span>
                </div>
              ) : null}
              <div className="flex justify-between col-span-2 pt-1 border-t border-[#26213b]">
                <span className="text-[#9e97b3] font-sans">vs {monster.name}</span>
                <span
                  className="font-bold"
                  style={{ color: inspectedRx.label ? inspectedRx.color : '#cfc8dc' }}
                >
                  {inspectedRx.label
                    ? `${inspectedRx.label} (${inspectedRx.mult}×)`
                    : 'Normal (1.0×)'}
                </span>
              </div>
              {(inspectedMeta.ampMult > 1 || inspectedMeta.imbueApplied) && (
                <div className="flex justify-between col-span-2 text-[11px] text-[#8de8ff]">
                  <span className="font-sans">Weapon Synergy</span>
                  <span>
                    {inspectedMeta.ampMult > 1
                      ? `Amplify ×${inspectedMeta.ampMult.toFixed(2)}`
                      : `Imbued +${hero.weapon?.elemBonusPct || 0}%`}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalSheet>
    </div>
  );
};
