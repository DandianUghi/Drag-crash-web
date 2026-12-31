export const RACE_DISTANCE = 400; // meters (displayed 1/4 mile)
export const MAX_LEVEL = 8;

// Cards required to upgrade FROM level [index] TO level [index + 1]
export const LEVEL_CARDS = [0, 4, 8, 16, 28, 44, 65, 95];
export const LEVEL_COINS = [0, 250, 550, 1100, 1900, 3200, 5200, 8000];

export const RARITY_INFO = {
  common: { label: 'COMMON', color: '#45b6fe', bg: '#153a57', glow: 'rgba(69,182,254,0.45)', unlockCards: 5 },
  rare: { label: 'RARE', color: '#ff9f1c', bg: '#4f2c09', glow: 'rgba(255,159,28,0.5)', unlockCards: 10 },
  epic: { label: 'EPIC', color: '#c45cff', bg: '#381554', glow: 'rgba(196,92,255,0.55)', unlockCards: 18 },
  legendary: { label: 'LEGENDARY', color: '#ffd93d', bg: '#4f3a00', glow: 'rgba(255,217,61,0.65)', unlockCards: 30 },
};

// 13 distinct stylized low-poly drag cars
export const CARS = [
  {
    id: 'bug',
    name: 'Street Bug',
    shortName: 'BUG',
    rarity: 'common',
    bodyType: 'hatch',
    engineSound: 'i4',
    gears: 5,
    wheelieFactor: 0.45,
    stripeStyle: 'side',
    number: '07',
    defaultColor: '#2ec4b6',
    secondaryColor: '#ffe66d',
    colors: ['#2ec4b6', '#ffbe0b', '#ff595e', '#4cc9f0'],
    baseStats: { power: 42, grip: 46, nitro: 40, topSpeed: 42 },
  },
  {
    id: 'fox',
    name: 'Foxbody GT',
    shortName: 'FOX GT',
    rarity: 'common',
    bodyType: 'coupe',
    engineSound: 'v8',
    gears: 5,
    wheelieFactor: 0.72,
    stripeStyle: 'dual',
    number: '18',
    defaultColor: '#3a86ff',
    secondaryColor: '#ffffff',
    colors: ['#3a86ff', '#ef476f', '#06d6a0', '#f77f00'],
    baseStats: { power: 49, grip: 45, nitro: 43, topSpeed: 47 },
  },
  {
    id: 'runner',
    name: 'Green Runner',
    shortName: 'RUNNER',
    rarity: 'common',
    bodyType: 'muscle',
    engineSound: 'v8',
    gears: 4,
    wheelieFactor: 0.95,
    stripeStyle: 'number',
    number: '21',
    defaultColor: '#1f8f4e',
    secondaryColor: '#ffd60a',
    colors: ['#1f8f4e', '#d62828', '#3a0ca3', '#e76f51'],
    baseStats: { power: 54, grip: 48, nitro: 45, topSpeed: 50 },
  },
  {
    id: 'kuro',
    name: 'Kuro S14',
    shortName: 'KURO',
    rarity: 'common',
    bodyType: 'jdm',
    engineSound: 'i4',
    gears: 6,
    wheelieFactor: 0.52,
    stripeStyle: 'side',
    number: '14',
    defaultColor: '#8d99ae',
    secondaryColor: '#48cae4',
    colors: ['#8d99ae', '#f72585', '#ff9f1c', '#2b2d42'],
    baseStats: { power: 53, grip: 52, nitro: 50, topSpeed: 54 },
  },
  {
    id: 'charger',
    name: "Charger '70",
    shortName: 'CHARGER',
    rarity: 'rare',
    bodyType: 'blower',
    engineSound: 'v8',
    gears: 4,
    wheelieFactor: 1.38,
    stripeStyle: 'dual',
    number: '70',
    defaultColor: '#1e1f24',
    secondaryColor: '#ff4d2d',
    colors: ['#1e1f24', '#8b1e1e', '#1d3557', '#d97706'],
    baseStats: { power: 68, grip: 60, nitro: 58, topSpeed: 62 },
  },
  {
    id: 'supra',
    name: 'Tuner MK4',
    shortName: 'MK4',
    rarity: 'rare',
    bodyType: 'jdm_wing',
    engineSound: 'v6',
    gears: 6,
    wheelieFactor: 0.78,
    stripeStyle: 'hood_black',
    number: '94',
    defaultColor: '#ff6b1a',
    secondaryColor: '#16181d',
    colors: ['#ff6b1a', '#00b4d8', '#e63946', '#f4d35e'],
    baseStats: { power: 64, grip: 64, nitro: 67, topSpeed: 67 },
  },
  {
    id: 'viper',
    name: 'Viper RT',
    shortName: 'VIPER',
    rarity: 'rare',
    bodyType: 'roadster',
    engineSound: 'v10',
    gears: 6,
    wheelieFactor: 0.88,
    stripeStyle: 'dual',
    number: '10',
    defaultColor: '#e63946',
    secondaryColor: '#f8f9fa',
    colors: ['#e63946', '#0077b6', '#ffb703', '#2d6a4f'],
    baseStats: { power: 70, grip: 63, nitro: 63, topSpeed: 71 },
  },
  {
    id: 'skyline',
    name: 'Skyline R34',
    shortName: 'R34',
    rarity: 'rare',
    bodyType: 'jdm_box',
    engineSound: 'v6',
    gears: 6,
    wheelieFactor: 0.65,
    stripeStyle: 'side',
    number: '34',
    defaultColor: '#4e6f8f',
    secondaryColor: '#7ae7ff',
    colors: ['#4e6f8f', '#d90429', '#eae2b7', '#2b2d42'],
    baseStats: { power: 67, grip: 72, nitro: 66, topSpeed: 69 },
  },
  {
    id: 'stallion',
    name: 'Stallion Boss',
    shortName: 'BOSS',
    rarity: 'epic',
    bodyType: 'modern_muscle',
    engineSound: 'v8',
    gears: 6,
    wheelieFactor: 1.15,
    stripeStyle: 'dual',
    number: '69',
    defaultColor: '#c1121f',
    secondaryColor: '#141418',
    colors: ['#c1121f', '#ffb703', '#1d3557', '#38b000'],
    baseStats: { power: 82, grip: 77, nitro: 76, topSpeed: 80 },
  },
  {
    id: 'nsx',
    name: 'Apex NSX',
    shortName: 'APEX',
    rarity: 'epic',
    bodyType: 'mid_engine',
    engineSound: 'v6',
    gears: 6,
    wheelieFactor: 0.72,
    stripeStyle: 'aero',
    number: '01',
    defaultColor: '#f1f5f9',
    secondaryColor: '#ff7b00',
    colors: ['#f1f5f9', '#ef233c', '#0096c7', '#ffbe0b'],
    baseStats: { power: 79, grip: 84, nitro: 80, topSpeed: 83 },
  },
  {
    id: 'bull',
    name: 'Bull V12',
    shortName: 'BULL',
    rarity: 'epic',
    bodyType: 'hyper_wedge',
    engineSound: 'v10',
    gears: 6,
    wheelieFactor: 0.85,
    stripeStyle: 'aero',
    number: '12',
    defaultColor: '#ffd60a',
    secondaryColor: '#14161a',
    colors: ['#ffd60a', '#7209b7', '#00f5d4', '#ff4d6d'],
    baseStats: { power: 86, grip: 82, nitro: 84, topSpeed: 88 },
  },
  {
    id: 'funny',
    name: 'Funny Car X',
    shortName: 'FUNNY X',
    rarity: 'legendary',
    bodyType: 'funny_car',
    engineSound: 'funny',
    gears: 4,
    wheelieFactor: 1.65,
    stripeStyle: 'flame',
    number: '99',
    defaultColor: '#17c3b2',
    secondaryColor: '#ff6b6b',
    colors: ['#17c3b2', '#ffbe0b', '#e63946', '#8338ec'],
    baseStats: { power: 100, grip: 92, nitro: 95, topSpeed: 96 },
  },
  {
    id: 'valkyrie',
    name: 'Valkyrie Evo',
    shortName: 'VALKYRIE',
    rarity: 'legendary',
    bodyType: 'hyper_jet',
    engineSound: 'hyper',
    gears: 6,
    wheelieFactor: 1.05,
    stripeStyle: 'aero',
    number: '00',
    defaultColor: '#ff2a85',
    secondaryColor: '#00f0ff',
    colors: ['#ff2a85', '#00f0ff', '#ffe600', '#1c1f2b'],
    baseStats: { power: 98, grip: 99, nitro: 102, topSpeed: 104 },
  },
];

export const CAR_MAP = Object.fromEntries(CARS.map((c) => [c.id, c]));

export const TRACKS = [
  {
    id: 'shinewood',
    name: 'Shinewood City',
    subtitle: 'Sunlit hillside drag strip',
    unlockTrophies: 0,
    trophyWin: 24,
    trophyLoss: 12,
    coinWin: 85,
    coinLoss: 12,
    accent: '#4cc9f0',
    crateTier: 'wood',
    skyTop: 0x2f8be6,
    skyHorizon: 0xbde8ff,
    fogColor: 0xaadfff,
    groundColor: 0x5f9e46,
    asphaltColor: 0x2c303a,
    sunColor: 0xfff5d6,
  },
  {
    id: 'pier',
    name: 'Sunset Pier',
    subtitle: 'Golden coastal boardwalk',
    unlockTrophies: 120,
    trophyWin: 28,
    trophyLoss: 15,
    coinWin: 135,
    coinLoss: 18,
    accent: '#ff9f1c',
    crateTier: 'silver',
    skyTop: 0x3b4d9b,
    skyHorizon: 0xffb36b,
    fogColor: 0xf9b884,
    groundColor: 0xedc887,
    asphaltColor: 0x32333f,
    sunColor: 0xffd28a,
  },
  {
    id: 'canyon',
    name: 'Red Canyon',
    subtitle: 'High-speed mesa highway',
    unlockTrophies: 300,
    trophyWin: 32,
    trophyLoss: 18,
    coinWin: 210,
    coinLoss: 26,
    accent: '#ff5d3b',
    crateTier: 'gold',
    skyTop: 0x1d70b8,
    skyHorizon: 0xffd59e,
    fogColor: 0xefc08e,
    groundColor: 0xc97442,
    asphaltColor: 0x383433,
    sunColor: 0xffe49e,
  },
  {
    id: 'docks',
    name: 'Neon Docks',
    subtitle: 'Twilight harbor showdown',
    unlockTrophies: 550,
    trophyWin: 38,
    trophyLoss: 22,
    coinWin: 320,
    coinLoss: 38,
    accent: '#c45cff',
    crateTier: 'champion',
    skyTop: 0x0f1030,
    skyHorizon: 0x452b70,
    fogColor: 0x261d4a,
    groundColor: 0x262838,
    asphaltColor: 0x1d202b,
    sunColor: 0xc9b6ff,
  },
];

export const TRACK_MAP = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

export const CRATES = {
  wood: {
    id: 'wood',
    name: 'Wood Crate',
    color: '#c98542',
    trim: '#7d4d20',
    durationSec: 0,
    skipCost: 0,
    coins: [45, 75],
    cardsTotal: 3,
    stacks: 2,
    rarityWeights: { common: 82, rare: 15, epic: 2.5, legendary: 0.5 },
  },
  silver: {
    id: 'silver',
    name: 'Silver Crate',
    color: '#9fb4c7',
    trim: '#56697a',
    durationSec: 0,
    skipCost: 0,
    coins: [95, 145],
    cardsTotal: 5,
    stacks: 2,
    rarityWeights: { common: 58, rare: 33, epic: 8, legendary: 1 },
  },
  gold: {
    id: 'gold',
    name: 'Gold Crate',
    color: '#f5be2e',
    trim: '#9e6b05',
    durationSec: 0,
    skipCost: 0,
    coins: [180, 270],
    cardsTotal: 8,
    stacks: 3,
    rarityWeights: { common: 36, rare: 42, epic: 18, legendary: 4 },
  },
  champion: {
    id: 'champion',
    name: 'Champion Crate',
    color: '#c45cff',
    trim: '#5d1888',
    durationSec: 0,
    skipCost: 0,
    coins: [320, 480],
    cardsTotal: 12,
    stacks: 4,
    rarityWeights: { common: 22, rare: 38, epic: 29, legendary: 11 },
  },
};

export function pickRarity(weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [k, w] of Object.entries(weights)) {
    r -= w;
    if (r <= 0) return k;
  }
  return 'common';
}

export function rollCrateReward(crateId, save) {
  const def = CRATES[crateId] || CRATES.wood;
  const coins = Math.round(def.coins[0] + Math.random() * (def.coins[1] - def.coins[0]));
  const cardBundles = [];
  const used = new Set();

  let remaining = def.cardsTotal;
  for (let i = 0; i < def.stacks && remaining > 0; i++) {
    const isLast = i === def.stacks - 1;
    let rarity = pickRarity(def.rarityWeights);
    // Guarantee at least 1 rare+ in silver+, epic+ in gold+
    if (i === 0 && (crateId === 'gold' || crateId === 'champion') && rarity === 'common') {
      rarity = crateId === 'champion' ? 'epic' : 'rare';
    }
    let pool = CARS.filter((c) => c.rarity === rarity && !used.has(c.id));
    if (pool.length === 0) pool = CARS.filter((c) => !used.has(c.id));
    if (pool.length === 0) pool = CARS;

    // Slight bias toward cars the player hasn't unlocked yet or is upgrading
    const scored = pool.map((c) => {
      const state = save.cars[c.id];
      let w = 1;
      if (state && !state.unlocked) w = 1.75;
      else if (state && state.level >= MAX_LEVEL) w = 0.25;
      return { car: c, w };
    });
    const wSum = scored.reduce((s, e) => s + e.w, 0);
    let pick = Math.random() * wSum;
    let chosen = scored[0].car;
    for (const e of scored) {
      pick -= e.w;
      if (pick <= 0) {
        chosen = e.car;
        break;
      }
    }
    used.add(chosen.id);

    const minLeft = def.stacks - 1 - i;
    const maxHere = Math.max(1, remaining - minLeft);
    const amount = isLast ? remaining : Math.max(1, Math.min(maxHere, Math.round(remaining / (def.stacks - i) + (Math.random() - 0.3) * 2)));
    remaining -= amount;
    cardBundles.push({ carId: chosen.id, amount });
  }

  return { crateId: def.id, coins, cardBundles };
}

// ---- Progression: Divisions, XP, Win Streaks, Trophy Road & Missions ----
export const MAX_RANK = 50;

export const DIVISIONS = [
  { id: 'rookie', name: 'ROOKIE', min: 0, color: '#94a3b8' },
  { id: 'street', name: 'STREET', min: 120, color: '#45b6fe' },
  { id: 'pro', name: 'PRO', min: 300, color: '#ff9f1c' },
  { id: 'elite', name: 'ELITE', min: 550, color: '#c45cff' },
  { id: 'master', name: 'MASTER', min: 850, color: '#ff4d6d' },
  { id: 'legend', name: 'LEGEND', min: 1250, color: '#ffd93d' },
];

export function getDivision(trophies = 0) {
  let idx = 0;
  for (let i = 0; i < DIVISIONS.length; i++) {
    if (trophies >= DIVISIONS[i].min) idx = i;
  }
  const current = DIVISIONS[idx];
  const next = DIVISIONS[idx + 1] || null;
  const pct = next ? Math.min(100, Math.round(((trophies - current.min) / (next.min - current.min)) * 100)) : 100;
  return { current, next, pct };
}

export function xpForLevel(rank = 1) {
  return Math.round(120 + (Math.max(1, rank) - 1) * 70);
}

export function streakMultiplier(streak = 0) {
  if (streak >= 5) return 2.0;
  if (streak === 4) return 1.75;
  if (streak === 3) return 1.5;
  if (streak === 2) return 1.25;
  return 1.0;
}

export const TROPHY_MILESTONES = [
  { id: 'm40', trophies: 60, label: 'Street Kickoff', coins: 220, carId: 'fox', cards: 3, crate: null },
  { id: 'm80', trophies: 120, label: 'Pier Unlock', coins: 300, carId: 'runner', cards: 4, crate: 'silver' },
  { id: 'm140', trophies: 220, label: 'Blower Club', coins: 480, carId: 'charger', cards: 4, crate: null },
  { id: 'm200', trophies: 300, label: 'Canyon Unlock', coins: 600, carId: 'supra', cards: 4, crate: 'gold' },
  { id: 'm300', trophies: 450, label: 'Boost Crew', coins: 850, carId: 'skyline', cards: 5, crate: null },
  { id: 'm380', trophies: 550, label: 'Docks Unlock', coins: 1050, carId: 'stallion', cards: 6, crate: 'champion' },
  { id: 'm600', trophies: 850, label: 'Master Tier', coins: 1600, carId: 'bull', cards: 6, crate: 'gold' },
  { id: 'm900', trophies: 1250, label: 'Drag Legend', coins: 2500, carId: 'funny', cards: 8, crate: 'champion' },
];

export const MISSION_TEMPLATES = [
  { type: 'win', label: 'Win 3 Races', target: 3, coins: 220, xp: 65, crate: null },
  { type: 'pshift', label: 'Win w/ 8 Perfect Shifts', target: 8, coins: 280, xp: 80, crate: 'silver' },
  { type: 'nitro', label: 'Win w/ 5 Nitro Boosts', target: 5, coins: 240, xp: 70, crate: null },
  { type: 'win', label: 'Win 5 Races', target: 5, coins: 380, xp: 105, crate: 'gold' },
  { type: 'plaunch', label: 'Win w/ 3 Perfect Launches', target: 3, coins: 300, xp: 85, crate: null },
  { type: 'crate', label: 'Open 4 Won Crates', target: 4, coins: 320, xp: 90, crate: 'gold' },
  { type: 'upgrade', label: 'Upgrade or Unlock 1 Car', target: 1, coins: 320, xp: 95, crate: null },
  { type: 'race', label: 'Win 6 Total Races', target: 6, coins: 460, xp: 125, crate: 'champion' },
];
