import * as THREE from 'three';
import { RIVER } from './config';
import { WORLD_BOUNDS } from './terrain';
import { clamp, riverHalfWidth, riverX, sampleTerrain } from './terrain';
import { mulberry32, randomRange, mergeColored, trs, TAU } from './utils';

export interface EnvironmentHandles {
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  hemi: THREE.HemisphereLight;
  ambient: THREE.AmbientLight;
  sky: THREE.Mesh;
  ocean: THREE.Mesh;
  oceanMaterial: THREE.ShaderMaterial;
  skyMaterial: THREE.ShaderMaterial;
  cloudGroup: THREE.Group;
  cloudMaterial: THREE.MeshStandardMaterial;
  /** Fog colour and density for the current mix (0 — day, 1 — moonlit night). */
  fogColor: THREE.Color;
  fogDensity: number;
  exposure: number;
  setNight: (mix: number) => void;
  update: (time: number, dt: number) => void;
}

type Palette = {
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  skyHorizonWarm: THREE.Color;
  skySun: THREE.Color;
  skyBelow: THREE.Color;
  oceanDeep: THREE.Color;
  oceanMid: THREE.Color;
  oceanShallow: THREE.Color;
  oceanFoam: THREE.Color;
  oceanHorizon: THREE.Color;
  oceanSpec: THREE.Color;
  sunLight: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  ambientColor: THREE.Color;
  fogColor: THREE.Color;
  cloudColor: THREE.Color;
  cloudEmissive: THREE.Color;
  oceanGlint: number;
  sunIntensity: number;
  hemiIntensity: number;
  ambientIntensity: number;
  fogDensity: number;
  exposure: number;
  cloudEmissiveIntensity: number;
  stars: number;
  disc: number;
};

const C = (hex: string): THREE.Color => new THREE.Color(hex);

/** Sunlit palette. The horizon is deliberately bluer and cleaner than before
 *  so the air feels crisp rather than hazy. */
const DAY: Palette = {
  skyZenith: C('#3d92dc'),
  skyHorizon: C('#bfe3f7'),
  skyHorizonWarm: C('#c6e7f8'),
  skySun: C('#fff1ce'),
  skyBelow: C('#b2dcef'),
  oceanDeep: C('#0d5b91'),
  oceanMid: C('#178fb9'),
  oceanShallow: C('#50d6cb'),
  oceanFoam: C('#ffffff'),
  oceanHorizon: C('#bfe3f7'),
  oceanSpec: C('#fff1cc'),
  sunLight: C('#fff0cf'),
  hemiSky: C('#d6efff'),
  hemiGround: C('#b9a47d'),
  ambientColor: C('#d8ecff'),
  fogColor: C('#bfe3f7'),
  cloudColor: C('#ffffff'),
  cloudEmissive: C('#fff4df'),
  oceanGlint: 0.55,
  sunIntensity: 2.65,
  hemiIntensity: 1.05,
  ambientIntensity: 0.16,
  fogDensity: 0.0004,
  exposure: 1.06,
  cloudEmissiveIntensity: 0.22,
  stars: 0,
  disc: 1,
};

/** Moonlit palette: silver-blue light from a moon above the island (the moon
 *  itself is intentionally not drawn), warm windows, deep indigo water. */
const NIGHT: Palette = {
  skyZenith: C('#020714'),
  skyHorizon: C('#14294b'),
  skyHorizonWarm: C('#27395f'),
  skySun: C('#8faee2'),
  skyBelow: C('#081326'),
  oceanDeep: C('#071d40'),
  oceanMid: C('#0e3b6a'),
  oceanShallow: C('#257c98'),
  oceanFoam: C('#c6d8f0'),
  oceanHorizon: C('#122544'),
  oceanSpec: C('#98b4e4'),
  sunLight: C('#bdd5ff'),
  hemiSky: C('#3e5791'),
  hemiGround: C('#1c2339'),
  ambientColor: C('#627cb5'),
  fogColor: C('#0f1e38'),
  cloudColor: C('#43587c'),
  cloudEmissive: C('#18243f'),
  oceanGlint: 0.46,
  sunIntensity: 1.72,
  hemiIntensity: 0.74,
  ambientIntensity: 0.24,
  fogDensity: 0.0012,
  exposure: 1.0,
  cloudEmissiveIntensity: 0.1,
  stars: 1,
  disc: 0,
};

function mixC(target: THREE.Color, a: THREE.Color, b: THREE.Color, t: number): void {
  target.copy(a).lerp(b, t);
}

/** Sample the analytic terrain into a compact texture for the ocean shader. */
function createHeightMapTexture(): { texture: THREE.DataTexture; rect: THREE.Vector4 } {
  const W = 192;
  const H = 160;
  const { mapXMin, mapXMax, mapZMin, mapZMax } = WORLD_BOUNDS;
  const data = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const z = mapZMin + (j / (H - 1)) * (mapZMax - mapZMin);
    for (let i = 0; i < W; i++) {
      const x = mapXMin + (i / (W - 1)) * (mapXMax - mapXMin);
      let h = sampleTerrain(x, z).h;
      // The river is drawn by its own ribbon. Tell the ocean shader that the
      // channel and the first strip of bank are deep water, otherwise its
      // surf shader grows white crests and lacy foam along the river banks
      // and trails them out of the river mouths into the open sea.
      if (z > RIVER.zMin - 0.35 && z < RIVER.zMax + 0.35) {
        const alongRiver = Math.abs(x - riverX(z)) - (riverHalfWidth(z) + 0.3);
        if (alongRiver < 0) h = Math.min(h, -1.2);
      }
      // Encode [-1.2 .. +0.05] into 0..1; 8 bits are plenty for smooth shading.
      const encoded = clamp((clamp(h, -1.2, 0.05) + 1.2) / 1.25, 0, 1);
      data[j * W + i] = Math.round(encoded * 255);
    }
  }
  const texture = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return {
    texture,
    rect: new THREE.Vector4(mapXMin, mapZMin, 1 / (mapXMax - mapXMin), 1 / (mapZMax - mapZMin)),
  };
}

function createSky(sunDir: THREE.Vector3, timeUniform: { value: number }): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uZenith: { value: DAY.skyZenith.clone() },
      uHorizon: { value: DAY.skyHorizon.clone() },
      uHorizonWarm: { value: DAY.skyHorizonWarm.clone() },
      uSunColor: { value: DAY.skySun.clone() },
      uSunDir: { value: sunDir.clone() },
      uBelow: { value: DAY.skyBelow.clone() },
      uStars: { value: 0 },
      uDisc: { value: 1 },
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
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uHorizonWarm;
      uniform vec3 uBelow;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uStars;
      uniform float uDisc;
      varying vec3 vDir;

      float hash31(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        float grad = pow(clamp(y, 0.0, 1.0), 0.4);
        vec3 col = mix(uHorizon, uZenith, grad);
        col = mix(col, uBelow, smoothstep(0.0, -0.16, y));

        vec3 flatDir = normalize(vec3(d.x, 0.0001, d.z));
        vec3 flatSun = normalize(vec3(uSunDir.x, 0.0001, uSunDir.z));
        float towardSun = pow(max(dot(flatDir, flatSun), 0.0), 3.0);
        float lowSky = pow(1.0 - clamp(abs(y), 0.0, 1.0), 5.0);
        col = mix(col, uHorizonWarm, clamp(lowSky * (0.22 + 0.68 * towardSun), 0.0, 1.0));

        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        // Soft atmospheric glow; the crisp solar disc is hidden at night.
        col += uSunColor * (pow(sd, 6.0) * 0.10 + pow(sd, 42.0) * 0.24);
        col += uSunColor * smoothstep(0.99935, 0.99985, sd) * 1.6 * uDisc;

        // Faint star dust appears only in the night sky.
        if (uStars > 0.001) {
          vec3 sp = d * 190.0;
          vec3 cell = floor(sp);
          float h = hash31(cell);
          vec3 f = fract(sp) - 0.5;
          float twinkle = 0.7 + 0.3 * sin(uTime * (1.2 + h * 2.2) + h * 39.0);
          float star = step(0.9952, h) * smoothstep(0.12, 0.012, length(f)) * twinkle;
          col += vec3(0.78, 0.86, 1.0) * star * uStars * smoothstep(0.03, 0.2, y) * 1.05;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const geo = new THREE.SphereGeometry(168, 40, 24);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'sky';
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  return { mesh, material };
}

function createOcean(timeUniform: { value: number }, sunDir: THREE.Vector3): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const { texture, rect } = createHeightMapTexture();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uMap: { value: texture },
      uMapRect: { value: rect },
      uSunDir: { value: sunDir.clone() },
      uGlintDir: { value: sunDir.clone() },
      uDeep: { value: DAY.oceanDeep.clone() },
      uMid: { value: DAY.oceanMid.clone() },
      uShallow: { value: DAY.oceanShallow.clone() },
      uFoam: { value: DAY.oceanFoam.clone() },
      uHorizon: { value: DAY.oceanHorizon.clone() },
      uSunColor: { value: DAY.oceanSpec.clone() },
      uGlint: { value: DAY.oceanGlint },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec4 uMapRect;
      uniform float uTime;
      uniform float uGlint;
      uniform vec3 uSunDir;
      uniform vec3 uGlintDir;
      uniform vec3 uDeep;
      uniform vec3 uMid;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      varying vec3 vWorld;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.55;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 3; i++) {
          s += a * vnoise(p);
          p = m * p + 11.7;
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec2 p = vWorld.xz;
        vec2 muv = (p - uMapRect.xy) * uMapRect.zw;
        vec2 inRect = step(vec2(0.0), muv) * step(muv, vec2(1.0));
        float mapValue = texture2D(uMap, clamp(muv, vec2(0.002), vec2(0.998))).r;
        float hs = (mapValue * 1.25 - 1.2) * inRect.x * inRect.y;
        float shoreDepth = max(-hs, 0.0) * inRect.x * inRect.y;
        float depth = mix(1.2, shoreDepth, inRect.x * inRect.y);

        float t = uTime;
        // The open ocean deepens away from the island so the lagoon stays bright.
        float openSea = smoothstep(10.5, 17.5, length(p - vec2(2.2, 0.2)));
        float colorDepth = mix(depth, 1.45, openSea);
        // Colour by water depth: brilliant lagoon turquoise fading to deep azure.
        float shallowT = exp(-colorDepth * 2.0);
        vec3 col = mix(uDeep, uMid, smoothstep(0.12, 0.62, shallowT));
        col = mix(col, uShallow, smoothstep(0.5, 0.96, shallowT));

        // Drifting ripples and bright caustic threads in the shallows.
        vec2 flow = vec2(t * 0.16, -t * 0.09);
        float n1 = vnoise(p * vec2(0.95, 1.45) + flow);
        float n2 = vnoise(p * vec2(2.0, 2.75) - flow * 1.7 + 7.3);
        float ripple = n1 * 0.62 + n2 * 0.38;
        col += (ripple - 0.5) * vec3(0.045, 0.085, 0.11);
        float threads = smoothstep(0.58, 0.84, fbm(p * vec2(2.2, 3.1) + vec2(t * 0.10, -t * 0.16)));
        col += vec3(0.12, 0.24, 0.2) * threads * smoothstep(0.25, 0.8, shallowT) * 0.72;

        // Analytic normal for sun / moon glints and sky reflection.
        vec2 gp = p * vec2(0.6, 0.85) + vec2(t * 0.38, -t * 0.21);
        float dx = cos(gp.x) * 0.07 + cos((gp.x + gp.y) * 1.7) * 0.035;
        float dz = cos(gp.y * 1.3) * 0.07 + cos((gp.x - gp.y) * 1.4) * 0.035;
        vec3 N = normalize(vec3(-dx, 1.0, -dz));
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(uGlintDir);
        vec3 H = normalize(L + V);
        float nh = max(dot(N, H), 0.0);
        // A narrow mirror highlight plus broken, elongated sparkles: at night
        // this reads as a soft silver path from the unseen moon, never as glare.
        float sparkleNoise = vnoise(p * vec2(11.0, 24.0) + vec2(t * 0.85, -t * 0.5));
        float sparkleMask = smoothstep(0.66, 0.88, sparkleNoise) * smoothstep(0.45, 0.74, vnoise(p * vec2(4.5, 6.5) + vec2(-t * 0.25, t * 0.15)));
        float spec = (pow(nh, 380.0) * 1.35 + pow(nh, 38.0) * sparkleMask * 0.42) * uGlint;
        col += uSunColor * spec;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, uHorizon, fres * 0.34);

        // ---- Surf -------------------------------------------------------
        // The foam phase depends on the depth texture, so crests genuinely
        // march from deeper water onto the beach and dissolve there.
        float fn = fbm(p * 2.15 + vec2(t * 0.11, -t * 0.06));
        float fnB = vnoise(p * 5.6 + vec2(-t * 0.33, t * 0.2));
        float fnC = vnoise(p * 12.5 + vec2(t * 0.22, t * 0.13));
        float nearShore = smoothstep(0.0, 0.025, shoreDepth) * (1.0 - smoothstep(0.58, 1.0, shoreDepth));

        float phase = shoreDepth * 18.0 - t * 2.25 + fn * 3.4;
        float waveCrest = smoothstep(0.32, 0.9, sin(phase));
        float surfFade = smoothstep(0.0, 0.055, shoreDepth) * (1.0 - smoothstep(0.42, 0.82, shoreDepth));
        float breakup = smoothstep(0.24, 0.63, fnB * 0.62 + fnC * 0.38 + 0.16 * sin(phase + 0.8));
        float foam = waveCrest * surfFade * (0.42 + 0.58 * breakup);

        // A crisp, slightly irregular lacy line on the waterline itself.
        float laceWidth = 0.055 + fn * 0.075;
        float lacePattern = smoothstep(0.26, 0.58, fnB * 0.6 + fnC * 0.5);
        float lace = smoothstep(laceWidth, laceWidth * 0.18, shoreDepth) * smoothstep(0.0, 0.018, shoreDepth) * lacePattern;
        foam = max(foam, lace * 0.95);
        foam *= nearShore;
        // Seaward sandy beaches get fuller rollers; rocky northern coves stay calmer.
        vec2 seaDir = normalize(vec2(0.55, 0.835));
        float seaward = smoothstep(-0.25, 0.9, dot(normalize(p - vec2(3.8, 0.6) + vec2(0.001)), seaDir));
        foam *= mix(0.4, 1.0, seaward);

        // Sparse far whitecaps keep the open sea alive without becoming noisy.
        float capField = smoothstep(0.83, 0.93, vnoise(p * 0.85 + vec2(-t * 0.06, t * 0.045)));
        float capShape = smoothstep(0.48, 0.92, vnoise(p * vec2(3.9, 2.6) + vec2(t * 0.11, -t * 0.07)));
        foam += capField * capShape * (1.0 - smoothstep(0.25, 0.62, shallowT)) * 0.2;
        foam = clamp(foam, 0.0, 1.0);
        col = mix(col, uFoam, foam * 0.96);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: false,
  });

  const geo = new THREE.CircleGeometry(WORLD_BOUNDS.plumeRadius, 128);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'ocean';
  mesh.position.y = 0;
  mesh.frustumCulled = false;
  return { mesh, material };
}

function createCloudGroup(): { group: THREE.Group; material: THREE.MeshStandardMaterial; update: (dt: number) => void } {
  const group = new THREE.Group();
  group.name = 'clouds';
  const rng = mulberry32(2027);
  const cloudMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
    emissive: DAY.cloudEmissive.clone(),
    emissiveIntensity: DAY.cloudEmissiveIntensity,
  });

  const definitions: Array<[number, number, number, number]> = [
    [-46, 27, -42, 1.0],
    [40, 23, -56, 1.1],
    [-68, 21, 18, 0.82],
    [58, 29, 8, 0.95],
    [4, 35, -98, 1.45],
    [82, 22, -30, 0.75],
  ];

  const drifters: Array<{ obj: THREE.Object3D; speed: number }> = [];
  for (const [x, y, z, scale] of definitions) {
    const parts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix: THREE.Matrix4 }[] = [];
    const puffs = 5 + Math.floor(rng() * 3);
    const span = 5.2 * scale;
    for (let i = 0; i < puffs; i++) {
      const t = puffs === 1 ? 0 : i / (puffs - 1);
      const px = (t - 0.5) * span * 1.45 + randomRange(rng, -0.6, 0.6);
      const py = Math.sin(t * Math.PI) * 1.1 * scale + randomRange(rng, -0.25, 0.2);
      const pz = randomRange(rng, -1.0, 1.0) * scale;
      const r = (1.05 + Math.sin(t * Math.PI) * 1.05 + rng() * 0.35) * scale;
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const tone = rng();
      const color = new THREE.Color().setHSL(0.09, 0.35, 0.93 - tone * 0.045);
      parts.push({
        geo,
        color,
        matrix: trs({ p: [px, py, pz], s: [r * 1.25, r * 0.7, r * 0.9], r: [rng() * 0.4, rng() * TAU, rng() * 0.3] }),
      });
    }
    const geo = mergeColored(parts, true);
    const mesh = new THREE.Mesh(geo, cloudMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = randomRange(rng, -0.3, 0.3);
    mesh.frustumCulled = false;
    group.add(mesh);
    drifters.push({ obj: mesh, speed: randomRange(rng, 0.25, 0.48) });
  }

  return {
    group,
    material: cloudMat,
    update: (dt: number) => {
      for (const d of drifters) {
        d.obj.position.x += d.speed * dt;
        if (d.obj.position.x > 135) d.obj.position.x = -135;
      }
    },
  };
}

export function createEnvironment(timeUniform: { value: number }): EnvironmentHandles {
  const dayDir = new THREE.Vector3(-0.52, 0.68, 0.52).normalize();
  // Daytime water gets its own sparkling path within the opening view, just
  // like the night glint, without brightening the whole sea into haze.
  const dayGlintDir = new THREE.Vector3(-0.85, 1.0, -0.85).normalize();
  // The invisible moon sits high above the island, slightly towards the viewer.
  const nightDir = new THREE.Vector3(0.2, 0.86, 0.48).normalize();
  // The water's reflection highlight uses the mirror direction that lays a soft
  // silver path across the bay in the opening view (the moon itself is not drawn).
  const nightGlintDir = new THREE.Vector3(-1.1, 1.0, -0.9).normalize();
  const sunDir = dayDir.clone();

  const hemi = new THREE.HemisphereLight(DAY.hemiSky.clone(), DAY.hemiGround.clone(), DAY.hemiIntensity);
  hemi.position.set(0, 30, 0);

  const ambient = new THREE.AmbientLight(DAY.ambientColor.clone(), DAY.ambientIntensity);

  const sun = new THREE.DirectionalLight(DAY.sunLight.clone(), DAY.sunIntensity);
  sun.position.copy(sunDir).multiplyScalar(42);
  sun.target.position.set(0, 1.2, 0.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 85;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;

  const sky = createSky(sunDir, timeUniform);
  const ocean = createOcean(timeUniform, sunDir);
  ocean.material.uniforms.uGlintDir.value.copy(dayGlintDir);
  const clouds = createCloudGroup();

  const fogColor = DAY.fogColor.clone();
  let fogDensity = DAY.fogDensity;
  let exposure = DAY.exposure;

  const setNight = (mix: number): void => {
    const t = clamp(mix, 0, 1);
    sunDir.lerpVectors(dayDir, nightDir, t).normalize();
    sun.position.copy(sunDir).multiplyScalar(42);
    mixC(sun.color, DAY.sunLight, NIGHT.sunLight, t);
    sun.intensity = THREE.MathUtils.lerp(DAY.sunIntensity, NIGHT.sunIntensity, t);
    mixC(hemi.color, DAY.hemiSky, NIGHT.hemiSky, t);
    mixC(hemi.groundColor, DAY.hemiGround, NIGHT.hemiGround, t);
    hemi.intensity = THREE.MathUtils.lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, t);
    mixC(ambient.color, DAY.ambientColor, NIGHT.ambientColor, t);
    ambient.intensity = THREE.MathUtils.lerp(DAY.ambientIntensity, NIGHT.ambientIntensity, t);

    const su = sky.material.uniforms;
    mixC(su.uZenith.value, DAY.skyZenith, NIGHT.skyZenith, t);
    mixC(su.uHorizon.value, DAY.skyHorizon, NIGHT.skyHorizon, t);
    mixC(su.uHorizonWarm.value, DAY.skyHorizonWarm, NIGHT.skyHorizonWarm, t);
    mixC(su.uSunColor.value, DAY.skySun, NIGHT.skySun, t);
    mixC(su.uBelow.value, DAY.skyBelow, NIGHT.skyBelow, t);
    su.uSunDir.value.copy(sunDir);
    su.uStars.value = THREE.MathUtils.lerp(DAY.stars, NIGHT.stars, t);
    su.uDisc.value = THREE.MathUtils.lerp(DAY.disc, NIGHT.disc, t);

    const ou = ocean.material.uniforms;
    mixC(ou.uDeep.value, DAY.oceanDeep, NIGHT.oceanDeep, t);
    mixC(ou.uMid.value, DAY.oceanMid, NIGHT.oceanMid, t);
    mixC(ou.uShallow.value, DAY.oceanShallow, NIGHT.oceanShallow, t);
    mixC(ou.uFoam.value, DAY.oceanFoam, NIGHT.oceanFoam, t);
    mixC(ou.uHorizon.value, DAY.oceanHorizon, NIGHT.oceanHorizon, t);
    mixC(ou.uSunColor.value, DAY.oceanSpec, NIGHT.oceanSpec, t);
    ou.uSunDir.value.copy(sunDir);
    ou.uGlintDir.value.lerpVectors(dayGlintDir, nightGlintDir, t).normalize();
    ou.uGlint.value = THREE.MathUtils.lerp(DAY.oceanGlint, NIGHT.oceanGlint, t);

    mixC(clouds.material.color, DAY.cloudColor, NIGHT.cloudColor, t);
    mixC(clouds.material.emissive, DAY.cloudEmissive, NIGHT.cloudEmissive, t);
    clouds.material.emissiveIntensity = THREE.MathUtils.lerp(DAY.cloudEmissiveIntensity, NIGHT.cloudEmissiveIntensity, t);

    mixC(fogColor, DAY.fogColor, NIGHT.fogColor, t);
    fogDensity = THREE.MathUtils.lerp(DAY.fogDensity, NIGHT.fogDensity, t);
    exposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, t);
  };

  setNight(0);

  return {
    sun,
    sunDir,
    moonDir: nightDir,
    hemi,
    ambient,
    sky: sky.mesh,
    ocean: ocean.mesh,
    oceanMaterial: ocean.material,
    skyMaterial: sky.material,
    cloudGroup: clouds.group,
    cloudMaterial: clouds.material,
    fogColor,
    get fogDensity() {
      return fogDensity;
    },
    get exposure() {
      return exposure;
    },
    setNight,
    update: (_time: number, dt: number) => {
      clouds.update(dt);
    },
  };
}
