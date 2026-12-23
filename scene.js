import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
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
// Deterministic PRNG for Consistent Foliage & Living Micro-Detail Placement
// ============================================================================
function createRng(seed = 20261223) {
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
// Scene, Renderer, Camera & OrbitControls (Zero UI, Pure Collectible Miniature)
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
renderer.toneMappingExposure = 1.10;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9bd2e4, 0.0013);

const camera = new THREE.PerspectiveCamera(
  38,
  window.innerWidth / window.innerHeight,
  0.25,
  260
);
camera.position.set(27.5, 17.5, 28.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-0.6, 4.6, -0.5);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.65;
controls.minDistance = 7.5;
controls.maxDistance = 62.0;
controls.maxPolarAngle = Math.PI * 0.56;
controls.minPolarAngle = 0.14;
controls.update();

// ============================================================================
// Lighting Setup: Warm Golden Afternoon Sun vs Cool Teal Canopy Shade
// + Radiant Luminous Interior Sun-Bounce (秘密基地通透治愈感)
// ============================================================================
scene.add(createSkyDome());

const sunDir = sharedUniforms.uSunDir.value;
const sunLight = new THREE.DirectionalLight(0xfff1cc, 2.85);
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
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.032;
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0xc2ecfa, 0x4e826c, 1.12);
scene.add(hemiLight);

const bounceFill = new THREE.DirectionalLight(0xdaf4eb, 0.62);
bounceFill.position.set(18, 10, 22);
scene.add(bounceFill);

const interiorLight1F = new THREE.PointLight(0xffebb0, 12.2, 17.0, 1.32);
interiorLight1F.position.set(-2.2, 2.55, -2.8);
scene.add(interiorLight1F);

const interiorAquaBounce = new THREE.PointLight(0x9cf5e2, 5.4, 12.0, 1.42);
interiorAquaBounce.position.set(-0.6, 1.05, -0.6);
scene.add(interiorAquaBounce);

const interiorLight2F = new THREE.PointLight(0xfff0c0, 7.8, 13.5, 1.38);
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
  0.22,
  0.46,
  0.97
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ============================================================================
// Blender Semantic Material -> Three.js 三渲二 Anime Cel Material Mapping
// All solid GLB meshes preserve Blender's baked BVH crevice AO via vertexColors!
// ============================================================================
const tex = createProceduralTextures();

const trafficAmberMat = new THREE.MeshStandardMaterial({
  color: 0x5c4222,
  emissive: new THREE.Color(0xff9a28),
  emissiveIntensity: 0.0,
  roughness: 0.38,
});
const trafficRedMat = new THREE.MeshStandardMaterial({
  color: 0x562424,
  emissive: new THREE.Color(0xff3b28),
  emissiveIntensity: 0.0,
  roughness: 0.38,
});

const BLENDER_MAT_MAP = {
  MAT_Concrete: createCelMaterial({ color: 0xeeeae0, map: tex.concreteExterior, vertexColors: true, mossBaseY: 0.24, mossHeight: 1.45, dappleIntensity: 0.46, rimStrength: 0.22 }),
  MAT_ConcreteGraffiti: createCelMaterial({ color: 0xf0ece2, map: tex.concreteGraffiti, vertexColors: true, mossBaseY: 0.24, mossHeight: 1.25, dappleIntensity: 0.46, rimStrength: 0.20 }),
  MAT_ConcreteSlab: createCelMaterial({ color: 0xd6d0c2, map: tex.concreteExterior, vertexColors: true, dappleIntensity: 0.38, rimStrength: 0.16 }),
  MAT_InteriorWall: createCelMaterial({ color: 0xf8f2e4, map: tex.interiorPlaster, vertexColors: true, shadowTint: new THREE.Color(0x52827c), shadowTintStrength: 0.22, dappleIntensity: 0.38, rimStrength: 0.16 }),
  MAT_InteriorTile: createCelMaterial({ color: 0xf5f0e4, map: tex.interiorTile, vertexColors: true, dappleIntensity: 0.50, rimStrength: 0.12 }),
  MAT_Asphalt: createCelMaterial({ color: 0x94a0a6, map: tex.asphaltRoad, vertexColors: true, shadowTint: new THREE.Color(0x286272), shadowTintStrength: 0.36, dappleIntensity: 0.68, rimStrength: 0.12 }),
  MAT_Sidewalk: createCelMaterial({ color: 0xe4e1d4, map: tex.sidewalkTile, vertexColors: true, dappleIntensity: 0.52, rimStrength: 0.14 }),
  MAT_Cutaway: createCelMaterial({ color: 0xe0d6c8, map: tex.cutawayStrata, vertexColors: true, dappled: false, shadowTint: new THREE.Color(0x3a4c56), shadowTintStrength: 0.30, rimStrength: 0.14 }),
  MAT_Plinth: createCelMaterial({ color: 0x363e42, vertexColors: true, dappled: false, rimStrength: 0.18 }),
  MAT_Soil: createCelMaterial({ color: 0x826046, vertexColors: true, dappleIntensity: 0.36, rimStrength: 0.10 }),
  MAT_Rust: createCelMaterial({ color: 0xaa503a, vertexColors: true, shadowTint: new THREE.Color(0x4b2f38), dappleIntensity: 0.30, rimStrength: 0.24 }),
  MAT_RustDark: createCelMaterial({ color: 0x723e32, vertexColors: true, dappleIntensity: 0.24, rimStrength: 0.20 }),
  MAT_Steel: createCelMaterial({ color: 0x7e8c90, vertexColors: true, dappleIntensity: 0.32, rimStrength: 0.24 }),
  MAT_DarkMetal: createCelMaterial({ color: 0x3e4a4e, vertexColors: true, dappleIntensity: 0.22, rimStrength: 0.22 }),
  MAT_Wood: createCelMaterial({ color: 0xae8156, vertexColors: true, dappleIntensity: 0.34, rimStrength: 0.18 }),
  MAT_WoodDark: createCelMaterial({ color: 0x62422e, vertexColors: true, dappleIntensity: 0.26, rimStrength: 0.22 }),
  MAT_PianoWood: createCelMaterial({ color: 0x482e26, vertexColors: true, shadowTint: new THREE.Color(0x283546), dappleIntensity: 0.26, rimStrength: 0.34 }),
  MAT_SofaCloth: createCelMaterial({ color: 0xc8965a, vertexColors: true, mossBaseY: 0.28, mossHeight: 0.65, dappleIntensity: 0.34, rimStrength: 0.22 }),
  MAT_CreamPaint: createCelMaterial({ color: 0xf2ead6, vertexColors: true, dappleIntensity: 0.36, rimStrength: 0.18 }),
  MAT_CarBody: createCelMaterial({ color: 0x6caaa6, vertexColors: true, mossBaseY: -0.25, mossHeight: 0.95, dappleIntensity: 0.44, rimStrength: 0.30 }),
  MAT_CarRoof: createCelMaterial({ color: 0xf0e9d6, vertexColors: true, dappleIntensity: 0.42, rimStrength: 0.24 }),
  MAT_Rubber: createCelMaterial({ color: 0x383e42, vertexColors: true, dappleIntensity: 0.24, rimStrength: 0.16 }),
  MAT_Moss: createCelMaterial({ color: 0x76c25a, map: tex.mossVelvet, vertexColors: true, shadowTint: new THREE.Color(0x21645a), warmTint: new THREE.Color(0xfff09a), warmStrength: 0.24, dappleIntensity: 0.48, rimStrength: 0.24 }),
  MAT_MossBright: createCelMaterial({ color: 0x94d85e, map: tex.mossVelvet, vertexColors: true, shadowTint: new THREE.Color(0x2c785c), dappleIntensity: 0.46, rimStrength: 0.28 }),
  MAT_Bark: createCelMaterial({ color: 0x8e7c68, map: tex.barkBanyan, vertexColors: true, shadowTint: new THREE.Color(0x2d585a), dappleIntensity: 0.36, rimStrength: 0.24 }),
  MAT_AerialRoot: createCelMaterial({ color: 0x8a725a, vertexColors: true, dappleIntensity: 0.28, rimStrength: 0.22, swayAmp: 0.045, swayFreq: 1.35 }),
  MAT_GlassBroken: new THREE.MeshPhysicalMaterial({ color: 0xc2eff2, transparent: true, opacity: 0.44, roughness: 0.12, metalness: 0.05, side: THREE.DoubleSide }),
  MAT_RoadStripe: createCelMaterial({ color: 0xebe6d0, vertexColors: true, dappleIntensity: 0.54, rimStrength: 0.08 }),
  MAT_HazardYellow: createCelMaterial({ color: 0xefbf44, vertexColors: true, dappleIntensity: 0.38, rimStrength: 0.22 }),
  MAT_Pebble: createCelMaterial({ color: 0xbcbdae, vertexColors: true, dappleIntensity: 0.44, rimStrength: 0.20 }),
  MAT_PebbleDark: createCelMaterial({ color: 0x7e9082, vertexColors: true, dappleIntensity: 0.44, rimStrength: 0.18 }),
  MAT_PebbleWarm: createCelMaterial({ color: 0xd4c8b0, vertexColors: true, dappleIntensity: 0.44, rimStrength: 0.20 }),
  MAT_Brick: createCelMaterial({ color: 0xba785e, vertexColors: true, mossBaseY: 0.24, mossHeight: 0.55, dappleIntensity: 0.42, rimStrength: 0.20 }),
  MAT_Brass: createCelMaterial({ color: 0xd0a250, vertexColors: true, dappled: false, rimStrength: 0.38 }),
  MAT_BulbGlow: createCelMaterial({ color: 0xfff8de, emissive: 0xffe4a0, emissiveIntensity: 0.24, dappled: false }),
  MAT_AwningGreen: createCelMaterial({ color: 0x3b846e, vertexColors: true, side: THREE.DoubleSide, dappleIntensity: 0.44 }),
  MAT_KioskGreen: createCelMaterial({ color: 0x3d7a6e, vertexColors: true, mossBaseY: 0.24, mossHeight: 1.2, dappleIntensity: 0.38 }),
  MAT_VendingFront: createCelMaterial({ color: 0xf8f3e8, map: tex.vendingFront, dappleIntensity: 0.34, rimStrength: 0.18 }),
  MAT_BillboardAd: createCelMaterial({ color: 0xf6f2e8, map: tex.billboardAd, dappleIntensity: 0.42, rimStrength: 0.16 }),
  MAT_BusStopSign: createCelMaterial({ color: 0xf8f4ea, map: tex.busStopSign, dappleIntensity: 0.34, rimStrength: 0.18 }),
  MAT_KioskSign: createCelMaterial({ color: 0xf5f0e6, map: tex.kioskSign, dappleIntensity: 0.34, rimStrength: 0.18 }),
  MAT_ClockFace: createCelMaterial({ color: 0xffffff, map: tex.clockFace, dappled: false, rimStrength: 0.10 }),
  MAT_Painting: createCelMaterial({ color: 0xffffff, map: tex.painting, dappled: false, rimStrength: 0.10 }),
  MAT_FernLeaf: createFoliageMaterial({ color: 0x62c456, sunColor: new THREE.Color(0xd2f466), shadowColor: new THREE.Color(0x226854), backlitColor: new THREE.Color(0xf5f584), swayAmp: 0.045, swayFreq: 2.1 }),
  MAT_PetalCream: createCelMaterial({ color: 0xfff5c2, dappled: false, rimStrength: 0.35, side: THREE.DoubleSide }),
  MAT_PetalYellow: createCelMaterial({ color: 0xffd54f, dappled: false, rimStrength: 0.35, side: THREE.DoubleSide }),
  MAT_PetalPink: createCelMaterial({ color: 0xffa6b8, dappled: false, rimStrength: 0.35, side: THREE.DoubleSide }),
  MAT_PetalWhite: createCelMaterial({ color: 0xffffff, dappled: false, rimStrength: 0.35, side: THREE.DoubleSide }),
  MAT_PropRed: createCelMaterial({ color: 0xe25c4c, vertexColors: true }),
  MAT_PropBlue: createCelMaterial({ color: 0x4ca6cc, vertexColors: true }),
  MAT_PropGreen: createCelMaterial({ color: 0x62b868, vertexColors: true }),
  MAT_PropYellow: createCelMaterial({ color: 0xebbf46, vertexColors: true }),
  MAT_Paper: createCelMaterial({ color: 0xfbf6e4, side: THREE.DoubleSide, dappleIntensity: 0.40 }),
  MAT_NeonDead: createCelMaterial({ color: 0xb0bebc, vertexColors: true, dappled: false, rimStrength: 0.38 }),
  MAT_TrafficGreenOff: createCelMaterial({ color: 0x29443e, dappled: false }),
  MAT_TrafficAmber: trafficAmberMat,
  MAT_TrafficRed: trafficRedMat,
  MAT_PondBed: createCelMaterial({ color: 0x8ea688, vertexColors: true, dappleIntensity: 0.52 }),
  MAT_Wire: createCelMaterial({ color: 0x2b3438, dappled: false, rimStrength: 0.15 }),
};

// Backlit Translucent Foliage Materials for Instanced Canopy, Climbing Ivy & Bougainvillea
const FOLIAGE_MATS = {
  canopyCore: createFoliageMaterial({
    color: 0x4eb857,
    sunColor: new THREE.Color(0xcff25a),
    shadowColor: new THREE.Color(0x1b625c),
    backlitColor: new THREE.Color(0xf8ef7c),
    swayAmp: 0.10,
    swayFreq: 1.45,
  }),
  canopyCards: createFoliageMaterial({
    color: 0x5cc459,
    sunColor: new THREE.Color(0xdcf664),
    shadowColor: new THREE.Color(0x1f685e),
    backlitColor: new THREE.Color(0xfff48a),
    map: tex.leafCluster,
    alphaTest: 0.42,
    swayAmp: 0.15,
    swayFreq: 1.75,
  }),
  ivyCards: createFoliageMaterial({
    color: 0x4db558,
    sunColor: new THREE.Color(0xbce85a),
    shadowColor: new THREE.Color(0x1e6056),
    backlitColor: new THREE.Color(0xeef27a),
    map: tex.leafCluster,
    alphaTest: 0.44,
    swayAmp: 0.062,
    swayFreq: 1.95,
  }),
  bougainvillea: createFoliageMaterial({
    color: 0xffffff,
    sunColor: new THREE.Color(0xff9eb6),
    shadowColor: new THREE.Color(0x88244f),
    backlitColor: new THREE.Color(0xffcad6),
    map: tex.bougainvillea,
    alphaTest: 0.42,
    swayAmp: 0.078,
    swayFreq: 2.0,
  }),
};

// ============================================================================
// Living Dynamic Systems Registries
// ============================================================================
const diorama = new THREE.Group();
scene.add(diorama);

const animatedCloths = [];
const animatedFish = [];
const animatedButterflies = [];
const animatedDragonflies = [];
const animatedDroplets = [];
const animatedBirds = [];
let trafficLightFlicker = null;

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

// ============================================================================
// Build Lush Backlit Swaying Foliage Over Blender's Exact Sculpted Branch Anchors
// ============================================================================
function buildFoliageFromAnchors(anchors) {
  const canopyCards = [];
  const ivyCards = [];
  const bougCards = [];

  const pushCard = (list, pos, rot, scale) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
    m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(scale, scale, scale));
    list.push(m);
  };

  // 1. Banyan Canopy: Soft Tucked Inner Shadow Core + ~2,100 Crisp Backlit Leaf-Cluster Cards!
  const puffs = anchors.canopy_puffs || [];
  if (puffs.length > 0) {
    const puffGeo = new THREE.SphereGeometry(1, 16, 12);
    const pPos = puffGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i), vy = pPos.getY(i), vz = pPos.getZ(i);
      const lump = 1.0 + Math.sin(vx * 3.4 + vz * 2.7) * 0.10 + Math.cos(vy * 3.8 + vx * 2.1) * 0.08;
      pPos.setXYZ(i, vx * lump, (vy < 0 ? vy * 0.52 : vy * 0.70) * lump, vz * lump);
    }
    puffGeo.computeVertexNormals();

    const puffInst = new THREE.InstancedMesh(puffGeo, FOLIAGE_MATS.canopyCore, puffs.length);
    puffInst.castShadow = true;
    puffInst.receiveShadow = true;
    puffInst.userData.noOutline = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < puffs.length; i++) {
      const pf = puffs[i];
      const r = pf.radius;
      dummy.position.set(pf.center[0], pf.center[1], pf.center[2]);
      dummy.rotation.set(rand(-0.18, 0.18), rand(0, Math.PI * 2), rand(-0.18, 0.18));
      dummy.scale.set(r * rand(0.58, 0.70), r * rand(0.46, 0.60), r * rand(0.58, 0.70));
      dummy.updateMatrix();
      puffInst.setMatrixAt(i, dummy.matrix);

      // 34 dense overlapping backlit leaf-cluster cards completely enveloping every sculpted branch tip!
      for (let c = 0; c < 34; c++) {
        const theta = rand(0, Math.PI * 2);
        const phi = rand(0.06, Math.PI * 0.88);
        const rad = r * rand(0.62, 1.15);
        pushCard(
          canopyCards,
          [
            pf.center[0] + Math.sin(phi) * Math.cos(theta) * rad,
            pf.center[1] + Math.cos(phi) * rad * 0.62,
            pf.center[2] + Math.sin(phi) * Math.sin(theta) * rad,
          ],
          [rand(-1.05, 1.05), rand(0, Math.PI * 2), rand(-0.75, 0.75)],
          rand(1.42, 2.48)
        );
      }
    }
    puffInst.instanceMatrix.needsUpdate = true;
    diorama.add(puffInst);
  }

  // 2. Wall-Climbing Boston Ivy (爬山虎) & Vibrant Bougainvillea (三角梅)
  for (const wv of anchors.wall_vines || []) {
    const [x0, y0, z0] = wv.p0;
    const [x1, y1, z1] = wv.p1;
    for (let i = 0; i < wv.count; i++) {
      const t1 = rng(), t2 = rng();
      const px = THREE.MathUtils.lerp(x0, x1, t1) + rand(-0.18, 0.18);
      const py = THREE.MathUtils.lerp(y0, y1, t2) + rand(-0.18, 0.18);
      const pz = THREE.MathUtils.lerp(z0, z1, t1) + rand(-0.18, 0.18);
      let rot;
      if (wv.normal === '+Z') rot = [rand(-0.28, 0.28), rand(-0.35, 0.35), rand(0, Math.PI * 2)];
      else if (wv.normal === '+X') rot = [rand(-0.28, 0.28), Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
      else if (wv.normal === '-Z') rot = [rand(-0.28, 0.28), Math.PI + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
      else if (wv.normal === '-X') rot = [rand(-0.28, 0.28), -Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2)];
      else rot = [-Math.PI * 0.5 + rand(-0.35, 0.35), rand(0, Math.PI * 2), rand(-0.3, 0.3)];

      pushCard(ivyCards, [px, py, pz], rot, rand(0.68, 1.32));
      if (wv.boug && rng() < 0.38) {
        const off = wv.normal === '+Z' ? [0, 0, 0.08] : wv.normal === '+X' ? [0.08, 0, 0] : [0, 0.08, 0];
        pushCard(bougCards, [px + off[0], py + off[1], pz + off[2]], rot, rand(0.64, 1.18));
      }
    }
  }

  // 3. Utility-Wire & Overpass Hanging Vine Leaves
  for (const wv of anchors.wire_vines || []) {
    const pts = wv.points.map((p) => new THREE.Vector3(...p));
    if (pts.length < 2) continue;
    const curve = new THREE.CatmullRomCurve3(pts);
    for (let k = 0; k < wv.count; k++) {
      const t = 0.08 + (k / Math.max(1, wv.count - 1)) * 0.84;
      const pt = curve.getPointAt(t);
      pushCard(ivyCards, [pt.x, pt.y - 0.14, pt.z], [rand(-0.5, 0.5), rand(0, 6), rand(-0.4, 0.4)], rand(0.46, 0.80));
    }
  }

  // 4. Cutaway Base Hanging Vine Garlands
  for (const cv of anchors.cutaway_vines || []) {
    pushCard(ivyCards, cv.pos, [rand(-0.3, 0.3), cv.rotY + rand(-0.4, 0.4), rand(0, 6)], cv.scale);
  }

  // 5. Lush Painterly Miniature Shrubs (Car Roof, Flowerbed, Kiosk Roof, Overpass!)
  for (const sh of anchors.shrub_spots || []) {
    const [sx, sy, sz] = sh.pos;
    const sc = sh.scale;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rand(-0.3, 0.3);
      const r = sc * rand(0.14, 0.56);
      const ly = sc * rand(0.12, 0.68);
      pushCard(
        ivyCards,
        [sx + Math.cos(a) * r, sy + ly, sz + Math.sin(a) * r],
        [rand(-0.7, 0.7), rand(0, Math.PI * 2), rand(-0.5, 0.5)],
        sc * rand(0.85, 1.32)
      );
    }
  }

  // Batch all foliage cards into 3 fast GPU InstancedMeshes!
  const cardGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const mountInst = (list, mat, cast) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(cardGeo, mat, list.length);
    for (let i = 0; i < list.length; i++) inst.setMatrixAt(i, list[i]);
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = cast;
    inst.receiveShadow = true;
    inst.userData.noOutline = true;
    diorama.add(inst);
  };
  mountInst(canopyCards, FOLIAGE_MATS.canopyCards, true);
  mountInst(ivyCards, FOLIAGE_MATS.ivyCards, false);
  mountInst(bougCards, FOLIAGE_MATS.bougainvillea, false);
}

// ============================================================================
// Build Real-Time Animated Water, Caustics, Curtains, God-Rays, Wildlife & Mist
// ============================================================================
function buildDynamicAtmosphereAndLife(anchors) {
  const g = new THREE.Group();
  diorama.add(g);

  // 1. Clipped Indoor 1F Flooded Shallow Pond (strictly inside walls!)
  const inWaterShape = new THREE.Shape();
  inWaterShape.moveTo(-3.9, 1.9);
  inWaterShape.quadraticCurveTo(-2.6, 3.85, -0.5, 3.65);
  inWaterShape.quadraticCurveTo(1.48, 3.40, 1.48, 1.25);
  inWaterShape.lineTo(1.48, -1.46);
  inWaterShape.lineTo(-2.25, -1.46);
  inWaterShape.quadraticCurveTo(-3.85, -1.15, -3.9, 1.9);
  const indoorWaterGeo = new THREE.ShapeGeometry(inWaterShape, 18);
  indoorWaterGeo.rotateX(-Math.PI / 2);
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
  addMesh(g, indoorWaterGeo, indoorWaterMat, [0, 0.35, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });

  // 2. Animated Shimmering Water Caustics Reflected onto 1F Ceiling & North Wall!
  const causticsMat = createCausticsMaterial();
  addMesh(g, new THREE.PlaneGeometry(8.8, 5.4), causticsMat, [-4.2, 3.37, -6.6], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });
  addMesh(g, new THREE.PlaneGeometry(7.2, 2.4), causticsMat, [-1.8, 1.95, -9.32], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });

  // 3. Winding Spring Stream & Crystal-Clear Recessed Street Corner Pond
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.95, 0.03, 4.65),
    new THREE.Vector3(2.75, 0.03, 5.55),
    new THREE.Vector3(2.30, 0.025, 6.45),
    new THREE.Vector3(1.95, 0.015, 7.35),
  ]);
  const sSegs = 22, sPos = [], sUv = [], sIdx = [];
  for (let i = 0; i <= sSegs; i++) {
    const t = i / sSegs;
    const pt = streamCurve.getPointAt(t);
    const tang = streamCurve.getTangentAt(t);
    const perp = new THREE.Vector3(-tang.z, 0, tang.x).normalize();
    const hw = THREE.MathUtils.lerp(0.28, 0.62, t);
    sPos.push(pt.x - perp.x * hw, pt.y, pt.z - perp.z * hw, pt.x + perp.x * hw, pt.y, pt.z + perp.z * hw);
    sUv.push(0.2, t, 0.8, t);
    if (i < sSegs) { const a = i * 2; sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  streamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
  streamGeo.setIndex(sIdx);
  streamGeo.computeVertexNormals();
  addMesh(g, streamGeo, createWaterMaterial({
    shallowColor: new THREE.Color(0x6eece0),
    deepColor: new THREE.Color(0x249ca0),
    skyColor: new THREE.Color(0xbceef8),
    opacity: 0.62,
    flowDir: new THREE.Vector2(-0.18, 0.42),
    rippleCenter1: new THREE.Vector2(2.65, 5.4),
    rippleCenter2: new THREE.Vector2(2.15, 6.7),
  }), [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });

  const pondWaterGeo = new THREE.CircleGeometry(2.58, 36);
  pondWaterGeo.rotateX(-Math.PI / 2);
  addMesh(g, pondWaterGeo, createWaterMaterial({
    shallowColor: new THREE.Color(0x52e0cb),
    deepColor: new THREE.Color(0x16808a),
    skyColor: new THREE.Color(0x9ce2f2),
    opacity: 0.44,
    flowDir: new THREE.Vector2(0.06, 0.16),
    rippleCenter1: new THREE.Vector2(1.4, 8.7),
    rippleCenter2: new THREE.Vector2(2.4, 9.2),
  }), [1.6, -0.04, 8.8], [0, 0, 0], [1.0, 1, 0.82], { cast: false, receive: false, noOutline: true });

  // 4. Fluttering Tattered Curtains & Overpass Cloth Ribbon (破布与残破窗帘随风飘动)
  const curtainMat = createCelMaterial({ color: 0xf7f1e0, transparent: true, opacity: 0.86, side: THREE.DoubleSide, dappleIntensity: 0.30, rimStrength: 0.28 });
  const addCloth = (pos, rotY, w, h, phase, mat = curtainMat, amp = 0.26) => {
    const geo = new THREE.PlaneGeometry(w, h, 6, 12);
    geo.translate(0, -h * 0.5, 0);
    const mesh = addMesh(g, geo, mat, pos, [0, rotY, 0], [1, 1, 1], { cast: true, noOutline: true });
    animatedCloths.push({ mesh, basePositions: geo.attributes.position.array.slice(), height: h, phase, amp });
  };
  addCloth([-1.95, 3.20, 1.65], 0.05, 0.78, 1.85, 0.0);
  addCloth([1.62, 3.20, -4.65], Math.PI / 2, 0.86, 1.95, 1.8);
  addCloth([1.62, 6.02, -6.95], Math.PI / 2, 0.82, 1.75, 3.4);
  addCloth([-6.4, 6.05, 1.66], 0.08, 0.88, 1.65, 4.9);
  addCloth([-5.6, 5.88, 8.66], 0.25, 0.32, 1.25, 2.6, createCelMaterial({ color: 0xe6846a, side: THREE.DoubleSide, dappleIntensity: 0.32 }), 0.34);

  // 5. Dual-Core Volumetric Golden Tyndall God-Rays (清晰的丁达尔光柱)
  const rayQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir.clone().normalize());
  const rays = [
    { target: [-2.1, 0.4, -7.8], len: 13.5, rTop: 0.72, rBot: 1.95, op: 0.36, dual: true },
    { target: [-1.2, 0.4, -1.6], len: 14.5, rTop: 0.92, rBot: 2.35, op: 0.40, dual: true },
    { target: [0.3, 0.5, -4.6], len: 13.8, rTop: 0.68, rBot: 1.75, op: 0.32, dual: true },
    { target: [-5.6, 0.5, -1.2], len: 13.0, rTop: 0.62, rBot: 1.55, op: 0.26, dual: false },
    { target: [1.8, 0.0, 8.4], len: 15.5, rTop: 0.82, rBot: 2.15, op: 0.28, dual: true },
    { target: [8.2, 1.2, 1.0], len: 14.2, rTop: 0.74, rBot: 1.95, op: 0.24, dual: false },
    { target: [-3.2, 0.8, 2.8], len: 14.0, rTop: 0.62, rBot: 1.60, op: 0.22, dual: false },
  ];
  for (const r of rays) {
    const center = new THREE.Vector3(...r.target).addScaledVector(sunDir, r.len * 0.48);
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(r.rTop, r.rBot, r.len, 16, 1, true), createGodRayMaterial(r.op, 0xffdf78));
    outer.position.copy(center); outer.quaternion.copy(rayQuat); outer.userData.noOutline = true; outer.renderOrder = 20;
    g.add(outer);
    if (r.dual) {
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(r.rTop * 0.42, r.rBot * 0.46, r.len, 14, 1, true), createGodRayMaterial(r.op * 0.95, 0xfff0aa));
      inner.position.copy(center); inner.quaternion.copy(rayQuat); inner.userData.noOutline = true; inner.renderOrder = 21;
      g.add(inner);
    }
  }

  // 6. Floating Golden Dust Motes & Delicate Dandelion Fluff (尘埃与蒲公英绒毛)
  const dustCount = 280;
  const dustPos = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount * 3);
  const dustSize = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const inInt = i < 160;
    dustPos[i * 3 + 0] = inInt ? rand(-8.2, 2.2) : rand(-10.5, 10.5);
    dustPos[i * 3 + 1] = inInt ? rand(0.6, 8.8) : rand(0.5, 12.2);
    dustPos[i * 3 + 2] = inInt ? rand(-8.2, 2.2) : rand(-10.5, 10.5);
    dustPhase[i * 3 + 0] = rand(0, Math.PI * 2);
    dustPhase[i * 3 + 1] = rand(0.4, 1.3);
    dustPhase[i * 3 + 2] = i < 34 ? 1.0 : 0.0;
    dustSize[i] = i < 34 ? rand(9.0, 15.0) : rand(3.5, 7.5);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
  const dustPoints = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: sharedUniforms.uTime, uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uPixelRatio;
      attribute vec3 aPhase; attribute float aSize;
      varying float vIsFluff; varying float vTwinkle;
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
      varying float vIsFluff; varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = exp(-d * d * (vIsFluff > 0.5 ? 16.0 : 24.0));
        float rays = vIsFluff > 0.5 ? (0.35 * exp(-abs(uv.x) * 18.0) + 0.35 * exp(-abs(uv.y) * 18.0)) * (1.0 - d * 2.0) : 0.0;
        vec3 col = mix(vec3(1.0, 0.92, 0.62), vec3(1.0, 0.99, 0.92), vIsFluff);
        float alpha = clamp((core + rays) * vTwinkle * (vIsFluff > 0.5 ? 0.92 : 0.78), 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  }));
  dustPoints.userData.noOutline = true;
  dustPoints.renderOrder = 25;
  g.add(dustPoints);

  // 7. Swimming Vivid Koi / Medaka Little Fish (几尾小鱼游动)
  const fishColors = [0xff5524, 0xffae24, 0xfff4e0, 0xf2382c, 0xff7e2e];
  for (let i = 0; i < 5; i++) {
    const fg = new THREE.Group();
    const fMat = createCelMaterial({ color: fishColors[i], emissive: fishColors[i], emissiveIntensity: 0.22, dappled: false, rimStrength: 0.35 });
    const body = addMesh(fg, new THREE.ConeGeometry(0.092, 0.38, 8), fMat, [0, 0, 0], [Math.PI / 2, 0, 0], [0.80, 1, 1.15], { cast: false });
    const tail = addMesh(fg, new THREE.PlaneGeometry(0.16, 0.14), fMat, [0, 0, -0.23], [0, Math.PI / 2, 0], [1, 1, 1], { cast: false, noOutline: true });
    g.add(fg);
    animatedFish.push({
      group: fg, body, tail,
      cx: 1.6 + rand(-0.42, 0.42), cz: 8.8 + rand(-0.32, 0.32),
      y: -0.10 - rand(0.01, 0.05),
      rx: rand(0.65, 1.32), rz: rand(0.45, 0.92),
      speed: rand(0.45, 0.85) * (i % 2 === 0 ? 1 : -1), phase: rand(0, Math.PI * 2),
    });
  }

  // 8. Butterflies & Turquoise Dragonflies (蝴蝶与蜻蜓)
  const bfColors = [0xfff288, 0xa8e4ff, 0xffe6a6, 0xffc6d6, 0xfff8c8, 0xb8f0e4];
  const wingGeo = new THREE.CircleGeometry(0.11, 6);
  wingGeo.translate(0.09, 0, 0);
  const bfCenters = [[-8.5, 1.55, 2.8], [8.3, 2.35, 1.0], [1.4, 1.15, 8.2], [-3.1, 1.65, 2.9], [-0.4, 1.45, 1.2], [3.6, 1.85, -5.8]];
  for (let i = 0; i < 6; i++) {
    const bf = new THREE.Group();
    const wMat = createCelMaterial({ color: bfColors[i], side: THREE.DoubleSide, dappled: false, rimStrength: 0.3 });
    const leftW = addMesh(bf, wingGeo, wMat, [0, 0, 0], [0, Math.PI, 0], [1, 1.15, 1], { cast: false, noOutline: true });
    const rightW = addMesh(bf, wingGeo, wMat, [0, 0, 0], [0, 0, 0], [1, 1.15, 1], { cast: false, noOutline: true });
    g.add(bf);
    animatedButterflies.push({ group: bf, leftW, rightW, center: new THREE.Vector3(...bfCenters[i]), rad: rand(0.65, 1.35), speed: rand(0.75, 1.25), phase: rand(0, Math.PI * 2), flapSpeed: rand(12, 17) });
  }

  const dfBodyMat = createCelMaterial({ color: 0x3ad6cb, dappled: false, rimStrength: 0.35 });
  const dfWingMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
  const dfWingGeo = new THREE.PlaneGeometry(0.32, 0.065);
  for (let i = 0; i < 3; i++) {
    const df = new THREE.Group();
    addMesh(df, new THREE.CylinderGeometry(0.014, 0.010, 0.32, 5), dfBodyMat, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const w1 = addMesh(df, dfWingGeo, dfWingMat, [0, 0.015, 0.04], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const w2 = addMesh(df, dfWingGeo, dfWingMat, [0, 0.015, -0.02], [-Math.PI / 2, 0, 0], [0.85, 0.85, 1], { cast: false, noOutline: true });
    g.add(df);
    animatedDragonflies.push({ group: df, w1, w2, center: new THREE.Vector3(1.8 + rand(-0.8, 0.8), 0.72 + rand(0.1, 0.45), 8.2 + rand(-1.4, 1.2)), phase: rand(0, Math.PI * 2), speed: rand(0.6, 1.1) });
  }

  // 9. Small Birds Swooping & Perching on Blender's Exact Utility Wire (偶有小鸟掠过并停在电线上)
  const createBird = (bodyColor, bellyColor) => {
    const bg = new THREE.Group();
    const bMat = createCelMaterial({ color: bodyColor, dappled: false, rimStrength: 0.28 });
    const belMat = createCelMaterial({ color: bellyColor, dappled: false });
    addMesh(bg, new THREE.SphereGeometry(0.11, 8, 8), bMat, [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1.35], { cast: false });
    addMesh(bg, new THREE.SphereGeometry(0.085, 8, 8), belMat, [0, -0.02, 0.02], [0, 0, 0], [0.8, 0.75, 1.1], { cast: false });
    const head = new THREE.Group();
    head.position.set(0, 0.075, 0.13);
    addMesh(head, new THREE.SphereGeometry(0.072, 8, 8), bMat, [0, 0, 0], [0, 0, 0], [1, 1, 1], { cast: false });
    addMesh(head, new THREE.ConeGeometry(0.024, 0.08, 5), BLENDER_MAT_MAP.MAT_HazardYellow, [0, -0.005, 0.085], [Math.PI / 2, 0, 0], [1, 1, 1], { cast: false });
    bg.add(head);
    addMesh(bg, new THREE.PlaneGeometry(0.08, 0.18), bMat, [0, 0.02, -0.18], [-Math.PI * 0.42, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const bwGeoR = new THREE.PlaneGeometry(0.24, 0.11); bwGeoR.translate(0.12, 0, 0);
    const bwGeoL = new THREE.PlaneGeometry(0.24, 0.11); bwGeoL.translate(-0.12, 0, 0);
    const wingR = addMesh(bg, bwGeoR, bMat, [0.05, 0.03, 0.02], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const wingL = addMesh(bg, bwGeoL, bMat, [-0.05, 0.03, 0.02], [-Math.PI / 2, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    g.add(bg);
    return { group: bg, head, wingL, wingR };
  };

  let perchPos = new THREE.Vector3(7.2, 5.8, -2.6);
  if (anchors.perch_wire && anchors.perch_wire.length > 2) {
    const pwCurve = new THREE.CatmullRomCurve3(anchors.perch_wire.map((p) => new THREE.Vector3(...p)));
    perchPos = pwCurve.getPointAt(0.54).add(new THREE.Vector3(0, 0.11, 0));
  }
  animatedBirds.push({ ...createBird(0x88b458, 0xf7f2d6), mode: 'perchCycle', perchPos, cycleLen: 14.0, phase: 0.0 });
  animatedBirds.push({ ...createBird(0x9a7454, 0xf2ead8), mode: 'soar', radiusX: 11.5, radiusZ: 9.8, baseY: 11.2, speed: 0.36, phase: 2.4 });

  // 10. Dripping Water Droplets & Soft Expanding Splash Ripples (叶尖与断檐滴水)
  const dropGeo = new THREE.SphereGeometry(0.042, 6, 6);
  dropGeo.scale(0.85, 1.45, 0.85);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.86 });
  const ringGeo = new THREE.RingGeometry(0.068, 0.086, 20);
  ringGeo.rotateX(-Math.PI / 2);
  const dripSources = [
    { x: -1.8, yStart: 3.42, yEnd: 0.36, z: -1.5, period: 3.4, phase: 0.2 },
    { x: -0.4, yStart: 3.42, yEnd: 0.36, z: -0.9, period: 4.2, phase: 1.9 },
    { x: 1.4, yStart: 7.4, yEnd: -0.02, z: 8.6, period: 3.8, phase: 0.9 },
    { x: 2.3, yStart: 6.8, yEnd: -0.02, z: 9.1, period: 4.8, phase: 2.7 },
    { x: -4.85, yStart: 4.55, yEnd: 0.02, z: 7.2, period: 3.9, phase: 1.3 },
    { x: 3.8, yStart: -1.45, yEnd: -3.2, z: 12.28, period: 3.2, phase: 0.5 },
  ];
  for (const ds of dripSources) {
    const drop = addMesh(g, dropGeo, dropMat, [ds.x, ds.yStart, ds.z], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xcffaff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = addMesh(g, ringGeo, ringMat, [ds.x, ds.yEnd + 0.02, ds.z], [0, 0, 0], [1, 1, 1], { cast: false, noOutline: true });
    animatedDroplets.push({ ...ds, mesh: drop, ring, ringMat });
  }

  // 11. Traffic Light Residual Power Flicker PointLight
  const sigPt = anchors.traffic_signal_pos || [5.6, 5.2, 5.4];
  const sigLight = new THREE.PointLight(0xff8e28, 0.0, 6.0, 1.8);
  sigLight.position.set(sigPt[0], sigPt[1], sigPt[2]);
  g.add(sigLight);
  trafficLightFlicker = { amberMat: trafficAmberMat, redMat: trafficRedMat, pointLight: sigLight, nextTrigger: 4.5 };

  // 12. Faint Drifting Distant Mist (远处极淡雾气缓慢流动)
  addMesh(g, new THREE.CylinderGeometry(42, 46, 13, 36, 1, true), createMistMaterial(0.085), [0, 0.2, 0], [0, 0, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });
  addMesh(g, new THREE.CylinderGeometry(28, 34, 6.5, 32, 1, true), createMistMaterial(0.07), [0, -4.0, 0], [0, 1.2, 0], [1, 1, 1], { cast: false, receive: false, noOutline: true });
}

// ============================================================================
// Load Blender-Sculpted Draco GLB Model & Upgrade Every Mesh to 三渲二 Cel Pipeline
// ============================================================================
async function loadBlenderDiorama() {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('./vendor/three/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const [gltf, anchors] = await Promise.all([
    gltfLoader.loadAsync('./assets/diorama.glb'),
    fetch('./assets/scene_anchors.json').then((r) => r.json()),
  ]);

  const modelRoot = gltf.scene;
  modelRoot.traverse((child) => {
    if (!child.isMesh) return;
    const origMat = child.material;
    const matName = origMat && origMat.name ? origMat.name : '';
    const hasVertexColors = Boolean(child.geometry && child.geometry.attributes && child.geometry.attributes.color);

    let mapped = BLENDER_MAT_MAP[matName];
    if (!mapped) {
      mapped = createCelMaterial({
        color: origMat && origMat.color ? origMat.color.getHex() : 0xdad5c8,
        vertexColors: hasVertexColors,
      });
    } else if (mapped.vertexColors && !hasVertexColors) {
      // Safety clone without vertexColors if geometry lacks COLOR_0
      mapped = mapped.clone();
      mapped.vertexColors = false;
    }

    child.material = mapped;
    const isTransparentOrNoOutline =
      (child.userData && child.userData.noOutline) ||
      matName === 'MAT_GlassBroken' ||
      matName === 'MAT_FernLeaf' ||
      matName === 'MAT_Moss' ||
      matName === 'MAT_MossBright' ||
      matName === 'MAT_Paper' ||
      matName.startsWith('MAT_Petal');

    if (isTransparentOrNoOutline) {
      child.userData.noOutline = true;
    }
    child.castShadow = matName !== 'MAT_GlassBroken' && matName !== 'MAT_RoadStripe' && matName !== 'MAT_PondBed';
    child.receiveShadow = matName !== 'MAT_GlassBroken';
  });

  diorama.add(modelRoot);
  buildFoliageFromAnchors(anchors);
  buildDynamicAtmosphereAndLife(anchors);

  dracoLoader.dispose();
  window.__DIORAMA_READY__ = true;
}

// ============================================================================
// Animation Loop (Gentle Living Micro-Dynamics)
// ============================================================================
const clock = new THREE.Clock();

function updateDynamics(elapsed) {
  sharedUniforms.uTime.value = elapsed;

  const swayPulse = Math.sin(elapsed * 0.95) * 0.65 + Math.cos(elapsed * 1.62) * 0.35;
  interiorLight1F.intensity = 12.2 + swayPulse * 1.1;

  for (const c of animatedCloths) {
    const pos = c.mesh.geometry.attributes.position;
    const base = c.basePositions;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3 + 0], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const w = Math.min(1.0, Math.abs(by) / c.height);
      const wave = Math.sin(elapsed * 2.4 + c.phase + by * 2.8 + bx * 1.5) * 0.65 + Math.sin(elapsed * 4.1 + c.phase * 1.7 + by * 4.5) * 0.35;
      pos.setXYZ(i, bx + wave * 0.08 * w, by, bz + wave * c.amp * w * w);
    }
    pos.needsUpdate = true;
    c.mesh.geometry.computeVertexNormals();
  }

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

  for (const b of animatedButterflies) {
    const t = elapsed * b.speed + b.phase;
    const bx = b.center.x + Math.cos(t) * b.rad;
    const bz = b.center.z + Math.sin(t * 1.35) * b.rad * 0.85;
    const by = b.center.y + Math.sin(t * 2.4) * 0.28;
    b.group.position.set(bx, by, bz);
    b.group.rotation.y = Math.atan2(-Math.sin(t) * b.rad, Math.cos(t * 1.35) * 1.35 * b.rad * 0.85);
    const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * 0.92;
    b.leftW.rotation.z = -flap;
    b.rightW.rotation.z = flap;
  }

  for (const d of animatedDragonflies) {
    const cycle = elapsed * d.speed + d.phase;
    const smoothT = cycle - Math.sin(cycle * 2.0) * 0.35;
    d.group.position.set(d.center.x + Math.cos(smoothT * 0.9) * 1.35, d.center.y + Math.sin(elapsed * 3.1 + d.phase) * 0.14, d.center.z + Math.sin(smoothT * 1.4) * 1.05);
    d.group.rotation.y = Math.atan2(-Math.sin(smoothT * 0.9), Math.cos(smoothT * 1.4));
    const buzz = Math.sin(elapsed * 44.0 + d.phase) * 0.36;
    d.w1.rotation.z = buzz;
    d.w2.rotation.z = -buzz;
  }

  for (const bird of animatedBirds) {
    if (bird.mode === 'perchCycle') {
      const cyc = (elapsed + bird.phase) % bird.cycleLen;
      const p = bird.perchPos;
      if (cyc < 5.5) {
        bird.group.position.copy(p);
        bird.group.position.y += Math.sin(elapsed * 1.6) * 0.018;
        bird.group.rotation.set(0, -0.65 + Math.sin(cyc * 0.8) * 0.12, 0);
        bird.head.rotation.y = Math.sin(cyc * 2.4) * 0.42;
        bird.head.rotation.z = Math.cos(cyc * 1.9) * 0.18;
        bird.wingL.rotation.z = 0.72;
        bird.wingR.rotation.z = -0.72;
      } else {
        const ft = (cyc - 5.5) / (bird.cycleLen - 5.5);
        const ang = ft * Math.PI * 2;
        const flyRad = Math.sin(ft * Math.PI) * 9.5;
        const bx = p.x + Math.sin(ang) * flyRad;
        const bz = p.z + (1.0 - Math.cos(ang)) * 5.2 * Math.sin(ft * Math.PI);
        const by = p.y + Math.sin(ft * Math.PI) * 3.8 + Math.sin(ft * Math.PI * 4) * 0.35;
        const prevT = Math.max(0, ft - 0.01);
        const prevAng = prevT * Math.PI * 2;
        const prevRad = Math.sin(prevT * Math.PI) * 9.5;
        bird.group.position.set(bx, by, bz);
        bird.group.rotation.set(0, Math.atan2(bx - (p.x + Math.sin(prevAng) * prevRad), bz - (p.z + (1.0 - Math.cos(prevAng)) * 5.2 * Math.sin(prevT * Math.PI))), Math.sin(ang) * 0.25);
        bird.head.rotation.set(0, 0, 0);
        const flap = Math.sin(elapsed * 18.0) * 0.78;
        bird.wingL.rotation.z = flap;
        bird.wingR.rotation.z = -flap;
      }
    } else {
      const a = elapsed * bird.speed + bird.phase;
      bird.group.position.set(Math.cos(a) * bird.radiusX, bird.baseY + Math.sin(a * 2.0) * 1.35, Math.sin(a) * bird.radiusZ);
      bird.group.rotation.set(0, Math.atan2(-Math.sin(a) * bird.radiusX, Math.cos(a) * bird.radiusZ), 0.22);
      const flap = Math.sin(elapsed * 14.0 + bird.phase) * 0.62;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    }
  }

  for (const dr of animatedDroplets) {
    const t = ((elapsed + dr.phase) % dr.period) / dr.period;
    if (t < 0.14) {
      const gScale = t / 0.14;
      dr.mesh.visible = true;
      dr.mesh.position.set(dr.x, dr.yStart - gScale * 0.06, dr.z);
      dr.mesh.scale.setScalar(0.35 + gScale * 0.75);
      dr.ringMat.opacity = 0;
    } else if (t < 0.34) {
      const ft = (t - 0.14) / 0.20;
      dr.mesh.visible = true;
      dr.mesh.position.set(dr.x, THREE.MathUtils.lerp(dr.yStart, dr.yEnd, ft * ft), dr.z);
      dr.mesh.scale.set(0.85, 1.35, 0.85);
      dr.ringMat.opacity = 0;
    } else if (t < 0.62 && dr.yEnd > -1.0) {
      dr.mesh.visible = false;
      const rt = (t - 0.34) / 0.28;
      dr.ring.scale.setScalar(0.8 + rt * 5.2);
      dr.ringMat.opacity = (1.0 - rt) * 0.72;
    } else {
      dr.mesh.visible = false;
      dr.ringMat.opacity = 0;
    }
  }

  if (trafficLightFlicker) {
    const tf = trafficLightFlicker;
    if (elapsed >= tf.nextTrigger) {
      const dt = elapsed - tf.nextTrigger;
      if (dt < 0.48) {
        const pulse = (dt < 0.09 ? 1.0 : 0.0) + (dt > 0.15 && dt < 0.22 ? 0.55 : 0.0) + (dt > 0.28 && dt < 0.42 ? 1.15 : 0.0);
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
  updateDynamics(clock.elapsedTime);
  controls.update(delta);
  composer.render();
}

loadBlenderDiorama().catch((err) => {
  console.error('Failed to load Blender GLB diorama:', err);
});
animate();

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

window.__setCameraView__ = (pos, target) => {
  camera.position.set(pos[0], pos[1], pos[2]);
  controls.target.set(target[0], target[1], target[2]);
  controls.update();
  updateDynamics(4.62);
  composer.render();
};
