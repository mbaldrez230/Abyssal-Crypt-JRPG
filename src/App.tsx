import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Backpack,
  Compass,
  Gem,
  Infinity as InfinityIcon,
  Music,
  RotateCcw,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  Store,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import { CombatView } from './components/CombatView';
import { ExploreView } from './components/ExploreView';
import {
  BagView,
  CampView,
  OuroborosTabView,
  RealmsView,
  RosterView,
  StoreView,
} from './components/HubViews';
import { ItemIcon } from './components/ItemIcon';
import { ModalSheet } from './components/ModalSheet';
import {
  ChangelogModal,
  CharacterCreationModal,
  EquipmentUpgradeModal,
  HeroSkillsModal,
  OuroborosRecordModal,
  SettingsModal,
  SkillDraftModal,
  StatDistributionModal,
  StoryModal,
  type SkillMasterySelection,
} from './components/Modals';
import { OuroborosView } from './components/OuroborosView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AudioFX } from './game/audio';
import { DUNGEONS, OUROBOROS_PALACE, RARITY_BY_KEY } from './game/data';
import { createFloorRuntime } from './game/dungeonCore';
import { MusicFX, getHeroHomeTheme } from './game/music';
import {
  addItemToList,
  buildFreshStoreStock,
  buildOuroborosRecord,
  computeHeroDerived,
  createNewGameState,
  createRecruitDuelRival,
  createRecruitedHeroAtLv1,
  generateArmor,
  generateHealingItem,
  generateOuroborosBoss,
  generateWeapon,
  getActiveHero,
  getDungeonUnlockStatus,
  getElementalCoreDropChance,
  getEquipmentUpgradeCost,
  previewUpgradedItem,
  rollOuroborosChest,
  syncHeroGold,
  uid,
  upgradePassive,
  upgradeSkill,
  validateSaveData,
  xpForNextLevel,
} from './game/engine';
import {
  clearLocalState,
  exportSaveToFile,
  loadLocalAsync,
  loadLocalSync,
  saveLocalState,
} from './game/storage';
import type {
  ActiveScreen,
  ArmorItem,
  DungeonDef,
  DungeonRuntime,
  FloorBuff,
  FloorLoot,
  GameItem,
  GameState,
  Hero,
  HubTab,
  LocalPreferences,
  Monster,
  OuroborosRuntime,
  StatBlock,
  ToastMessage,
  WeaponItem,
} from './game/types';
import { useOnlineStatus } from './game/usePWAInstall';

interface VictorySummary {
  monster: Monster;
  xpGained: number;
  goldGained: number;
  coresGained: number;
  levelsGained: number;
  newLevel: number;
  newNormalDrafts: number;
  newChargedDrafts: number;
  drops: GameItem[];
  isBoss: boolean;
  isRecruitDuel: boolean;
  dungeon: DungeonDef;
  newlyClearedDungeon: boolean;
  droppedOnFloor?: boolean;
}

interface StoryQueueItem {
  title: string;
  subtitle?: string;
  body: string;
  highlight?: string;
  actionLabel?: string;
  onContinue: () => void;
}

interface DefeatModalState {
  monsterName: string;
  isRecruitDuel: boolean;
  isOuroboros: boolean;
  ouroborosFloor?: number;
  goldLost: number;
}

/** Apply XP & v3.0 level-up rewards (+3 stat pts; Lv5 charged overrides Lv3 when both trigger) */
function applyHeroXp(
  hero: Hero,
  xpGain: number,
  floorBuff: FloorBuff | null = null
): {
  hero: Hero;
  levelsGained: number;
  newNormalDrafts: number;
  newChargedDrafts: number;
} {
  const h: Hero = { ...hero, xp: hero.xp + xpGain };
  let levelsGained = 0;
  let newNormalDrafts = 0;
  let newChargedDrafts = 0;

  while (h.xp >= h.xpNext) {
    h.xp -= h.xpNext;
    h.level += 1;
    h.totalLevelUps += 1;
    h.unspentPoints += 3; // v3.0: 3 stat points per level-up
    h.xpNext = xpForNextLevel(h.level);
    levelsGained += 1;

    const is5 = h.totalLevelUps % 5 === 0;
    const is3 = h.totalLevelUps % 3 === 0;
    if (is5) {
      // Every 5 level-ups (or when both 3 and 5 trigger) -> Charged Skill Mastery
      h.pendingChargedDrafts += 1;
      newChargedDrafts += 1;
    } else if (is3) {
      // Every 3 level-ups -> Normal Active/Passive Skill Mastery
      h.pendingSkillDrafts += 1;
      newNormalDrafts += 1;
    }
  }

  if (levelsGained > 0) {
    h.hp = computeHeroDerived(h, floorBuff).maxHp;
  }
  return { hero: h, levelsGained, newNormalDrafts, newChargedDrafts };
}

export default function App() {
  const [state, setState] = useState<GameState | null>(() => loadLocalSync());
  const [bootChecked, setBootChecked] = useState(false);
  const [screen, setScreen] = useState<ActiveScreen>('hub');
  const [hubTab, setHubTab] = useState<HubTab>('camp');

  // Active dungeon, Ouroboros & combat state
  const [dungeonRuntime, setDungeonRuntime] = useState<DungeonRuntime | null>(null);
  const [ouroborosRuntime, setOuroborosRuntime] = useState<OuroborosRuntime | null>(null);
  const [exploreLog, setExploreLog] = useState('Tap any tile to walk or use the thumb D-pad.');
  const [activeCombat, setActiveCombat] = useState<{
    monster: Monster;
    dungeon: DungeonDef;
    ambushMessage?: string | null;
    fromOuroboros?: boolean;
  } | null>(null);

  // Modals
  const [showCreateHero, setShowCreateHero] = useState(false);
  const [createCanCancel, setCreateCanCancel] = useState(false);
  const [showStatDist, setShowStatDist] = useState(false);
  const [skillDraftMode, setSkillDraftMode] = useState<'normal' | 'charged' | null>(null);
  const [showSkillsModal, setShowSkillsModal] = useState(false);
  const [upgradeItemId, setUpgradeItemId] = useState<string | null>(null);
  const [showOuroborosRecord, setShowOuroborosRecord] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [victoryModal, setVictoryModal] = useState<VictorySummary | null>(null);
  const [storyPopup, setStoryPopup] = useState<StoryQueueItem | null>(null);
  const [defeatModal, setDefeatModal] = useState<DefeatModalState | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const isOnline = useOnlineStatus();

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'gold') => {
    const id = uid();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  // Attempt soft portrait orientation lock on supported Android browsers/PWAs
  useEffect(() => {
    try {
      const ori = window.screen?.orientation as { lock?: (m: string) => Promise<void> } | undefined;
      ori?.lock?.('portrait')?.catch(() => {});
    } catch {
      // Ignore unsupported desktop browsers
    }
  }, []);

  // Load IndexedDB async on boot to recover fresher save if available
  useEffect(() => {
    let active = true;
    loadLocalAsync().then((loaded) => {
      if (!active) return;
      if (loaded) {
        setState((prev) => {
          if (!prev) return loaded;
          return (loaded.lastSavedAt || 0) > (prev.lastSavedAt || 0) ? loaded : prev;
        });
      }
      setBootChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Open character creation when no local save exists
  useEffect(() => {
    if (bootChecked && !state) {
      setCreateCanCancel(false);
      setShowCreateHero(true);
    }
  }, [bootChecked, state]);

  // Sync audio/music/haptics prefs & auto-save strictly locally
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!state) return;
    AudioFX.enabled = state.prefs?.sfxEnabled ?? true;
    AudioFX.hapticsEnabled = state.prefs?.hapticsEnabled ?? true;
    MusicFX.setConfig(
      state.prefs?.musicEnabled ?? true,
      state.prefs?.musicVolume ?? 0.28
    );
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveLocalState(state).catch(() => {});
    }, 120);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [state]);

  // Unlock offline Web Audio synthesizer on first user gesture (autoplay-safe)
  useEffect(() => {
    const unlock = () => {
      MusicFX.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const hero = state ? getActiveHero(state) : null;

  // Switch theme-appropriate background music based on screen, dungeon, and active character
  useEffect(() => {
    if (screen === 'combat' && activeCombat) {
      MusicFX.setTrack(
        activeCombat.fromOuroboros ? 'ouroboros' : activeCombat.dungeon.theme,
        'combat'
      );
    } else if (screen === 'explore' && dungeonRuntime) {
      MusicFX.setTrack(dungeonRuntime.dungeon.theme, 'dungeon');
    } else if (screen === 'ouroboros') {
      MusicFX.setTrack('ouroboros', 'ouroboros');
    } else {
      MusicFX.setTrack(getHeroHomeTheme(hero?.sprite, hero?.heroClass), 'hub');
    }
  }, [
    screen,
    hero?.sprite,
    hero?.heroClass,
    dungeonRuntime?.dungeon.theme,
    activeCombat?.fromOuroboros,
    activeCombat?.dungeon.theme,
  ]);

  // Resolve the currently inspected item for EquipmentUpgradeModal (equipped or inventory)
  const upgradeTargetItem = useMemo<WeaponItem | ArmorItem | null>(() => {
    if (!state || !hero || !upgradeItemId) return null;
    const eq: (WeaponItem | ArmorItem | null)[] = [
      hero.weapon,
      hero.armorUpper,
      hero.armorBody,
      hero.armorLower,
    ];
    for (const e of eq) {
      if (e && e.id === upgradeItemId) return e;
    }
    const found = state.inventory.find(
      (it): it is WeaponItem | ArmorItem => it.id === upgradeItemId && it.kind !== 'healing'
    );
    return found || null;
  }, [hero, state, upgradeItemId]);

  const handleCreateHero = (name: string, stats: StatBlock) => {
    const fresh = createNewGameState(name, stats);
    setState(fresh);
    setDungeonRuntime(null);
    setOuroborosRuntime(null);
    setActiveCombat(null);
    setScreen('hub');
    setHubTab('camp');
    setShowCreateHero(false);
    saveLocalState(fresh).catch(() => {});
    pushToast(`${name} entered the Crypt!`, 'gold');
  };

  const handleAllocateStats = (add: StatBlock) => {
    const spent = add.str + add.dex + add.int + add.luk;
    if (spent <= 0) return;
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      if (cur.unspentPoints < spent) return prev;
      const beforeMax = computeHeroDerived(cur, dungeonRuntime?.floorBuff || null).maxHp;
      const updated: Hero = {
        ...cur,
        unspentPoints: cur.unspentPoints - spent,
        stats: {
          str: cur.stats.str + add.str,
          dex: cur.stats.dex + add.dex,
          int: cur.stats.int + add.int,
          luk: cur.stats.luk + add.luk,
        },
      };
      const afterMax = computeHeroDerived(updated, dungeonRuntime?.floorBuff || null).maxHp;
      updated.hp = Math.min(afterMax, updated.hp + Math.max(0, afterMax - beforeMax));
      return { ...prev, heroes: { ...prev.heroes, [updated.id]: updated } };
    });
    setShowStatDist(false);
    pushToast(`Allocated +${spent} stat points.`, 'green');
  };

  const handleSkillMasterySelect = (sel: SkillMasterySelection) => {
    const mode = skillDraftMode;
    if (!mode) return;
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const updated: Hero = {
        ...cur,
        skills: cur.skills.map((s) => ({ ...s })),
        extraPassives: cur.extraPassives.map((p) => ({ ...p })),
        pendingSkillDrafts:
          mode === 'normal' ? Math.max(0, cur.pendingSkillDrafts - 1) : cur.pendingSkillDrafts,
        pendingChargedDrafts:
          mode === 'charged' ? Math.max(0, cur.pendingChargedDrafts - 1) : cur.pendingChargedDrafts,
      };

      if (sel.kind === 'addSkill') {
        updated.skills.push(sel.skill);
      } else if (sel.kind === 'addPassive') {
        updated.extraPassives.push(sel.passive);
      } else if (sel.kind === 'upgradeSkill') {
        updated.skills = updated.skills.map((s) =>
          s.id === sel.skillId ? upgradeSkill(s) : s
        );
      } else if (sel.kind === 'upgradePassive') {
        if (sel.isInnate) {
          updated.passive = upgradePassive(updated.passive);
        } else {
          updated.extraPassives = updated.extraPassives.map((p) =>
            p.id === sel.passiveId ? upgradePassive(p) : p
          );
        }
      }

      const maxHp = computeHeroDerived(updated, dungeonRuntime?.floorBuff || null).maxHp;
      updated.hp = Math.min(maxHp, updated.hp);
      return { ...prev, heroes: { ...prev.heroes, [updated.id]: updated } };
    });

    if (sel.kind === 'addSkill') pushToast(`Learned ${sel.skill.name}!`, 'cyan');
    else if (sel.kind === 'addPassive') pushToast(`Learned ${sel.passive.name}!`, 'green');
    else pushToast('Skill upgraded!', 'gold');

    setSkillDraftMode(null);
  };

  const handleEquipItem = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const idx = prev.inventory.findIndex((i) => i.id === itemId);
      if (idx === -1) return prev;
      const item = prev.inventory[idx];
      if (item.kind === 'healing') return prev;
      if (item.kind === 'weapon' && item.classReq !== cur.heroClass) return prev;

      const nextInv = [...prev.inventory];
      nextInv.splice(idx, 1);

      const updated: Hero = { ...cur };
      if (item.kind === 'weapon') {
        if (cur.weapon) nextInv.push(cur.weapon);
        updated.weapon = item;
      } else if (item.slot === 'upper') {
        if (cur.armorUpper) nextInv.push(cur.armorUpper);
        updated.armorUpper = item;
      } else if (item.slot === 'body') {
        if (cur.armorBody) nextInv.push(cur.armorBody);
        updated.armorBody = item;
      } else {
        if (cur.armorLower) nextInv.push(cur.armorLower);
        updated.armorLower = item;
      }

      const maxHp = computeHeroDerived(updated, dungeonRuntime?.floorBuff || null).maxHp;
      updated.hp = Math.min(maxHp, Math.max(1, updated.hp));
      AudioFX.click();
      return {
        ...prev,
        inventory: nextInv,
        heroes: { ...prev.heroes, [updated.id]: updated },
      };
    });
  };

  const handleUpgradeItem = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const checkCost = (it: WeaponItem | ArmorItem) => getEquipmentUpgradeCost(it.level);

      const applyOnHero = (slotKey: 'weapon' | 'armorUpper' | 'armorBody' | 'armorLower') => {
        const target = cur[slotKey];
        if (!target || target.id !== itemId) return null;
        const cost = checkCost(target);
        if (prev.elementalCores < cost) return null;
        const beforeMax = computeHeroDerived(cur, dungeonRuntime?.floorBuff || null).maxHp;
        const upgraded = previewUpgradedItem(target);
        const updated: Hero = { ...cur, [slotKey]: upgraded };
        const afterMax = computeHeroDerived(updated, dungeonRuntime?.floorBuff || null).maxHp;
        updated.hp = Math.min(afterMax, updated.hp + Math.max(0, afterMax - beforeMax));
        return {
          ...prev,
          elementalCores: prev.elementalCores - cost,
          heroes: { ...prev.heroes, [updated.id]: updated },
        };
      };

      const fromEquipped =
        applyOnHero('weapon') ||
        applyOnHero('armorUpper') ||
        applyOnHero('armorBody') ||
        applyOnHero('armorLower');
      if (fromEquipped) return fromEquipped;

      const idx = prev.inventory.findIndex((i) => i.id === itemId && i.kind !== 'healing');
      if (idx === -1) return prev;
      const target = prev.inventory[idx] as WeaponItem | ArmorItem;
      const cost = checkCost(target);
      if (prev.elementalCores < cost) return prev;
      const nextInv = [...prev.inventory];
      nextInv[idx] = previewUpgradedItem(target);
      return {
        ...prev,
        elementalCores: prev.elementalCores - cost,
        inventory: nextInv,
      };
    });
    pushToast('Equipment reinforced with Elemental Cores!', 'cyan');
  };

  const handleUseHealingItem = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const maxHp = computeHeroDerived(cur, dungeonRuntime?.floorBuff || null).maxHp;
      if (cur.hp >= maxHp) return prev;
      const idx = prev.inventory.findIndex((i) => i.id === itemId && i.kind === 'healing');
      if (idx === -1) return prev;
      const it = prev.inventory[idx];
      if (it.kind !== 'healing') return prev;
      const nextInv = [...prev.inventory];
      if (it.qty > 1) nextInv[idx] = { ...it, qty: it.qty - 1 };
      else nextInv.splice(idx, 1);
      AudioFX.heal();
      const updated = { ...cur, hp: Math.min(maxHp, cur.hp + it.heal) };
      return {
        ...prev,
        inventory: nextInv,
        heroes: { ...prev.heroes, [updated.id]: updated },
      };
    });
  };

  const handleConsumeHealingInCombat = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const idx = prev.inventory.findIndex((i) => i.id === itemId && i.kind === 'healing');
      if (idx === -1) return prev;
      const it = prev.inventory[idx];
      if (it.kind !== 'healing') return prev;
      const nextInv = [...prev.inventory];
      if (it.qty > 1) nextInv[idx] = { ...it, qty: it.qty - 1 };
      else nextInv.splice(idx, 1);
      return { ...prev, inventory: nextInv };
    });
  };

  const handleDropItem = (itemId: string) => {
    AudioFX.click();
    setState((prev) => {
      if (!prev) return prev;
      return { ...prev, inventory: prev.inventory.filter((i) => i.id !== itemId) };
    });
  };

  const handleBuyItem = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const idx = prev.storeStock.findIndex((i) => i.id === itemId);
      if (idx === -1) return prev;
      const it = prev.storeStock[idx];
      if (cur.gold < it.price) return prev;
      AudioFX.loot();
      const nextStock = [...prev.storeStock];
      nextStock.splice(idx, 1);
      return {
        ...prev,
        heroes: syncHeroGold(prev.heroes, cur.gold - it.price),
        inventory: addItemToList(prev.inventory, it),
        storeStock: nextStock,
      };
    });
  };

  const handleSellItem = (itemId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const idx = prev.inventory.findIndex((i) => i.id === itemId);
      if (idx === -1) return prev;
      const it = prev.inventory[idx];
      const val = Math.max(4, Math.round(it.price * 0.5));
      const nextInv = [...prev.inventory];
      if (it.kind === 'healing' && it.qty > 1) {
        nextInv[idx] = { ...it, qty: it.qty - 1 };
      } else {
        nextInv.splice(idx, 1);
      }
      AudioFX.loot();
      return {
        ...prev,
        heroes: syncHeroGold(prev.heroes, cur.gold + val),
        inventory: nextInv,
      };
    });
  };

  const handleRefreshStore = () => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      if (cur.gold < 30) return prev;
      AudioFX.click();
      return {
        ...prev,
        heroes: syncHeroGold(prev.heroes, cur.gold - 30),
        storeStock: buildFreshStoreStock(cur, prev.clearedDungeons.length, prev.difficulty),
      };
    });
  };

  // Enter story dungeon (with Story Window before Floor 1)
  const handleEnterDungeon = (dg: DungeonDef) => {
    if (!state || !hero) return;
    const status = getDungeonUnlockStatus(dg, hero.level, state.clearedDungeons);
    if (!status.unlocked) return;

    const launchFloor1 = () => {
      setStoryPopup(null);
      const rt = createFloorRuntime(dg, 0, state.difficulty, 0);
      setDungeonRuntime(rt);
      setExploreLog(`Entered ${dg.name} — Floor 1/${dg.floors}.`);
      setScreen('explore');
    };

    setStoryPopup({
      title: dg.name,
      subtitle: `Req Lv.${dg.reqLevel} · ${dg.floors} Floors · Boss Lv.${dg.reqLevel + 5}`,
      body: dg.storyIn,
      actionLabel: 'Enter Floor 1',
      onContinue: launchFloor1,
    });
  };

  // Descend to next floor (with Story Window if defined for that floor)
  const handleDescendNextFloor = () => {
    if (!state || !dungeonRuntime) return;
    const nextIdx = dungeonRuntime.floorIdx + 1;
    const dg = dungeonRuntime.dungeon;
    const carryCharge = dungeonRuntime.charge;

    const launchNext = () => {
      setStoryPopup(null);
      const nextRt = createFloorRuntime(dg, nextIdx, state.difficulty, carryCharge);
      setDungeonRuntime(nextRt);
      setExploreLog(`Descended to ${dg.name} — Floor ${nextIdx + 1}/${dg.floors}.`);
    };

    const floorStory = dg.storyFloors?.[nextIdx - 1];
    if (floorStory) {
      setStoryPopup({
        title: `${dg.name} — Floor ${nextIdx + 1}`,
        subtitle: nextIdx === dg.floors - 1 ? 'Boss Sanctum Floor' : `Floor ${nextIdx + 1} of ${dg.floors}`,
        body: floorStory,
        actionLabel: `Enter Floor ${nextIdx + 1}`,
        onContinue: launchNext,
      });
    } else {
      launchNext();
    }
  };

  // Enter Dungeon 12: Ouroboros Palace (Lv.25+)
  const handleEnterOuroboros = () => {
    if (!state || !hero || hero.level < OUROBOROS_PALACE.reqLevel) return;
    setStoryPopup({
      title: OUROBOROS_PALACE.name,
      subtitle: `Dungeon 12 · ${OUROBOROS_PALACE.maxFloors}-Floor Boss Gauntlet`,
      body: OUROBOROS_PALACE.storyIn,
      highlight: state.ouroborosRecord
        ? `Current Record: Floor ${state.ouroborosRecord.highestFloor} / 150 (${state.ouroborosRecord.heroName})`
        : 'Defeat Floor 1 to set your first local record.',
      actionLabel: 'Ascend to Floor 1',
      onContinue: () => {
        setStoryPopup(null);
        const { boss } = generateOuroborosBoss(1);
        setOuroborosRuntime({
          currentFloor: 1,
          startedAt: Date.now(),
          charge: 0,
          currentBoss: boss,
          stage: 'ready',
        });
        setScreen('ouroboros');
      },
    });
  };

  // Combat victory handler (supports Story Realms, Recruit Duels, and Ouroboros Palace)
  const handleCombatVictory = (remainingHp: number, remainingCharge: number) => {
    if (!state || !hero || !activeCombat) return;
    const { monster, dungeon, fromOuroboros } = activeCombat;

    // 1) Ouroboros Palace boss victory -> record snapshot + Treasure Chest!
    if (fromOuroboros && ouroborosRuntime) {
      const clearedFloor = ouroborosRuntime.currentFloor;
      const elapsedMs = Date.now() - ouroborosRuntime.startedAt;
      const chest = rollOuroborosChest(hero, clearedFloor);

      setState((prev) => {
        if (!prev) return prev;
        const cur = getActiveHero(prev);
        const xpRes = applyHeroXp({ ...cur, hp: remainingHp }, monster.xp);
        const maxHp = computeHeroDerived(xpRes.hero).maxHp;
        const healedHero: Hero = {
          ...xpRes.hero,
          hp: Math.min(maxHp, xpRes.hero.hp + chest.healedHp),
        };
        let nextInv = prev.inventory;
        for (const it of chest.items) nextInv = addItemToList(nextInv, it);

        const prevRec = prev.ouroborosRecord;
        const isNewBest =
          !prevRec ||
          clearedFloor > prevRec.highestFloor ||
          (clearedFloor === prevRec.highestFloor && elapsedMs < prevRec.totalTimeMs);
        const nextRec = isNewBest
          ? buildOuroborosRecord(healedHero, clearedFloor, elapsedMs)
          : prevRec;

        const nextHeroes = syncHeroGold(
          { ...prev.heroes, [healedHero.id]: healedHero },
          healedHero.gold + monster.gold + chest.gold
        );

        return {
          ...prev,
          heroes: nextHeroes,
          inventory: nextInv,
          elementalCores: prev.elementalCores + chest.cores,
          ouroborosRecord: nextRec,
        };
      });

      AudioFX.levelUp();
      setActiveCombat(null);
      if (clearedFloor >= OUROBOROS_PALACE.maxFloors) {
        setOuroborosRuntime({
          ...ouroborosRuntime,
          charge: remainingCharge,
          stage: 'complete',
          chestRewards: chest,
        });
      } else {
        setOuroborosRuntime({
          ...ouroborosRuntime,
          charge: remainingCharge,
          stage: 'chest',
          chestRewards: chest,
        });
      }
      setScreen('ouroboros');
      return;
    }

    // 2) Normal dungeon / boss / recruit duel victory
    const isBoss = monster.rank === 'boss' && !monster.isRecruitDuel;
    const isMini = monster.rank === 'miniBoss';
    const isRecruitDuel = Boolean(monster.isRecruitDuel && monster.recruitDungeon);
    const fl = (dungeonRuntime?.floorIdx ?? 0) + 1;

    // Roll Elemental Core drop on Boss & Mini-Boss (5% base + LUK, max 20%)
    let coresGained = 0;
    if (isBoss || isMini) {
      const chance = getElementalCoreDropChance(hero.stats.luk, hero.isLuckChosen);
      if (Math.random() * 100 < chance) coresGained = 1;
    }

    const drops: GameItem[] = [];
    if (isBoss) {
      drops.push(
        generateWeapon(fl, hero.level, hero.heroClass, hero.stats.luk, hero.isLuckChosen, 2, null, state.difficulty, dungeon.defaultElement)
      );
      drops.push(
        generateArmor(fl, hero.level, hero.stats.luk, hero.isLuckChosen, 1, state.difficulty)
      );
    } else if (isMini) {
      drops.push(
        Math.random() < 0.5
          ? generateWeapon(fl, hero.level, hero.heroClass, hero.stats.luk, hero.isLuckChosen, 1, null, state.difficulty)
          : generateArmor(fl, hero.level, hero.stats.luk, hero.isLuckChosen, 1, state.difficulty)
      );
    } else if (!isRecruitDuel && Math.random() < 0.42) {
      drops.push(
        Math.random() < 0.55
          ? generateHealingItem(fl, hero.level)
          : Math.random() < 0.45
            ? generateWeapon(fl, hero.level, hero.heroClass, hero.stats.luk, hero.isLuckChosen, 0, null, state.difficulty)
            : generateArmor(fl, hero.level, hero.stats.luk, hero.isLuckChosen, 0, state.difficulty)
      );
    }

    const newlyCleared = isBoss && !state.clearedDungeons.includes(dungeon.id);
    const bonusGold = newlyCleared ? 120 + dungeon.reqLevel * 8 : 0;

    // Ranged & magic classes drop monster loot on the floor unless defeated adjacent.
    // Melee, boss clears, recruit duels, and chests always auto-loot.
    const wasAdjacent = dungeonRuntime
      ? Math.max(
          Math.abs((monster.x ?? 0) - dungeonRuntime.player.x),
          Math.abs((monster.y ?? 0) - dungeonRuntime.player.y)
        ) <= 1
      : true;
    const shouldAutoLoot =
      hero.heroClass === 'melee' || wasAdjacent || isBoss || isRecruitDuel;
    const hasLootToDrop = drops.length > 0 || coresGained > 0 || monster.gold > 0;
    const droppedOnFloor = !shouldAutoLoot && Boolean(dungeonRuntime) && hasLootToDrop;

    const xpPreview = applyHeroXp(
      { ...hero, hp: remainingHp },
      monster.xp,
      dungeonRuntime?.floorBuff || null
    );
    const levelsGained = xpPreview.levelsGained;
    const newLevel = xpPreview.hero.level;
    const newNormalDrafts = xpPreview.newNormalDrafts;
    const newChargedDrafts = xpPreview.newChargedDrafts;

    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const xpRes = applyHeroXp(
        { ...cur, hp: remainingHp },
        monster.xp,
        dungeonRuntime?.floorBuff || null
      );

      let nextInv = prev.inventory;
      if (!droppedOnFloor) {
        for (const d of drops) nextInv = addItemToList(nextInv, d);
      }

      const nextCleared =
        newlyCleared ? [...prev.clearedDungeons, dungeon.id] : prev.clearedDungeons;
      const nextUnlocked =
        isBoss && !prev.unlockedRecruits.includes(dungeon.id)
          ? [...prev.unlockedRecruits, dungeon.id]
          : prev.unlockedRecruits;

      const immediateGold = (droppedOnFloor ? 0 : monster.gold) + bonusGold;
      const totalGold = cur.gold + immediateGold;
      let nextHeroes = { ...prev.heroes, [xpRes.hero.id]: xpRes.hero };
      let nextRecruited = prev.recruitedIds;

      if (isRecruitDuel && monster.recruitDungeon) {
        const rd = monster.recruitDungeon;
        if (!nextRecruited.includes(rd.recruit.id)) {
          const newHero = createRecruitedHeroAtLv1(rd, totalGold);
          nextHeroes = { ...nextHeroes, [newHero.id]: newHero };
          nextRecruited = [...nextRecruited, rd.recruit.id];
        }
      }

      nextHeroes = syncHeroGold(nextHeroes, totalGold);
      return {
        ...prev,
        heroes: nextHeroes,
        inventory: nextInv,
        clearedDungeons: nextCleared,
        unlockedRecruits: nextUnlocked,
        recruitedIds: nextRecruited,
        elementalCores: prev.elementalCores + (droppedOnFloor ? 0 : coresGained),
        storeStock: isBoss
          ? buildFreshStoreStock(xpRes.hero, nextCleared.length, prev.difficulty)
          : prev.storeStock,
      };
    });

    if (dungeonRuntime && !isRecruitDuel) {
      dungeonRuntime.monsters = dungeonRuntime.monsters.filter((m) => m.id !== monster.id);
      for (const m of dungeonRuntime.monsters) m.ambushCharge = 0;
      dungeonRuntime.charge = remainingCharge;
      dungeonRuntime.ambushGrace = 2.0;
      if (droppedOnFloor) {
        dungeonRuntime.floorLoots.push({
          id: uid(),
          x: monster.x ?? dungeonRuntime.player.x,
          y: monster.y ?? dungeonRuntime.player.y,
          items: drops,
          gold: monster.gold,
          cores: coresGained,
        });
      }
    }

    AudioFX.levelUp();
    setActiveCombat(null);
    setVictoryModal({
      monster,
      xpGained: monster.xp,
      goldGained: monster.gold + bonusGold,
      coresGained,
      levelsGained,
      newLevel,
      newNormalDrafts,
      newChargedDrafts,
      drops,
      isBoss,
      isRecruitDuel,
      dungeon,
      newlyClearedDungeon: newlyCleared,
      droppedOnFloor,
    });

    if (isRecruitDuel || isBoss) {
      setScreen('hub');
      if (isRecruitDuel) setHubTab('roster');
      if (isBoss) setDungeonRuntime(null);
    } else {
      setScreen('explore');
      setExploreLog(
        droppedOnFloor
          ? `Defeated ${monster.name} (+${monster.xp} XP). Loot dropped on the floor — walk over it to collect.`
          : `Defeated ${monster.name} (+${monster.xp} XP, +${monster.gold}g).`
      );
    }
  };

  const handleCloseVictory = () => {
    const v = victoryModal;
    setVictoryModal(null);
    if (!v) return;

    if (v.isBoss) {
      // Show Dungeon Victory Story Window
      setState((prev) => {
        if (!prev) return prev;
        const cur = getActiveHero(prev);
        const maxHp = computeHeroDerived(cur).maxHp;
        return { ...prev, heroes: { ...prev.heroes, [cur.id]: { ...cur, hp: maxHp } } };
      });
      setStoryPopup({
        title: `${v.dungeon.name} Cleared!`,
        subtitle: 'Chronicle Complete · Returned to Camp',
        body: v.dungeon.storyOut,
        highlight: v.newlyClearedDungeon
          ? `Champion Unlocked for Duel: ${v.dungeon.recruit.name} · Next realm path opened!`
          : 'Realm re-cleared! Store stock refreshed.',
        actionLabel: 'Return to Realms',
        onContinue: () => {
          setStoryPopup(null);
          setHubTab('realms');
        },
      });
      return;
    }

    // Auto-prompt newly earned skill mastery draft only if still unspent
    const liveHero = state ? getActiveHero(state) : null;
    if (v.newChargedDrafts > 0 && liveHero && liveHero.pendingChargedDrafts > 0) {
      setSkillDraftMode('charged');
    } else if (v.newNormalDrafts > 0 && liveHero && liveHero.pendingSkillDrafts > 0) {
      setSkillDraftMode('normal');
    }
  };

  const handleCombatDefeat = () => {
    if (!state || !hero || !activeCombat) return;
    const { monster, fromOuroboros } = activeCombat;
    const isRecruitDuel = Boolean(monster.isRecruitDuel);
    const goldLost = isRecruitDuel || fromOuroboros ? 0 : Math.floor(hero.gold * 0.15);
    const floorReached = ouroborosRuntime?.currentFloor;

    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const maxHp = computeHeroDerived(cur).maxHp;
      const nextHeroes = syncHeroGold(
        { ...prev.heroes, [cur.id]: { ...cur, hp: maxHp } },
        Math.max(0, cur.gold - goldLost)
      );
      return { ...prev, heroes: nextHeroes };
    });

    setActiveCombat(null);
    setDungeonRuntime(null);
    setOuroborosRuntime(null);
    setScreen('hub');
    setHubTab(fromOuroboros ? 'palace' : 'camp');
    setDefeatModal({
      monsterName: monster.name,
      isRecruitDuel,
      isOuroboros: Boolean(fromOuroboros),
      ouroborosFloor: floorReached,
      goldLost,
    });
  };

  const handleCombatFlee = (remainingHp: number, remainingCharge: number) => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      return { ...prev, heroes: { ...prev.heroes, [cur.id]: { ...cur, hp: remainingHp } } };
    });
    if (dungeonRuntime) {
      dungeonRuntime.charge = remainingCharge;
      dungeonRuntime.ambushGrace = 2.0;
      for (const m of dungeonRuntime.monsters) m.ambushCharge = 0;
    }
    setActiveCombat(null);
    setScreen('explore');
    setExploreLog('Escaped back into the corridor.');
  };

  const handleReturnToCamp = () => {
    setState((prev) => {
      if (!prev) return prev;
      const cur = getActiveHero(prev);
      const maxHp = computeHeroDerived(cur).maxHp;
      return { ...prev, heroes: { ...prev.heroes, [cur.id]: { ...cur, hp: maxHp } } };
    });
    setDungeonRuntime(null);
    setOuroborosRuntime(null);
    setScreen('hub');
    setHubTab('camp');
    pushToast('Rested at Camp · Progress saved locally.', 'green');
  };

  const handleImportSave = (json: string) => {
    try {
      const parsed = validateSaveData(JSON.parse(json));
      if (!parsed) {
        pushToast('Invalid save file format.', 'red');
        return;
      }
      setState(parsed);
      saveLocalState(parsed).catch(() => {});
      setShowSettings(false);
      pushToast('Local save imported successfully!', 'green');
    } catch {
      pushToast('Could not read save JSON.', 'red');
    }
  };

  const handleClearAllData = async () => {
    await clearLocalState();
    setState(null);
    setDungeonRuntime(null);
    setOuroborosRuntime(null);
    setActiveCombat(null);
    setShowSettings(false);
    setCreateCanCancel(false);
    setShowCreateHero(true);
  };

  const updatePrefs = (prefs: LocalPreferences) => {
    setState((prev) => (prev ? { ...prev, prefs } : prev));
  };

  const pendingCampBadge =
    hero &&
    (hero.unspentPoints > 0 || hero.pendingSkillDrafts > 0 || hero.pendingChargedDrafts > 0);

  return (
    <div className="h-[100dvh] w-full bg-[#050409] flex items-center justify-center overflow-hidden">
      {/* Strictly Portrait-Mode Shell */}
      <div className="portrait-shell">
        {/* Mobile Landscape Rotate Prompt */}
        <div className="landscape-guard fixed inset-0 z-[100] bg-[#090710]/96 flex-col items-center justify-center gap-3 p-6 text-center">
          <Smartphone className="w-10 h-10 text-[#ffd452]" />
          <h2 className="font-display text-lg font-bold text-[#ffd452]">
            Rotate to Portrait Mode
          </h2>
          <p className="text-xs text-[#9e97b3] max-w-xs">
            Chronicles of the Abyssal Crypt is designed for one-handed portrait play.
          </p>
        </div>

        {/* Toasts */}
        {toasts.length > 0 && (
          <div className="absolute top-14 left-3 right-3 z-[60] pointer-events-none flex flex-col gap-1.5 items-center">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-xl bg-[#12101d]/95 ${
                  t.tone === 'green'
                    ? 'border-[#42c97a] text-[#8ef5b3]'
                    : t.tone === 'red'
                      ? 'border-[#e04858] text-[#ffb8c1]'
                      : t.tone === 'cyan'
                        ? 'border-[#3ec6ff] text-[#b3ecff]'
                        : 'border-[#d4a64a] text-[#ffd452]'
                }`}
              >
                {t.text}
              </div>
            ))}
          </div>
        )}

        {/* Active Screen */}
        {!state || !hero ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#ffd452]">
              Chronicles of the Abyssal Crypt
            </h1>
            <p className="text-xs text-[#9e97b3] max-w-xs">
              Offline pixel-art dungeon crawler · All data stays strictly on this device.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateHero(true)}
              className="min-h-[48px] px-6 rounded-xl border-2 border-[#d4a64a] bg-[#523b16] text-sm font-bold text-[#fff3d1]"
            >
              Forge Your Hero
            </button>
          </div>
        ) : screen === 'combat' && activeCombat ? (
          <CombatView
            hero={hero}
            monster={activeCombat.monster}
            dungeon={activeCombat.dungeon}
            floorBuff={activeCombat.fromOuroboros ? null : dungeonRuntime?.floorBuff || null}
            initialCharge={
              activeCombat.fromOuroboros
                ? ouroborosRuntime?.charge || 0
                : dungeonRuntime?.charge || 0
            }
            inventory={state.inventory}
            ambushMessage={activeCombat.ambushMessage}
            onConsumeHealingItem={handleConsumeHealingInCombat}
            onVictory={handleCombatVictory}
            onDefeat={handleCombatDefeat}
            onFlee={handleCombatFlee}
          />
        ) : screen === 'explore' && dungeonRuntime ? (
          <ExploreView
            runtime={dungeonRuntime}
            hero={hero}
            inventory={state.inventory}
            elementalCores={state.elementalCores}
            difficulty={state.difficulty}
            logMessage={exploreLog}
            dpadLeftHanded={state.prefs?.dpadLeftHanded ?? false}
            onLogChange={setExploreLog}
            onSelectFloorBuff={(buff) => {
              const nextRt = { ...dungeonRuntime, floorBuff: buff };
              setDungeonRuntime(nextRt);
              if (buff.effect.hpPct) {
                setState((prev) => {
                  if (!prev) return prev;
                  const cur = getActiveHero(prev);
                  const newMax = computeHeroDerived(cur, buff).maxHp;
                  const gain = Math.round(newMax * (buff.effect.hpPct || 0));
                  return {
                    ...prev,
                    heroes: {
                      ...prev.heroes,
                      [cur.id]: { ...cur, hp: Math.min(newMax, cur.hp + gain) },
                    },
                  };
                });
              }
              setExploreLog(`Floor Blessing active: ${buff.name}.`);
            }}
            onHealHero={(amt) => {
              setState((prev) => {
                if (!prev) return prev;
                const cur = getActiveHero(prev);
                const maxHp = computeHeroDerived(cur, dungeonRuntime.floorBuff).maxHp;
                return {
                  ...prev,
                  heroes: { ...prev.heroes, [cur.id]: { ...cur, hp: Math.min(maxHp, cur.hp + amt) } },
                };
              });
            }}
            onDamageHero={(amt) => {
              setState((prev) => {
                if (!prev) return prev;
                const cur = getActiveHero(prev);
                return {
                  ...prev,
                  heroes: {
                    ...prev.heroes,
                    [cur.id]: { ...cur, hp: Math.max(1, cur.hp - Math.max(0, amt)) },
                  },
                };
              });
            }}
            onPickupFloorLoot={(loot: FloorLoot) => {
              setState((prev) => {
                if (!prev) return prev;
                const cur = getActiveHero(prev);
                let nextInv = prev.inventory;
                for (const it of loot.items) nextInv = addItemToList(nextInv, it);
                return {
                  ...prev,
                  heroes:
                    loot.gold > 0
                      ? syncHeroGold(prev.heroes, cur.gold + loot.gold)
                      : prev.heroes,
                  inventory: nextInv,
                  elementalCores: prev.elementalCores + loot.cores,
                };
              });
            }}
            onGrantGold={(amt) => {
              setState((prev) => {
                if (!prev) return prev;
                const cur = getActiveHero(prev);
                return { ...prev, heroes: syncHeroGold(prev.heroes, cur.gold + amt) };
              });
            }}
            onGrantItem={(item) => {
              setState((prev) =>
                prev ? { ...prev, inventory: addItemToList(prev.inventory, item) } : prev
              );
            }}
            onEquipItem={handleEquipItem}
            onUseHealingItem={handleUseHealingItem}
            onDropItem={handleDropItem}
            onOpenUpgradeItem={(id) => setUpgradeItemId(id)}
            onDescendNextFloor={handleDescendNextFloor}
            onEngageCombat={(monster, ambushMessage) => {
              setActiveCombat({
                monster,
                dungeon: dungeonRuntime.dungeon,
                ambushMessage,
                fromOuroboros: false,
              });
              setScreen('combat');
            }}
            onReturnToCamp={handleReturnToCamp}
          />
        ) : screen === 'ouroboros' && ouroborosRuntime ? (
          <OuroborosView
            runtime={ouroborosRuntime}
            hero={hero}
            inventory={state.inventory}
            elementalCores={state.elementalCores}
            record={state.ouroborosRecord}
            onChallengeBoss={() => {
              const srcDg = DUNGEONS[(ouroborosRuntime.currentFloor - 1) % DUNGEONS.length];
              setActiveCombat({
                monster: ouroborosRuntime.currentBoss,
                dungeon: srcDg,
                fromOuroboros: true,
              });
              setScreen('combat');
            }}
            onAdvanceFloor={() => {
              const nextFl = Math.min(
                OUROBOROS_PALACE.maxFloors,
                ouroborosRuntime.currentFloor + 1
              );
              const { boss } = generateOuroborosBoss(nextFl);
              setOuroborosRuntime({
                ...ouroborosRuntime,
                currentFloor: nextFl,
                currentBoss: boss,
                stage: 'ready',
                chestRewards: undefined,
              });
            }}
            onEquipItem={handleEquipItem}
            onUseHealingItem={handleUseHealingItem}
            onDropItem={handleDropItem}
            onOpenUpgradeItem={(id) => setUpgradeItemId(id)}
            onOpenStats={() => setShowStatDist(true)}
            onOpenSkillDraft={(mode) => setSkillDraftMode(mode)}
            onRetreat={handleReturnToCamp}
          />
        ) : (
          /* HUB SCREEN (Always Portrait Header + Scrollable Content + 5-Tab Bottom Nav) */
          <>
            <header className="shrink-0 pt-safe bg-[#100e1a] border-b border-[#342e4d] px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold text-[#ffd452] truncate">
                  Abyssal Crypt
                </h1>
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#9e97b3]">
                  <span>{hero.gold}g</span>
                  <span>·</span>
                  <span className="text-[#8de8ff] inline-flex items-center gap-0.5">
                    <Gem className="w-2.5 h-2.5 text-[#3ec6ff]" />
                    {state.elementalCores}
                  </span>
                  {!isOnline && (
                    <>
                      <span>·</span>
                      <span className="text-[#69e88c] inline-flex items-center gap-0.5">
                        <WifiOff className="w-2.5 h-2.5" /> Offline
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <PWAInstallButton
                  compact
                  onInstalled={() => pushToast('Installed for offline play!', 'green')}
                />
                <button
                  type="button"
                  aria-label={
                    (state.prefs?.musicEnabled ?? true)
                      ? 'Mute Background Music'
                      : 'Unmute Background Music'
                  }
                  onClick={() => {
                    MusicFX.unlock();
                    AudioFX.click();
                    const nextOn = !(state.prefs?.musicEnabled ?? true);
                    updatePrefs({
                      sfxEnabled: state.prefs?.sfxEnabled ?? true,
                      musicEnabled: nextOn,
                      musicVolume: state.prefs?.musicVolume ?? 0.28,
                      hapticsEnabled: state.prefs?.hapticsEnabled ?? true,
                      dpadLeftHanded: state.prefs?.dpadLeftHanded ?? false,
                    });
                    pushToast(nextOn ? 'Music enabled.' : 'Music muted.', 'cyan');
                  }}
                  className={`min-h-[40px] min-w-[40px] rounded-lg border flex items-center justify-center relative transition-colors ${
                    (state.prefs?.musicEnabled ?? true)
                      ? 'border-[#3c3659] bg-[#1e1a2e] hover:border-[#d4a64a] text-[#ffd452]'
                      : 'border-[#2f2945] bg-[#14111f] text-[#6d6684]'
                  }`}
                >
                  <Music className="w-4 h-4" />
                  {!(state.prefs?.musicEnabled ?? true) && (
                    <span className="absolute w-5 h-0.5 bg-[#e04858] rotate-45 rounded" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Open Settings"
                  onClick={() => {
                    AudioFX.click();
                    setShowSettings(true);
                  }}
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-[#3c3659] bg-[#1e1a2e] hover:border-[#d4a64a] flex items-center justify-center text-[#f1eadc]"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            </header>

            <main className="flex-1 overflow-y-auto px-3 py-3">
              {hubTab === 'camp' && (
                <CampView
                  hero={hero}
                  elementalCores={state.elementalCores}
                  clearedCount={state.clearedDungeons.length}
                  onOpenStats={() => setShowStatDist(true)}
                  onOpenSkillDraft={(mode) => setSkillDraftMode(mode)}
                  onOpenSkills={() => setShowSkillsModal(true)}
                  onOpenBag={() => setHubTab('bag')}
                  onUpgradeItem={(id) => setUpgradeItemId(id)}
                  onRest={() => {
                    const maxHp = computeHeroDerived(hero).maxHp;
                    setState((prev) =>
                      prev
                        ? {
                            ...prev,
                            heroes: { ...prev.heroes, [hero.id]: { ...hero, hp: maxHp } },
                          }
                        : prev
                    );
                    pushToast('Restored to full HP.', 'green');
                  }}
                />
              )}
              {hubTab === 'realms' && (
                <RealmsView
                  hero={hero}
                  clearedDungeons={state.clearedDungeons}
                  difficulty={state.difficulty}
                  onDifficultyChange={(d) =>
                    setState((prev) => (prev ? { ...prev, difficulty: d } : prev))
                  }
                  onEnterDungeon={handleEnterDungeon}
                />
              )}
              {hubTab === 'palace' && (
                <OuroborosTabView
                  hero={hero}
                  record={state.ouroborosRecord}
                  onEnterOuroboros={handleEnterOuroboros}
                  onOpenRecordModal={() => setShowOuroborosRecord(true)}
                />
              )}
              {hubTab === 'bag' && (
                <BagView
                  hero={hero}
                  inventory={state.inventory}
                  elementalCores={state.elementalCores}
                  onEquip={handleEquipItem}
                  onUseHealing={handleUseHealingItem}
                  onDrop={handleDropItem}
                  onUpgradeItem={(id) => setUpgradeItemId(id)}
                />
              )}
              {hubTab === 'roster' && (
                <RosterView
                  state={state}
                  onSwitchHero={(id) => {
                    setState((prev) => (prev ? { ...prev, activeHeroId: id } : prev));
                    pushToast('Active hero switched.', 'gold');
                  }}
                  onDuelRecruit={(dg) => {
                    const rival = createRecruitDuelRival(hero, dg);
                    setActiveCombat({ monster: rival, dungeon: dg, fromOuroboros: false });
                    setScreen('combat');
                  }}
                />
              )}
              {hubTab === 'store' && (
                <StoreView
                  hero={hero}
                  stock={state.storeStock}
                  inventory={state.inventory}
                  onBuy={handleBuyItem}
                  onSell={handleSellItem}
                  onRefresh={handleRefreshStore}
                />
              )}
            </main>

            <nav
              aria-label="Main navigation"
              className="shrink-0 pb-safe bg-[#100e1a] border-t border-[#342e4d] grid grid-cols-6"
            >
              {(
                [
                  ['camp', 'Camp', Shield, Boolean(pendingCampBadge)],
                  ['realms', 'Realms', Compass, false],
                  ['palace', 'Palace', InfinityIcon, false],
                  ['bag', 'Bag', Backpack, false],
                  ['roster', 'Roster', Users, false],
                  ['store', 'Store', Store, false],
                ] as const
              ).map(([id, label, Icon, badge]) => {
                const active = hubTab === id;
                const isPalace = id === 'palace';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      AudioFX.click();
                      setHubTab(id);
                    }}
                    className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold relative transition-colors px-0.5 ${
                      active
                        ? isPalace
                          ? 'text-[#d9b3ff] bg-[#1e1530]'
                          : 'text-[#ffd452] bg-[#1b162b]'
                        : 'text-[#9e97b3]'
                    }`}
                  >
                    {active && (
                      <span
                        className={`absolute top-0 inset-x-2 h-0.5 rounded-b ${
                          isPalace ? 'bg-[#a96bff]' : 'bg-[#ffd452]'
                        }`}
                      />
                    )}
                    <div className="relative">
                      <Icon className="w-[18px] h-[18px]" />
                      {badge && (
                        <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#ffd452]" />
                      )}
                    </div>
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        )}

        {/* Global Modals */}
        <CharacterCreationModal
          open={showCreateHero}
          canCancel={createCanCancel}
          onCancel={() => setShowCreateHero(false)}
          onCreate={handleCreateHero}
        />

        {/* Victory Summary Modal (rendered before Stat/Skill modals so level-up prompts stack on top) */}
        <ModalSheet
          open={victoryModal !== null}
          title={
            victoryModal?.isRecruitDuel
              ? 'Champion Recruited!'
              : victoryModal?.isBoss
                ? 'Boss Defeated!'
                : 'Victory!'
          }
          subtitle={victoryModal ? victoryModal.monster.name : ''}
          size="narrow"
          locked
          footer={
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                handleCloseVictory();
              }}
              className="w-full min-h-[46px] rounded-lg border border-[#d4a64a] bg-[#523b16] text-sm font-bold text-[#fff3d1]"
            >
              Continue
            </button>
          }
        >
          {victoryModal && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs tabular-nums">
                <div className="p-2 rounded-lg bg-[#100e1a] border border-[#342e4d]">
                  <div className="text-[10px] text-[#9e97b3]">XP</div>
                  <div className="text-[#c799ff] font-bold">+{victoryModal.xpGained}</div>
                </div>
                <div className="p-2 rounded-lg bg-[#100e1a] border border-[#342e4d]">
                  <div className="text-[10px] text-[#9e97b3]">
                    {victoryModal.droppedOnFloor && victoryModal.goldGained > 0
                      ? 'Gold (Floor)'
                      : 'Gold'}
                  </div>
                  <div className="text-[#ffd452] font-bold">+{victoryModal.goldGained}g</div>
                </div>
                <div className="p-2 rounded-lg bg-[#100e1a] border border-[#342e4d]">
                  <div className="text-[10px] text-[#9e97b3]">
                    {victoryModal.droppedOnFloor && victoryModal.coresGained > 0
                      ? 'Cores (Floor)'
                      : 'Cores'}
                  </div>
                  <div className="text-[#3ec6ff] font-bold">+{victoryModal.coresGained}</div>
                </div>
              </div>

              {victoryModal.droppedOnFloor && (
                <div className="p-2.5 rounded-lg bg-[#241c12] border border-[#d4a64a]/70 text-[11px] text-[#ffe19c]">
                  Loot dropped on the defeat tile. Walk over it on the map to pick it up.
                </div>
              )}

              {victoryModal.levelsGained > 0 && (
                <div className="p-2.5 rounded-xl bg-[#2a2110] border border-[#d4a64a] text-xs text-[#ffd452] space-y-1">
                  <div className="font-bold">
                    Level Up! Now Lv.{victoryModal.newLevel} (+{victoryModal.levelsGained * 3} Stat
                    Pts)
                  </div>
                  {victoryModal.newChargedDrafts > 0 && (
                    <div className="text-[#8de8ff]">
                      Earned {victoryModal.newChargedDrafts} Charged Skill Mastery draft!
                    </div>
                  )}
                  {victoryModal.newNormalDrafts > 0 && (
                    <div className="text-[#8ef5b3]">
                      Earned {victoryModal.newNormalDrafts} Skill Mastery draft!
                    </div>
                  )}
                </div>
              )}

              {hero &&
                (victoryModal.levelsGained > 0 ||
                  hero.unspentPoints > 0 ||
                  hero.pendingChargedDrafts > 0 ||
                  hero.pendingSkillDrafts > 0) &&
                (hero.unspentPoints > 0 ||
                  hero.pendingChargedDrafts > 0 ||
                  hero.pendingSkillDrafts > 0) && (
                  <div className="space-y-1.5">
                    {hero.unspentPoints > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          AudioFX.click();
                          setShowStatDist(true);
                        }}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#d4a64a] bg-[#362811] hover:bg-[#4a3616] text-xs font-bold text-[#ffd452] flex items-center justify-center gap-1.5"
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        Distribute Stat Points (+{hero.unspentPoints})
                      </button>
                    )}
                    {hero.pendingChargedDrafts > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          AudioFX.click();
                          setSkillDraftMode('charged');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#3ec6ff] bg-[#122638] hover:bg-[#19354d] text-xs font-bold text-[#8de8ff] flex items-center justify-center gap-1.5"
                      >
                        <Zap className="w-4 h-4" />
                        Charged Skill Mastery ({hero.pendingChargedDrafts})
                      </button>
                    )}
                    {hero.pendingSkillDrafts > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          AudioFX.click();
                          setSkillDraftMode('normal');
                        }}
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[#42c97a] bg-[#122a1e] hover:bg-[#1a3c2b] text-xs font-bold text-[#8ef5b3] flex items-center justify-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4" />
                        Skill Mastery Draft ({hero.pendingSkillDrafts})
                      </button>
                    )}
                  </div>
                )}

              {victoryModal.isRecruitDuel && victoryModal.monster.recruitDungeon && (
                <p className="text-xs text-[#8ef5b3]">
                  {victoryModal.monster.recruitDungeon.recruit.name} joined your Roster at Lv.1 with
                  full starter equipment!
                </p>
              )}

              {victoryModal.drops.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd452]">
                    {victoryModal.droppedOnFloor ? 'Loot Dropped on Floor' : 'Loot Collected'}
                  </div>
                  {victoryModal.drops.map((d) => {
                    const rar = RARITY_BY_KEY[d.rarity];
                    return (
                      <div
                        key={d.id}
                        className={`p-2 rounded-lg bg-[#100e1a] border ${rar.borderClass} flex items-center gap-2.5`}
                      >
                        <div className="shrink-0 w-9 h-9 rounded-md bg-[#181426] border border-[#322b4a] flex items-center justify-center">
                          <ItemIcon item={d} size={28} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={`text-xs font-bold truncate ${rar.textClass}`}>
                            {d.name}
                          </div>
                          <div className="text-[10px] text-[#9e97b3] line-clamp-2">{d.desc}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </ModalSheet>

        {hero && state && (
          <>
            <StatDistributionModal
              open={showStatDist}
              hero={hero}
              onClose={() => setShowStatDist(false)}
              onConfirm={handleAllocateStats}
            />

            <SkillDraftModal
              open={skillDraftMode !== null}
              mode={skillDraftMode || 'normal'}
              hero={hero}
              onClose={() => setSkillDraftMode(null)}
              onSelect={handleSkillMasterySelect}
            />

            <HeroSkillsModal
              open={showSkillsModal}
              hero={hero}
              onClose={() => setShowSkillsModal(false)}
            />

            <EquipmentUpgradeModal
              open={upgradeTargetItem !== null}
              item={upgradeTargetItem}
              hero={hero}
              elementalCores={state.elementalCores}
              onClose={() => setUpgradeItemId(null)}
              onUpgrade={handleUpgradeItem}
            />

            <OuroborosRecordModal
              open={showOuroborosRecord}
              record={state.ouroborosRecord}
              onClose={() => setShowOuroborosRecord(false)}
            />

            <SettingsModal
              open={showSettings}
              state={state}
              onClose={() => setShowSettings(false)}
              onDifficultyChange={(d) =>
                setState((prev) => (prev ? { ...prev, difficulty: d } : prev))
              }
              onUpdatePrefs={updatePrefs}
              onExportSave={() => {
                exportSaveToFile(state);
                pushToast('Exported local JSON backup.', 'cyan');
              }}
              onImportSave={handleImportSave}
              onOpenChangelog={() => setShowChangelog(true)}
              onRequestNewHero={() => {
                setCreateCanCancel(true);
                setShowCreateHero(true);
              }}
              onClearAllData={handleClearAllData}
            />
          </>
        )}

        <ChangelogModal open={showChangelog} onClose={() => setShowChangelog(false)} />

        {storyPopup && (
          <StoryModal
            open
            title={storyPopup.title}
            subtitle={storyPopup.subtitle}
            body={storyPopup.body}
            highlight={storyPopup.highlight}
            actionLabel={storyPopup.actionLabel}
            onContinue={storyPopup.onContinue}
          />
        )}

        {/* Defeat Modal */}
        <ModalSheet
          open={defeatModal !== null}
          title={defeatModal?.isOuroboros ? 'Gauntlet Ended' : 'Defeated'}
          subtitle={defeatModal ? `Fallen to ${defeatModal.monsterName}` : ''}
          size="narrow"
          locked
          footer={
            <button
              type="button"
              onClick={() => {
                AudioFX.click();
                setDefeatModal(null);
              }}
              className="w-full min-h-[46px] rounded-lg border border-[#d4a64a] bg-[#3d2c10] text-sm font-semibold text-[#fff3d1] flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              Rise at Camp
            </button>
          }
        >
          {defeatModal && (
            <p className="text-xs text-[#cfc8dc] leading-relaxed">
              {defeatModal.isOuroboros
                ? `Your run reached Floor ${defeatModal.ouroborosFloor}. All chest loot, XP, gold, Elemental Cores, and your highest cleared floor record have been kept locally.`
                : defeatModal.isRecruitDuel
                  ? 'The champion spared you. Recover at Camp and challenge again when stronger.'
                  : `You awakened at Camp with full HP${
                      defeatModal.goldLost > 0 ? ` (-${defeatModal.goldLost}g dropped)` : ''
                    }. All XP, Cores, and items were kept.`}
            </p>
          )}
        </ModalSheet>
      </div>
    </div>
  );
}
