import * as THREE from '../vendor/three.module.js';
import { CARS, CAR_MAP, TRACKS, TRACK_MAP, CRATES, RARITY_INFO, RACE_DISTANCE, TROPHY_MILESTONES, rollCrateReward, getDivision, xpForLevel, streakMultiplier } from './data.js';
import { loadSave, persistSave, resetSave, getCarRequirement, countUpgradeableCars, awardCrate, applyCrateReward, upgradeOrUnlockCar, grantXp, tickMissionEvent, countClaimableProgress, claimMission, claimMilestone } from './save.js';
import { WORLD_UNITS_PER_METER, computeCarStats, createRacerState, stepStaging, stepRace, attemptShift, triggerNitro, msToMph } from './physics.js';
import { generateAiOpponent, stepAiStaging, stepAiRace } from './ai.js';
import { buildCarMesh } from './carBuilder.js';
import { buildTrack, LANE_OFFSET, STRIP_LEN } from './trackBuilder.js';
import { sound } from './audio.js';
import { NetClient } from './net.js';

// ---- DOM Helpers ----
const $ = (id) => document.getElementById(id);

const save = loadSave();
sound.setMuted(save.muted);

// ---- Scene Setup ----
const canvas = $('scene-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 650);
camera.position.set(6, 3.2, -7.8);

const hemiLight = new THREE.HemisphereLight(0xdff3ff, 0x3b4d32, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.9);
sunLight.position.set(36, 62, 18);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 220;
sunLight.shadow.camera.left = -45;
sunLight.shadow.camera.right = 45;
sunLight.shadow.camera.top = 95;
sunLight.shadow.camera.bottom = -35;
scene.add(sunLight);

// Keep sun shadow frustum near the action
scene.add(sunLight.target);

// Showroom pedestal ring under showcase car on Home / Garage
const pedestal = new THREE.Group();
const pedDisc = new THREE.Mesh(
  new THREE.CylinderGeometry(3.35, 3.65, 0.14, 32),
  new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.35, metalness: 0.65 })
);
pedDisc.position.y = -0.02;
pedDisc.receiveShadow = true;
const pedRing = new THREE.Mesh(
  new THREE.TorusGeometry(3.45, 0.065, 8, 48),
  new THREE.MeshBasicMaterial({ color: 0x00e5ff })
);
pedRing.rotation.x = Math.PI / 2;
pedRing.position.y = 0.05;
pedestal.add(pedDisc, pedRing);
pedestal.position.set(0, 0, 2);
scene.add(pedestal);

// ---- Lightweight 3D Particle Pool (tire smoke, sparks, nitro streaks, victory confetti) ----
const particles = [];
const puffGeo = new THREE.DodecahedronGeometry(0.28, 0);
const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.36);

function spawnParticle(pos, vel, colorHex, scale, life, isSpark = false) {
  if (particles.length > 140) return;
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
  const mesh = new THREE.Mesh(isSpark ? sparkGeo : puffGeo, mat);
  mesh.position.copy(pos);
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  particles.push({ mesh, vel, life, maxLife: life, scale, isSpark });
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    p.mesh.position.addScaledVector(p.vel, dt);
    if (!p.isSpark) {
      p.vel.y += 1.2 * dt;
      p.vel.multiplyScalar(0.96);
      p.mesh.scale.setScalar(p.scale * (1 + (1 - p.life / p.maxLife) * 2.1));
    } else {
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.z += dt * 6;
    }
    p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.85);
  }
}

// ---- App State ----
let currentScreen = 'home';
let currentTrack = null;
let loadedTrackId = null;
let garageCarId = save.selectedCar;
let showcaseMesh = null;
let showcaseAngle = -0.65;
let lastGarageDragX = null;

// Active Race State
let mode = 'idle'; // 'idle' | 'staging' | 'racing' | 'post'
let raceType = 'ai'; // 'ai' | 'pvp'
let playerState = null;
let oppState = null;
let playerMesh = null;
let oppMesh = null;
let playerLaneX = LANE_OFFSET;
let oppLaneX = -LANE_OFFSET;
let playerName = save.name;
let oppName = 'AI';
let countdownStartLocal = 0;
let goAtLocal = 0;
let lastCue = '';
let calloutTimer = 0;
let playerShiftFlash = 0;
let oppShiftFlash = 0;
let raceResultShown = false;
let gasHeld = false;
let finishOrbitAngle = 0;
let cameraShake = 0;
let racePerfectShifts = 0;
let raceNitrosUsed = 0;

// PvP state
let pvpRoomCode = null;
let pvpHostId = null;
let pvpReady = false;
let pvpPlayers = [];
let oppNetTarget = { x: 0, v: 0, rpm: 0.14, gear: 1, wheelie: 0, nitro: false };
let pvpMyResult = null;
let pvpOppResult = null;

const net = new NetClient(handleNetEvent);

// ---- Helpers ----
let toastTimeout = null;
function showToast(msg, dur = 2400) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.add('hidden'), dur);
}

function showCallout(text, kind = 'good', dur = 0.85) {
  const el = $('hud-callout');
  el.textContent = text;
  el.className = `hud-callout ${kind}`;
  calloutTimer = dur;
}

function showScreen(name) {
  currentScreen = name;
  ['screen-home', 'screen-garage', 'screen-pvp', 'screen-race', 'screen-result', 'screen-crate', 'screen-progress'].forEach((id) => {
    $(id).classList.remove('active');
  });
  const map = {
    home: 'screen-home',
    garage: 'screen-garage',
    pvp: 'screen-pvp',
    race: 'screen-race',
    result: 'screen-result',
    crate: 'screen-crate',
    progress: 'screen-progress',
  };
  if (map[name]) $(map[name]).classList.add('active');
  const showPed = name === 'home' || name === 'garage' || name === 'pvp' || name === 'crate' || name === 'progress';
  pedestal.visible = showPed;
  $('top-bar').style.display = name === 'race' ? 'none' : 'flex';
}

function ensureTrack(trackId) {
  if (loadedTrackId === trackId && currentTrack) return;
  if (currentTrack) currentTrack.dispose();
  currentTrack = buildTrack(scene, trackId);
  loadedTrackId = trackId;
  // Adjust lighting mood per track
  if (trackId === 'docks') {
    hemiLight.color.setHex(0x8a75ff);
    hemiLight.groundColor.setHex(0x1f2235);
    hemiLight.intensity = 0.85;
    sunLight.color.setHex(0xd6c7ff);
    sunLight.intensity = 1.1;
  } else if (trackId === 'pier') {
    hemiLight.color.setHex(0xffdfc2);
    hemiLight.groundColor.setHex(0x4b5563);
    hemiLight.intensity = 1.05;
    sunLight.color.setHex(0xffc987);
    sunLight.intensity = 2.0;
  } else {
    hemiLight.color.setHex(0xdff3ff);
    hemiLight.groundColor.setHex(0x466335);
    hemiLight.intensity = 1.08;
    sunLight.color.setHex(0xfff4d6);
    sunLight.intensity = 1.9;
  }
}

function clearRaceMeshes() {
  if (playerMesh) {
    scene.remove(playerMesh.root);
    playerMesh = null;
  }
  if (oppMesh) {
    scene.remove(oppMesh.root);
    oppMesh = null;
  }
}

function showShowcaseCar(carId, colorOverride) {
  if (showcaseMesh) {
    scene.remove(showcaseMesh.root);
    showcaseMesh = null;
  }
  const carDef = CAR_MAP[carId] || CARS[0];
  const st = save.cars[carDef.id];
  showcaseMesh = buildCarMesh(carDef, colorOverride || st?.color || carDef.defaultColor);
  showcaseMesh.root.position.set(0, 0, 2);
  scene.add(showcaseMesh.root);
}

// ---- UI Rendering ----
function updateTopBar() {
  $('player-name-label').textContent = save.name;
  $('trophy-count').textContent = save.trophies;
  $('coin-count').textContent = save.coins;
  $('btn-mute').textContent = save.muted ? '🔇' : '🔊';

  const div = getDivision(save.trophies);
  const badge = $('div-badge');
  badge.textContent = div.current.name;
  badge.style.background = div.current.color;
  $('rank-label').textContent = `LVL ${save.rank || 1}`;
  const need = xpForLevel(save.rank || 1);
  $('mini-xp-fill').style.width = `${Math.min(100, Math.round(((save.xp || 0) / need) * 100))}%`;

  const netPill = $('net-pill');
  if (net.connected) {
    netPill.classList.add('online');
    netPill.classList.remove('offline');
    $('net-label').textContent = `${net.onlineCount} ONLINE`;
  } else {
    netPill.classList.remove('online');
    netPill.classList.add('offline');
    $('net-label').textContent = 'AI READY';
  }
}

function renderTrackSelector() {
  const wrap = $('track-selector');
  wrap.innerHTML = '';
  for (const t of TRACKS) {
    const unlocked = save.trophies >= t.unlockTrophies;
    const btn = document.createElement('button');
    btn.className = `track-chip ${save.selectedTrack === t.id ? 'active' : ''} ${unlocked ? '' : 'locked'}`;
    btn.innerHTML = `<strong>${t.name}</strong><small>${unlocked ? `+${t.coinWin} 💰 · +${t.trophyWin} 🏆` : `🔒 ${t.unlockTrophies} 🏆`}</small>`;
    btn.addEventListener('click', () => {
      sound.click();
      if (!unlocked) {
        showToast(`Earn ${t.unlockTrophies} trophies to unlock ${t.name}!`);
        return;
      }
      save.selectedTrack = t.id;
      persistSave(save);
      ensureTrack(t.id);
      renderHome();
    });
    wrap.appendChild(btn);
  }
}

function formatSec(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
}

function renderCrateSlots() {
  const wrap = $('crate-slots');
  wrap.innerHTML = '';
  const now = Date.now();
  save.crates.forEach((slot, idx) => {
    const div = document.createElement('div');
    if (!slot) {
      div.className = 'crate-slot';
      div.innerHTML = `<span>EMPTY</span>`;
      wrap.appendChild(div);
      return;
    }
    const def = CRATES[slot.crateId] || CRATES.wood;
    const leftSec = (slot.readyAt - now) / 1000;
    const ready = leftSec <= 0;
    div.className = `crate-slot filled ${ready ? 'ready' : ''}`;
    div.style.background = `linear-gradient(160deg, ${def.color}cc, ${def.trim})`;
    const icon = def.id === 'champion' ? '👑' : def.id === 'gold' ? '🧰' : def.id === 'silver' ? '🥈' : '📦';
    div.innerHTML = `<span class="c-ico">${icon}</span><span class="c-name">${def.name.toUpperCase()}</span><span class="c-time">${ready ? 'OPEN!' : formatSec(leftSec)}</span>`;
    div.addEventListener('click', () => {
      sound.click();
      if (ready) {
        openCrateSlot(idx);
      } else {
        const skipCost = Math.max(10, Math.round(def.skipCost * Math.min(1, leftSec / Math.max(1, def.durationSec))));
        if (save.coins >= skipCost) {
          save.coins -= skipCost;
          slot.readyAt = Date.now();
          persistSave(save);
          updateTopBar();
          openCrateSlot(idx);
        } else {
          showToast(`Wait ${formatSec(leftSec)} or need ${skipCost} coins to open now!`);
        }
      }
    });
    wrap.appendChild(div);
  });
}

function renderHome() {
  updateTopBar();
  const selCar = CAR_MAP[save.selectedCar] || CARS[0];
  const st = save.cars[selCar.id];
  const track = TRACK_MAP[save.selectedTrack] || TRACKS[0];
  $('home-car-tag').textContent = `${selCar.name} · LVL ${st.level} · Rating ${computeCarStats(selCar, st.level).rating}`;
  $('home-ai-sub').textContent = `${track.name} · +${track.coinWin} 💰`;

  const owned = CARS.filter((c) => save.cars[c.id].unlocked).length;
  $('garage-sub').textContent = `${owned} / ${CARS.length} Cars`;
  const upgCount = countUpgradeableCars(save);
  const badge = $('garage-notif');
  if (upgCount > 0) {
    badge.textContent = upgCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  // Division progress bar & Win Streak tag
  const div = getDivision(save.trophies);
  $('dp-label').textContent = div.next ? `${div.current.name} → ${div.next.name}` : `${div.current.name} (MAX TIER)`;
  $('dp-count').textContent = div.next ? `${save.trophies} / ${div.next.min} 🏆` : `${save.trophies} 🏆`;
  $('dp-fill').style.width = `${div.pct}%`;

  const streakTag = $('home-streak-tag');
  const streak = save.stats.streak || 0;
  if (streak >= 2) {
    const pctBonus = Math.round((streakMultiplier(streak) - 1) * 100);
    streakTag.textContent = `🔥 ${streak} WIN STREAK · +${pctBonus}% COINS`;
    streakTag.classList.remove('hidden');
  } else {
    streakTag.classList.add('hidden');
  }

  // Missions & Trophy Road badges
  const claimable = countClaimableProgress(save);
  const mBadge = $('missions-notif');
  if (claimable.missionsReady > 0) {
    mBadge.textContent = claimable.missionsReady;
    mBadge.classList.remove('hidden');
    $('missions-sub').textContent = `${claimable.missionsReady} Ready!`;
  } else {
    mBadge.classList.add('hidden');
    $('missions-sub').textContent = `${(save.missions || []).length} Active`;
  }
  const rBadge = $('road-notif');
  const nextMs = TROPHY_MILESTONES.find((m) => !(save.claimedMilestones || []).includes(m.id));
  if (claimable.milestonesReady > 0) {
    rBadge.textContent = claimable.milestonesReady;
    rBadge.classList.remove('hidden');
    $('road-sub').textContent = `${claimable.milestonesReady} Ready!`;
  } else {
    rBadge.classList.add('hidden');
    $('road-sub').textContent = nextMs ? `Next: ${nextMs.trophies} 🏆` : 'All Claimed!';
  }

  renderTrackSelector();
  renderCrateSlots();
  ensureTrack(save.selectedTrack);
  clearRaceMeshes();
  showShowcaseCar(save.selectedCar);
  mode = 'idle';
  sound.updateEngine(0, 0, false, false);
}

// ---- GARAGE ----
function renderGarage() {
  updateTopBar();
  const owned = CARS.filter((c) => save.cars[c.id].unlocked).length;
  $('garage-owned-count').textContent = `${owned} / ${CARS.length}`;
  const grid = $('car-grid');
  grid.innerHTML = '';

  for (const car of CARS) {
    const st = save.cars[car.id];
    const req = getCarRequirement(car, st);
    const rar = RARITY_INFO[car.rarity];
    const tile = document.createElement('button');
    tile.className = `car-tile ${garageCarId === car.id ? 'selected' : ''} ${st.unlocked ? '' : 'locked'}`;
    tile.style.borderColor = garageCarId === car.id ? '#fff' : rar.color + '88';

    const pct = req.maxed ? 100 : Math.min(100, Math.round((st.cards / req.cardsNeeded) * 100));
    const canPulse = req.isUnlock ? req.canAct : !req.maxed && req.canAct && save.coins >= req.coinCost;
    tile.innerHTML = `
      ${save.selectedCar === car.id ? '<span class="equipped-dot">ACTIVE</span>' : ''}
      <div class="ct-top">
        <span style="color:${rar.color}">${rar.label}</span>
        <span>${st.unlocked ? `LVL ${st.level}` : 'LOCKED'}</span>
      </div>
      <div class="ct-name">${car.name}</div>
      <div class="ct-bar"><div class="ct-fill ${canPulse ? 'ready' : ''}" style="width:${pct}%"></div></div>
      <div class="ct-foot">
        <span>${req.maxed ? 'MAXED' : `${st.cards} / ${req.cardsNeeded}`}</span>
        <span>${canPulse ? '<span class="up-arrow">▲ READY</span>' : st.unlocked ? `R${computeCarStats(car, st.level).rating}` : '🔒'}</span>
      </div>
    `;
    tile.addEventListener('click', () => {
      sound.click();
      garageCarId = car.id;
      renderGarage();
    });
    grid.appendChild(tile);
  }

  renderCarDetail();
  showShowcaseCar(garageCarId);
}

function renderCarDetail() {
  const car = CAR_MAP[garageCarId] || CARS[0];
  const st = save.cars[car.id];
  const req = getCarRequirement(car, st);
  const stats = computeCarStats(car, st.level);
  const rar = RARITY_INFO[car.rarity];

  const rarEl = $('cd-rarity');
  rarEl.textContent = rar.label;
  rarEl.className = `rarity-pill ${car.rarity}`;
  $('cd-level').textContent = st.unlocked ? `LVL ${st.level} / 8` : 'LOCKED';
  $('cd-name').textContent = car.name;
  $('cd-rating').textContent = `POWER RATING ${stats.rating} · ${car.gears}-SPEED`;

  // Paint swatches
  const swWrap = $('cd-swatches');
  swWrap.innerHTML = '';
  for (const hex of car.colors) {
    const b = document.createElement('button');
    b.className = `swatch ${st.color === hex ? 'active' : ''}`;
    b.style.background = hex;
    b.addEventListener('click', () => {
      sound.click();
      st.color = hex;
      persistSave(save);
      if (showcaseMesh) showcaseMesh.setColor(hex);
      renderCarDetail();
    });
    swWrap.appendChild(b);
  }

  // Stat bars
  const statRows = [
    ['POWER', stats.power, 165],
    ['GRIP', stats.grip, 155],
    ['NITRO', stats.nitro, 165],
    ['TOP SPEED', stats.topSpeed, 158],
  ];
  $('cd-stats').innerHTML = statRows
    .map(
      ([label, val, max]) => `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, (val / max) * 100)}%"></div></div>
      <span class="stat-val">${val}</span>
    </div>`
    )
    .join('');

  if (req.maxed) {
    $('cd-prog-label').textContent = 'FULLY UPGRADED';
    $('cd-prog-count').textContent = 'MAX';
    $('cd-prog-fill').style.width = '100%';
  } else {
    $('cd-prog-label').textContent = req.isUnlock ? 'CARDS TO UNLOCK' : `CARDS TO LVL ${st.level + 1}`;
    $('cd-prog-count').textContent = `${st.cards} / ${req.cardsNeeded}`;
    $('cd-prog-fill').style.width = `${Math.min(100, (st.cards / req.cardsNeeded) * 100)}%`;
  }

  const upgBtn = $('btn-car-upgrade');
  if (req.maxed) {
    upgBtn.textContent = 'MAX LEVEL';
    upgBtn.disabled = true;
  } else if (req.isUnlock) {
    upgBtn.textContent = req.canAct ? 'UNLOCK CAR (FREE!)' : `COLLECT ${req.cardsNeeded - st.cards} MORE CARDS`;
    upgBtn.disabled = !req.canAct;
  } else {
    upgBtn.textContent = `UPGRADE TO LVL ${st.level + 1} · ${req.coinCost} 💰`;
    upgBtn.disabled = !(req.canAct && save.coins >= req.coinCost);
  }

  const selBtn = $('btn-car-select');
  if (!st.unlocked) {
    selBtn.textContent = 'LOCKED';
    selBtn.disabled = true;
  } else if (save.selectedCar === car.id) {
    selBtn.textContent = 'EQUIPPED ✓';
    selBtn.disabled = true;
  } else {
    selBtn.textContent = 'SELECT FOR RACE';
    selBtn.disabled = false;
  }
}

// ---- CRATE OPENING ----
let pendingCrateReward = null;
let lastRaceCrate = null;
let crateReturnScreen = 'home';

function startCrateOpening(crateId, returnTo = 'home') {
  const def = CRATES[crateId] || CRATES.wood;
  pendingCrateReward = rollCrateReward(def.id, save);
  crateReturnScreen = returnTo;

  $('crate-modal-title').textContent = def.name.toUpperCase();
  $('crate-box').textContent = def.id === 'champion' ? '👑' : def.id === 'gold' ? '🧰' : def.id === 'silver' ? '🥈' : '📦';
  $('crate-stage').classList.remove('hidden');
  $('crate-rewards').classList.add('hidden');
  $('crate-rewards').innerHTML = '';
  $('btn-crate-done').classList.add('hidden');
  showScreen('crate');
}

function openCrateSlot(idx) {
  const slot = save.crates[idx];
  if (!slot) return;
  save.crates[idx] = null;
  persistSave(save);
  startCrateOpening(slot.crateId, 'home');
}

function stowUnopenedRaceCrate() {
  if (!lastRaceCrate) return;
  const idx = awardCrate(save, lastRaceCrate.id);
  if (idx >= 0) {
    showToast(`${lastRaceCrate.name} saved to your Home crate slots!`);
  }
  lastRaceCrate = null;
}

function revealCrate() {
  if (!pendingCrateReward) return;
  const reward = pendingCrateReward;
  pendingCrateReward = null;
  const unlockedNow = applyCrateReward(save, reward);
  tickMissionEvent(save, 'crate', 1);
  sound.cardReveal('rare');

  $('crate-stage').classList.add('hidden');
  const wrap = $('crate-rewards');
  wrap.classList.remove('hidden');
  wrap.innerHTML = '';

  const coinEl = document.createElement('div');
  coinEl.className = 'loot-card rare';
  coinEl.innerHTML = `<span>COINS</span><strong>💰</strong><span class="amt">+${reward.coins}</span>`;
  wrap.appendChild(coinEl);

  reward.cardBundles.forEach((b, i) => {
    const car = CAR_MAP[b.carId];
    const isNew = unlockedNow.includes(b.carId);
    setTimeout(() => {
      sound.cardReveal(car.rarity);
      const card = document.createElement('div');
      card.className = `loot-card ${car.rarity}`;
      card.innerHTML = `
        ${isNew ? '<span class="new-tag">UNLOCKED!</span>' : `<span style="font-size:10px;color:${RARITY_INFO[car.rarity].color};font-weight:900">${RARITY_INFO[car.rarity].label}</span>`}
        <strong>${car.shortName}</strong>
        <span class="amt">+${b.amount}</span>
        <span style="font-size:10px;color:#cbd5e1">CARDS</span>
      `;
      wrap.appendChild(card);
      if (i === reward.cardBundles.length - 1) {
        $('btn-crate-done').classList.remove('hidden');
      }
    }, 180 * (i + 1));
  });
}

// ---- RACE LIFECYCLE ----
function startAiRace() {
  sound.unlock();
  sound.click();
  raceType = 'ai';
  const trackId = save.selectedTrack;
  const carDef = CAR_MAP[save.selectedCar] || CARS[0];
  const st = save.cars[carDef.id];
  const aiOpp = generateAiOpponent(trackId, carDef, st.level, save.trophies);

  setupRaceScene({
    trackId,
    pState: createRacerState(carDef, st.level, true),
    pColor: st.color,
    pName: save.name,
    pLane: LANE_OFFSET,
    oState: aiOpp,
    oColor: aiOpp.ai.color,
    oName: aiOpp.ai.name,
    oLane: -LANE_OFFSET,
    goAtMs: performance.now() + 3300,
    isLocalClock: true,
  });
}

function startPvpRaceFromServer(msg) {
  raceType = 'pvp';
  const carDef = CAR_MAP[save.selectedCar] || CARS[0];
  const st = save.cars[carDef.id];
  const opp = msg.opponent || { name: 'Rival', carId: 'bug', level: 1, color: '#ff595e' };
  const oppDef = CAR_MAP[opp.carId] || CARS[0];

  pvpMyResult = null;
  pvpOppResult = null;
  oppNetTarget = { x: 0, v: 0, rpm: 0.14, gear: 1, wheelie: 0, nitro: false };

  const localGoOffset = msg.goAt - net.serverNow();
  setupRaceScene({
    trackId: msg.trackId || save.selectedTrack,
    pState: createRacerState(carDef, st.level, true),
    pColor: st.color,
    pName: save.name,
    pLane: msg.lane === 0 ? LANE_OFFSET : -LANE_OFFSET,
    oState: createRacerState(oppDef, opp.level || 1, false),
    oColor: opp.color || oppDef.defaultColor,
    oName: opp.name || 'Rival',
    oLane: msg.lane === 0 ? -LANE_OFFSET : LANE_OFFSET,
    goAtMs: performance.now() + Math.max(1200, localGoOffset),
    isLocalClock: true,
  });
}

function setupRaceScene({ trackId, pState, pColor, pName, pLane, oState, oColor, oName, oLane, goAtMs }) {
  ensureTrack(trackId);
  if (showcaseMesh) {
    scene.remove(showcaseMesh.root);
    showcaseMesh = null;
  }
  clearRaceMeshes();

  playerState = pState;
  oppState = oState;
  playerLaneX = pLane;
  oppLaneX = oLane;
  playerName = pName;
  oppName = oName;
  playerMesh = buildCarMesh(pState.carDef, pColor);
  oppMesh = buildCarMesh(oState.carDef, oColor);
  playerMesh.root.position.set(pLane, 0, 0);
  oppMesh.root.position.set(oLane, 0, 0);
  scene.add(playerMesh.root, oppMesh.root);

  countdownStartLocal = performance.now();
  goAtLocal = goAtMs;
  lastCue = '';
  calloutTimer = 0;
  playerShiftFlash = 0;
  oppShiftFlash = 0;
  raceResultShown = false;
  gasHeld = false;
  racePerfectShifts = 0;
  raceNitrosUsed = 0;
  mode = 'staging';
  currentTrack.setTreeState('ready');

  $('hud-you-name').textContent = pName.toUpperCase();
  $('hud-opp-name').textContent = oName.toUpperCase();
  $('hud-banner').classList.add('hidden');
  $('hud-callout').classList.add('hidden');
  $('btn-gas').classList.remove('active');
  $('btn-shift').classList.remove('ready-glow');
  $('btn-nitro').classList.remove('firing');

  showScreen('race');
  sound.stopEngine();
  sound.startEngine(pState.carDef.engineSound);
}

function finishLocalRace() {
  if (raceType === 'ai') {
    const win = !oppState.finished || playerState.finishTime < oppState.finishTime;
    const tie = oppState.finished && Math.abs(playerState.finishTime - oppState.finishTime) < 0.002;
    showResults(tie ? 'tie' : win ? 'win' : 'lose', playerState.finishTime, oppState.finished ? oppState.finishTime : playerState.finishTime + 0.8);
  } else {
    // Report finish to server and wait for authoritative result
    net.send({
      type: 'finished',
      finishTime: playerState.finishTime,
      topSpeed: msToMph(playerState.topSpeedMs),
      reactionTime: playerState.reactionTime || 0,
      perfectShifts: playerState.perfectShifts,
      wheelieDist: Math.round(playerState.wheelieDist),
    });
    pvpMyResult = { finishTime: playerState.finishTime };
    showCallout('FINISH! WAITING...', 'good', 2.0);
  }
}

function showResults(outcome, youTime, oppTime) {
  if (raceResultShown) return;
  raceResultShown = true;
  mode = 'post';
  finishOrbitAngle = 0;
  sound.updateEngine(0.14, 0, false, false);

  const track = TRACK_MAP[loadedTrackId] || TRACKS[0];
  let coinGain = track.coinLoss;
  let trophyDelta = -track.trophyLoss;
  let crateAwarded = null;
  let xpGain = 8;
  let streakMult = 1.0;

  if (outcome === 'win') {
    sound.victory();
    save.stats.wins += 1;
    save.stats.streak += 1;
    streakMult = streakMultiplier(save.stats.streak);
    coinGain = Math.round((track.coinWin + (raceType === 'pvp' ? 50 : 0)) * streakMult);
    trophyDelta = track.trophyWin + (raceType === 'pvp' ? 8 : 0);
    xpGain = 55 + (raceType === 'pvp' ? 25 : 0) + Math.min(20, playerState.perfectShifts * 4);
    if (raceType === 'pvp') save.stats.pvpWins += 1;
    const roll = Math.random() + (save.stats.streak >= 3 ? 0.16 : 0);
    const cTier = roll > 0.9 ? 'champion' : roll > 0.65 ? 'gold' : track.crateTier;
    crateAwarded = CRATES[cTier];
    // Victory confetti!
    for (let i = 0; i < 32; i++) {
      spawnParticle(
        new THREE.Vector3(playerLaneX + (Math.random() - 0.5) * 3, 2.8, STRIP_LEN + (Math.random() - 0.5) * 4),
        new THREE.Vector3((Math.random() - 0.5) * 7, 4 + Math.random() * 6, (Math.random() - 0.5) * 7),
        [0xffbe0b, 0x00f0ff, 0xff2a85, 0x4ade80][i % 4],
        0.9,
        1.9,
        true
      );
    }
  } else if (outcome === 'tie') {
    coinGain = Math.round(track.coinWin * 0.45);
    trophyDelta = 2;
    xpGain = 22;
    crateAwarded = CRATES.wood;
    sound.victory();
  } else {
    sound.defeat();
    save.stats.streak = 0;
    coinGain = track.coinLoss;
    xpGain = 8;
    // Crates & mission progress require winning!
    crateAwarded = null;
  }
  lastRaceCrate = crateAwarded;

  save.stats.races += 1;
  save.coins += coinGain;
  save.trophies = Math.max(0, save.trophies + trophyDelta);
  if (!save.stats.bestTime || youTime < save.stats.bestTime) save.stats.bestTime = youTime;
  const mph = msToMph(playerState.topSpeedMs);
  if (mph > save.stats.bestSpeed) save.stats.bestSpeed = mph;

  // Missions only advance when you WIN!
  if (outcome === 'win') {
    tickMissionEvent(save, 'race', 1);
    tickMissionEvent(save, 'win', 1);
    if (playerState.launchQuality === 'perfect') tickMissionEvent(save, 'plaunch', 1);
    if (racePerfectShifts > 0) tickMissionEvent(save, 'pshift', racePerfectShifts);
    if (raceNitrosUsed > 0) tickMissionEvent(save, 'nitro', raceNitrosUsed);
  }
  const xpInfo = grantXp(save, xpGain);
  const claimable = countClaimableProgress(save);
  persistSave(save);

  const ban = $('res-banner');
  ban.textContent = outcome === 'win' ? 'VICTORY!' : outcome === 'tie' ? 'PHOTO FINISH!' : 'DEFEAT';
  ban.className = `res-banner ${outcome}`;
  $('res-you-name').textContent = playerName.toUpperCase();
  $('res-opp-name').textContent = oppName.toUpperCase();
  $('res-you-time').textContent = `${youTime.toFixed(3)}s`;
  $('res-opp-time').textContent = oppTime ? `${oppTime.toFixed(3)}s` : 'DNF';
  $('res-speed').textContent = `${mph} MPH`;
  $('res-react').textContent = `${(playerState.reactionTime ?? 0).toFixed(2)}s`;
  $('res-shifts').textContent = playerState.perfectShifts;
  $('res-wheelie').textContent = `${Math.round(playerState.wheelieDist)}m`;

  const rw = $('res-rewards');
  rw.innerHTML = `<span class="reward-chip">+${coinGain} 💰</span><span class="reward-chip">${trophyDelta >= 0 ? '+' : ''}${trophyDelta} 🏆</span>`;
  if (outcome === 'win' && save.stats.streak >= 2) {
    rw.innerHTML += `<span class="reward-chip">🔥 ${save.stats.streak} STREAK (${streakMult}x)</span>`;
  }
  if (crateAwarded) {
    rw.innerHTML += `<span class="reward-chip">📦 ${crateAwarded.name} READY!</span>`;
  }
  if (xpInfo.leveledUp) {
    rw.innerHTML += `<span class="reward-chip">⭐ LVL ${xpInfo.newRank}! (+${xpInfo.bonusCoins} 💰)</span>`;
  }
  if (claimable.total > 0) {
    rw.innerHTML += `<span class="reward-chip">🎯 ${claimable.total} REWARD${claimable.total > 1 ? 'S' : ''} READY</span>`;
  }

  $('res-rank-label').textContent = xpInfo.leveledUp ? `LEVEL UP! → LVL ${xpInfo.newRank}` : `RACER LVL ${save.rank}`;
  $('res-xp-gain').textContent = `+${xpGain} XP (${xpInfo.xp}/${xpInfo.xpNeed})`;
  $('res-xp-fill').style.width = `${xpInfo.xpPct}%`;

  if (outcome === 'lose') {
    rw.innerHTML += `<span class="reward-chip">WIN TO EARN CRATE & MISSIONS!</span>`;
  }
  const crateBtn = $('btn-res-crate');
  if (crateAwarded) {
    crateBtn.textContent = `OPEN ${crateAwarded.name.toUpperCase()} 📦`;
    crateBtn.disabled = false;
    crateBtn.classList.remove('hidden');
  } else {
    crateBtn.classList.add('hidden');
  }

  $('btn-res-rematch').textContent = raceType === 'pvp' ? 'REMATCH' : 'RACE AGAIN';
  $('btn-res-rematch').disabled = false;
  showScreen('result');
}

// ---- CONTROLS ----
function setGas(held) {
  gasHeld = held;
  $('btn-gas').classList.toggle('active', held);
  if (held) sound.unlock();
}

function doShift() {
  if (mode !== 'racing' || !playerState) return;
  const res = attemptShift(playerState);
  if (res) {
    showCallout(res.label, res.kind, 0.72);
    playerShiftFlash = 0.24;
    sound.shiftPop(res.kind === 'perfect');
    // Exhaust shift backfire spark burst
    const sCol = res.kind === 'perfect' ? 0x00f0ff : 0xff9f1c;
    const pz = playerState.x * WORLD_UNITS_PER_METER - 2.3;
    for (let i = 0; i < (res.kind === 'perfect' ? 10 : 5); i++) {
      spawnParticle(
        new THREE.Vector3(playerLaneX + (Math.random() - 0.5) * 1.1, 0.48, pz),
        new THREE.Vector3((Math.random() - 0.5) * 3, 0.8 + Math.random() * 1.8, -5 - Math.random() * 5),
        sCol,
        0.55,
        0.32,
        true
      );
    }
    if (res.kind === 'perfect') {
      cameraShake = 0.18;
      racePerfectShifts += 1;
    }
  }
}

function doNitro() {
  if (mode !== 'racing' || !playerState) return;
  if (triggerNitro(playerState)) {
    showCallout('NITRO BOOST!', 'nitro', 0.85);
    sound.nitroBurst();
    cameraShake = 0.28;
    raceNitrosUsed += 1;
  }
}

// Keyboard bindings
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (['Space', 'ArrowUp', 'ArrowRight'].includes(e.code) && currentScreen === 'race') {
    e.preventDefault();
  }
  if (currentScreen !== 'race') return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') setGas(true);
  if (e.code === 'Space' || e.code === 'ArrowRight' || e.code === 'KeyE' || e.code === 'KeyD') doShift();
  if (e.code === 'KeyN' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyF') doNitro();
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') setGas(false);
});
window.addEventListener('blur', () => setGas(false));

// On-screen pedals/buttons (mouse + touch)
const gasBtn = $('btn-gas');
gasBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setGas(true); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => gasBtn.addEventListener(ev, () => setGas(false)));
$('btn-shift').addEventListener('pointerdown', (e) => { e.preventDefault(); doShift(); });
$('btn-nitro').addEventListener('pointerdown', (e) => { e.preventDefault(); doNitro(); });

// Garage drag rotation on canvas
canvas.addEventListener('pointerdown', (e) => {
  if (currentScreen === 'home' || currentScreen === 'garage') lastGarageDragX = e.clientX;
});
window.addEventListener('pointermove', (e) => {
  if (lastGarageDragX !== null) {
    showcaseAngle += (e.clientX - lastGarageDragX) * 0.009;
    lastGarageDragX = e.clientX;
  }
});
window.addEventListener('pointerup', () => { lastGarageDragX = null; });

// ---- HUD & Menu Buttons ----
$('btn-race-ai').addEventListener('click', startAiRace);
$('btn-garage').addEventListener('click', () => {
  sound.click();
  garageCarId = save.selectedCar;
  renderGarage();
  showScreen('garage');
});
$('btn-garage-back').addEventListener('click', () => {
  sound.click();
  renderHome();
  showScreen('home');
});
$('btn-car-upgrade').addEventListener('click', () => {
  const res = upgradeOrUnlockCar(save, garageCarId);
  if (res.ok) {
    tickMissionEvent(save, 'upgrade', 1);
    sound.upgrade();
    showToast(res.unlocked ? `${CAR_MAP[garageCarId].name} UNLOCKED!` : `${CAR_MAP[garageCarId].name} upgraded to LVL ${res.level}!`);
    if (res.unlocked) {
      save.selectedCar = garageCarId;
      persistSave(save);
    }
    renderGarage();
  }
});
$('btn-car-select').addEventListener('click', () => {
  if (save.cars[garageCarId]?.unlocked) {
    sound.click();
    save.selectedCar = garageCarId;
    persistSave(save);
    showToast(`${CAR_MAP[garageCarId].name} selected!`);
    renderGarage();
  }
});

$('crate-stage').addEventListener('click', revealCrate);
$('btn-crate-done').addEventListener('click', () => {
  sound.click();
  updateTopBar();
  if (crateReturnScreen === 'result') {
    showScreen('result');
  } else if (crateReturnScreen === 'progress') {
    renderProgressModal();
    showScreen('progress');
  } else {
    renderHome();
    showScreen('home');
  }
});

// ---- PROGRESSION MODAL (MISSIONS & TROPHY ROAD) ----
let progressTab = 'missions';

function openProgressModal(tab = 'missions') {
  progressTab = tab;
  renderProgressModal();
  showScreen('progress');
}

function renderProgressModal() {
  updateTopBar();
  $('tab-missions').classList.toggle('active', progressTab === 'missions');
  $('tab-road').classList.toggle('active', progressTab === 'road');
  $('panel-missions').classList.toggle('hidden', progressTab !== 'missions');
  $('panel-road').classList.toggle('hidden', progressTab !== 'road');

  // Render active missions
  const mWrap = $('panel-missions');
  mWrap.innerHTML = '';
  (save.missions || []).forEach((m, idx) => {
    const ready = m.progress >= m.target;
    const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
    const el = document.createElement('div');
    el.className = `prog-item ${ready ? 'ready' : ''}`;
    el.innerHTML = `
      <div class="pi-info">
        <div class="pi-title">${m.label} (${m.progress}/${m.target})</div>
        <div class="pi-reward">+${m.coins} 💰 · +${m.xp} XP${m.crate ? ` · 📦 ${CRATES[m.crate].name}` : ''}</div>
        <div class="pi-bar"><div class="pi-fill" style="width:${pct}%"></div></div>
      </div>
      <button class="pi-btn ${ready ? 'claim' : ''}" ${ready ? '' : 'disabled'}>${ready ? 'CLAIM!' : `${pct}%`}</button>
    `;
    if (ready) {
      el.querySelector('button').addEventListener('click', () => {
        const res = claimMission(save, idx);
        if (!res) return;
        sound.upgrade();
        showToast(res.xpInfo.leveledUp ? `Mission claimed! LEVEL UP → LVL ${res.xpInfo.newRank}!` : `Claimed +${res.coins} coins & +${res.xp} XP!`);
        if (res.crateId) startCrateOpening(res.crateId, 'progress');
        else renderProgressModal();
      });
    }
    mWrap.appendChild(el);
  });

  // Render Trophy Road
  const rWrap = $('panel-road');
  rWrap.innerHTML = '';
  for (const ms of TROPHY_MILESTONES) {
    const claimed = (save.claimedMilestones || []).includes(ms.id);
    const unlocked = save.trophies >= ms.trophies;
    const ready = unlocked && !claimed;
    const carDef = ms.carId ? CAR_MAP[ms.carId] : null;
    const el = document.createElement('div');
    el.className = `prog-item ${ready ? 'ready' : ''} ${claimed ? 'claimed' : ''}`;
    el.innerHTML = `
      <div class="pi-info">
        <div class="pi-title">${ms.trophies} 🏆 · ${ms.label}</div>
        <div class="pi-reward">+${ms.coins} 💰${carDef ? ` · +${ms.cards} ${carDef.shortName} Cards` : ''}${ms.crate ? ` · 📦 ${CRATES[ms.crate].name}` : ''}</div>
      </div>
      <button class="pi-btn ${ready ? 'claim' : ''}" ${ready ? '' : 'disabled'}>${claimed ? 'DONE ✓' : ready ? 'CLAIM!' : `${save.trophies}/${ms.trophies}`}</button>
    `;
    if (ready) {
      el.querySelector('button').addEventListener('click', () => {
        const res = claimMilestone(save, ms.id);
        if (!res) return;
        sound.upgrade();
        showToast(res.unlockedCar ? `Unlocked ${res.unlockedCar}!` : `Claimed ${ms.label} rewards!`);
        if (res.crateId) startCrateOpening(res.crateId, 'progress');
        else renderProgressModal();
      });
    }
    rWrap.appendChild(el);
  }
}

$('btn-rank-pill').addEventListener('click', () => { sound.click(); openProgressModal('missions'); });
$('home-div-card').addEventListener('click', () => { sound.click(); openProgressModal('road'); });
$('btn-open-missions').addEventListener('click', () => { sound.click(); openProgressModal('missions'); });
$('btn-open-road').addEventListener('click', () => { sound.click(); openProgressModal('road'); });
$('btn-progress-close').addEventListener('click', () => { sound.click(); renderHome(); showScreen('home'); });
$('tab-missions').addEventListener('click', () => { sound.click(); progressTab = 'missions'; renderProgressModal(); });
$('tab-road').addEventListener('click', () => { sound.click(); progressTab = 'road'; renderProgressModal(); });

$('btn-mute').addEventListener('click', () => {
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  persistSave(save);
  updateTopBar();
});
$('btn-reset').addEventListener('click', () => {
  if (!confirm('Reset all coins, trophies, crates, and car cards?')) return;
  Object.assign(save, resetSave());
  garageCarId = save.selectedCar;
  showToast('Progress reset!');
  renderHome();
  showScreen('home');
});
$('btn-profile').addEventListener('click', () => {
  const n = prompt('Enter your racer name (max 16 chars):', save.name);
  if (n && n.trim()) {
    save.name = n.trim().slice(0, 16);
    persistSave(save);
    updateTopBar();
    sendLoadout();
  }
});

$('btn-race-exit').addEventListener('click', () => {
  sound.click();
  setGas(false);
  if (raceType === 'pvp') net.send({ type: 'leave_room' });
  sound.updateEngine(0, 0, false, false);
  renderHome();
  showScreen('home');
});

$('btn-res-crate').addEventListener('click', () => {
  if (!lastRaceCrate) return;
  sound.click();
  const c = lastRaceCrate;
  lastRaceCrate = null;
  $('btn-res-crate').textContent = 'CRATE OPENED ✓';
  $('btn-res-crate').disabled = true;
  startCrateOpening(c.id, 'result');
});
$('btn-res-rematch').addEventListener('click', () => {
  sound.click();
  stowUnopenedRaceCrate();
  if (raceType === 'pvp' && pvpRoomCode) {
    net.send({ type: 'rematch' });
    $('btn-res-rematch').textContent = 'WAITING...';
    $('btn-res-rematch').disabled = true;
    showToast('Rematch request sent!');
  } else {
    startAiRace();
  }
});
$('btn-res-garage').addEventListener('click', () => {
  sound.click();
  stowUnopenedRaceCrate();
  garageCarId = save.selectedCar;
  clearRaceMeshes();
  renderGarage();
  showScreen('garage');
});
$('btn-res-home').addEventListener('click', () => {
  sound.click();
  stowUnopenedRaceCrate();
  if (raceType === 'pvp') net.send({ type: 'leave_room' });
  renderHome();
  showScreen('home');
});

// ---- PvP UI & Events ----
function getLoadout() {
  const st = save.cars[save.selectedCar] || { level: 1, color: '#ff6b1a' };
  return {
    name: save.name,
    carId: save.selectedCar,
    level: st.level,
    color: st.color,
    trophies: save.trophies,
    trackId: save.selectedTrack,
  };
}
function sendLoadout() {
  net.send({ type: 'update_loadout', ...getLoadout() });
}

function setPvpBanner(text, isErr = false) {
  const el = $('pvp-status-banner');
  el.textContent = text;
  el.classList.toggle('err', isErr);
}

function setPvpView(view) {
  $('pvp-mode-pick').classList.toggle('hidden', view !== 'pick');
  $('pvp-searching').classList.toggle('hidden', view !== 'search');
  $('pvp-room').classList.toggle('hidden', view !== 'room');
}

function renderPvpRoom() {
  $('room-code-value').textContent = pvpRoomCode || '----';
  const me = pvpPlayers.find((p) => p.id === net.playerId);
  const opp = pvpPlayers.find((p) => p.id !== net.playerId);
  const youCard = $('pvp-you-card');
  const oppCard = $('pvp-opp-card');

  const myCar = CAR_MAP[save.selectedCar] || CARS[0];
  youCard.className = `fighter-card ${me?.ready ? 'ready' : ''}`;
  youCard.innerHTML = `<div class="fc-name">${save.name}</div><div class="fc-sub">${myCar.shortName} · LVL ${save.cars[myCar.id].level}</div>${me?.ready ? '<div class="fc-badge">READY ✓</div>' : ''}`;

  if (opp) {
    const oc = CAR_MAP[opp.carId] || CARS[0];
    oppCard.className = `fighter-card ${opp.ready ? 'ready' : ''}`;
    oppCard.innerHTML = `<div class="fc-name">${opp.name}</div><div class="fc-sub">${oc.shortName} · LVL ${opp.level} · 🏆${opp.trophies}</div>${opp.ready ? '<div class="fc-badge">READY ✓</div>' : ''}`;
  } else {
    oppCard.className = 'fighter-card waiting';
    oppCard.innerHTML = `Waiting for opponent...<div class="fc-sub">Share code <b>${pvpRoomCode}</b></div>`;
  }

  pvpReady = Boolean(me?.ready);
  $('btn-pvp-ready').textContent = pvpReady ? 'CANCEL READY' : 'READY TO RACE';
  $('btn-pvp-ready').disabled = !opp;
}

$('btn-pvp').addEventListener('click', () => {
  sound.click();
  net.connect();
  setPvpView('pick');
  setPvpBanner(net.connected ? `${net.onlineCount} racer(s) online · Pick Quick Match or Private Room!` : 'Connecting to PvP server...');
  showScreen('pvp');
});
$('btn-pvp-close').addEventListener('click', () => {
  sound.click();
  net.send({ type: 'cancel_match' });
  if (pvpRoomCode) net.send({ type: 'leave_room' });
  pvpRoomCode = null;
  renderHome();
  showScreen('home');
});
$('btn-pvp-quick').addEventListener('click', () => {
  if (!net.connected) {
    setPvpBanner('Server offline. Run start.bat (node server.js) to enable online PvP!', true);
    return;
  }
  sound.click();
  setPvpView('search');
  net.send({ type: 'find_match', ...getLoadout() });
});
$('btn-pvp-cancel').addEventListener('click', () => {
  net.send({ type: 'cancel_match' });
  setPvpView('pick');
});
$('btn-pvp-create').addEventListener('click', () => {
  if (!net.connected) {
    setPvpBanner('Server offline. Run start.bat (node server.js) first!', true);
    return;
  }
  sound.click();
  net.send({ type: 'create_room', ...getLoadout() });
});
$('btn-pvp-join').addEventListener('click', () => {
  const code = $('input-room-code').value.trim().toUpperCase();
  if (!code) { setPvpBanner('Enter a room code first.', true); return; }
  if (!net.connected) { setPvpBanner('Server offline. Run start.bat first!', true); return; }
  sound.click();
  net.send({ type: 'join_room', code, ...getLoadout() });
});
$('btn-copy-code').addEventListener('click', () => {
  if (!pvpRoomCode) return;
  navigator.clipboard?.writeText(pvpRoomCode).catch(() => {});
  showToast(`Copied room code ${pvpRoomCode}!`);
});
$('btn-pvp-ready').addEventListener('click', () => {
  sound.click();
  net.send({ type: 'set_ready', ready: !pvpReady });
});
$('btn-pvp-leave').addEventListener('click', () => {
  net.send({ type: 'leave_room' });
  pvpRoomCode = null;
  setPvpView('pick');
});

function handleNetEvent(msg) {
  switch (msg.type) {
    case 'connected':
    case 'welcome':
      updateTopBar();
      net.send({ type: 'hello', ...getLoadout() });
      if (currentScreen === 'pvp') {
        setPvpBanner(`${net.onlineCount} racer(s) online · Pick Quick Match or Private Room!`);
      }
      break;
    case 'online_count':
      updateTopBar();
      break;
    case 'offline':
    case 'disconnected':
      updateTopBar();
      if (currentScreen === 'pvp') setPvpBanner('Offline mode — run node server.js for real-time PvP.', true);
      if (currentScreen === 'race' && raceType === 'pvp' && mode !== 'post') {
        showToast('Disconnected from PvP server.');
        renderHome();
        showScreen('home');
      }
      break;
    case 'room_created':
      pvpRoomCode = msg.code;
      setPvpView('room');
      setPvpBanner('Room created! Share code with a friend or open another tab.');
      break;
    case 'room_error':
      setPvpBanner(msg.message || 'Could not join room.', true);
      break;
    case 'room_update':
      pvpRoomCode = msg.code;
      pvpHostId = msg.hostId;
      pvpPlayers = msg.players || [];
      if (currentScreen === 'pvp') {
        setPvpView('room');
        renderPvpRoom();
      }
      break;
    case 'opponent_left':
      showToast(`${msg.name || 'Opponent'} left the room.`);
      if (currentScreen === 'race' && raceType === 'pvp' && mode !== 'post') {
        showResults('win', playerState?.finishTime || 9.0, null);
      } else if (currentScreen === 'pvp') {
        renderPvpRoom();
      }
      break;
    case 'race_countdown':
      startPvpRaceFromServer(msg);
      break;
    case 'opp_telemetry':
      oppNetTarget = {
        x: msg.x,
        v: msg.v,
        rpm: msg.rpm,
        gear: msg.gear,
        wheelie: msg.wheelie,
        nitro: msg.nitro,
      };
      break;
    case 'opp_finished':
      pvpOppResult = msg.result;
      if (oppState) {
        oppState.finished = true;
        oppState.finishTime = msg.result.finishTime;
      }
      break;
    case 'race_result':
      if (raceType === 'pvp' && !raceResultShown) {
        const myRes = msg.results?.[net.playerId];
        const oppEntry = Object.entries(msg.results || {}).find(([pid]) => pid !== net.playerId)?.[1];
        const outcome = msg.winnerId === 'tie' ? 'tie' : msg.winnerId === net.playerId ? 'win' : 'lose';
        showResults(outcome, myRes?.finishTime || playerState?.finishTime || 99, oppEntry?.finishTime || null);
      }
      break;
  }
}

// ---- HUD Update ----
function updateRaceHud() {
  if (!playerState || !oppState) return;
  const pctYou = Math.min(100, (playerState.x / RACE_DISTANCE) * 100);
  const pctOpp = Math.min(100, (oppState.x / RACE_DISTANCE) * 100);
  $('hud-you-pip').style.left = `${pctYou}%`;
  $('hud-opp-pip').style.left = `${pctOpp}%`;
  $('hud-dist').textContent = Math.min(RACE_DISTANCE, Math.round(playerState.x));
  $('hud-gear').textContent = playerState.gear;
  $('hud-speed').textContent = msToMph(playerState.v);

  // Rotate SVG tach needle (-82deg idle -> +82deg redline)
  const clampedRpm = Math.max(0, Math.min(1.03, playerState.rpm));
  const deg = -82 + clampedRpm * 164;
  $('tach-needle').setAttribute('transform', `rotate(${deg.toFixed(1)} 110 118)`);

  // Highlight launch green zone vs shift green zone
  const zone = $('tach-zone');
  if (mode === 'staging') {
    zone.setAttribute('d', 'M 134 33 A 88 88 0 0 1 172 56'); // ~0.70..0.87
  } else {
    zone.setAttribute('d', 'M 161 45 A 88 88 0 0 1 189 79'); // ~0.80..0.95
  }

  // Shift button glow when inside sweet spot
  const readyShift = mode === 'racing' && playerState.gear < playerState.stats.gears && playerState.rpm >= 0.78;
  $('btn-shift').classList.toggle('ready-glow', readyShift);

  // Tach cue badge
  const cueEl = $('tach-cue');
  if (mode === 'staging') {
    const inGreen = playerState.rpm >= 0.66 && playerState.rpm <= 0.89;
    cueEl.textContent = inGreen ? '★ HOLD! PERFECT RPM ★' : playerState.rpm > 0.89 ? 'TOO HIGH! EASE OFF' : 'HOLD GAS → GREEN';
    cueEl.className = `tach-cue ${inGreen ? 'hot' : ''}`;
  } else if (mode === 'racing') {
    if (readyShift) {
      cueEl.textContent = '▲ SHIFT NOW! ▲';
      cueEl.className = 'tach-cue hot';
    } else if (playerState.wheelieAngle > 0.18) {
      cueEl.textContent = '🔥 WHEELIE!';
      cueEl.className = 'tach-cue hot';
    } else {
      cueEl.textContent = '';
      cueEl.className = 'tach-cue';
    }
  } else {
    cueEl.textContent = '';
    cueEl.className = 'tach-cue';
  }

  // Live gap & reaction chip
  const gapEl = $('hud-gap');
  if (mode === 'racing' && playerState.launched) {
    const diffM = playerState.x - oppState.x;
    const avgV = Math.max(18, (playerState.v + oppState.v) * 0.5);
    const gapSec = diffM / avgV;
    const sign = gapSec >= 0 ? '+' : '';
    const rt = playerState.reactionTime !== null ? ` · RT ${playerState.reactionTime.toFixed(2)}s` : '';
    gapEl.textContent = `${sign}${gapSec.toFixed(2)}s ${gapSec >= 0 ? 'AHEAD' : 'BEHIND'}${rt}`;
    gapEl.className = `hud-gap ${gapSec >= 0 ? 'ahead' : 'behind'}`;
  } else {
    gapEl.classList.add('hidden');
  }

  // Dynamic speed lines
  const sl = $('speed-lines');
  const mph = msToMph(playerState.v);
  const slOpacity = mode === 'racing' ? Math.max(0, Math.min(0.92, (mph - 95) / 110 + (playerState.nitroActive ? 0.4 : 0) + (playerState.wheelieAngle > 0.2 ? 0.25 : 0))) : 0;
  sl.style.opacity = slOpacity.toFixed(2);
  sl.classList.toggle('nitro', playerState.nitroActive);

  // Nitro fill
  $('nitro-fill').style.height = `${Math.round(playerState.nitroCharge * 100)}%`;
  $('btn-nitro').classList.toggle('firing', playerState.nitroActive);
  $('btn-nitro').disabled = playerState.nitroCharge < 0.16 && !playerState.nitroActive;
}

// ---- Main Animation Loop ----
let prevTime = performance.now();
let lastCrateTick = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;
  const elapsedSec = now / 1000;

  if (currentTrack) currentTrack.update(dt, elapsedSec, mode === 'racing');
  updateParticles(dt);

  // Update crate timers on home screen once a second
  if (currentScreen === 'home' && now - lastCrateTick > 900) {
    lastCrateTick = now;
    renderCrateSlots();
  }

  if (calloutTimer > 0) {
    calloutTimer -= dt;
    if (calloutTimer <= 0) $('hud-callout').classList.add('hidden');
  }

  if (cameraShake > 0) cameraShake = Math.max(0, cameraShake - dt * 1.4);

  if (currentScreen === 'home' || currentScreen === 'garage' || currentScreen === 'pvp' || currentScreen === 'crate' || currentScreen === 'progress') {
    if (lastGarageDragX === null) showcaseAngle += dt * 0.28;
    const dist = currentScreen === 'garage' ? 6.8 : 7.6;
    const camX = Math.sin(showcaseAngle) * dist;
    const camZ = 2 + Math.cos(showcaseAngle) * dist;
    camera.position.lerp(new THREE.Vector3(camX, currentScreen === 'garage' ? 2.1 : 2.35, camZ), Math.min(1, dt * 6));
    camera.lookAt(0, 0.95, 2.2);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54, dt * 5);
    camera.updateProjectionMatrix();
    if (showcaseMesh) {
      showcaseMesh.updateVisual(dt, 0, 0, false, 0, 0.22);
    }
    sunLight.position.set(16, 28, -8);
    sunLight.target.position.set(0, 0, 2);
  } else if (playerState && oppState && playerMesh && oppMesh) {
    if (mode === 'staging') {
      const rem = (goAtLocal - now) / 1000;
      stepStaging(playerState, dt, gasHeld);
      if (raceType === 'ai') {
        const prog = 1 - Math.max(0, rem / 3.2);
        stepAiStaging(oppState, dt, prog);
      } else {
        oppState.rpm = THREE.MathUtils.lerp(oppState.rpm, oppNetTarget.rpm, dt * 12);
        net.sendTelemetry(playerState, 0);
      }

      // Live burnout smoke from rear tires when revving in staging!
      if (gasHeld && playerState.rpm > 0.55 && Math.random() < 0.45) {
        spawnParticle(
          new THREE.Vector3(playerLaneX + (Math.random() > 0.5 ? 0.85 : -0.85), 0.22, -1.5),
          new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.75 + Math.random() * 0.6, -1.6 - Math.random() * 1.2),
          0xdbeafe,
          0.62,
          0.55
        );
      }

      // Countdown banner & Christmas tree sync
      let cue = '';
      if (rem > 2.1) cue = 'READY';
      else if (rem > 1.4) cue = '3';
      else if (rem > 0.7) cue = '2';
      else if (rem > 0) cue = '1';
      else cue = 'GO!';

      if (cue !== lastCue) {
        lastCue = cue;
        const ban = $('hud-banner');
        ban.textContent = cue;
        ban.classList.remove('hidden', 'go');
        if (cue === 'GO!') ban.classList.add('go');
        // re-trigger animation
        ban.style.animation = 'none';
        void ban.offsetWidth;
        ban.style.animation = '';

        currentTrack.setTreeState(cue === 'READY' ? 'ready' : cue === 'GO!' ? 'go' : cue);
        if (cue === '3' || cue === '2' || cue === '1') sound.beep(false);
        if (cue === 'GO!') {
          sound.beep(true);
          mode = 'racing';
          if (gasHeld) {
            // Instant reaction check when already holding gas!
            const res = playerState.launched ? null : { rpm: playerState.rpm };
            if (res) {
              stepRace(playerState, 0.001, true, 0.05);
              const q = playerState.launchQuality;
              const lbl = q === 'perfect' ? 'PERFECT LAUNCH · WHEELIE!' : q === 'spin' ? 'WHEELSPIN!' : q === 'early' ? 'LOW RPM LAUNCH' : 'GOOD LAUNCH!';
              showCallout(lbl, q === 'perfect' ? 'wheelie' : q, q === 'perfect' ? 1.25 : 0.9);
              sound.launchScreech(q === 'perfect');
              if (q === 'perfect') cameraShake = 0.36;
              // Burst launch smoke & cyan/gold sparks behind rear tires!
              const burstCount = q === 'perfect' ? 22 : 12;
              for (let i = 0; i < burstCount; i++) {
                spawnParticle(
                  new THREE.Vector3(playerLaneX + (Math.random() > 0.5 ? 0.9 : -0.9), 0.25, -1.5),
                  new THREE.Vector3((Math.random() - 0.5) * 3.0, 0.9 + Math.random() * 1.8, -3 - Math.random() * 4),
                  q === 'perfect' ? (i % 3 === 0 ? 0x00f0ff : 0xf0f9ff) : 0xd1d5db,
                  q === 'perfect' ? 1.0 : 0.8,
                  q === 'perfect' ? 0.95 : 0.72
                );
              }
            }
          }
          setTimeout(() => { if (mode === 'racing') $('hud-banner').classList.add('hidden'); }, 620);
        }
      }
    } else if (mode === 'racing') {
      const elapsedRace = Math.max(0, (now - goAtLocal) / 1000);
      const wasLaunched = playerState.launched;
      stepRace(playerState, dt, gasHeld, elapsedRace);
      if (!wasLaunched && playerState.launched) {
        const isPerf = playerState.launchQuality === 'perfect';
        sound.launchScreech(isPerf);
        if (isPerf) cameraShake = 0.34;
        showCallout(isPerf ? 'PERFECT LAUNCH · WHEELIE!' : 'LAUNCH!', isPerf ? 'wheelie' : playerState.launchQuality || 'good', isPerf ? 1.2 : 0.8);
      }

      if (playerState.wheelieJustLanded) {
        sound.wheelieLand();
        cameraShake = Math.max(cameraShake, 0.14);
      }

      if (raceType === 'ai') {
        stepAiRace(oppState, dt, elapsedRace);
      } else {
        // Dead-reckoning smooth sync for PvP opponent
        oppNetTarget.x += oppNetTarget.v * dt;
        oppState.x = THREE.MathUtils.lerp(oppState.x, Math.min(RACE_DISTANCE, oppNetTarget.x), Math.min(1, dt * 14));
        oppState.v = THREE.MathUtils.lerp(oppState.v, oppNetTarget.v, Math.min(1, dt * 12));
        oppState.rpm = THREE.MathUtils.lerp(oppState.rpm, oppNetTarget.rpm, Math.min(1, dt * 12));
        oppState.gear = oppNetTarget.gear;
        oppState.wheelieAngle = THREE.MathUtils.lerp(oppState.wheelieAngle, oppNetTarget.wheelie, Math.min(1, dt * 14));
        oppState.nitroActive = oppNetTarget.nitro;
        net.sendTelemetry(playerState, elapsedRace);
      }

      // Wheelie sparks scraping behind bumper / wheelie bar!
      if (playerState.wheelieAngle > 0.16 && Math.random() < 0.88) {
        const pz = playerState.x * WORLD_UNITS_PER_METER - 2.35;
        spawnParticle(
          new THREE.Vector3(playerLaneX + (Math.random() - 0.5) * 0.75, 0.18, pz),
          new THREE.Vector3((Math.random() - 0.5) * 3.2, 0.7 + Math.random() * 1.9, -4 - Math.random() * 4),
          Math.random() > 0.4 ? 0xffd60a : 0xff7b00,
          0.48,
          0.3,
          true
        );
      }
      if (oppState.wheelieAngle > 0.18 && Math.random() < 0.65) {
        const oz = oppState.x * WORLD_UNITS_PER_METER - 2.35;
        spawnParticle(
          new THREE.Vector3(oppLaneX + (Math.random() - 0.5) * 0.75, 0.18, oz),
          new THREE.Vector3((Math.random() - 0.5) * 2.6, 0.6 + Math.random() * 1.5, -4),
          0xffbe0b,
          0.44,
          0.26,
          true
        );
      }
      // Tire smoke during launch / nitro streaks
      if (playerState.smokeTimer > 0 && Math.random() < 0.75) {
        spawnParticle(
          new THREE.Vector3(playerLaneX + (Math.random() > 0.5 ? 0.9 : -0.9), 0.25, playerState.x * WORLD_UNITS_PER_METER - 1.4),
          new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.7, -2),
          0xdbeafe,
          0.7,
          0.6
        );
      }
      if (playerState.nitroActive && Math.random() < 0.85) {
        spawnParticle(
          new THREE.Vector3(playerLaneX + (Math.random() - 0.5) * 1.1, 0.5, playerState.x * WORLD_UNITS_PER_METER - 2.6),
          new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.2, -10),
          0x00e5ff,
          0.6,
          0.25,
          true
        );
      }

      if (playerState.finished && !raceResultShown) {
        finishLocalRace();
      }
    } else if (mode === 'post') {
      stepRace(playerState, dt, false, 99);
      if (raceType === 'ai') stepRace(oppState, dt, false, 99);
      finishOrbitAngle += dt * 0.45;
    }

    if (playerShiftFlash > 0) playerShiftFlash = Math.max(0, playerShiftFlash - dt);
    if (oppShiftFlash > 0) oppShiftFlash = Math.max(0, oppShiftFlash - dt);

    const pZ = playerState.x * WORLD_UNITS_PER_METER;
    const oZ = oppState.x * WORLD_UNITS_PER_METER;
    playerMesh.root.position.set(playerLaneX, 0, pZ);
    oppMesh.root.position.set(oppLaneX, 0, oZ);

    playerMesh.updateVisual(dt, playerState.v, playerState.wheelieAngle, playerState.nitroActive, playerShiftFlash, playerState.rpm);
    oppMesh.updateVisual(dt, oppState.v, oppState.wheelieAngle, oppState.nitroActive, oppShiftFlash, oppState.rpm);

    // Keep sunlight shadow frustum tracking the cars
    sunLight.position.set(playerLaneX + 28, 48, pZ + 12);
    sunLight.target.position.set(0, 0, pZ + 10);

    // Engine Audio
    sound.updateEngine(playerState.rpm, playerState.throttle, playerState.nitroActive, mode === 'staging' || mode === 'racing');

    // Drag Clash Signature Rear-3/4 Chase Camera!
    const shakeX = cameraShake > 0 ? (Math.random() - 0.5) * cameraShake : 0;
    const shakeY = cameraShake > 0 ? (Math.random() - 0.5) * cameraShake * 0.7 : 0;
    if (mode === 'post') {
      camera.position.lerp(new THREE.Vector3(playerLaneX + Math.sin(finishOrbitAngle) * 10, 3.2, pZ + Math.cos(finishOrbitAngle) * 10), dt * 3);
      camera.lookAt(playerLaneX * 0.5, 1.1, pZ + 1);
    } else if (mode === 'staging') {
      // Dramatic hero low rear-side angle framing both cars + Christmas tree!
      camera.position.lerp(new THREE.Vector3(playerLaneX * 0.9, 2.75, -7.8), dt * 4);
      camera.lookAt(playerLaneX * 0.12, 1.35, 9.5);
    } else {
      const wheelieLift = Math.max(0, playerState.wheelieAngle);
      const pull = Math.min(2.6, playerState.v * 0.032) + (playerState.nitroActive ? 1.15 : 0) + wheelieLift * 1.4;
      // Drop camera low & angle slightly wider during a big wheelie so the lifted nose looks heroic!
      const camXFactor = 0.58 + Math.min(0.32, wheelieLift * 0.8);
      const camY = Math.max(2.15, 3.25 - wheelieLift * 2.1) + shakeY;
      const targetPos = new THREE.Vector3(playerLaneX * camXFactor + shakeX, camY, pZ - 8.2 - pull);
      camera.position.lerp(targetPos, Math.min(1, dt * 11));
      camera.lookAt(playerLaneX * 0.18, 1.25 + wheelieLift * 2.2, pZ + 10.5);
      const targetFov = 58 + Math.min(16, playerState.v * 0.16) + (playerState.nitroActive ? 11 : 0) + wheelieLift * 10;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 7);
      camera.updateProjectionMatrix();
    }

    updateRaceHud();
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---- Boot ----
net.connect();
renderHome();
showScreen('home');
requestAnimationFrame(tick);
