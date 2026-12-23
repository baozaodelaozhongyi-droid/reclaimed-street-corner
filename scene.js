import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  sharedUniforms,
  createCelMaterial,
  createFoliageMaterial,
  createWaterMaterial,
  createCausticsMaterial,
  createGodRayMaterial,
  createSkyDome,
  createMistMaterial,
  AnimeOutlinePass,
  createProceduralTextures,
} from './shaders.js';

// ============================================================================
// Deterministic PRNG for Rich, Consistent Procedural Craftsmanship
// ============================================================================
function createRng(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = createRng(20261223);
const rand = (min, max) => min + rng() * (max - min);

// ============================================================================
// Scene, Renderer, Camera & OrbitControls (Zero UI, Pure Miniature Model)
// ============================================================================
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9bd2e4, 0.0014);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.25,
  260
);
// Default Hero 3/4 Collectible Diorama View (frames full banyan crown + cutaway base!)
camera.position.set(27.5, 17.5, 28.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-0.6, 4.6, -0.5);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.65;
controls.minDistance = 8.0;
controls.maxDistance = 62.0;
controls.maxPolarAngle = Math.PI * 0.56;
controls.minPolarAngle = 0.14;
controls.update();

// Invisible developer query-string camera presets for automated multi-angle visual verification
const urlParams = new URLSearchParams(window.location.search);
const shotPreset = urlParams.get('shot');
const SHOT_PRESETS = {
  hero:     { pos: [27.5, 17.5, 28.5], target: [-0.6, 4.6, -0.5] },
  interior: { pos: [6.4, 3.2, 6.4],    target: [-2.4, 1.9, -4.4] },
  street:   { pos: [15.5, 6.5, 19.0],  target: [1.5, 1.8, 4.0] },
  canopy:   { pos: [22.0, 25.0, 21.0], target: [-1.4, 7.0, -1.4] },
  cutaway:  { pos: [19.5, 4.5, 21.0],  target: [0.0, -0.6, 1.5] },
  back34:   { pos: [-25.0, 16.5, 22.5],target: [-1.2, 4.4, 0.5] },
  eastside: { pos: [24.5, 10.8, -13.5],target: [0.8, 3.4, -2.5] },
};
if (shotPreset && SHOT_PRESETS[shotPreset]) {
  const s = SHOT_PRESETS[shotPreset];
  camera.position.set(...s.pos);
  controls.target.set(...s.target);
  controls.update();
}

// ============================================================================
// Lighting Setup: Warm Golden Afternoon Sun vs Cool Teal Canopy Shade
// + Bright Luminous Interior Bounce (秘密基地通透治愈感)
// ============================================================================
scene.add(createSkyDome());

// Main Warm Golden Sun Light aligned with sharedUniforms.uSunDir (-0.46, 0.78, -0.42)
const sunDir = sharedUniforms.uSunDir.value;
const sunLight = new THREE.DirectionalLight(0xfff1cc, 2.75);
sunLight.position.copy(sunDir).multiplyScalar(34);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 6;
sunLight.shadow.camera.far = 75;
const sd = 19;
sunLight.shadow.camera.left = -sd;
sunLight.shadow.camera.right = sd;
sunLight.shadow.camera.top = sd;
sunLight.shadow.camera.bottom = -sd;
sunLight.shadow.bias = -0.00055;
sunLight.shadow.normalBias = 0.035;
scene.add(sunLight);

// Cool Aqua-Sky / Moss-Earth Hemisphere Fill (clean anime shadow color!)
const hemiLight = new THREE.HemisphereLight(0xbce8f8, 0x4c7e68, 1.05);
scene.add(hemiLight);

// Gentle Warm Front-Right Bounce Fill so the street corner & cutaway faces stay crisp & readable
const bounceFill = new THREE.DirectionalLight(0xdaf3ea, 0.58);
bounceFill.position.set(18, 10, 22);
scene.add(bounceFill);

// Bright Warm Sun-Bounce Lights Inside 1F & 2F (makes the ruined interior radiant & inviting!)
const interiorLight1F = new THREE.PointLight(0xffe9a8, 11.5, 16.5, 1.35);
interiorLight1F.position.set(-2.2, 2.55, -2.8);
scene.add(interiorLight1F);

const interiorAquaBounce = new THREE.PointLight(0x9ff5e2, 5.2, 11.5, 1.45);
interiorAquaBounce.position.set(-0.6, 1.05, -0.6);
scene.add(interiorAquaBounce);

const interiorLight2F = new THREE.PointLight(0xfff0be, 7.5, 13.5, 1.4);
interiorLight2F.position.set(-3.2, 5.4, -5.2);
scene.add(interiorLight2F);

// ============================================================================
// Post-Processing Pipeline: Render -> Soft Anime Ink Outlines -> Gentle Bloom -> Output
// ============================================================================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const outlinePass = new AnimeOutlinePass(
  scene,
  camera,
  Math.floor(window.innerWidth * Math.min(window.devicePixelRatio || 1, 2)),
  Math.floor(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2))
);
composer.addPass(outlinePass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22, // crisp luminous anime bloom ONLY on true bright sun glints & god-rays
  0.46,
  0.97
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ============================================================================
// Material Palette & Shared Textures (三渲二通透翠绿、青苔绿、暖阳金黄 + 水泥灰白、锈红)
// ============================================================================
const tex = createProceduralTextures();

const M = {
  concrete: createCelMaterial({
    color: 0xebe8df,
    map: tex.concreteExterior,
    mossBaseY: 0.24,
    mossHeight: 1.45,
    dappleIntensity: 0.45,
    rimStrength: 0.22,
  }),
  concreteGraffiti: createCelMaterial({
    color: 0xeeeae0,
    map: tex.concreteGraffiti,
    mossBaseY: 0.24,
    mossHeight: 1.25,
    dappleIntensity: 0.45,
    rimStrength: 0.20,
  }),
  concreteSlab: createCelMaterial({
    color: 0xcfc9bc,
    map: tex.concreteExterior,
    dappleIntensity: 0.35,
    rimStrength: 0.16,
  }),
  interiorWall: createCelMaterial({
    color: 0xf7f1e3,
    map: tex.interiorPlaster,
    shadowTint: new THREE.Color(0x52827c),
    shadowTintStrength: 0.22,
    dappleIntensity: 0.36,
    rimStrength: 0.16,
  }),
  interiorTile: createCelMaterial({
    color: 0xf4f0e4,
    map: tex.interiorTile,
    dappleIntensity: 0.48,
    rimStrength: 0.12,
  }),
  asphalt: createCelMaterial({
    color: 0x909ca2,
    map: tex.asphaltRoad,
    shadowTint: new THREE.Color(0x286272),
    shadowTintStrength: 0.36,
    dappleIntensity: 0.68,
    rimStrength: 0.12,
  }),
  sidewalk: createCelMaterial({
    color: 0xe2dfd2,
    map: tex.sidewalkTile,
    dappleIntensity: 0.50,
    rimStrength: 0.14,
  }),
  cutaway: createCelMaterial({
    color: 0xd8cec0,
    map: tex.cutawayStrata,
    dappled: false,
    shadowTint: new THREE.Color(0x3a4c56),
    shadowTintStrength: 0.30,
    rimStrength: 0.14,
  }),
  plinth: createCelMaterial({
    color: 0x363e42,
    dappled: false,
    rimStrength: 0.18,
  }),
  soil: createCelMaterial({
    color: 0x7b5b43,
    dappleIntensity: 0.35,
    rimStrength: 0.10,
  }),
  rust: createCelMaterial({
    color: 0xa44d38,
    shadowTint: new THREE.Color(0x4b2f38),
    dappleIntensity: 0.30,
    rimStrength: 0.24,
  }),
  rustDark: createCelMaterial({
    color: 0x6e3b30,
    dappleIntensity: 0.24,
    rimStrength: 0.20,
  }),
  steel: createCelMaterial({
    color: 0x79878b,
    dappleIntensity: 0.32,
    rimStrength: 0.24,
  }),
  darkMetal: createCelMaterial({
    color: 0x3c474a,
    dappleIntensity: 0.22,
    rimStrength: 0.22,
  }),
  wood: createCelMaterial({
    color: 0xa87c52,
    dappleIntensity: 0.32,
    rimStrength: 0.18,
  }),
  woodDark: createCelMaterial({
    color: 0x5c3e2c,
    dappleIntensity: 0.25,
    rimStrength: 0.22,
  }),
  pianoWood: createCelMaterial({
    color: 0x432b24,
    shadowTint: new THREE.Color(0x283546),
    dappleIntensity: 0.26,
    rimStrength: 0.32,
  }),
  sofaCloth: createCelMaterial({
    color: 0xc29258,
    mossBaseY: 0.28,
    mossHeight: 0.65,
    dappleIntensity: 0.34,
    rimStrength: 0.20,
  }),
  creamPaint: createCelMaterial({
    color: 0xeee6d2,
    dappleIntensity: 0.36,
    rimStrength: 0.18,
  }),
  carBody: createCelMaterial({
    color: 0x6ba6a2,
    mossBaseY: -0.25,
    mossHeight: 0.95,
    dappleIntensity: 0.42,
    rimStrength: 0.28,
  }),
  carRoof: createCelMaterial({
    color: 0xede6d3,
    dappleIntensity: 0.42,
    rimStrength: 0.24,
  }),
  rubber: createCelMaterial({
    color: 0x363b3e,
    dappleIntensity: 0.24,
    rimStrength: 0.16,
  }),
  moss: createCelMaterial({
    color: 0x72be58,
    map: tex.mossVelvet,
    shadowTint: new THREE.Color(0x21645a),
    warmTint: new THREE.Color(0xfff09a),
    warmStrength: 0.24,
    dappleIntensity: 0.48,
    rimStrength: 0.24,
  }),
  mossBright: createCelMaterial({
    color: 0x92d65c,
    map: tex.mossVelvet,
    shadowTint: new THREE.Color(0x2c785c),
    dappleIntensity: 0.46,
    rimStrength: 0.28,
  }),
  bark: createCelMaterial({
    color: 0x8a7865,
    map: tex.barkBanyan,
    shadowTint: new THREE.Color(0x2d585a),
    dappleIntensity: 0.36,
    rimStrength: 0.24,
  }),
  aerialRoot: createCelMaterial({
    color: 0x876f58,
    dappleIntensity: 0.28,
    rimStrength: 0.22,
    swayAmp: 0.055,
    swayFreq: 1.35,
  }),
  glassBroken: new THREE.MeshPhysicalMaterial({
    color: 0xc2eff2,
    transparent: true,
    opacity: 0.44,
    roughness: 0.12,
    metalness: 0.05,
    side: THREE.DoubleSide,
  }),
  roadStripe: createCelMaterial({
    color: 0xe6e1cc,
    dappleIntensity: 0.52,
    rimStrength: 0.08,
  }),
  hazardYellow: createCelMaterial({
    color: 0xebbc42,
    dappleIntensity: 0.36,
    rimStrength: 0.20,
  }),
  pebble: createCelMaterial({
    color: 0xb7b8aa,
    dappleIntensity: 0.42,
    rimStrength: 0.20,
  }),
  // Backlit Translucent Foliage Materials
  canopyCore: createFoliageMaterial({
    color: 0x4eb857,
    sunColor: new THREE.Color(0xcff25a),
    shadowColor: new THREE.Color(0x1b625c),
    backlitColor: new THREE.Color(0xf8ef7c),
    swayAmp: 0.11,
    swayFreq: 1.45,
  }),
  canopyCards: createFoliageMaterial({
    color: 0x5cc459,
    sunColor: new THREE.Color(0xdcf664),
    shadowColor: new THREE.Color(0x1f685e),
    backlitColor: new THREE.Color(0xfff48a),
    map: tex.leafCluster,
    alphaTest: 0.42,
    swayAmp: 0.16,
    swayFreq: 1.75,
  }),
  ivyCards: createFoliageMaterial({
    color: 0x4db558,
    sunColor: new THREE.Color(0xbce85a),
    shadowColor: new THREE.Color(0x1e6056),
    backlitColor: new THREE.Color(0xeef27a),
    map: tex.leafCluster,
    alphaTest: 0.44,
    swayAmp: 0.065,
    swayFreq: 1.95,
  }),
  bougainvillea: createFoliageMaterial({
    color: 0xffffff,
    sunColor: new THREE.Color(0xff9eb6),
    shadowColor: new THREE.Color(0x88244f),
    backlitColor: new THREE.Color(0xffcad6),
    map: tex.bougainvillea,
    alphaTest: 0.42,
    swayAmp: 0.08,
    swayFreq: 2.0,
  }),
  fernLeaf: createFoliageMaterial({
    color: 0x62c254,
    sunColor: new THREE.Color(0xd0f466),
    shadowColor: new THREE.Color(0x236854),
    backlitColor: new THREE.Color(0xf5f584),
    swayAmp: 0.05,
    swayFreq: 2.1,
  }),
  vendingFront: createCelMaterial({
    color: 0xf7f2e8,
    map: tex.vendingFront,
    dappleIntensity: 0.34,
    rimStrength: 0.18,
  }),
  billboardAd: createCelMaterial({
    color: 0xf6f2e8,
    map: tex.billboardAd,
    dappleIntensity: 0.42,
    rimStrength: 0.16,
  }),
  busStopSign: createCelMaterial({
    color: 0xf8f4ea,
    map: tex.busStopSign,
    dappleIntensity: 0.34,
    rimStrength: 0.18,
  }),
  kioskSign: createCelMaterial({
    color: 0xf5f0e6,
    map: tex.kioskSign,
    dappleIntensity: 0.34,
    rimStrength: 0.18,
  }),
  clockFace: createCelMaterial({
    color: 0xffffff,
    map: tex.clockFace,
    dappled: false,
    rimStrength: 0.10,
  }),
  painting: createCelMaterial({
    color: 0xffffff,
    map: tex.painting,
    dappled: false,
    rimStrength: 0.10,
  }),
};

const itemMats = [
  createCelMaterial({ color: 0xde5c4c }),
  createCelMaterial({ color: 0x4ca6cc }),
  createCelMaterial({ color: 0xebbf46 }),
  createCelMaterial({ color: 0x62b868 }),
  M.creamPaint,
];

// ============================================================================
// Geometry & Placement Utility Helpers
// ============================================================================
const diorama = new THREE.Group();
scene.add(diorama);

function addMesh(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], opts = {}) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = opts.cast !== undefined ? opts.cast : true;
  mesh.receiveShadow = opts.receive !== undefined ? opts.receive : true;
  if (opts.noOutline) mesh.userData.noOutline = true;
  parent.add(mesh);
  return mesh;
}

function addBox(parent, w, h, d, mat, pos, rot = [0, 0, 0], opts = {}) {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, pos, rot, [1, 1, 1], opts);
}

function addCyl(parent, rt, rb, h, segs, mat, pos, rot = [0, 0, 0], opts = {}) {
  return addMesh(parent, new THREE.CylinderGeometry(rt, rb, h, segs), mat, pos, rot, [1, 1, 1], opts);
}

function addTube(parent, points, radius, mat, tubularSegs = 22, radialSegs = 7, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
  const mesh = addMesh(parent, geo, mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], opts);
  mesh.userData.curve = curve;
  return mesh;
}

// Reusable tapered organic branch builder (thicker at start, slimmer at tip)
function addTaperedTube(parent, points, rStart, rEnd, mat, tubularSegs = 24, radialSegs = 8, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
  const posAttr = geo.attributes.position;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.78));
    // Subtle organic fluting along banyan trunk
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(posAttr, idx).sub(center);
      const flute = 1.0 + Math.sin((j / radialSegs) * Math.PI * 6.0 + t * 5.0) * 0.12 * (1.0 - t * 0.6);
      v.multiplyScalar(radius * flute).add(center);
      posAttr.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  const mesh = addMesh(parent, geo, mat, [0, 0, 0], [0, 0, 0], [1, 1, 1], opts);
  mesh.userData.curve = curve;
  return mesh;
}

// Reusable velvety multi-lobe moss turf, miniature leafy shrub, fern & wildflower helpers
const mossGeo = new THREE.SphereGeometry(1, 10, 7);
{
  const mp = mossGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
    const bump = 1.0 + Math.sin(x * 5.2 + z * 4.7) * 0.18 + Math.cos(y * 6.0 + x * 3.1) * 0.12;
    mp.setXYZ(i, x * bump, y < 0 ? y * 0.25 : y * bump * 0.72, z * bump);
  }
  mossGeo.computeVertexNormals();
}
const flowerStemGeo = new THREE.CylinderGeometry(0.015, 0.02, 1, 5);
const petalGeo = new THREE.CircleGeometry(0.11, 6);
const flowerColors = [0xfff5c2, 0xffd54f, 0xffa6b8, 0xffffff, 0xb8e6ff];
const flowerMats = flowerColors.map((c) =>
  createCelMaterial({ color: c, dappled: false, rimStrength: 0.35, side: THREE.DoubleSide })
);

function addMossCushion(parent, x, y, z, rx = 0.45, ry = 0.12, rz = 0.45, bright = false) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const lobes = rx > 0.6 ? 4 : 3;
  for (let i = 0; i < lobes; i++) {
    const ox = i === 0 ? 0 : rand(-rx * 0.48, rx * 0.48);
    const oz = i === 0 ? 0 : rand(-rz * 0.48, rz * 0.48);
    const sc = i === 0 ? 0.85 : rand(0.42, 0.68);
    addMesh(
      g,
      mossGeo,
      (bright || i % 2 === 1) ? M.mossBright : M.moss,
      [ox, 0, oz],
      [0, rand(0, Math.PI * 2), 0],
      [rx * sc, Math.min(ry, 0.11) * rand(0.7, 1.1), rz * sc],
      { cast: false, receive: true, noOutline: true }
    );
  }
  parent.add(g);
  return g;
}

// Painterly miniature leafy shrub (layered leaf-cluster cards + tiny blossoms, zero plastic spheres!)
function addLeafyShrub(parent, x, y, z, scale = 0.65, worldOffset = null) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // Subtle dark-jade inner volume core
  addMesh(g, mossGeo, M.canopyCore, [0, scale * 0.25, 0], [0, rand(0, 6), 0], [scale * 0.68, scale * 0.56, scale * 0.68], {
    cast: true,
    noOutline: true,
  });
  // Overlapping painterly leaf-cluster cards directly in shrub group (works inside rotated parents like car!)
  const cardGeo = new THREE.PlaneGeometry(scale * 1.15, scale * 1.15);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand(-0.3, 0.3);
    const r = scale * rand(0.18, 0.56);
    const ly = scale * rand(0.16, 0.66);
    addMesh(
      g,
      cardGeo,
      M.ivyCards,
      [Math.cos(a) * r, ly, Math.sin(a) * r],
      [rand(-0.7, 0.7), rand(0, Math.PI * 2), rand(-0.5, 0.5)],
      [rand(0.75, 1.18), rand(0.75, 1.18), 1],
      { cast: false, noOutline: true }
    );
  }
  parent.add(g);
  return g;
}

function addFernCluster(parent, x, y, z, scale = 1.0, frondCount = 7) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const frondGeo = new THREE.PlaneGeometry(0.24 * scale, 0.82 * scale, 1, 4);
  const p = frondGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const py = p.getY(i);
    const t = (py + 0.41 * scale) / (0.82 * scale); // 0 at base, 1 at tip
    p.setX(i, p.getX(i) * Math.sin(t * Math.PI * 0.92 + 0.12));
    p.setZ(i, -Math.pow(t, 2.0) * 0.34 * scale);
    p.setY(i, t * 0.78 * scale);
  }
  frondGeo.computeVertexNormals();
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2 + rand(-0.25, 0.25);
    const frond = new THREE.Mesh(frondGeo, M.fernLeaf);
    frond.rotation.y = ang;
    frond.rotation.x = rand(0.32, 0.78);
    frond.castShadow = true;
    frond.receiveShadow = true;
    frond.userData.noOutline = true;
    g.add(frond);
  }
  parent.add(g);
  return g;
}

function addWildflowerPatch(parent, x, y, z, count = 6, spread = 0.55) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  for (let i = 0; i < count; i++) {
    const fx = rand(-spread, spread);
    const fz = rand(-spread, spread);
    const h = rand(0.22, 0.48);
    addMesh(g, flowerStemGeo, M.fernLeaf, [fx, h * 0.5, fz], [rand(-0.18, 0.18), 0, rand(-0.18, 0.18)], [1, h, 1], {
      cast: false,
      noOutline: true,
    });
    const mat = flowerMats[Math.floor(rng() * flowerMats.length)];
    addMesh(g, petalGeo, mat, [fx, h + 0.02, fz], [-Math.PI * 0.45 + rand(-0.3, 0.3), rand(0, 6), 0], [rand(0.7, 1.25), rand(0.7, 1.25), 1], {
      cast: false,
      noOutline: true,
    });
  }
  parent.add(g);
  return g;
}

function addGrassTuft(parent, x, y, z, blades = 7, hMin = 0.26, hMax = 0.55) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const bladeGeo = new THREE.ConeGeometry(0.036, 1.0, 3);
  bladeGeo.translate(0, 0.5, 0);
  for (let i = 0; i < blades; i++) {
    const h = rand(hMin, hMax);
    addMesh(
      g,
      bladeGeo,
      i % 2 === 0 ? M.fernLeaf : M.mossBright,
      [rand(-0.16, 0.16), 0, rand(-0.16, 0.16)],
      [rand(-0.32, 0.32), rand(0, Math.PI * 2), rand(-0.32, 0.32)],
      [1, h, 1],
      { cast: false, noOutline: true }
    );
  }
  parent.add(g);
  return g;
}

// ============================================================================
// Dynamic Animation Registries
// ============================================================================
const animatedCloths = [];
const animatedFish = [];
const animatedButterflies = [];
const animatedDragonflies = [];
const animatedDroplets = [];
const splashRings = [];
const animatedBirds = [];
let trafficLightFlicker = null;

// Collect all leaf-card instances & vine-card instances to batch efficiently in InstancedMeshes
const canopyCardTransforms = [];
const ivyCardTransforms = [];
const bougCardTransforms = [];

function pushCardTransform(list, pos, rot, scale) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(scale, scale, scale));
  list.push(m);
}

// Helper to coat a wall region or surface with lush Boston Ivy (爬山虎) and/or Bougainvillea (三角梅)
function sprinkleWallVines(x0, y0, z0, x1, y1, z1, normalAxis, count, withBoug = false) {
  for (let i = 0; i < count; i++) {
    const t1 = rng();
    const t2 = rng();
    const px = THREE.MathUtils.lerp(x0, x1, t1) + rand(-0.18, 0.18);
    const py = THREE.MathUtils.lerp(y0, y1, t2) + rand(-0.18, 0.18);
    const pz = THREE.MathUtils.lerp(z0, z1, t1) + rand(-0.18, 0.18);
    let rot;
    if (normalAxis === '+Z') rot = [rand(-0.28, 0.28), rand(-0.35, 0.35), rand(0, Math.PI * 2)];
    else if (normalAxis === '+X') rot = [rand(-0.28, 0.28), Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
    else if (normalAxis === '-Z') rot = [rand(-0.28, 0.28), Math.PI + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
    else if (normalAxis === '-X') rot = [rand(-0.28, 0.28), -Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
    else rot = [-Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2), rand(-0.3, 0.3)];

    pushCardTransform(ivyCardTransforms, [px, py, pz], rot, rand(0.68, 1.32));
    if (withBoug && rng() < 0.36) {
      const off = normalAxis === '+Z' ? [0, 0, 0.08] : normalAxis === '+X' ? [0.08, 0, 0] : [0, 0.08, 0];
      pushCardTransform(bougCardTransforms, [px + off[0], py + off[1], pz + off[2]], rot, rand(0.62, 1.15));
    }
  }
}

// ============================================================================
// 1. SQUARE DIORAMA BASE & CUTAWAY CROSS-SECTION (底座剖面、断裂柏油、钢筋、垂落树根藤蔓)
// ============================================================================
function buildDioramaBase() {
  const g = new THREE.Group();
  diorama.add(g);

  // Subtle matte collector's plinth trim at the very bottom for miniature collectible feel
  addBox(g, 24.36, 0.24, 24.36, M.plinth, [0, -3.06, 0]);

  // Main stratified cutaway base block (earth + concrete sub-slab cutaway texture on sides)
  const baseBlock = addBox(g, 24.0, 2.74, 24.0, M.cutaway, [0, -1.58, 0]);
  baseBlock.receiveShadow = true;

  // Fractured top road asphalt slab WITH a true carved elliptical hole for the recessed street pond at (1.6, 8.8)!
  const roadShape = new THREE.Shape();
  roadShape.moveTo(-12, -12);
  roadShape.lineTo(12, -12);
  roadShape.lineTo(12, 12);
  roadShape.lineTo(-12, 12);
  roadShape.closePath();

  // Organic pond basin cutout centered at world (x=1.6, z=8.8) -> in Shape coords (x, -z) after rotateX(-PI/2)
  const pondHole = new THREE.Path();
  const pondSegs = 28;
  for (let i = 0; i < pondSegs; i++) {
    const a = (i / pondSegs) * Math.PI * 2;
    const rx = 2.38 + Math.sin(a * 3.0 + 0.5) * 0.24 + Math.cos(a * 2.0) * 0.16;
    const rz = 1.88 + Math.cos(a * 3.0 - 0.3) * 0.20;
    const hx = 1.6 + Math.cos(a) * rx;
    const hy = -(8.8 + Math.sin(a) * rz); // negated because rotateX(-PI/2) maps shape +Y to world -Z
    if (i === 0) pondHole.moveTo(hx, hy);
    else pondHole.lineTo(hx, hy);
  }
  pondHole.closePath();
  roadShape.holes.push(pondHole);

  const roadGeo = new THREE.ExtrudeGeometry(roadShape, { depth: 0.22, bevelEnabled: false });
  roadGeo.rotateX(-Math.PI / 2);
  // Normalize UVs for tiling asphalt texture
  const rUv = roadGeo.attributes.uv;
  const rPos = roadGeo.attributes.position;
  for (let i = 0; i < rUv.count; i++) {
    rUv.setXY(i, (rPos.getX(i) + 12) / 24, (rPos.getZ(i) + 12) / 24);
  }
  addMesh(g, roadGeo, M.asphalt, [0, -0.22, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: true });

  // Recessed pond basin bowl directly underneath the cutout (warm sandy-jade riverbed + mossy walls)
  const pondBedGeo = new THREE.CylinderGeometry(2.65, 1.85, 0.56, 24, 1, true);
  const pondBedMat = createCelMaterial({ color: 0x627a66, dappleIntensity: 0.45, side: THREE.DoubleSide });
  addMesh(g, pondBedGeo, pondBedMat, [1.6, -0.26, 8.8], [0, 0, 0], [1.02, 1, 0.80], { cast: false });
  addMesh(
    g,
    new THREE.CircleGeometry(2.25, 24),
    createCelMaterial({ color: 0x8ea386, dappleIntensity: 0.52 }),
    [1.6, -0.46, 8.8],
    [-Math.PI / 2, 0, 0],
    [1.08, 0.86, 1],
    { cast: false }
  );

  // Raised L-shaped Corner Sidewalk Platform with curved street-corner curb!
  const swShape = new THREE.Shape();
  // Shape coords (x, -z) -> covers world x in [-12, 4.4], z in [-12, 4.4] with rounded corner at (4.4, 4.4)
  // Remember world z = -shapeY, so z = -12 is y = +12, z = +4.4 is y = -4.4
  swShape.moveTo(-12, 12);
  swShape.lineTo(4.4, 12);
  swShape.lineTo(4.4, -2.0);
  swShape.absarc(2.0, -2.0, 2.4, 0, -Math.PI / 2, true); // curves smoothly to (2.0, -4.4)
  swShape.lineTo(-12, -4.4);
  swShape.closePath();

  const swGeo = new THREE.ExtrudeGeometry(swShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  swGeo.rotateX(-Math.PI / 2);
  const sUv = swGeo.attributes.uv;
  const sPos = swGeo.attributes.position;
  for (let i = 0; i < sUv.count; i++) {
    sUv.setXY(i, (sPos.getX(i) + 12) / 16.4, (sPos.getZ(i) + 12) / 16.4);
  }
  addMesh(g, swGeo, M.sidewalk, [0, 0.0, 0], [0, 0, 0], [1, 1, 1], { cast: true, receive: true });

  // Faded White Japanese Crosswalk Zebra Stripes & Road Markings
  // South road crosswalk (x = -3.4..-1.3, spanning z = 5.4..10.8)
  for (let i = 0; i < 6; i++) {
    addBox(g, 2.1, 0.015, 0.52, M.roadStripe, [-2.35, 0.012, 5.45 + i * 1.02], [0, 0, 0], { cast: false });
  }
  // East road crosswalk (z = -3.2..-1.1, spanning x = 5.4..10.8)
  for (let i = 0; i < 6; i++) {
    addBox(g, 0.52, 0.015, 2.1, M.roadStripe, [5.45 + i * 1.02, 0.012, -2.15], [0, 0, 0], { cast: false });
  }
  // Faded yellow center/curb lines
  addBox(g, 6.2, 0.012, 0.16, M.hazardYellow, [-8.4, 0.012, 8.2], [0, 0, 0], { cast: false });
  addBox(g, 0.16, 0.012, 6.0, M.hazardYellow, [8.2, 0.012, -8.2], [0, 0, 0], { cast: false });

  // Cutaway Side-Wall 3D Details: Jagged Concrete Chunks, Exposed Bent Rebar, & Cut Pipes!
  const sides = [
    { axis: 'z', val: 12.02, dir: [0, 0, 1], rotY: 0 },
    { axis: 'x', val: 12.02, dir: [1, 0, 0], rotY: Math.PI / 2 },
    { axis: 'z', val: -12.02, dir: [0, 0, -1], rotY: Math.PI },
    { axis: 'x', val: -12.02, dir: [-1, 0, 0], rotY: -Math.PI / 2 },
  ];

  for (const s of sides) {
    // Jagged protruding asphalt & concrete broken lip blocks along cutaway edge
    for (let i = 0; i < 11; i++) {
      const along = -10.8 + i * 2.15 + rand(-0.4, 0.4);
      const yPos = rand(-0.72, -0.18);
      const px = s.axis === 'z' ? along : s.val;
      const pz = s.axis === 'z' ? s.val : along;
      addBox(
        g,
        rand(0.55, 1.35),
        rand(0.18, 0.42),
        rand(0.22, 0.42),
        i % 3 === 0 ? M.asphalt : M.concreteSlab,
        [px, yPos, pz],
        [rand(-0.18, 0.18), s.rotY + rand(-0.15, 0.15), rand(-0.15, 0.15)]
      );
    }

    // Protruding rusty rebar rods bent slightly downward out of the broken concrete slab!
    for (let i = 0; i < 12; i++) {
      const along = -10.6 + i * 1.9 + rand(-0.35, 0.35);
      const yPos = rand(-0.75, -0.28);
      const len = rand(0.45, 1.05);
      const px = s.axis === 'z' ? along : s.val;
      const pz = s.axis === 'z' ? s.val : along;
      const p0 = [px, yPos, pz];
      const p1 = [px + s.dir[0] * len * 0.55, yPos + rand(-0.08, 0.05), pz + s.dir[2] * len * 0.55];
      const p2 = [
        px + s.dir[0] * len,
        yPos - rand(0.12, 0.36),
        pz + s.dir[2] * len + (s.axis === 'z' ? rand(-0.18, 0.18) : 0),
      ];
      addTube(g, [p0, p1, p2], 0.026, M.rust, 8, 5);
    }

    // Protruding cutaway underground drainage / utility pipes
    const pipeOffsets = [-6.2, 3.8];
    for (const po of pipeOffsets) {
      const px = s.axis === 'z' ? po : s.val + s.dir[0] * 0.25;
      const pz = s.axis === 'z' ? s.val + s.dir[2] * 0.25 : po;
      const py = rand(-1.95, -1.22);
      const r = rand(0.18, 0.32);
      const rot = s.axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
      addCyl(g, r, r, 0.75, 12, M.rustDark, [px, py, pz], rot);
      addCyl(g, r * 0.78, r * 0.78, 0.78, 10, M.darkMetal, [px, py, pz], rot, { cast: false });
    }

    // Gnarled tree roots & cascading vines hugging tightly over the square base edges!
    for (let i = 0; i < 6; i++) {
      const along = -10.2 + i * 3.8 + rand(-0.7, 0.7);
      const px = s.axis === 'z' ? along : s.val;
      const pz = s.axis === 'z' ? s.val : along;
      const startY = (s.axis === 'z' && s.val < 0) || (s.axis === 'x' && s.val < 0) || along < 4.0 ? 0.22 : 0.01;
      const dropLen = rand(1.9, 3.4);
      const pts = [
        [px - s.dir[0] * 0.42, startY + 0.02, pz - s.dir[2] * 0.42],
        [px + s.dir[0] * 0.08, startY - 0.12, pz + s.dir[2] * 0.08],
        [px + s.dir[0] * 0.14 + (s.axis === 'z' ? rand(-0.28, 0.28) : 0), startY - dropLen * 0.48, pz + s.dir[2] * 0.14 + (s.axis === 'x' ? rand(-0.28, 0.28) : 0)],
        [px + s.dir[0] * 0.12 + (s.axis === 'z' ? rand(-0.42, 0.42) : 0), startY - dropLen, pz + s.dir[2] * 0.12 + (s.axis === 'x' ? rand(-0.42, 0.42) : 0)],
      ];
      addTaperedTube(g, pts, rand(0.075, 0.12), 0.018, i % 2 === 0 ? M.bark : M.aerialRoot, 14, 6);
      // Secondary small forked rootlet branching sideways across the cutaway soil
      const midPt = pts[2];
      addTaperedTube(
        g,
        [
          midPt,
          [midPt[0] + (s.axis === 'z' ? rand(-0.55, 0.55) : s.dir[0] * 0.08), midPt[1] - rand(0.5, 1.1), midPt[2] + (s.axis === 'x' ? rand(-0.55, 0.55) : s.dir[2] * 0.08)],
        ],
        0.042,
        0.012,
        M.bark,
        8,
        5
      );

      // Hanging leafy vine clusters clinging down the cutaway edge
      for (let k = 0; k < 5; k++) {
        const kt = 0.16 + k * 0.20;
        const vy = startY - dropLen * kt;
        pushCardTransform(
          ivyCardTransforms,
          [px + s.dir[0] * 0.20 + rand(-0.20, 0.20), vy, pz + s.dir[2] * 0.20 + rand(-0.20, 0.20)],
          [rand(-0.3, 0.3), s.rotY + rand(-0.4, 0.4), rand(0, 6)],
          rand(0.55, 0.96)
        );
      }
    }
  }
}

// ============================================================================
// 2. HALF-COLLAPSED 3.5-STORY JAPANESE CORNER BUILDING (半塌混凝土楼房 + 断板钢筋 + 爬山虎三角梅)
// ============================================================================
function buildCornerBuilding() {
  const g = new THREE.Group();
  diorama.add(g);

  // Building footprint: x in [-9.6, 1.8], z in [-9.6, 1.8], sits on sidewalk y = 0.24
  // Floor 1: y = 0.28..3.52 | Floor 2: y = 3.52..6.55 | Floor 3: y = 6.55..9.35

  // --- 1F Checkered Mossy Ceramic Tile Floor Slab ---
  addBox(g, 11.4, 0.10, 11.4, M.interiorTile, [-3.9, 0.26, -3.9], [0, 0, 0], { cast: false, receive: true });

  // --- Structural Reinforced Concrete Columns (Grid across building) ---
  const colPositions = [
    [-9.45, -9.45, 9.2],
    [-4.2,  -9.45, 9.2],
    [1.65,  -9.45, 9.2],
    [-9.45, -4.2,  9.2],
    [-9.45,  1.65, 8.4],
    [-4.2,   1.65, 6.4],
    [1.65,  -4.2,  6.5],
    [1.65,   1.65, 4.1], // Corner SE column snapped mid-2F for dramatic open cutaway!
  ];
  for (const [cx, cz, ch] of colPositions) {
    addBox(g, 0.46, ch, 0.46, M.concrete, [cx, 0.24 + ch * 0.5, cz]);
    // Broken top rebar spikes on snapped columns
    if (ch < 9.0) {
      for (let r = 0; r < 4; r++) {
        const rx = cx + (r % 2 === 0 ? -0.11 : 0.11);
        const rz = cz + (r < 2 ? -0.11 : 0.11);
        addTube(g, [[rx, 0.24 + ch - 0.1, rz], [rx + rand(-0.14, 0.14), 0.24 + ch + rand(0.35, 0.72), rz + rand(-0.14, 0.14)]], 0.024, M.rust, 6, 5);
      }
    }
  }

  // --- BACK NORTH WALL (z = -9.52) — Standing full 3 stories with interior plaster lining ---
  // Exterior weathered concrete face + bright interior plaster face
  addBox(g, 11.4, 9.15, 0.22, M.concrete, [-3.9, 4.82, -9.58]);
  addBox(g, 11.1, 3.22, 0.08, M.interiorWall, [-3.9, 1.92, -9.42]); // 1F bright plaster
  addBox(g, 11.1, 2.92, 0.08, M.interiorWall, [-3.9, 5.04, -9.42]); // 2F bright plaster

  // --- BACK WEST WALL (x = -9.52) — Standing 3 stories with graffiti exterior & side windows ---
  addBox(g, 0.24, 9.15, 7.2, M.concreteGraffiti, [-9.56, 4.82, -5.9]);
  addBox(g, 0.24, 3.3, 4.2, M.concreteGraffiti, [-9.56, 1.9, -0.3]);
  addBox(g, 0.24, 2.6, 4.2, M.concrete, [-9.56, 5.3, -0.3]);
  addBox(g, 0.08, 3.22, 10.9, M.interiorWall, [-9.40, 1.92, -3.9]);
  addBox(g, 0.08, 2.88, 10.9, M.interiorWall, [-9.40, 5.04, -3.9]);

  // --- FRONT-SOUTH 1F FACADE (z = +1.68) — Left pier/doorway + Right dramatically opened storefront! ---
  // Left wall segment (x = -9.6..-6.9) with faded retro signage & graffiti
  addBox(g, 2.7, 3.28, 0.26, M.concreteGraffiti, [-8.25, 1.88, 1.68]);
  // Doorway header above mossy stone entrance steps (x = -6.9..-5.1)
  addBox(g, 1.8, 0.85, 0.26, M.concrete, [-6.0, 3.10, 1.68]);
  // Mid wall pier behind vending machine (x = -5.1..-2.3)
  addBox(g, 2.8, 3.28, 0.26, M.concreteGraffiti, [-3.7, 1.88, 1.68]);
  // Right half (x = -2.3..+1.7): Broken low storefront sill + shattered glass window frame (wide open view into 1F!)
  addBox(g, 3.9, 0.56, 0.26, M.concrete, [-0.3, 0.54, 1.68]);
  addBox(g, 3.9, 0.34, 0.30, M.concrete, [-0.3, 3.35, 1.68]); // Storefront lintel beam
  // Rusted storefront aluminum mullions & jagged broken glass shards
  addBox(g, 0.07, 2.48, 0.08, M.rustDark, [-2.18, 1.98, 1.68]);
  addBox(g, 0.07, 2.48, 0.08, M.rustDark, [-0.25, 1.98, 1.68]);
  addBox(g, 0.07, 2.48, 0.08, M.rustDark, [1.55, 1.98, 1.68]);
  // Jagged translucent glass shards clinging to frame edges
  const shardShape1 = new THREE.Shape();
  shardShape1.moveTo(0, 0); shardShape1.lineTo(0.75, 0); shardShape1.lineTo(0.22, 0.65); shardShape1.lineTo(0, 0.92); shardShape1.closePath();
  addMesh(g, new THREE.ShapeGeometry(shardShape1), M.glassBroken, [-2.14, 0.82, 1.68], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
  const shardShape2 = new THREE.Shape();
  shardShape2.moveTo(0, 0); shardShape2.lineTo(-0.85, 0); shardShape2.lineTo(-0.35, -0.78); shardShape2.lineTo(0, -1.15); shardShape2.closePath();
  addMesh(g, new THREE.ShapeGeometry(shardShape2), M.glassBroken, [1.52, 3.18, 1.68], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });

  // --- FRONT-EAST 1F FACADE (x = +1.68) — Tall broken cafe window opening + northern wall ---
  addBox(g, 0.26, 3.28, 3.0, M.concreteGraffiti, [1.68, 1.88, -8.1]);
  // Wide open broken wall & shattered floor-to-ceiling window (z = -6.6..+1.6)
  addBox(g, 0.26, 0.48, 8.2, M.concrete, [1.68, 0.50, -2.5]);
  addBox(g, 0.30, 0.34, 5.2, M.concrete, [1.68, 3.35, -4.0]);
  addBox(g, 0.08, 2.52, 0.07, M.rustDark, [1.68, 1.98, -6.55]);
  addBox(g, 0.08, 2.52, 0.07, M.rustDark, [1.68, 1.98, -4.25]);
  addMesh(g, new THREE.ShapeGeometry(shardShape1), M.glassBroken, [1.68, 0.74, -6.5], [0, Math.PI / 2, 0], [1, 1.1, 1], { cast: false, noOutline: true });

  // --- 2F BROKEN FLOOR SLAB (y = 3.52) — L-Shaped Half-Collapsed Cutaway with Jagged Edges & Rebar! ---
  // Leaves the entire SE interior quadrant (x > -4.2, z > -3.6) dramatically open to sky & sun shafts!
  const slab2Shape = new THREE.Shape();
  // Shape (x, -z): covers x in [-9.6, 1.8] for z in [-9.6, -3.8], and x in [-9.6, -4.4] for z in [-3.8, 1.8]
  slab2Shape.moveTo(-9.6, 9.6);
  slab2Shape.lineTo(1.8, 9.6);
  slab2Shape.lineTo(1.8, 3.4);
  slab2Shape.lineTo(0.4, 3.9);
  slab2Shape.lineTo(-1.1, 3.1);
  slab2Shape.lineTo(-2.5, 4.1);
  slab2Shape.lineTo(-3.9, 3.2);
  slab2Shape.lineTo(-4.3, 1.6);
  slab2Shape.lineTo(-4.8, 0.2);
  slab2Shape.lineTo(-4.2, -1.8);
  slab2Shape.lineTo(-9.6, -1.8);
  slab2Shape.closePath();
  const slab2Geo = new THREE.ExtrudeGeometry(slab2Shape, { depth: 0.24, bevelEnabled: false });
  slab2Geo.rotateX(-Math.PI / 2);
  addMesh(g, slab2Geo, M.concreteSlab, [0, 3.40, 0]);

  // Protruding rusty rebar rods along the jagged torn 2F slab edge!
  const slab2RebarPts = [
    [1.1, 3.52, -3.6, 0.4, -0.35, 0.85],
    [-0.3, 3.52, -3.5, 0.2, -0.45, 0.95],
    [-1.7, 3.52, -3.7, -0.1, -0.30, 1.05],
    [-3.1, 3.52, -3.6, 0.3, -0.42, 0.88],
    [-4.3, 3.52, -2.0, 0.92, -0.36, 0.15],
    [-4.5, 3.52, -0.6, 0.85, -0.48, 0.22],
    [-4.2, 3.52,  0.8, 0.78, -0.28, -0.10],
  ];
  for (const [x, y, z, dx, dy, dz] of slab2RebarPts) {
    addTube(g, [[x, y, z], [x + dx * 0.55, y + dy * 0.25, z + dz * 0.55], [x + dx, y + dy, z + dz]], 0.024, M.rust, 8, 5);
  }

  // --- 2F Standing Partial Facade Walls & Cantilevered Balconies ---
  // 2F South-West wall (x = -9.6..-4.4, z = 1.68) with big broken balcony doorway
  addBox(g, 2.2, 3.0, 0.24, M.concrete, [-8.5, 5.1, 1.68]);
  addBox(g, 1.5, 0.75, 0.24, M.concrete, [-6.65, 6.22, 1.68]);
  addBox(g, 1.5, 3.0, 0.24, M.concrete, [-5.15, 5.1, 1.68]);

  // 2F South-West Balcony Slab + Rusty Iron Railings
  addBox(g, 5.4, 0.18, 1.15, M.concreteSlab, [-6.9, 3.52, 2.35]);
  addBox(g, 5.3, 0.05, 0.05, M.rust, [-6.9, 4.42, 2.86]);
  addBox(g, 0.05, 0.05, 1.12, M.rust, [-9.52, 4.42, 2.32]);
  addBox(g, 0.05, 0.05, 1.12, M.rust, [-4.28, 4.42, 2.32]);
  for (let bx = -9.4; bx <= -4.3; bx += 0.42) {
    addCyl(g, 0.018, 0.018, 0.86, 5, M.rustDark, [bx, 3.98, 2.86], [rand(-0.04, 0.04), 0, rand(-0.04, 0.04)]);
  }

  // 2F North-East wall (x = 1.68, z = -9.6..-4.2) with large broken window & balcony
  addBox(g, 0.24, 3.0, 1.9, M.concrete, [1.68, 5.1, -8.65]);
  addBox(g, 0.24, 0.65, 2.3, M.concrete, [1.68, 6.26, -6.55]);
  addBox(g, 0.24, 0.65, 2.3, M.concrete, [1.68, 3.94, -6.55]);
  addBox(g, 0.24, 2.8, 1.3, M.concrete, [1.68, 5.0, -4.75]);

  // 2F East Balcony + Rusty Iron Railings (draped in Bougainvillea!)
  addBox(g, 1.12, 0.18, 5.4, M.concreteSlab, [2.32, 3.52, -6.8]);
  addBox(g, 0.05, 0.05, 5.3, M.rust, [2.82, 4.42, -6.8]);
  addBox(g, 1.1, 0.05, 0.05, M.rust, [2.28, 4.42, -9.42]);
  addBox(g, 1.1, 0.05, 0.05, M.rust, [2.28, 4.42, -4.18]);
  for (let bz = -9.3; bz <= -4.2; bz += 0.42) {
    addCyl(g, 0.018, 0.018, 0.86, 5, M.rustDark, [2.82, 3.98, bz]);
  }

  // --- 3F BROKEN FLOOR SLAB (y = 6.55) & COLLAPSED ROOF SLAB (y = 9.35) ---
  // 3F covers mainly the NW corner, wrapping around the massive erupting banyan trunk!
  const slab3Shape = new THREE.Shape();
  slab3Shape.moveTo(-9.6, 9.6);
  slab3Shape.lineTo(1.8, 9.6);
  slab3Shape.lineTo(1.8, 5.8);
  slab3Shape.lineTo(-0.5, 6.2);
  slab3Shape.lineTo(-2.4, 5.4);
  slab3Shape.lineTo(-4.8, 6.4);
  slab3Shape.lineTo(-6.2, 4.2);
  slab3Shape.lineTo(-5.8, 0.8);
  slab3Shape.lineTo(-9.6, 0.8);
  slab3Shape.closePath();
  const slab3Geo = new THREE.ExtrudeGeometry(slab3Shape, { depth: 0.24, bevelEnabled: false });
  slab3Geo.rotateX(-Math.PI / 2);
  addMesh(g, slab3Geo, M.concreteSlab, [0, 6.45, 0]);

  // 3F Rebar jagged spikes
  const slab3Rebar = [
    [0.6, 6.56, -6.0, 0.25, -0.32, 0.85],
    [-1.4, 6.56, -5.8, -0.1, -0.40, 0.92],
    [-3.6, 6.56, -5.9, 0.2, -0.28, 0.78],
    [-5.8, 6.56, -3.5, 0.82, -0.35, 0.2],
    [-5.9, 6.56, -1.6, 0.75, -0.45, -0.1],
  ];
  for (const [x, y, z, dx, dy, dz] of slab3Rebar) {
    addTube(g, [[x, y, z], [x + dx * 0.5, y + dy * 0.2, z + dz * 0.5], [x + dx, y + dy, z + dz]], 0.024, M.rust, 8, 5);
  }

  // 3F Remaining Roof Slab (y = 9.30) — Ruptured dramatically around the central banyan trunk!
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-9.75, 9.75);
  roofShape.lineTo(1.95, 9.75);
  roofShape.lineTo(1.95, 6.8);
  roofShape.lineTo(-1.2, 7.2);
  roofShape.lineTo(-3.6, 6.6);
  roofShape.lineTo(-6.2, 6.0);
  roofShape.lineTo(-6.6, 2.2);
  roofShape.lineTo(-9.75, 2.2);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 0.26, bevelEnabled: false });
  roofGeo.rotateX(-Math.PI / 2);
  addMesh(g, roofGeo, M.concreteSlab, [0, 9.22, 0]);

  // Rooftop broken concrete collar chunks tilted upward as if cracked open by the giant banyan trunk!
  addBox(g, 1.85, 0.24, 1.15, M.concreteSlab, [-6.0, 9.52, -3.1], [0.18, 0.3, -0.34]);
  addBox(g, 1.65, 0.24, 1.05, M.concreteSlab, [-2.5, 9.48, -6.1], [-0.28, -0.2, 0.22]);
  addBox(g, 1.35, 0.22, 0.92, M.concreteSlab, [-5.6, 6.68, -2.5], [0.14, 0.4, -0.25]);

  // Broken parapet lip along intact NW roof edges
  addBox(g, 11.7, 0.72, 0.26, M.concrete, [-3.9, 9.78, -9.62]);
  addBox(g, 0.26, 0.72, 7.6, M.concrete, [-9.62, 9.78, -5.9]);
  // Rooftop galvanized water tank on rusty iron legs + outdoor AC condenser units
  const tankGroup = new THREE.Group();
  tankGroup.position.set(-7.9, 9.48, -7.8);
  addCyl(tankGroup, 0.78, 0.78, 1.38, 14, M.steel, [0, 1.15, 0]);
  addCyl(tankGroup, 0.80, 0.80, 0.14, 14, M.rust, [0, 1.88, 0]);
  for (const [lx, lz] of [[-0.52, -0.52], [0.52, -0.52], [-0.52, 0.52], [0.52, 0.52]]) {
    addCyl(tankGroup, 0.045, 0.045, 0.58, 6, M.rustDark, [lx, 0.29, lz]);
  }
  g.add(tankGroup);

  // Weathered Outdoor AC Condenser Units mounted on exterior East & South walls
  const addACUnit = (pos, rotY) => {
    const ac = new THREE.Group();
    ac.position.set(...pos);
    ac.rotation.y = rotY;
    addBox(ac, 0.78, 0.54, 0.34, M.creamPaint, [0, 0, 0]);
    addCyl(ac, 0.20, 0.20, 0.05, 12, M.darkMetal, [-0.14, 0.0, 0.16], [Math.PI / 2, 0, 0]);
    addBox(ac, 0.05, 0.05, 0.42, M.rust, [-0.32, -0.29, -0.02]);
    addBox(ac, 0.05, 0.05, 0.42, M.rust, [0.32, -0.29, -0.02]);
    g.add(ac);
  };
  addACUnit([2.02, 5.2, -8.5], Math.PI / 2);
  addACUnit([2.02, 2.25, -8.5], Math.PI / 2);
  addACUnit([-8.4, 2.45, 2.02], 0);
  addACUnit([-7.8, 9.75, -5.2], 0.35);

  // Torn vintage striped cafe awning over South 1F storefront & rusty rainwater downspouts!
  const awningGreen = createCelMaterial({ color: 0x39806c, side: THREE.DoubleSide, dappleIntensity: 0.42 });
  const awningCream = createCelMaterial({ color: 0xf0e8d0, side: THREE.DoubleSide, dappleIntensity: 0.42 });
  for (let st = 0; st < 7; st++) {
    const sx = -2.0 + st * 0.56;
    const len = st === 4 ? 0.65 : st === 5 ? 0.92 : 1.15; // torn ragged edge!
    addBox(g, 0.54, 0.04, len, st % 2 === 0 ? awningGreen : awningCream, [sx, 3.32 - len * 0.18, 1.85 + len * 0.44], [0.34, 0, rand(-0.04, 0.04)]);
  }
  // Rusty exterior rainwater downspout pipes clinging down building corners
  addCyl(g, 0.065, 0.065, 8.8, 8, M.rustDark, [-9.66, 4.65, 1.72]);
  addCyl(g, 0.065, 0.065, 8.8, 8, M.rustDark, [1.72, 4.65, -9.66]);
  // Exposed structural concrete ceiling beams under 2F slab & dangling broken fluorescent lamp!
  addBox(g, 11.1, 0.24, 0.28, M.concreteSlab, [-3.9, 3.28, -6.5]);
  addBox(g, 0.28, 0.24, 5.8, M.concreteSlab, [-4.2, 3.28, -6.6]);
  const fluor = new THREE.Group();
  fluor.position.set(-5.8, 2.95, -6.2);
  fluor.rotation.set(0.18, 0.1, -0.32);
  addBox(fluor, 1.45, 0.08, 0.16, M.creamPaint, [0, 0, 0]);
  addCyl(fluor, 0.025, 0.025, 1.38, 6, M.glassBroken, [0, -0.06, 0], [0, 0, Math.PI / 2], { cast: false, noOutline: true });
  g.add(fluor);

  // Exterior Concrete Stair Flight Inside West Wall (1F -> 2F)
  for (let step = 0; step < 12; step++) {
    const t = step / 11;
    addBox(g, 1.35, 0.24, 0.34, M.concreteSlab, [-8.55, 0.40 + t * 3.05, -2.6 - t * 3.8]);
  }
  addTube(g, [[-7.92, 1.18, -2.5], [-7.92, 4.25, -6.45]], 0.032, M.rust, 10, 6);

  // --- Extinguished Vertical Japanese Neon Sign Frame (熄灭的霓虹招牌残骸) ---
  // 1) Hanging crookedly off the East 2F corner wall
  const neon1 = new THREE.Group();
  neon1.position.set(2.38, 5.05, -4.15);
  neon1.rotation.set(0.08, 0, -0.22); // tilted dramatically!
  addBox(neon1, 0.26, 2.45, 0.72, M.rustDark, [0, 0, 0]);
  addBox(neon1, 0.30, 2.25, 0.56, M.darkMetal, [0, 0, 0]);
  // Extinguished pale-mint / dead-pink curved glass neon tube rings
  const deadTubeMat = createCelMaterial({ color: 0xaab8b6, dappled: false, rimStrength: 0.35 });
  for (let k = 0; k < 4; k++) {
    addMesh(neon1, new THREE.TorusGeometry(0.16, 0.024, 6, 12), deadTubeMat, [0.16, 0.75 - k * 0.52, 0], [0, Math.PI / 2, 0]);
  }
  // Support brackets & dangling snapped wire
  addBox(neon1, 0.55, 0.06, 0.06, M.rust, [-0.36, 0.85, 0]);
  addTube(neon1, [[0, -1.2, 0], [0.22, -1.75, 0.14], [0.08, -2.25, -0.08]], 0.018, M.darkMetal, 10, 5);
  g.add(neon1);

  // 2) Second extinguished neon sign wreckage fallen onto sidewalk rubble near South facade
  const neon2 = new THREE.Group();
  neon2.position.set(-1.3, 0.38, 2.62);
  neon2.rotation.set(0.16, 0.52, 1.28);
  addBox(neon2, 0.22, 1.55, 0.55, M.rust, [0, 0, 0]);
  for (let k = 0; k < 3; k++) {
    addMesh(neon2, new THREE.TorusGeometry(0.13, 0.02, 6, 10), deadTubeMat, [0.13, 0.42 - k * 0.42, 0], [0, Math.PI / 2, 0]);
  }
  g.add(neon2);

  // Fallen Concrete Rubble Chunks around the breached SE corner & 1F floor
  for (let i = 0; i < 18; i++) {
    const rx = rand(-4.8, 2.5);
    const rz = rand(-2.5, 2.8);
    if (rx > -2.5 && rx < 0.8 && rz > -2.2 && rz < 0.8) continue; // keep center pond open
    addMesh(
      g,
      new THREE.DodecahedronGeometry(rand(0.14, 0.34), 0),
      i % 2 === 0 ? M.concreteSlab : M.concrete,
      [rx, 0.34, rz],
      [rand(0, 3), rand(0, 3), rand(0, 3)],
      [rand(0.8, 1.4), rand(0.45, 0.9), rand(0.8, 1.3)]
    );
  }

  // Lush Climbing Boston Ivy (爬山虎) & Vibrant Bougainvillea (三角梅) Over Exterior Walls & Balconies!
  sprinkleWallVines(-9.4, 0.5, 1.85, -2.2, 6.2, 1.85, '+Z', 58, true);
  sprinkleWallVines(1.85, 0.6, -9.3, 1.85, 6.4, -4.0, '+X', 54, true);
  sprinkleWallVines(-9.75, 1.0, -9.2, -9.75, 8.8, 1.2, '-X', 48, true);
  sprinkleWallVines(-9.2, 1.2, -9.75, 1.5, 8.8, -9.75, '-Z', 42, false);
  // Extra lavish bougainvillea cascades draping over BOTH 2F balconies!
  sprinkleWallVines(-9.3, 3.2, 2.94, -4.4, 4.6, 2.94, '+Z', 32, true);
  sprinkleWallVines(2.92, 3.2, -9.2, 2.92, 4.6, -4.2, '+X', 32, true);
  // Rooftop moss & grass tufts along broken roof edges
  for (let i = 0; i < 14; i++) {
    addMossCushion(g, rand(-9.3, -6.4), 9.50, rand(-9.3, -2.6), rand(0.45, 0.95), 0.14, rand(0.45, 0.95), i % 2 === 0);
  }
  addGrassTuft(g, -6.5, 9.48, -3.5, 9, 0.32, 0.62);
  addWildflowerPatch(g, -7.2, 9.48, -4.2, 6, 0.65);
  addWildflowerPatch(g, -2.5, 9.48, -8.2, 5, 0.65);
}

// ============================================================================
// 3. RICH SUNLIT BUILDING INTERIOR (废墟内部生活痕迹 + 浅塘水波光斑 + 蔓延植物)
// ============================================================================
function buildBuildingInterior() {
  const g = new THREE.Group();
  diorama.add(g);

  // --- 1F Shallow Flooded Water Pond (strictly clipped inside 1F walls — ZERO bleed outside!) ---
  const inWaterShape = new THREE.Shape();
  // Shape coords (x, -z) -> world x in [-4.0, 1.46], z in [-3.8, 1.46]
  inWaterShape.moveTo(-3.9, 1.9);
  inWaterShape.quadraticCurveTo(-2.6, 3.85, -0.5, 3.65);
  inWaterShape.quadraticCurveTo(1.48, 3.40, 1.48, 1.25);
  inWaterShape.lineTo(1.48, -1.46);
  inWaterShape.lineTo(-2.25, -1.46);
  inWaterShape.quadraticCurveTo(-3.85, -1.15, -3.9, 1.9);
  const indoorWaterGeo = new THREE.ShapeGeometry(inWaterShape, 18);
  indoorWaterGeo.rotateX(-Math.PI / 2);
  // Normalize UVs [0..1] across pool extents so radial edge foam & shimmer work cleanly
  const iwPos = indoorWaterGeo.attributes.position;
  const iwUv = indoorWaterGeo.attributes.uv;
  for (let i = 0; i < iwPos.count; i++) {
    iwUv.setXY(i, (iwPos.getX(i) + 4.0) / 5.55, (iwPos.getZ(i) + 3.85) / 5.4);
  }
  const indoorWaterMat = createWaterMaterial({
    shallowColor: new THREE.Color(0x52e0cc),
    deepColor: new THREE.Color(0x1f9296),
    skyColor: new THREE.Color(0xbceef2),
    opacity: 0.42,
    flowDir: new THREE.Vector2(0.03, 0.05),
    rippleCenter1: new THREE.Vector2(-0.8, -1.4),
    rippleCenter2: new THREE.Vector2(-2.1, -0.3),
    indoor: true,
  });
  addMesh(g, indoorWaterGeo, indoorWaterMat, [0, 0.35, 0], [0, 0, 0], [1, 1, 1], {
    cast: false,
    receive: false,
    noOutline: true,
  });

  // --- Animated Shimmering Water Caustics Reflected onto 1F Ceiling & Inner Walls! (波光反射到天花板上缓缓摇曳) ---
  const causticsMat = createCausticsMaterial();
  // Ceiling underside of remaining 2F slab (y = 3.37)
  addMesh(g, new THREE.PlaneGeometry(8.8, 5.4), causticsMat, [-4.2, 3.37, -6.6], [Math.PI / 2, 0, 0], [1, 1, 1], {
    cast: false,
    receive: false,
    noOutline: true,
  });
  // Lower sunny back North wall caustics reflection
  addMesh(g, new THREE.PlaneGeometry(7.2, 2.4), causticsMat, [-1.8, 1.95, -9.32], [0, 0, 0], [1, 1, 1], {
    cast: false,
    receive: false,
    noOutline: true,
  });

  // --- Old Upright Piano (旧钢琴) bathed in golden Tyndall light near North interior wall ---
  const piano = new THREE.Group();
  piano.position.set(-2.15, 0.31, -8.35);
  piano.rotation.y = 0.14;
  // Main upright mahogany cabinet
  addBox(piano, 1.72, 1.42, 0.68, M.pianoWood, [0, 0.71, 0]);
  // Keyboard shelf
  addBox(piano, 1.74, 0.14, 0.36, M.pianoWood, [0, 0.80, 0.44]);
  // Side support legs
  addBox(piano, 0.10, 0.74, 0.28, M.pianoWood, [-0.76, 0.37, 0.44]);
  addBox(piano, 0.10, 0.74, 0.28, M.pianoWood, [0.76, 0.37, 0.44]);
  // Crisp white ivory keys & black sharps!
  addBox(piano, 1.48, 0.05, 0.22, M.creamPaint, [0, 0.89, 0.46]);
  for (let k = 0; k < 14; k++) {
    if (k % 7 === 2 || k % 7 === 6) continue;
    addBox(piano, 0.05, 0.04, 0.13, M.darkMetal, [-0.66 + k * 0.102, 0.925, 0.41]);
  }
  // Slightly propped-open top lid + golden brass foot pedals
  addBox(piano, 1.74, 0.06, 0.70, M.pianoWood, [0, 1.50, -0.04], [-0.22, 0, 0]);
  for (const px of [-0.14, 0, 0.14]) {
    addBox(piano, 0.045, 0.03, 0.16, M.hazardYellow, [px, 0.06, 0.38]);
  }
  // Piano bench slightly pushed askew + moss & fern growing right off the piano lid!
  addBox(piano, 0.82, 0.08, 0.38, M.woodDark, [0.05, 0.48, 1.15], [0, -0.22, 0]);
  for (const [bx, bz] of [[-0.32, -0.14], [0.32, -0.14], [-0.32, 0.14], [0.32, 0.14]]) {
    addBox(piano, 0.06, 0.46, 0.06, M.woodDark, [0.05 + bx, 0.23, 1.15 + bz]);
  }
  addMossCushion(piano, -0.58, 1.54, 0.02, 0.32, 0.12, 0.26, true);
  addFernCluster(piano, -0.55, 1.54, -0.05, 0.55, 5);
  g.add(piano);

  // --- Dusty Vintage Sofa (积灰的沙发) & Overturned Cafe Tables/Chairs (翻倒的桌椅) ---
  const sofa = new THREE.Group();
  sofa.position.set(0.35, 0.31, -5.2);
  sofa.rotation.y = -Math.PI * 0.44;
  addBox(sofa, 2.05, 0.42, 0.92, M.sofaCloth, [0, 0.30, 0]);
  addBox(sofa, 2.05, 0.72, 0.24, M.sofaCloth, [0, 0.76, -0.34], [-0.12, 0, 0]);
  addBox(sofa, 0.24, 0.56, 0.92, M.sofaCloth, [-0.92, 0.54, 0]);
  addBox(sofa, 0.24, 0.56, 0.92, M.sofaCloth, [0.92, 0.54, 0]);
  // Cushions & moss tufts growing on dusty sofa
  addBox(sofa, 0.76, 0.16, 0.72, M.sofaCloth, [-0.40, 0.56, 0.06], [0, 0.05, 0]);
  addBox(sofa, 0.76, 0.16, 0.72, M.sofaCloth, [0.40, 0.56, 0.06], [0, -0.04, 0]);
  addMossCushion(sofa, -0.55, 0.68, 0.12, 0.28, 0.10, 0.24, true);
  g.add(sofa);

  // Cafe table & chairs helper
  const addCafeChair = (pos, rot) => {
    const ch = new THREE.Group();
    ch.position.set(...pos);
    ch.rotation.set(...rot);
    addBox(ch, 0.52, 0.06, 0.52, M.wood, [0, 0.48, 0]);
    addBox(ch, 0.52, 0.56, 0.06, M.wood, [0, 0.78, -0.23]);
    for (const [lx, lz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
      addBox(ch, 0.05, 0.48, 0.05, M.woodDark, [lx, 0.24, lz]);
    }
    g.add(ch);
  };
  // Overturned round cafe table near the shallow indoor puddle!
  const table1 = new THREE.Group();
  table1.position.set(-1.75, 0.66, -2.55);
  table1.rotation.set(1.22, 0.45, 0.28); // tipped over!
  addCyl(table1, 0.58, 0.58, 0.06, 14, M.wood, [0, 0.74, 0]);
  addCyl(table1, 0.05, 0.07, 0.72, 8, M.darkMetal, [0, 0.36, 0]);
  addCyl(table1, 0.32, 0.36, 0.05, 10, M.darkMetal, [0, 0.025, 0]);
  g.add(table1);

  // Standing wooden table & overturned chairs
  const table2 = new THREE.Group();
  table2.position.set(-2.3, 0.31, -5.6);
  addBox(table2, 1.15, 0.07, 0.76, M.wood, [0, 0.74, 0]);
  for (const [lx, lz] of [[-0.48, -0.30], [0.48, -0.30], [-0.48, 0.30], [0.48, 0.30]]) {
    addBox(table2, 0.06, 0.74, 0.06, M.woodDark, [lx, 0.37, lz]);
  }
  g.add(table2);
  addCafeChair([-1.1, 0.31, -5.4], [0, -0.6, 0]);
  addCafeChair([-0.6, 0.56, -2.1], [1.48, 0.3, 0.55]); // Knocked flat beside pond
  addCafeChair([-3.4, 0.54, -0.8], [-1.42, 0.85, 0.22]); // Overturned chair near window

  // --- Fallen Retail / Bookshop Shelves (倒塌的货架) & Scattered Cans/Boxes ---
  const buildShelf = (pos, rot) => {
    const sh = new THREE.Group();
    sh.position.set(...pos);
    sh.rotation.set(...rot);
    addBox(sh, 1.85, 2.05, 0.06, M.steel, [0, 1.02, -0.26]);
    for (let s = 0; s < 5; s++) {
      addBox(sh, 1.85, 0.05, 0.54, M.steel, [0, 0.14 + s * 0.46, 0]);
    }
    for (const sx of [-0.90, 0.90]) {
      addBox(sh, 0.06, 2.08, 0.54, M.rust, [sx, 1.04, 0]);
    }
    g.add(sh);
  };
  buildShelf([-7.65, 0.31, -3.0], [0, 0.35, -0.38]); // Tilted shelf leaning dramatically
  buildShelf([-6.1, 0.62, -0.65], [1.46, 0.28, 0.14]); // Fallen shelf lying on tile floor

  // Scattered colorful cans & retro boxes around fallen shelves
  for (let i = 0; i < 18; i++) {
    const ix = rand(-7.6, -4.6);
    const iz = rand(-2.8, 0.8);
    const m = itemMats[i % itemMats.length];
    if (i % 2 === 0) {
      addCyl(g, 0.06, 0.06, 0.18, 8, m, [ix, 0.38, iz], [Math.PI / 2, rand(0, 6), 0]);
    } else {
      addBox(g, rand(0.18, 0.32), rand(0.12, 0.22), rand(0.14, 0.26), m, [ix, 0.40, iz], [rand(-0.2, 0.2), rand(0, 6), rand(-0.2, 0.2)]);
    }
  }

  // --- Rusted Open Display Freezer / Icebox (锈蚀的冰柜) ---
  const freezer = new THREE.Group();
  freezer.position.set(-7.9, 0.31, 0.45);
  freezer.rotation.y = Math.PI * 0.48;
  addBox(freezer, 1.55, 0.82, 0.78, M.creamPaint, [0, 0.41, 0]);
  addBox(freezer, 1.58, 0.16, 0.80, M.rust, [0, 0.09, 0]); // Rusted bottom skirt
  addBox(freezer, 1.40, 0.05, 0.64, M.darkMetal, [0, 0.78, 0]); // Interior dark recess
  // Propped-open crooked glass freezer lid
  addBox(freezer, 0.76, 0.04, 0.68, M.glassBroken, [-0.36, 0.94, -0.06], [-0.42, 0.08, 0.18], { cast: false, noOutline: true });
  addBox(freezer, 0.74, 0.04, 0.66, M.steel, [0.38, 0.84, 0.02], [0, 0.05, 0]);
  addGrassTuft(freezer, -0.25, 0.80, 0.0, 6, 0.22, 0.45);
  g.add(freezer);

  // --- Fallen / Crooked Hanging Chandelier (坠落的吊灯) ---
  const chand = new THREE.Group();
  chand.position.set(-1.35, 2.22, -2.05);
  chand.rotation.set(0.38, 0.2, -0.44); // dangling precariously at an angle!
  const brassMat = createCelMaterial({ color: 0xc99c4e, dappled: false, rimStrength: 0.35 });
  const bulbMat = createCelMaterial({ color: 0xfff7dc, emissive: 0xffe4a0, emissiveIntensity: 0.18, dappled: false });
  addMesh(chand, new THREE.TorusGeometry(0.56, 0.032, 7, 16), brassMat, [0, 0, 0], [Math.PI / 2, 0, 0]);
  addCyl(chand, 0.035, 0.045, 0.46, 8, brassMat, [0, 0.22, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cx = Math.cos(a) * 0.56;
    const cz = Math.sin(a) * 0.56;
    addMesh(chand, new THREE.SphereGeometry(0.085, 8, 8), bulbMat, [cx, 0.08, cz]);
    addTube(chand, [[0, 0.36, 0], [cx * 0.6, 0.18, cz * 0.6], [cx, 0, cz]], 0.014, brassMat, 6, 4);
  }
  // Snapped ceiling suspension rod attaching up to broken 2F slab edge
  addTube(g, [[-1.65, 3.44, -3.25], [-1.52, 2.88, -2.65], [-1.35, 2.48, -2.10]], 0.022, M.rust, 10, 5);
  g.add(chand);

  // --- Crooked Wall Clock (歪斜的时钟) & Tilted Framed Pictures (相框) on North Interior Wall ---
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-2.6, 2.38, -9.32);
  clockGroup.rotation.z = 0.24; // noticeably crooked!
  addCyl(clockGroup, 0.36, 0.36, 0.08, 16, M.woodDark, [0, 0, 0], [Math.PI / 2, 0, 0]);
  addMesh(clockGroup, new THREE.CircleGeometry(0.31, 18), M.clockFace, [0, 0, 0.045]);
  g.add(clockGroup);

  const addFrame = (pos, rotZ, w, h) => {
    const fr = new THREE.Group();
    fr.position.set(...pos);
    fr.rotation.z = rotZ;
    addBox(fr, w + 0.10, h + 0.10, 0.05, M.woodDark, [0, 0, 0]);
    addMesh(fr, new THREE.PlaneGeometry(w, h), M.painting, [0, 0, 0.03]);
    g.add(fr);
  };
  addFrame([-0.3, 2.32, -9.33], -0.18, 0.85, 0.64);
  addFrame([-6.2, 2.25, -9.33], 0.22, 0.72, 0.56);

  // --- Corner Wooden Crates & Scattered Book Pages (角落的木箱与散落书页) ---
  const addCrate = (pos, rotY, s = 0.72) => {
    const cr = new THREE.Group();
    cr.position.set(...pos);
    cr.rotation.y = rotY;
    addBox(cr, s, s * 0.82, s, M.wood, [0, s * 0.41, 0]);
    addBox(cr, s + 0.03, 0.07, s + 0.03, M.woodDark, [0, s * 0.78, 0]);
    addBox(cr, s + 0.03, 0.07, s + 0.03, M.woodDark, [0, 0.06, 0]);
    g.add(cr);
  };
  addCrate([0.85, 0.31, -8.5], 0.18, 0.74);
  addCrate([0.82, 0.91, -8.45], -0.25, 0.56);
  addCrate([-8.35, 0.31, -8.1], 0.32, 0.78);
  addCrate([-7.55, 0.31, -8.4], -0.12, 0.64);

  // Scattered fluttering/resting book pages across floor & window ledge
  const pageGeo = new THREE.PlaneGeometry(0.24, 0.32, 2, 2);
  const pAttr = pageGeo.attributes.position;
  for (let i = 0; i < pAttr.count; i++) {
    pAttr.setZ(i, Math.sin(pAttr.getX(i) * 14.0) * 0.025);
  }
  pageGeo.computeVertexNormals();
  const pageMat = createCelMaterial({ color: 0xfbf6e4, side: THREE.DoubleSide, dappleIntensity: 0.4 });
  for (let i = 0; i < 24; i++) {
    const px = rand(-7.2, 1.1);
    const pz = rand(-8.2, 1.2);
    addMesh(g, pageGeo, pageMat, [px, 0.37, pz], [-Math.PI / 2 + rand(-0.08, 0.08), rand(0, Math.PI * 2), 0], [rand(0.8, 1.2), rand(0.8, 1.2), 1], {
      cast: false,
      noOutline: true,
    });
  }

  // --- Creeping Indoor Vegetation (植物从窗口向室内蔓延，蕨类、苔藓与野花沿墙根铺开) ---
  const indoorPlantSpots = [
    [-1.4, 0.31, 1.35], [0.5, 0.31, 1.32], [1.32, 0.31, -0.4], [1.32, 0.31, -2.8],
    [1.32, 0.31, -5.8], [-4.8, 0.31, 1.2], [-8.8, 0.31, -6.5], [-3.2, 0.31, -8.8],
    [0.8, 0.31, -7.2], [-6.8, 0.31, -8.9],
  ];
  for (let i = 0; i < indoorPlantSpots.length; i++) {
    const [ix, iy, iz] = indoorPlantSpots[i];
    addMossCushion(g, ix, iy + 0.04, iz, rand(0.45, 0.85), 0.13, rand(0.45, 0.85), i % 2 === 0);
    addFernCluster(g, ix + rand(-0.2, 0.2), iy, iz + rand(-0.2, 0.2), rand(0.75, 1.15), 7);
    if (i < 6) addWildflowerPatch(g, ix, iy, iz, 5, 0.48);
  }
  // Plants climbing directly over the broken 1F window ledges!
  addMossCushion(g, -1.1, 0.84, 1.68, 0.72, 0.14, 0.28, true);
  addFernCluster(g, -0.9, 0.84, 1.65, 0.78, 6);
  addWildflowerPatch(g, 0.65, 0.84, 1.68, 5, 0.42);
  addMossCushion(g, 1.68, 0.76, -1.8, 0.28, 0.14, 0.95, true);
  addFernCluster(g, 1.65, 0.76, -1.5, 0.85, 6);

  // --- 2F Visible Interior Furnishings (Bookcase, Overturned Desk, Rug, Creeping Ferns) ---
  // Tall wooden bookcase on 2F North wall
  const shelf2F = new THREE.Group();
  shelf2F.position.set(-1.6, 3.64, -8.95);
  shelf2F.rotation.z = -0.06;
  addBox(shelf2F, 1.9, 2.1, 0.45, M.woodDark, [0, 1.05, 0]);
  for (let b = 0; b < 4; b++) {
    addBox(shelf2F, 1.72, 0.06, 0.42, M.wood, [0, 0.35 + b * 0.48, 0.04]);
    for (let k = 0; k < 7; k++) {
      if (rng() < 0.25) continue;
      addBox(shelf2F, 0.14, rand(0.24, 0.36), 0.28, itemMats[(b * 7 + k) % itemMats.length], [-0.68 + k * 0.22, 0.54 + b * 0.48, 0.06], [0, 0, rand(-0.18, 0.18)]);
    }
  }
  g.add(shelf2F);

  // 2F Overturned Desk & Chair near SW balcony doorway
  const desk2F = new THREE.Group();
  desk2F.position.set(-6.9, 3.65, -0.8);
  desk2F.rotation.set(0, 0.35, 0.24);
  addBox(desk2F, 1.38, 0.08, 0.74, M.wood, [0, 0.75, 0]);
  addBox(desk2F, 0.42, 0.72, 0.68, M.woodDark, [0.42, 0.36, 0]);
  addBox(desk2F, 0.08, 0.72, 0.68, M.woodDark, [-0.58, 0.36, 0]);
  g.add(desk2F);
  addMossCushion(g, -4.6, 3.66, -1.2, 0.65, 0.14, 0.58, true);
  addFernCluster(g, -4.5, 3.66, -1.0, 0.85, 6);
  addMossCushion(g, 0.2, 3.66, -4.4, 0.62, 0.14, 0.52, true);
  addFernCluster(g, 0.3, 3.66, -4.3, 0.75, 6);

  // --- Fluttering Tattered Curtains (残破窗帘随风飘动) at 1F & 2F Broken Windows ---
  const curtainMat = createCelMaterial({
    color: 0xf7f1e0,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
    dappleIntensity: 0.30,
    rimStrength: 0.28,
  });

  const addCurtain = (pos, rotY, width, height, phase) => {
    const geo = new THREE.PlaneGeometry(width, height, 6, 12);
    // Anchor top edge at y = 0 so it hangs downward cleanly
    geo.translate(0, -height * 0.5, 0);
    const mesh = addMesh(g, geo, curtainMat, pos, [0, rotY, 0], [1, 1, 1], { cast: true, noOutline: true });
    animatedCloths.push({
      mesh,
      basePositions: geo.attributes.position.array.slice(),
      height,
      phase,
      amp: 0.26,
    });
  };
  addCurtain([-1.95, 3.20, 1.65], 0.05, 0.78, 1.85, 0.0);
  addCurtain([1.62, 3.20, -4.65], Math.PI / 2, 0.86, 1.95, 1.8);
  addCurtain([1.62, 6.02, -6.95], Math.PI / 2, 0.82, 1.75, 3.4);
  addCurtain([-6.4, 6.05, 1.66], 0.08, 0.88, 1.65, 4.9);
}

// ============================================================================
// 4. GIANT ANCIENT BANYAN TREE (自建筑中央破顶而出的巨型老榕树、盘结气根、通透树冠)
// ============================================================================
function buildBanyanTree() {
  const g = new THREE.Group();
  diorama.add(g);

  // Core root-trunk anchor inside building at (-4.3, 0.28, -4.3), bursting through 3F roof at y = 9.4!
  const cx = -4.3;
  const cz = -4.3;

  // 9 entwined sculptural trunk strands forming an iconic gnarled multi-trunk banyan core!
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2;
    const spreadBase = rand(0.95, 1.95);
    const twist = rand(0.35, 0.72);
    const pts = [
      [cx + Math.cos(ang) * spreadBase * 1.42, 0.26, cz + Math.sin(ang) * spreadBase * 1.42],
      [cx + Math.cos(ang + 0.14) * spreadBase * 0.78, 2.0, cz + Math.sin(ang + 0.14) * spreadBase * 0.78],
      [cx + Math.cos(ang + twist * 0.38) * 0.64, 4.6, cz + Math.sin(ang + twist * 0.38) * 0.64],
      [cx + Math.cos(ang + twist * 0.76) * 0.56, 7.6, cz + Math.sin(ang + twist * 0.76) * 0.56],
      [cx + Math.cos(ang + twist) * 0.78, 10.2, cz + Math.sin(ang + twist) * 0.78],
    ];
    addTaperedTube(g, pts, rand(0.42, 0.60), rand(0.28, 0.42), M.bark, 26, 8);
  }
  // Extra thick strangling root wraps gripping the broken 2F & 3F concrete edges cleanly
  addTaperedTube(g, [[cx + 0.6, 4.8, cz + 0.8], [-3.2, 3.65, -3.4], [-3.9, 3.42, -2.5], [-4.1, 2.2, -2.1], [-3.9, 0.30, -1.8]], 0.24, 0.08, M.bark, 18, 6);
  addTaperedTube(g, [[cx - 0.5, 7.8, cz + 0.7], [-5.4, 6.65, -2.8], [-5.9, 6.35, -1.8], [-5.6, 3.8, -1.5], [-5.2, 0.30, -1.2]], 0.22, 0.07, M.bark, 18, 6);

  // Dramatic spreading surface buttress roots gripping the 1F tile floor & squeezing out through wall cracks
  const floorRootTargets = [
    [-1.4, 0.30, -2.6],
    [-6.6, 0.30, -1.6],
    [-7.4, 0.30, -6.5],
    [-1.2, 0.30, -6.8],
    [-4.8, 0.30, 0.8],
    [-0.5, 0.30, -4.2],
  ];
  for (const tgt of floorRootTargets) {
    const midX = THREE.MathUtils.lerp(cx, tgt[0], 0.48) + rand(-0.4, 0.4);
    const midZ = THREE.MathUtils.lerp(cz, tgt[2], 0.48) + rand(-0.4, 0.4);
    addTaperedTube(
      g,
      [
        [cx + (tgt[0] - cx) * 0.14, 1.45, cz + (tgt[2] - cz) * 0.14],
        [midX, 0.62, midZ],
        tgt,
      ],
      0.32,
      0.08,
      M.bark,
      14,
      6
    );
  }

  // Sweeping Primary Canopy Limbs crowning the ENTIRE miniature diorama!
  // Gracefully proportioned umbrella crown (y = 10.5..14.4) that fits completely inside the Hero frame!
  const limbs = [
    { pts: [[cx + 0.5, 9.6, cz + 0.5], [-1.2, 11.2, -1.2], [2.2, 11.8, 1.6], [5.4, 11.2, 4.0]], r0: 0.54, r1: 0.16, crown: [4.2, 12.1, 3.2], rad: 3.5 },
    { pts: [[cx + 0.6, 9.8, cz], [-0.4, 11.5, -3.5], [3.6, 12.0, -2.6], [6.8, 11.1, -1.2]], r0: 0.50, r1: 0.14, crown: [5.6, 12.1, -1.5], rad: 3.3 },
    { pts: [[cx + 0.4, 9.9, cz - 0.5], [-1.0, 11.8, -6.2], [2.2, 12.2, -7.0], [5.0, 11.5, -6.8]], r0: 0.46, r1: 0.13, crown: [3.4, 12.4, -6.6], rad: 3.2 },
    { pts: [[cx, 9.8, cz], [-3.8, 12.2, -4.2], [-2.5, 13.6, -3.5], [-1.4, 14.0, -2.8]], r0: 0.56, r1: 0.18, crown: [-2.0, 14.0, -3.2], rad: 3.7 },
    { pts: [[cx - 0.5, 9.8, cz - 0.5], [-6.4, 11.7, -6.4], [-8.5, 12.0, -7.8]], r0: 0.48, r1: 0.15, crown: [-7.4, 12.7, -7.0], rad: 3.4 },
    { pts: [[cx - 0.6, 9.6, cz + 0.2], [-7.0, 11.3, -2.0], [-9.0, 11.5, 1.4], [-8.8, 10.9, 4.4]], r0: 0.48, r1: 0.14, crown: [-8.0, 11.9, 2.0], rad: 3.3 },
    { pts: [[cx, 9.5, cz + 0.6], [-3.4, 11.2, -0.4], [-2.4, 11.6, 3.0], [-1.6, 11.0, 5.8]], r0: 0.48, r1: 0.14, crown: [-2.2, 12.0, 3.8], rad: 3.3 },
    { pts: [[cx - 0.2, 10.0, cz - 0.6], [-4.5, 12.3, -7.0], [-4.0, 13.0, -9.2]], r0: 0.42, r1: 0.13, crown: [-4.0, 13.3, -8.2], rad: 3.1 },
  ];

  const canopyPuffs = [];
  for (const limb of limbs) {
    addTaperedTube(g, limb.pts, limb.r0, limb.r1, M.bark, 22, 7);

    const pMid = limb.pts[Math.floor(limb.pts.length * 0.55)];
    const pEnd = limb.pts[limb.pts.length - 1];
    for (let s = 0; s < 2; s++) {
      const forkTip = [
        THREE.MathUtils.lerp(pMid[0], pEnd[0], 0.6) + rand(-2.1, 2.1),
        pEnd[1] + rand(0.4, 1.5),
        THREE.MathUtils.lerp(pMid[2], pEnd[2], 0.6) + rand(-2.1, 2.1),
      ];
      addTaperedTube(g, [pMid, forkTip], limb.r0 * 0.45, 0.08, M.bark, 12, 5);
      canopyPuffs.push({ center: forkTip, r: limb.rad * rand(0.46, 0.62) });
    }

    const [ccx, ccy, ccz] = limb.crown;
    canopyPuffs.push({ center: [ccx, ccy, ccz], r: limb.rad * 0.68 });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + rand(-0.4, 0.4);
      const d = limb.rad * rand(0.40, 0.64);
      canopyPuffs.push({
        center: [ccx + Math.cos(a) * d, ccy + rand(-0.45, 0.62), ccz + Math.sin(a) * d],
        r: limb.rad * rand(0.38, 0.56),
      });
    }
  }

  // Smooth High-Segment Organic Foliage Volume Core (ZERO low-poly faceted triangles!)
  // Enveloped densely by ~1,650 crisp painterly leaf-cluster cards for a true Ghibli/Shinkai canopy!
  const puffGeo = new THREE.SphereGeometry(1, 18, 12);
  const pPos = puffGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const vx = pPos.getX(i);
    const vy = pPos.getY(i);
    const vz = pPos.getZ(i);
    const lump = 1.0 + Math.sin(vx * 3.4 + vz * 2.7) * 0.10 + Math.cos(vy * 3.8 + vx * 2.1) * 0.08;
    const flatY = vy < 0 ? vy * 0.52 : vy * 0.72;
    pPos.setXYZ(i, vx * lump, flatY * lump, vz * lump);
  }
  puffGeo.computeVertexNormals();

  const puffInst = new THREE.InstancedMesh(puffGeo, M.canopyCore, canopyPuffs.length);
  puffInst.castShadow = true;
  puffInst.receiveShadow = true;
  puffInst.userData.noOutline = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < canopyPuffs.length; i++) {
    const pf = canopyPuffs[i];
    dummy.position.set(pf.center[0], pf.center[1], pf.center[2]);
    dummy.rotation.set(rand(-0.18, 0.18), rand(0, Math.PI * 2), rand(-0.18, 0.18));
    // Core tucked strictly inside the lush leaf-card envelope so 100% of silhouette is crisp leaves!
    dummy.scale.set(pf.r * rand(0.62, 0.74), pf.r * rand(0.50, 0.64), pf.r * rand(0.62, 0.74));
    dummy.updateMatrix();
    puffInst.setMatrixAt(i, dummy.matrix);

    // Dense painterly banyan leaf-cluster cards enveloping every lobe cleanly!
    const cardsPerPuff = 34;
    for (let c = 0; c < cardsPerPuff; c++) {
      const theta = rand(0, Math.PI * 2);
      const phi = rand(0.06, Math.PI * 0.88);
      const rad = pf.r * rand(0.64, 1.15);
      const lx = pf.center[0] + Math.sin(phi) * Math.cos(theta) * rad;
      const ly = pf.center[1] + Math.cos(phi) * rad * 0.62;
      const lz = pf.center[2] + Math.sin(phi) * Math.sin(theta) * rad;
      pushCardTransform(
        canopyCardTransforms,
        [lx, ly, lz],
        [rand(-1.05, 1.05), rand(0, Math.PI * 2), rand(-0.75, 0.75)],
        rand(1.42, 2.48)
      );
    }
  }
  puffInst.instanceMatrix.needsUpdate = true;
  g.add(puffInst);

  // --- Cascading Hanging Aerial Roots (气根沿外墙垂落缠绕，把废墟和树木长成一体) ---
  // 1) Roots hugging the building's exterior walls, broken slabs & dipping into the indoor shallow pond
  const hugRoots = [
    [[1.5, 11.2, 1.2], [1.82, 8.0, 1.65], [1.85, 4.4, 1.72], [1.72, 1.8, 1.80], [1.45, 0.26, 2.15]],
    [[-1.8, 11.4, 1.4], [-2.1, 7.6, 1.78], [-2.4, 4.1, 1.85], [-2.2, 1.6, 1.88], [-1.95, 0.26, 2.25]],
    [[2.1, 11.6, -2.5], [1.88, 8.2, -3.2], [1.85, 4.8, -3.6], [1.88, 1.9, -3.9], [2.2, 0.26, -4.1]],
    [[-4.2, 11.2, 1.8], [-4.45, 7.4, 1.88], [-4.35, 3.8, 1.85], [-4.25, 1.3, 1.92], [-4.1, 0.26, 2.35]],
    // Hanging straight through the collapsed atrium roof hole down into the 1F flooded pond!
    [[-2.2, 11.6, -2.4], [-2.0, 8.2, -2.1], [-1.9, 4.6, -1.8], [-1.85, 1.5, -1.6], [-1.8, 0.32, -1.5]],
    [[-0.8, 11.8, -1.2], [-0.5, 8.0, -1.0], [-0.4, 4.4, -0.9], [-0.35, 1.6, -0.85], [-0.3, 0.34, -0.8]],
    [[-3.2, 11.0, -0.8], [-3.4, 7.2, -0.6], [-3.3, 3.8, -0.4], [-3.1, 1.2, -0.2], [-2.9, 0.32, 0.1]],
    // Wrapping down the West facade toward the broken overpass
    [[-8.6, 11.2, 1.4], [-9.65, 7.5, 1.2], [-9.72, 4.2, 0.8], [-9.68, 1.4, 0.5], [-9.8, 0.26, 0.4]],
    [[1.8, 11.0, -6.5], [2.65, 7.4, -6.2], [2.85, 4.4, -6.0], [2.95, 1.8, -6.1], [3.05, 0.26, -6.0]],
  ];
  for (const pts of hugRoots) {
    addTaperedTube(g, pts, rand(0.085, 0.13), rand(0.032, 0.055), M.bark, 20, 6);
  }

  // 2) 34 Slender swaying curtain-like aerial roots hanging from canopy limbs
  for (let i = 0; i < 34; i++) {
    const limb = limbs[i % limbs.length];
    const basePt = limb.pts[Math.min(limb.pts.length - 1, 1 + (i % 3))];
    const ax = basePt[0] + rand(-2.2, 2.2);
    const az = basePt[2] + rand(-2.2, 2.2);
    const ay = basePt[1] - rand(0.1, 0.5);
    const len = rand(3.2, 7.4);
    const pts = [
      [ax, ay, az],
      [ax + rand(-0.22, 0.22), ay - len * 0.35, az + rand(-0.22, 0.22)],
      [ax + rand(-0.32, 0.32), ay - len * 0.72, az + rand(-0.32, 0.32)],
      [ax + rand(-0.26, 0.26), Math.max(0.85, ay - len), az + rand(-0.26, 0.26)],
    ];
    addTaperedTube(g, pts, rand(0.038, 0.058), 0.012, M.aerialRoot, 14, 5);
    // Occasional little leaves clinging along hanging vine strands
    if (i % 2 === 0) {
      for (let k = 1; k <= 3; k++) {
        const pt = pts[k];
        pushCardTransform(ivyCardTransforms, [pt[0], pt[1], pt[2]], [rand(-0.5, 0.5), rand(0, 6), rand(-0.4, 0.4)], rand(0.42, 0.72));
      }
    }
  }
}

// ============================================================================
// 5. ALL STREET-CORNER STORY PROPS (天桥、红绿灯、公交站、贩卖机、报刊亭、广告牌、
//    自行车、轮胎、路障、石阶花坛、井盖、清澈溪流水潭、旧汽车、藤蔓电线)
// ============================================================================
function buildStreetCornerProps() {
  const g = new THREE.Group();
  diorama.add(g);

  // --- 5.1 Broken Overpass Remnant (断裂的天桥残段) on SW-West Road ---
  const overpass = new THREE.Group();
  g.add(overpass);
  // Thick mossy concrete support pier at (-10.2, 0, 7.2)
  addCyl(overpass, 0.68, 0.78, 4.55, 10, M.concrete, [-10.1, 2.28, 7.2]);
  addBox(overpass, 1.65, 0.48, 3.25, M.concreteSlab, [-10.1, 4.35, 7.2]);
  // Fractured concrete bridge deck spanning from West diorama edge (-12.0) to snapped end (-4.8)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-12.0, -8.75);
  deckShape.lineTo(-4.9, -8.75);
  deckShape.lineTo(-5.5, -7.85);
  deckShape.lineTo(-4.6, -7.05);
  deckShape.lineTo(-5.3, -6.25);
  deckShape.lineTo(-4.8, -5.65);
  deckShape.lineTo(-12.0, -5.65);
  deckShape.closePath();
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.52, bevelEnabled: false });
  deckGeo.rotateX(-Math.PI / 2);
  addMesh(overpass, deckGeo, M.concreteSlab, [0, 4.48, 0]);
  // Asphalt strip & mossy soil over broken overpass deck
  addBox(overpass, 6.8, 0.08, 2.6, M.asphalt, [-8.55, 5.02, 7.2]);
  // Side concrete jersey curbs & rusted steel handrails
  addBox(overpass, 6.9, 0.45, 0.24, M.concrete, [-8.5, 5.22, 5.75]);
  addBox(overpass, 6.6, 0.45, 0.24, M.concrete, [-8.65, 5.22, 8.65]);
  addBox(overpass, 6.6, 0.05, 0.05, M.rust, [-8.6, 5.88, 5.75]);
  addBox(overpass, 6.3, 0.05, 0.05, M.rust, [-8.75, 5.88, 8.65]);
  for (let px = -11.6; px <= -5.6; px += 0.95) {
    addCyl(overpass, 0.024, 0.024, 0.48, 5, M.rustDark, [px, 5.65, 5.75]);
    addCyl(overpass, 0.024, 0.024, 0.48, 5, M.rustDark, [px, 5.65, 8.65]);
  }
  // Protruding snapped twisted rebar rods & overhanging vines at the fractured overpass end!
  for (let i = 0; i < 11; i++) {
    const rz = 5.85 + i * 0.27;
    const rx = -4.95 + rand(-0.35, 0.2);
    const len = rand(0.65, 1.35);
    addTube(overpass, [[rx, 4.74, rz], [rx + len * 0.5, 4.66, rz + rand(-0.1, 0.1)], [rx + len, 4.25 - rand(0.1, 0.45), rz + rand(-0.18, 0.18)]], 0.026, M.rust, 8, 5);
  }
  // Overpass top mossy turf, lush shrubs, ferns, wildflowers, & hanging vines (no flat pancakes!)
  addMossCushion(overpass, -6.2, 5.06, 7.0, 1.25, 0.10, 1.05, true);
  addMossCushion(overpass, -9.2, 5.06, 6.4, 1.15, 0.09, 0.85, false);
  addLeafyShrub(overpass, -6.6, 5.06, 6.3, 0.65);
  addFernCluster(overpass, -5.8, 5.06, 7.1, 0.95, 8);
  addGrassTuft(overpass, -7.8, 5.06, 7.8, 12, 0.30, 0.65);
  addWildflowerPatch(overpass, -6.8, 5.06, 7.6, 10, 1.05);
  for (let v = 0; v < 6; v++) {
    const vz = 5.8 + v * 0.55;
    const vLen = rand(1.6, 3.2);
    addTube(overpass, [[-5.0, 4.95, vz], [-4.75, 4.95 - vLen * 0.45, vz + rand(-0.2, 0.2)], [-4.85, 4.95 - vLen, vz + rand(-0.3, 0.3)]], 0.024, M.aerialRoot, 10, 5);
    for (let k = 0; k < 4; k++) {
      pushCardTransform(ivyCardTransforms, [-4.85 + rand(-0.2, 0.2), 4.7 - k * (vLen * 0.23), vz + rand(-0.2, 0.2)], [rand(-0.4, 0.4), rand(0, 6), rand(-0.4, 0.4)], rand(0.55, 0.92));
    }
  }
  // Fluttering tattered cloth ribbon tied to broken overpass handrail (破布随风飘动)
  const clothGeo = new THREE.PlaneGeometry(0.32, 1.25, 4, 10);
  clothGeo.translate(0, -0.625, 0);
  const ragMat = createCelMaterial({ color: 0xe6846a, side: THREE.DoubleSide, dappleIntensity: 0.32 });
  const ragMesh = addMesh(overpass, clothGeo, ragMat, [-5.6, 5.88, 8.66], [0, 0.25, 0], [1, 1, 1], { noOutline: true });
  animatedCloths.push({
    mesh: ragMesh,
    basePositions: clothGeo.attributes.position.array.slice(),
    height: 1.25,
    phase: 2.6,
    amp: 0.32,
  });

  // --- 5.2 Tilted Streetlamp & Traffic Light (歪斜的路灯与红绿灯，灯罩碎裂仍高悬 + 偶发闪烁) ---
  const trafficGroup = new THREE.Group();
  trafficGroup.position.set(3.95, 0.24, 3.95);
  trafficGroup.rotation.set(0.14, -Math.PI * 0.25, -0.11); // leaning dramatically toward intersection!
  g.add(trafficGroup);

  // Main galvanized weathered steel pole
  addCyl(trafficGroup, 0.10, 0.14, 6.85, 10, M.steel, [0, 3.42, 0]);
  addCyl(trafficGroup, 0.19, 0.22, 0.45, 10, M.rustDark, [0, 0.22, 0]); // rusty collar base
  // Arched cobra-head streetlamp arm at top
  addTube(trafficGroup, [[0, 6.75, 0], [0.55, 7.28, 0.35], [1.45, 7.45, 0.72], [2.05, 7.32, 0.95]], 0.055, M.steel, 12, 6);
  // Cracked/chipped streetlamp housing dangling slightly askew
  const lampHead = new THREE.Group();
  lampHead.position.set(2.12, 7.22, 0.98);
  lampHead.rotation.set(0.18, 0.42, -0.32);
  addBox(lampHead, 0.62, 0.16, 0.32, M.creamPaint, [0, 0, 0]);
  addMesh(lampHead, new THREE.SphereGeometry(0.14, 8, 6, 0, Math.PI * 1.4), M.glassBroken, [0.05, -0.09, 0], [0, 0, 0.35], [1.4, 0.65, 0.95], { noOutline: true });
  trafficGroup.add(lampHead);

  // Horizontal traffic-light cantilever arm extending out over street
  addCyl(trafficGroup, 0.055, 0.068, 3.25, 8, M.steel, [1.58, 4.95, 0], [0, 0, Math.PI / 2]);
  // Classic Japanese horizontal 3-light traffic signal box hanging slightly crooked!
  const sigBox = new THREE.Group();
  sigBox.position.set(2.45, 4.78, 0.12);
  sigBox.rotation.set(0.12, 0.15, -0.18); // crooked hanging!
  addBox(sigBox, 1.38, 0.44, 0.34, M.steel, [0, 0, 0]);
  // 3 lenses (Green/Teal, Amber, Red) + chipped/broken cylindrical visors (灯罩碎裂仍高悬)
  const offGreenMat = createCelMaterial({ color: 0x29443e, dappled: false });
  const amberFlickerMat = new THREE.MeshStandardMaterial({
    color: 0x5c4222,
    emissive: new THREE.Color(0xff9a28),
    emissiveIntensity: 0.0,
    roughness: 0.4,
  });
  const redFlickerMat = new THREE.MeshStandardMaterial({
    color: 0x562424,
    emissive: new THREE.Color(0xff3b28),
    emissiveIntensity: 0.0,
    roughness: 0.4,
  });
  const lensGeo = new THREE.CircleGeometry(0.145, 14);
  addMesh(sigBox, lensGeo, offGreenMat, [-0.42, 0, 0.18]);
  addMesh(sigBox, lensGeo, amberFlickerMat, [0.0, 0, 0.18]);
  addMesh(sigBox, lensGeo, redFlickerMat, [0.42, 0, 0.18]);
  // Visors (one tilted, one half-broken/shattered, one intact)
  const visorGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.28, 10, 1, true, -Math.PI * 0.45, Math.PI * 0.9);
  addMesh(sigBox, visorGeo, M.darkMetal, [-0.42, 0.02, 0.28], [Math.PI / 2, 0, 0.2]);
  addMesh(sigBox, visorGeo, M.rustDark, [0.0, -0.02, 0.26], [Math.PI / 2 + 0.32, 0.25, -0.45], [1, 0.72, 1]); // cracked drooping visor
  addMesh(sigBox, visorGeo, M.darkMetal, [0.42, 0.02, 0.28], [Math.PI / 2, 0, -0.15]);
  // Local electric flicker light
  const sigPointLight = new THREE.PointLight(0xff8e28, 0.0, 5.5, 1.8);
  sigPointLight.position.set(0.15, 0, 0.45);
  sigBox.add(sigPointLight);
  trafficGroup.add(sigBox);

  trafficLightFlicker = {
    amberMat: amberFlickerMat,
    redMat: redFlickerMat,
    pointLight: sigPointLight,
    nextTrigger: 4.5, // triggers early once, then sporadically every 13–21s
  };
  // Vine spiraling halfway up the traffic pole
  addTube(g, [[3.82, 0.26, 4.05], [4.12, 1.4, 3.85], [4.08, 2.7, 4.25], [4.32, 3.9, 4.18]], 0.03, M.aerialRoot, 14, 5);
  for (let k = 0; k < 6; k++) {
    pushCardTransform(ivyCardTransforms, [4.05 + rand(-0.2, 0.2), 0.7 + k * 0.58, 4.05 + rand(-0.2, 0.2)], [rand(-0.4, 0.4), rand(0, 6), 0], rand(0.45, 0.75));
  }

  // --- 5.3 Rusted Japanese Bus Stop Sign (锈蚀的公交站牌) & Waiting Bench ---
  const busStop = new THREE.Group();
  busStop.position.set(1.55, 0.24, 3.95);
  busStop.rotation.set(0.06, 0.08, -0.09);
  addCyl(busStop, 0.26, 0.30, 0.14, 12, M.concreteSlab, [0, 0.07, 0]);
  addCyl(busStop, 0.036, 0.042, 2.38, 8, M.rust, [0, 1.22, 0]);
  // Classic Japanese round enamel bus sign disc at top
  addCyl(busStop, 0.34, 0.34, 0.05, 18, M.rustDark, [0, 2.38, 0], [Math.PI / 2, 0, 0]);
  addMesh(busStop, new THREE.CircleGeometry(0.31, 18), M.busStopSign, [0, 2.38, 0.028]);
  addMesh(busStop, new THREE.CircleGeometry(0.31, 18), M.busStopSign, [0, 2.38, -0.028], [0, Math.PI, 0]);
  // Rusted rectangular timetable box mid-pole
  addBox(busStop, 0.42, 0.52, 0.08, M.creamPaint, [0, 1.48, 0.05]);
  addBox(busStop, 0.46, 0.56, 0.05, M.rust, [0, 1.48, 0.02]);
  g.add(busStop);
  addMossCushion(g, 1.55, 0.30, 3.95, 0.36, 0.12, 0.36, true);

  // Small weathered bus waiting bench beside bus stop
  const bench = new THREE.Group();
  bench.position.set(-0.25, 0.24, 3.55);
  bench.rotation.y = 0.04;
  addBox(bench, 1.55, 0.06, 0.22, M.wood, [0, 0.48, 0.12]);
  addBox(bench, 1.55, 0.06, 0.22, M.wood, [0, 0.48, -0.12]);
  addBox(bench, 1.55, 0.06, 0.18, M.wood, [0, 0.88, -0.24], [0.22, 0, 0]);
  for (const bx of [-0.62, 0.62]) {
    addBox(bench, 0.08, 0.48, 0.46, M.rustDark, [bx, 0.24, 0]);
    addBox(bench, 0.06, 0.46, 0.06, M.rustDark, [bx, 0.68, -0.22], [-0.15, 0, 0]);
  }
  g.add(bench);

  // --- 5.4 Glass-Shattered Vending Machine with Weeds Growing Inside (玻璃碎裂并从内部长出杂草的自动贩卖机) ---
  const vend = new THREE.Group();
  vend.position.set(-3.35, 0.24, 2.32);
  vend.rotation.set(0.03, 0.06, -0.04);
  g.add(vend);
  // Main metal cabinet body
  addBox(vend, 1.24, 2.12, 0.76, M.creamPaint, [0, 1.06, 0]);
  addBox(vend, 1.26, 0.24, 0.78, M.rust, [0, 0.12, 0]); // Rusted base skirt
  addMesh(vend, new THREE.PlaneGeometry(1.22, 2.08), M.vendingFront, [0, 1.06, 0.386]);
  // Recessed dark interior showcase box + 3D miniature tilted drink cans
  addBox(vend, 1.02, 0.88, 0.22, M.darkMetal, [0, 1.32, 0.29]);
  const canColors = [0xe45c48, 0x4ca8db, 0x6ac460, 0xf2c84c, 0xf4eee2];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      addCyl(
        vend, 0.042, 0.042, 0.14, 7,
        createCelMaterial({ color: canColors[(row * 5 + col) % canColors.length] }),
        [-0.36 + col * 0.18, 1.12 + row * 0.34, 0.34],
        [rand(-0.2, 0.2), 0, rand(-0.35, 0.35)]
      );
    }
  }
  // Shattered jagged glass shards protruding from front display opening!
  const vShard = new THREE.Shape();
  vShard.moveTo(0, 0); vShard.lineTo(0.42, 0); vShard.lineTo(0.14, 0.36); vShard.lineTo(0, 0.52); vShard.closePath();
  addMesh(vend, new THREE.ShapeGeometry(vShard), M.glassBroken, [-0.50, 0.90, 0.40], [0, 0.12, 0], [1, 1, 1], { cast: false, noOutline: true });
  addMesh(vend, new THREE.ShapeGeometry(vShard), M.glassBroken, [0.50, 1.72, 0.40], [0, -0.14, Math.PI], [0.9, 0.85, 1], { cast: false, noOutline: true });
  // LUSH WEEDS, FERNS & WILDFLOWERS SPROUTING RIGHT OUT OF THE BROKEN DISPLAY & PICKUP SLOT!
  addMossCushion(vend, -0.18, 0.94, 0.38, 0.34, 0.09, 0.22, true);
  addFernCluster(vend, -0.12, 0.94, 0.40, 0.65, 6);
  addGrassTuft(vend, 0.18, 0.92, 0.40, 9, 0.28, 0.52);
  addWildflowerPatch(vend, 0.04, 1.00, 0.44, 5, 0.32);
  addGrassTuft(vend, -0.15, 0.32, 0.42, 8, 0.24, 0.46); // sprouting from pickup flap!
  addMossCushion(vend, 0.22, 2.13, 0.0, 0.44, 0.08, 0.32, true);
  addGrassTuft(vend, 0.24, 2.14, 0.04, 6, 0.20, 0.38);

  // Classic Japanese vending-machine-side aluminum/PET recycling bin + plastic bottle crate!
  const bin = new THREE.Group();
  bin.position.set(-2.35, 0.24, 2.38);
  bin.rotation.y = -0.08;
  addBox(bin, 0.48, 0.86, 0.42, M.steel, [0, 0.43, 0]);
  addBox(bin, 0.50, 0.12, 0.44, M.rust, [0, 0.06, 0]);
  addCyl(bin, 0.075, 0.075, 0.04, 10, M.darkMetal, [-0.11, 0.72, 0.21], [Math.PI / 2, 0, 0]);
  addCyl(bin, 0.075, 0.075, 0.04, 10, M.darkMetal, [0.11, 0.72, 0.21], [Math.PI / 2, 0, 0]);
  g.add(bin);

  // Street-corner weathered white Japanese steel pedestrian bollards along rounded curb!
  const bollardSpots = [[3.95, 1.9], [3.55, 2.95], [2.75, 3.72]];
  for (let i = 0; i < bollardSpots.length; i++) {
    const [bx, bz] = bollardSpots[i];
    addCyl(g, 0.052, 0.058, 0.72, 8, M.creamPaint, [bx, 0.60, bz], [rand(-0.08, 0.08), 0, rand(-0.08, 0.08)]);
    addCyl(g, 0.056, 0.056, 0.08, 8, M.rust, [bx, 0.86, bz]);
  }

  // --- 5.5 Vine-Engulfed Newsstand / Kiosk (被藤蔓吞没的报刊亭) on East Sidewalk ---
  const kiosk = new THREE.Group();
  kiosk.position.set(3.15, 0.24, -6.2);
  g.add(kiosk);
  // Teal-green weathered metal booth
  const kioskGreen = createCelMaterial({ color: 0x3b766a, mossBaseY: 0.24, mossHeight: 1.2, dappleIntensity: 0.38 });
  addBox(kiosk, 1.48, 2.38, 2.52, kioskGreen, [0, 1.19, 0]);
  // Recessed front serving window + counter ledge facing +X street
  addBox(kiosk, 0.24, 1.12, 2.02, M.darkMetal, [0.68, 1.44, 0]);
  addBox(kiosk, 0.46, 0.08, 2.25, M.wood, [0.82, 0.88, 0]);
  // Stacked vintage magazines & yellowed newspapers on the counter
  for (let m = 0; m < 6; m++) {
    const mz = -0.82 + m * 0.32;
    addBox(kiosk, 0.24, rand(0.06, 0.16), 0.22, itemMats[m % itemMats.length], [0.82, 0.96, mz], [0, rand(-0.2, 0.2), 0]);
  }
  // Slanted corrugated awning roof & weathered fascia sign
  addBox(kiosk, 1.98, 0.12, 2.74, M.rust, [0.22, 2.48, 0], [0, 0, -0.18]);
  addMesh(kiosk, new THREE.PlaneGeometry(2.25, 0.44), M.kioskSign, [1.22, 2.30, 0], [0, Math.PI / 2, 0]);
  // Thick mossy roof carpet, leafy shrub tufts & cascading ivy vines swallowing the kiosk!
  addMossCushion(kiosk, 0.15, 2.54, -0.4, 0.85, 0.10, 1.05, true);
  addMossCushion(kiosk, 0.25, 2.52, 0.65, 0.74, 0.09, 0.78, false);
  addLeafyShrub(kiosk, 0.10, 2.56, -0.35, 0.58);
  addFernCluster(kiosk, 0.18, 2.56, 0.35, 0.82, 7);
  sprinkleWallVines(3.96, 0.5, -7.5, 3.96, 2.6, -4.9, '+X', 38, true);
  sprinkleWallVines(2.45, 0.6, -4.88, 3.9, 2.5, -4.88, '+Z', 18, false);

  // --- 5.6 Fallen Pillar Billboard (倒地的立柱广告牌) on East Roadside ---
  // Snapped concrete footing + bent rusty rebar stub at (9.8, 0, -8.8)
  addCyl(g, 0.36, 0.44, 0.54, 10, M.concreteSlab, [9.8, 0.26, -8.8]);
  addCyl(g, 0.13, 0.14, 0.44, 8, M.rustDark, [9.8, 0.62, -8.8], [0.35, 0, 0.22]);
  // Fallen steel post + nostalgic billboard resting cleanly ON TOP of the East asphalt!
  const bb = new THREE.Group();
  bb.position.set(8.25, 0.30, -6.95);
  bb.rotation.set(1.46, -0.46, 0.06);
  addCyl(bb, 0.11, 0.13, 2.15, 8, M.rust, [0, -1.05, 0]);
  addBox(bb, 3.45, 1.78, 0.18, M.rustDark, [0, 0.85, 0]);
  addMesh(bb, new THREE.PlaneGeometry(3.26, 1.60), M.billboardAd, [0, 0.85, 0.10]);
  addMesh(bb, new THREE.PlaneGeometry(3.26, 1.60), M.billboardAd, [0, 0.85, -0.10], [0, Math.PI, 0]);
  g.add(bb);
  addGrassTuft(g, 7.6, 0.01, -5.8, 9, 0.28, 0.55);
  addMossCushion(g, 8.7, 0.08, -7.3, 0.62, 0.09, 0.52, true);
  sprinkleWallVines(7.2, 0.25, -7.2, 9.2, 0.85, -6.4, 'top', 14, false);

  // --- 5.7 Rusted Bicycle (生锈的自行车) & Stacked Tires (堆叠轮胎) ---
  const bike = new THREE.Group();
  bike.position.set(-5.35, 0.24, 3.85);
  bike.rotation.set(-0.26, 0.42, 0.08); // leaning casually against sidewalk edge!
  const wheelGeo = new THREE.TorusGeometry(0.38, 0.036, 7, 18);
  addMesh(bike, wheelGeo, M.rubber, [-0.62, 0.40, 0]);
  addMesh(bike, wheelGeo, M.rubber, [0.62, 0.40, 0]);
  // Thin metal spokes
  for (const wx of [-0.62, 0.62]) {
    for (let s = 0; s < 4; s++) {
      addCyl(bike, 0.008, 0.008, 0.72, 4, M.steel, [wx, 0.40, 0], [0, 0, (s / 4) * Math.PI], { cast: false });
    }
  }
  // Rusted tubular bicycle frame, handlebars, saddle & mossy front basket!
  addTube(bike, [[-0.62, 0.40, 0], [-0.12, 0.86, 0], [0.46, 0.90, 0], [-0.04, 0.42, 0], [-0.62, 0.40, 0]], 0.025, M.rust, 16, 5);
  addTube(bike, [[0.62, 0.40, 0], [0.44, 1.06, 0]], 0.024, M.rust, 6, 5);
  addTube(bike, [[0.44, 1.06, -0.34], [0.46, 1.08, 0], [0.44, 1.06, 0.34]], 0.020, M.steel, 8, 5); // handlebars
  addBox(bike, 0.28, 0.07, 0.16, M.woodDark, [-0.16, 0.96, 0]); // vintage leather saddle
  // Front wire basket overflowing with moss & tiny yellow flowers!
  addBox(bike, 0.28, 0.24, 0.34, M.rustDark, [0.66, 0.90, 0]);
  addMossCushion(bike, 0.66, 1.04, 0, 0.18, 0.08, 0.20, true);
  addWildflowerPatch(bike, 0.66, 1.05, 0, 4, 0.14);
  g.add(bike);

  // Stacked Tires (堆叠轮胎) near Overpass Pier (-8.2, 0, 5.1)
  const tireGeo = new THREE.TorusGeometry(0.42, 0.165, 10, 18);
  addMesh(g, tireGeo, M.rubber, [-8.2, 0.17, 5.15], [Math.PI / 2, 0, 0]);
  addMesh(g, tireGeo, M.rubber, [-8.12, 0.47, 5.08], [Math.PI / 2 + 0.05, 0.1, 0]);
  addMesh(g, tireGeo, M.rubber, [-8.24, 0.77, 5.18], [Math.PI / 2 - 0.06, -0.1, 0]);
  addMesh(g, tireGeo, M.rubber, [-7.35, 0.42, 5.35], [0.22, 0.48, 0.34]); // 4th tire leaning against stack!
  addMossCushion(g, -8.2, 0.90, 5.15, 0.36, 0.14, 0.36, true);
  addGrassTuft(g, -8.2, 0.90, 5.15, 9, 0.28, 0.56);
  addWildflowerPatch(g, -8.2, 0.92, 5.15, 5, 0.26);

  // --- 5.8 Overturned Road Barriers (翻倒的路障) ---
  const addRoadBarrier = (pos, rot) => {
    const br = new THREE.Group();
    br.position.set(...pos);
    br.rotation.set(...rot);
    // Yellow & dark-charcoal hazard striped horizontal planks + steel A-frame legs
    addBox(br, 1.65, 0.24, 0.08, M.hazardYellow, [0, 0.72, 0]);
    for (let s = -0.62; s <= 0.62; s += 0.32) {
      addBox(br, 0.13, 0.25, 0.09, M.darkMetal, [s, 0.72, 0], [0, 0, 0.32]);
    }
    addBox(br, 1.55, 0.14, 0.07, M.creamPaint, [0, 0.40, 0]);
    for (const bx of [-0.66, 0.66]) {
      addCyl(br, 0.028, 0.028, 0.96, 6, M.rust, [bx, 0.46, 0.18], [-0.22, 0, 0]);
      addCyl(br, 0.028, 0.028, 0.96, 6, M.rust, [bx, 0.46, -0.18], [0.22, 0, 0]);
    }
    g.add(br);
  };
  addRoadBarrier([-5.2, 0.14, 8.9], [1.44, 0.55, 0.12]);
  addRoadBarrier([6.7, 0.14, 5.0], [-1.42, -0.78, 0.08]);

  // --- 5.9 Moss-Covered Stone Steps & Raised Flowerbed (苔藓覆盖的石阶与花坛) ---
  // 3-step mossy stone entry stairs at SW building doorway (-6.0, 0.24, 2.2)
  addBox(g, 2.05, 0.14, 0.95, M.concreteSlab, [-6.0, 0.26, 2.35]);
  addBox(g, 1.92, 0.14, 0.62, M.concreteSlab, [-6.0, 0.38, 2.15]);
  addBox(g, 1.84, 0.14, 0.34, M.concreteSlab, [-6.0, 0.50, 1.95]);
  addMossCushion(g, -6.7, 0.36, 2.65, 0.42, 0.12, 0.32, true);
  addMossCushion(g, -5.2, 0.44, 2.32, 0.38, 0.12, 0.28, false);
  addGrassTuft(g, -6.8, 0.32, 2.72, 7, 0.22, 0.44);

  // Raised brick/stone corner flowerbed (-8.6, 0.24, 2.85) brimming with ferns, shrubs & wildflowers!
  const brickMat = createCelMaterial({ color: 0xb6765c, mossBaseY: 0.24, mossHeight: 0.55, dappleIntensity: 0.42 });
  addBox(g, 2.65, 0.54, 1.48, brickMat, [-8.6, 0.51, 2.85]);
  addBox(g, 2.78, 0.10, 1.60, M.concreteSlab, [-8.6, 0.78, 2.85]);
  addBox(g, 2.38, 0.14, 1.20, M.soil, [-8.6, 0.78, 2.85]);
  addMossCushion(g, -9.2, 0.88, 2.95, 0.65, 0.18, 0.52, true);
  addMossCushion(g, -7.9, 0.88, 2.75, 0.58, 0.18, 0.48, false);
  addFernCluster(g, -9.1, 0.86, 2.65, 0.95, 8);
  addFernCluster(g, -8.1, 0.86, 3.05, 0.88, 7);
  addWildflowerPatch(g, -8.6, 0.86, 2.85, 12, 0.95);
  // Lush painterly shrub in raised flowerbed (zero plastic spheres!)
  addLeafyShrub(g, -9.25, 0.86, 2.65, 0.72);

  // --- 5.10 Pushed-Open Manhole Cover (被顶开的井盖) ---
  const mhX = 6.0;
  const mhZ = 8.3;
  // Dark recessed manhole rim & pit
  addCyl(g, 0.64, 0.64, 0.08, 18, M.darkMetal, [mhX, -0.01, mhZ], [0, 0, 0], { cast: false });
  addMesh(g, new THREE.TorusGeometry(0.65, 0.06, 8, 18), M.rustDark, [mhX, 0.03, mhZ], [Math.PI / 2, 0, 0]);
  // Heavy iron manhole cover pushed sideways & propped up at a 28° tilt!
  const lid = addCyl(g, 0.62, 0.62, 0.09, 18, M.rustDark, [mhX + 0.48, 0.22, mhZ + 0.24], [0.22, 0.4, -0.48]);
  // Decorative cast-iron cross pattern on manhole lid
  addBox(g, 0.92, 0.025, 0.08, M.rust, [mhX + 0.48, 0.26, mhZ + 0.24], [0.22, 0.4, -0.48]);
  // Thick gnarled tree root & lush fern bursting upward from beneath the manhole!
  addTaperedTube(g, [[mhX - 0.1, -0.25, mhZ - 0.08], [mhX + 0.06, 0.34, mhZ + 0.04], [mhX + 0.28, 0.56, mhZ + 0.14], [mhX + 0.45, 0.28, mhZ + 0.52]], 0.16, 0.05, M.bark, 12, 6);
  addFernCluster(g, mhX - 0.08, 0.04, mhZ - 0.05, 0.82, 7);
  addMossCushion(g, mhX - 0.15, 0.05, mhZ + 0.15, 0.42, 0.14, 0.38, true);

  // --- 5.11 Spring Stream & Clear Corner Pond (涌出的清澈溪流 + 小水潭 + 鹅卵石 + 水生植物 + 几尾小鱼) ---
  // Winding spring stream ribbon emerging from pavement fissure at (2.8, 4.9) down to pond at (1.6, 8.8)
  const streamMat = createWaterMaterial({
    shallowColor: new THREE.Color(0x7cf0df),
    deepColor: new THREE.Color(0x2ea8a4),
    skyColor: new THREE.Color(0xe6faff),
    opacity: 0.78,
    flowDir: new THREE.Vector2(-0.18, 0.42),
    rippleCenter1: new THREE.Vector2(2.65, 5.4),
    rippleCenter2: new THREE.Vector2(2.15, 6.7),
  });
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.95, 0.03, 4.65),
    new THREE.Vector3(2.75, 0.03, 5.55),
    new THREE.Vector3(2.30, 0.025, 6.45),
    new THREE.Vector3(1.95, 0.015, 7.35),
  ]);
  // Build flat ribbon along stream curve
  const sSegs = 22;
  const sPosArr = [];
  const sUvArr = [];
  const sIdx = [];
  for (let i = 0; i <= sSegs; i++) {
    const t = i / sSegs;
    const pt = streamCurve.getPointAt(t);
    const tang = streamCurve.getTangentAt(t);
    const perp = new THREE.Vector3(-tang.z, 0, tang.x).normalize();
    const halfW = THREE.MathUtils.lerp(0.28, 0.62, t);
    sPosArr.push(pt.x - perp.x * halfW, pt.y, pt.z - perp.z * halfW);
    sPosArr.push(pt.x + perp.x * halfW, pt.y, pt.z + perp.z * halfW);
    sUvArr.push(0.2, t, 0.8, t);
    if (i < sSegs) {
      const a = i * 2;
      sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPosArr, 3));
  streamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvArr, 2));
  streamGeo.setIndex(sIdx);
  streamGeo.computeVertexNormals();
  addMesh(g, streamGeo, streamMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });

  // Main Clear Street-Corner Pond Water Surface (crystal-clear so pebbles & swimming koi fish shine!)
  const pondWaterGeo = new THREE.CircleGeometry(2.58, 36);
  pondWaterGeo.rotateX(-Math.PI / 2);
  const pondWaterMat = createWaterMaterial({
    shallowColor: new THREE.Color(0x52e0cb),
    deepColor: new THREE.Color(0x16808a),
    skyColor: new THREE.Color(0x9ce2f2),
    opacity: 0.45,
    flowDir: new THREE.Vector2(0.06, 0.16),
    rippleCenter1: new THREE.Vector2(1.4, 8.7),
    rippleCenter2: new THREE.Vector2(2.4, 9.2),
  });
  addMesh(g, pondWaterGeo, pondWaterMat, [1.6, -0.04, 8.8], [0, 0, 0], [1.0, 1, 0.82], {
    cast: false,
    receive: false,
    noOutline: true,
  });

  // Smooth River Pebbles (鹅卵石) lining the pond rim, stream banks & visible underwater!
  const pebGeo = new THREE.DodecahedronGeometry(1, 1);
  const pebMats = [
    M.pebble,
    createCelMaterial({ color: 0x9aa498, dappleIntensity: 0.45 }),
    createCelMaterial({ color: 0xcfc4ad, dappleIntensity: 0.45 }),
    createCelMaterial({ color: 0x77897b, dappleIntensity: 0.45 }),
  ];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rand(-0.12, 0.12);
    const rx = (2.32 + rand(-0.24, 0.28));
    const rz = (1.85 + rand(-0.20, 0.26));
    const px = 1.6 + Math.cos(a) * rx;
    const pz = 8.8 + Math.sin(a) * rz;
    const sc = rand(0.14, 0.34);
    addMesh(g, pebGeo, pebMats[i % pebMats.length], [px, 0.04, pz], [rand(0, 2), rand(0, 6), rand(0, 2)], [sc * 1.35, sc * 0.62, sc]);
    if (i % 3 === 0) addMossCushion(g, px * 0.99, 0.08, pz * 0.99, sc * 1.1, 0.09, sc * 0.9, i % 6 === 0);
  }
  // Underwater visible river pebbles resting on the recessed sandy pond floor (y = -0.42)!
  for (let i = 0; i < 16; i++) {
    const a = rand(0, Math.PI * 2);
    const d = rand(0.15, 1.55);
    const sc = rand(0.12, 0.28);
    addMesh(g, pebGeo, pebMats[i % pebMats.length], [1.6 + Math.cos(a) * d * 1.15, -0.41, 8.8 + Math.sin(a) * d * 0.85], [0, rand(0, 6), 0], [sc * 1.3, sc * 0.55, sc], { cast: false });
  }
  // Stream bank pebbles & mossy crack spring source
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const pt = streamCurve.getPointAt(t);
    const side = i % 2 === 0 ? 1 : -1;
    addMesh(g, pebGeo, pebMats[i % 4], [pt.x + side * rand(0.32, 0.52), 0.04, pt.z], [0, rand(0, 6), 0], [0.22, 0.11, 0.18]);
    if (i % 2 === 0) addMossCushion(g, pt.x - side * 0.42, 0.06, pt.z, 0.32, 0.10, 0.28, true);
  }
  addFernCluster(g, 3.15, 0.04, 4.75, 0.82, 7);

  // Aquatic Plants (水生植物): Swaying Reeds, Cattails, & Floating Water-Lily Pads with Blossoms!
  const reedSpots = [
    [-0.55, 8.2], [-0.4, 9.4], [0.35, 10.35], [3.55, 8.1], [3.4, 9.6], [2.8, 7.25],
  ];
  for (const [rx, rz] of reedSpots) {
    addGrassTuft(g, rx, -0.06, rz, 10, 0.55, 1.22);
    // Cute brown cattail spikes
    for (let c = 0; c < 2; c++) {
      const cx = rx + rand(-0.22, 0.22);
      const cz = rz + rand(-0.22, 0.22);
      const h = rand(0.85, 1.28);
      addCyl(g, 0.016, 0.02, h, 5, M.fernLeaf, [cx, h * 0.5 - 0.06, cz], [rand(-0.1, 0.1), 0, rand(-0.1, 0.1)], { cast: false, noOutline: true });
      addCyl(g, 0.042, 0.042, 0.24, 6, M.woodDark, [cx, h - 0.18, cz], [rand(-0.1, 0.1), 0, rand(-0.1, 0.1)], { cast: false });
    }
  }
  // Floating water-lily pads & tiny pink/white lotus blossoms
  const lilyPadGeo = new THREE.CircleGeometry(0.28, 14, 0.25, Math.PI * 1.82);
  lilyPadGeo.rotateX(-Math.PI / 2);
  const lilyPos = [[0.55, 8.55], [0.95, 8.15], [2.75, 9.35], [2.45, 9.72], [1.95, 7.75]];
  for (let i = 0; i < lilyPos.length; i++) {
    const [lx, lz] = lilyPos[i];
    const sc = rand(0.75, 1.25);
    addMesh(g, lilyPadGeo, M.mossBright, [lx, -0.02, lz], [0, rand(0, Math.PI * 2), 0], [sc, 1, sc], { cast: false, noOutline: true });
    if (i === 0 || i === 2) {
      // Tiny water-lily blossom
      const blossomMat = createCelMaterial({ color: i === 0 ? 0xffc6d6 : 0xfff8dc, dappled: false, rimStrength: 0.3 });
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        addMesh(g, new THREE.ConeGeometry(0.055, 0.14, 4), blossomMat, [lx + Math.cos(pa) * 0.06, 0.03, lz + Math.sin(pa) * 0.06], [Math.sin(pa) * 0.7, 0, -Math.cos(pa) * 0.7], [1, 1, 1], { cast: false, noOutline: true });
      }
    }
  }

  // --- 5.12 Half-Buried Old Retro Japanese Car (半埋入土中的旧汽车，车顶积土长出灌木与野花) ---
  const car = new THREE.Group();
  car.position.set(8.35, -0.18, 1.05);
  car.rotation.set(-0.08, -0.44, 0.13); // partially sunk & tilted organically into mossy soil!
  g.add(car);

  // Sculpted retro boxy 1980s compact hatchback silhouette
  addBox(car, 1.92, 0.68, 3.85, M.carBody, [0, 0.64, 0]); // Lower body
  addBox(car, 1.96, 0.18, 3.92, M.rust, [0, 0.34, 0]); // Rusted lower rocker sills
  // Cabin greenhouse with pillars & hollow broken windows!
  addBox(car, 1.66, 0.12, 2.02, M.carRoof, [0, 1.56, -0.22]); // Roof panel
  // Corner pillars (A, B, C pillars) so you see straight into the darkened interior & steering wheel!
  addBox(car, 0.12, 0.64, 0.12, M.carRoof, [-0.76, 1.24, 0.66], [-0.28, 0, 0]);
  addBox(car, 0.12, 0.64, 0.12, M.carRoof, [0.76, 1.24, 0.66], [-0.28, 0, 0]);
  addBox(car, 0.12, 0.62, 0.12, M.carRoof, [-0.76, 1.24, -0.22]);
  addBox(car, 0.12, 0.62, 0.12, M.carRoof, [0.76, 1.24, -0.22]);
  addBox(car, 0.14, 0.64, 0.24, M.carRoof, [-0.76, 1.24, -1.08], [0.22, 0, 0]);
  addBox(car, 0.14, 0.64, 0.24, M.carRoof, [0.76, 1.24, -1.08], [0.22, 0, 0]);
  // Dark interior dashboard & steering wheel
  addBox(car, 1.48, 0.44, 1.65, M.darkMetal, [0, 0.96, -0.18]);
  addMesh(car, new THREE.TorusGeometry(0.18, 0.028, 6, 12), M.rubber, [0.38, 1.18, 0.44], [0.45, 0, 0]);
  // Broken windshield glass shards
  addMesh(car, new THREE.PlaneGeometry(0.75, 0.56), M.glassBroken, [-0.36, 1.24, 0.72], [-0.28, 0, 0.08], [1, 1, 1], { cast: false, noOutline: true });
  // Front grille, round classic headlights (one crooked), & rusted bumpers
  addBox(car, 1.28, 0.24, 0.08, M.darkMetal, [0, 0.68, 1.94]);
  addCyl(car, 0.16, 0.16, 0.09, 12, M.creamPaint, [-0.66, 0.68, 1.95], [Math.PI / 2, 0, 0]);
  addCyl(car, 0.16, 0.16, 0.09, 12, M.rustDark, [0.66, 0.64, 1.96], [Math.PI / 2 + 0.28, 0, 0.22]);
  addBox(car, 2.02, 0.16, 0.24, M.rustDark, [0, 0.40, 2.02], [0, 0, -0.05]); // slightly drooping bumper
  addBox(car, 2.02, 0.16, 0.24, M.rustDark, [0, 0.40, -1.98]);
  // 4 Wheels (half-buried in the soil mound!)
  for (const [wx, wz] of [[-0.96, 1.18], [0.96, 1.18], [-0.96, -1.16], [0.96, -1.16]]) {
    addCyl(car, 0.36, 0.36, 0.24, 14, M.rubber, [wx, 0.36, wz], [0, 0, Math.PI / 2]);
    addCyl(car, 0.18, 0.18, 0.26, 10, M.rust, [wx, 0.36, wz], [0, 0, Math.PI / 2]);
  }
  // RICH SOIL MOUND ON THE CAR ROOF & HOOD GROWING LEAFY SHRUBS, GRASS & WILDFLOWERS!
  addMesh(car, new THREE.DodecahedronGeometry(0.90, 1), M.soil, [0, 1.62, -0.22], [0, 0, 0], [0.82, 0.18, 0.94]);
  addMossCushion(car, 0.04, 1.72, -0.20, 0.76, 0.10, 0.88, true);
  addLeafyShrub(car, -0.14, 1.76, -0.42, 0.62);
  addLeafyShrub(car, 0.28, 1.74, -0.04, 0.48);
  addFernCluster(car, 0.12, 1.76, 0.35, 0.78, 7);
  addGrassTuft(car, -0.35, 1.76, 0.22, 9, 0.28, 0.56);
  addWildflowerPatch(car, 0.08, 1.80, -0.05, 12, 0.68);
  // Moss & flowers creeping on hood + surrounding mossy dirt mound burying the lower wheels!
  addMossCushion(car, -0.1, 1.00, 1.32, 0.64, 0.09, 0.46, true);
  addWildflowerPatch(car, 0.1, 1.02, 1.38, 6, 0.36);
  addMesh(g, new THREE.DodecahedronGeometry(2.30, 1), M.soil, [8.55, -0.18, 0.95], [0, 0.4, 0], [1.02, 0.20, 1.32], { cast: false });
  addMossCushion(g, 8.45, 0.05, 0.85, 2.05, 0.11, 2.35, false);
  addGrassTuft(g, 7.1, 0.08, 2.4, 10, 0.32, 0.65);
  addGrassTuft(g, 9.7, 0.08, -0.6, 9, 0.28, 0.58);
  addWildflowerPatch(g, 7.2, 0.08, 1.9, 6, 0.55);

  // --- 5.13 Utility Poles & Sagging Utility Wires Wrapped in Vines (垂落的电线被藤蔓当作藤架) ---
  const addUtilityPole = (x, z, h, tiltX = 0, tiltZ = 0) => {
    const pole = new THREE.Group();
    pole.position.set(x, 0, z);
    pole.rotation.set(tiltX, 0, tiltZ);
    addCyl(pole, 0.13, 0.20, h, 10, M.concrete, [0, h * 0.5, 0]);
    // Steel crossarms + white ceramic insulators + weathered transformer cylinder
    addBox(pole, 1.75, 0.09, 0.09, M.rustDark, [0, h - 0.65, 0]);
    addBox(pole, 1.35, 0.08, 0.08, M.rustDark, [0, h - 1.35, 0]);
    for (const ix of [-0.72, -0.35, 0.35, 0.72]) {
      addCyl(pole, 0.045, 0.055, 0.14, 7, M.creamPaint, [ix, h - 0.54, 0]);
    }
    addCyl(pole, 0.26, 0.26, 0.68, 10, M.steel, [0.34, h - 2.15, 0]);
    g.add(pole);
  };
  addUtilityPole(10.1, -9.6, 9.2, 0.04, -0.05);
  addUtilityPole(-10.4, -2.4, 8.6, 0.07, 0.08);

  // Catenary sagging utility cables used as trellises by creeping vines!
  const wireMat = createCelMaterial({ color: 0x2b3438, dappled: false, rimStrength: 0.15 });
  const wireSpans = [
    // NE pole -> Corner traffic pole (THIS wire is where our little bird will swoop & perch!)
    { p0: [9.7, 8.4, -9.5], p1: [4.7, 6.75, 4.3], sag: 1.85, vineCount: 16, perchable: true },
    { p0: [10.4, 7.8, -9.5], p1: [4.6, 6.2, 4.2], sag: 2.25, vineCount: 14 },
    // NE pole -> Building NE corner
    { p0: [9.5, 8.5, -9.6], p1: [1.85, 7.6, -8.8], sag: 1.15, vineCount: 10 },
    // Corner traffic pole -> West pole
    { p0: [4.5, 6.4, 4.4], p1: [-10.0, 7.8, -2.3], sag: 2.45, vineCount: 18 },
    // West pole -> Broken overpass edge
    { p0: [-10.1, 7.3, -2.2], p1: [-8.6, 5.85, 5.75], sag: 1.35, vineCount: 12 },
  ];

  let perchWireCurve = null;
  for (const w of wireSpans) {
    const a = new THREE.Vector3(...w.p0);
    const b = new THREE.Vector3(...w.p1);
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= w.sag;
    const wireMesh = addTube(g, [a, mid, b], 0.022, wireMat, 24, 5, { cast: false });
    if (w.perchable) perchWireCurve = wireMesh.userData.curve;

    // Coiling leafy vine tendrils wrapping along the sagging cable!
    const c = wireMesh.userData.curve;
    const vinePts = [];
    for (let k = 0; k <= 16; k++) {
      const t = 0.08 + (k / 16) * 0.84;
      const pt = c.getPointAt(t);
      const spiral = k * 1.15;
      vinePts.push(new THREE.Vector3(pt.x + Math.cos(spiral) * 0.08, pt.y + Math.sin(spiral) * 0.08 - 0.04, pt.z + Math.sin(spiral) * 0.08));
    }
    addTube(g, vinePts, 0.018, M.aerialRoot, 22, 4, { cast: false });
    for (let k = 0; k < w.vineCount; k++) {
      const t = 0.08 + (k / Math.max(1, w.vineCount - 1)) * 0.84;
      const pt = c.getPointAt(t);
      pushCardTransform(ivyCardTransforms, [pt.x, pt.y - 0.14, pt.z], [rand(-0.5, 0.5), rand(0, 6), rand(-0.4, 0.4)], rand(0.45, 0.78));
      // Occasional delicate trailing vine streamer hanging down from the wire
      if (k % 4 === 1) {
        const drop = rand(0.55, 1.35);
        addTube(g, [[pt.x, pt.y, pt.z], [pt.x + rand(-0.1, 0.1), pt.y - drop * 0.5, pt.z], [pt.x + rand(-0.16, 0.16), pt.y - drop, pt.z]], 0.014, M.aerialRoot, 6, 4, { cast: false });
        pushCardTransform(ivyCardTransforms, [pt.x, pt.y - drop * 0.75, pt.z], [0, rand(0, 6), 0], 0.48);
      }
    }
  }

  // Extra street-crack grass, clover & sidewalk moss details for organic lived-in richness
  const extraTufts = [
    [3.8, 0.24, 1.6], [3.5, 0.24, -1.8], [0.8, 0.24, 3.8], [-3.8, 0.24, 4.1],
    [-1.2, 0.01, 6.2], [-3.8, 0.01, 7.2], [5.4, 0.01, 6.4], [8.6, 0.01, 6.8],
    [10.2, 0.01, 4.2], [6.2, 0.01, -4.4], [9.8, 0.01, -3.2], [-10.2, 0.01, 9.6],
  ];
  for (let i = 0; i < extraTufts.length; i++) {
    const [tx, ty, tz] = extraTufts[i];
    addGrassTuft(g, tx, ty, tz, 7, 0.20, 0.44);
    if (i % 2 === 0) addMossCushion(g, tx, ty + 0.03, tz, rand(0.32, 0.58), 0.09, rand(0.32, 0.58), i % 4 === 0);
    if (i % 3 === 0) addWildflowerPatch(g, tx, ty, tz, 4, 0.34);
  }

  return { perchWireCurve };
}

// ============================================================================
// 6. BATCHED INSTANCED FOLIAGE CARDS (Canopy Leaves, Boston Ivy & Bougainvillea)
// ============================================================================
function finalizeFoliageInstances() {
  const cardGeo = new THREE.PlaneGeometry(1.0, 1.0);

  const buildInst = (list, mat, cast) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(cardGeo, mat, list.length);
    for (let i = 0; i < list.length; i++) {
      inst.setMatrixAt(i, list[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = cast;
    inst.receiveShadow = true;
    inst.userData.noOutline = true; // Soft luminous anime leaf edges!
    diorama.add(inst);
  };

  buildInst(canopyCardTransforms, M.canopyCards, true);
  buildInst(ivyCardTransforms, M.ivyCards, false);
  buildInst(bougCardTransforms, M.bougainvillea, false);
}

// ============================================================================
// 7. ATMOSPHERE, TYNDALL GOD-RAYS, LIVING CREATURES & MICRO-DYNAMICS
// ============================================================================
function buildAtmosphereAndLife(perchWireCurve) {
  const g = new THREE.Group();
  diorama.add(g);

  // --- 7.1 Volumetric Tyndall God-Rays (清晰的丁达尔光柱灌入室内与树冠叶隙) ---
  // Aligned strictly parallel to sunDir (-0.46, 0.78, -0.42)!
  const upVec = new THREE.Vector3(0, 1, 0);
  const rayQuat = new THREE.Quaternion().setFromUnitVectors(upVec, sunDir.clone().normalize());

  const rays = [
    // 4 Radiant dual-core golden Tyndall beams pouring straight into the bright 1F interior!
    { target: [-2.1, 0.4, -7.8], len: 13.5, rTop: 0.72, rBot: 1.95, op: 0.36, dual: true }, // illuminates old piano!
    { target: [-1.2, 0.4, -1.6], len: 14.5, rTop: 0.92, rBot: 2.35, op: 0.40, dual: true }, // illuminates flooded 1F pond & chandelier!
    { target: [0.3,  0.5, -4.6], len: 13.8, rTop: 0.68, rBot: 1.75, op: 0.32, dual: true }, // illuminates dusty sofa!
    { target: [-5.6, 0.5, -1.2], len: 13.0, rTop: 0.62, rBot: 1.55, op: 0.28, dual: false }, // illuminates fallen shelves!
    // 3 Sunbeams filtering through banyan canopy gaps down onto street corner, car & clear pond!
    { target: [1.8,  0.0,  8.4], len: 15.5, rTop: 0.82, rBot: 2.15, op: 0.28, dual: true }, // sparkles on clear street pond!
    { target: [8.2,  1.2,  1.0], len: 14.2, rTop: 0.74, rBot: 1.95, op: 0.24, dual: false }, // illuminates car-roof wildflowers!
    { target: [-3.2, 0.8,  2.8], len: 14.0, rTop: 0.62, rBot: 1.60, op: 0.22, dual: false }, // kisses vending machine & moss!
  ];

  for (const r of rays) {
    const center = new THREE.Vector3(...r.target).addScaledVector(sunDir, r.len * 0.48);
    // Soft outer volumetric glow sheath
    const geo = new THREE.CylinderGeometry(r.rTop, r.rBot, r.len, 16, 1, true);
    const mesh = new THREE.Mesh(geo, createGodRayMaterial(r.op, 0xffdf78));
    mesh.position.copy(center);
    mesh.quaternion.copy(rayQuat);
    mesh.userData.noOutline = true;
    mesh.renderOrder = 20;
    g.add(mesh);
    // Crisp luminous inner sun-shaft core for unmistakable Makoto Shinkai Tyndall beams!
    if (r.dual) {
      const innerGeo = new THREE.CylinderGeometry(r.rTop * 0.42, r.rBot * 0.46, r.len, 14, 1, true);
      const innerMesh = new THREE.Mesh(innerGeo, createGodRayMaterial(r.op * 0.95, 0xfff0aa));
      innerMesh.position.copy(center);
      innerMesh.quaternion.copy(rayQuat);
      innerMesh.userData.noOutline = true;
      innerMesh.renderOrder = 21;
      g.add(innerMesh);
    }
  }

  // --- 7.2 Floating Golden Dust Motes & Dandelion Fluff (光柱中漂浮的尘埃与蒲公英绒毛) ---
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount * 3);
  const dustSize = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const inInterior = i < 150;
    dustPos[i * 3 + 0] = inInterior ? rand(-8.2, 2.2) : rand(-10.5, 10.5);
    dustPos[i * 3 + 1] = inInterior ? rand(0.6, 8.8) : rand(0.5, 12.2);
    dustPos[i * 3 + 2] = inInterior ? rand(-8.2, 2.2) : rand(-10.5, 10.5);
    dustPhase[i * 3 + 0] = rand(0, Math.PI * 2);
    dustPhase[i * 3 + 1] = rand(0.4, 1.3);
    dustPhase[i * 3 + 2] = i < 32 ? 1.0 : 0.0; // 32 larger luminous white dandelion fluffs!
    dustSize[i] = i < 32 ? rand(9.0, 15.0) : rand(3.5, 7.5);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));

  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute vec3 aPhase;
      attribute float aSize;
      varying float vIsFluff;
      varying float vTwinkle;
      void main() {
        vIsFluff = aPhase.z;
        vec3 p = position;
        float t = uTime * aPhase.y + aPhase.x;
        p.x += sin(t * 0.72) * (0.45 + vIsFluff * 0.65);
        p.y += sin(t * 0.55 + 1.3) * 0.35 + fract(uTime * 0.025 + aPhase.x * 0.16) * 1.2 - 0.6;
        p.z += cos(t * 0.64) * (0.45 + vIsFluff * 0.65);
        vTwinkle = 0.55 + 0.45 * sin(uTime * 2.2 + aPhase.x * 3.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (22.0 / max(-mv.z, 2.0));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vIsFluff;
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        // Soft radial glow for dust, star-fluff halo for dandelion seeds
        float core = exp(-d * d * (vIsFluff > 0.5 ? 16.0 : 24.0));
        float rays = vIsFluff > 0.5 ? (0.35 * exp(-abs(uv.x) * 18.0) + 0.35 * exp(-abs(uv.y) * 18.0)) * (1.0 - d * 2.0) : 0.0;
        vec3 col = mix(vec3(1.0, 0.92, 0.62), vec3(1.0, 0.99, 0.92), vIsFluff);
        float alpha = clamp((core + rays) * vTwinkle * (vIsFluff > 0.5 ? 0.92 : 0.78), 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.userData.noOutline = true;
  dustPoints.renderOrder = 25;
  g.add(dustPoints);

  // --- 7.3 Swimming Little Fish in Clear Street Pond (几尾鲜艳通透的小鱼清晰可见!) ---
  const fishColors = [0xff5524, 0xffae24, 0xfff4e0, 0xf2382c, 0xff7e2e];
  for (let i = 0; i < 5; i++) {
    const fg = new THREE.Group();
    const fMat = createCelMaterial({
      color: fishColors[i],
      emissive: fishColors[i],
      emissiveIntensity: 0.22,
      dappled: false,
      rimStrength: 0.35,
    });
    const body = addMesh(fg, new THREE.ConeGeometry(0.092, 0.38, 7), fMat, [0, 0, 0], [Math.PI / 2, 0, 0], [0.80, 1, 1.15], { cast: false });
    const tail = addMesh(fg, new THREE.PlaneGeometry(0.16, 0.14), fMat, [0, 0, -0.23], [0, Math.PI / 2, 0], [1, 1, 1], { cast: false, noOutline: true });
    g.add(fg);
    animatedFish.push({
      group: fg,
      body,
      tail,
      cx: 1.6 + rand(-0.42, 0.42),
      cz: 8.8 + rand(-0.32, 0.32),
      y: -0.10 - rand(0.01, 0.05),
      rx: rand(0.65, 1.32),
      rz: rand(0.45, 0.92),
      speed: rand(0.45, 0.85) * (i % 2 === 0 ? 1 : -1),
      phase: rand(0, Math.PI * 2),
    });
  }

  // --- 7.4 Butterflies & Dragonflies Fluttering Among Flowers (蝴蝶与蜻蜓在花丛间飞舞) ---
  const bfColors = [0xfff288, 0xa8e4ff, 0xffe6a6, 0xffc6d6, 0xfff8c8, 0xb8f0e4];
  const wingGeo = new THREE.CircleGeometry(0.11, 6);
  wingGeo.translate(0.09, 0, 0);
  const bfCenters = [
    [-8.5, 1.55, 2.8], [8.3, 2.35, 1.0], [1.4, 1.15, 8.2],
    [-3.1, 1.65, 2.9], [-0.4, 1.45, 1.2], [3.6, 1.85, -5.8],
  ];
  for (let i = 0; i < 6; i++) {
    const bf = new THREE.Group();
    const wMat = createCelMaterial({ color: bfColors[i], side: THREE.DoubleSide, dappled: false, rimStrength: 0.3 });
    const leftW = addMesh(bf, wingGeo, wMat, [0, 0, 0], [0, Math.PI, 0], [1, 1.15, 1], { cast: false, noOutline: true });
    const rightW = addMesh(bf, wingGeo, wMat, [0, 0, 0], [0, 0, 0], [1, 1.15, 1], { cast: false, noOutline: true });
    g.add(bf);
    animatedButterflies.push({
      group: bf,
      leftW,
      rightW,
      center: new THREE.Vector3(...bfCenters[i]),
      rad: rand(0.65, 1.35),
      speed: rand(0.75, 1.25),
      phase: rand(0, Math.PI * 2),
      flapSpeed: rand(12, 17),
    });
  }

  // 3 Iridescent Turquoise Dragonflies hovering & darting over the pond & stream!
  const dfBodyMat = createCelMaterial({ color: 0x3ad6cb, dappled: false, rimStrength: 0.35 });
  const dfWingMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
  const dfWingGeo = new THREE.PlaneGeometry(0.32, 0.065);
  for (let i = 0; i < 3; i++) {
    const df = new THREE.Group();
    addCyl(df, 0.014, 0.010, 0.32, 5, dfBodyMat, [0, 0, 0], [Math.PI / 2, 0, 0], { cast: false, noOutline: true });
    const w1 = addMesh(df, dfWingGeo, dfWingMat, [0, 0.015, 0.04], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const w2 = addMesh(df, dfWingGeo, dfWingMat, [0, 0.015, -0.02], [-Math.PI / 2, 0, 0], [0.85, 0.85, 1], { cast: false, noOutline: true });
    g.add(df);
    animatedDragonflies.push({
      group: df,
      w1,
      w2,
      center: new THREE.Vector3(1.8 + rand(-0.8, 0.8), 0.72 + rand(0.1, 0.45), 8.2 + rand(-1.4, 1.2)),
      phase: rand(0, Math.PI * 2),
      speed: rand(0.6, 1.1),
    });
  }

  // --- 7.5 Occasional Small Birds Swooping & Perching on Utility Wire (偶有小鸟掠过并停在电线上) ---
  const createBirdMesh = (bodyColor, bellyColor) => {
    const bg = new THREE.Group();
    const bMat = createCelMaterial({ color: bodyColor, dappled: false, rimStrength: 0.28 });
    const belMat = createCelMaterial({ color: bellyColor, dappled: false });
    addMesh(bg, new THREE.SphereGeometry(0.11, 8, 8), bMat, [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1.35], { cast: false });
    addMesh(bg, new THREE.SphereGeometry(0.085, 8, 8), belMat, [0, -0.02, 0.02], [0, 0, 0], [0.8, 0.75, 1.1], { cast: false });
    // Head + tiny golden beak + tail
    const head = new THREE.Group();
    head.position.set(0, 0.075, 0.13);
    addMesh(head, new THREE.SphereGeometry(0.072, 8, 8), bMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false });
    addMesh(head, new THREE.ConeGeometry(0.024, 0.08, 5), M.hazardYellow, [0, -0.005, 0.085], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });
    bg.add(head);
    addMesh(bg, new THREE.PlaneGeometry(0.08, 0.18), bMat, [0, 0.02, -0.18], [-Math.PI * 0.42, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    // Articulated left/right wings
    const bwGeo = new THREE.PlaneGeometry(0.24, 0.11);
    bwGeo.translate(0.12, 0, 0);
    const wingR = addMesh(bg, bwGeo, bMat, [0.05, 0.03, 0.02], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const bwGeoL = new THREE.PlaneGeometry(0.24, 0.11);
    bwGeoL.translate(-0.12, 0, 0);
    const wingL = addMesh(bg, bwGeoL, bMat, [-0.05, 0.03, 0.02], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    g.add(bg);
    return { group: bg, head, wingL, wingR };
  };

  // Bird 1: Swoops gracefully & lands right on the sagging utility wire!
  const perchPt = perchWireCurve ? perchWireCurve.getPointAt(0.54) : new THREE.Vector3(7.2, 5.7, -2.6);
  const bird1 = createBirdMesh(0x88b458, 0xf7f2d6); // Cute Japanese white-eye (メジロ)
  animatedBirds.push({
    ...bird1,
    mode: 'perchCycle',
    perchPos: perchPt.clone().add(new THREE.Vector3(0, 0.12, 0)),
    cycleLen: 14.0,
    phase: 0.0,
  });

  // Bird 2: Sparrow soaring gently near sunlit banyan crown & corner
  const bird2 = createBirdMesh(0x9a7454, 0xf2ead8);
  animatedBirds.push({
    ...bird2,
    mode: 'soar',
    radiusX: 11.5,
    radiusZ: 9.8,
    baseY: 11.2,
    speed: 0.36,
    phase: 2.4,
  });

  // --- 7.6 Dripping Water Droplets & Expanding Splash Ripples (叶尖与断檐偶尔滴落水珠) ---
  const dropGeo = new THREE.SphereGeometry(0.042, 6, 6);
  dropGeo.scale(0.85, 1.45, 0.85);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.86 });
  const ringGeo = new THREE.RingGeometry(0.068, 0.086, 20);
  ringGeo.rotateX(-Math.PI / 2);

  const dripSources = [
    { x: -1.8, yStart: 3.42, yEnd: 0.36, z: -1.5, period: 3.4, phase: 0.2 }, // broken 2F eave -> indoor pond!
    { x: -0.4, yStart: 3.42, yEnd: 0.36, z: -0.9, period: 4.2, phase: 1.9 }, // hanging root -> indoor pond!
    { x:  1.4, yStart: 7.4,  yEnd: -0.02, z: 8.6, period: 3.8, phase: 0.9 }, // overhanging leaf tip -> street pond!
    { x:  2.3, yStart: 6.8,  yEnd: -0.02, z: 9.1, period: 4.8, phase: 2.7 }, // overhanging branch -> street pond!
    { x: -4.85,yStart: 4.55, yEnd: 0.02,  z: 7.2, period: 3.9, phase: 1.3 }, // broken overpass tip!
    { x:  3.8, yStart: -1.45,yEnd: -3.2,  z: 12.28,period: 3.2, phase: 0.5 }, // cutaway underground pipe drip!
  ];
  for (const ds of dripSources) {
    const drop = addMesh(g, dropGeo, dropMat, [ds.x, ds.yStart, ds.z], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xcffaff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = addMesh(g, ringGeo, ringMat, [ds.x, ds.yEnd + 0.02, ds.z], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    animatedDroplets.push({ ...ds, mesh: drop, ring, ringMat });
  }

  // --- 7.7 Very Faint Drifting Distant Mist (远处有极淡的雾气缓慢流动) ---
  const mistMat = createMistMaterial(0.085);
  const mistRingGeo = new THREE.CylinderGeometry(42, 46, 13, 36, 1, true);
  addMesh(g, mistRingGeo, mistMat, [0, 0.2, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });
  const mistLowerGeo = new THREE.CylinderGeometry(28, 34, 6.5, 32, 1, true);
  addMesh(g, mistLowerGeo, createMistMaterial(0.07), [0, -4.0, 0], [0, 1.2, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });
}

// ============================================================================
// Assemble the Complete Miniature World
// ============================================================================
buildDioramaBase();
buildCornerBuilding();
buildBuildingInterior();
buildBanyanTree();
const { perchWireCurve } = buildStreetCornerProps();
finalizeFoliageInstances();
buildAtmosphereAndLife(perchWireCurve);

// ============================================================================
// Animation Loop (Gentle Life Dynamics + Smooth Camera Controls)
// ============================================================================
const clock = new THREE.Clock();

function updateDynamics(elapsed) {
  sharedUniforms.uTime.value = elapsed;

  // 1. Subtle breathing glow on interior sun-bounce light as canopy sways overhead
  const swayPulse = Math.sin(elapsed * 0.95) * 0.65 + Math.cos(elapsed * 1.62) * 0.35;
  interiorLight1F.intensity = 11.5 + swayPulse * 1.1;

  // 2. Fluttering Tattered Curtains & Overpass Cloth Ribbon
  for (const c of animatedCloths) {
    const pos = c.mesh.geometry.attributes.position;
    const base = c.basePositions;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3 + 0];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      // Hang weight: 0 at pinned top edge (by == 0), 1 at free bottom hem
      const w = Math.min(1.0, Math.abs(by) / c.height);
      const wave =
        Math.sin(elapsed * 2.4 + c.phase + by * 2.8 + bx * 1.5) * 0.65 +
        Math.sin(elapsed * 4.1 + c.phase * 1.7 + by * 4.5) * 0.35;
      pos.setXYZ(i, bx + wave * 0.08 * w, by, bz + wave * c.amp * w * w);
    }
    pos.needsUpdate = true;
    c.mesh.geometry.computeVertexNormals();
  }

  // 3. Swimming Koi / Medaka Little Fish inside the Clear Street Pond
  for (const f of animatedFish) {
    const t = elapsed * f.speed + f.phase;
    const nx = f.cx + Math.cos(t) * f.rx;
    const nz = f.cz + Math.sin(t * 2.0) * f.rz * 0.65;
    const dx = -Math.sin(t) * f.rx * f.speed;
    const dz = Math.cos(t * 2.0) * 2.0 * f.rz * 0.65 * f.speed;
    f.group.position.set(nx, f.y + Math.sin(elapsed * 2.2 + f.phase) * 0.02, nz);
    f.group.rotation.y = Math.atan2(dx, dz);
    f.tail.rotation.y = Math.PI / 2 + Math.sin(elapsed * 11.5 + f.phase) * 0.42;
  }

  // 4. Fluttering Butterflies & Hovering Dragonflies
  for (const b of animatedButterflies) {
    const t = elapsed * b.speed + b.phase;
    const bx = b.center.x + Math.cos(t) * b.rad;
    const bz = b.center.z + Math.sin(t * 1.35) * b.rad * 0.85;
    const by = b.center.y + Math.sin(t * 2.4) * 0.28;
    const dx = -Math.sin(t) * b.rad;
    const dz = Math.cos(t * 1.35) * 1.35 * b.rad * 0.85;
    b.group.position.set(bx, by, bz);
    b.group.rotation.y = Math.atan2(dx, dz);
    const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * 0.92;
    b.leftW.rotation.z = -flap;
    b.rightW.rotation.z = flap;
  }

  for (const d of animatedDragonflies) {
    // Alternates between quick darting arcs and delicate mid-air hovering!
    const cycle = elapsed * d.speed + d.phase;
    const hover = Math.sin(cycle) * 0.5 + 0.5;
    const smoothT = cycle - Math.sin(cycle * 2.0) * 0.35;
    const x = d.center.x + Math.cos(smoothT * 0.9) * 1.35;
    const z = d.center.z + Math.sin(smoothT * 1.4) * 1.05;
    const y = d.center.y + Math.sin(elapsed * 3.1 + d.phase) * 0.14;
    d.group.position.set(x, y, z);
    d.group.rotation.y = Math.atan2(-Math.sin(smoothT * 0.9), Math.cos(smoothT * 1.4)) + hover * 0.05;
    const buzz = Math.sin(elapsed * 44.0 + d.phase) * 0.36;
    d.w1.rotation.z = buzz;
    d.w2.rotation.z = -buzz;
  }

  // 5. Small Birds Swooping & Perching on Utility Wire
  for (const bird of animatedBirds) {
    if (bird.mode === 'perchCycle') {
      const cyc = (elapsed + bird.phase) % bird.cycleLen;
      const p = bird.perchPos;
      if (cyc < 5.5) {
        // Perched calmly on the vine-wrapped wire, occasionally tilting head!
        bird.group.position.copy(p);
        bird.group.position.y += Math.sin(elapsed * 1.6) * 0.018;
        bird.group.rotation.set(0, -0.65 + Math.sin(cyc * 0.8) * 0.12, 0);
        bird.head.rotation.y = Math.sin(cyc * 2.4) * 0.42;
        bird.head.rotation.z = Math.cos(cyc * 1.9) * 0.18;
        bird.wingL.rotation.z = 0.72; // folded wings
        bird.wingR.rotation.z = -0.72;
      } else {
        // Swooping gracefully out over the street & circling back to land on wire!
        const ft = (cyc - 5.5) / (bird.cycleLen - 5.5); // 0..1
        const ang = ft * Math.PI * 2;
        const flyRad = Math.sin(ft * Math.PI) * 9.5;
        const bx = p.x + Math.sin(ang) * flyRad;
        const bz = p.z + (1.0 - Math.cos(ang)) * 5.2 * Math.sin(ft * Math.PI);
        const by = p.y + Math.sin(ft * Math.PI) * 3.8 + Math.sin(ft * Math.PI * 4) * 0.35;
        const prevT = Math.max(0, ft - 0.01);
        const prevAng = prevT * Math.PI * 2;
        const prevRad = Math.sin(prevT * Math.PI) * 9.5;
        const px = p.x + Math.sin(prevAng) * prevRad;
        const pz = p.z + (1.0 - Math.cos(prevAng)) * 5.2 * Math.sin(prevT * Math.PI);
        bird.group.position.set(bx, by, bz);
        bird.group.rotation.set(0, Math.atan2(bx - px, bz - pz), Math.sin(ang) * 0.25);
        bird.head.rotation.set(0, 0, 0);
        const flap = Math.sin(elapsed * 18.0) * 0.78;
        bird.wingL.rotation.z = flap;
        bird.wingR.rotation.z = -flap;
      }
    } else {
      const a = elapsed * bird.speed + bird.phase;
      const x = Math.cos(a) * bird.radiusX;
      const z = Math.sin(a) * bird.radiusZ;
      const y = bird.baseY + Math.sin(a * 2.0) * 1.35;
      bird.group.position.set(x, y, z);
      bird.group.rotation.set(0, Math.atan2(-Math.sin(a) * bird.radiusX, Math.cos(a) * bird.radiusZ), 0.22);
      const flap = Math.sin(elapsed * 14.0 + bird.phase) * 0.62;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    }
  }

  // 6. Dripping Water Droplets & Expanding Splash Ripples
  for (const dr of animatedDroplets) {
    const t = ((elapsed + dr.phase) % dr.period) / dr.period;
    if (t < 0.14) {
      // Growing droplet clinging to leaf tip / broken eave
      const gScale = t / 0.14;
      dr.mesh.visible = true;
      dr.mesh.position.set(dr.x, dr.yStart - gScale * 0.06, dr.z);
      dr.mesh.scale.setScalar(0.35 + gScale * 0.75);
      dr.ringMat.opacity = 0;
    } else if (t < 0.34) {
      // Gravity-accelerated falling drop
      const ft = (t - 0.14) / 0.20;
      const curY = THREE.MathUtils.lerp(dr.yStart, dr.yEnd, ft * ft);
      dr.mesh.visible = true;
      dr.mesh.position.set(dr.x, curY, dr.z);
      dr.mesh.scale.set(0.85, 1.35, 0.85);
      dr.ringMat.opacity = 0;
    } else if (t < 0.62 && dr.yEnd > -1.0) {
      // Expanding crisp white splash ripple ring on water/ground!
      dr.mesh.visible = false;
      const rt = (t - 0.34) / 0.28;
      dr.ring.scale.setScalar(0.8 + rt * 5.2);
      dr.ringMat.opacity = (1.0 - rt) * 0.72;
    } else {
      dr.mesh.visible = false;
      dr.ringMat.opacity = 0;
    }
  }

  // 7. Traffic Light Residual Power Flicker (红绿灯极偶然地闪烁一次)
  if (trafficLightFlicker) {
    const tf = trafficLightFlicker;
    if (elapsed >= tf.nextTrigger) {
      const dt = elapsed - tf.nextTrigger;
      // Short realistic fragile electrical sputter lasting ~0.48s
      if (dt < 0.48) {
        const pulse =
          (dt < 0.09 ? 1.0 : 0.0) +
          (dt > 0.15 && dt < 0.22 ? 0.55 : 0.0) +
          (dt > 0.28 && dt < 0.42 ? 1.15 : 0.0);
        tf.amberMat.emissiveIntensity = pulse * 2.8;
        tf.redMat.emissiveIntensity = pulse * 0.35;
        tf.pointLight.intensity = pulse * 4.5;
      } else {
        tf.amberMat.emissiveIntensity = 0.0;
        tf.redMat.emissiveIntensity = 0.0;
        tf.pointLight.intensity = 0.0;
        tf.nextTrigger = elapsed + 13.0 + Math.random() * 9.0;
      }
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  updateDynamics(elapsed);
  controls.update(delta);
  composer.render();
}
animate();

// ============================================================================
// Responsive Resize Handler
// ============================================================================
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  outlinePass.setSize(Math.floor(w * pr), Math.floor(h * pr));
  bloomPass.resolution.set(w, h);
});

// Expose subtle debug hook for headless screenshot verification (zero visible UI)
window.__DIORAMA_READY__ = true;
window.__setCameraView__ = (pos, target) => {
  camera.position.set(pos[0], pos[1], pos[2]);
  controls.target.set(target[0], target[1], target[2]);
  controls.update();
  updateDynamics(4.62); // showcase peak golden moment including subtle dynamics
  composer.render();
};
