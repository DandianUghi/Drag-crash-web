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

  // Slightly softer AI opponent so upgrades and clean shifts consistently pay off
  const trophyBonus = Math.min(28, trophies * 0.032);
  const trackFloor = trackId === 'shinewood' ? 76 : trackId === 'pier' ? 110 : trackId === 'canyon' ? 148 : 182;
  const targetRating = Math.max(trackFloor * 0.8, playerStats.rating - (6 + Math.random() * 10) + trophyBonus * 0.25);

  let best = { carDef: CARS[0], level: 1, diff: Infinity };
  for (const c of CARS) {
    for (let lvl = 1; lvl <= 8; lvl++) {
      const r = computeCarStats(c, lvl).rating;
      const diff = Math.abs(r - targetRating) + Math.random() * 6;
      if (diff < best.diff) best = { carDef: c, level: lvl, diff };
    }
  }

  const skill = Math.max(0.32, Math.min(0.72, 0.36 + (trophies / 1000) * 0.3 + Math.random() * 0.08));
  const color = best.carDef.colors[Math.floor(Math.random() * best.carDef.colors.length)];
  const name = AI_NAMES[Math.floor(Math.random() * AI_NAMES.length)];

  const state = createRacerState(best.carDef, best.level, false);
  state.ai = {
    name,
    color,
    skill,
    targetLaunchRpm: 0.48 + skill * 0.26 + (Math.random() - 0.5) * 0.1,
    reactionDelay: Math.max(0.24, 0.62 - skill * 0.38 + Math.random() * 0.12),
    shiftPoint: 0.72 + skill * 0.16 + (Math.random() - 0.5) * 0.07,
    nitroAt: 130 + Math.random() * 155,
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
