import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BEACH_LOUNGE, LIGHTHOUSE, MOUNTAIN_TRAIL } from './config';
import { distanceToPolyline, xzCurve } from './paths';
import { groundHeight, riverHalfWidth, riverX, sampleTerrain, terrainSlope } from './terrain';
import { col, mergeColored, MeshMerger, mulberry32, pick, randomRange, setShadows, TAU, trs } from './utils';

// ===========================================================================
// Rocks
// ===========================================================================

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function createRockGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Hash by quantised coordinates so duplicated vertices move together.
    const kx = Math.round(x * 1000) / 1000;
    const ky = Math.round(y * 1000) / 1000;
    const kz = Math.round(z * 1000) / 1000;
    const n = hash3(kx + seed * 3.1, ky - seed * 1.7, kz + seed * 0.9);
    const s = 0.82 + n * 0.34;
    pos.setXYZ(i, x * s * 1.05, y * s * 0.68, z * s * 0.95);
  }
  g.computeVertexNormals();
  return g;
}

export function createRocks(): THREE.Group {
  const rng = mulberry32(7301);
  const group = new THREE.Group();
  group.name = 'rocks';

  type RockSpot = { x: number; z: number; s: number; variant: number; color: string; emb: number; sink?: number };
  const spots: RockSpot[] = [];
  const rockColors = ['#9f9585', '#b3a58e', '#897f71', '#c2b49d', '#8f8677', '#a79b88'];

  // Riverbank pebbles, keeping clear of the bridge.
  for (let i = 0; i < 26; i++) {
    const z = randomRange(rng, -5.2, 5.4);
    if (z > 1.35 && z < 2.35) continue;
    const side = rng() > 0.5 ? 1 : -1;
    const x = riverX(z) + side * (riverHalfWidth(z) + randomRange(rng, 0.13, 0.42));
    const info = sampleTerrain(x, z);
    if (info.riverDist < 0.04 || info.h < 0.05) continue;
    spots.push({ x, z, s: randomRange(rng, 0.075, 0.17), variant: Math.floor(rng() * 3), color: pick(rng, rockColors), emb: 0.22 });
    if (spots.length >= 10) break;
  }

  // Scattered pebbles and coral-toned stones on the beach.
  let beachCount = 0;
  for (let i = 0; i < 60 && beachCount < 9; i++) {
    const x = randomRange(rng, 2.0, 8.9);
    const z = randomRange(rng, 5.0, 6.25);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'home' || info.sea < 0.6 || info.h < 0.05 || info.h > 1.25) continue;
    if (Math.abs(x - 5.1) < 0.45 && z > 4.7) continue;
    // Keep the beach podium footprint clear of loose stones.
    if (x > 2.45 && x < 4.75 && z > 4.8) continue;
    spots.push({ x, z, s: randomRange(rng, 0.055, 0.13), variant: Math.floor(rng() * 3), color: pick(rng, ['#cfbea0', '#bcae96', '#e0cfb2', '#b09c82']), emb: 0.2 });
    beachCount++;
  }

  // Mountain boulders.
  let mountCount = 0;
  for (let i = 0; i < 160 && mountCount < 14; i++) {
    const x = randomRange(rng, -8.8, -1.1);
    const z = randomRange(rng, -5.0, 5.0);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'mount' || info.d > 0.86 || info.h < 1.6 || info.riverDist < 0.55) continue;
    if (terrainSlope(x, z) > 1.7) continue;
    if (distanceToPolyline(x, z, trailPoly) < 0.48) continue;
    if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 1.0) continue;
    spots.push({ x, z, s: randomRange(rng, 0.13, 0.33), variant: Math.floor(rng() * 3), color: pick(rng, rockColors), emb: 0.3 });
    mountCount++;
  }
  // Outcrops near the summit, kept clear of the lighthouse plinth.
  spots.push({ x: -5.35, z: -0.22, s: 0.27, variant: 0, color: '#998f7e', emb: 0.35 });
  spots.push({ x: -4.32, z: -0.92, s: 0.22, variant: 2, color: '#b3a690', emb: 0.3 });
  // Drop any scattered summit rock that would clip the lighthouse pad.
  for (let i = spots.length - 1; i >= 0; i--) {
    if (Math.hypot(spots[i].x - LIGHTHOUSE.x, spots[i].z - LIGHTHOUSE.z) < 0.96) spots.splice(i, 1);
  }

  const geos = [createRockGeometry(1, 0), createRockGeometry(2, 1), createRockGeometry(3, 1)];
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, metalness: 0, flatShading: true });
  const buckets: Array<{ mats: THREE.Matrix4[]; cols: THREE.Color[] }> = [{ mats: [], cols: [] }, { mats: [], cols: [] }, { mats: [], cols: [] }];

  for (const r of spots) {
    const gy = groundHeight(r.x, r.z);
    const dummy = new THREE.Object3D();
    dummy.position.set(r.x, gy + r.s * 0.72 * r.emb, r.z);
    dummy.rotation.set(randomRange(rng, -0.25, 0.25), rng() * TAU, randomRange(rng, -0.25, 0.25));
    dummy.scale.set(r.s * randomRange(rng, 0.9, 1.15), r.s, r.s * randomRange(rng, 0.85, 1.1));
    dummy.updateMatrix();
    buckets[r.variant].mats.push(dummy.matrix.clone());
    buckets[r.variant].cols.push(col(r.color).multiplyScalar(randomRange(rng, 0.92, 1.06)));
  }

  buckets.forEach((b, i) => {
    if (!b.mats.length) return;
    const mesh = new THREE.InstancedMesh(geos[i], mat, b.mats.length);
    b.mats.forEach((m, k) => mesh.setMatrixAt(k, m));
    b.cols.forEach((c, k) => mesh.setColorAt(k, c));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `rocks-${i}`;
    group.add(mesh);
  });

  return group;
}

const trailCurve = xzCurve(MOUNTAIN_TRAIL);
const trailPoly: [number, number][] = trailCurve.getSpacedPoints(30).map((p) => [p.x, p.z]);

// ===========================================================================
// Lookout bench on the mountain
// ===========================================================================

export function createLookoutBench(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'lookout-bench';
  const bx = -5.24;
  const bz = 1.42;
  const gy = groundHeight(bx, bz);
  group.position.set(bx, gy, bz);
  // Look towards the house and bay.
  group.rotation.y = Math.atan2(3.85 - bx, 0.1 - bz);

  const bucket = new MeshMerger();
  const stone = new THREE.MeshStandardMaterial({ color: '#c8bca7', roughness: 0.92 });
  const white = new THREE.MeshStandardMaterial({ color: '#f7efe0', roughness: 0.76 });
  const woodA = new THREE.MeshStandardMaterial({ color: '#b47e4c', roughness: 0.8 });
  const woodB = new THREE.MeshStandardMaterial({ color: '#c28e59', roughness: 0.8 });

  // Level stone platform.
  bucket.place(new RoundedBoxGeometry(1.34, 0.18, 0.78, 2, 0.055), stone, { p: [0, 0.02, -0.02] });

  const y0 = 0.11; // top of the stone pad
  // White supports.
  for (const lx of [-0.42, 0.42]) {
    bucket.place(new THREE.BoxGeometry(0.075, 0.4, 0.075), white, { p: [lx, y0 + 0.2, 0.14] });
    bucket.place(new THREE.BoxGeometry(0.075, 0.84, 0.075), white, { p: [lx, y0 + 0.42, -0.19], r: [-0.13, 0, 0] });
    bucket.place(new THREE.BoxGeometry(0.075, 0.085, 0.4), white, { p: [lx, y0 + 0.47, -0.02] });
  }
  // Seat slats.
  for (let i = 0; i < 3; i++) {
    bucket.place(new THREE.BoxGeometry(1.02, 0.052, 0.105), i === 1 ? woodB : woodA, { p: [0, y0 + 0.4, 0.12 - i * 0.125] });
  }
  // Back slats.
  for (let i = 0; i < 2; i++) {
    bucket.place(new THREE.BoxGeometry(1.02, 0.11, 0.048), i === 0 ? woodB : woodA, {
      p: [0, y0 + 0.62 + i * 0.17, -0.27 - i * 0.022],
      r: [-0.13, 0, 0],
    });
  }
  const built = bucket.build('bench-materials');
  setShadows(built, true, true);
  group.add(built);
  return group;
}

// ===========================================================================
// Beach loungers and striped parasol
// ===========================================================================

function buildLounger(bucket: MeshMerger, mats: { frame: THREE.Material; cushion: THREE.Material; pillow: THREE.Material }): void {
  // Legs sink below local zero so the chair sits on the sloping beach.
  for (const [lx, lz] of [
    [-0.23, -0.46],
    [0.23, -0.46],
    [-0.23, 0.5],
    [0.23, 0.5],
  ] as const) {
    bucket.place(new THREE.BoxGeometry(0.055, 0.36, 0.055), mats.frame, { p: [lx, 0.12, lz] });
  }
  // Frame rails.
  for (const lx of [-0.24, 0.24]) {
    bucket.place(new THREE.BoxGeometry(0.05, 0.085, 1.2), mats.frame, { p: [lx, 0.3, 0.02] });
  }
  bucket.place(new THREE.BoxGeometry(0.56, 0.08, 0.055), mats.frame, { p: [0, 0.3, -0.57] });
  bucket.place(new THREE.BoxGeometry(0.56, 0.08, 0.055), mats.frame, { p: [0, 0.3, 0.59] });
  // Seat cushion.
  bucket.place(new RoundedBoxGeometry(0.5, 0.075, 0.8, 2, 0.035), mats.cushion, { p: [0, 0.36, 0.17] });
  // Backrest.
  bucket.place(new RoundedBoxGeometry(0.5, 0.075, 0.58, 2, 0.035), mats.cushion, { p: [0, 0.57, -0.4], r: [0.82, 0, 0] });
  bucket.place(new RoundedBoxGeometry(0.38, 0.085, 0.19, 2, 0.035), mats.pillow, { p: [0, 0.72, -0.53], r: [0.82, 0, 0] });
}

function umbrellaCanopyGeometry(): THREE.BufferGeometry {
  const sides = 10;
  const R = 0.98;
  const H = 0.36;
  const positions: number[] = [];
  const colors: number[] = [];
  const cA = new THREE.Color('#2d8f9a');
  const cB = new THREE.Color('#fbf1dc');
  const cA2 = new THREE.Color('#257c87');
  const cB2 = new THREE.Color('#eadcc2');
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * TAU;
    const a1 = ((i + 1) / sides) * TAU;
    const midA = (a0 + a1) / 2;
    const rim0 = new THREE.Vector3(Math.cos(a0) * R, -H, Math.sin(a0) * R);
    const rim1 = new THREE.Vector3(Math.cos(a1) * R, -H, Math.sin(a1) * R);
    const mid = new THREE.Vector3(Math.cos(midA) * (R * 0.5), -H * 0.34, Math.sin(midA) * (R * 0.5));
    const apex = new THREE.Vector3(0, 0, 0);
    const topColor = i % 2 === 0 ? cA : cB;
    const lowerColor = i % 2 === 0 ? cA2 : cB2;
    // Upper panel (apex, halfway sag, corners).
    positions.push(apex.x, apex.y, apex.z, rim0.x, rim0.y, rim0.z, mid.x, mid.y, mid.z);
    colors.push(topColor.r, topColor.g, topColor.b, topColor.r, topColor.g, topColor.b, topColor.r, topColor.g, topColor.b);
    positions.push(apex.x, apex.y, apex.z, mid.x, mid.y, mid.z, rim1.x, rim1.y, rim1.z);
    colors.push(topColor.r, topColor.g, topColor.b, topColor.r, topColor.g, topColor.b, topColor.r, topColor.g, topColor.b);
    // Scalloped valance hanging from the rim.
    const drop = 0.075;
    const v0 = rim0.clone().add(new THREE.Vector3(0, -drop, 0));
    const v1 = rim1.clone().add(new THREE.Vector3(0, -drop, 0));
    positions.push(rim0.x, rim0.y, rim0.z, v0.x, v0.y, v0.z, rim1.x, rim1.y, rim1.z);
    colors.push(lowerColor.r, lowerColor.g, lowerColor.b, lowerColor.r, lowerColor.g, lowerColor.b, lowerColor.r, lowerColor.g, lowerColor.b);
    positions.push(rim1.x, rim1.y, rim1.z, v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
    colors.push(lowerColor.r, lowerColor.g, lowerColor.b, lowerColor.r, lowerColor.g, lowerColor.b, lowerColor.r, lowerColor.g, lowerColor.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createBeachLounge(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'beach-lounge';
  const frame = new THREE.MeshStandardMaterial({ color: '#fbf5e8', roughness: 0.75 });
  const cushion = new THREE.MeshStandardMaterial({ color: '#2f8f9a', roughness: 0.9 });
  const pillow = new THREE.MeshStandardMaterial({ color: '#f7efdd', roughness: 0.92 });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#8a6543', roughness: 0.88 });
  const slatMat = new THREE.MeshStandardMaterial({ color: '#c99a66', roughness: 0.82 });

  // The beach slopes by more than a metre under the loungers, so they stand
  // on one shared level wooden podium. Its top clears the highest terrain
  // point in the (rotated) footprint; its solid base is sunk below the lowest
  // point, so no corner can ever float. Both loungers and the parasol are
  // children of this platform and rest on the same deck surface (y = 0).
  const deckX = BEACH_LOUNGE.x;
  const deckZ = BEACH_LOUNGE.z;
  const deckYaw = BEACH_LOUNGE.yaw;
  const halfW = BEACH_LOUNGE.halfW;
  const halfD = BEACH_LOUNGE.halfD;
  const cos = Math.cos(deckYaw);
  const sin = Math.sin(deckYaw);
  let maxGround = -Infinity;
  let minGround = Infinity;
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      const lx = (i / 6 - 0.5) * 2 * halfW;
      const lz = (j / 6 - 0.5) * 2 * halfD;
      const g = groundHeight(deckX + lx * cos + lz * sin, deckZ - lx * sin + lz * cos);
      maxGround = Math.max(maxGround, g);
      minGround = Math.min(minGround, g);
    }
  }
  const deckTop = maxGround + 0.14;
  const deck = new THREE.Group();
  deck.name = 'beach-podium';
  deck.position.set(deckX, deckTop, deckZ);
  deck.rotation.y = deckYaw;
  group.add(deck);

  const platform = new MeshMerger();
  const slatCount = 8;
  const slatGap = 0.012;
  const slatW = (2 * halfW - slatGap * (slatCount - 1)) / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const x = -halfW + slatW / 2 + i * (slatW + slatGap);
    platform.place(new RoundedBoxGeometry(slatW, 0.05, 2 * halfD - 0.06, 2, 0.012), slatMat, { p: [x, -0.025, 0] });
  }
  // Dark skirt / plinth. Local y = 0 is the deck surface; the base top sits
  // just under the slats and its bottom is buried below the lowest ground.
  const baseTop = -0.045;
  const baseBottom = minGround - 0.3 - deckTop;
  const baseH = baseTop - baseBottom;
  platform.place(new THREE.BoxGeometry(2 * halfW + 0.02, baseH, 2 * halfD + 0.02), baseMat, {
    p: [0, (baseTop + baseBottom) / 2, 0],
  });
  const deckMesh = platform.build('beach-podium-materials');
  deckMesh.name = 'beach-podium-mesh';
  setShadows(deckMesh, true, true);
  deck.add(deckMesh);

  // Two parallel loungers, left one shifted slightly left of its old spot.
  const chairs: Array<[number, number]> = [
    [-0.41, -0.06],
    [0.36, -0.06],
  ];
  for (const [x, z] of chairs) {
    const bucket = new MeshMerger();
    buildLounger(bucket, { frame, cushion, pillow });
    const g = bucket.build('lounger');
    setShadows(g, true, true);
    // The leg bottoms sit 0.06 below the lounger origin, so placing the
    // origin on the deck surface embeds them 6 cm into the slats.
    g.position.set(x, 0, z);
    deck.add(g);
  }

  // Parasol: pole base stands on the same deck, between the loungers.
  const ub = new MeshMerger();
  const poleMat = new THREE.MeshStandardMaterial({ color: '#f7efe0', roughness: 0.55, metalness: 0.1 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.28, metalness: 0.68 });
  ub.place(new THREE.CylinderGeometry(0.028, 0.034, 2.18, 8), poleMat, { p: [0, 1.07, 0] });
  ub.place(new THREE.CylinderGeometry(0.16, 0.2, 0.11, 10), poleMat, { p: [0, 0.02, 0] });
  ub.place(new THREE.SphereGeometry(0.045, 8, 6), brassMat, { p: [0, 2.22, 0] });
  ub.place(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6), poleMat, { p: [0, 2.3, 0] });
  const built = ub.build('parasol-frame');
  setShadows(built, true, true);
  const wrapper = new THREE.Group();
  wrapper.add(built);
  const canopyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const canopy = new THREE.Mesh(umbrellaCanopyGeometry(), canopyMat);
  canopy.position.set(0, 2.1, 0);
  canopy.rotation.set(0.05, 0.35, -0.06);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  wrapper.add(canopy);
  wrapper.position.set(-0.02, 0, 0.3);
  deck.add(wrapper);

  return group;
}

// ===========================================================================
// Chimney smoke
// ===========================================================================

export interface SmokeHandles {
  points: THREE.Points;
  update: (time: number) => void;
  setPixelRatio: (dpr: number) => void;
}

export function createChimneySmoke(origin: THREE.Vector3): SmokeHandles {
  const count = 16;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const phases: number[] = [];
  const lifetimes: number[] = [];
  const rng = mulberry32(991);
  for (let i = 0; i < count; i++) {
    phases.push(i / count + rng() * 0.03);
    lifetimes.push(randomRange(rng, 4.6, 6.4));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.boundingSphere = new THREE.Sphere(origin.clone().add(new THREE.Vector3(0.4, 1.0, 0)), 3.2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#fdfbf5') },
      uScale: { value: 620 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      uniform float uScale;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / max(1.0, -mv.z);
        vAlpha = aAlpha;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        float a = smoothstep(0.5, 0.08, r) * vAlpha;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.name = 'chimney-smoke';

  const update = (time: number): void => {
    for (let i = 0; i < count; i++) {
      const life = lifetimes[i];
      const age = ((time / life + phases[i]) % 1 + 1) % 1;
      const sway = age * 5.2 + phases[i] * 7.3 + time * 0.18;
      positions[i * 3] = origin.x + age * 0.95 + Math.sin(sway) * 0.12 * age;
      positions[i * 3 + 1] = origin.y + age * 2.35 + Math.cos(sway * 0.8) * 0.05;
      positions[i * 3 + 2] = origin.z + age * 0.2 + Math.sin(sway * 1.2) * 0.16 * age;
      sizes[i] = 0.2 + age * 0.78;
      alphas[i] = Math.pow(Math.sin(Math.PI * Math.min(1, age * 1.02)), 0.85) * 0.56 * (1 - age * 0.3);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  };
  update(0);

  return {
    points,
    update,
    setPixelRatio: (dpr: number) => {
      material.uniforms.uScale.value = 660 * dpr;
    },
  };
}

// ===========================================================================
// Seagulls gliding around the island
// ===========================================================================

export interface BirdsHandles {
  group: THREE.Group;
  update: (time: number) => void;
}

export function createBirds(): BirdsHandles {
  const group = new THREE.Group();
  group.name = 'seagulls';
  const rng = mulberry32(8301);

  // Swept, tapered gull wings with slate-grey outer feathers. The darker tips
  // read clearly against both bright day water and the moonlit night sea.
  const makeWingGeo = (side: number): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    const v: Record<'rootLead' | 'rootTrail' | 'wristLead' | 'wristTrail' | 'tip', [number, number, number]> = {
      rootLead: [0.17, 0, 0.0],
      rootTrail: [-0.14, 0, 0.0],
      wristLead: [0.15, 0.015, 0.42],
      wristTrail: [-0.11, 0.01, 0.45],
      tip: [-0.24, 0.0, 1.02],
    };
    const cBody = new THREE.Color('#f1f4f6');
    const cInner = new THREE.Color('#cdd8e0');
    const cOuter = new THREE.Color('#7d92a2');
    const cTip = new THREE.Color('#273846');
    const tris: Array<[number[], number[], number[], THREE.Color, THREE.Color, THREE.Color]> = [
      [v.rootLead, v.rootTrail, v.wristLead, cBody, cInner, cBody],
      [v.wristLead, v.rootTrail, v.wristTrail, cBody, cInner, cOuter],
      [v.wristLead, v.wristTrail, v.tip, cBody, cOuter, cTip],
    ];
    const pos: number[] = [];
    const colors: number[] = [];
    for (const [a, b, c, ca, cb, cc] of tris) {
      pos.push(a[0], a[1], a[2] * side, b[0], b[1], b[2] * side, c[0], c[1], c[2] * side);
      colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  };
  const wingGeoR = makeWingGeo(1);
  const wingGeoL = makeWingGeo(-1);

  const bodyGeo = new THREE.SphereGeometry(0.5, 6, 4);
  bodyGeo.scale(0.38, 0.11, 0.115);
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.16, 0, 0, -0.34, 0.015, 0.1, -0.34, 0.015, -0.1], 3));
  const tailGray = new THREE.Color('#b4c1cb');
  tailGeo.setAttribute('color', new THREE.Float32BufferAttribute([tailGray.r, tailGray.g, tailGray.b, tailGray.r, tailGray.g, tailGray.b, tailGray.r, tailGray.g, tailGray.b], 3));
  tailGeo.computeVertexNormals();

  const wingMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, flatShading: true });
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#e8edf0', roughness: 0.78, flatShading: true });

  interface Bird {
    rig: THREE.Group;
    left: THREE.Mesh;
    right: THREE.Mesh;
    radius: number;
    cx: number;
    cz: number;
    height: number;
    speed: number;
    dir: number;
    phase: number;
    a0: number;
    bScale: number;
  }
  const birds: Bird[] = [];
  const count = 4;
  for (let i = 0; i < count; i++) {
    const rig = new THREE.Group();
    rig.rotation.order = 'YXZ';
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const tail = new THREE.Mesh(tailGeo, wingMat);
    const left = new THREE.Mesh(wingGeoL, wingMat);
    const right = new THREE.Mesh(wingGeoR, wingMat);
    rig.add(body, tail, left, right);
    const s = randomRange(rng, 1.15, 1.52);
    rig.scale.setScalar(s);
    group.add(rig);
    birds.push({
      rig,
      left,
      right,
      radius: i === 0 ? 8.6 : i === 1 ? 10.8 : i === 2 ? 12.0 : 9.6,
      cx: i === 0 ? 0.8 : i === 1 ? 0.3 : i === 2 ? -0.2 : 1.0,
      cz: i === 0 ? 0.6 : i === 1 ? -0.2 : i === 2 ? 0.8 : 0.2,
      height: i === 0 ? 8.4 : i === 1 ? 9.4 : i === 2 ? 8.8 : 10.3,
      speed: randomRange(rng, 0.1, 0.17),
      dir: i % 2 === 0 ? 1 : -1,
      phase: rng() * TAU,
      a0: (i / count) * TAU + 0.6,
      bScale: 0.78 + rng() * 0.35,
    });
  }

  const update = (time: number): void => {
    for (const b of birds) {
      const a = b.a0 + b.dir * b.speed * time;
      const x = b.cx + Math.cos(a) * b.radius;
      const z = b.cz + Math.sin(a) * b.radius;
      const vx = -Math.sin(a) * b.dir;
      const vz = Math.cos(a) * b.dir;
      b.rig.position.set(x, b.height + Math.sin(time * 0.35 + b.phase) * 0.75, z);
      b.rig.rotation.set(0, Math.atan2(-vz, vx), 0);
      // Gentle banking around the forward (X) axis and a relaxed gull-like beat.
      b.rig.rotation.x = b.dir * 0.13;
      const flap = 0.14 + 0.26 * Math.sin(time * (3.2 + b.speed * 2) + b.phase);
      b.right.rotation.x = -flap;
      b.left.rotation.x = flap;
    }
  };
  update(0);
  return { group, update };
}

// ===========================================================================
// Butterflies dancing over the flowers
// ===========================================================================

export interface ButterflyHandles {
  group: THREE.Group;
  update: (time: number) => void;
}

function butterflyGeometry(main: THREE.ColorRepresentation, accent: THREE.ColorRepresentation): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix?: THREE.Matrix4 }> = [];
  const wing = (side: number, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): void => {
    const g = geo.clone();
    g.scale(1, 1, side);
    parts.push({ geo: g, color });
  };
  // Forewing (triangle fan shape in the XZ plane).
  const fore = new THREE.BufferGeometry();
  fore.setAttribute('position', new THREE.Float32BufferAttribute([0.08, 0, 0.02, -0.06, 0, 0.02, -0.14, 0.02, 0.14, 0.02, 0.03, 0.27, 0.12, 0.01, 0.13], 3));
  fore.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
  fore.computeVertexNormals();
  // Hindwing.
  const hind = new THREE.BufferGeometry();
  hind.setAttribute('position', new THREE.Float32BufferAttribute([-0.03, 0, 0.02, -0.15, 0, 0.05, -0.2, 0.01, 0.17, -0.08, 0.02, 0.22], 3));
  hind.setIndex([0, 1, 2, 0, 2, 3]);
  hind.computeVertexNormals();
  // Accent spots.
  const spot = new THREE.CircleGeometry(0.032, 6);
  spot.rotateX(-Math.PI / 2);
  for (const side of [1, -1] as const) {
    wing(side, fore, main);
    wing(side, hind, accent);
    parts.push({ geo: spot.clone(), color: accent, matrix: trs({ p: [0.02, 0.02, side * 0.17] }) });
  }
  // Body and antennae.
  const body = new THREE.SphereGeometry(0.5, 5, 3);
  body.scale(0.26, 0.055, 0.05);
  parts.push({ geo: body, color: '#3d352f' });
  return mergeColored(parts, true);
}

export function createButterflies(): ButterflyHandles {
  const group = new THREE.Group();
  group.name = 'butterflies';
  const colors: Array<[string, string]> = [
    ['#ffb23f', '#fff2c2'],
    ['#ff7a8f', '#ffe1d1'],
    ['#64b8ff', '#d8f1ff'],
    ['#ffe066', '#fff7d6'],
    ['#ff8f5a', '#ffe0bd'],
  ];
  const anchors: Array<[number, number, number, number]> = [
    [5.95, 2.18, 0.42, 0.3],
    [6.42, 2.16, 0.36, 0.25],
    [6.95, 1.76, 0.4, 0.3],
    [7.05, 1.36, 0.34, 0.3],
    [5.66, 1.66, 0.36, 0.26],
  ];
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const meshes: THREE.Mesh[] = [];
  const baseScales: number[] = [];
  const rng = mulberry32(912);
  for (let i = 0; i < anchors.length; i++) {
    const geo = butterflyGeometry(colors[i][0], colors[i][1]);
    const mesh = new THREE.Mesh(geo, mat);
    const baseScale = 0.58 + rng() * 0.16;
    mesh.scale.setScalar(baseScale);
    baseScales.push(baseScale);
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push(mesh);
  }
  const update = (time: number): void => {
    for (let i = 0; i < meshes.length; i++) {
      const [ax, az, rx, rz] = anchors[i];
      const speed = 0.55 + i * 0.07;
      const ph = i * 1.7 + 0.4;
      const a = time * speed + ph;
      const x = ax + Math.cos(a) * rx + Math.sin(time * 0.7 + i) * 0.08;
      const z = az + Math.sin(a * 1.3 + 0.6) * rz;
      const y = groundHeight(ax, az) + 0.64 + Math.sin(time * 1.9 + ph) * 0.17;
      const vx = -Math.sin(a) * rx;
      const vz = Math.cos(a * 1.3 + 0.6) * rz * 1.3;
      const m = meshes[i];
      m.position.set(x, y, z);
      m.rotation.set(0, Math.atan2(-vz, vx), Math.sin(time * 2.2 + ph) * 0.15);
      const flap = 0.3 + 0.7 * Math.abs(Math.sin(time * 16 + ph * 3));
      m.scale.set(baseScales[i], baseScales[i], baseScales[i] * flap);
    }
  };
  update(0);
  return { group, update };
}
