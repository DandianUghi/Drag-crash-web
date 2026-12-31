import { CARS, RARITY_INFO, LEVEL_CARDS, LEVEL_COINS, MAX_LEVEL, MAX_RANK, CRATES, MISSION_TEMPLATES, TROPHY_MILESTONES, xpForLevel } from './data.js';

const SAVE_KEY = 'drag_clash_web_v1';

function buildMission(templateIdx) {
  const tpl = MISSION_TEMPLATES[templateIdx % MISSION_TEMPLATES.length];
  return {
    id: `ms_${templateIdx}_${Date.now().toString(36)}`,
    type: tpl.type,
    label: tpl.label,
    target: tpl.target,
    progress: 0,
    coins: tpl.coins,
    xp: tpl.xp,
    crate: tpl.crate || null,
  };
}

export function createDefaultSave() {
  const cars = {};
  for (const car of CARS) {
    cars[car.id] = {
      unlocked: car.id === 'bug',
      level: 1,
      cards: 0,
      color: car.defaultColor,
    };
  }
  // Starter teaser progress so the player sees how cards unlock & upgrade right away
  cars.bug.cards = 2; // Can upgrade immediately with starter coins!
  cars.fox.cards = 1;
  cars.charger.cards = 1;
  cars.supra.cards = 1;

  return {
    name: 'Racer',
    trophies: 0,
    coins: 350,
    xp: 0,
    rank: 1,
    claimedMilestones: [],
    missions: [buildMission(0), buildMission(1), buildMission(2)],
    missionCycle: 3,
    selectedCar: 'bug',
    selectedTrack: 'shinewood',
    cars,
    crates: [
      { id: 'slot0', crateId: 'wood', readyAt: Date.now() },
      { id: 'slot1', crateId: 'silver', readyAt: Date.now() },
      null,
      null,
    ],
    stats: {
      races: 0,
      wins: 0,
      streak: 0,
      bestTime: null,
      bestSpeed: 0,
      pvpWins: 0,
    },
    muted: false,
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw);
    const def = createDefaultSave();
    const merged = {
      ...def,
      ...parsed,
      stats: { ...def.stats, ...(parsed.stats || {}) },
      cars: { ...def.cars },
    };
    for (const car of CARS) {
      merged.cars[car.id] = { ...def.cars[car.id], ...(parsed.cars?.[car.id] || {}) };
    }
    if (!Array.isArray(merged.crates) || merged.crates.length !== 4) {
      merged.crates = def.crates;
    } else {
      merged.crates = merged.crates.map((s) => (s ? { ...s, readyAt: Math.min(s.readyAt || 0, Date.now()) } : null));
    }
    if (!Array.isArray(merged.claimedMilestones)) merged.claimedMilestones = [];
    if (!Array.isArray(merged.missions) || merged.missions.length !== 3) {
      merged.missions = [buildMission(0), buildMission(1), buildMission(2)];
      merged.missionCycle = 3;
    }
    merged.rank = Math.max(1, Math.min(MAX_RANK, Number(merged.rank) || 1));
    merged.xp = Math.max(0, Number(merged.xp) || 0);
    if (!merged.cars[merged.selectedCar]?.unlocked) {
      merged.selectedCar = 'bug';
    }
    return merged;
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSave() {
  const s = createDefaultSave();
  persistSave(s);
  return s;
}

export function getCarRequirement(carDef, carState) {
  if (!carState.unlocked) {
    return {
      isUnlock: true,
      cardsNeeded: RARITY_INFO[carDef.rarity].unlockCards,
      coinCost: 0,
      canAct: carState.cards >= RARITY_INFO[carDef.rarity].unlockCards,
    };
  }
  if (carState.level >= MAX_LEVEL) {
    return { isUnlock: false, maxed: true, cardsNeeded: 0, coinCost: 0, canAct: false };
  }
  return {
    isUnlock: false,
    maxed: false,
    cardsNeeded: LEVEL_CARDS[carState.level],
    coinCost: LEVEL_COINS[carState.level],
    canAct: carState.cards >= LEVEL_CARDS[carState.level],
  };
}

export function countUpgradeableCars(save) {
  let count = 0;
  for (const car of CARS) {
    const st = save.cars[car.id];
    const req = getCarRequirement(car, st);
    if (req.isUnlock && req.canAct) count++;
    else if (!req.isUnlock && !req.maxed && req.canAct && save.coins >= req.coinCost) count++;
  }
  return count;
}

export function awardCrate(save, crateId) {
  const emptyIdx = save.crates.findIndex((s) => s === null);
  if (emptyIdx === -1) return -1;
  const def = CRATES[crateId] || CRATES.wood;
  save.crates[emptyIdx] = {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    crateId: def.id,
    readyAt: Date.now() + def.durationSec * 1000,
  };
  persistSave(save);
  return emptyIdx;
}

export function applyCrateReward(save, reward) {
  save.coins += reward.coins;
  const unlockedNow = [];
  for (const b of reward.cardBundles) {
    const st = save.cars[b.carId];
    if (!st) continue;
    st.cards += b.amount;
    const carDef = CARS.find((c) => c.id === b.carId);
    const needUnlock = RARITY_INFO[carDef.rarity].unlockCards;
    if (!st.unlocked && st.cards >= needUnlock) {
      st.unlocked = true;
      st.cards -= needUnlock;
      st.level = 1;
      unlockedNow.push(b.carId);
    }
  }
  persistSave(save);
  return unlockedNow;
}

export function upgradeOrUnlockCar(save, carId) {
  const carDef = CARS.find((c) => c.id === carId);
  if (!carDef) return { ok: false };
  const st = save.cars[carId];
  const req = getCarRequirement(carDef, st);
  if (req.maxed) return { ok: false, reason: 'maxed' };
  if (req.isUnlock) {
    if (st.cards < req.cardsNeeded) return { ok: false, reason: 'cards' };
    st.cards -= req.cardsNeeded;
    st.unlocked = true;
    st.level = 1;
    persistSave(save);
    return { ok: true, unlocked: true, level: 1 };
  }
  if (st.cards < req.cardsNeeded) return { ok: false, reason: 'cards' };
  if (save.coins < req.coinCost) return { ok: false, reason: 'coins' };
  st.cards -= req.cardsNeeded;
  save.coins -= req.coinCost;
  st.level += 1;
  persistSave(save);
  return { ok: true, unlocked: false, level: st.level };
}

export function grantXp(save, amount) {
  let leveledUp = false;
  let bonusCoins = 0;
  save.xp = (save.xp || 0) + Math.max(0, Math.round(amount));
  while (save.rank < MAX_RANK && save.xp >= xpForLevel(save.rank)) {
    save.xp -= xpForLevel(save.rank);
    save.rank += 1;
    leveledUp = true;
    bonusCoins += 100 + save.rank * 25;
  }
  if (bonusCoins > 0) save.coins += bonusCoins;
  const need = xpForLevel(save.rank);
  persistSave(save);
  return { leveledUp, newRank: save.rank, bonusCoins, xp: save.xp, xpNeed: need, xpPct: Math.min(100, Math.round((save.xp / need) * 100)) };
}

export function tickMissionEvent(save, type, inc = 1) {
  const completed = [];
  if (!Array.isArray(save.missions)) return completed;
  for (const m of save.missions) {
    if (m.type === type && m.progress < m.target) {
      m.progress = Math.min(m.target, m.progress + inc);
      if (m.progress >= m.target) completed.push(m.label);
    }
  }
  persistSave(save);
  return completed;
}

export function countClaimableProgress(save) {
  const missionsReady = (save.missions || []).filter((m) => m.progress >= m.target).length;
  const milestonesReady = TROPHY_MILESTONES.filter(
    (ms) => save.trophies >= ms.trophies && !(save.claimedMilestones || []).includes(ms.id)
  ).length;
  return { missionsReady, milestonesReady, total: missionsReady + milestonesReady };
}

export function claimMission(save, idx) {
  const m = save.missions?.[idx];
  if (!m || m.progress < m.target) return null;
  save.coins += m.coins;
  const xpInfo = grantXp(save, m.xp);
  const crateId = m.crate || null;
  save.missions[idx] = buildMission(save.missionCycle || 0);
  save.missionCycle = (save.missionCycle || 0) + 1;
  persistSave(save);
  return { coins: m.coins, xp: m.xp, crateId, xpInfo };
}

export function claimMilestone(save, milestoneId) {
  const ms = TROPHY_MILESTONES.find((t) => t.id === milestoneId);
  if (!ms || save.trophies < ms.trophies) return null;
  if ((save.claimedMilestones || []).includes(ms.id)) return null;
  save.claimedMilestones.push(ms.id);
  save.coins += ms.coins;
  let unlockedCar = null;
  if (ms.carId && ms.cards > 0 && save.cars[ms.carId]) {
    const st = save.cars[ms.carId];
    st.cards += ms.cards;
    const carDef = CARS.find((c) => c.id === ms.carId);
    const needUnlock = RARITY_INFO[carDef.rarity].unlockCards;
    if (!st.unlocked && st.cards >= needUnlock) {
      st.unlocked = true;
      st.cards -= needUnlock;
      st.level = 1;
      unlockedCar = carDef.name;
    }
  }
  const xpInfo = grantXp(save, 60);
  persistSave(save);
  return { milestone: ms, unlockedCar, crateId: ms.crate || null, xpInfo };
}
