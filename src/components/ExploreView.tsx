import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Backpack,
  BookOpen,
  Coins,
  Crosshair,
  Flame,
  Gem,
  Heart,
  Home,
  Lock,
  Map as MapIcon,
  Skull,
  Sparkles,
  Unlock,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import { AudioFX } from '../game/audio';
import { CLASS_INFO, ELEMENT_INFO, getElementalReaction } from '../game/data';
import {
  findTilePath,
  getMonsterAmbushRange,
  hasLineOfSight,
  isWithinCircularRange,
  renderDungeonCanvas,
  TILE_SIZE,
  type MapProjectile,
} from '../game/dungeonCore';
import {
  computeHeroDerived,
  generateFloorBuffs,
  generateStoreOrLootItem,
  pick,
} from '../game/engine';
import type {
  DungeonRuntime,
  FloorBuff,
  FloorLoot,
  GameItem,
  Hero,
  Interactible,
  Monster,
} from '../game/types';
import { BagView } from './HubViews';
import { ModalSheet } from './ModalSheet';
import { HeroSkillsModal } from './Modals';

interface ExploreViewProps {
  runtime: DungeonRuntime;
  hero: Hero;
  inventory: GameItem[];
  elementalCores: number;
  difficulty: number;
  logMessage: string;
  dpadLeftHanded: boolean;
  onLogChange: (msg: string) => void;
  onSelectFloorBuff: (buff: FloorBuff) => void;
  onHealHero: (amount: number) => void;
  onDamageHero: (amount: number) => void;
  onGrantGold: (amount: number) => void;
  onGrantItem: (item: GameItem) => void;
  onPickupFloorLoot: (loot: FloorLoot) => void;
  onEquipItem: (itemId: string) => void;
  onUseHealingItem: (itemId: string) => void;
  onDropItem: (itemId: string) => void;
  onOpenUpgradeItem: (itemId: string) => void;
  onDescendNextFloor: () => void;
  onEngageCombat: (monster: Monster, ambushMessage?: string) => void;
  onReturnToCamp: () => void;
}

const OBELISK_RUNES = [
  { id: 'Ember', label: 'Ember', icon: Flame, color: 'text-[#ff7b52]' },
  { id: 'Tide', label: 'Tide', icon: Waves, color: 'text-[#4fd6ff]' },
  { id: 'Gale', label: 'Gale', icon: Wind, color: 'text-[#69e88c]' },
  { id: 'Volt', label: 'Volt', icon: Zap, color: 'text-[#ffd452]' },
] as const;

export const ExploreView: React.FC<ExploreViewProps> = ({
  runtime,
  hero,
  inventory,
  elementalCores,
  difficulty,
  logMessage,
  dpadLeftHanded,
  onLogChange,
  onSelectFloorBuff,
  onHealHero,
  onDamageHero,
  onGrantGold,
  onGrantItem,
  onPickupFloorLoot,
  onEquipItem,
  onUseHealingItem,
  onDropItem,
  onOpenUpgradeItem,
  onDescendNextFloor,
  onEngageCombat,
  onReturnToCamp,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef<DungeonRuntime>(runtime);
  runtimeRef.current = runtime;

  const heroRef = useRef<Hero>(hero);
  heroRef.current = hero;

  const keysRef = useRef<Record<string, boolean>>({});
  const heldDirRef = useRef<[number, number] | null>(null);
  const pathQueueRef = useRef<{ x: number; y: number }[]>([]);
  const projectilesRef = useRef<MapProjectile[]>([]);
  const stepCooldownRef = useRef(0);
  const aiTimerRef = useRef(0);

  const [hudTick, setHudTick] = useState(0);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showBag, setShowBag] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  const [confirmCamp, setConfirmCamp] = useState(false);
  const [rangePrompt, setRangePrompt] = useState<{ mob: Monster; dist: number } | null>(null);
  const [obeliskState, setObeliskState] = useState<{
    obj: Interactible;
    answer: string[];
    clicked: string[];
  } | null>(null);
  const [selectedBuffId, setSelectedBuffId] = useState<string | null>(null);
  const [inRangeMob, setInRangeMob] = useState<Monster | null>(null);
  const inRangeIdRef = useRef<string | null>(null);

  const needsBuff = runtime.floorBuff === null;

  const buffChoices = useMemo(
    () => (needsBuff ? generateFloorBuffs(hero.heroClass) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runtime.dungeon.id, runtime.floorIdx, needsBuff, hero.heroClass]
  );

  useEffect(() => {
    setSelectedBuffId(null);
    pathQueueRef.current = [];
    projectilesRef.current = [];
    keysRef.current = {};
    heldDirRef.current = null;
    runtime.player.px = runtime.player.x;
    runtime.player.py = runtime.player.y;
    runtime.player.anim = 'idle';
    runtime.player.moveTimer = 0;
  }, [runtime]);

  const isPaused =
    needsBuff ||
    showBag ||
    showSkills ||
    confirmCamp ||
    rangePrompt !== null ||
    obeliskState !== null ||
    projectilesRef.current.length > 0;

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const engageMonster = useCallback(
    (m: Monster) => {
      const rt = runtimeRef.current;
      if (m.rank === 'boss' && rt.monsters.some((x) => x.rank === 'miniBoss')) {
        onLogChange('Defeat all Mini-Boss guardians before challenging the Floor Boss.');
        return;
      }
      keysRef.current = {};
      heldDirRef.current = null;
      pathQueueRef.current = [];
      onEngageCombat(m);
    },
    [onEngageCombat, onLogChange]
  );

  const launchAmbush = useCallback(
    (mob: Monster) => {
      const rt = runtimeRef.current;
      const h = heroRef.current;
      if (mob.rank === 'boss' && rt.monsters.some((x) => x.rank === 'miniBoss')) {
        onLogChange('Defeat all Mini-Boss guardians before challenging the Floor Boss.');
        return;
      }
      const wEl = h.weapon?.elements?.[0] || 'neutral';
      AudioFX.attack(h.heroClass, h.weapon?.weaponType || '');
      rt.player.facingLeft = (mob.x ?? 0) < rt.player.x;
      pathQueueRef.current = [];
      keysRef.current = {};
      heldDirRef.current = null;
      projectilesRef.current.push({
        x: rt.player.px,
        y: rt.player.py,
        tx: mob.px ?? mob.x ?? rt.player.px,
        ty: mob.py ?? mob.y ?? rt.player.py,
        p: 0,
        color: wEl !== 'neutral' ? ELEMENT_INFO[wEl].hex : h.heroClass === 'ranged' ? '#9cff85' : '#6ed4ff',
        onHit: () => {
          const d = computeHeroDerived(heroRef.current, rt.floorBuff);
          const rx = getElementalReaction(wEl, mob.element);
          const dmg =
            h.heroClass === 'magic'
              ? Math.max(4, Math.round(d.elemAtk * 0.9 * rx.mult - mob.elemDef * 0.35))
              : Math.max(
                  4,
                  Math.round(
                    d.physAtk * 0.85 -
                      mob.physDef * 0.35 +
                      (wEl !== 'neutral' ? Math.max(0, d.elemAtk * 0.35 * rx.mult - mob.elemDef * 0.2) : 0)
                  )
                );
          mob.hp = Math.max(1, mob.hp - dmg);
          rt.charge = Math.min(10, rt.charge + 2);
          const rxTag = rx.label ? ` [${rx.label}]` : '';
          onEngageCombat(
            mob,
            `Long-Range Ambush hit ${mob.name} for ${dmg} dmg${rxTag} (+2 Charge).`
          );
        },
      });
    },
    [onEngageCombat, onLogChange]
  );

  const launchMonsterAmbush = useCallback(
    (mob: Monster) => {
      const rt = runtimeRef.current;
      for (const m of rt.monsters) m.ambushCharge = 0;
      mob.facingLeft = rt.player.x < (mob.x ?? 0);
      mob.anim = 'cast';
      pathQueueRef.current = [];
      keysRef.current = {};
      heldDirRef.current = null;
      AudioFX.attack(mob.kind === 'elemental' ? 'magic' : 'ranged', '');
      const color = mob.element !== 'neutral' ? ELEMENT_INFO[mob.element].hex : '#ff6b7a';
      projectilesRef.current.push({
        x: mob.px ?? mob.x ?? rt.player.px,
        y: mob.py ?? mob.y ?? rt.player.py,
        tx: rt.player.px,
        ty: rt.player.py,
        p: 0,
        color,
        onHit: () => {
          const curHero = heroRef.current;
          const d = computeHeroDerived(curHero, rt.floorBuff);
          const heroDefEl = curHero.weapon?.elements?.[0] || 'neutral';
          const rx = getElementalReaction(mob.element, heroDefEl);
          const raw =
            mob.kind === 'elemental'
              ? Math.max(3, mob.elemAtk * 0.58 * rx.mult - d.elemDef * 0.45)
              : Math.max(2, mob.physAtk * 0.34 - d.physDef * 0.3) +
                Math.max(1, mob.elemAtk * 0.36 * rx.mult - d.elemDef * 0.3);
          const capped = Math.min(
            Math.max(0, curHero.hp - 1),
            Math.max(3, Math.round(raw * (1 - d.dmgRed)))
          );
          if (capped > 0) onDamageHero(capped);
          AudioFX.hit(false);
          const rxTag = rx.label ? ` [${rx.label}]` : '';
          onEngageCombat(
            mob,
            `Ambush! ${mob.name} struck you from range for ${capped} dmg${rxTag}!`
          );
        },
      });
    },
    [onDamageHero, onEngageCombat]
  );

  const checkInteractibleAt = useCallback(
    (x: number, y: number) => {
      const rt = runtimeRef.current;
      const h = heroRef.current;

      // Pick up any dropped floor loots on this tile
      if (rt.floorLoots && rt.floorLoots.length > 0) {
        const here = rt.floorLoots.filter((l) => l.x === x && l.y === y);
        if (here.length > 0) {
          rt.floorLoots = rt.floorLoots.filter((l) => !(l.x === x && l.y === y));
          AudioFX.loot();
          const parts: string[] = [];
          for (const drop of here) {
            onPickupFloorLoot(drop);
            if (drop.gold > 0) parts.push(`+${drop.gold}g`);
            if (drop.cores > 0) parts.push(`+${drop.cores} Core${drop.cores > 1 ? 's' : ''}`);
            for (const it of drop.items) parts.push(it.name);
          }
          onLogChange(`Picked up: ${parts.join(', ')}.`);
          setHudTick((t) => t + 1);
        }
      }

      const obj = rt.interactibles.find((o) => o.x === x && o.y === y);
      if (!obj) return;
      const d = computeHeroDerived(h, rt.floorBuff);

      if (obj.kind === 'plate' && !obj.active) {
        obj.active = true;
        AudioFX.loot();
        const left = rt.interactibles.filter((o) => o.kind === 'plate' && !o.active).length;
        if (left === 0) {
          rt.gateLocked = false;
          AudioFX.levelUp();
          onLogChange('All Rune Plates lit! Sanctum Gate is open.');
        } else {
          onLogChange(`Rune Plate lit! ${left} remaining.`);
        }
        setHudTick((t) => t + 1);
      } else if (obj.kind === 'obelisk' && !obj.solved) {
        pathQueueRef.current = [];
        heldDirRef.current = null;
        keysRef.current = {};
        const answer = [...OBELISK_RUNES]
          .sort(() => Math.random() - 0.5)
          .slice(0, 3)
          .map((r) => r.id);
        setObeliskState({ obj, answer, clicked: [] });
      } else if (obj.kind === 'shrine' && !obj.used) {
        obj.used = true;
        AudioFX.heal();
        const hl = Math.round(d.maxHp * 0.35);
        onHealHero(hl);
        onLogChange(`Healing Shrine restored +${hl} HP.`);
        setHudTick((t) => t + 1);
      } else if (obj.kind === 'chest' && !obj.used) {
        obj.used = true;
        AudioFX.loot();
        const item = generateStoreOrLootItem(
          rt.floorIdx + 1,
          h.level,
          h.heroClass,
          h.stats.luk,
          h.isLuckChosen,
          Math.random() < 0.48,
          difficulty
        );
        const bonusGold = 20 + (rt.floorIdx + 1) * 15;
        onGrantItem(item);
        onGrantGold(bonusGold);
        onLogChange(`Chest opened: ${item.name} & +${bonusGold}g.`);
        setHudTick((t) => t + 1);
      }
    },
    [difficulty, onGrantGold, onGrantItem, onHealHero, onLogChange, onPickupFloorLoot]
  );

  const tryMove = useCallback(
    (dx: number, dy: number) => {
      if (isPausedRef.current || (dx === 0 && dy === 0)) return;
      const rt = runtimeRef.current;
      const nx = rt.player.x + dx;
      const ny = rt.player.y + dy;
      if (dx < 0) rt.player.facingLeft = true;
      if (dx > 0) rt.player.facingLeft = false;

      if (nx < 0 || ny < 0 || nx >= rt.w || ny >= rt.h || rt.map[ny][nx] !== 0) {
        pathQueueRef.current = [];
        return;
      }
      if (rt.gateLocked && nx === rt.gateTile.x && ny === rt.gateTile.y) {
        pathQueueRef.current = [];
        onLogChange('Sanctum Gate is sealed. Activate Rune Plates or solve the Obelisk.');
        return;
      }
      const hit = rt.monsters.find((m) => m.x === nx && m.y === ny);
      if (hit) {
        pathQueueRef.current = [];
        engageMonster(hit);
        return;
      }

      rt.player.x = nx;
      rt.player.y = ny;
      rt.player.moveTimer = 0.14;
      AudioFX.step();
      checkInteractibleAt(nx, ny);

      if (nx === rt.exitTile.x && ny === rt.exitTile.y) {
        const guards = rt.monsters.filter(
          (m) => m.rank === 'miniBoss' || m.rank === 'boss'
        ).length;
        if (guards > 0) {
          onLogChange(`Stairs sealed! Defeat ${guards} Mini-Boss/Boss guardian(s) first.`);
        } else if (rt.floorIdx < rt.dungeon.floors - 1) {
          AudioFX.levelUp();
          onDescendNextFloor();
        }
      }
    },
    [checkInteractibleAt, engageMonster, onDescendNextFloor, onLogChange]
  );

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysRef.current = {};
      heldDirRef.current = null;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let prev = performance.now();

    const stepMonsters = () => {
      const rt = runtimeRef.current;
      if (isPausedRef.current) return;
      const dirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0, 0],
      ];
      const occ = new Set(rt.monsters.map((m) => `${m.x},${m.y}`));
      for (const m of rt.monsters) {
        if (m.rank !== 'mob' || Math.random() < 0.35) continue;
        const [dx, dy] = pick(dirs);
        if (dx === 0 && dy === 0) continue;
        const mx = m.x ?? 0;
        const my = m.y ?? 0;
        const nx = mx + dx;
        const ny = my + dy;
        if (
          rt.map[ny]?.[nx] !== 0 ||
          (rt.gateLocked && nx === rt.gateTile.x && ny === rt.gateTile.y)
        ) {
          continue;
        }
        if (nx === rt.player.x && ny === rt.player.y) {
          engageMonster(m);
          return;
        }
        const key = `${nx},${ny}`;
        if (!occ.has(key)) {
          occ.delete(`${mx},${my}`);
          m.x = nx;
          m.y = ny;
          occ.add(key);
          if (dx < 0) m.facingLeft = true;
          if (dx > 0) m.facingLeft = false;
          m.walkTimer = 0.22;
        }
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      const rt = runtimeRef.current;
      const h = heroRef.current;

      const lerp = Math.min(1, 14 * dt);
      rt.player.px += (rt.player.x - rt.player.px) * lerp;
      rt.player.py += (rt.player.y - rt.player.py) * lerp;
      if (rt.player.moveTimer > 0) {
        rt.player.moveTimer -= dt;
        rt.player.anim = 'walk';
      } else {
        rt.player.anim = 'idle';
      }

      for (const m of rt.monsters) {
        const tx = m.x ?? 0;
        const ty = m.y ?? 0;
        m.px = (m.px ?? tx) + (tx - (m.px ?? tx)) * lerp;
        m.py = (m.py ?? ty) + (ty - (m.py ?? ty)) * lerp;
        if ((m.walkTimer || 0) > 0) {
          m.walkTimer = (m.walkTimer || 0) - dt;
          m.anim = 'walk';
        } else {
          m.anim = 'idle';
        }
      }

      const projs = projectilesRef.current;
      for (let i = projs.length - 1; i >= 0; i--) {
        projs[i].p += dt * 4.5;
        if (projs[i].p >= 1) {
          const cb = projs[i].onHit;
          projs.splice(i, 1);
          cb();
        }
      }

      if (!isPausedRef.current && projs.length === 0) {
        stepCooldownRef.current = Math.max(0, stepCooldownRef.current - dt);
        if (stepCooldownRef.current <= 0) {
          let dx = 0;
          let dy = 0;
          const k = keysRef.current;
          if (heldDirRef.current) {
            [dx, dy] = heldDirRef.current;
          } else if (k.ArrowUp || k.KeyW) {
            dy = -1;
          } else if (k.ArrowDown || k.KeyS) {
            dy = 1;
          } else if (k.ArrowLeft || k.KeyA) {
            dx = -1;
          } else if (k.ArrowRight || k.KeyD) {
            dx = 1;
          }

          if (dx !== 0 || dy !== 0) {
            pathQueueRef.current = [];
            tryMove(dx, dy);
            stepCooldownRef.current = 0.13;
          } else if (pathQueueRef.current.length > 0) {
            const next = pathQueueRef.current.shift()!;
            tryMove(next.x - rt.player.x, next.y - rt.player.y);
            stepCooldownRef.current = 0.12;
          }
        }

        aiTimerRef.current += dt;
        if (aiTimerRef.current >= 0.8) {
          aiTimerRef.current = 0;
          stepMonsters();
        }

        // Ranged & magic monster ambush telegraph (respects grace period, LOS, circular range, locked gate)
        rt.ambushGrace = Math.max(0, (rt.ambushGrace ?? 0) - dt);
        const hasMinis = rt.monsters.some((x) => x.rank === 'miniBoss');
        if ((rt.ambushGrace ?? 0) <= 0) {
          for (const m of rt.monsters) {
            const mRange = getMonsterAmbushRange(m);
            if (mRange <= 0) continue;
            if (m.rank === 'boss' && hasMinis) {
              m.ambushCharge = 0;
              continue;
            }
            const mx = m.x ?? 0;
            const my = m.y ?? 0;
            const dist = Math.hypot(mx - rt.player.x, my - rt.player.y);
            const blockedByGate =
              rt.gateLocked &&
              ((rt.player.x < rt.gateTile.x && mx >= rt.gateTile.x) ||
                (rt.player.x >= rt.gateTile.x && mx < rt.gateTile.x));

            if (
              dist > 1.25 &&
              !blockedByGate &&
              isWithinCircularRange(mx, my, rt.player.x, rt.player.y, mRange) &&
              hasLineOfSight(rt.map, mx, my, rt.player.x, rt.player.y)
            ) {
              const rate = m.rank === 'boss' ? 1.05 : m.rank === 'miniBoss' ? 0.92 : 0.8;
              m.ambushCharge = (m.ambushCharge ?? 0) + dt * rate;
              m.facingLeft = rt.player.x < mx;
              if (m.ambushCharge >= 1) {
                launchMonsterAmbush(m);
                break;
              }
            } else if ((m.ambushCharge ?? 0) > 0) {
              m.ambushCharge = Math.max(0, (m.ambushCharge ?? 0) - dt * 1.4);
            }
          }
        } else {
          for (const m of rt.monsters) {
            if ((m.ambushCharge ?? 0) > 0) m.ambushCharge = 0;
          }
        }
      }

      const rng = CLASS_INFO[h.heroClass].range;
      let found: Monster | null = null;
      if (rng > 1 && !isPausedRef.current) {
        let bestDist = Infinity;
        for (const m of rt.monsters) {
          const mx = m.x ?? 0;
          const my = m.y ?? 0;
          if (!isWithinCircularRange(mx, my, rt.player.x, rt.player.y, rng)) continue;
          const d = Math.hypot(mx - rt.player.x, my - rt.player.y);
          if (d < bestDist) {
            bestDist = d;
            found = m;
          }
        }
      }
      const nextId = found?.id || null;
      if (nextId !== inRangeIdRef.current) {
        inRangeIdRef.current = nextId;
        setInRangeMob(found);
      }

      const cv = canvasRef.current;
      if (cv && cv.clientWidth > 0 && cv.clientHeight > 0) {
        if (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight) {
          cv.width = cv.clientWidth;
          cv.height = cv.clientHeight;
        }
        const ctx = cv.getContext('2d');
        if (ctx) {
          renderDungeonCanvas(
            ctx,
            cv.width,
            cv.height,
            rt,
            h,
            pathQueueRef.current,
            projs,
            now / 1000,
            showMinimap,
            132
          );
        }
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engageMonster, launchMonsterAmbush, showMinimap, tryMove]);

  const handleCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPausedRef.current || projectilesRef.current.length > 0) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const rt = runtimeRef.current;
    const camX = Math.floor(rt.player.px * TILE_SIZE - cv.width / 2 + TILE_SIZE / 2);
    const camY = Math.floor(rt.player.py * TILE_SIZE - cv.height / 2 + TILE_SIZE / 2);
    const tx = Math.floor((e.clientX - rect.left + camX) / TILE_SIZE);
    const ty = Math.floor((e.clientY - rect.top + camY) / TILE_SIZE);

    const mob = rt.monsters.find((m) => m.x === tx && m.y === ty);
    if (mob) {
      const rng = CLASS_INFO[hero.heroClass].range;
      const mx = mob.x ?? 0;
      const my = mob.y ?? 0;
      if (rng > 1 && isWithinCircularRange(mx, my, rt.player.x, rt.player.y, rng)) {
        if (mob.rank === 'boss' && rt.monsters.some((x) => x.rank === 'miniBoss')) {
          onLogChange('Defeat all Mini-Boss guardians before challenging the Floor Boss.');
          return;
        }
        const dist = Math.max(1, Math.round(Math.hypot(mx - rt.player.x, my - rt.player.y)));
        pathQueueRef.current = [];
        setRangePrompt({ mob, dist });
        return;
      }
    }

    const path = findTilePath(rt, tx, ty);
    if (path.length > 0) {
      pathQueueRef.current = path;
    } else if (rt.gateLocked && tx === rt.gateTile.x && ty === rt.gateTile.y) {
      onLogChange('Sanctum Gate is sealed. Activate Rune Plates or solve the Obelisk.');
    }
  };

  const startHold = (dx: number, dy: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pathQueueRef.current = [];
    heldDirRef.current = [dx, dy];
    if (stepCooldownRef.current <= 0) {
      tryMove(dx, dy);
      stepCooldownRef.current = 0.16;
    }
  };

  const stopHold = () => {
    heldDirRef.current = null;
  };

  void hudTick;
  const derived = computeHeroDerived(hero, runtime.floorBuff);
  const mobsLeft = runtime.monsters.filter((m) => m.rank === 'mob').length;
  const minisLeft = runtime.monsters.filter((m) => m.rank === 'miniBoss').length;
  const bossLeft = runtime.monsters.filter((m) => m.rank === 'boss').length;
  const platesLeft = runtime.interactibles.filter((o) => o.kind === 'plate' && !o.active).length;
  const obeliskPending = runtime.interactibles.some((o) => o.kind === 'obelisk' && !o.solved);
  const sealLabel = runtime.gateLocked
    ? obeliskPending
      ? 'Obelisk'
      : `${platesLeft} Plate${platesLeft === 1 ? '' : 's'}`
    : 'Open';

  const dpadElement = (
    <div
      className="pointer-events-auto grid grid-cols-3 grid-rows-3 gap-1 shrink-0 select-none"
      style={{ touchAction: 'none' }}
      aria-label="Movement directional pad"
    >
      <div />
      <button
        type="button"
        aria-label="Move up"
        onPointerDown={startHold(0, -1)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
        className="w-12 h-12 rounded-xl bg-[#151320]/88 border border-[#464066] active:border-[#ffd452] active:bg-[#2b2545] flex items-center justify-center text-[#f1eadc] shadow-lg"
      >
        <ArrowUp className="w-5 h-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="Move left"
        onPointerDown={startHold(-1, 0)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
        className="w-12 h-12 rounded-xl bg-[#151320]/88 border border-[#464066] active:border-[#ffd452] active:bg-[#2b2545] flex items-center justify-center text-[#f1eadc] shadow-lg"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <div className="w-12 h-12 rounded-xl bg-[#0e0c17]/60 border border-[#2d2845]/60 flex items-center justify-center">
        <div className="w-2 h-2 rounded-full bg-[#464066]" />
      </div>
      <button
        type="button"
        aria-label="Move right"
        onPointerDown={startHold(1, 0)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
        className="w-12 h-12 rounded-xl bg-[#151320]/88 border border-[#464066] active:border-[#ffd452] active:bg-[#2b2545] flex items-center justify-center text-[#f1eadc] shadow-lg"
      >
        <ArrowRight className="w-5 h-5" />
      </button>
      <div />
      <button
        type="button"
        aria-label="Move down"
        onPointerDown={startHold(0, 1)}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onPointerLeave={stopHold}
        className="w-12 h-12 rounded-xl bg-[#151320]/88 border border-[#464066] active:border-[#ffd452] active:bg-[#2b2545] flex items-center justify-center text-[#f1eadc] shadow-lg"
      >
        <ArrowDown className="w-5 h-5" />
      </button>
      <div />
    </div>
  );

  return (
    <div className="relative w-full h-full bg-[#07060b] overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasTap}
        className="absolute inset-0 w-full h-full block pixelated cursor-crosshair"
        style={{ touchAction: 'none' }}
      />

      {/* Portrait Top Overlay HUD */}
      <div className="absolute top-0 left-0 right-0 z-10 pointer-events-none pt-safe px-2.5 pt-2 space-y-1.5">
        <div className="pointer-events-auto rounded-xl bg-[#12101d]/92 border border-[#d4a64a]/80 backdrop-blur-xs px-3 py-2 shadow-lg space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <strong className="font-display text-[#ffd452] truncate">
              {runtime.dungeon.name} · F{runtime.floorIdx + 1}/{runtime.dungeon.floors}
            </strong>
            <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] shrink-0">
              <span className="text-[#ffd452] flex items-center gap-0.5">
                <Coins className="w-3 h-3" />
                {hero.gold}
              </span>
              <span className="text-[#8de8ff] flex items-center gap-0.5">
                <Gem className="w-3 h-3 text-[#3ec6ff]" />
                {elementalCores}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] font-mono tabular-nums">
                <span className="text-[#59e388] flex items-center gap-0.5">
                  <Heart className="w-2.5 h-2.5" /> HP
                </span>
                <span className="text-[#f1eadc]">
                  {hero.hp}/{derived.maxHp}
                </span>
              </div>
              <div className="h-1.5 rounded-sm bg-[#0a0910] overflow-hidden">
                <div
                  className="h-full bg-[#42c97a]"
                  style={{ width: `${Math.max(0, (hero.hp / Math.max(1, derived.maxHp)) * 100)}%` }}
                />
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] font-mono tabular-nums">
                <span className="text-[#3ec6ff] flex items-center gap-0.5">
                  <Zap className="w-2.5 h-2.5" /> CHG
                </span>
                <span className="text-[#3ec6ff]">{runtime.charge}/10</span>
              </div>
              <div className="h-1.5 rounded-sm bg-[#0a0910] overflow-hidden">
                <div
                  className="h-full bg-[#3ec6ff]"
                  style={{ width: `${(runtime.charge / 10) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#9e97b3]">
            <span className="flex items-center gap-1 truncate">
              <Skull className="w-3 h-3 text-[#ff7685] shrink-0" />
              {mobsLeft}M · {minisLeft}MB{bossLeft ? ` · ${bossLeft}B` : ''}
            </span>
            <span
              className={`flex items-center gap-0.5 shrink-0 ${
                runtime.gateLocked ? 'text-[#ffd452]' : 'text-[#59e388]'
              }`}
            >
              {runtime.gateLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              {sealLabel}
            </span>
            {runtime.floorBuff && (
              <span className="text-[#8de8ff] flex items-center gap-0.5 truncate max-w-[110px]">
                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                {runtime.floorBuff.name}
              </span>
            )}
          </div>
        </div>

        {/* Compact Icon Action Bar */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setShowBag(true);
            }}
            aria-label="Open Bag"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#151320]/92 border border-[#464066] text-[11px] font-medium text-[#f1eadc] flex items-center gap-1 shadow-lg"
          >
            <Backpack className="w-3.5 h-3.5 text-[#ffd452]" />
            Bag
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setShowSkills(true);
            }}
            aria-label="Open Skills"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#151320]/92 border border-[#464066] text-[11px] font-medium text-[#f1eadc] flex items-center gap-1 shadow-lg"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#3ec6ff]" />
            Skills
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setShowMinimap((v) => !v);
            }}
            aria-label="Toggle Minimap"
            className={`min-h-[38px] min-w-[38px] rounded-xl bg-[#151320]/92 border flex items-center justify-center shadow-lg ${
              showMinimap ? 'border-[#d4a64a] text-[#ffd452]' : 'border-[#464066] text-[#9e97b3]'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setConfirmCamp(true);
            }}
            aria-label="Return to Camp"
            className="min-h-[38px] px-2.5 rounded-xl bg-[#2e1217]/92 border border-[#8f3340] text-[11px] font-medium text-[#ffd5d9] flex items-center gap-1 shadow-lg ml-auto"
          >
            <Home className="w-3.5 h-3.5" />
            Camp
          </button>
        </div>
      </div>

      {/* Bottom Controls & Log */}
      <div className="absolute bottom-0 left-0 right-0 z-10 pointer-events-none pb-safe">
        <div
          className={`p-2.5 flex items-end justify-between gap-2.5 ${
            dpadLeftHanded ? 'flex-row-reverse' : 'flex-row'
          }`}
        >
          <div className="flex-1 min-w-0 flex flex-col gap-1.5 items-start">
            {inRangeMob && (
              <button
                type="button"
                onClick={() => launchAmbush(inRangeMob)}
                className="pointer-events-auto min-h-[34px] px-2.5 rounded-lg border border-[#6ec4ff]/45 bg-[#10202e]/82 backdrop-blur-xs text-[#cdeaff] text-[11px] font-medium flex items-center gap-1.5 shadow-md max-w-full hover:border-[#6ec4ff]/80"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#6ec4ff]/85 shrink-0" />
                <span className="truncate">Strike {inRangeMob.name}</span>
              </button>
            )}
            <div className="pointer-events-auto rounded-xl bg-[#12101d]/90 border border-[#3c3659] backdrop-blur-xs px-2.5 py-2 text-[11px] text-[#f1eadc] w-full shadow-lg leading-snug">
              {logMessage}
            </div>
          </div>

          {dpadElement}
        </div>
      </div>

      {/* Floor Buff Draft Modal */}
      <ModalSheet
        open={needsBuff}
        title={`Floor ${runtime.floorIdx + 1}/${runtime.dungeon.floors} Blessing`}
        subtitle={`Choose 1 ${CLASS_INFO[hero.heroClass].name} buff for this floor`}
        locked
        footer={
          <button
            type="button"
            disabled={!selectedBuffId}
            onClick={() => {
              const chosen = buffChoices.find((b) => b.id === selectedBuffId);
              if (!chosen) return;
              AudioFX.heal();
              onSelectFloorBuff(chosen);
              setSelectedBuffId(null);
            }}
            className="w-full min-h-[46px] rounded-lg border border-[#d4a64a] bg-[#523b16] text-sm font-semibold text-[#fff3d1] disabled:opacity-40"
          >
            Activate Blessing
          </button>
        }
      >
        <div className="space-y-2">
          {buffChoices.map((b) => {
            const sel = b.id === selectedBuffId;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  AudioFX.click();
                  setSelectedBuffId(b.id);
                }}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  sel
                    ? 'border-[#ffd452] bg-[#362c16]/80'
                    : 'border-[#342e4d] bg-[#100e1a] hover:border-[#6a5d8a]'
                }`}
              >
                <div className="text-xs font-bold text-[#ffd452]">{b.name}</div>
                <p className="text-[11px] text-[#9e97b3] mt-0.5">{b.desc}</p>
              </button>
            );
          })}
        </div>
      </ModalSheet>

      {/* Long-Range Ambush vs Walk Sheet */}
      <ModalSheet
        open={rangePrompt !== null}
        title={rangePrompt ? `Enemy in Range (${rangePrompt.dist} tiles)` : ''}
        size="narrow"
        onClose={() => setRangePrompt(null)}
        footer={
          rangePrompt && (
            <>
              <button
                type="button"
                onClick={() => {
                  AudioFX.click();
                  const mob = rangePrompt.mob;
                  setRangePrompt(null);
                  pathQueueRef.current = findTilePath(
                    runtimeRef.current,
                    mob.x ?? 0,
                    mob.y ?? 0
                  );
                }}
                className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
              >
                Walk Closer
              </button>
              <button
                type="button"
                onClick={() => {
                  const mob = rangePrompt.mob;
                  setRangePrompt(null);
                  launchAmbush(mob);
                }}
                className="min-h-[44px] px-4 rounded-lg border border-[#3ec6ff] bg-[#13384d] text-xs font-semibold text-[#d9f4ff]"
              >
                Ambush (+2⚡)
              </button>
            </>
          )
        }
      >
        {rangePrompt && (
          <p className="text-xs text-[#f1eadc] leading-relaxed">
            <strong>{rangePrompt.mob.name}</strong> (Lv.{rangePrompt.mob.level} ·{' '}
            <span className={ELEMENT_INFO[rangePrompt.mob.element].textClass}>
              {ELEMENT_INFO[rangePrompt.mob.element].label}
            </span>
            ) is within your {CLASS_INFO[hero.heroClass].range}-tile range. Ambush fires an
            elemental opening strike and grants +2 Charge.
          </p>
        )}
      </ModalSheet>

      {/* Ancient Obelisk Puzzle */}
      <ModalSheet
        open={obeliskState !== null}
        title="Ancient Sanctum Obelisk"
        subtitle="Channel the 3 runes in exact order to unseal the gate"
        size="narrow"
        locked
        footer={
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setObeliskState(null);
            }}
            className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
          >
            Step Back
          </button>
        }
      >
        {obeliskState && (
          <div className="space-y-3">
            <div className="p-3 rounded-lg bg-[#100e1a] border border-[#342e4d] space-y-1">
              <div className="text-[11px] text-[#9e97b3]">Inscription Order</div>
              <div className="text-sm font-semibold text-[#f1eadc] font-mono">
                {obeliskState.answer.join('  →  ')}
              </div>
            </div>
            <div className="text-xs text-[#9e97b3]">
              Channeled:{' '}
              <strong className="text-[#ffd452] font-mono">
                {obeliskState.clicked.length ? obeliskState.clicked.join(' → ') : 'None'}
              </strong>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {OBELISK_RUNES.map((r) => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      AudioFX.click();
                      const expected = obeliskState.answer[obeliskState.clicked.length];
                      if (r.id === expected) {
                        const next = [...obeliskState.clicked, r.id];
                        if (next.length === obeliskState.answer.length) {
                          AudioFX.levelUp();
                          obeliskState.obj.solved = true;
                          runtimeRef.current.gateLocked = false;
                          onGrantGold(35);
                          setObeliskState(null);
                          setHudTick((t) => t + 1);
                          onLogChange('Obelisk solved! Sanctum Gate unlocked (+35g).');
                        } else {
                          setObeliskState({ ...obeliskState, clicked: next });
                        }
                      } else {
                        AudioFX.hit(false);
                        setObeliskState({ ...obeliskState, clicked: [] });
                      }
                    }}
                    className="min-h-[52px] rounded-xl border border-[#3c3659] bg-[#1e1a2e] hover:border-[#d4a64a] flex items-center justify-center gap-2 text-xs font-semibold text-[#f1eadc]"
                  >
                    <Icon className={`w-4 h-4 ${r.color}`} />
                    <span>{r.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </ModalSheet>

      {/* Exploration Bag Modal */}
      <ModalSheet
        open={showBag}
        title="Bag & Elemental Forge"
        size="wide"
        onClose={() => setShowBag(false)}
      >
        <BagView
          hero={hero}
          inventory={inventory}
          elementalCores={elementalCores}
          floorBuff={runtime.floorBuff}
          defaultTab="equipped"
          onEquip={onEquipItem}
          onUseHealing={onUseHealingItem}
          onDrop={onDropItem}
          onUpgradeItem={onOpenUpgradeItem}
        />
      </ModalSheet>

      <HeroSkillsModal
        open={showSkills}
        hero={hero}
        floorBuff={runtime.floorBuff}
        onClose={() => setShowSkills(false)}
      />

      {/* Return to Camp Confirmation */}
      <ModalSheet
        open={confirmCamp}
        title="Return to Camp?"
        subtitle="Full HP recovery · Loot & XP kept locally"
        size="narrow"
        onClose={() => setConfirmCamp(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmCamp(false)}
              className="min-h-[44px] px-4 rounded-lg border border-[#3c3659] bg-[#1e1a2e] text-xs"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmCamp(false);
                onReturnToCamp();
              }}
              className="min-h-[44px] px-4 rounded-lg border border-[#a83c49] bg-[#541d26] text-xs font-semibold text-[#ffd5d9]"
            >
              Return
            </button>
          </>
        }
      >
        <p className="text-xs text-[#9e97b3] leading-relaxed">
          Leaving ends your current floor run in {runtime.dungeon.name}. All gold, XP, cores, and
          loot earned so far remain saved on this device.
        </p>
      </ModalSheet>
    </div>
  );
};
