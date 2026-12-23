import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ============================================================================
// Shared Shader Uniforms (synchronized every frame from scene.js)
// ============================================================================
export const sharedUniforms = {
  uTime: { value: 0 },
  // Sun positioned high-back-left so the banyan canopy is radiantly backlit
  // and golden shafts pour through the shattered roof straight into 1F/2F!
  uSunDir: { value: new THREE.Vector3(-0.46, 0.78, -0.42).normalize() },
  uWindStrength: { value: 1.0 },
  uDappleStrength: { value: 1.0 },
};

// ============================================================================
// Smooth-Stepped Anime Toon Gradient Texture
// ============================================================================
let _toonGradient = null;
export function getToonGradientMap() {
  if (_toonGradient) return _toonGradient;
  // 32-texel 4-band ramp with 1-texel soft anti-aliased transitions
  // Gives clean Japanese cel-shading without harsh pixel stair-stepping.
  const size = 32;
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const t = i / (size - 1);
    let v;
    if (t < 0.28) v = 86;
    else if (t < 0.34) v = 86 + ((t - 0.28) / 0.06) * (152 - 86);
    else if (t < 0.62) v = 152;
    else if (t < 0.68) v = 152 + ((t - 0.62) / 0.06) * (224 - 152);
    else if (t < 0.88) v = 224;
    else if (t < 0.93) v = 224 + ((t - 0.88) / 0.05) * (255 - 224);
    else v = 255;
    const c = Math.round(v);
    data[i * 4 + 0] = c;
    data[i * 4 + 1] = c;
    data[i * 4 + 2] = c;
    data[i * 4 + 3] = 255;
  }
  _toonGradient = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat);
  _toonGradient.minFilter = THREE.LinearFilter;
  _toonGradient.magFilter = THREE.LinearFilter;
  _toonGradient.generateMipmaps = false;
  _toonGradient.needsUpdate = true;
  return _toonGradient;
}

// ============================================================================
// GLSL Noise & Dappled Sunlight Snippets
// ============================================================================
const GLSL_HASH_NOISE = /* glsl */ `
float animeHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float animeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(animeHash(i + vec2(0.0, 0.0)), animeHash(i + vec2(1.0, 0.0)), u.x),
    mix(animeHash(i + vec2(0.0, 1.0)), animeHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float animeFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * animeNoise(p);
    p = rot * p * 2.07 + vec2(13.1, 7.4);
    a *= 0.5;
  }
  return v;
}
`;

// ============================================================================
// Custom Cel-Shading Material Factory (三渲二)
// - Warm golden highlights vs cool teal-cyan shadows
// - Crisp swaying dappled canopy sunspots projected along sun direction
// - Soft golden rim light + optional ground moss/moisture tint
// ============================================================================
export function createCelMaterial(opts = {}) {
  const {
    color = 0xffffff,
    map = null,
    bumpMap = null,
    bumpScale = 0.03,
    transparent = false,
    opacity = 1.0,
    alphaTest = 0.0,
    side = THREE.FrontSide,
    vertexColors = false,
    emissive = 0x000000,
    emissiveIntensity = 0.0,
    shadowTint = new THREE.Color(0x2d6470),
    shadowTintStrength = 0.34,
    warmTint = new THREE.Color(0xfff1cc),
    warmStrength = 0.16,
    rimColor = new THREE.Color(0xffe7a3),
    rimStrength = 0.20,
    dappled = true,
    dappleIntensity = 0.42,
    mossBaseY = -999.0,
    mossHeight = 0.0,
    mossColor = new THREE.Color(0x4f8a48),
    swayAmp = 0.0,
    swayFreq = 1.5,
  } = opts;

  const mat = new THREE.MeshToonMaterial({
    color,
    map,
    bumpMap,
    bumpScale,
    gradientMap: getToonGradientMap(),
    transparent,
    opacity,
    alphaTest,
    side,
    vertexColors,
    emissive,
    emissiveIntensity,
  });

  mat.userData.celOpts = opts;
  const cacheKey = `cel_${dappled ? 1 : 0}_${mossHeight > 0 ? 1 : 0}_${swayAmp > 0 ? 1 : 0}`;
  mat.customProgramCacheKey = () => cacheKey;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uShadowTint = { value: shadowTint };
    shader.uniforms.uShadowTintStrength = { value: shadowTintStrength };
    shader.uniforms.uWarmTint = { value: warmTint };
    shader.uniforms.uWarmStrength = { value: warmStrength };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uDappleIntensity = { value: dappled ? dappleIntensity : 0.0 };
    shader.uniforms.uMossBaseY = { value: mossBaseY };
    shader.uniforms.uMossHeight = { value: mossHeight };
    shader.uniforms.uMossColor = { value: mossColor };
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.uniforms.uSwayFreq = { value: swayFreq };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uSwayAmp;
        uniform float uSwayFreq;
        varying vec3 vAnimeWorldPos;
        varying vec3 vAnimeWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uSwayAmp > 0.0001) {
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          float ph = wp0.x * 0.45 + wp0.z * 0.38 + wp0.y * 0.25;
          float w1 = sin(uTime * uSwayFreq + ph) * 0.65 + sin(uTime * (uSwayFreq * 1.9) + ph * 1.7) * 0.35;
          transformed.x += w1 * uSwayAmp * uWindStrength;
          transformed.z += cos(uTime * (uSwayFreq * 0.85) + ph * 1.2) * uSwayAmp * 0.55 * uWindStrength;
        }`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 animeWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          animeWp = instanceMatrix * animeWp;
        #endif
        animeWp = modelMatrix * animeWp;
        vAnimeWorldPos = animeWp.xyz;
        vec3 animeWn = objectNormal;
        #ifdef USE_INSTANCING
          animeWn = mat3(instanceMatrix) * animeWn;
        #endif
        vAnimeWorldNormal = normalize(mat3(modelMatrix) * animeWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTint;
        uniform float uShadowTintStrength;
        uniform vec3 uWarmTint;
        uniform float uWarmStrength;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uDappleIntensity;
        uniform float uMossBaseY;
        uniform float uMossHeight;
        uniform vec3 uMossColor;
        varying vec3 vAnimeWorldPos;
        varying vec3 vAnimeWorldNormal;
        ${GLSL_HASH_NOISE}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uMossHeight > 0.001) {
          float mh = 1.0 - clamp((vAnimeWorldPos.y - uMossBaseY) / uMossHeight, 0.0, 1.0);
          float mn = animeFbm(vAnimeWorldPos.xz * 1.15 + vAnimeWorldPos.xy * 0.7);
          float mossMask = smoothstep(0.32, 0.72, mh * 1.15 + (mn - 0.5) * 0.65);
          diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor, mossMask * 0.68);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 aN = normalize(vAnimeWorldNormal);
        vec3 aV = normalize(cameraPosition - vAnimeWorldPos);
        float aNdotL = dot(aN, uSunDir);
        float litFactor = smoothstep(-0.08, 0.22, aNdotL);

        // Cool cyan-jade shadow shift vs warm golden sunlight tint
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float shadowRegion = clamp(1.0 - litFactor * 0.75 - smoothstep(0.18, 0.58, lum) * 0.65, 0.0, 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * (0.65 + uShadowTint * 0.95) + uShadowTint * 0.09, shadowRegion * uShadowTintStrength);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * uWarmTint, litFactor * uWarmStrength);

        // Sharp-edged animated dappled sunlight spots (斑驳光斑)
        if (uDappleIntensity > 0.001 && vAnimeWorldPos.y > -0.35 && vAnimeWorldPos.y < 10.2) {
          // Project along sun ray onto canopy plane around y=11.5
          float projT = (11.5 - vAnimeWorldPos.y) / max(uSunDir.y, 0.25);
          vec2 canopyUV = vAnimeWorldPos.xz + uSunDir.xz * projT;
          // Canopy radial envelope centered over building-street junction (-1.5, -1.0)
          float canopyDist = length((canopyUV - vec2(-1.6, -1.2)) * vec2(0.085, 0.085));
          float underCanopy = 1.0 - smoothstep(0.68, 1.12, canopyDist);

          vec2 sway1 = vec2(sin(uTime * 0.85 + canopyUV.y * 0.28) * 0.26, cos(uTime * 0.72 + canopyUV.x * 0.24) * 0.22);
          float d1 = animeNoise(canopyUV * 0.62 + sway1);
          float d2 = animeNoise(canopyUV * 1.48 - sway1 * 1.35 + vec2(4.2, 9.1));
          float pattern = d1 * 0.62 + d2 * 0.38;
          // Crisp anime sun-patch threshold
          float sunPatch = smoothstep(0.54, 0.61, pattern);
          float upwardFacing = smoothstep(-0.05, 0.45, aNdotL);

          // In canopy shade: subtle cool emerald shade + crisp bright golden sun-dapples
          float dappleShade = mix(-0.18, 0.34, sunPatch) * underCanopy * upwardFacing * uDappleIntensity;
          vec3 patchTint = dappleShade > 0.0 ? vec3(1.08, 1.00, 0.76) : vec3(0.45, 0.82, 0.80);
          gl_FragColor.rgb += gl_FragColor.rgb * patchTint * dappleShade;
        }

        // Soft golden rim light on sunlit edges
        if (uRimStrength > 0.001) {
          float fresnel = pow(1.0 - clamp(dot(aN, aV), 0.0, 1.0), 3.0);
          float sunRim = smoothstep(-0.3, 0.7, dot(aN, uSunDir) * 0.5 + 0.5);
          float backSun = pow(clamp(dot(aV, -uSunDir), 0.0, 1.0), 2.5);
          float rimAmt = fresnel * (sunRim * 0.65 + backSun * 0.85) * uRimStrength;
          gl_FragColor.rgb += uRimColor * rimAmt;
        }

        #include <dithering_fragment>`
      );
  };

  return mat;
}

// ============================================================================
// Backlit Translucent Anime Foliage Material (逆光下半透明的嫩叶)
// ============================================================================
export function createFoliageMaterial(opts = {}) {
  const {
    color = 0x52b859,
    sunColor = new THREE.Color(0xcff25e),
    shadowColor = new THREE.Color(0x1b5e57),
    backlitColor = new THREE.Color(0xf6ee76),
    map = null,
    alphaTest = 0.0,
    side = THREE.DoubleSide,
    swayAmp = 0.14,
    swayFreq = 1.65,
    vertexColors = false,
  } = opts;

  const mat = new THREE.MeshToonMaterial({
    color,
    map,
    alphaTest,
    side,
    vertexColors,
    gradientMap: getToonGradientMap(),
  });

  mat.customProgramCacheKey = () => `foliage_${alphaTest > 0 ? 1 : 0}_${vertexColors ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;
    shader.uniforms.uSunColor = { value: sunColor };
    shader.uniforms.uShadowColor = { value: shadowColor };
    shader.uniforms.uBacklitColor = { value: backlitColor };
    shader.uniforms.uSwayAmp = { value: swayAmp };
    shader.uniforms.uSwayFreq = { value: swayFreq };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uSwayAmp;
        uniform float uSwayFreq;
        varying vec3 vFolWorldPos;
        varying vec3 vFolWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 fWp0 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fWp0 = instanceMatrix * fWp0;
        #endif
        fWp0 = modelMatrix * fWp0;
        float ph = fWp0.x * 0.42 + fWp0.z * 0.36 + fWp0.y * 0.22;
        float gust = sin(uTime * uSwayFreq + ph) * 0.65 + sin(uTime * (uSwayFreq * 2.15) + ph * 1.8) * 0.35;
        float lift = cos(uTime * (uSwayFreq * 1.1) + ph * 1.3) * 0.4;
        transformed.x += gust * uSwayAmp * uWindStrength;
        transformed.y += lift * uSwayAmp * 0.35 * uWindStrength;
        transformed.z += sin(uTime * (uSwayFreq * 0.8) + ph * 1.4) * uSwayAmp * 0.65 * uWindStrength;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 fWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fWp = instanceMatrix * fWp;
        #endif
        fWp = modelMatrix * fWp;
        vFolWorldPos = fWp.xyz;
        vec3 fWn = objectNormal;
        #ifdef USE_INSTANCING
          fWn = mat3(instanceMatrix) * fWn;
        #endif
        vFolWorldNormal = normalize(mat3(modelMatrix) * fWn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uShadowColor;
        uniform vec3 uBacklitColor;
        varying vec3 vFolWorldPos;
        varying vec3 vFolWorldNormal;
        ${GLSL_HASH_NOISE}`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 fN = normalize(vFolWorldNormal);
        if (!gl_FrontFacing) fN = -fN;
        vec3 fV = normalize(cameraPosition - vFolWorldPos);

        // Anime stylized wrap lighting for lush rounded Ghibli/Shinkai canopy volume
        float ndl = dot(fN, uSunDir);
        float wrapNdl = ndl * 0.58 + 0.42;
        float heightCrown = clamp((vFolWorldPos.y - 8.5) / 6.5, 0.0, 1.0);
        float texVar = animeNoise(vFolWorldPos.xz * 0.85 + vFolWorldPos.y * 0.4);

        // Clean 3-band anime foliage cel color ramp using pure albedo + received lighting/shadow
        float albedoLum = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.08);
        float litLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float shadowFactor = clamp(litLum / albedoLum, 0.35, 1.25);

        float shadeMetric = wrapNdl * 0.65 + (shadowFactor - 0.35) * 0.42 + heightCrown * 0.16 + (texVar - 0.5) * 0.16;
        float band1 = smoothstep(0.38, 0.48, shadeMetric);
        float band2 = smoothstep(0.76, 0.86, shadeMetric);

        vec3 baseCol = diffuseColor.rgb;
        vec3 deepCol = mix(baseCol * 0.46, uShadowColor, 0.52);
        vec3 midCol  = baseCol * 0.98;
        vec3 hiCol   = mix(baseCol, uSunColor, 0.54) * 1.18;

        vec3 shaded = mix(deepCol, midCol, band1);
        shaded = mix(shaded, hiCol, band2);

        // Luminous subsurface backlit translucency when light shines through leaves
        float backTrans = pow(clamp(dot(fV, -uSunDir), 0.0, 1.0), 2.2);
        float edgeGlow = pow(1.0 - clamp(abs(dot(fN, fV)), 0.0, 1.0), 2.0);
        float sss = (backTrans * 0.58 + edgeGlow * 0.30) * (0.42 + 0.58 * heightCrown + 0.30 * max(0.0, -ndl));
        shaded += uBacklitColor * sss * 0.55;

        gl_FragColor.rgb = shaded;
        #include <dithering_fragment>`
      );
  };

  return mat;
}

// ============================================================================
// Clear Cel-Shaded Anime Water Shader (Stream, Street Pond, & Indoor Shallow Pool)
// ============================================================================
export function createWaterMaterial(opts = {}) {
  const {
    shallowColor = new THREE.Color(0x6ce3cf),
    deepColor = new THREE.Color(0x1f8e92),
    skyColor = new THREE.Color(0xdaf6ff),
    opacity = 0.74,
    flowDir = new THREE.Vector2(0.08, 0.25),
    rippleCenter1 = new THREE.Vector2(1.4, 8.5),
    rippleCenter2 = new THREE.Vector2(2.3, 7.6),
    indoor = false,
  } = opts;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uShallowColor: { value: shallowColor },
      uDeepColor: { value: deepColor },
      uSkyColor: { value: skyColor },
      uOpacity: { value: opacity },
      uFlowDir: { value: flowDir },
      uRipple1: { value: rippleCenter1 },
      uRipple2: { value: rippleCenter2 },
      uIndoor: { value: indoor ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        float wave = sin(wp.x * 2.8 + uTime * 2.1) * 0.008 + cos(wp.z * 3.1 - uTime * 1.8) * 0.008;
        pos.y += wave;
        wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform float uOpacity;
      uniform vec2 uFlowDir;
      uniform vec2 uRipple1;
      uniform vec2 uRipple2;
      uniform float uIndoor;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      ${GLSL_HASH_NOISE}

      float concentricRipple(vec2 p, vec2 center, float speed, float period, float phase) {
        float d = length(p - center);
        float t = fract(uTime * speed + phase);
        float radius = t * period;
        float ring = exp(-pow((d - radius) * 9.5, 2.0)) * (1.0 - t);
        float ring2 = exp(-pow((d - radius * 0.68) * 11.0, 2.0)) * (1.0 - t) * 0.55;
        return (ring + ring2) * smoothstep(period, 0.0, d);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        vec2 flow1 = p * 2.2 + uFlowDir * uTime * 1.4;
        vec2 flow2 = p * 3.8 - uFlowDir.yx * uTime * 1.1 + vec2(5.1, 2.7);
        float n1 = animeNoise(flow1);
        float n2 = animeNoise(flow2);
        float caust = smoothstep(0.60, 0.80, n1 * 0.55 + n2 * 0.45);

        // Expanding droplet ripples
        float rip = concentricRipple(p, uRipple1, 0.28, 2.2, 0.0)
                  + concentricRipple(p, uRipple2, 0.23, 1.9, 0.47);

        // Edge mask from UV radius (works for disc/organic pond shapes)
        float edgeDist = length((vUv - 0.5) * 2.0);
        float edgeFoam = smoothstep(0.80, 0.94, edgeDist + (n1 - 0.5) * 0.14) * (1.0 - smoothstep(0.95, 1.0, edgeDist));
        float softAlphaEdge = 1.0 - smoothstep(0.90, 1.0, edgeDist + (n2 - 0.5) * 0.08);

        // Perturbed normal for Fresnel & crisp anime water sparkles
        vec3 N = normalize(vec3((n1 - 0.5) * 0.24 + rip * 0.18, 1.0, (n2 - 0.5) * 0.24 + rip * 0.15));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);

        vec3 H = normalize(uSunDir + V);
        float specRaw = pow(max(dot(N, H), 0.0), 42.0);
        float sparkle = smoothstep(0.32, 0.45, specRaw + (n1 * n2) * 0.35);

        // Depth tinting (deeper emerald-teal in center, crystal aqua at rim)
        float depthFactor = 1.0 - smoothstep(0.0, 0.88, edgeDist);
        vec3 waterCol = mix(uShallowColor, uDeepColor, depthFactor * (uIndoor > 0.5 ? 0.35 : 0.72));
        waterCol = mix(waterCol, uSkyColor, fresnel * 0.58);
        // Subtle sunlit caustic shimmer beneath surface
        waterCol += vec3(0.45, 0.95, 0.82) * caust * (uIndoor > 0.5 ? 0.34 : 0.24);
        // Crisp white anime ripple lines & shoreline foam
        waterCol = mix(waterCol, vec3(0.96, 1.0, 0.98), clamp(rip * 0.75 + edgeFoam * 0.65, 0.0, 0.92));
        // Sparkling golden-white sun glints
        waterCol += vec3(1.0, 0.97, 0.82) * sparkle * (uIndoor > 0.5 ? 0.85 : 1.0);

        float alpha = clamp(uOpacity * softAlphaEdge + fresnel * 0.18 + edgeFoam * 0.28 + sparkle * 0.25, 0.0, 0.96);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });
}

// ============================================================================
// Interior Ceiling Shimmering Water Caustics Shader (波光反射到天花板上缓缓摇曳)
// ============================================================================
export function createCausticsMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${GLSL_HASH_NOISE}

      float causticPattern(vec2 uv, float t) {
        vec2 p1 = uv * 3.8 + vec2(t * 0.42, t * 0.28);
        vec2 p2 = uv * 4.5 - vec2(t * 0.33, -t * 0.38);
        float a = abs(animeNoise(p1) - 0.5);
        float b = abs(animeNoise(p2) - 0.5);
        float web1 = pow(1.0 - clamp(a * 3.4, 0.0, 1.0), 2.5);
        float web2 = pow(1.0 - clamp(b * 3.4, 0.0, 1.0), 2.5);
        return clamp((web1 + web2) * 0.75, 0.0, 1.0);
      }

      void main() {
        float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x)
                   * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        float c = causticPattern(vUv * 1.45, uTime);
        float shimmer = 0.78 + 0.22 * sin(uTime * 1.9 + vUv.x * 6.0);
        vec3 col = mix(vec3(0.45, 0.92, 0.85), vec3(1.0, 0.94, 0.70), c);
        gl_FragColor = vec4(col * c * edge * shimmer * 0.58, 1.0);
      }
    `,
  });
}

// ============================================================================
// Volumetric Tyndall God-Rays Shader (清晰通透的丁达尔光柱)
// ============================================================================
export function createGodRayMaterial(opacity = 0.22, colorHex = 0xffe9a6) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      ${GLSL_HASH_NOISE}

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        // Soft silky cylinder edge fade (eliminates geometric edges completely!)
        float facing = pow(abs(dot(normalize(vNormalW), V)), 1.65);
        // Smooth top & bottom taper
        float vertical = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        // Subtle animated fine sun-shaft striations
        float streak1 = animeNoise(vec2(vUv.x * 9.0 + sin(uTime * 0.35) * 0.4, vUv.y * 1.4 - uTime * 0.08));
        float streak2 = animeNoise(vec2(vUv.x * 16.0 - uTime * 0.12, vUv.y * 2.2));
        float rays = 0.65 + 0.35 * (streak1 * 0.65 + streak2 * 0.35);

        float alpha = facing * vertical * rays * uOpacity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

// ============================================================================
// Japanese Anime Afternoon Sky Dome (通透温暖的日式动画午后天空)
// ============================================================================
export function createSkyDome() {
  const geo = new THREE.SphereGeometry(145, 36, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      ${GLSL_HASH_NOISE}

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;

        // Luminous Shinkai / Ghibli afternoon sky palette
        vec3 zenith   = vec3(0.28, 0.61, 0.90);
        vec3 midSky   = vec3(0.58, 0.84, 0.95);
        vec3 horizon  = vec3(0.97, 0.93, 0.80);
        vec3 lowerBg  = vec3(0.84, 0.91, 0.86);

        vec3 col = mix(horizon, midSky, smoothstep(-0.04, 0.28, h));
        col = mix(col, zenith, smoothstep(0.24, 0.78, h));
        col = mix(lowerBg, col, smoothstep(-0.35, 0.02, h));

        // Warm atmospheric golden sun glow & soft Mie scattering
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 5.0) * 0.38;
        col += vec3(1.0, 0.97, 0.86) * pow(sunDot, 48.0) * 0.65;
        col += vec3(1.0, 0.99, 0.94) * smoothstep(0.994, 0.9985, sunDot) * 0.95;

        // Soft stylized distant anime clouds near horizon band
        if (h > 0.01 && h < 0.58) {
          vec2 cUv = d.xz / (h + 0.24) * 1.15 + vec2(uTime * 0.007, uTime * 0.003);
          float c1 = animeFbm(cUv);
          float c2 = animeFbm(cUv * 1.9 + vec2(3.4, -2.1));
          float cloudMask = smoothstep(0.54, 0.72, c1 * 0.72 + c2 * 0.28);
          float bandFade = smoothstep(0.02, 0.14, h) * (1.0 - smoothstep(0.32, 0.55, h));
          vec3 cloudLit = mix(vec3(0.92, 0.96, 0.99), vec3(1.0, 0.97, 0.88), pow(sunDot, 2.0));
          col = mix(col, cloudLit, cloudMask * bandFade * 0.62);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noOutline = true;
  mesh.renderOrder = -100;
  return mesh;
}

// ============================================================================
// Faint Drifting Distant Mist Band Shader (远处极淡雾气缓慢流动)
// ============================================================================
export function createMistMaterial(opacity = 0.13) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      ${GLSL_HASH_NOISE}

      void main() {
        vec2 uv1 = vec2(vUv.x * 3.5 + uTime * 0.022, vUv.y * 1.8);
        vec2 uv2 = vec2(vUv.x * 5.2 - uTime * 0.015, vUv.y * 2.4 + 2.3);
        float m = animeFbm(uv1) * 0.65 + animeNoise(uv2) * 0.35;
        float vFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float hFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float a = smoothstep(0.32, 0.76, m) * vFade * hFade * uOpacity;
        vec3 col = mix(vec3(0.90, 0.97, 0.95), vec3(1.0, 0.96, 0.86), vUv.y);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

// ============================================================================
// Screen-Space Soft Anime Ink Outline Post-Processing Pass (清晰但柔和的轮廓线)
// Uses a clean Normal + Depth render pass (skipping transparent / foliage cards)
// ============================================================================
export class AnimeOutlinePass extends Pass {
  constructor(scene, camera, width, height) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.normalMaterial = new THREE.MeshNormalMaterial();

    const depthTexture = new THREE.DepthTexture(width, height);
    depthTexture.type = THREE.UnsignedShortType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    this.normalTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthTexture,
    });

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tNormal: { value: this.normalTarget.texture },
        tDepth: { value: depthTexture },
        uResolution: { value: new THREE.Vector2(width, height) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uInkColor: { value: new THREE.Color(0x213533) },
        uInkStrength: { value: 0.44 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tNormal;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform vec3 uInkColor;
        uniform float uInkStrength;
        varying vec2 vUv;

        float linearizeDepth(float d) {
          float z = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
        }

        void main() {
          vec4 sceneCol = texture2D(tDiffuse, vUv);
          vec2 texel = 1.0 / uResolution;

          float dC = texture2D(tDepth, vUv).r;
          // Skip sky background pixels
          if (dC >= 0.9995) {
            gl_FragColor = sceneCol;
            return;
          }

          float zC = linearizeDepth(dC);
          float zL = linearizeDepth(texture2D(tDepth, vUv + vec2(-texel.x, 0.0)).r);
          float zR = linearizeDepth(texture2D(tDepth, vUv + vec2( texel.x, 0.0)).r);
          float zU = linearizeDepth(texture2D(tDepth, vUv + vec2(0.0,  texel.y)).r);
          float zD = linearizeDepth(texture2D(tDepth, vUv + vec2(0.0, -texel.y)).r);

          // Relative depth discontinuity (handles miniature scale smoothly at any zoom!)
          float depthDiff = (abs(zL - zC) + abs(zR - zC) + abs(zU - zC) + abs(zD - zC)) / max(zC, 1.0);
          float depthEdge = smoothstep(0.032, 0.095, depthDiff);

          vec3 nC = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
          vec3 nL = texture2D(tNormal, vUv + vec2(-texel.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nR = texture2D(tNormal, vUv + vec2( texel.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nU = texture2D(tNormal, vUv + vec2(0.0,  texel.y)).rgb * 2.0 - 1.0;
          vec3 nD = texture2D(tNormal, vUv + vec2(0.0, -texel.y)).rgb * 2.0 - 1.0;

          float normalDiff = length(nC - nL) + length(nC - nR) + length(nC - nU) + length(nC - nD);
          float normalEdge = smoothstep(0.68, 1.45, normalDiff);

          // Attenuate slightly at far distance so silhouette stays refined and clean
          float distFade = 1.0 - smoothstep(42.0, 95.0, zC);
          float edge = clamp(max(depthEdge, normalEdge * 0.62), 0.0, 1.0) * distFade;

          // Tint ink softly with darkened surface color so lines feel painterly & gentle
          vec3 softInk = mix(uInkColor, sceneCol.rgb * 0.32, 0.35);
          gl_FragColor = vec4(mix(sceneCol.rgb, softInk, edge * uInkStrength), sceneCol.a);
        }
      `,
    });

    this.fsQuad = new FullScreenQuad(this.material);
    this._hidden = [];
  }

  setSize(width, height) {
    this.normalTarget.setSize(width, height);
    this.material.uniforms.uResolution.value.set(width, height);
  }

  render(renderer, writeBuffer, readBuffer) {
    // Temporarily hide non-outlined objects (foliage cards, water, god-rays, mist, particles)
    this._hidden.length = 0;
    this.scene.traverse((obj) => {
      if (obj.visible && obj.userData && obj.userData.noOutline) {
        obj.visible = false;
        this._hidden.push(obj);
      }
    });

    const prevOverride = this.scene.overrideMaterial;
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    this.scene.overrideMaterial = this.normalMaterial;
    renderer.setRenderTarget(this.normalTarget);
    renderer.setClearColor(0x8080ff, 1.0);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    this.scene.overrideMaterial = prevOverride;
    renderer.setClearColor(prevClearColor, prevClearAlpha);

    for (let i = 0; i < this._hidden.length; i++) {
      this._hidden[i].visible = true;
    }

    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.uNear.value = this.camera.near;
    this.material.uniforms.uFar.value = this.camera.far;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.fsQuad.render(renderer);
  }
}

// ============================================================================
// High-Craft Procedural Canvas Textures (Weathered Concrete, Graffiti, Tiles,
// Asphalt, Cutaway Soil, Vending Machine, Retro Signs, Leaf Clusters)
// ============================================================================
function makeCanvasTex(width, height, drawFn, repeatX = 1, repeatY = 1, isColor = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random for crisp repeatable procedural textures
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createProceduralTextures() {
  const textures = {};

  // 1. Weathered Japanese Concrete Exterior + Faded Graffiti & Mottled Slogans
  textures.concreteExterior = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(101);
    ctx.fillStyle = '#dddad1';
    ctx.fillRect(0, 0, w, h);

    // Subtle warm-cool concrete mottling
    for (let i = 0; i < 650; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 8 + rng() * 36;
      const shade = 195 + Math.floor(rng() * 34);
      ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.14)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Formwork concrete panel seams & tie holes
    ctx.strokeStyle = 'rgba(110, 108, 100, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 128; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(95, 93, 86, 0.45)';
    for (let y = 40; y < h; y += 128) {
      for (let x = 40; x < w; x += 128) {
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.arc(x + 48, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Vertical rainwater streaks from eaves
    for (let i = 0; i < 45; i++) {
      const x = rng() * w;
      const len = 60 + rng() * 260;
      const grad = ctx.createLinearGradient(x, 0, x, len);
      grad.addColorStop(0, 'rgba(72, 82, 74, 0.28)');
      grad.addColorStop(1, 'rgba(72, 82, 74, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 3 + rng() * 8, len);
    }

    // Exposed brick plaster patch
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(370, 290, 56, 38, 0.25, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#a8654e';
    ctx.fillRect(300, 240, 140, 100);
    ctx.strokeStyle = '#c8b8a4';
    ctx.lineWidth = 2;
    for (let by = 246; by < 340; by += 12) {
      ctx.beginPath();
      ctx.moveTo(300, by);
      ctx.lineTo(440, by);
      ctx.stroke();
      const offset = ((by / 12) % 2) * 14;
      for (let bx = 300 + offset; bx < 440; bx += 28) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + 12);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Hairline structural cracks
    ctx.strokeStyle = 'rgba(65, 62, 58, 0.55)';
    ctx.lineWidth = 1.6;
    for (let c = 0; c < 6; c++) {
      let cx = rng() * w;
      let cy = rng() * h;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 9; s++) {
        cx += (rng() - 0.5) * 28;
        cy += rng() * 22;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Moss & damp base gradient
    const mossGrad = ctx.createLinearGradient(0, h - 140, 0, h);
    mossGrad.addColorStop(0, 'rgba(72, 120, 62, 0)');
    mossGrad.addColorStop(1, 'rgba(64, 114, 58, 0.52)');
    ctx.fillStyle = mossGrad;
    ctx.fillRect(0, h - 140, w, 140);
  }, 1, 1);

  // 2. Graffiti & Mottled Japanese Slogan Wall Texture (墙面残留褪色涂鸦与斑驳标语)
  textures.concreteGraffiti = makeCanvasTex(512, 512, (ctx, w, h) => {
    // Draw base concrete first
    ctx.drawImage(textures.concreteExterior.image, 0, 0);

    // Faded painted street art wave / organic teal-coral-ochre graffiti
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3c8f96';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(46, 365);
    ctx.bezierCurveTo(105, 300, 155, 425, 225, 345);
    ctx.bezierCurveTo(275, 290, 315, 395, 368, 355);
    ctx.stroke();

    ctx.strokeStyle = '#d46b4b';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(64, 388);
    ctx.bezierCurveTo(130, 325, 180, 415, 260, 362);
    ctx.stroke();

    // Stylized star & sun spray tag
    ctx.fillStyle = '#e2b546';
    ctx.beginPath();
    ctx.arc(145, 322, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Faded vintage Japanese shop / neighborhood slogan board painted on plaster
    ctx.save();
    ctx.globalAlpha = 0.54;
    ctx.fillStyle = '#b45242';
    ctx.font = 'bold 42px "Noto Sans JP", "Hiragino Sans", sans-serif';
    ctx.fillText('喫茶', 352, 138);
    ctx.fillStyle = '#3b5c63';
    ctx.font = 'bold 34px "Noto Sans JP", "Hiragino Sans", sans-serif';
    ctx.fillText('古書・珈琲', 46, 225);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#5e6b58';
    ctx.fillText('緑ヶ丘 3-12  OPEN', 52, 262);
    ctx.restore();

    // Peeling paint scratches over graffiti & slogans to make them genuinely weathered
    const rng = mulberry32(202);
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = 'rgba(218, 214, 202, 0.55)';
      ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 14, 2 + rng() * 9);
    }
  }, 1, 1);

  // 3. Interior Weathered Warm Plaster Wall
  textures.interiorPlaster = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(303);
    ctx.fillStyle = '#f3ebd8';
    ctx.fillRect(0, 0, w, h);

    // Soft cream plaster patches
    for (let i = 0; i < 380; i++) {
      const shade = 225 + Math.floor(rng() * 24);
      ctx.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 22}, 0.2)`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 10 + rng() * 34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle wooden wainscoting line near bottom
    ctx.fillStyle = '#b89672';
    ctx.fillRect(0, h - 96, w, 96);
    ctx.fillStyle = '#9a7a58';
    ctx.fillRect(0, h - 102, w, 8);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(72, 54, 38, 0.22)';
      ctx.fillRect(x, h - 96, 2, 96);
    }

    // Moss creeping up along baseboard
    const mg = ctx.createLinearGradient(0, h - 76, 0, h);
    mg.addColorStop(0, 'rgba(84, 146, 68, 0)');
    mg.addColorStop(1, 'rgba(68, 128, 60, 0.68)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, h - 76, w, 76);
  }, 1, 1);

  // 4. Interior Mossy Checkered Cafe Tile Floor (爬满苔藓的瓷砖地面)
  textures.interiorTile = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(404);
    const cells = 8;
    const step = w / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = alt ? '#ebe4d2' : '#b7ccb8';
        ctx.fillRect(gx * step, gy * step, step, step);
        // Subtle worn tile stain
        ctx.fillStyle = `rgba(110, 120, 95, ${0.06 + rng() * 0.14})`;
        ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
        // Grout lines
        ctx.strokeStyle = '#6f7c6c';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx * step, gy * step, step, step);
      }
    }
    // Lush moss patches creeping along tile joints
    for (let i = 0; i < 65; i++) {
      const gx = Math.floor(rng() * (cells + 1)) * step + (rng() - 0.5) * 14;
      const gy = Math.floor(rng() * (cells + 1)) * step + (rng() - 0.5) * 14;
      ctx.fillStyle = `rgba(${68 + Math.floor(rng() * 40)}, ${138 + Math.floor(rng() * 38)}, ${58 + Math.floor(rng() * 24)}, 0.65)`;
      ctx.beginPath();
      ctx.arc(gx, gy, 5 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 2);

  // 5. Cracked Japanese Street Asphalt with Crosswalk & Moss Joints
  textures.asphaltRoad = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(505);
    ctx.fillStyle = '#586066';
    ctx.fillRect(0, 0, w, h);

    // Warm sunlit mineral speckle
    for (let i = 0; i < 4000; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const v = 72 + Math.floor(rng() * 48);
      ctx.fillStyle = `rgba(${v}, ${v + 3}, ${v + 6}, 0.35)`;
      ctx.fillRect(x, y, 2.2, 2.2);
    }

    // Subtle weathered patches
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(105, 114, 112, 0.14)`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 14 + rng() * 38, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jagged cracks filled with moss
    for (let c = 0; c < 14; c++) {
      let cx = rng() * w;
      let cy = rng() * h;
      ctx.strokeStyle = 'rgba(34, 42, 38, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 8; s++) {
        cx += (rng() - 0.5) * 42;
        cy += (rng() - 0.5) * 42;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(84, 145, 68, 0.45)';
      ctx.lineWidth = 4.2;
      ctx.stroke();
    }
  }, 3, 3);

  // 6. Japanese Sidewalk Concrete Paving Slabs
  textures.sidewalkTile = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(606);
    ctx.fillStyle = '#d3d0c4';
    ctx.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const d = Math.floor((rng() - 0.5) * 16);
        ctx.fillStyle = `rgb(${210 + d}, ${207 + d}, ${194 + d})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        ctx.strokeStyle = 'rgba(92, 108, 84, 0.52)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, step, step);
      }
    }
    // Moss specks in paving seams
    for (let i = 0; i < 95; i++) {
      const mx = Math.floor(rng() * 9) * step + (rng() - 0.5) * 8;
      const my = Math.floor(rng() * 9) * step + (rng() - 0.5) * 8;
      ctx.fillStyle = `rgba(82, 142, 66, ${0.4 + rng() * 0.4})`;
      ctx.beginPath();
      ctx.arc(mx, my, 3 + rng() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 3, 3);

  // 7. Diorama Base Cutaway Cross-Section Strata (断裂柏油路面 + 混凝土 + 土壤岩层)
  textures.cutawayStrata = makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = mulberry32(707);

    // Layer 1 (Top 0..24px): Dark fractured asphalt crust
    ctx.fillStyle = '#4a5056';
    ctx.fillRect(0, 0, w, 24);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = 'rgba(130, 136, 138, 0.35)';
      ctx.fillRect(rng() * w, rng() * 22, 3, 2);
    }

    // Layer 2 (24..86px): Broken concrete sub-slab & coarse gravel bed
    ctx.fillStyle = '#c5bfb2';
    ctx.fillRect(0, 24, w, 62);
    // Jagged fracture seams inside concrete slab
    ctx.strokeStyle = '#6c685e';
    ctx.lineWidth = 2.5;
    for (let x = 28; x < w; x += 62) {
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x + (rng() - 0.5) * 18, 52);
      ctx.lineTo(x + (rng() - 0.5) * 24, 86);
      ctx.stroke();
    }
    // Aggregate stones
    for (let i = 0; i < 240; i++) {
      const gx = rng() * w;
      const gy = 28 + rng() * 54;
      ctx.fillStyle = rng() > 0.5 ? '#9d978c' : '#dad5c8';
      ctx.beginPath();
      ctx.ellipse(gx, gy, 3 + rng() * 6, 2 + rng() * 4, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layer 3 (86..178px): Rich warm terracotta-brown compacted urban earth
    const soilGrad = ctx.createLinearGradient(0, 86, 0, 256);
    soilGrad.addColorStop(0, '#8d6449');
    soilGrad.addColorStop(0.55, '#6e4c38');
    soilGrad.addColorStop(1, '#4c382e');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, 86, w, h - 86);

    // Wavy geological strata bands
    for (let band = 0; band < 5; band++) {
      const by = 104 + band * 30;
      ctx.strokeStyle = band % 2 === 0 ? 'rgba(165, 120, 82, 0.35)' : 'rgba(54, 36, 28, 0.38)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, by);
      for (let x = 0; x <= w; x += 32) {
        ctx.lineTo(x, by + Math.sin(x * 0.03 + band * 1.4) * 7);
      }
      ctx.stroke();
    }

    // Embedded pebbles & pale roots in earth cutaway
    for (let i = 0; i < 160; i++) {
      const px = rng() * w;
      const py = 92 + rng() * 155;
      ctx.fillStyle = rng() > 0.4 ? '#9e8875' : '#523b30';
      ctx.beginPath();
      ctx.ellipse(px, py, 3 + rng() * 9, 2 + rng() * 5, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine root tendrils traced inside cutaway soil
    ctx.strokeStyle = '#9e7d56';
    ctx.lineWidth = 2.2;
    for (let r = 0; r < 14; r++) {
      let rx = rng() * w;
      let ry = 82;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      for (let s = 0; s < 6; s++) {
        rx += (rng() - 0.5) * 28;
        ry += 16 + rng() * 18;
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }
  }, 2, 1);

  // 8. Japanese Vending Machine Front Texture (自動販売機)
  textures.vendingFront = makeCanvasTex(256, 512, (ctx, w, h) => {
    const rng = mulberry32(808);
    // Cream white & faded vermilion classic Japanese vending body
    ctx.fillStyle = '#ece6d8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c85042';
    ctx.fillRect(0, 0, w, 62);
    ctx.fillRect(0, 340, w, 172);

    // Header Japanese text
    ctx.fillStyle = '#f8f3e4';
    ctx.font = 'bold 26px "Noto Sans JP", sans-serif';
    ctx.fillText('DRINKS', 24, 42);
    ctx.fillStyle = '#ffe38c';
    ctx.fillRect(148, 16, 86, 30);
    ctx.fillStyle = '#a83c30';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('つめたい', 158, 37);

    // Dark recessed drink display window backing
    ctx.fillStyle = '#263a38';
    ctx.fillRect(16, 76, w - 32, 210);

    // 3 shelves of colorful little cans
    const canColors = ['#e05848', '#4ca6d8', '#68be60', '#f0c448', '#f2efe4', '#c96da8', '#448c78'];
    for (let row = 0; row < 3; row++) {
      const sy = 132 + row * 64;
      ctx.fillStyle = '#8b9994';
      ctx.fillRect(20, sy, w - 40, 8);
      for (let col = 0; col < 7; col++) {
        if (rng() < 0.18) continue; // missing/fallen can gap
        const cx = 28 + col * 29;
        ctx.fillStyle = canColors[(row * 7 + col) % canColors.length];
        ctx.fillRect(cx, sy - 38, 20, 36);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(cx + 3, sy - 34, 5, 28);
        // Price button strip
        ctx.fillStyle = row === 2 ? '#d95448' : '#4a98c9';
        ctx.fillRect(cx + 2, sy + 11, 16, 7);
      }
    }

    // Coin slot & pickup compartment
    ctx.fillStyle = '#2d3234';
    ctx.fillRect(28, 392, 164, 72);
    ctx.strokeStyle = '#d4ccb8';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 392, 164, 72);
    ctx.fillStyle = '#5a6366';
    ctx.fillRect(202, 355, 36, 56);

    // Rust patches & grime
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = `rgba(148, 72, 42, ${0.22 + rng() * 0.42})`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 4 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);

  // 9. Retro Fallen Street Billboard Ad (褪色怀旧广告牌)
  textures.billboardAd = makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = mulberry32(909);
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#72c2d9');
    bg.addColorStop(0.55, '#d9e8c8');
    bg.addColorStop(1, '#f3d488');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Retro rising sun & soda bubbles motif
    ctx.fillStyle = '#e06c53';
    ctx.beginPath();
    ctx.arc(105, 128, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fefbf0';
    ctx.font = 'bold 62px "Noto Sans JP", sans-serif';
    ctx.fillText('夏サイダー', 185, 134);
    ctx.fillStyle = '#2e5d6b';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('MIDORIGAOKA  1998', 192, 186);

    // Peeling weather stains & rust around border
    ctx.strokeStyle = '#995238';
    ctx.lineWidth = 14;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    for (let i = 0; i < 85; i++) {
      ctx.fillStyle = rng() > 0.45 ? 'rgba(138, 74, 46, 0.35)' : 'rgba(84, 138, 68, 0.32)';
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 6 + rng() * 20, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);

  // 10. Japanese Bus Stop Enamel Sign (锈蚀公交站牌)
  textures.busStopSign = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1010);
    ctx.fillStyle = '#f2ede0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3474a8';
    ctx.fillRect(0, 0, w, 92);
    ctx.fillStyle = '#e05842';
    ctx.fillRect(0, 92, w, 16);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('バス停', 128, 64);

    ctx.fillStyle = '#2b3e48';
    ctx.font = 'bold 30px "Noto Sans JP", sans-serif';
    ctx.fillText('緑ヶ丘角', 128, 158);
    ctx.font = '20px sans-serif';
    ctx.fillText('BUS STOP', 128, 200);

    // Rust patches
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = `rgba(146, 68, 38, ${0.25 + rng() * 0.45})`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 5 + rng() * 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);

  // 11. Banyan Tree Bark Texture (深邃沧桑老榕树树皮 + 青苔)
  textures.barkBanyan = makeCanvasTex(256, 512, (ctx, w, h) => {
    const rng = mulberry32(1111);
    ctx.fillStyle = '#756456';
    ctx.fillRect(0, 0, w, h);
    // Vertical fibrous gnarled furrows
    for (let i = 0; i < 110; i++) {
      const x = rng() * w;
      ctx.strokeStyle = rng() > 0.45 ? 'rgba(54, 44, 38, 0.58)' : 'rgba(146, 132, 114, 0.35)';
      ctx.lineWidth = 2 + rng() * 6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 32) {
        ctx.lineTo(x + Math.sin(y * 0.03 + i) * 7, y);
      }
      ctx.stroke();
    }
    // Emerald moss patches clinging to bark crevices
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = `rgba(74, 134, 62, ${0.28 + rng() * 0.38})`;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 6 + rng() * 14, 14 + rng() * 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 3);

  // 12. Painterly Anime Banyan Leaf Cluster Alpha Texture (细腻嫩叶团簇)
  textures.leafCluster = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1212);
    ctx.clearRect(0, 0, w, h);
    // Draw 18 overlapping stylized pointed anime leaves arranged in a lush puff
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const dist = i < 6 ? rng() * 26 : 28 + rng() * 54;
      const lx = w * 0.5 + Math.cos(ang) * dist;
      const ly = h * 0.5 + Math.sin(ang) * dist;
      const rx = 24 + rng() * 18;
      const ry = 13 + rng() * 10;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + (rng() - 0.5) * 0.7);
      const bright = 0.78 + rng() * 0.22;
      ctx.fillStyle = `rgb(${Math.round(212 * bright)}, ${Math.round(244 * bright)}, ${Math.round(188 * bright)})`;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, -ry * 1.35, rx, 0);
      ctx.quadraticCurveTo(0, ry * 1.35, -rx, 0);
      ctx.closePath();
      ctx.fill();
      // Delicate central leaf vein
      ctx.strokeStyle = 'rgba(255, 255, 225, 0.38)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.7, 0);
      ctx.lineTo(rx * 0.75, 0);
      ctx.stroke();
      ctx.restore();
    }
  }, 1, 1);

  // 13. Bougainvillea Blossom Cluster Texture (热烈通透的三角梅花簇)
  textures.bougainvillea = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1313);
    ctx.clearRect(0, 0, w, h);
    const petals = ['#e84a76', '#f26a8d', '#d93864', '#ff8ea6', '#c82f5c'];
    for (let i = 0; i < 26; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * 82;
      const x = w * 0.5 + Math.cos(ang) * dist;
      const y = h * 0.5 + Math.sin(ang) * dist;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = petals[Math.floor(rng() * petals.length)];
      // 3-bract bougainvillea blossom shape
      for (let b = 0; b < 3; b++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.ellipse(10, 0, 12, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff5be';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, 1, 1);

  // 14. Interior Wall Clock Face (歪斜的复古挂钟)
  textures.clockFace = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f5eed8';
    ctx.beginPath();
    ctx.arc(128, 128, 122, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4a3d32';
    ctx.lineWidth = 10;
    ctx.stroke();
    // Hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = '#383028';
      ctx.lineWidth = i % 3 === 0 ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
      ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
      ctx.stroke();
    }
    // Frozen hands at 3:42
    ctx.strokeStyle = '#2c2520';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(188, 146);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(76, 186);
    ctx.stroke();
  }, 1, 1);

  // 15. Nostalgic Anime Landscape Framed Painting
  textures.painting = makeCanvasTex(256, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#62b2e6');
    g.addColorStop(0.55, '#d6f0f5');
    g.addColorStop(0.56, '#3988b8');
    g.addColorStop(1, '#2a668a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(82, 68, 30, 0, Math.PI * 2);
    ctx.arc(114, 62, 36, 0, Math.PI * 2);
    ctx.arc(146, 70, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4e9c63';
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.quadraticCurveTo(64, 96, 130, 128);
    ctx.lineTo(0, 128);
    ctx.fill();
  }, 1, 1);

  // 16. Newsstand Magazine Rack & Vintage Sign Texture (报刊亭杂志与招牌)
  textures.kioskSign = makeCanvasTex(256, 128, (ctx, w, h) => {
    const rng = mulberry32(1616);
    ctx.fillStyle = '#2f6a5e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#efe4c4';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#f6efd8';
    ctx.font = 'bold 34px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('新聞・雑誌', 128, 66);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#f2c866';
    ctx.fillText('KIOSK  BOOKS', 128, 100);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(145, 72, 42, ${0.22 + rng() * 0.35})`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 4 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);

  return textures;
}
