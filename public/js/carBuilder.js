import * as THREE from '../vendor/three.module.js';

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: opts.roughness ?? 0.36,
    metalness: opts.metalness ?? 0.22,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
}

function makeNumberPlateTexture(numStr, bgHex, fgHex = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.fillStyle = fgHex;
  ctx.font = '900 72px Impact, Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(numStr || '01'), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 128, 16, 64, 128, 110);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  return new THREE.CanvasTexture(c);
}

const sharedShadowTex = makeShadowTexture();

function createWheel(radius, width, rimColor = 0xe2e8f0, isRear = false) {
  const group = new THREE.Group();
  const tireMat = mat(0x181a20, { roughness: 0.85, metalness: 0.05 });
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  group.add(tire);

  const rimR = radius * (isRear ? 0.56 : 0.62);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width + 0.02, 10),
    mat(rimColor, { roughness: 0.25, metalness: 0.8 })
  );
  rim.rotation.z = Math.PI / 2;
  group.add(rim);

  // Spokes so rotation reads clearly!
  const spokeMat = mat(0x272a33, { roughness: 0.35, metalness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, rimR * 0.24, rimR * 1.45), spokeMat);
    spoke.rotation.x = angle;
    group.add(spoke);
  }
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.28, rimR * 0.28, width + 0.06, 8),
    mat(0xffaa33, { roughness: 0.25, metalness: 0.85 })
  );
  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  return group;
}

function createFlamePair(exhaustPositions, isJet = false) {
  const group = new THREE.Group();
  const flames = [];
  const outerGeo = new THREE.ConeGeometry(isJet ? 0.22 : 0.14, isJet ? 1.7 : 1.15, 8);
  outerGeo.rotateX(-Math.PI / 2); // point backward (-Z)
  outerGeo.translate(0, 0, -(isJet ? 0.85 : 0.58));

  const innerGeo = new THREE.ConeGeometry(isJet ? 0.12 : 0.075, isJet ? 1.1 : 0.72, 6);
  innerGeo.rotateX(-Math.PI / 2);
  innerGeo.translate(0, 0, -(isJet ? 0.55 : 0.36));

  for (const pos of exhaustPositions) {
    const wrap = new THREE.Group();
    wrap.position.set(pos[0], pos[1], pos[2]);

    const outer = new THREE.Mesh(
      outerGeo,
      new THREE.MeshBasicMaterial({
        color: 0x00d9ff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const inner = new THREE.Mesh(
      innerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe6ffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    wrap.add(outer, inner);
    wrap.visible = false;
    group.add(wrap);
    flames.push({ wrap, outer, inner });
  }
  return { group, flames };
}

function addBox(parent, w, h, d, material, x, y, z, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Build a distinct stylized low-poly 3D drag car facing +Z.
 * Rear axle sits at local z = -1.25; chassisPivot is mounted there so rotation.x < 0 lifts the front in a clean wheelie!
 */
export function buildCarMesh(carDef, colorHex) {
  const root = new THREE.Group();
  const bodyColor = colorHex || carDef.defaultColor;
  const secondaryHex = carDef.secondaryColor || '#15171c';
  const bodyMat = mat(bodyColor, { roughness: 0.21, metalness: 0.34 });
  const secMat = mat(secondaryHex, { roughness: 0.35, metalness: 0.2 });
  const darkMat = mat(0x161922, { roughness: 0.72, metalness: 0.15 });
  const glassMat = mat(0x162436, { roughness: 0.12, metalness: 0.85 });
  const chromeMat = mat(0xdce6f2, { roughness: 0.18, metalness: 0.92 });
  const headMat = mat(0xfffbe6, { emissive: 0xfff5c0, emissiveIntensity: 1.5, roughness: 0.1 });
  const tailMat = mat(0xff2a38, { emissive: 0xff1e2d, emissiveIntensity: 1.4, roughness: 0.15 });
  const bt = carDef.bodyType;

  // Soft contact shadow directly on asphalt (does not tilt during wheelie)
  const shadowLen = bt === 'funny_car' ? 6.2 : 5.2;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, shadowLen),
    new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, depthWrite: false, opacity: 0.8 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.03, 0.05);
  root.add(shadow);

  // Dimension presets per archetype
  const isFunny = bt === 'funny_car';
  const isHyper = bt === 'hyper_wedge' || bt === 'hyper_jet' || bt === 'mid_engine';
  const isMuscle = bt === 'blower' || bt === 'muscle' || bt === 'modern_muscle';
  const rearR = isFunny ? 0.56 : isMuscle ? 0.45 : 0.41;
  const frontR = isFunny ? 0.3 : isHyper ? 0.34 : 0.35;
  const rearW = isFunny ? 0.52 : isMuscle ? 0.4 : 0.35;
  const frontW = isFunny ? 0.22 : 0.26;
  const trackX = isFunny ? 0.96 : 0.92;
  const rearZ = isFunny ? -1.45 : -1.25;
  const frontZ = isFunny ? 1.85 : 1.25;

  // Rear wheels mounted directly to root so they stay planted on the road during wheelies!
  const rlWheel = createWheel(rearR, rearW, 0xe8edf5, true);
  const rrWheel = createWheel(rearR, rearW, 0xe8edf5, true);
  rlWheel.position.set(trackX, rearR, rearZ);
  rrWheel.position.set(-trackX, rearR, rearZ);
  root.add(rlWheel, rrWheel);

  // Chassis pivot sits at rear axle
  const chassisPivot = new THREE.Group();
  chassisPivot.position.set(0, rearR, rearZ);
  root.add(chassisPivot);

  // Helper offsets relative to chassisPivot (local Z=0 is rear axle)
  const localFrontZ = frontZ - rearZ;
  const localMidZ = localFrontZ * 0.5;
  const flWheel = createWheel(frontR, frontW, 0xd8dee9, false);
  const frWheel = createWheel(frontR, frontW, 0xd8dee9, false);
  flWheel.position.set(trackX * 0.96, frontR - rearR, localFrontZ);
  frWheel.position.set(-trackX * 0.96, frontR - rearR, localFrontZ);
  chassisPivot.add(flWheel, frWheel);

  // Ground clearance baseline above rear axle
  const lowY = -0.02;
  const bodyW = isFunny ? 1.82 : isHyper ? 2.02 : 1.92;
  let blowerPulley = null;
  let exhaustPositions = [
    [0.52, lowY + 0.08, -0.78],
    [-0.52, lowY + 0.08, -0.78],
  ];

  // Dark undertray chassis slab
  addBox(chassisPivot, bodyW - 0.14, 0.18, isFunny ? 4.8 : 4.25, darkMat, 0, lowY + 0.04, localMidZ - 0.02);

  if (bt === 'hatch') {
    // Zippy compact hatch
    addBox(chassisPivot, 1.84, 0.56, 3.65, bodyMat, 0, lowY + 0.4, localMidZ - 0.05);
    addBox(chassisPivot, 1.56, 0.5, 1.95, glassMat, 0, lowY + 0.9, localMidZ - 0.35);
    addBox(chassisPivot, 1.48, 0.14, 1.5, bodyMat, 0, lowY + 1.15, localMidZ - 0.38);
    // Cute hatch spoiler
    addBox(chassisPivot, 1.46, 0.1, 0.32, secMat, 0, lowY + 1.15, localMidZ - 1.38, -0.18);
    addBox(chassisPivot, 1.86, 0.22, 0.25, darkMat, 0, lowY + 0.16, localMidZ + 1.75);
    exhaustPositions = [[0.46, lowY + 0.12, localMidZ - 1.9]];
  } else if (bt === 'blower') {
    // Iconic Charger '70 muscle car with massive chrome supercharger!
    addBox(chassisPivot, 1.96, 0.58, 4.45, bodyMat, 0, lowY + 0.42, localMidZ - 0.05);
    addBox(chassisPivot, 1.66, 0.42, 1.8, glassMat, 0, lowY + 0.88, localMidZ - 0.28);
    addBox(chassisPivot, 1.6, 0.11, 1.42, bodyMat, 0, lowY + 1.1, localMidZ - 0.34);
    // Fastback C-pillars
    addBox(chassisPivot, 0.22, 0.42, 0.72, bodyMat, 0.68, lowY + 0.84, localMidZ - 1.18, 0.42);
    addBox(chassisPivot, 0.22, 0.42, 0.72, bodyMat, -0.68, lowY + 0.84, localMidZ - 1.18, 0.42);
    // Giant Chrome Blower sticking out of the hood!
    addBox(chassisPivot, 0.62, 0.34, 0.88, chromeMat, 0, lowY + 0.86, localMidZ + 1.08);
    addBox(chassisPivot, 0.58, 0.22, 0.7, chromeMat, 0, lowY + 1.12, localMidZ + 1.05);
    // Triple red intake butterflies facing forward
    for (const bx of [-0.16, 0, 0.16]) {
      const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 10), mat(0xff2e2e, { emissive: 0x550000 }));
      scoop.rotation.x = Math.PI / 2;
      scoop.position.set(bx, lowY + 1.14, localMidZ + 1.42);
      chassisPivot.add(scoop);
    }
    blowerPulley = addBox(chassisPivot, 0.42, 0.36, 0.08, darkMat, 0, lowY + 0.96, localMidZ + 1.54);
    // Side exhaust pipes + rear wheelie bar
    addBox(chassisPivot, 0.16, 0.16, 1.4, chromeMat, 1.02, lowY + 0.15, localMidZ - 0.2);
    addBox(chassisPivot, 0.16, 0.16, 1.4, chromeMat, -1.02, lowY + 0.15, localMidZ - 0.2);
    addBox(chassisPivot, 0.06, 0.06, 1.1, chromeMat, 0.38, lowY - 0.02, -1.08, 0.2);
    addBox(chassisPivot, 0.06, 0.06, 1.1, chromeMat, -0.38, lowY - 0.02, -1.08, 0.2);
    addBox(chassisPivot, 0.9, 0.08, 0.08, darkMat, 0, lowY - 0.12, -1.6);
    // Ducktail spoiler
    addBox(chassisPivot, 1.9, 0.22, 0.16, secMat, 0, lowY + 0.78, localMidZ - 2.18, -0.25);
    exhaustPositions = [
      [0.62, lowY + 0.14, localMidZ - 2.28],
      [-0.62, lowY + 0.14, localMidZ - 2.28],
    ];
  } else if (bt === 'jdm_wing') {
    // Iconic orange Supra MK4 with black hood + curved tall wing
    addBox(chassisPivot, 1.92, 0.48, 4.25, bodyMat, 0, lowY + 0.35, localMidZ - 0.02);
    addBox(chassisPivot, 1.72, 0.16, 1.65, bodyMat, 0, lowY + 0.56, localMidZ + 1.05, 0.12);
    addBox(chassisPivot, 1.56, 0.38, 1.72, glassMat, 0, lowY + 0.78, localMidZ - 0.25);
    addBox(chassisPivot, 1.46, 0.1, 1.25, bodyMat, 0, lowY + 0.99, localMidZ - 0.35);
    // Tall iconic Supra arch wing
    addBox(chassisPivot, 0.12, 0.48, 0.22, bodyMat, 0.68, lowY + 0.82, localMidZ - 1.92);
    addBox(chassisPivot, 0.12, 0.48, 0.22, bodyMat, -0.68, lowY + 0.82, localMidZ - 1.92);
    addBox(chassisPivot, 1.78, 0.12, 0.38, bodyMat, 0, lowY + 1.05, localMidZ - 1.95, 0.12);
    // Black vent hood
    addBox(chassisPivot, 1.15, 0.06, 1.15, secMat, 0, lowY + 0.64, localMidZ + 1.15, 0.11);
    exhaustPositions = [[0.58, lowY + 0.12, localMidZ - 2.16]];
  } else if (bt === 'funny_car') {
    // Stretched Pro Funny Car dragster with towering blower & chute pack!
    addBox(chassisPivot, 1.84, 0.42, 5.25, bodyMat, 0, lowY + 0.32, localMidZ + 0.08);
    // Long sloped nose cone
    addBox(chassisPivot, 1.6, 0.26, 2.1, bodyMat, 0, lowY + 0.38, localMidZ + 2.05, 0.16);
    // Set-back cockpit pod
    addBox(chassisPivot, 1.32, 0.44, 1.55, glassMat, 0, lowY + 0.72, localMidZ - 0.95);
    addBox(chassisPivot, 1.26, 0.1, 1.2, secMat, 0, lowY + 0.95, localMidZ - 1.05);
    // Giant chrome zoomie blower!
    addBox(chassisPivot, 0.68, 0.46, 0.98, chromeMat, 0, lowY + 0.78, localMidZ + 0.55);
    addBox(chassisPivot, 0.64, 0.26, 0.76, secMat, 0, lowY + 1.12, localMidZ + 0.5);
    blowerPulley = addBox(chassisPivot, 0.48, 0.4, 0.08, darkMat, 0, lowY + 0.9, localMidZ + 1.08);
    // Big rear drag wing + dual parachute boxes + long wheelie bars
    addBox(chassisPivot, 0.08, 0.62, 0.42, secMat, 0.72, lowY + 0.75, localMidZ - 2.25);
    addBox(chassisPivot, 0.08, 0.62, 0.42, secMat, -0.72, lowY + 0.75, localMidZ - 2.25);
    addBox(chassisPivot, 1.88, 0.1, 0.68, secMat, 0, lowY + 1.06, localMidZ - 2.38, -0.18);
    addBox(chassisPivot, 0.38, 0.28, 0.34, mat(0xffbe0b), 0.24, lowY + 0.48, localMidZ - 2.68);
    addBox(chassisPivot, 0.38, 0.28, 0.34, mat(0xffbe0b), -0.24, lowY + 0.48, localMidZ - 2.68);
    addBox(chassisPivot, 0.06, 0.06, 1.65, chromeMat, 0.42, lowY - 0.02, -1.65, 0.16);
    addBox(chassisPivot, 0.06, 0.06, 1.65, chromeMat, -0.42, lowY - 0.02, -1.65, 0.16);
    exhaustPositions = [
      [0.64, lowY + 0.22, localMidZ - 2.65],
      [-0.64, lowY + 0.22, localMidZ - 2.65],
      [0.88, lowY + 0.48, localMidZ + 0.3],
      [-0.88, lowY + 0.48, localMidZ + 0.3],
    ];
  } else if (bt === 'hyper_wedge' || bt === 'hyper_jet' || bt === 'mid_engine') {
    // Low aggressive wedge exotic / track hypercar
    const isJet = bt === 'hyper_jet';
    addBox(chassisPivot, 2.02, 0.38, 4.35, bodyMat, 0, lowY + 0.28, localMidZ - 0.04);
    addBox(chassisPivot, 1.92, 0.2, 1.55, bodyMat, 0, lowY + 0.36, localMidZ + 1.5, 0.2);
    // Low cockpit canopy
    addBox(chassisPivot, 1.54, 0.34, 1.85, glassMat, 0, lowY + 0.62, localMidZ - 0.05);
    addBox(chassisPivot, 1.38, 0.09, 1.25, secMat, 0, lowY + 0.81, localMidZ - 0.2);
    // Aggressive side air scoops
    addBox(chassisPivot, 0.22, 0.32, 1.2, darkMat, 1.02, lowY + 0.36, localMidZ - 0.55);
    addBox(chassisPivot, 0.22, 0.32, 1.2, darkMat, -1.02, lowY + 0.36, localMidZ - 0.55);
    // Massive rear diffuser + GT wing
    addBox(chassisPivot, 1.98, 0.2, 0.38, darkMat, 0, lowY + 0.14, localMidZ - 2.08);
    addBox(chassisPivot, 0.08, 0.44, 0.26, secMat, 0.72, lowY + 0.66, localMidZ - 1.92);
    addBox(chassisPivot, 0.08, 0.44, 0.26, secMat, -0.72, lowY + 0.66, localMidZ - 1.92);
    addBox(chassisPivot, 2.08, 0.1, 0.44, secMat, 0, lowY + 0.9, localMidZ - 1.98, 0.14);
    if (isJet) {
      // Twin glowing aero fins + jet exhaust thruster rings!
      addBox(chassisPivot, 0.08, 0.38, 1.35, secMat, 0.58, lowY + 0.82, localMidZ - 1.48);
      addBox(chassisPivot, 0.08, 0.38, 1.35, secMat, -0.58, lowY + 0.82, localMidZ - 1.48);
      for (const jx of [-0.42, 0.42]) {
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.22, 0.35, 12),
          mat(0x00f0ff, { emissive: 0x00b4ff, emissiveIntensity: 1.5, roughness: 0.2 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(jx, lowY + 0.32, localMidZ - 2.18);
        chassisPivot.add(ring);
      }
      exhaustPositions = [
        [0.42, lowY + 0.32, localMidZ - 2.3],
        [-0.42, lowY + 0.32, localMidZ - 2.3],
      ];
    } else {
      exhaustPositions = [
        [0.36, lowY + 0.2, localMidZ - 2.22],
        [-0.36, lowY + 0.2, localMidZ - 2.22],
      ];
    }
  } else {
    // Classic muscle / coupe / JDM / roadster / modern_muscle silhouettes
    const cabinBack = bt === 'roadster' ? -0.55 : -0.32;
    const bodyH = bt === 'muscle' || bt === 'modern_muscle' ? 0.56 : 0.49;
    addBox(chassisPivot, 1.92, bodyH, 4.3, bodyMat, 0, lowY + bodyH * 0.65, localMidZ - 0.02);
    addBox(chassisPivot, 1.6, 0.4, 1.78, glassMat, 0, lowY + bodyH + 0.32, localMidZ + cabinBack);
    addBox(chassisPivot, 1.52, 0.1, 1.4, bodyMat, 0, lowY + bodyH + 0.54, localMidZ + cabinBack - 0.08);

    if (bt === 'muscle' || bt === 'modern_muscle') {
      // Bold hood scoop
      addBox(chassisPivot, 0.85, 0.16, 0.95, secMat, 0, lowY + bodyH + 0.18, localMidZ + 1.1);
      addBox(chassisPivot, 1.88, 0.18, 0.18, darkMat, 0, lowY + bodyH + 0.22, localMidZ - 2.1, -0.2);
    } else if (bt === 'jdm_box' || bt === 'jdm') {
      // Boxy street wing
      addBox(chassisPivot, 0.1, 0.36, 0.2, darkMat, 0.68, lowY + bodyH + 0.3, localMidZ - 1.92);
      addBox(chassisPivot, 0.1, 0.36, 0.2, darkMat, -0.68, lowY + bodyH + 0.3, localMidZ - 1.92);
      addBox(chassisPivot, 1.72, 0.09, 0.32, secMat, 0, lowY + bodyH + 0.49, localMidZ - 1.95, 0.1);
    } else {
      addBox(chassisPivot, 1.78, 0.12, 0.24, secMat, 0, lowY + bodyH + 0.2, localMidZ - 2.02, -0.1);
    }

    exhaustPositions = [
      [0.54, lowY + 0.12, localMidZ - 2.18],
      [-0.54, lowY + 0.12, localMidZ - 2.18],
    ];
  }

  // Painted racing stripes & door numbers
  if (carDef.stripeStyle === 'dual') {
    for (const sx of [-0.26, 0.26]) {
      addBox(chassisPivot, 0.2, 0.03, 3.85, secMat, sx, lowY + (isHyper ? 0.49 : 0.68), localMidZ + 0.08);
    }
  } else if (carDef.stripeStyle === 'side') {
    for (const sx of [bodyW * 0.505, -bodyW * 0.505]) {
      addBox(chassisPivot, 0.03, 0.16, 3.1, secMat, sx, lowY + 0.34, localMidZ - 0.1);
    }
  } else if (carDef.stripeStyle === 'number' || carDef.stripeStyle === 'flame') {
    const tex = makeNumberPlateTexture(carDef.number, secondaryHex, '#111827');
    const plateMat = new THREE.MeshBasicMaterial({ map: tex });
    const pL = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.44), plateMat);
    pL.rotation.y = Math.PI / 2;
    pL.position.set(bodyW * 0.51, lowY + 0.42, localMidZ + 0.05);
    const pR = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.44), plateMat);
    pR.rotation.y = -Math.PI / 2;
    pR.position.set(-bodyW * 0.51, lowY + 0.42, localMidZ + 0.05);
    chassisPivot.add(pL, pR);
  }

  // Headlights (+Z front)
  const frontEndZ = isFunny ? localMidZ + 2.7 : localMidZ + 2.12;
  const hlY = isHyper ? lowY + 0.3 : lowY + 0.42;
  addBox(chassisPivot, 0.42, 0.15, 0.08, headMat, 0.58, hlY, frontEndZ);
  addBox(chassisPivot, 0.42, 0.15, 0.08, headMat, -0.58, hlY, frontEndZ);
  // Subtle headlight flare glow halos
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfff8d0,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const hx of [0.58, -0.58]) {
    const halo = new THREE.Mesh(new THREE.CircleGeometry(0.32, 10), haloMat);
    halo.position.set(hx, hlY, frontEndZ + 0.06);
    chassisPivot.add(halo);
  }

  // Taillights (-Z rear)
  const rearEndZ = isFunny ? localMidZ - 2.6 : localMidZ - 2.16;
  const tlY = isHyper ? lowY + 0.34 : lowY + 0.46;
  if (bt === 'jdm_box') {
    for (const tx of [-0.68, -0.44, 0.44, 0.68]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10), tailMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(tx, tlY, rearEndZ);
      chassisPivot.add(lamp);
    }
  } else {
    addBox(chassisPivot, 0.48, 0.14, 0.08, tailMat, 0.58, tlY, rearEndZ);
    addBox(chassisPivot, 0.48, 0.14, 0.08, tailMat, -0.58, tlY, rearEndZ);
  }

  // Twin Nitro / Exhaust Flame Cones
  const flamePack = createFlamePair(exhaustPositions, bt === 'hyper_jet' || isFunny);
  chassisPivot.add(flamePack.group);

  // Rear wheelie contact glow helper / shift pop sparks
  const api = {
    root,
    chassisPivot,
    shadow,
    wheels: [
      { mesh: rlWheel, radius: rearR },
      { mesh: rrWheel, radius: rearR },
      { mesh: flWheel, radius: frontR },
      { mesh: frWheel, radius: frontR },
    ],
    blowerPulley,
    flames: flamePack.flames,
    bodyMat,
    setColor(hex) {
      bodyMat.color.set(hex);
    },
    updateVisual(dt, speedMs, wheelieAngle, nitroActive, shiftFlash, rpm = 0) {
      // Spin wheels forward (+Z)
      for (const w of this.wheels) {
        w.mesh.rotation.x += (speedMs * dt) / w.radius;
      }
      // Lift front bumper upward (-X rotation around rear axle!)
      this.chassisPivot.rotation.x = -wheelieAngle;
      // Ground shadow softens slightly under raised front end
      this.shadow.material.opacity = Math.max(0.45, 0.82 - wheelieAngle * 0.55);
      this.shadow.scale.y = Math.max(0.78, 1 - wheelieAngle * 0.35);
      // Subtle idle engine vibration
      const vibe = rpm > 0.25 ? Math.sin(performance.now() * 0.065) * 0.01 * rpm : 0;
      this.chassisPivot.position.y = rearR + vibe;
      if (this.blowerPulley) {
        this.blowerPulley.rotation.z += dt * (4 + rpm * 22);
      }
      // Nitro flames & shift backfire pop
      const showFlame = nitroActive || shiftFlash > 0;
      for (const f of this.flames) {
        f.wrap.visible = showFlame;
        if (showFlame) {
          const jitter = 0.82 + Math.random() * 0.58;
          const lenScale = nitroActive ? jitter * 1.48 : 0.72 * jitter;
          f.wrap.scale.set(nitroActive ? 1.22 : 0.9, nitroActive ? 1.22 : 0.9, lenScale);
          f.outer.material.color.setHex(nitroActive ? 0x00d9ff : 0xff7b00);
          f.inner.material.color.setHex(nitroActive ? 0xe6ffff : 0xffe680);
        }
      }
    },
  };

  return api;
}
