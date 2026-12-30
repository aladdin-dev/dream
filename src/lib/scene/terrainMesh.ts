import * as THREE from 'three';
import { RIVER } from './config';
import { fbm, riverHalfWidth, riverX, sampleTerrain, smoothstep, valueNoise } from './terrain';

const C = (hex: string) => new THREE.Color(hex);

const PALETTE = {
  homeGrass: [C('#79b958'), C('#8bc965'), C('#6cad52'), C('#99cf6c')],
  mountGrass: [C('#60994d'), C('#76ad57'), C('#86b961'), C('#548b48')],
  dryGrass: C('#a9b56a'),
  sandLight: C('#f4deb0'),
  sand: C('#ead09a'),
  sandWarm: C('#e1c389'),
  wetSand: C('#bfa577'),
  pebbleLight: C('#d9c8a7'),
  pebble: C('#c5b391'),
  pebbleDark: C('#a99a80'),
  rock: [C('#958976'), C('#827767'), C('#aa9e88'), C('#766d60')],
  rockWarm: C('#a89479'),
};

function mix(a: THREE.Color, b: THREE.Color, t: number): THREE.Color {
  return a.clone().lerp(b, t);
}

function mixMany(colors: readonly THREE.Color[], t: number): THREE.Color {
  const scaled = Math.max(0, Math.min(0.9999, t)) * (colors.length - 1);
  const i = Math.floor(scaled);
  return mix(colors[i], colors[i + 1], scaled - i);
}

/** Colour for one flat-shaded terrain triangle, decided at its centroid. */
function terrainFaceColor(x: number, z: number, normalY: number): THREE.Color {
  const info = sampleTerrain(x, z);
  const nA = fbm(x * 0.72 + 2.3, z * 0.72 - 3.1);
  const nB = valueNoise(x * 2.9 + 7.1, z * 2.9 + 1.7);

  // Wet rim right at the waterline.
  if (info.h < 0.08) return mix(PALETTE.wetSand, PALETTE.pebbleDark, nB * 0.35);

  // Pebble and sand margin along the river.
  if (info.riverDist > 0 && info.riverDist < 0.3 + nB * 0.12) {
    const t = info.riverDist / 0.36;
    return mix(mix(PALETTE.pebble, PALETTE.pebbleLight, nB), PALETTE.sand, t * 0.4);
  }

  if (info.lobe === 'home') {
    const sandThreshold = (0.93 - 0.265 * info.sea) + (nB - 0.5) * 0.055 + (nA - 0.5) * 0.03;
    const isSeawardSand = info.d > sandThreshold;
    const isLowSand = info.h < 0.14 + 0.05 * nB;
    if (isSeawardSand || isLowSand) {
      const p = PALETTE;
      if (info.h < 0.2 + nB * 0.06) return mix(PALETTE.wetSand, PALETTE.sand, 0.35 + nB * 0.25);
      if (nB > 0.82 && info.h > 0.3) return p.sandWarm;
      return mix(mix(p.sand, p.sandLight, nA), p.sandWarm, nB * 0.35);
    }
    // Lush low-poly lawn with sunny and shaded patches.
    const g = mixMany(PALETTE.homeGrass, nA * 0.8 + nB * 0.25);
    if (nB > 0.88) return mix(g, PALETTE.dryGrass, 0.22);
    return g;
  }

  // Mountain lobe: green meadows, heather and exposed stone crags.
  const slope = Math.sqrt(Math.max(0, 1 - normalY * normalY)) / Math.max(0.25, normalY);
  const rockScore =
    smoothstep(0.6, 1.12, slope) * 0.86 +
    smoothstep(4.1, 5.5, info.h) * 0.52 +
    (fbm(x * 1.15 + 5.2, z * 1.15 - 2.4) - 0.5) * 0.68;

  // Rocky shoreline on the exposed northern and western edges.
  if (info.d > 0.86) {
    if (info.sea > 0.5) return mix(PALETTE.pebble, PALETTE.sand, nA * 0.45);
    return mixMany(PALETTE.rock, nB);
  }

  if (info.h < 0.42) {
    return nB > 0.55 ? mix(PALETTE.pebbleLight, PALETTE.pebble, nA) : mix(PALETTE.rock[2], PALETTE.rock[0], nB);
  }

  if (rockScore > 0.83) {
    const r = mixMany(PALETTE.rock, nA * 0.75 + nB * 0.25);
    return info.h > 4.6 ? mix(r, PALETTE.rockWarm, 0.25) : r;
  }

  const g = mixMany(PALETTE.mountGrass, nA * 0.8 + nB * 0.3);
  const heather = smoothstep(0.62, 0.9, nB) * smoothstep(0.9, 2.2, info.h);
  return mix(g, PALETTE.dryGrass, heather * 0.42);
}

interface GridVertex {
  valid: boolean;
  lobe: 'home' | 'mount' | null;
  h: number;
}

/**
 * Faceted heightfield built directly from sampleTerrain.
 * Triangles are streamed into one non-indexed BufferGeometry for flat shading.
 */
export function createTerrainMesh(): THREE.Mesh {
  const step = 0.125;
  const xMin = -10.9;
  const xMax = 11.25;
  const zMin = -7.0;
  const zMax = 7.15;
  const nx = Math.ceil((xMax - xMin) / step);
  const nz = Math.ceil((zMax - zMin) / step);

  const grid: GridVertex[] = new Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = xMin + i * step;
      const z = zMin + j * step;
      const info = sampleTerrain(x, z);
      const valid = info.d <= 1.045 && info.d < 1.5 && info.riverDist > 0.035 && info.h > -0.02;
      grid[j * (nx + 1) + i] = { valid, lobe: valid ? info.lobe : null, h: info.h };
    }
  }

  const positions: number[] = [];
  const colors: number[] = [];

  const emitTriangle = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize();
    if (n.y < 0) n.negate();
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    const color = terrainFaceColor(cx, cz, Math.max(0.05, n.y));
    positions.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x0 = xMin + i * step;
      const x1 = x0 + step;
      const z0 = zMin + j * step;
      const z1 = z0 + step;
      const v00 = grid[j * (nx + 1) + i];
      const v10 = grid[j * (nx + 1) + i + 1];
      const v01 = grid[(j + 1) * (nx + 1) + i];
      const v11 = grid[(j + 1) * (nx + 1) + i + 1];
      if (!v00.valid || !v10.valid || !v01.valid || !v11.valid) continue;
      const lobe = v00.lobe;
      if (v10.lobe !== lobe || v01.lobe !== lobe || v11.lobe !== lobe) continue;

      const p00: [number, number, number] = [x0, v00.h, z0];
      const p10: [number, number, number] = [x1, v10.h, z0];
      const p01: [number, number, number] = [x0, v01.h, z1];
      const p11: [number, number, number] = [x1, v11.h, z1];

      // Alternate diagonals to avoid a visible directional grain.
      if ((i + j) % 2 === 0) {
        emitTriangle(p00, p01, p11);
        emitTriangle(p00, p11, p10);
      } else {
        emitTriangle(p00, p01, p10);
        emitTriangle(p10, p01, p11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'island-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/** Bright turquoise river ribbon that fills the carved channel. */
export function createRiver(timeUniform: { value: number }): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const segments = 130;
  const across = 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const zMin = RIVER.zMin;
  const zMax = RIVER.zMax;

  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const z = zMin + (zMax - zMin) * v;
    const xc = riverX(z);
    const half = riverHalfWidth(z) + 0.16;
    for (let j = 0; j <= across; j++) {
      const u = j / across;
      positions.push(xc + (u * 2 - 1) * half, 0.052, z);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + 1;
      const c = a + across + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uShallow: { value: new THREE.Color('#6fe3d2') },
      uMid: { value: new THREE.Color('#2cc4c7') },
      uDeep: { value: new THREE.Color('#159fb8') },
      uFoam: { value: new THREE.Color('#ffffff') },
      uGlint: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        wp.y += sin(wp.z * 7.0 - uTime * 2.0 + wp.x * 5.0) * 0.012;
        vUv = uv;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uMid;
      uniform vec3 uDeep;
      uniform vec3 uFoam;
      uniform float uGlint;
      varying vec2 vUv;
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

      void main() {
        vec2 p = vWorld.xz;
        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        float centre = smoothstep(0.0, 0.5, edgeDist);
        vec3 color = mix(uShallow, uMid, smoothstep(0.0, 0.38, centre));
        color = mix(color, uDeep, smoothstep(0.2, 0.5, centre) * 0.65);

        // Slow drifting current streaks.
        float n = vnoise(vec2(p.x * 4.2, p.y * 9.0 - uTime * 0.28));
        float streak = sin((vUv.y * 95.0) + p.x * 6.0 + n * 5.0 - uTime * 1.9);
        float glint = smoothstep(0.88, 0.995, streak) * (0.35 + 0.65 * n);
        float glint2 = smoothstep(0.94, 1.0, sin(vUv.y * 160.0 - p.x * 12.0 + uTime * 2.6 + n * 8.0));
        color += vec3(0.85, 0.97, 1.0) * (glint * 0.42 + glint2 * 0.25) * uGlint;

        // Soft moving bands.
        float caustic = vnoise(vec2(p.x * 5.0 + uTime * 0.35, p.y * 4.0 - uTime * 0.18));
        color += vec3(0.06, 0.16, 0.14) * smoothstep(0.62, 0.9, caustic);

        // Lace of white foam hugging each bank.
        float fn = vnoise(vec2(p.y * 16.0 - uTime * 0.55, p.x * 3.0));
        float fn2 = vnoise(vec2(p.y * 34.0 + uTime * 0.9, p.x * 8.0 + 4.0));
        float threshold = 0.075 + fn * 0.055 + 0.022 * sin(p.y * 12.0 - uTime * 2.2);
        float open = smoothstep(0.045, 0.10, vUv.y) * smoothstep(0.955, 0.90, vUv.y);
        float foam = smoothstep(threshold, threshold - 0.035, edgeDist);
        foam *= smoothstep(0.3, 0.7, fn2 + 0.42 * open) * open;
        // Thin contact line right at the edge for a crisp bank.
        foam = max(foam, smoothstep(0.028, 0.0, edgeDist) * open * 0.7);
        color = mix(color, uFoam, clamp(foam, 0.0, 1.0) * 0.88);

        // Fade gently where the river rejoins the sea.
        float alpha = smoothstep(0.0, 0.085, vUv.y) * smoothstep(1.0, 0.915, vUv.y);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'river';
  mesh.renderOrder = 1;
  return { mesh, material };
}
