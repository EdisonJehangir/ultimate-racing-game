import * as THREE from 'three';
import { CAR_FINISHES } from './rules';
import type { CarFinishId } from './types';

export interface HeroCarRig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  caliperMaterials: THREE.MeshStandardMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  spinWheels: THREE.Group[];
  exhaustFlames: THREE.Mesh[];
  applyFinish: (finishId: CarFinishId) => void;
}

export interface TrafficCarMesh {
  root: THREE.Group;
  spinWheels: THREE.Group[];
  halfW: number;
  halfL: number;
  type: 'sedan' | 'suv' | 'truck';
}

// Shared materials cache for traffic vehicles to reduce allocations
const sharedTireMat = new THREE.MeshStandardMaterial({
  color: 0x1a1c21,
  roughness: 0.9,
  metalness: 0.05,
});
const sharedRimMat = new THREE.MeshStandardMaterial({
  color: 0xbec6d1,
  metalness: 0.88,
  roughness: 0.24,
});
const sharedDarkRimMat = new THREE.MeshStandardMaterial({
  color: 0x3b424d,
  metalness: 0.85,
  roughness: 0.28,
});
const sharedDiscMat = new THREE.MeshStandardMaterial({
  color: 0x8f98a3,
  metalness: 0.92,
  roughness: 0.34,
});
const sharedCarbonMat = new THREE.MeshStandardMaterial({
  color: 0x181b21,
  roughness: 0.42,
  metalness: 0.35,
});
const sharedGlassMat = new THREE.MeshPhysicalMaterial({
  color: 0x0c131d,
  metalness: 0.15,
  roughness: 0.06,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
  transparent: true,
  opacity: 0.92,
});
const sharedChromeMat = new THREE.MeshStandardMaterial({
  color: 0xe2e8f0,
  metalness: 0.96,
  roughness: 0.14,
});
const sharedHeadlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
const sharedTrafficTailMat = new THREE.MeshStandardMaterial({
  color: 0xc81e1e,
  emissive: 0xef2222,
  emissiveIntensity: 1.35,
  roughness: 0.22,
});
const sharedPlateMat = new THREE.MeshStandardMaterial({
  color: 0xe5e7eb,
  roughness: 0.55,
  metalness: 0.1,
});
const sharedAmberMat = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  emissive: 0xd97706,
  emissiveIntensity: 0.7,
  roughness: 0.25,
});

function createContactShadow(width: number, length: number, shadowTex: THREE.Texture): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Builds a multi-part realistic automotive wheel assembly with chamfered rubber tire,
 * recessed rim barrel, multi-spoke alloy face, and hub cap.
 * Returns { assembly, spinGroup } so brake calipers stay stationary while wheel spins.
 */
function createDetailedWheel(
  radius: number,
  width: number,
  caliperMat?: THREE.MeshStandardMaterial,
  darkRim = false
): { assembly: THREE.Group; spinGroup: THREE.Group } {
  const assembly = new THREE.Group();
  const spinGroup = new THREE.Group();

  // Lathe profile for chamfered sidewall tire
  const innerR = radius * 0.66;
  const hw = width * 0.5;
  const pts = [
    new THREE.Vector2(innerR, -hw + 0.02),
    new THREE.Vector2(radius * 0.9, -hw),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.9, hw),
    new THREE.Vector2(innerR, hw - 0.02),
    new THREE.Vector2(innerR, -hw + 0.02),
  ];
  const tireGeo = new THREE.LatheGeometry(pts, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, sharedTireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Inner metallic rim barrel
  const rimMat = darkRim ? sharedDarkRimMat : sharedRimMat;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR * 1.02, innerR * 1.02, width * 0.86, 18),
    rimMat
  );
  barrel.rotation.z = Math.PI / 2;
  spinGroup.add(barrel);

  // 5 twin-spoke pairs (10 spokes total) for authentic sports car rim read
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    [-0.1, 0.1].forEach((offset) => {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.18, innerR * 1.85, radius * 0.085),
        sharedChromeMat
      );
      spoke.position.x = hw * 0.7;
      spoke.rotation.x = baseAngle + offset;
      spinGroup.add(spoke);

      const spokeOpp = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.18, innerR * 1.85, radius * 0.085),
        sharedChromeMat
      );
      spokeOpp.position.x = -hw * 0.7;
      spokeOpp.rotation.x = baseAngle + offset;
      spinGroup.add(spokeOpp);
    });
  }

  // Center lock hub cap
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.2, width + 0.02, 12),
    sharedCarbonMat
  );
  hub.rotation.z = Math.PI / 2;
  spinGroup.add(hub);

  // Perforated brake rotor disc inside wheel
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR * 0.78, innerR * 0.78, 0.05, 16),
    sharedDiscMat
  );
  disc.rotation.z = Math.PI / 2;
  spinGroup.add(disc);

  assembly.add(spinGroup);

  // Stationary painted brake caliper (on hero car)
  if (caliperMat) {
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, radius * 0.42, radius * 0.28),
      caliperMat
    );
    caliper.position.set(0, radius * 0.12, innerR * 0.52);
    assembly.add(caliper);
  }

  return { assembly, spinGroup };
}

/**
 * Builds the sculpted hero GT supercar using a beveled ExtrudeGeometry side profile,
 * clearcoat MeshPhysicalMaterial paint, raked glasshouse cabin, swan-neck rear wing,
 * carbon diffuser, quad titanium exhausts, and LED light bar.
 */
export function createHeroSportsCar(
  initialFinish: CarFinishId,
  shadowTex: THREE.Texture,
  carbonTex?: THREE.Texture
): HeroCarRig {
  const preset = CAR_FINISHES.find((f) => f.id === initialFinish) ?? CAR_FINISHES[0];

  const root = new THREE.Group();
  root.add(createContactShadow(2.75, 5.45, shadowTex));

  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: preset.hex,
    metalness: preset.metalness,
    roughness: Math.max(0.24, preset.roughness),
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.85,
  });
  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: carbonTex ? 0xd8dee9 : 0x181b21,
    map: carbonTex ?? null,
    roughness: carbonTex ? 0.34 : 0.42,
    metalness: carbonTex ? 0.24 : 0.35,
    clearcoat: carbonTex ? 0.65 : 0.2,
    clearcoatRoughness: 0.14,
  });
  const boreMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.25,
    metalness: 0.4,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: preset.caliperHex,
    metalness: 0.45,
    roughness: 0.28,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff0d1a,
    emissiveIntensity: 1.85,
    roughness: 0.16,
  });

  // Sculpted lower body side silhouette (extruded along X axis, facing -Z)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.12, 0.24); // front bottom lip
  hullShape.lineTo(-2.24, 0.46); // front bumper curve
  hullShape.quadraticCurveTo(-2.12, 0.72, -1.62, 0.8); // sloped hood nose
  hullShape.lineTo(-0.82, 0.86); // hood top
  hullShape.lineTo(1.18, 0.92); // beltline rising to rear haunch
  hullShape.quadraticCurveTo(1.88, 0.94, 2.18, 0.82); // rear deck
  hullShape.lineTo(2.24, 0.46); // rear fascia
  hullShape.lineTo(2.04, 0.26); // rear diffuser cut
  hullShape.closePath();

  const hullWidth = 1.76;
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: hullWidth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 14,
  });
  // Rotate so shape X maps to world Z (negative Z is forward), centered on X
  hullGeo.rotateY(-Math.PI / 2);
  hullGeo.translate(hullWidth / 2, 0, 0);

  const hull = new THREE.Mesh(hullGeo, paintMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyTiltGroup.add(hull);

  // Subtle hood crease lines & carbon aero extractor vent
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.42), carbonMat);
  hoodVent.position.set(0, 0.83, -1.32);
  hoodVent.rotation.x = 0.08;
  bodyTiltGroup.add(hoodVent);

  // Smooth sculpted fender haunches blending into body sides + recessed wheel wells
  [-0.9, 0.9].forEach((fx) => {
    const frontFenderGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.26, 18, 1, false, 0, Math.PI);
    frontFenderGeo.rotateZ(Math.PI / 2);
    frontFenderGeo.scale(1.0, 0.62, 1.38);
    const frontFender = new THREE.Mesh(frontFenderGeo, paintMat);
    frontFender.position.set(fx, 0.56, -1.28);
    frontFender.castShadow = true;
    bodyTiltGroup.add(frontFender);

    const rearFenderGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 18, 1, false, 0, Math.PI);
    rearFenderGeo.rotateZ(Math.PI / 2);
    rearFenderGeo.scale(1.0, 0.66, 1.48);
    const rearFender = new THREE.Mesh(rearFenderGeo, paintMat);
    rearFender.position.set(fx, 0.6, 1.24);
    rearFender.castShadow = true;
    bodyTiltGroup.add(rearFender);

    // Dark recessed wheel well liners
    [-1.28, 1.28].forEach((wz) => {
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.43, 0.43, 0.24, 14),
        boreMat
      );
      liner.rotation.z = Math.PI / 2;
      liner.position.set(fx * 0.88, 0.43, wz);
      bodyTiltGroup.add(liner);
    });

    // Side carbon skirts between wheels
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 1.66), carbonMat);
    skirt.position.set(fx * 1.02, 0.24, 0);
    bodyTiltGroup.add(skirt);

    // Side aero intake blade
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.58), carbonMat);
    intake.position.set(fx * 1.05, 0.6, 0.48);
    bodyTiltGroup.add(intake);
  });

  // Sculpted raked glasshouse cabin (fastback coupe profile)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.86, 0.84);
  cabinShape.lineTo(-0.16, 1.28); // raked windshield
  cabinShape.quadraticCurveTo(0.48, 1.34, 1.0, 1.17); // curved roofline
  cabinShape.lineTo(1.72, 0.88); // fastback rear window
  cabinShape.closePath();

  const cabinWidth = 1.36;
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: cabinWidth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 12,
  });
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.translate(cabinWidth / 2, 0, 0);
  const cabin = new THREE.Mesh(cabinGeo, sharedGlassMat);
  cabin.castShadow = true;
  bodyTiltGroup.add(cabin);

  // Subtle body-colored roof arch panel + shark-fin antenna + rear engine louver slats
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.88), paintMat);
  roofCap.position.set(0, 1.31, 0.34);
  roofCap.rotation.x = 0.07;
  bodyTiltGroup.add(roofCap);

  const finAntenna = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.22), carbonMat);
  finAntenna.position.set(0, 1.34, 0.72);
  finAntenna.rotation.x = -0.22;
  bodyTiltGroup.add(finAntenna);

  // Mid-engine rear deck louvers visible under fastback slope
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.024, 0.08), carbonMat);
    slat.position.set(0, 1.07 - i * 0.048, 1.22 + i * 0.14);
    slat.rotation.x = 0.32;
    bodyTiltGroup.add(slat);
  }

  // Carbon front splitter & wide rear diffuser panel (clearly outside rear hull bevel)
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.07, 0.56), carbonMat);
  splitter.position.set(0, 0.22, -2.08);
  bodyTiltGroup.add(splitter);

  const rearFasciaTrim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.28, 0.14), carbonMat);
  rearFasciaTrim.position.set(0, 0.68, 2.26);
  bodyTiltGroup.add(rearFasciaTrim);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 0.28), carbonMat);
  diffuser.position.set(0, 0.34, 2.2);
  bodyTiltGroup.add(diffuser);

  // Diffuser vertical aero fins + GT3 center F1 rain/brake light
  [-0.58, -0.22, 0.22, 0.58].forEach((fx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.24), carbonMat);
    fin.position.set(fx, 0.3, 2.33);
    bodyTiltGroup.add(fin);
  });
  const f1RainLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), brakeLightMat);
  f1RainLight.position.set(0, 0.3, 2.36);
  bodyTiltGroup.add(f1RainLight);

  // Swan-neck GT carbon rear wing
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.05, 0.36), carbonMat);
  wingBlade.position.set(0, 1.24, 2.02);
  wingBlade.rotation.x = 0.11;
  wingBlade.castShadow = true;
  bodyTiltGroup.add(wingBlade);

  [-0.99, 0.99].forEach((ex) => {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.46), paintMat);
    endplate.position.set(ex, 1.22, 2.02);
    bodyTiltGroup.add(endplate);
  });
  [-0.46, 0.46].forEach((sx) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.36, 0.16), carbonMat);
    pylon.position.set(sx, 1.06, 1.98);
    pylon.rotation.x = -0.18;
    bodyTiltGroup.add(pylon);
  });

  // Aerodynamic side mirrors
  [-0.9, 0.9].forEach((mx) => {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.07), carbonMat);
    stalk.position.set(mx, 0.93, -0.58);
    bodyTiltGroup.add(stalk);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.095, 0.14), paintMat);
    cap.position.set(mx * 1.12, 0.96, -0.56);
    bodyTiltGroup.add(cap);
  });

  // Front LED headlights
  [-0.66, 0.66].forEach((hx) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.1), sharedHeadlightMat);
    lamp.position.set(hx, 0.64, -2.26);
    lamp.rotation.y = hx < 0 ? 0.18 : -0.18;
    bodyTiltGroup.add(lamp);
  });

  // Smoked recessed taillight housing + continuous dual-tier crimson LED signature
  const tailHousing = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 0.04), housingMat);
  tailHousing.position.set(0, 0.72, 2.33);
  bodyTiltGroup.add(tailHousing);

  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.042, 0.045), brakeLightMat);
  rearBar.position.set(0, 0.73, 2.35);
  bodyTiltGroup.add(rearBar);

  [-0.62, 0.62].forEach((tx) => {
    const upperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.038, 0.055), brakeLightMat);
    upperBlade.position.set(tx, 0.76, 2.36);
    bodyTiltGroup.add(upperBlade);

    const lowerBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.036, 0.055), brakeLightMat);
    lowerBlade.position.set(tx * 1.03, 0.68, 2.36);
    bodyTiltGroup.add(lowerBlade);
  });

  // Rear license plate mounted cleanly inside dark diffuser recess
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.13, 0.04), sharedPlateMat);
  plate.position.set(0, 0.56, 2.34);
  bodyTiltGroup.add(plate);

  // Quad titanium exhaust tips with hollow dark inner bores & dual-core nitro plasma flames
  const exhaustFlames: THREE.Mesh[] = [];
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  [-0.56, -0.4, 0.4, 0.56].forEach((ex, i) => {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.24, 14),
      sharedChromeMat
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.3, 2.34);
    bodyTiltGroup.add(pipe);

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.043, 0.043, 0.05, 12),
      boreMat
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(ex, 0.3, 2.445);
    bodyTiltGroup.add(bore);

    if (i === 1 || i === 2) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.68, 10), outerFlameMat);
      outer.rotation.x = Math.PI / 2;
      outer.position.set(ex, 0.3, 2.74);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.42, 8), innerFlameMat);
      inner.position.set(0, -0.08, 0);
      outer.add(inner);
      outer.visible = false;
      bodyTiltGroup.add(outer);
      exhaustFlames.push(outer);
    }
  });

  // 4 detailed wheels with front steering pivots and stationary brake calipers
  const spinWheels: THREE.Group[] = [];
  const frontLeftPivot = new THREE.Group();
  const frontRightPivot = new THREE.Group();

  const wSpecs = [
    { x: -0.96, y: 0.4, z: -1.28, r: 0.4, w: 0.3, front: true, left: true },
    { x: 0.96, y: 0.4, z: -1.28, r: 0.4, w: 0.3, front: true, left: false },
    { x: -0.98, y: 0.42, z: 1.28, r: 0.42, w: 0.35, front: false, left: true },
    { x: 0.98, y: 0.42, z: 1.28, r: 0.42, w: 0.35, front: false, left: false },
  ];

  for (const ws of wSpecs) {
    const { assembly, spinGroup } = createDetailedWheel(ws.r, ws.w, caliperMat, true);
    spinWheels.push(spinGroup);
    if (ws.front) {
      const pivot = ws.left ? frontLeftPivot : frontRightPivot;
      pivot.position.set(ws.x, ws.y, ws.z);
      pivot.add(assembly);
      root.add(pivot);
    } else {
      assembly.position.set(ws.x, ws.y, ws.z);
      root.add(assembly);
    }
  }

  return {
    root,
    bodyTiltGroup,
    paintMaterials: [paintMat],
    caliperMaterials: [caliperMat],
    brakeLightMat,
    frontLeftPivot,
    frontRightPivot,
    spinWheels,
    exhaustFlames,
    applyFinish(finishId: CarFinishId) {
      const next = CAR_FINISHES.find((f) => f.id === finishId);
      if (!next) return;
      paintMat.color.setHex(next.hex);
      paintMat.metalness = next.metalness;
      paintMat.roughness = next.roughness;
      caliperMat.color.setHex(next.caliperHex);
    },
  };
}

/**
 * Builds a realistic everyday highway sedan (composite multi-part Group).
 */
export function createTrafficSedan(colorHex: number, shadowTex: THREE.Texture): TrafficCarMesh {
  const root = new THREE.Group();
  root.add(createContactShadow(2.45, 5.0, shadowTex));

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.55,
    roughness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.58, 4.32), bodyMat);
  lower.position.y = 0.62;
  lower.castShadow = true;
  lower.receiveShadow = true;
  root.add(lower);

  const greenhouse = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.52, 2.25), sharedGlassMat);
  greenhouse.position.set(0, 1.14, 0.18);
  greenhouse.castShadow = true;
  root.add(greenhouse);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.48), bodyMat);
  roof.position.set(0, 1.4, 0.18);
  root.add(roof);

  // Bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.2), sharedCarbonMat);
  frontBumper.position.set(0, 0.36, -2.14);
  root.add(frontBumper);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.26, 0.22), sharedCarbonMat);
  rearBumper.position.set(0, 0.38, 2.12);
  root.add(rearBumper);

  // Side mirrors & B-pillar trim for realistic silhouette
  [-0.89, 0.89].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.14), bodyMat);
    mirror.position.set(mx * 1.12, 0.98, -0.58);
    root.add(mirror);
  });
  const bPillar = new THREE.Mesh(new THREE.BoxGeometry(1.59, 0.5, 0.1), sharedCarbonMat);
  bPillar.position.set(0, 1.14, 0.18);
  root.add(bPillar);

  // Dark recessed wheel well arches + Lights & plate
  [-0.84, 0.84].forEach((wx) => {
    [-1.28, 1.28].forEach((wz) => {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.22, 12), sharedCarbonMat);
      arch.rotation.z = Math.PI / 2;
      arch.position.set(wx, 0.41, wz);
      root.add(arch);
    });
  });

  [-0.66, 0.66].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), sharedHeadlightMat);
    hl.position.set(lx, 0.68, -2.17);
    root.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.08), sharedTrafficTailMat);
    tl.position.set(lx, 0.72, 2.17);
    root.add(tl);
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.04), sharedPlateMat);
  plate.position.set(0, 0.58, 2.18);
  root.add(plate);

  const spinWheels: THREE.Group[] = [];
  [
    [-0.92, 0.38, -1.28],
    [0.92, 0.38, -1.28],
    [-0.92, 0.38, 1.28],
    [0.92, 0.38, 1.28],
  ].forEach(([x, y, z]) => {
    const { assembly, spinGroup } = createDetailedWheel(0.38, 0.26);
    assembly.position.set(x, y, z);
    root.add(assembly);
    spinWheels.push(spinGroup);
  });

  return { root, spinWheels, halfW: 0.96, halfL: 2.16, type: 'sedan' };
}

/**
 * Builds a realistic modern highway SUV with tall greenhouse and roof rails.
 */
export function createTrafficSUV(colorHex: number, shadowTex: THREE.Texture): TrafficCarMesh {
  const root = new THREE.Group();
  root.add(createContactShadow(2.6, 5.25, shadowTex));

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.48,
    roughness: 0.32,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.86, 4.5), bodyMat);
  lower.position.y = 0.84;
  lower.castShadow = true;
  lower.receiveShadow = true;
  root.add(lower);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.72, 2.86), bodyMat);
  cabin.position.set(0, 1.6, 0.34);
  cabin.castShadow = true;
  root.add(cabin);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.48, 2.52), sharedGlassMat);
  windows.position.set(0, 1.62, 0.3);
  root.add(windows);

  [-0.72, 0.72].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.2), sharedChromeMat);
    rail.position.set(rx, 2.0, 0.34);
    root.add(rail);
  });

  const cladding = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.22, 4.54), sharedCarbonMat);
  cladding.position.y = 0.44;
  root.add(cladding);

  // Side mirrors & window pillars
  [-1.02, 1.02].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.15), bodyMat);
    mirror.position.set(mx * 1.08, 1.38, -0.78);
    root.add(mirror);
  });
  [-0.25, 0.85].forEach((pz) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.46, 0.12), sharedCarbonMat);
    pillar.position.set(0, 1.62, pz);
    root.add(pillar);
  });

  [-0.68, 0.68].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.08), sharedHeadlightMat);
    hl.position.set(lx, 0.96, -2.26);
    root.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), sharedTrafficTailMat);
    tl.position.set(lx, 1.0, 2.26);
    root.add(tl);
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.04), sharedPlateMat);
  plate.position.set(0, 0.84, 2.27);
  root.add(plate);

  const spinWheels: THREE.Group[] = [];
  [
    [-0.96, 0.44, -1.36],
    [0.96, 0.44, -1.36],
    [-0.96, 0.44, 1.36],
    [0.96, 0.44, 1.36],
  ].forEach(([x, y, z]) => {
    const { assembly, spinGroup } = createDetailedWheel(0.44, 0.3);
    assembly.position.set(x, y, z);
    root.add(assembly);
    spinWheels.push(spinGroup);
  });

  return { root, spinWheels, halfW: 1.02, halfL: 2.28, type: 'suv' };
}

/**
 * Builds a realistic commercial box truck with separate cab, mirrors, cargo box,
 * amber marker lights, and steel bumper.
 */
export function createTrafficTruck(colorHex: number, shadowTex: THREE.Texture): TrafficCarMesh {
  const root = new THREE.Group();
  root.add(createContactShadow(2.85, 7.6, shadowTex));

  const cabMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.45,
    roughness: 0.36,
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: 0xd9dde2,
    metalness: 0.12,
    roughness: 0.65,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 6.7), sharedCarbonMat);
  chassis.position.set(0, 0.56, 0.1);
  root.add(chassis);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.92, 1.92), cabMat);
  cab.position.set(0, 1.48, -2.28);
  cab.castShadow = true;
  root.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.72, 0.08), sharedGlassMat);
  windshield.position.set(0, 1.78, -3.25);
  root.add(windshield);

  // Heavy-duty side tow mirrors
  [-1.16, 1.16].forEach((mx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), sharedCarbonMat);
    arm.position.set(mx, 1.76, -2.7);
    root.add(arm);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.18), sharedCarbonMat);
    housing.position.set(mx * 1.08, 1.72, -2.7);
    root.add(housing);
  });

  const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.55, 4.9), cargoMat);
  cargo.position.set(0, 2.02, 1.15);
  cargo.castShadow = true;
  cargo.receiveShadow = true;
  root.add(cargo);

  // Rear roll-up door trim frame & reflective chevron strip
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.28, 0.06), sharedRimMat);
  doorFrame.position.set(0, 1.96, 3.61);
  root.add(doorFrame);

  // Side vertical cargo ribs for realistic silhouette
  [-1.14, 1.14].forEach((sx) => {
    [-0.4, 1.15, 2.7].forEach((sz) => {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.5, 0.1), sharedRimMat);
      rib.position.set(sx, 2.02, sz);
      root.add(rib);
    });
  });

  // Top amber clearance marker lights
  [-0.95, 0.95].forEach((ax) => {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.08), sharedAmberMat);
    marker.position.set(ax, 3.22, 3.62);
    root.add(marker);
  });

  // Headlights & taillights
  [-0.76, 0.76].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.08), sharedHeadlightMat);
    hl.position.set(lx, 0.88, -3.25);
    root.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.1), sharedTrafficTailMat);
    tl.position.set(lx, 0.74, 3.62);
    root.add(tl);
  });

  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 0.12), sharedCarbonMat);
  rearBar.position.set(0, 0.44, 3.6);
  root.add(rearBar);

  const spinWheels: THREE.Group[] = [];
  [
    [-1.02, 0.46, -2.2],
    [1.02, 0.46, -2.2],
    [-1.04, 0.46, 0.78],
    [1.04, 0.46, 0.78],
    [-1.04, 0.46, 2.48],
    [1.04, 0.46, 2.48],
  ].forEach(([x, y, z]) => {
    const { assembly, spinGroup } = createDetailedWheel(0.46, 0.34, undefined, true);
    assembly.position.set(x, y, z);
    root.add(assembly);
    spinWheels.push(spinGroup);
  });

  return { root, spinWheels, halfW: 1.15, halfL: 3.45, type: 'truck' };
}
