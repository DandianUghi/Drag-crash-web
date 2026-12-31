import { RACE_DISTANCE } from './data.js';

export const WORLD_UNITS_PER_METER = 0.56; // 400m strip = 224 3D units

/**
 * Compute level-scaled performance stats from a car definition.
 * Every level gives a clean, noticeable arcade upgrade without manual tuning.
 */
export function computeCarStats(carDef, level = 1) {
  const lvl = Math.max(1, Math.min(8, Number(level) || 1));
  const mult = 1 + (lvl - 1) * 0.085;
  const power = Math.round(carDef.baseStats.power * mult);
  const grip = Math.round(carDef.baseStats.grip * (1 + (lvl - 1) * 0.072));
  const nitro = Math.round(carDef.baseStats.nitro * (1 + (lvl - 1) * 0.078));
  const topSpeed = Math.round(carDef.baseStats.topSpeed * (1 + (lvl - 1) * 0.068));
  const rating = Math.round((power * 0.34 + grip * 0.24 + nitro * 0.16 + topSpeed * 0.26) * 2.1);

  // Derived physics numbers (m/s and m/s^2)
  const maxSpeedMs = 42 + topSpeed * 0.39; // ~58 m/s (130 mph) starter -> ~106 m/s (237 mph) maxed legend
  const baseAccel = 8.4 + power * 0.145;
  const gripFactor = 0.78 + grip * 0.0046;
  const nitroForce = 7.5 + nitro * 0.105;

  // Gear top speed multipliers (ratio ladder)
  const nGears = carDef.gears || 5;
  const gearTops = [];
  for (let g = 1; g <= nGears; g++) {
    const t = g / nGears;
    gearTops.push(maxSpeedMs * (0.14 + Math.pow(t, 1.15) * 0.96));
  }

  return {
    power,
    grip,
    nitro,
    topSpeed,
    rating,
    gears: nGears,
    maxSpeedMs,
    baseAccel,
    gripFactor,
    nitroForce,
    gearTops,
    wheelieFactor: carDef.wheelieFactor || 0.7,
    nitroDuration: 2.3 + nitro * 0.011,
  };
}

export function createRacerState(carDef, level, isPlayer = false) {
  const stats = computeCarStats(carDef, level);
  return {
    carDef,
    level,
    stats,
    isPlayer,
    x: 0, // distance in meters (0..400)
    v: 0, // speed in m/s
    rpm: 0.12, // normalized 0..1.05
    gear: 1,
    throttle: 0,
    launchBonus: 1,
    launchQuality: null,
    launchTimer: 0,
    reactionTime: null,
    shiftBoost: 1,
    shiftBoostTimer: 0,
    shiftPenaltyTimer: 0,
    limiterTimer: 0,
    nitroCharge: 0.72, // start mostly ready so player feels nitro in every race!
    nitroActive: false,
    nitroBurnRate: 1 / stats.nitroDuration,
    wheelieAngle: 0,
    wheelieVel: 0,
    wheelieDist: 0,
    wheelieHoldTimer: 0,
    wheelieHoldDuration: 0,
    wheelieHoldPeak: 0,
    wheelieWasHigh: false,
    wheelieJustLanded: false,
    perfectShifts: 0,
    topSpeedMs: 0,
    launched: false,
    finished: false,
    finishTime: null,
    smokeTimer: 0,
  };
}

/**
 * Trigger launch when GO happens (or when gas is pressed after GO).
 */
export function evaluateLaunch(state, reactionTime) {
  if (state.launched) return null;
  state.launched = true;
  state.reactionTime = Math.max(0, reactionTime);

  const rpm = state.rpm;
  let label = 'GOOD LAUNCH!';
  let kind = 'good';
  let bonus = 1.1;
  let wheelieKick = 0.9;
  let nitroBonus = 0.08;
  let holdDur = 0.45;
  let holdPeak = 0.14 + state.stats.wheelieFactor * 0.07;

  if (rpm >= 0.66 && rpm <= 0.89 && reactionTime <= 0.34) {
    label = 'PERFECT LAUNCH · WHEELIE!';
    kind = 'perfect';
    bonus = 1.44;
    wheelieKick = 2.4;
    nitroBonus = 0.22;
    holdDur = 1.38 + Math.min(0.45, state.stats.wheelieFactor * 0.25);
    holdPeak = Math.min(0.58, 0.30 + state.stats.wheelieFactor * 0.17);
  } else if (rpm > 0.89) {
    label = 'WHEELSPIN!';
    kind = 'spin';
    bonus = 0.86;
    wheelieKick = 0.55;
    nitroBonus = 0.04;
    holdDur = 0.22;
    holdPeak = 0.08;
  } else if (rpm < 0.46) {
    label = 'SLOW LAUNCH';
    kind = 'early';
    bonus = 0.78;
    wheelieKick = 0.2;
    nitroBonus = 0;
    holdDur = 0;
    holdPeak = 0;
  } else if (reactionTime > 0.5) {
    label = 'LATE START';
    kind = 'early';
    bonus = 0.92;
    wheelieKick = 0.35;
    nitroBonus = 0.02;
    holdDur = 0;
    holdPeak = 0;
  }

  state.launchBonus = bonus;
  state.launchQuality = kind;
  state.launchTimer = kind === 'perfect' ? 1.45 : 1.1;
  state.nitroCharge = Math.min(1, state.nitroCharge + nitroBonus);
  state.wheelieHoldDuration = holdDur;
  state.wheelieHoldTimer = holdDur;
  state.wheelieHoldPeak = holdPeak;
  state.wheelieVel += wheelieKick * (0.85 + state.stats.wheelieFactor * 0.45);
  state.smokeTimer = kind === 'perfect' ? 1.4 : kind === 'spin' ? 1.2 : 0.75;

  // Immediate crisp jump off the line
  state.v = Math.max(state.v, (kind === 'perfect' ? 9.8 : 4.4) * state.stats.gripFactor * 0.78);
  return { label, kind };
}

/**
 * Trigger an upshift attempt.
 */
export function attemptShift(state) {
  if (!state.launched || state.finished) return null;
  if (state.gear >= state.stats.gears) return null;

  const rpm = state.rpm;
  state.gear += 1;

  let label = 'GOOD SHIFT';
  let kind = 'good';
  if (rpm >= 0.8 && rpm <= 0.95) {
    label = 'PERFECT SHIFT!';
    kind = 'perfect';
    state.shiftBoost = 1.24;
    state.shiftBoostTimer = 0.65;
    state.shiftPenaltyTimer = 0;
    state.perfectShifts += 1;
    state.nitroCharge = Math.min(1, state.nitroCharge + 0.1);
    state.wheelieVel += 0.95 * (0.7 + state.stats.wheelieFactor * 0.5);
    state.wheelieHoldDuration = Math.max(state.wheelieHoldDuration, 0.36);
    state.wheelieHoldTimer = Math.max(state.wheelieHoldTimer, 0.36);
    state.wheelieHoldPeak = Math.max(state.wheelieHoldPeak, Math.min(0.32, 0.13 + state.stats.wheelieFactor * 0.1));
    state.v += 1.65;
  } else if (rpm > 0.95) {
    label = 'OVER-REV!';
    kind = 'late';
    state.shiftBoost = 0.9;
    state.shiftPenaltyTimer = 0.25;
  } else if (rpm >= 0.62) {
    label = 'GOOD SHIFT';
    kind = 'good';
    state.shiftBoost = 1.07;
    state.shiftBoostTimer = 0.35;
    state.wheelieVel += 0.32 * state.stats.wheelieFactor;
  } else {
    label = 'EARLY SHIFT';
    kind = 'early';
    state.shiftBoost = 0.74;
    state.shiftPenaltyTimer = 0.42;
  }

  // Drop RPM proportionally to next gear ratio
  state.rpm = Math.max(0.28, Math.min(0.68, (state.v / state.stats.gearTops[state.gear - 1]) * 0.95));
  return { label, kind };
}

export function triggerNitro(state) {
  if (!state.launched || state.finished) return false;
  if (state.nitroActive || state.nitroCharge < 0.16) return false;
  state.nitroActive = true;
  state.wheelieVel += 0.85 * state.stats.wheelieFactor;
  return true;
}

/**
 * Advance staging rev needle while waiting for GO.
 */
export function stepStaging(state, dt, holdingGas) {
  const target = holdingGas ? 0.99 : 0.13;
  const rate = holdingGas ? 1.55 : 1.85;
  state.throttle = holdingGas ? 1 : 0;
  state.rpm += (target - state.rpm) * Math.min(1, dt * rate);
  if (holdingGas && state.rpm > 0.93) {
    // Subtle rev-limiter bounce at redline
    state.rpm = 0.92 + Math.sin(performance.now() * 0.045) * 0.035;
  }
}

/**
 * Advance a racer during live race.
 */
export function stepRace(state, dt, holdingGas, elapsedRace) {
  if (state.finished) {
    // Smooth coast after finish line
    state.nitroActive = false;
    state.v *= Math.max(0, 1 - dt * 0.55);
    state.x += state.v * dt;
    state.rpm = Math.max(0.14, state.rpm - dt * 0.9);
    updateWheelie(state, dt, 0);
    return;
  }

  state.throttle = holdingGas ? 1 : 0;

  if (!state.launched) {
    stepStaging(state, dt, holdingGas);
    if (holdingGas) {
      evaluateLaunch(state, elapsedRace);
    }
    return;
  }

  // Decay timers
  if (state.launchTimer > 0) state.launchTimer = Math.max(0, state.launchTimer - dt);
  if (state.shiftBoostTimer > 0) state.shiftBoostTimer = Math.max(0, state.shiftBoostTimer - dt);
  if (state.shiftPenaltyTimer > 0) state.shiftPenaltyTimer = Math.max(0, state.shiftPenaltyTimer - dt);
  if (state.smokeTimer > 0) state.smokeTimer = Math.max(0, state.smokeTimer - dt);

  // Nitro burn
  let nitroAdd = 0;
  if (state.nitroActive) {
    state.nitroCharge = Math.max(0, state.nitroCharge - state.nitroBurnRate * dt);
    nitroAdd = state.stats.nitroForce;
    if (state.nitroCharge <= 0) state.nitroActive = false;
  } else {
    // Tiny passive build at high throttle
    state.nitroCharge = Math.min(1, state.nitroCharge + (holdingGas ? 0.025 : 0) * dt);
  }

  const gearIdx = state.gear - 1;
  const gearTop = state.stats.gearTops[gearIdx];
  const prevTop = gearIdx > 0 ? state.stats.gearTops[gearIdx - 1] : 0;
  const isFinalGear = state.gear >= state.stats.gears;

  // Torque curve favors mid-to-upper RPM band
  const rpmRatio = Math.max(0, Math.min(1.06, state.v / Math.max(1, gearTop)));
  const bandMult = 0.72 + Math.sin(Math.min(1, rpmRatio) * Math.PI * 0.85) * 0.34;
  const gearMult = 1.28 - gearIdx * 0.135;

  let accel = 0;
  if (holdingGas || state.nitroActive) {
    accel = state.stats.baseAccel * bandMult * gearMult;
    if (state.launchTimer > 0) accel *= state.launchBonus;
    if (state.shiftBoostTimer > 0) accel *= state.shiftBoost;
    if (state.shiftPenaltyTimer > 0) accel *= state.shiftBoost;
    if (state.x < 55) accel *= 0.8 + state.stats.gripFactor * 0.25;
    accel += nitroAdd;
  } else {
    accel = -3.6;
  }

  // Aerodynamic drag proportional to v^2
  const aeroDrag = 0.0021 * state.v * state.v;
  accel -= aeroDrag;

  // Soft rev limiter when riding redline in non-final gear
  if (state.v >= gearTop * 0.99 && !state.nitroActive) {
    if (!isFinalGear) {
      state.limiterTimer += dt;
      accel = Math.min(accel, -0.5);
    } else {
      accel = Math.min(accel, 0.45);
    }
  } else {
    state.limiterTimer = 0;
  }

  const maxAllowed = state.nitroActive ? state.stats.maxSpeedMs * 1.15 : (isFinalGear ? state.stats.maxSpeedMs : gearTop * 1.015);
  state.v = Math.max(0, Math.min(maxAllowed, state.v + accel * dt));
  state.x += state.v * dt;
  if (state.v > state.topSpeedMs) state.topSpeedMs = state.v;

  // RPM indicator tracks speed within current gear
  const baseRpm = Math.max(0.16, (state.v - prevTop * 0.12) / Math.max(1, gearTop - prevTop * 0.12));
  let targetRpm = holdingGas || state.nitroActive ? Math.min(1.01, Math.max(0.24, baseRpm)) : Math.max(0.14, baseRpm * 0.72);
  if (state.v >= gearTop * 0.985 && (holdingGas || state.nitroActive)) {
    targetRpm = 0.96 + Math.sin(elapsedRace * 36) * 0.032;
  }
  state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * 15);

  // Wheelie torque impulse
  const wheelieDrive =
    holdingGas && state.v > 2
      ? Math.max(0, (accel - 7) * 0.0115 * state.stats.wheelieFactor) + (state.nitroActive ? 0.095 * state.stats.wheelieFactor : 0)
      : 0;
  updateWheelie(state, dt, wheelieDrive);

  if (state.wheelieAngle > 0.045) {
    state.wheelieDist += state.v * dt;
  }

  if (state.x >= RACE_DISTANCE) {
    state.finished = true;
    // Interpolate exact crossing time inside tick
    const overshoot = state.x - RACE_DISTANCE;
    const subDt = state.v > 0.1 ? Math.min(dt, overshoot / state.v) : 0;
    state.finishTime = Math.max(1, elapsedRace - subDt);
    state.x = RACE_DISTANCE;
  }
}

function updateWheelie(state, dt, torqueDrive) {
  state.wheelieJustLanded = false;
  if (state.wheelieAngle > 0.14) state.wheelieWasHigh = true;
  const maxAngle = Math.min(0.62, 0.34 + state.stats.wheelieFactor * 0.17);

  // Active cinematic wheelie hold (triggered by Perfect Launch, Good Launch hop, or Perfect Shift pop)
  let holdTarget = 0;
  if (state.wheelieHoldTimer > 0 && state.wheelieHoldDuration > 0) {
    state.wheelieHoldTimer = Math.max(0, state.wheelieHoldTimer - dt);
    const p = 1 - state.wheelieHoldTimer / state.wheelieHoldDuration; // 0 -> 1
    // Fast snap up (0..0.14), glorious riding arc with subtle bob (0.14..0.72), smooth slam down (0.72..1.0)
    let env = 1;
    if (p < 0.14) env = p / 0.14;
    else if (p > 0.72) env = Math.max(0, 1 - (p - 0.72) / 0.28);
    const bob = p > 0.12 && p < 0.74 ? Math.sin(p * Math.PI * 5.2) * 0.032 : 0;
    holdTarget = (state.wheelieHoldPeak + bob) * env;
  }

  const target = Math.min(maxAngle, Math.max(holdTarget, torqueDrive * 2.25));
  const springK = state.wheelieHoldTimer > 0 ? 32 : 22;
  const damping = state.wheelieHoldTimer > 0 ? 6.4 : 5.4;
  const force = (target - state.wheelieAngle) * springK - state.wheelieVel * damping;
  state.wheelieVel += force * dt;
  state.wheelieAngle += state.wheelieVel * dt;

  if (state.wheelieAngle < -0.028) {
    state.wheelieAngle = -0.028;
    state.wheelieVel = Math.max(0, state.wheelieVel * -0.22);
  }
  if (state.wheelieAngle > maxAngle) {
    state.wheelieAngle = maxAngle;
    state.wheelieVel = Math.min(0, state.wheelieVel * -0.2);
  }
  if (state.wheelieWasHigh && state.wheelieAngle <= 0.06 && state.wheelieHoldTimer <= 0.08) {
    state.wheelieWasHigh = false;
    state.wheelieJustLanded = true;
  }
}

export function msToMph(ms) {
  return Math.round(ms * 2.23694);
}
