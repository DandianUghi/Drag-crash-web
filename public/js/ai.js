import { CARS, TRACK_MAP } from './data.js';
import { computeCarStats, createRacerState, evaluateLaunch, attemptShift, triggerNitro, stepStaging, stepRace } from './physics.js';

const AI_NAMES = [
  'TurboJake', 'V8_Bandit', 'DriftMina', 'ApexKai', 'NeonRico',
  'SlickRick', 'BlowerZack', 'NitroMaya', 'RedlineJo', 'Slipstream',
  'GearheadX', 'BoostedBen', 'WheelieSam', 'ChromeVex', 'AsphaltAce',
];

export function generateAiOpponent(trackId, playerCarDef, playerLevel, trophies = 0) {
  const track = TRACK_MAP[trackId] || TRACK_MAP.shinewood;
  const playerStats = computeCarStats(playerCarDef, playerLevel);

  // Target rating scales slightly around player + trophy difficulty so races feel intense & fair
  const trophyBonus = Math.min(45, trophies * 0.06);
  const trackFloor = trackId === 'shinewood' ? 88 : trackId === 'pier' ? 128 : trackId === 'canyon' ? 168 : 202;
  const targetRating = Math.max(trackFloor * 0.85, playerStats.rating + (Math.random() * 18 - 8) + trophyBonus * 0.25);

  let best = { carDef: CARS[0], level: 1, diff: Infinity };
  for (const c of CARS) {
    for (let lvl = 1; lvl <= 8; lvl++) {
      const r = computeCarStats(c, lvl).rating;
      const diff = Math.abs(r - targetRating) + Math.random() * 6;
      if (diff < best.diff) best = { carDef: c, level: lvl, diff };
    }
  }

  const skill = Math.max(0.55, Math.min(0.96, 0.62 + (trophies / 600) * 0.3 + Math.random() * 0.08));
  const color = best.carDef.colors[Math.floor(Math.random() * best.carDef.colors.length)];
  const name = AI_NAMES[Math.floor(Math.random() * AI_NAMES.length)];

  const state = createRacerState(best.carDef, best.level, false);
  state.ai = {
    name,
    color,
    skill,
    targetLaunchRpm: 0.66 + skill * 0.17 + (Math.random() - 0.5) * 0.08,
    reactionDelay: Math.max(0.08, 0.42 - skill * 0.28 + Math.random() * 0.08),
    shiftPoint: 0.8 + skill * 0.11 + (Math.random() - 0.5) * 0.05,
    nitroAt: 65 + Math.random() * 145,
    throttleOn: true,
    revHoldStarted: false,
  };
  return state;
}

export function stepAiStaging(aiState, dt, phaseProgress) {
  const ai = aiState.ai;
  // Hold throttle in staging to reach target launch RPM realistically
  const hold = phaseProgress > 0.22 && aiState.rpm < ai.targetLaunchRpm + 0.025;
  stepStaging(aiState, dt, hold);
}

export function stepAiRace(aiState, dt, elapsedRace) {
  const ai = aiState.ai;
  if (!aiState.launched && elapsedRace >= ai.reactionDelay) {
    evaluateLaunch(aiState, elapsedRace);
  }
  if (aiState.launched && !aiState.finished) {
    if (aiState.gear < aiState.stats.gears && aiState.rpm >= ai.shiftPoint) {
      attemptShift(aiState);
    }
    if (!aiState.nitroActive && aiState.x >= ai.nitroAt && aiState.nitroCharge >= 0.45) {
      triggerNitro(aiState);
    }
  }
  stepRace(aiState, dt, true, elapsedRace);
}
