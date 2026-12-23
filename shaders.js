import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ============================================================================
// Shared Shader Uniforms (synchronized every frame from scene.js)
// ============================================================================
export const sharedUniforms = {
  uTime: { value: 0 },
  // High-back-left golden afternoon sun -> dramatic backlit banyan canopy +
  // warm Tyndall shafts pouring directly through shattered roof into 1F/2F!
  uSunDir: { value: new THREE.Vector3(-0.46, 0.78, -0.42).normalize() },
  uWindStrength: { value: 1.0 },
  uDappleStrength: { value: 1.0 },
};

// ============================================================================
// Smooth-Stepped Anime Toon Gradient Texture (4-Band Painterly Cel Ramp)
// ============================================================================
let _toonGradient = null;
export function getToonGradientMap() {
  if (_toonGradient) return _toonGradient;
  const size = 32;
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const t = i / (size - 1);
    let v;
    if (t < 0.25) v = 104;
    else if (t < 0.31) v = 104 + ((t - 0.25) / 0.06) * (166 - 104);
    else if (t < 0.58) v = 166;
    else if (t < 0.65) v = 166 + ((t - 0.58) / 0.07) * (228 - 166);
    else if (t < 0.87) v = 228;
    else if (t < 0.93) v = 228 + ((t - 0.87) / 0.06) * (255 - 228);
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
// Shared GLSL Noise Helpers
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
// - Crisp warm-gold sunlight vs cool cyan-jade shadow color split
// - Sharp-edged swaying dappled sunlight patches (边缘锐利的斑驳光斑)
// - Soft golden rim highlight & organic base moss creep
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
    shadowTint = new THREE.Color(0x2d6e78),
    shadowTintStrength = 0.36,
    warmTint = new THREE.Color(0xfff0c4),
    warmStrength = 0.22,
    rimColor = new THREE.Color(0xffe69c),
    rimStrength = 0.22,
    dappled = true,
    dappleIntensity = 0.55,
    mossBaseY = -999.0,
    mossHeight = 0.0,
    mossColor = new THREE.Color(0x529a48),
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

  const cacheKey = `cel2_${dappled ? 1 : 0}_${mossHeight > 0 ? 1 : 0}_${swayAmp > 0 ? 1 : 0}`;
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
          float mn = animeFbm(vAnimeWorldPos.xz * 1.15 + vAnimeWorldPos.xy * 0.72);
          float mossMask = smoothstep(0.32, 0.70, mh * 1.12 + (mn - 0.5) * 0.68);
          diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor, mossMask * 0.66);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 aN = normalize(vAnimeWorldNormal);
        vec3 aV = normalize(cameraPosition - vAnimeWorldPos);
        float aNdotL = dot(aN, uSunDir);
        float litFactor = smoothstep(-0.08, 0.24, aNdotL);

        // Cool cyan-teal shadow tint vs warm golden afternoon highlight
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float shadowRegion = clamp(1.0 - litFactor * 0.72 - smoothstep(0.20, 0.60, lum) * 0.55, 0.0, 1.0);
        gl_FragColor.rgb = mix(
          gl_FragColor.rgb,
          gl_FragColor.rgb * (0.68 + uShadowTint * 0.75) + uShadowTint * 0.08,
          shadowRegion * uShadowTintStrength
        );
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * uWarmTint, litFactor * uWarmStrength);

        // Crisp-edged animated dappled sunlight patches (边缘锐利的斑驳光斑)
        if (uDappleIntensity > 0.001 && vAnimeWorldPos.y > -0.35 && vAnimeWorldPos.y < 10.2) {
          float projT = (11.5 - vAnimeWorldPos.y) / max(uSunDir.y, 0.25);
          vec2 canopyUV = vAnimeWorldPos.xz + uSunDir.xz * projT;
          float canopyDist = length((canopyUV - vec2(-1.4, -1.0)) * vec2(0.082, 0.082));
          float underCanopy = 1.0 - smoothstep(0.70, 1.18, canopyDist);

          vec2 sway1 = vec2(sin(uTime * 0.90 + canopyUV.y * 0.30) * 0.28, cos(uTime * 0.76 + canopyUV.x * 0.26) * 0.24);
          float d1 = animeNoise(canopyUV * 0.66 + sway1);
          float d2 = animeNoise(canopyUV * 1.52 - sway1 * 1.35 + vec2(4.2, 9.1));
          float pattern = d1 * 0.60 + d2 * 0.40;
          // Sharp stylized anime sun-spot boundary!
          float sunPatch = smoothstep(0.51, 0.56, pattern);
          float facingSun = smoothstep(-0.12, 0.35, aNdotL);

          // Cool shaded foliage pockets vs bright golden sun-dapple pools!
          vec3 coolPocket = gl_FragColor.rgb * vec3(0.76, 0.90, 0.92);
          vec3 warmSpot   = gl_FragColor.rgb * vec3(1.28, 1.22, 0.96) + vec3(0.08, 0.07, 0.02);
          vec3 dappledCol = mix(coolPocket, warmSpot, sunPatch);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, dappledCol, underCanopy * facingSun * uDappleIntensity);
        }

        // Soft golden backlit rim light
        if (uRimStrength > 0.001) {
          float fresnel = pow(1.0 - clamp(dot(aN, aV), 0.0, 1.0), 3.0);
          float sunRim = smoothstep(-0.25, 0.7, dot(aN, uSunDir) * 0.5 + 0.5);
          float backSun = pow(clamp(dot(aV, -uSunDir), 0.0, 1.0), 2.5);
          gl_FragColor.rgb += uRimColor * fresnel * (sunRim * 0.62 + backSun * 0.85) * uRimStrength;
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
    color = 0x52bd5a,
    sunColor = new THREE.Color(0xdaf660),
    shadowColor = new THREE.Color(0x1b645c),
    backlitColor = new THREE.Color(0xfff17a),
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

  mat.customProgramCacheKey = () => `foliage2_${alphaTest > 0 ? 1 : 0}_${vertexColors ? 1 : 0}`;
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
        transformed.y += lift * uSwayAmp * 0.32 * uWindStrength;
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

        // Soft spherical dome-aligned normal blend for lush painterly Ghibli canopy shading!
        vec3 domeDir = normalize(vFolWorldPos - vec3(-2.0, 9.6, -2.0));
        float isCrown = smoothstep(8.2, 10.8, vFolWorldPos.y);
        vec3 shadeN = normalize(mix(fN, domeDir, isCrown * 0.58));

        float ndl = dot(shadeN, uSunDir);
        float wrapNdl = ndl * 0.56 + 0.44;
        float heightCrown = clamp((vFolWorldPos.y - 9.2) / 5.4, 0.0, 1.0);
        float texVar = animeFbm(vFolWorldPos.xz * 0.65 + vFolWorldPos.y * 0.35);

        float albedoLum = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.08);
        float litLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float shadowFactor = clamp(litLum / albedoLum, 0.42, 1.22);

        float shadeMetric = wrapNdl * 0.62 + (shadowFactor - 0.42) * 0.38 + heightCrown * 0.22 + (texVar - 0.5) * 0.20;
        float band1 = smoothstep(0.36, 0.46, shadeMetric);
        float band2 = smoothstep(0.72, 0.82, shadeMetric);

        vec3 baseCol = diffuseColor.rgb;
        vec3 deepCol = mix(baseCol * 0.42, uShadowColor, 0.58);
        vec3 midCol  = baseCol * 0.96;
        vec3 hiCol   = mix(baseCol, uSunColor, 0.62) * 1.12;

        vec3 shaded = mix(deepCol, midCol, band1);
        shaded = mix(shaded, hiCol, band2);

        // Luminous backlit leaf translucency (逆光通透嫩叶!)
        float backTrans = pow(clamp(dot(fV, -uSunDir), 0.0, 1.0), 2.1);
        float edgeGlow = pow(1.0 - clamp(abs(dot(fN, fV)), 0.0, 1.0), 2.2);
        float sss = (backTrans * 0.62 + edgeGlow * 0.26) * (0.35 + 0.65 * heightCrown);
        shaded += uBacklitColor * sss * 0.46;

        gl_FragColor.rgb = shaded;
        #include <dithering_fragment>`
      );
  };

  return mat;
}

// ============================================================================
// Crystal-Clear Cel-Shaded Anime Water Shader (清澈通透水体，鱼与鹅卵石清晰可见)
// ============================================================================
export function createWaterMaterial(opts = {}) {
  const {
    shallowColor = new THREE.Color(0x4fdcc8),
    deepColor = new THREE.Color(0x16808a),
    skyColor = new THREE.Color(0x9ce2f2),
    opacity = 0.48,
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
        float wave = sin(wp.x * 2.8 + uTime * 2.1) * 0.006 + cos(wp.z * 3.1 - uTime * 1.8) * 0.006;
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
        float ring = exp(-pow((d - radius) * 11.5, 2.0)) * (1.0 - t);
        float ring2 = exp(-pow((d - radius * 0.65) * 13.0, 2.0)) * (1.0 - t) * 0.5;
        return (ring + ring2) * smoothstep(period, 0.0, d);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        vec2 flow1 = p * 2.4 + uFlowDir * uTime * 1.4;
        vec2 flow2 = p * 4.0 - uFlowDir.yx * uTime * 1.1 + vec2(5.1, 2.7);
        float n1 = animeNoise(flow1);
        float n2 = animeNoise(flow2);
        float caust = smoothstep(0.62, 0.80, n1 * 0.55 + n2 * 0.45);

        float rip = concentricRipple(p, uRipple1, 0.27, 2.1, 0.0)
                  + concentricRipple(p, uRipple2, 0.22, 1.8, 0.47);

        float edgeDist = length((vUv - 0.5) * 2.0);
        float edgeFoam = smoothstep(0.84, 0.94, edgeDist + (n1 - 0.5) * 0.14) * (1.0 - smoothstep(0.95, 1.0, edgeDist));
        float softAlphaEdge = 1.0 - smoothstep(0.88, 1.0, edgeDist + (n2 - 0.5) * 0.08);

        vec3 N = normalize(vec3((n1 - 0.5) * 0.24 + rip * 0.20, 1.0, (n2 - 0.5) * 0.24 + rip * 0.16));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);

        vec3 H = normalize(uSunDir + V);
        float specRaw = pow(max(dot(N, H), 0.0), 56.0);
        float sparkle = smoothstep(0.38, 0.50, specRaw + (n1 * n2) * 0.26);

        float depthFactor = 1.0 - smoothstep(0.0, 0.86, edgeDist);
        vec3 waterCol = mix(uShallowColor, uDeepColor, depthFactor * (uIndoor > 0.5 ? 0.32 : 0.72));
        waterCol = mix(waterCol, uSkyColor, fresnel * 0.42);
        waterCol += vec3(0.32, 0.85, 0.76) * caust * (uIndoor > 0.5 ? 0.26 : 0.20);
        waterCol = mix(waterCol, vec3(0.92, 0.99, 0.97), clamp(rip * 0.65 + edgeFoam * 0.58, 0.0, 0.85));
        waterCol += vec3(1.0, 0.96, 0.78) * sparkle * 0.92;

        float alpha = clamp(uOpacity * softAlphaEdge + fresnel * 0.16 + edgeFoam * 0.30 + rip * 0.24 + sparkle * 0.32, 0.0, 0.88);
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
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      ${GLSL_HASH_NOISE}

      float causticPattern(vec2 uv, float t) {
        vec2 p1 = uv * 3.8 + vec2(t * 0.44, t * 0.28);
        vec2 p2 = uv * 4.6 - vec2(t * 0.35, -t * 0.38);
        float a = abs(animeNoise(p1) - 0.5);
        float b = abs(animeNoise(p2) - 0.5);
        float web1 = pow(1.0 - clamp(a * 3.6, 0.0, 1.0), 2.4);
        float web2 = pow(1.0 - clamp(b * 3.6, 0.0, 1.0), 2.4);
        return clamp((web1 + web2) * 0.78, 0.0, 1.0);
      }

      void main() {
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x)
                   * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float c = causticPattern(vUv * 1.55, uTime);
        float shimmer = 0.80 + 0.20 * sin(uTime * 2.1 + vUv.x * 6.0);
        vec3 col = mix(vec3(0.35, 0.90, 0.84), vec3(1.0, 0.93, 0.65), c);
        gl_FragColor = vec4(col * c * edge * shimmer * 0.65, 1.0);
      }
    `,
  });
}

// ============================================================================
// Volumetric Tyndall God-Rays Shader (清晰通透的金色丁达尔光柱)
// ============================================================================
export function createGodRayMaterial(opacity = 0.30, colorHex = 0xffe494) {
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
        float facing = pow(abs(dot(normalize(vNormalW), V)), 1.45);
        float vertical = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        float streak1 = animeNoise(vec2(vUv.x * 8.0 + sin(uTime * 0.32) * 0.35, vUv.y * 1.2 - uTime * 0.06));
        float streak2 = animeNoise(vec2(vUv.x * 15.0 - uTime * 0.10, vUv.y * 2.0));
        float rays = 0.55 + 0.45 * (streak1 * 0.6 + streak2 * 0.4);

        float alpha = facing * vertical * rays * uOpacity;
        gl_FragColor = vec4(uColor * (alpha * 1.35), alpha);
      }
    `,
  });
}

// ============================================================================
// Makoto Shinkai / Ghibli Afternoon Sky Dome (清澈湛蓝至暖金渐变，绝不过曝发白！)
// ============================================================================
export function createSkyDome() {
  const geo = new THREE.SphereGeometry(155, 36, 24);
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

        // Calibrated in linear-friendly anime color range so UnrealBloom NEVER washes out the sky!
        // Rich Shinkai cerulean above, crisp luminous aqua-blue behind the diorama, warm creamy horizon!
        vec3 zenith   = vec3(0.10, 0.36, 0.72);
        vec3 midSky   = vec3(0.24, 0.58, 0.80);
        vec3 horizon  = vec3(0.76, 0.74, 0.60);
        vec3 lowerBg  = vec3(0.32, 0.52, 0.58);
        vec3 nadir    = vec3(0.18, 0.34, 0.42);

        vec3 col = mix(horizon, midSky, smoothstep(-0.08, 0.22, h));
        col = mix(col, zenith, smoothstep(0.18, 0.68, h));
        // Below horizon (visible around elevated miniature base): clean soft anime slate-aqua gradient
        vec3 below = mix(nadir, lowerBg, smoothstep(-0.75, -0.15, h));
        col = mix(below, col, smoothstep(-0.26, 0.04, h));

        // Radiant afternoon sun glow in back-left sky
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(0.78, 0.64, 0.36) * pow(sunDot, 4.5) * 0.42;
        col += vec3(0.95, 0.88, 0.64) * pow(sunDot, 36.0) * 0.55;
        col += vec3(1.15, 1.08, 0.90) * smoothstep(0.994, 0.9985, sunDot);

        // Delicate painted distant anime cumulus clouds near horizon band
        if (h > -0.10 && h < 0.52) {
          vec2 cUv = d.xz / (abs(h) + 0.32) * 0.95 + vec2(uTime * 0.006, uTime * 0.002);
          float c1 = animeFbm(cUv);
          float c2 = animeFbm(cUv * 1.9 + vec2(3.4, -2.1));
          float cloudMask = smoothstep(0.54, 0.70, c1 * 0.72 + c2 * 0.28);
          float bandFade = smoothstep(-0.08, 0.08, h) * (1.0 - smoothstep(0.28, 0.50, h));
          vec3 cloudCol = mix(vec3(0.76, 0.83, 0.86), vec3(0.90, 0.84, 0.68), pow(sunDot, 2.0));
          col = mix(col, cloudCol, cloudMask * bandFade * 0.65);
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
export function createMistMaterial(opacity = 0.085) {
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
        vec2 uv1 = vec2(vUv.x * 3.5 + uTime * 0.024, vUv.y * 1.8);
        vec2 uv2 = vec2(vUv.x * 5.2 - uTime * 0.016, vUv.y * 2.4 + 2.3);
        float m = animeFbm(uv1) * 0.65 + animeNoise(uv2) * 0.35;
        float vFade = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.30, vUv.y);
        float a = smoothstep(0.38, 0.78, m) * vFade * uOpacity;
        vec3 col = mix(vec3(0.72, 0.88, 0.88), vec3(0.92, 0.86, 0.72), vUv.y);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

// ============================================================================
// Screen-Space Soft Anime Ink Outline Post-Processing Pass (清晰但柔和的轮廓线)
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
        uInkColor: { value: new THREE.Color(0x1b2e30) },
        uInkStrength: { value: 0.46 },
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
          if (dC >= 0.9995) {
            gl_FragColor = sceneCol;
            return;
          }

          float zC = linearizeDepth(dC);
          float zL = linearizeDepth(texture2D(tDepth, vUv + vec2(-texel.x, 0.0)).r);
          float zR = linearizeDepth(texture2D(tDepth, vUv + vec2( texel.x, 0.0)).r);
          float zU = linearizeDepth(texture2D(tDepth, vUv + vec2(0.0,  texel.y)).r);
          float zD = linearizeDepth(texture2D(tDepth, vUv + vec2(0.0, -texel.y)).r);

          float depthDiff = (abs(zL - zC) + abs(zR - zC) + abs(zU - zC) + abs(zD - zC)) / max(zC, 1.0);
          float depthEdge = smoothstep(0.028, 0.085, depthDiff);

          vec3 nC = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
          vec3 nL = texture2D(tNormal, vUv + vec2(-texel.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nR = texture2D(tNormal, vUv + vec2( texel.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nU = texture2D(tNormal, vUv + vec2(0.0,  texel.y)).rgb * 2.0 - 1.0;
          vec3 nD = texture2D(tNormal, vUv + vec2(0.0, -texel.y)).rgb * 2.0 - 1.0;

          float normalDiff = length(nC - nL) + length(nC - nR) + length(nC - nU) + length(nC - nD);
          float normalEdge = smoothstep(0.65, 1.40, normalDiff);

          float distFade = 1.0 - smoothstep(46.0, 98.0, zC);
          float edge = clamp(max(depthEdge, normalEdge * 0.58), 0.0, 1.0) * distFade;

          vec3 softInk = mix(uInkColor, sceneCol.rgb * 0.28, 0.34);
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
// High-Craft Procedural Canvas Textures (Zero OS-Font Tofu Boxes!)
// ============================================================================
function makeCanvasTex(width, height, drawFn, repeatX = 1, repeatY = 1, isColor = true, flipY = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = flipY;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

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

// Hand-drawn vector strokes for stylized Japanese Kanji/Kana motifs (works identically everywhere!)
function drawVectorKanjiMark(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Stylized vintage shop crest (喫茶 / 珈琲 emblem: steaming cup + retro geometric frame)
  ctx.strokeRect(-size * 0.45, -size * 0.45, size * 0.9, size * 0.9);
  ctx.beginPath();
  ctx.moveTo(-size * 0.28, -size * 0.12);
  ctx.lineTo(size * 0.28, -size * 0.12);
  ctx.moveTo(0, -size * 0.30);
  ctx.lineTo(0, size * 0.32);
  ctx.moveTo(-size * 0.22, size * 0.14);
  ctx.lineTo(size * 0.22, size * 0.14);
  ctx.stroke();
  ctx.restore();
}

export function createProceduralTextures() {
  const textures = {};

  // 1. Weathered Japanese Concrete Exterior
  textures.concreteExterior = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(101);
    ctx.fillStyle = '#e0ddd3';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 650; i++) {
      const shade = 198 + Math.floor(rng() * 34);
      ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, 0.14)`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 8 + rng() * 36, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(112, 110, 102, 0.36)';
    ctx.lineWidth = 2;
    for (let y = 128; y < h; y += 128) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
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

    for (let i = 0; i < 42; i++) {
      const x = rng() * w;
      const len = 60 + rng() * 250;
      const grad = ctx.createLinearGradient(x, 0, x, len);
      grad.addColorStop(0, 'rgba(72, 84, 76, 0.25)');
      grad.addColorStop(1, 'rgba(72, 84, 76, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 3 + rng() * 8, len);
    }

    // Exposed brick plaster patch
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(370, 290, 56, 38, 0.25, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#ad6850';
    ctx.fillRect(300, 240, 140, 100);
    ctx.strokeStyle = '#d0c0ac';
    ctx.lineWidth = 2;
    for (let by = 246; by < 340; by += 12) {
      ctx.beginPath(); ctx.moveTo(300, by); ctx.lineTo(440, by); ctx.stroke();
      const offset = ((by / 12) % 2) * 14;
      for (let bx = 300 + offset; bx < 440; bx += 28) {
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + 12); ctx.stroke();
      }
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(65, 62, 58, 0.55)';
    ctx.lineWidth = 1.6;
    for (let c = 0; c < 6; c++) {
      let cx = rng() * w;
      let cy = rng() * h;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let s = 0; s < 9; s++) {
        cx += (rng() - 0.5) * 28;
        cy += rng() * 22;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    const mossGrad = ctx.createLinearGradient(0, h - 140, 0, h);
    mossGrad.addColorStop(0, 'rgba(72, 125, 62, 0)');
    mossGrad.addColorStop(1, 'rgba(62, 118, 58, 0.52)');
    ctx.fillStyle = mossGrad;
    ctx.fillRect(0, h - 140, w, 140);
  }, 1, 1);

  // 2. Graffiti & Mottled Vintage Slogan Wall Texture (No tofu glyphs!)
  textures.concreteGraffiti = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.drawImage(textures.concreteExterior.image, 0, 0);

    // Colorful faded street art wave & retro stencil mural
    ctx.save();
    ctx.globalAlpha = 0.48;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#38969e';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(42, 360);
    ctx.bezierCurveTo(105, 290, 158, 428, 228, 342);
    ctx.bezierCurveTo(280, 286, 320, 396, 378, 350);
    ctx.stroke();

    ctx.strokeStyle = '#db6e4e';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(64, 386);
    ctx.bezierCurveTo(132, 322, 184, 415, 265, 360);
    ctx.stroke();

    ctx.fillStyle = '#e8b944';
    ctx.beginPath(); ctx.arc(146, 314, 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Faded vintage cafe & bookshop painted wall slogan (crisp vector crest + Latin typography)
    ctx.save();
    ctx.globalAlpha = 0.56;
    drawVectorKanjiMark(ctx, 392, 128, 66, '#b85040');
    ctx.fillStyle = '#385b64';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('CAFE & BOOKS', 44, 212);
    ctx.fillStyle = '#b45242';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('MIDORIGAOKA 3-12', 48, 250);
    ctx.fillStyle = '#566d5e';
    ctx.fillRect(48, 262, 235, 5);
    ctx.restore();

    // Weathering chips over mural
    const rng = mulberry32(202);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = 'rgba(222, 218, 206, 0.52)';
      ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 14, 2 + rng() * 9);
    }
  }, 1, 1);

  // 3. Interior Weathered Warm Plaster Wall
  textures.interiorPlaster = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(303);
    ctx.fillStyle = '#f5eedc';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 360; i++) {
      const shade = 228 + Math.floor(rng() * 24);
      ctx.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 22}, 0.2)`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 10 + rng() * 34, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#bc9a76';
    ctx.fillRect(0, h - 96, w, 96);
    ctx.fillStyle = '#9e7d5a';
    ctx.fillRect(0, h - 102, w, 8);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(72, 54, 38, 0.22)';
      ctx.fillRect(x, h - 96, 2, 96);
    }

    const mg = ctx.createLinearGradient(0, h - 76, 0, h);
    mg.addColorStop(0, 'rgba(84, 146, 68, 0)');
    mg.addColorStop(1, 'rgba(68, 128, 60, 0.65)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, h - 76, w, 76);
  }, 1, 1);

  // 4. Interior Mossy Checkered Cafe Tile Floor
  textures.interiorTile = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(404);
    const cells = 8;
    const step = w / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = alt ? '#efe8d6' : '#bad0bc';
        ctx.fillRect(gx * step, gy * step, step, step);
        ctx.fillStyle = `rgba(110, 120, 95, ${0.06 + rng() * 0.14})`;
        ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
        ctx.strokeStyle = '#6f7d6d';
        ctx.lineWidth = 3;
        ctx.strokeRect(gx * step, gy * step, step, step);
      }
    }
    for (let i = 0; i < 65; i++) {
      const gx = Math.floor(rng() * (cells + 1)) * step + (rng() - 0.5) * 14;
      const gy = Math.floor(rng() * (cells + 1)) * step + (rng() - 0.5) * 14;
      ctx.fillStyle = `rgba(${68 + Math.floor(rng() * 40)}, ${142 + Math.floor(rng() * 38)}, ${58 + Math.floor(rng() * 24)}, 0.65)`;
      ctx.beginPath();
      ctx.arc(gx, gy, 5 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 2);

  // 5. Sun-Bleached Weathered Japanese Street Asphalt (Brighter cool slate so dappled sunspots pop!)
  textures.asphaltRoad = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(505);
    ctx.fillStyle = '#7c878e';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 4200; i++) {
      const v = 104 + Math.floor(rng() * 52);
      ctx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 7}, 0.34)`;
      ctx.fillRect(rng() * w, rng() * h, 2.4, 2.4);
    }

    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = 'rgba(155, 162, 158, 0.16)';
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 16 + rng() * 42, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let c = 0; c < 15; c++) {
      let cx = rng() * w;
      let cy = rng() * h;
      ctx.strokeStyle = 'rgba(44, 54, 52, 0.68)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let s = 0; s < 8; s++) {
        cx += (rng() - 0.5) * 42;
        cy += (rng() - 0.5) * 42;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(84, 150, 68, 0.42)';
      ctx.lineWidth = 4.4;
      ctx.stroke();
    }
  }, 3, 3);

  // 6. Sidewalk Paving Slabs
  textures.sidewalkTile = makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = mulberry32(606);
    ctx.fillStyle = '#dad7cb';
    ctx.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const d = Math.floor((rng() - 0.5) * 16);
        ctx.fillStyle = `rgb(${216 + d}, ${212 + d}, ${200 + d})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        ctx.strokeStyle = 'rgba(88, 108, 82, 0.48)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, step, step);
      }
    }
    for (let i = 0; i < 95; i++) {
      const mx = Math.floor(rng() * 9) * step + (rng() - 0.5) * 8;
      const my = Math.floor(rng() * 9) * step + (rng() - 0.5) * 8;
      ctx.fillStyle = `rgba(82, 146, 66, ${0.38 + rng() * 0.38})`;
      ctx.beginPath(); ctx.arc(mx, my, 3 + rng() * 8, 0, Math.PI * 2); ctx.fill();
    }
  }, 3, 3);

  // 7. Diorama Cutaway Cross-Section Strata
  textures.cutawayStrata = makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = mulberry32(707);
    ctx.fillStyle = '#5e666c';
    ctx.fillRect(0, 0, w, 24);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = 'rgba(155, 162, 164, 0.35)';
      ctx.fillRect(rng() * w, rng() * 22, 3, 2);
    }

    ctx.fillStyle = '#cec7ba';
    ctx.fillRect(0, 24, w, 62);
    ctx.strokeStyle = '#6e6a60';
    ctx.lineWidth = 2.5;
    for (let x = 28; x < w; x += 62) {
      ctx.beginPath(); ctx.moveTo(x, 24);
      ctx.lineTo(x + (rng() - 0.5) * 18, 52);
      ctx.lineTo(x + (rng() - 0.5) * 24, 86);
      ctx.stroke();
    }
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = rng() > 0.5 ? '#a39c90' : '#dfd9cc';
      ctx.beginPath();
      ctx.ellipse(rng() * w, 28 + rng() * 54, 3 + rng() * 6, 2 + rng() * 4, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const soilGrad = ctx.createLinearGradient(0, 86, 0, 256);
    soilGrad.addColorStop(0, '#966b4e');
    soilGrad.addColorStop(0.55, '#73503b');
    soilGrad.addColorStop(1, '#4f3a30');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, 86, w, h - 86);

    for (let band = 0; band < 5; band++) {
      const by = 104 + band * 30;
      ctx.strokeStyle = band % 2 === 0 ? 'rgba(172, 126, 86, 0.35)' : 'rgba(54, 36, 28, 0.36)';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(0, by);
      for (let x = 0; x <= w; x += 32) ctx.lineTo(x, by + Math.sin(x * 0.03 + band * 1.4) * 7);
      ctx.stroke();
    }

    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = rng() > 0.4 ? '#a48d79' : '#523b30';
      ctx.beginPath();
      ctx.ellipse(rng() * w, 92 + rng() * 155, 3 + rng() * 9, 2 + rng() * 5, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#a6845c';
    ctx.lineWidth = 2.2;
    for (let r = 0; r < 14; r++) {
      let rx = rng() * w;
      let ry = 82;
      ctx.beginPath(); ctx.moveTo(rx, ry);
      for (let s = 0; s < 6; s++) {
        rx += (rng() - 0.5) * 28;
        ry += 16 + rng() * 18;
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }
  }, 2, 1);

  // 8. Rich Velvet Moss Texture (Prevents flat plastic green look!)
  textures.mossVelvet = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(888);
    ctx.fillStyle = '#5ba84c';
    ctx.fillRect(0, 0, w, h);
    const palette = ['#448a42', '#70bf4e', '#8bd454', '#397844', '#a4df60'];
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 2 + rng() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 2);

  // 9. Japanese Vending Machine Front Texture (Crisp icons + ASCII, zero tofu!)
  textures.vendingFront = makeCanvasTex(256, 512, (ctx, w, h) => {
    const rng = mulberry32(808);
    ctx.fillStyle = '#efe9dc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cc5242';
    ctx.fillRect(0, 0, w, 62);
    ctx.fillRect(0, 340, w, 172);

    ctx.fillStyle = '#faf5e6';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('DRINKS', 20, 42);
    ctx.fillStyle = '#ffe58c';
    ctx.fillRect(142, 16, 94, 30);
    ctx.fillStyle = '#a83c30';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('COLD 120', 148, 37);

    ctx.fillStyle = '#243836';
    ctx.fillRect(16, 76, w - 32, 210);

    const canColors = ['#e45a48', '#4ca8da', '#68be60', '#f0c448', '#f2efe4', '#ce6ea8', '#448c78'];
    for (let row = 0; row < 3; row++) {
      const sy = 132 + row * 64;
      ctx.fillStyle = '#8b9994';
      ctx.fillRect(20, sy, w - 40, 8);
      for (let col = 0; col < 7; col++) {
        if (rng() < 0.18) continue;
        const cx = 28 + col * 29;
        ctx.fillStyle = canColors[(row * 7 + col) % canColors.length];
        ctx.fillRect(cx, sy - 38, 20, 36);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(cx + 3, sy - 34, 5, 28);
        ctx.fillStyle = row === 2 ? '#d95448' : '#4a98c9';
        ctx.fillRect(cx + 2, sy + 11, 16, 7);
      }
    }

    ctx.fillStyle = '#2d3234';
    ctx.fillRect(28, 392, 164, 72);
    ctx.strokeStyle = '#d4ccb8';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 392, 164, 72);
    ctx.fillStyle = '#5a6366';
    ctx.fillRect(202, 355, 36, 56);

    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(148, 72, 42, ${0.22 + rng() * 0.40})`;
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 4 + rng() * 14, 0, Math.PI * 2); ctx.fill();
    }
  }, 1, 1);

  // 10. Retro Fallen Street Billboard Ad (Zero tofu!)
  textures.billboardAd = makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = mulberry32(909);
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#6bc0d8');
    bg.addColorStop(0.55, '#dae8c8');
    bg.addColorStop(1, '#f4d484');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#e0684e';
    ctx.beginPath(); ctx.arc(102, 128, 66, 0, Math.PI * 2); ctx.fill();
    // Stylized sparkling soda bubbles
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    for (const [bx, by, br] of [[78, 96, 12], [116, 84, 8], [132, 146, 10], [84, 156, 7]]) {
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#fefbf0';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('RAMUNE', 188, 120);
    ctx.fillStyle = '#2e5d6b';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('SUMMER CIDER', 192, 162);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#586e66';
    ctx.fillText('MIDORIGAOKA 1998', 194, 198);

    ctx.strokeStyle = '#995238';
    ctx.lineWidth = 14;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    for (let i = 0; i < 75; i++) {
      ctx.fillStyle = rng() > 0.45 ? 'rgba(138, 74, 46, 0.32)' : 'rgba(84, 138, 68, 0.30)';
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 6 + rng() * 18, 0, Math.PI * 2); ctx.fill();
    }
  }, 1, 1);

  // 11. Japanese Bus Stop Enamel Sign (Hand-drawn crisp bus icon + BUS STOP, zero tofu!)
  textures.busStopSign = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1010);
    ctx.fillStyle = '#f2ede0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3074aa';
    ctx.fillRect(0, 0, w, 102);
    ctx.fillStyle = '#df5440';
    ctx.fillRect(0, 102, w, 14);

    // Crisp vector bus silhouette icon inside the blue header!
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(82, 24, 92, 54);
    ctx.fillStyle = '#3074aa';
    ctx.fillRect(90, 32, 34, 24);
    ctx.fillRect(132, 32, 34, 24);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(98, 82, 9, 0, Math.PI * 2); ctx.arc(158, 82, 9, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#243844';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BUS STOP', 128, 162);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#4f6268';
    ctx.fillText('NO. 07', 128, 200);

    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = `rgba(146, 68, 38, ${0.24 + rng() * 0.42})`;
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 5 + rng() * 16, 0, Math.PI * 2); ctx.fill();
    }
  }, 1, 1);

  // 12. Banyan Tree Bark Texture
  textures.barkBanyan = makeCanvasTex(256, 512, (ctx, w, h) => {
    const rng = mulberry32(1111);
    ctx.fillStyle = '#7c6a5a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 115; i++) {
      const x = rng() * w;
      ctx.strokeStyle = rng() > 0.45 ? 'rgba(52, 42, 36, 0.56)' : 'rgba(154, 138, 118, 0.36)';
      ctx.lineWidth = 2 + rng() * 6;
      ctx.beginPath(); ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 32) ctx.lineTo(x + Math.sin(y * 0.03 + i) * 7, y);
      ctx.stroke();
    }
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = `rgba(74, 140, 62, ${0.30 + rng() * 0.38})`;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 6 + rng() * 14, 14 + rng() * 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2, 3);

  // 13. ULTRA-LUSH Painterly Anime Banyan Leaf-Bunch Cluster Texture (36 overlapping crisp leaves!)
  textures.leafCluster = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1212);
    ctx.clearRect(0, 0, w, h);
    // Back layer (rich jade-emerald inner depth) -> Front layer (bright sunlit chartreuse tips!)
    for (let i = 0; i < 38; i++) {
      const layer = i / 38;
      const ang = rng() * Math.PI * 2;
      const dist = layer < 0.3 ? rng() * 32 : 24 + rng() * 68;
      const lx = w * 0.5 + Math.cos(ang) * dist;
      const ly = h * 0.5 + Math.sin(ang) * dist;
      const rx = 24 + rng() * 20;
      const ry = 14 + rng() * 11;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + (rng() - 0.5) * 0.85);
      const bright = 0.66 + layer * 0.34;
      const r = Math.round(188 * bright + layer * 38);
      const g = Math.round(234 * bright + layer * 20);
      const b = Math.round(162 * bright);
      ctx.fillStyle = `rgb(${Math.min(255, r)}, ${Math.min(255, g)}, ${Math.min(255, b)})`;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.quadraticCurveTo(0, -ry * 1.38, rx, 0);
      ctx.quadraticCurveTo(0, ry * 1.38, -rx, 0);
      ctx.closePath();
      ctx.fill();
      // Subtle leaf midrib
      ctx.strokeStyle = 'rgba(255, 255, 220, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-rx * 0.65, 0); ctx.lineTo(rx * 0.72, 0); ctx.stroke();
      ctx.restore();
    }
  }, 1, 1);

  // 14. Vibrant Bougainvillea Blossom Cluster Texture (三角梅)
  textures.bougainvillea = makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = mulberry32(1313);
    ctx.clearRect(0, 0, w, h);
    const petals = ['#eb4474', '#f6688e', '#dc3462', '#ff8aa6', '#cc2c5a'];
    for (let i = 0; i < 32; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * 84;
      const x = w * 0.5 + Math.cos(ang) * dist;
      const y = h * 0.5 + Math.sin(ang) * dist;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = petals[Math.floor(rng() * petals.length)];
      for (let b = 0; b < 3; b++) {
        ctx.rotate((Math.PI * 2) / 3);
        ctx.beginPath(); ctx.ellipse(10, 0, 13, 8.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#fff5be';
      ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }, 1, 1);

  // 15. Interior Wall Clock Face
  textures.clockFace = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f6efd9';
    ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a3d32';
    ctx.lineWidth = 10;
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = '#383028';
      ctx.lineWidth = i % 3 === 0 ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
      ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
      ctx.stroke();
    }
    ctx.strokeStyle = '#2c2520';
    ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(188, 146); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(76, 186); ctx.stroke();
  }, 1, 1);

  // 16. Nostalgic Anime Landscape Framed Painting
  textures.painting = makeCanvasTex(256, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#58ace2');
    g.addColorStop(0.55, '#d6f0f5');
    g.addColorStop(0.56, '#3486b6');
    g.addColorStop(1, '#266286');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(82, 68, 30, 0, Math.PI * 2);
    ctx.arc(114, 62, 36, 0, Math.PI * 2);
    ctx.arc(146, 70, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4e9c63';
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.quadraticCurveTo(64, 96, 130, 128); ctx.lineTo(0, 128); ctx.fill();
  }, 1, 1);

  // 17. Newsstand Vintage Sign Texture (Zero tofu!)
  textures.kioskSign = makeCanvasTex(256, 128, (ctx, w, h) => {
    const rng = mulberry32(1616);
    ctx.fillStyle = '#2b6a5e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f2e6c6';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#f8f1da';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEWS & MAG', 128, 64);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#f2cc68';
    ctx.fillText('KIOSK  BOOKS', 128, 98);
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = `rgba(145, 72, 42, ${0.22 + rng() * 0.35})`;
      ctx.beginPath(); ctx.arc(rng() * w, rng() * h, 4 + rng() * 14, 0, Math.PI * 2); ctx.fill();
    }
  }, 1, 1);

  return textures;
}
