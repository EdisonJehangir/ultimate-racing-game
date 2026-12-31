import * as THREE from 'three';

function createChevronStripTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic deck rails
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);

  // Bright painted forward chevron arrows
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let y = 26; y < h; y += 52) {
    ctx.beginPath();
    ctx.moveTo(26, y + 24);
    ctx.lineTo(w / 2, y);
    ctx.lineTo(w - 26, y + 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

function createRampDeckTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, w, h);

  // Diagonal hazard yellow/black border stripes
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 14, h);
  ctx.fillRect(w - 14, 0, 14, h);
  ctx.fillStyle = '#111827';
  for (let y = 0; y < h; y += 28) {
    ctx.fillRect(0, y, 14, 12);
    ctx.fillRect(w - 14, y, 14, 12);
  }

  // Glowing amber boost launch chevrons pointing forward (-Z)
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let y = 32; y < h; y += 58) {
    ctx.beginPath();
    ctx.moveTo(28, y + 28);
    ctx.lineTo(w / 2, y);
    ctx.lineTo(w - 28, y + 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a high-visibility highway launch ramp with hazard stripes and guide beacons.
 */
export function createLaunchRamp(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const deckTex = createRampDeckTexture();

  const width = 2.85;
  const length = 9.0;
  const height = 1.4;

  // Wedge side silhouette extruded cleanly
  const shape = new THREE.Shape();
  shape.moveTo(-length / 2, 0); // far/top launch lip (-Z)
  shape.lineTo(-length / 2, height);
  shape.lineTo(length / 2, 0.04); // near entry lip (+Z)
  shape.lineTo(length / 2, 0);
  shape.closePath();

  const wedgeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });
  wedgeGeo.rotateY(-Math.PI / 2);
  wedgeGeo.translate(width / 2, 0, 0);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.42,
  });
  const wedge = new THREE.Mesh(wedgeGeo, steelMat);
  wedge.castShadow = true;
  wedge.receiveShadow = true;
  group.add(wedge);

  // Sloped illuminated launch deck surface
  const slopeLen = Math.hypot(length, height);
  const deckGeo = new THREE.PlaneGeometry(width - 0.08, slopeLen);
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    emissive: 0xf59e0b,
    emissiveMap: deckTex,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    metalness: 0.25,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.rotation.x = -Math.PI / 2 + Math.atan2(height, length);
  deck.position.set(0, height * 0.5 + 0.04, 0);
  group.add(deck);

  // Glowing side launch beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const beaconGeo = new THREE.BoxGeometry(0.14, 0.28, 0.14);
  [-width / 2 + 0.05, width / 2 - 0.05].forEach((bx) => {
    const bNear = new THREE.Mesh(beaconGeo, beaconMat);
    bNear.position.set(bx, 0.22, length / 2 - 0.1);
    group.add(bNear);
    const bFar = new THREE.Mesh(beaconGeo, beaconMat);
    bFar.position.set(bx, height + 0.18, -length / 2 + 0.12);
    group.add(bFar);
  });

  return {
    group,
    dispose() {
      deckTex.dispose();
      wedgeGeo.dispose();
      steelMat.dispose();
      deckGeo.dispose();
      deckMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
    },
  };
}

/**
 * Builds a narrow barrier-lined Express Shortcut corridor along an outer lane
 * offering zero slow traffic, 1.5x score multiplier, and nitro bonus if threaded cleanly.
 */
export function createExpressCorridor(length = 68): {
  group: THREE.Group;
  innerHalfWidth: number;
  length: number;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const chevronTex = createChevronStripTexture();
  chevronTex.repeat.set(1, Math.round(length / 10));

  const innerHalfWidth = 1.52; // tight 3.04m corridor for hero car (1.76m wide)
  const wallThick = 0.28;
  const wallHeight = 0.88;

  // Illuminated floor strip inside narrow lane
  const floorGeo = new THREE.PlaneGeometry(innerHalfWidth * 2, length);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({
    map: chevronTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0.028;
  floor.renderOrder = 2;
  group.add(floor);

  // Concrete Jersey barrier side walls with amber hazard top rail
  const barrierGeo = new THREE.BoxGeometry(wallThick, wallHeight, length);
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.78,
    metalness: 0.15,
  });
  const railGeo = new THREE.BoxGeometry(wallThick + 0.04, 0.12, length);
  const railMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const warnGeo = new THREE.BoxGeometry(0.36, 0.92, 0.42);
  const warnMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

  [-innerHalfWidth - wallThick / 2, innerHalfWidth + wallThick / 2].forEach((wx) => {
    const wall = new THREE.Mesh(barrierGeo, barrierMat);
    wall.position.set(wx, wallHeight / 2, 0);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(wx, wallHeight + 0.04, 0);
    group.add(rail);

    // High-contrast warning bumper at entry tip (+Z)
    const tip = new THREE.Mesh(warnGeo, warnMat);
    tip.position.set(wx, 0.48, length / 2);
    group.add(tip);
  });

  // Overhead sleek entry & exit cyan arches
  const pillarGeo = new THREE.BoxGeometry(0.18, 3.8, 0.18);
  const archGeo = new THREE.BoxGeometry(innerHalfWidth * 2 + wallThick * 2 + 0.18, 0.24, 0.24);
  const archMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  [length / 2, -length / 2].forEach((az) => {
    [-innerHalfWidth - wallThick / 2, innerHalfWidth + wallThick / 2].forEach((px) => {
      const p = new THREE.Mesh(pillarGeo, barrierMat);
      p.position.set(px, 1.9, az);
      group.add(p);
    });
    const bar = new THREE.Mesh(archGeo, archMat);
    bar.position.set(0, 3.8, az);
    group.add(bar);
  });

  return {
    group,
    innerHalfWidth,
    length,
    dispose() {
      chevronTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      barrierGeo.dispose();
      barrierMat.dispose();
      railGeo.dispose();
      railMat.dispose();
      warnGeo.dispose();
      warnMat.dispose();
      pillarGeo.dispose();
      archGeo.dispose();
      archMat.dispose();
    },
  };
}

/**
 * Lightweight 3D falling rain streak field surrounding the player camera.
 */
export function createRainSystem(count = 220): {
  lines: THREE.LineSegments;
  update: (dt: number, speed: number, intensity: number) => void;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 2 * 3);
  const drops: { x: number; y: number; z: number; vy: number }[] = [];

  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 38;
    const y = Math.random() * 16;
    const z = -44 + Math.random() * 54;
    const vy = 22 + Math.random() * 8;
    drops.push({ x, y, z, vy });
    const base = i * 6;
    positions[base] = x;
    positions[base + 1] = y;
    positions[base + 2] = z;
    positions[base + 3] = x;
    positions[base + 4] = y - 1.1;
    positions[base + 5] = z + 0.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.visible = false;
  lines.frustumCulled = false;

  return {
    lines,
    update(dt: number, speed: number, intensity: number) {
      if (intensity <= 0.01) {
        lines.visible = false;
        return;
      }
      lines.visible = true;
      mat.opacity = 0.22 + intensity * 0.34;

      const streakLen = 0.75 + speed * 0.012 + intensity * 0.45;
      const arr = geo.attributes.position.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const d = drops[i];
        d.y -= d.vy * (0.85 + intensity * 0.45) * dt;
        d.z += (speed * 0.52 + 8) * dt;
        if (d.y < 0 || d.z > 12) {
          d.x = (Math.random() - 0.5) * 38;
          d.y = 13 + Math.random() * 5;
          d.z = -46 + Math.random() * 34;
        }
        const base = i * 6;
        arr[base] = d.x;
        arr[base + 1] = d.y;
        arr[base + 2] = d.z;
        arr[base + 3] = d.x - 0.08 * intensity;
        arr[base + 4] = d.y - streakLen;
        arr[base + 5] = d.z + streakLen * 0.55;
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
