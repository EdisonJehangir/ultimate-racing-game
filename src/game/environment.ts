import * as THREE from 'three';
import { HALF_ROAD, ROAD_WIDTH } from './rules';
import {
  createCityFacadeTextures,
  createHighwayRoadTextures,
  createHighwaySignTexture,
  createLeafClusterTexture,
  createMountainTextures,
  createPineFoliageTexture,
  createRumbleCurbTexture,
  createSkyDomeTexture,
  createTerrainTextures,
  createWaterNormalMap,
  fbm2D,
} from './textures';
import type { TimeOfDay, WeatherType } from './types';

export interface EnvironmentRig {
  roadTexture: THREE.CanvasTexture;
  curbTexture: THREE.CanvasTexture;
  laneDashes: THREE.Mesh[];
  roadStuds: THREE.Mesh[];
  guardPosts: THREE.Mesh[];
  streetLights: THREE.Group[];
  gantries: THREE.Group[];
  trees: THREE.Group[];
  skylineBuildings: THREE.Group[];
  skyMesh: THREE.Mesh;
  oceanMat: THREE.MeshStandardMaterial;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  lampBulbMat: THREE.MeshBasicMaterial;
  buildingEmissiveMats: THREE.MeshStandardMaterial[];
  applyAtmosphere: (timeOfDay: TimeOfDay) => void;
  applyWeather: (weather: WeatherType, timeOfDay: TimeOfDay) => void;
  scroll: (deltaZ: number) => void;
  updateWater: (dt: number) => void;
  dispose: () => void;
}

const LANE_DIVIDERS = [-3.5, 0, 3.5];

export function buildLandscapeEnvironment(
  scene: THREE.Scene,
  anisotropy: number,
  isSoftwareGl: boolean
): EnvironmentRig {
  const disposables: (THREE.Texture | THREE.Material | THREE.BufferGeometry)[] = [];

  // 1. Lighting Rig (warm/cool contrast, tight shadow frustum for single shadow caster)
  const hemiLight = new THREE.HemisphereLight(0xaad1f0, 0x4c483d, 0.9);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.2);
  sunLight.position.set(-42, 26, -65);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 180;
    const d = 28;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
  }
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x88b4e8, 0.72);
  rimLight.position.set(28, 16, 40);
  scene.add(rimLight);

  // 2. Atmospheric Sky Dome
  const skyGeo = new THREE.SphereGeometry(360, 32, 20);
  const initialSkyTex = createSkyDomeTexture('golden');
  const skyMat = new THREE.MeshBasicMaterial({
    map: initialSkyTex,
    side: THREE.BackSide,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat, initialSkyTex);

  // 3. Weathered 4-Lane Asphalt Highway + Shoulders (tangent-space normal map)
  const roadTexBundle = createHighwayRoadTextures(anisotropy);
  const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 380);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: roadTexBundle.map,
    roughnessMap: roadTexBundle.roughnessMap,
    normalMap: roadTexBundle.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughness: 0.9,
    metalness: 0.1,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.position.set(0, 0, -145);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);
  disposables.push(roadGeo, roadMat, roadTexBundle.map, roadTexBundle.roughnessMap, roadTexBundle.normalMap);

  // 4. Red/White Rumble Curbs (offset cleanly above asphalt to avoid Z-fighting)
  const curbTex = createRumbleCurbTexture(anisotropy);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: curbTex,
    roughness: 0.82,
    metalness: 0.05,
  });
  const curbGeo = new THREE.BoxGeometry(0.42, 0.1, 380);
  [-HALF_ROAD - 0.2, HALF_ROAD + 0.2].forEach((cx) => {
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(cx, 0.05, -145);
    curb.receiveShadow = true;
    scene.add(curb);
  });
  disposables.push(curbGeo, curbMat, curbTex);

  // 5. Steel W-Beam Guardrails & Scrolling Posts
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    metalness: 0.78,
    roughness: 0.38,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x525d6c,
    metalness: 0.7,
    roughness: 0.45,
  });
  const railGeo = new THREE.BoxGeometry(0.14, 0.28, 380);
  const railRibGeo = new THREE.BoxGeometry(0.18, 0.055, 380);
  [-HALF_ROAD - 0.85, HALF_ROAD + 0.85].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(rx, 0.68, -145);
    rail.castShadow = true;
    scene.add(rail);

    // Corrugated W-beam upper and lower flange ribs catching grazing sunset light
    const ribTop = new THREE.Mesh(railRibGeo, railMat);
    ribTop.position.set(rx, 0.78, -145);
    scene.add(ribTop);

    const ribBot = new THREE.Mesh(railRibGeo, railMat);
    ribBot.position.set(rx, 0.58, -145);
    scene.add(ribBot);
  });
  disposables.push(railGeo, railRibGeo, railMat, postMat);

  const guardPosts: THREE.Mesh[] = [];
  const postGeo = new THREE.BoxGeometry(0.12, 0.85, 0.12);
  const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const reflectorGeo = new THREE.BoxGeometry(0.06, 0.12, 0.08);
  for (let z = 30; z >= -285; z -= 8) {
    [-HALF_ROAD - 0.92, HALF_ROAD + 0.92].forEach((px) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, 0.42, z);
      const refl = new THREE.Mesh(reflectorGeo, reflectorMat);
      refl.position.set(px < 0 ? 0.14 : -0.14, 0.25, 0);
      post.add(refl);
      scene.add(post);
      guardPosts.push(post);
    });
  }
  disposables.push(postGeo, reflectorGeo, reflectorMat);

  // 6. Dashed Lane Lines & Reflective Cat's-Eye Studs
  const dashGeo = new THREE.PlaneGeometry(0.17, 4.4);
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xebeef2,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const studGeo = new THREE.BoxGeometry(0.16, 0.04, 0.24);
  const studMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  const laneDashes: THREE.Mesh[] = [];
  const roadStuds: THREE.Mesh[] = [];

  for (let z = 32; z >= -276; z -= 11) {
    LANE_DIVIDERS.forEach((lx) => {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(lx, 0.022, z);
      scene.add(dash);
      laneDashes.push(dash);

      const stud = new THREE.Mesh(studGeo, studMat);
      stud.position.set(lx, 0.025, z + 5.5);
      scene.add(stud);
      roadStuds.push(stud);
    });
  }
  disposables.push(dashGeo, dashMat, studGeo, studMat);

  // 7. Rolling Landscape Terrain (Extended Beyond Horizon)
  const terrainTex = createTerrainTextures(anisotropy);
  const groundGeo = new THREE.PlaneGeometry(480, 420);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: terrainTex.map,
    bumpMap: terrainTex.bumpMap,
    bumpScale: 0.15,
    roughness: 0.96,
    metalness: 0.02,
  });
  const leftGround = new THREE.Mesh(groundGeo, groundMat);
  leftGround.rotation.x = -Math.PI / 2;
  leftGround.position.set(-HALF_ROAD - 240, -0.08, -145);
  leftGround.receiveShadow = true;
  scene.add(leftGround);

  // Narrow coastal embankment on right, then shimmering bay water!
  const rightEmbankGeo = new THREE.PlaneGeometry(24, 420);
  const rightEmbank = new THREE.Mesh(rightEmbankGeo, groundMat);
  rightEmbank.rotation.x = -Math.PI / 2;
  rightEmbank.position.set(HALF_ROAD + 12, -0.08, -145);
  rightEmbank.receiveShadow = true;
  scene.add(rightEmbank);

  const waterNormalMap = createWaterNormalMap(anisotropy);
  const oceanGeo = new THREE.PlaneGeometry(260, 460);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x264863,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.18,
    metalness: 0.78,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(HALF_ROAD + 150, -0.45, -145);
  scene.add(ocean);
  disposables.push(
    groundGeo,
    rightEmbankGeo,
    groundMat,
    oceanGeo,
    oceanMat,
    waterNormalMap,
    terrainTex.map,
    terrainTex.bumpMap
  );

  // 8. Layered Distant Rocky Mountain Ridges with Strata Textures & Elevation Shading
  const mountainTex = createMountainTextures(anisotropy);
  disposables.push(mountainTex.map, mountainTex.bumpMap);

  const buildMountainRidge = (
    width: number,
    depth: number,
    height: number,
    segX: number,
    segZ: number,
    tintHex: number,
    x: number,
    z: number,
    seed: number
  ) => {
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const lowCol = new THREE.Color(0x525a48); // olive chaparral base
    const midCol = new THREE.Color(0x8a7d6d); // warm sandstone rock mid-slope
    const highCol = new THREE.Color(0xb4a490); // sunlit granite ridge top
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const edgeFadeX = Math.pow(Math.max(0, Math.sin(Math.PI * ((vx + width / 2) / width))), 0.65);
      const edgeFadeZ = Math.pow(Math.max(0, Math.sin(Math.PI * ((vz + depth / 2) / depth))), 0.75);
      const ridge = fbm2D(vx * 0.017 + seed, vz * 0.017 + seed * 0.5);
      const crag = Math.abs(fbm2D(vx * 0.038 - seed, vz * 0.038 + seed * 1.3) - 0.5) * 0.25;
      const elevNorm = Math.min(1, Math.pow(Math.max(0, ridge + crag), 1.18) * edgeFadeX * edgeFadeZ);
      pos.setY(i, elevNorm * height);

      if (elevNorm < 0.45) {
        tmpCol.copy(lowCol).lerp(midCol, elevNorm / 0.45);
      } else {
        tmpCol.copy(midCol).lerp(highCol, (elevNorm - 0.45) / 0.55);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: tintHex,
      map: mountainTex.map,
      bumpMap: mountainTex.bumpMap,
      bumpScale: 0.45,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
      flatShading: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, -0.2, z);
    scene.add(mesh);
    disposables.push(geo, mat);
    return mesh;
  };

  // Left mountain range hugging the expressway vista
  buildMountainRidge(170, 420, 44, 32, 36, 0xdfe2d8, -108, -155, 2.3);
  // Distant majestic coastal peaks on the far horizon
  buildMountainRidge(480, 140, 62, 44, 22, 0xc3ccda, -40, -295, 7.1);
  // Far headland peninsula across the bay
  buildMountainRidge(140, 260, 26, 24, 24, 0xcad3dd, 155, -220, 12.7);

  // 9. Cobra-Head Highway Streetlamps
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.42 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  const streetLights: THREE.Group[] = [];

  const footingGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.45, 8);
  const footingMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92, metalness: 0.05 });

  for (let z = 24; z >= -262; z -= 26) {
    [-HALF_ROAD - 1.5, HALF_ROAD + 1.5].forEach((px, idx) => {
      const g = new THREE.Group();
      const footing = new THREE.Mesh(footingGeo, footingMat);
      footing.position.y = 0.22;
      g.add(footing);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 7.4, 8), poleMat);
      pole.position.y = 3.7;
      g.add(pole);

      const dir = idx === 0 ? 1 : -1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.11, 0.12), poleMat);
      arm.position.set(dir * 0.95, 7.35, 0);
      arm.rotation.z = dir * 0.06;
      g.add(arm);

      const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.34), poleMat);
      fixture.position.set(dir * 1.9, 7.38, 0);
      g.add(fixture);

      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.24), lampBulbMat);
      bulb.position.set(dir * 1.9, 7.28, 0);
      g.add(bulb);

      g.position.set(px, 0, z);
      scene.add(g);
      streetLights.push(g);
    });
  }
  disposables.push(poleMat, lampBulbMat, footingGeo, footingMat);

  // 10. Overhead Highway Sign Gantries with Steel Diagonal X-Truss Bracing
  const gantrySteelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.36 });
  const signConfigs = [
    { title: 'COASTAL EXPY  ▲', subtitle: 'BAYSIDE  ·  NORTH', route: '101', z: -95 },
    { title: 'HARBOR BRIDGE  1.2 KM', subtitle: 'LEFT LANES THRU  ·  KEEP CLEAR', route: '280', z: -235 },
  ];
  const gantries: THREE.Group[] = [];
  const trussDiagGeo = new THREE.BoxGeometry(0.08, 1.55, 0.08);
  const trussVertGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08);

  for (const sc of signConfigs) {
    const g = new THREE.Group();
    const span = ROAD_WIDTH + 3.2;

    [-span / 2, span / 2].forEach((sx) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 8.2, 10), gantrySteelMat);
      tower.position.set(sx, 4.1, 0);
      tower.castShadow = true;
      g.add(tower);

      const base = new THREE.Mesh(footingGeo, footingMat);
      base.position.set(sx, 0.22, 0);
      base.scale.set(1.8, 1.1, 1.8);
      g.add(base);
    });

    const beamTop = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.26, 0.26), gantrySteelMat);
    beamTop.position.set(0, 7.8, 0);
    g.add(beamTop);
    const beamBot = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.26, 0.26), gantrySteelMat);
    beamBot.position.set(0, 6.75, 0);
    g.add(beamBot);

    // Steel truss vertical posts & diagonal cross-bracing across the overhead span
    for (let tx = -span / 2 + 1.2; tx < span / 2 - 0.6; tx += 1.6) {
      const v = new THREE.Mesh(trussVertGeo, gantrySteelMat);
      v.position.set(tx, 7.28, 0);
      g.add(v);

      const d1 = new THREE.Mesh(trussDiagGeo, gantrySteelMat);
      d1.position.set(tx + 0.8, 7.28, 0);
      d1.rotation.z = 0.78;
      g.add(d1);

      const d2 = new THREE.Mesh(trussDiagGeo, gantrySteelMat);
      d2.position.set(tx + 0.8, 7.28, 0);
      d2.rotation.z = -0.78;
      g.add(d2);
    }

    const signTex = createHighwaySignTexture(sc.title, sc.subtitle, anisotropy, sc.route);
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      roughness: 0.72,
      metalness: 0.05,
    });
    const signPanel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.25, 0.22), signMat);
    signPanel.position.set(0, 7.28, 0.24);
    g.add(signPanel);

    g.position.set(0, 0, sc.z);
    scene.add(g);
    gantries.push(g);
    disposables.push(signTex, signMat);
  }
  disposables.push(gantrySteelMat, trussDiagGeo, trussVertGeo);

  // 11. Realistic Alpha-Cutout Crossed-Card Coastal Pines, Broadleaf Oaks & Embankment Shrubs
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3f3026, roughness: 0.96, metalness: 0.0 });
  const pineTex = createPineFoliageTexture(anisotropy);
  const leafTex = createLeafClusterTexture(anisotropy);
  const pineCardMat = new THREE.MeshStandardMaterial({
    map: pineTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  const leafCardMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pineCardGeo = new THREE.PlaneGeometry(4.4, 7.2);
  const oakCardGeo = new THREE.PlaneGeometry(3.8, 3.4);
  const shrubCardGeo = new THREE.PlaneGeometry(2.6, 1.75);
  const trees: THREE.Group[] = [];

  for (let z = 22; z >= -266; z -= 14) {
    // Rich grove on left hillside side, scattered coastal trees & shrubs along right embankment
    const placements: { x: number; isShrub?: boolean }[] = [
      { x: -(HALF_ROAD + 4.8 + Math.abs(Math.sin(z * 1.7)) * 10) },
      { x: -(HALF_ROAD + 16 + Math.abs(Math.cos(z * 0.9)) * 15) },
      { x: HALF_ROAD + 4.8 + Math.abs(Math.sin(z * 2.3)) * 5.2 },
      { x: -(HALF_ROAD + 3.0 + Math.abs(Math.cos(z * 1.3)) * 2.4), isShrub: true },
      { x: HALF_ROAD + 2.8 + Math.abs(Math.sin(z * 1.9)) * 1.8, isShrub: true },
    ];

    placements.forEach((pl, idx) => {
      const tree = new THREE.Group();
      const scale = 0.85 + Math.abs(Math.sin(z * 0.7 + idx * 3.1)) * 0.5;

      if (pl.isShrub) {
        for (let c = 0; c < 3; c++) {
          const card = new THREE.Mesh(shrubCardGeo, leafCardMat);
          card.position.y = 0.62 * scale;
          card.rotation.y = (c * Math.PI) / 3 + z * 0.25;
          card.scale.setScalar(scale * 0.9);
          tree.add(card);
        }
      } else {
        const isPine = (Math.abs(z) + idx) % 2 === 0;
        if (isPine) {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.23, 5.2 * scale, 7), trunkMat);
          trunk.position.y = 2.6 * scale;
          trunk.castShadow = true;
          tree.add(trunk);

          // 3 intersecting vertical pine-bough silhouette cards rotated 60° apart
          for (let c = 0; c < 3; c++) {
            const card = new THREE.Mesh(pineCardGeo, pineCardMat);
            card.position.y = 4.25 * scale;
            card.rotation.y = (c * Math.PI) / 3 + z * 0.17;
            card.scale.setScalar(scale);
            card.castShadow = false;
            tree.add(card);
          }
        } else {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 3.0 * scale, 7), trunkMat);
          trunk.position.y = 1.5 * scale;
          trunk.castShadow = true;
          tree.add(trunk);

          // Layered organic broadleaf canopy from crossed leaf cluster cards
          for (let c = 0; c < 3; c++) {
            const card = new THREE.Mesh(oakCardGeo, leafCardMat);
            card.position.y = 3.55 * scale;
            card.rotation.y = (c * Math.PI) / 3 + z * 0.11;
            card.scale.setScalar(scale);
            tree.add(card);
          }
          const crownCap = new THREE.Mesh(oakCardGeo, leafCardMat);
          crownCap.position.set(0, 4.15 * scale, 0);
          crownCap.rotation.x = -Math.PI / 2.2;
          crownCap.scale.setScalar(scale * 0.85);
          tree.add(crownCap);
        }
      }

      tree.position.set(pl.x, -0.05, z);
      scene.add(tree);
      trees.push(tree);
    });
  }
  disposables.push(trunkMat, pineTex, leafTex, pineCardMat, leafCardMat, pineCardGeo, oakCardGeo, shrubCardGeo);

  // 12. Distant Coastal City Skyline with Stepped Architectural Setbacks & Aviation Beacons
  const buildingEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82, metalness: 0.2 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const beaconGeo = new THREE.SphereGeometry(0.28, 6, 6);
  const skylineBuildings: THREE.Group[] = [];

  const facadeSets = [0, 1, 2, 3].map((v) => createCityFacadeTextures(anisotropy, v));
  facadeSets.forEach((fs) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fs.map,
      emissive: 0xffffff,
      emissiveMap: fs.emissiveMap,
      emissiveIntensity: 0.22,
      roughness: 0.78,
      metalness: 0.22,
    });
    buildingEmissiveMats.push(mat);
    disposables.push(fs.map, fs.emissiveMap, mat);
  });

  for (let z = 12; z >= -268; z -= 34) {
    const bGroup = new THREE.Group();
    const w = 10 + Math.abs(Math.sin(z * 1.1)) * 9;
    const d = 10 + Math.abs(Math.cos(z * 0.8)) * 8;
    const h = 14 + Math.abs(Math.sin(z * 0.47)) * 26;

    const mat = buildingEmissiveMats[Math.abs(z) % buildingEmissiveMats.length];
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    tower.position.y = h / 2;
    bGroup.add(tower);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.7, d + 0.4), roofMat);
    crown.position.y = h + 0.35;
    bGroup.add(crown);

    // Architectural stepped upper tier + rooftop mechanical penthouse
    const upperH = 3.2 + Math.abs(Math.cos(z * 0.73)) * 5.2;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, upperH, d * 0.62), mat);
    upper.position.y = h + 0.7 + upperH / 2;
    bGroup.add(upper);

    if (h > 25) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 4.8, 6), roofMat);
      spire.position.y = h + 0.7 + upperH + 2.4;
      bGroup.add(spire);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = h + 0.7 + upperH + 4.9;
      bGroup.add(beacon);
    }

    bGroup.position.set(-HALF_ROAD - 76 - Math.abs(Math.cos(z * 0.6)) * 28, -0.2, z);
    scene.add(bGroup);
    skylineBuildings.push(bGroup);
  }
  disposables.push(roofMat, beaconMat, beaconGeo);

  // Atmosphere switch helper (Golden Hour / Daylight / Twilight)
  const applyAtmosphere = (timeOfDay: TimeOfDay) => {
    const newSky = createSkyDomeTexture(timeOfDay);
    if (skyMat.map) skyMat.map.dispose();
    skyMat.map = newSky;
    skyMat.needsUpdate = true;

    if (timeOfDay === 'golden') {
      scene.fog = new THREE.FogExp2(0xd09e7c, 0.0042);
      scene.background = new THREE.Color(0xc99472);
      sunLight.color.setHex(0xffd39b);
      sunLight.intensity = 2.4;
      sunLight.position.set(-48, 22, -62);
      hemiLight.color.setHex(0x88b4e4);
      hemiLight.groundColor.setHex(0x5c4738);
      hemiLight.intensity = 0.95;
      rimLight.color.setHex(0x9ec5f0);
      rimLight.intensity = 0.7;
      oceanMat.color.setHex(0x3a5870);
      lampBulbMat.color.setHex(0xffdfa3);
      buildingEmissiveMats.forEach((m) => { m.emissiveIntensity = 0.38; });
    } else if (timeOfDay === 'daylight') {
      scene.fog = new THREE.FogExp2(0xc4dce8, 0.0036);
      scene.background = new THREE.Color(0xb8d4e6);
      sunLight.color.setHex(0xfff5e0);
      sunLight.intensity = 2.6;
      sunLight.position.set(-34, 52, -45);
      hemiLight.color.setHex(0x9ecff5);
      hemiLight.groundColor.setHex(0x5c614c);
      hemiLight.intensity = 1.15;
      rimLight.color.setHex(0xcce4ff);
      rimLight.intensity = 0.55;
      oceanMat.color.setHex(0x1f5f8c);
      lampBulbMat.color.setHex(0xd6dde6);
      buildingEmissiveMats.forEach((m) => { m.emissiveIntensity = 0.08; });
    } else {
      scene.fog = new THREE.FogExp2(0x282b42, 0.0052);
      scene.background = new THREE.Color(0x1c2138);
      sunLight.color.setHex(0x9ab0d8);
      sunLight.intensity = 1.15;
      sunLight.position.set(-40, 26, -58);
      hemiLight.color.setHex(0x3b4d7a);
      hemiLight.groundColor.setHex(0x2b242c);
      hemiLight.intensity = 0.75;
      rimLight.color.setHex(0xe5a27e);
      rimLight.intensity = 0.85;
      oceanMat.color.setHex(0x152236);
      lampBulbMat.color.setHex(0xffd088);
      buildingEmissiveMats.forEach((m) => { m.emissiveIntensity = 1.05; });
    }
  };

  const applyWeather = (weather: WeatherType, timeOfDay: TimeOfDay) => {
    if (weather === 'storm') {
      roadMat.roughness = 0.2;
      roadMat.metalness = 0.56;
      roadMat.color.setHex(0xbcc6d4);
      oceanMat.roughness = 0.12;
      scene.fog = new THREE.FogExp2(
        timeOfDay === 'daylight' ? 0x627080 : 0x182030,
        0.0076
      );
      sunLight.intensity = timeOfDay === 'daylight' ? 1.15 : 0.72;
      hemiLight.intensity = 0.62;
      lampBulbMat.color.setHex(0xffdfa8);
      buildingEmissiveMats.forEach((m) => { m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.9); });
    } else if (weather === 'rain') {
      roadMat.roughness = 0.3;
      roadMat.metalness = 0.42;
      roadMat.color.setHex(0xd4dce6);
      oceanMat.roughness = 0.14;
      scene.fog = new THREE.FogExp2(
        timeOfDay === 'daylight' ? 0x8ea6b8 : timeOfDay === 'golden' ? 0x9c8276 : 0x20273c,
        0.006
      );
      sunLight.intensity = timeOfDay === 'daylight' ? 1.6 : timeOfDay === 'golden' ? 1.45 : 0.9;
      hemiLight.intensity = 0.78;
      lampBulbMat.color.setHex(0xffdfa8);
    } else {
      roadMat.roughness = 0.9;
      roadMat.metalness = 0.1;
      roadMat.color.setHex(0xffffff);
      oceanMat.roughness = 0.18;
      applyAtmosphere(timeOfDay);
    }
  };

  applyAtmosphere('golden');

  const scroll = (deltaZ: number) => {
    roadTexBundle.map.offset.y += deltaZ * 0.052;
    roadTexBundle.roughnessMap.offset.y = roadTexBundle.map.offset.y;
    roadTexBundle.normalMap.offset.y = roadTexBundle.map.offset.y;

    for (let i = 0; i < laneDashes.length; i++) {
      const m = laneDashes[i];
      m.position.z += deltaZ;
      if (m.position.z > 38) m.position.z -= 319;
    }
    for (let i = 0; i < roadStuds.length; i++) {
      const m = roadStuds[i];
      m.position.z += deltaZ;
      if (m.position.z > 38) m.position.z -= 319;
    }
    for (let i = 0; i < guardPosts.length; i++) {
      const m = guardPosts[i];
      m.position.z += deltaZ;
      if (m.position.z > 36) m.position.z -= 320;
    }
    for (let i = 0; i < streetLights.length; i++) {
      const m = streetLights[i];
      m.position.z += deltaZ;
      if (m.position.z > 34) m.position.z -= 312;
    }
    for (let i = 0; i < gantries.length; i++) {
      const m = gantries[i];
      m.position.z += deltaZ;
      if (m.position.z > 30) m.position.z -= 280;
    }
    for (let i = 0; i < trees.length; i++) {
      const m = trees[i];
      m.position.z += deltaZ;
      if (m.position.z > 34) m.position.z -= 294;
    }
    for (let i = 0; i < skylineBuildings.length; i++) {
      const m = skylineBuildings[i];
      m.position.z += deltaZ;
      if (m.position.z > 36) m.position.z -= 308;
    }
  };

  const updateWater = (dt: number) => {
    waterNormalMap.offset.x = (waterNormalMap.offset.x + dt * 0.032) % 1;
    waterNormalMap.offset.y = (waterNormalMap.offset.y + dt * 0.018) % 1;
  };

  return {
    roadTexture: roadTexBundle.map,
    curbTexture: curbTex,
    laneDashes,
    roadStuds,
    guardPosts,
    streetLights,
    gantries,
    trees,
    skylineBuildings,
    skyMesh,
    oceanMat,
    sunLight,
    hemiLight,
    rimLight,
    lampBulbMat,
    buildingEmissiveMats,
    applyAtmosphere,
    applyWeather,
    scroll,
    updateWater,
    dispose() {
      disposables.forEach((d) => d.dispose());
      if (skyMat.map) skyMat.map.dispose();
    },
  };
}
