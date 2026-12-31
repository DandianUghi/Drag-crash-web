import * as THREE from '../vendor/three.module.js';
import { RACE_DISTANCE, TRACK_MAP } from './data.js';
import { WORLD_UNITS_PER_METER } from './physics.js';

export const STRIP_LEN = RACE_DISTANCE * WORLD_UNITS_PER_METER; // 224 units
export const LANE_OFFSET = 2.45; // +X left lane, -X right lane

function makeGradientSky(topHex, bottomHex) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#' + topHex.toString(16).padStart(6, '0'));
  g.addColorStop(0.52, '#' + bottomHex.toString(16).padStart(6, '0'));
  g.addColorStop(1, '#' + bottomHex.toString(16).padStart(6, '0'));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltTexture(baseColorHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#' + baseColorHex.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 512, 512);
  // Subtle aggregate speckles
  for (let i = 0; i < 4500; i++) {
    const shade = 28 + Math.random() * 34;
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 5},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Faint rubber tire tracks down both lanes
  ctx.fillStyle = 'rgba(10,12,16,0.28)';
  ctx.fillRect(92, 0, 62, 512);
  ctx.fillRect(358, 0, 62, 512);

  // Outer white lane edges
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(10, 0, 12, 512);
  ctx.fillRect(490, 0, 12, 512);

  // Center dashed yellow/white line
  ctx.fillStyle = '#ffd166';
  for (let y = 0; y < 512; y += 96) {
    ctx.fillRect(248, y + 12, 16, 56);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 20);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckerTexture(cols = 12, rows = 2) {
  const c = document.createElement('canvas');
  c.width = cols * 32;
  c.height = rows * 32;
  const ctx = c.getContext('2d');
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#14161a';
      ctx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBannerTexture(text, bg, fg = '#ffffff', border = '#ffd166') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = fg;
  ctx.font = '900 68px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function m(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function addGantry(group, z, text, bg, fg, isFinish = false) {
  const pillarMat = m(0x2d323e, { metalness: 0.4, roughness: 0.4 });
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.2, 0.6), pillarMat);
  left.position.set(7.2, 4.1, z);
  left.castShadow = true;
  const right = left.clone();
  right.position.set(-7.2, 4.1, z);
  group.add(left, right);

  const cross = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.9, 0.7), pillarMat);
  cross.position.set(0, 7.6, z);
  cross.castShadow = true;
  group.add(cross);

  const bannerTex = isFinish ? makeCheckerTexture(14, 2) : makeBannerTexture(text, bg, fg);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(13.6, 1.6),
    new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide })
  );
  banner.position.set(0, 7.6, z - 0.37);
  group.add(banner);
  const bannerFront = banner.clone();
  bannerFront.position.set(0, 7.6, z + 0.37);
  group.add(bannerFront);
}

function addGrandstands(group, accentHex, animatedCrowd) {
  const concrete = m(0xdbe2ea, { roughness: 0.85 });
  const roof = m(accentHex, { roughness: 0.55 });
  const crowdColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xffffff, 0xff9f1c, 0xc45cff];

  for (const side of [-1, 1]) {
    for (let z = 14; z < STRIP_LEN - 10; z += 56) {
      const stand = new THREE.Group();
      stand.position.set(side * 15.2, 0, z);
      for (let tier = 0; tier < 4; tier++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85 + tier * 0.7, 26), concrete);
        step.position.set(side * (tier * 1.6), (0.85 + tier * 0.7) * 0.5, 0);
        step.receiveShadow = true;
        stand.add(step);

        // Low-poly spectator blocks
        for (let k = -11; k <= 11; k += 2.3) {
          if (Math.random() < 0.22) continue;
          const pColor = crowdColors[Math.floor(Math.random() * crowdColors.length)];
          const person = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.92, 0.62), m(pColor));
          const baseY = 0.85 + tier * 0.7 + 0.45;
          person.position.set(side * (tier * 1.6), baseY, k);
          stand.add(person);
          animatedCrowd.push({ mesh: person, baseY, phase: Math.random() * Math.PI * 2 });
        }
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.35, 27), roof);
      canopy.position.set(side * 3.1, 6.2, 0);
      canopy.rotation.z = side * -0.14;
      stand.add(canopy);
      group.add(stand);
    }
  }
}

function addTree(group, x, z, trunkColor = 0x7b4c2a, leafColor = 0x3da34d, scale = 1) {
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.4 * scale, 2.2 * scale, 6), m(trunkColor));
  trunk.position.y = 1.1 * scale;
  const leaves = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85 * scale, 0), m(leafColor));
  leaves.position.y = 3.2 * scale;
  leaves.castShadow = true;
  t.add(trunk, leaves);
  t.position.set(x, 0, z);
  group.add(t);
}

function addPalm(group, x, z, scale = 1) {
  const p = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.38 * scale, 5.2 * scale, 6), m(0x9c6644));
  trunk.position.y = 2.6 * scale;
  trunk.rotation.z = (Math.random() - 0.5) * 0.14;
  p.add(trunk);
  for (let i = 0; i < 6; i++) {
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.65 * scale, 3.1 * scale, 4), m(0x2a9d4f));
    frond.position.set(0, 5.1 * scale, 0);
    frond.rotation.order = 'YXZ';
    frond.rotation.y = (i / 6) * Math.PI * 2;
    frond.rotation.x = 1.25;
    frond.translateY(1.2 * scale);
    p.add(frond);
  }
  p.position.set(x, 0, z);
  group.add(p);
}

export function buildTrack(scene, trackId) {
  const def = TRACK_MAP[trackId] || TRACK_MAP.shinewood;
  const group = new THREE.Group();
  const animatedCrowd = [];
  const animatedProps = [];

  scene.fog = new THREE.Fog(def.fogColor, 95, 360);

  // Gradient sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 20, 14),
    new THREE.MeshBasicMaterial({ map: makeGradientSky(def.skyTop, def.skyHorizon), side: THREE.BackSide, fog: false })
  );
  sky.position.set(0, 0, STRIP_LEN * 0.45);
  group.add(sky);

  // Sun / Moon disc
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(16, 16, 12),
    new THREE.MeshBasicMaterial({ color: def.sunColor, fog: false })
  );
  sun.position.set(-48, 86, 360);
  group.add(sun);

  // Fluffy low-poly clouds
  const cloudMat = new THREE.MeshBasicMaterial({ color: trackId === 'docks' ? 0x5c4b8a : 0xffffff, fog: false });
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Group();
    const parts = 2 + Math.floor(Math.random() * 2);
    for (let j = 0; j < parts; j++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5 + Math.random() * 3.5, 0), cloudMat);
      puff.position.set(j * 5.2, Math.random() * 1.4, 0);
      puff.scale.set(1.25, 0.72, 0.85);
      cloud.add(puff);
    }
    cloud.position.set((Math.random() - 0.5) * 260, 48 + Math.random() * 28, Math.random() * 340 - 30);
    group.add(cloud);
    animatedProps.push({ type: 'cloud', mesh: cloud, speed: 1.4 + Math.random() * 1.5 });
  }

  // Broad ground terrain
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 620), m(def.groundColor, { roughness: 0.92 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.05, STRIP_LEN * 0.5);
  ground.receiveShadow = true;
  group.add(ground);

  // Twin-lane asphalt strip
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, STRIP_LEN + 90),
    new THREE.MeshStandardMaterial({ map: makeAsphaltTexture(def.asphaltColor), roughness: 0.78, metalness: 0.05 })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0, STRIP_LEN * 0.5 + 15);
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // Start line & Finish checkered line on asphalt
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 0.9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.015, 1.5);
  group.add(startLine);

  // Launch chevrons painted past the start line
  const chevMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.72 });
  for (const lx of [LANE_OFFSET, -LANE_OFFSET]) {
    for (let k = 0; k < 3; k++) {
      const barL = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 1.35), chevMat);
      barL.rotation.x = -Math.PI / 2;
      barL.rotation.z = -0.65;
      barL.position.set(lx + 0.45, 0.016, 4.6 + k * 2.2);
      const barR = barL.clone();
      barR.rotation.z = 0.65;
      barR.position.set(lx - 0.45, 0.016, 4.6 + k * 2.2);
      group.add(barL, barR);
    }
  }

  // Waving checkered flags flanking start & finish lines
  const flagTex = makeCheckerTexture(4, 3);
  for (const fz of [4.5, STRIP_LEN]) {
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7.2, 6), m(0xe2e8f0, { metalness: 0.6 }));
      pole.position.set(side * 8.2, 3.6, fz);
      const cloth = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 1.4),
        new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide })
      );
      cloth.position.set(side * 9.35, 6.4, fz);
      group.add(pole, cloth);
      animatedProps.push({ type: 'flag', mesh: cloth, phase: side + fz });
    }
  }

  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 2.6),
    new THREE.MeshBasicMaterial({ map: makeCheckerTexture(12, 2) })
  );
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.set(0, 0.02, STRIP_LEN);
  group.add(finishLine);

  // Guardrails & red/white curbs
  const railMat = m(0xd1d5db, { metalness: 0.55, roughness: 0.35 });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.88, STRIP_LEN + 78), railMat);
    rail.position.set(side * 6.5, 0.44, STRIP_LEN * 0.5 + 12);
    rail.castShadow = true;
    group.add(rail);

    // Striped curb blocks
    for (let z = -10; z < STRIP_LEN + 45; z += 4) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.14, 3.9),
        m((Math.floor(z / 4) % 2 === 0 ? 0xff3b30 : 0xffffff), { roughness: 0.6 })
      );
      curb.position.set(side * 6.0, 0.07, z);
      group.add(curb);
    }
  }

  // Distance marker boards (100m, 200m, 300m)
  for (const dist of [100, 200, 300]) {
    const z = dist * WORLD_UNITS_PER_METER;
    const signTex = makeBannerTexture(`${dist}M`, '#1f2937', '#ffd166', '#ffffff');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.05), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    sign.position.set(-8.2, 2.2, z);
    group.add(sign);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.2, 6), railMat);
    pole.position.set(-8.2, 1.1, z);
    group.add(pole);
  }

  // Overhead gantries
  addGantry(group, 4.5, def.name.toUpperCase(), '#1d4ed8', '#ffd166', false);
  addGantry(group, STRIP_LEN, 'FINISH', '#111827', '#ffffff', true);

  // Starting Christmas Tree lights right between lanes!
  const treeBase = new THREE.Group();
  treeBase.position.set(0, 0, 8.8);
  const treePost = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.1, 0.35), m(0x1f232c, { metalness: 0.5 }));
  treePost.position.y = 2.05;
  treeBase.add(treePost);

  const treeLights = {};
  const specs = [
    ['stage', 3.55, 0xffffff],
    ['amber1', 2.95, 0xffaa00],
    ['amber2', 2.38, 0xffaa00],
    ['amber3', 1.82, 0xffaa00],
    ['go', 1.24, 0x00ff6a],
  ];
  for (const [key, y, col] of specs) {
    const matL = new THREE.MeshStandardMaterial({
      color: 0x22262f,
      emissive: col,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), matL);
    bulb.position.set(0, y, -0.2);
    treeBase.add(bulb);
    treeLights[key] = matL;
  }
  group.add(treeBase);

  // Cheering grandstands
  addGrandstands(group, trackId === 'docks' ? 0x7209b7 : trackId === 'canyon' ? 0xc2410c : 0xe63946, animatedCrowd);

  // ---- Track-specific iconic landmarks ----
  if (trackId === 'shinewood') {
    // Classic Drag Clash sunny hillside + SHINEWOOD sign + skyline + globe tower!
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(42, 85, 36, 12), m(0x4f8c39));
    hill.position.set(78, 12, 165);
    group.add(hill);

    const signTex = makeBannerTexture('SHINEWOOD', 'rgba(0,0,0,0)', '#ffffff', 'rgba(0,0,0,0)');
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 15),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide })
    );
    signBoard.position.set(60, 32, 150);
    signBoard.rotation.y = -0.35;
    group.add(signBoard);

    // City skyline buildings on left & beyond finish
    const bColors = [0x90a4ae, 0xb0bec5, 0x607d8b, 0xcfd8dc, 0x5c7cfa, 0xf8fafc];
    for (let i = 0; i < 24; i++) {
      const h = 18 + Math.random() * 54;
      const w = 8 + Math.random() * 10;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), m(bColors[i % bColors.length], { roughness: 0.55 }));
      const bx = i < 12 ? -34 - Math.random() * 48 : (Math.random() - 0.5) * 140;
      const bz = i < 12 ? 30 + i * 20 : STRIP_LEN + 45 + Math.random() * 40;
      b.position.set(bx, h * 0.5, bz);
      group.add(b);
    }

    // Iconic glass globe tower
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.5, 42, 8), m(0xdbeafe, { metalness: 0.4 }));
    spire.position.set(-28, 21, 185);
    const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(6.8, 1), m(0x7dd3fc, { metalness: 0.65, roughness: 0.2 }));
    globe.position.set(-28, 43, 185);
    group.add(spire, globe);

    // Ferris wheel gently rotating
    const wheel = new THREE.Group();
    wheel.position.set(42, 19, 88);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(13, 0.7, 6, 16), m(0xffffff));
    wheel.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const car = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), m(i % 2 ? 0xff595e : 0xffca3a));
      car.position.set(Math.cos(a) * 13, Math.sin(a) * 13, 0);
      wheel.add(car);
    }
    group.add(wheel);
    animatedProps.push({ type: 'spin', mesh: wheel, speed: 0.16 });

    for (let z = 0; z < STRIP_LEN + 40; z += 18) {
      addTree(group, 10.5 + (Math.random() * 2), z, 0x7b4c2a, 0x3ea34d, 0.9 + Math.random() * 0.4);
      addTree(group, -10.5 - (Math.random() * 2), z + 8, 0x7b4c2a, 0x4db55b, 0.85 + Math.random() * 0.35);
    }
  } else if (trackId === 'pier') {
    // Ocean along the right (-X) + lighthouse + sailboats + palms
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(240, 560), m(0x00a8cc, { roughness: 0.22, metalness: 0.4 }));
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(-140, -0.35, STRIP_LEN * 0.5);
    group.add(ocean);

    const lh = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.2, 28, 10), m(0xffffff));
    lh.position.set(-48, 14, 185);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.55, 8, 10), m(0xe63946));
    stripe.position.set(-48, 14, 185);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), m(0xffe066, { emissive: 0xffc300, emissiveIntensity: 1.6 }));
    beacon.position.set(-48, 29, 185);
    group.add(lh, stripe, beacon);

    for (let i = 0; i < 6; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 7.5), m(0xffffff));
      const sail = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.5, 3), m(i % 2 ? 0xff9f1c : 0xf1f5f9));
      sail.position.y = 4.6;
      boat.add(hull, sail);
      boat.position.set(-34 - i * 16, 0.2, 42 + i * 32);
      group.add(boat);
      animatedProps.push({ type: 'bob', mesh: boat, baseY: 0.2, phase: i });
    }

    for (let z = 0; z < STRIP_LEN + 45; z += 16) {
      addPalm(group, 10.6, z, 0.9 + Math.random() * 0.35);
      addPalm(group, -10.8, z + 7, 0.85 + Math.random() * 0.3);
    }
  } else if (trackId === 'canyon') {
    const rockColors = [0xb45328, 0xc96a38, 0x9e3f1f, 0xd9824c];
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 14 + Math.random() * 24;
      const h = 12 + Math.random() * 34;
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.65, w, h, 7), m(rockColors[i % rockColors.length]));
      mesa.position.set(side * (34 + Math.random() * 35), h * 0.5 - 1, -10 + i * 16);
      group.add(mesa);
    }
    // Floating hot air balloons
    const balColors = [0xff595e, 0xffca3a, 0x1982c4, 0xff9f1c];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.2, 10, 8), m(balColors[i % balColors.length]));
      dome.scale.y = 1.2;
      const basket = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), m(0x6b4423));
      basket.position.y = -7.2;
      b.add(dome, basket);
      const baseY = 34 + Math.random() * 18;
      b.position.set((Math.random() - 0.5) * 95, baseY, 65 + i * 42);
      group.add(b);
      animatedProps.push({ type: 'bob', mesh: b, baseY, phase: i * 1.4 });
    }
    for (let z = 6; z < STRIP_LEN + 35; z += 18) {
      addTree(group, 11.2 + Math.random() * 4, z, 0x2f7a38, 0x388e3c, 0.72);
      addTree(group, -11.2 - Math.random() * 4, z + 9, 0x2f7a38, 0x388e3c, 0.68);
    }
  } else {
    // Neon Docks twilight harbor!
    const contColors = [0x00b4d8, 0xff2a85, 0xffbe0b, 0x7209b7];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 12), m(contColors[i % contColors.length], { roughness: 0.45, metalness: 0.3 }));
      box.position.set(side * (24 + (i % 3) * 6), 2.1 + (i % 2) * 4.2, 20 + i * 11);
      group.add(box);
    }
    // Neon light pillars lining the entire strip
    for (let z = 0; z < STRIP_LEN + 30; z += 18) {
      const col = z % 36 === 0 ? 0x00f0ff : 0xff2a85;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.2, 0.32), m(0x1f2433));
        post.position.set(side * 8.2, 3.6, z);
        const neon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.2, 0.42), m(col, { emissive: col, emissiveIntensity: 1.7 }));
        neon.position.set(side * 8.2, 5.5, z);
        group.add(post, neon);
      }
    }
  }

  scene.add(group);

  return {
    group,
    def,
    treeLights,
    setTreeState(state) {
      const reset = () => {
        for (const l of Object.values(treeLights)) l.emissiveIntensity = 0.08;
      };
      reset();
      if (state === 'ready') {
        treeLights.stage.emissiveIntensity = 2.0;
      } else if (state === '3') {
        treeLights.stage.emissiveIntensity = 2.0;
        treeLights.amber1.emissiveIntensity = 2.2;
      } else if (state === '2') {
        treeLights.stage.emissiveIntensity = 2.0;
        treeLights.amber1.emissiveIntensity = 2.2;
        treeLights.amber2.emissiveIntensity = 2.2;
      } else if (state === '1') {
        treeLights.stage.emissiveIntensity = 2.0;
        treeLights.amber1.emissiveIntensity = 2.2;
        treeLights.amber2.emissiveIntensity = 2.2;
        treeLights.amber3.emissiveIntensity = 2.2;
      } else if (state === 'go') {
        treeLights.go.emissiveIntensity = 3.0;
      }
    },
    update(dt, time, raceActive) {
      const bobSpeed = raceActive ? 9 : 2.6;
      const bobAmp = raceActive ? 0.22 : 0.06;
      for (const c of animatedCrowd) {
        c.mesh.position.y = c.baseY + Math.max(0, Math.sin(time * bobSpeed + c.phase)) * bobAmp;
      }
      for (const p of animatedProps) {
        if (p.type === 'cloud') {
          p.mesh.position.x += p.speed * dt;
          if (p.mesh.position.x > 160) p.mesh.position.x = -160;
        } else if (p.type === 'spin') {
          p.mesh.rotation.z += p.speed * dt;
        } else if (p.type === 'bob') {
          p.mesh.position.y = p.baseY + Math.sin(time * 1.4 + p.phase) * 0.45;
        } else if (p.type === 'flag') {
          p.mesh.rotation.y = Math.sin(time * 4.5 + p.phase) * 0.28;
        }
      }
    },
    dispose() {
      scene.remove(group);
    },
  };
}
