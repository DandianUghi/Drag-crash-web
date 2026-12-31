import { CARS, RARITY_INFO, LEVEL_CARDS, LEVEL_COINS, MAX_LEVEL, CRATES } from './data.js';

const SAVE_KEY = 'drag_clash_web_v1';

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
