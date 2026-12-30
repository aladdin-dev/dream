import * as THREE from 'three';
import {
  BRIDGE_PATH,
  GAZEBO,
  HOME_TREES,
  HOUSE,
  LIGHTHOUSE,
  MOUNTAIN_TRAIL,
  PALMS,
  PIER_PATH,
  YARD,
  YELLOW_PATH,
} from './config';
import { distanceToPolyline, xzCurve } from './paths';
import { groundHeight, riverHalfWidth, riverX, sampleTerrain, terrainSlope } from './terrain';
import { col, mergeColored, mulberry32, pick, randomRange, TAU, trs } from './utils';

const dummy = new THREE.Object3D();

function setInstances(mesh: THREE.InstancedMesh, matrices: THREE.Matrix4[], colors?: THREE.Color[]): void {
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  if (colors) colors.forEach((c, i) => mesh.setColorAt(i, c));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function curvePolyline(points: readonly (readonly [number, number])[], samples = 28): [number, number][] {
  const curve = xzCurve(points as [number, number][]);
  return curve.getSpacedPoints(samples).map((p) => [p.x, p.z] as [number, number]);
}

const YELLOW_POLY = curvePolyline(YELLOW_PATH);
const PIER_POLY = curvePolyline(PIER_PATH);
const BRIDGE_POLY = curvePolyline(BRIDGE_PATH);
const TRAIL_POLY = curvePolyline(MOUNTAIN_TRAIL);

const nearHouse = (x: number, z: number, margin = 0.2): boolean => {
  const hw = (HOUSE.width + HOUSE.terraceOverhang * 2) / 2 + margin;
  return x > HOUSE.x - hw && x < HOUSE.x + hw && z > HOUSE.z - HOUSE.depth / 2 - margin && z < HOUSE.z + HOUSE.depth / 2 + HOUSE.terraceDepth + 0.78;
};

const nearGazebo = (x: number, z: number, radius = 1.12): boolean =>
  Math.hypot(x - GAZEBO.x, z - GAZEBO.z) < radius;

// ---------------------------------------------------------------------------
// Grass tufts
// ---------------------------------------------------------------------------

function createTuftGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(800);
  const pos: number[] = [];
  const colArr: number[] = [];
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU + rng() * 0.8;
    const dirX = Math.cos(a);
    const dirZ = Math.sin(a);
    const sideX = -dirZ;
    const sideZ = dirX;
    const baseX = dirX * 0.035 + (rng() - 0.5) * 0.04;
    const baseZ = dirZ * 0.035 + (rng() - 0.5) * 0.04;
    const h = 0.15 + rng() * 0.13;
    const w = 0.028 + rng() * 0.014;
    const lean = 0.05 + rng() * 0.07;
    const lx = baseX + sideX * w;
    const lz = baseZ + sideZ * w;
    const rx = baseX - sideX * w;
    const rz = baseZ - sideZ * w;
    const tipX = baseX + dirX * lean;
    const tipZ = baseZ + dirZ * lean;
    pos.push(lx, 0, lz, rx, 0, rz, tipX, h, tipZ);
    // Bottom of the blade is a little darker; grass instance color sets the hue.
    colArr.push(0.58, 0.64, 0.52, 0.58, 0.64, 0.52, 1.0, 1.0, 0.9);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createGrass(): THREE.InstancedMesh {
  const rng = mulberry32(4242);
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  const grassColors = ['#6eae4f', '#7eb958', '#8fc663', '#5f9f4a', '#78b455', '#99cb6a'];
  const geos = createTuftGeometry();

  const addGrass = (x: number, z: number, minScale = 0.8, maxScale = 1.35): void => {
    const y = groundHeight(x, z);
    if (y <= 0.1) return;
    const s = randomRange(rng, minScale, maxScale);
    dummy.position.set(x, y + 0.005, z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.set(s, s * randomRange(rng, 0.85, 1.15), s);
    dummy.updateMatrix();
    mats.push(dummy.matrix.clone());
    cols.push(col(pick(rng, grassColors)).multiplyScalar(randomRange(rng, 0.9, 1.08)));
  };

  // Sunny plateau around the house.
  let attempts = 0;
  let placed = 0;
  while (placed < 240 && attempts < 4000) {
    attempts++;
    const x = randomRange(rng, 1.0, 8.9);
    const z = randomRange(rng, -2.9, 5.3);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'home' || info.d > info.greenStart - 0.035 || info.h < 1.2 || info.riverDist < 0.5) continue;
    if (nearHouse(x, z, 0.03) || nearGazebo(x, z, 1.16)) continue;
    // Beach podium footprint.
    if (x > 2.5 && x < 4.75 && z > 4.85) continue;
    if (distanceToPolyline(x, z, YELLOW_POLY) < 0.44 || distanceToPolyline(x, z, PIER_POLY) < 0.28 || distanceToPolyline(x, z, BRIDGE_POLY) < 0.28) continue;
    if (x > YARD.xMin - 0.05 && x < YARD.xMax + 0.05 && z > YARD.zMin - 0.05 && z < YARD.zMax + 0.05) {
      // Keep the formal yard lawn tidy but not empty.
      if (rng() > 0.22) continue;
    }
    addGrass(x, z, 0.62, 1.04);
    placed++;
  }

  // Wild tufts on the mountain's lower meadows.
  attempts = 0;
  placed = 0;
  while (placed < 130 && attempts < 3500) {
    attempts++;
    const x = randomRange(rng, -9.3, 0.5);
    const z = randomRange(rng, -6.0, 5.7);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'mount' || info.d > 0.9 || info.h < 0.8 || info.h > 4.15 || info.riverDist < 0.5) continue;
    if (terrainSlope(x, z) > 0.8) continue;
    if (distanceToPolyline(x, z, TRAIL_POLY) < 0.32) continue;
    addGrass(x, z, 0.75, 1.3);
    placed++;
  }

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geos, mat, mats.length);
  setInstances(mesh, mats, cols);
  mesh.name = 'grass-tufts';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Flowers
// ---------------------------------------------------------------------------

interface FlowerDatum {
  x: number;
  z: number;
  ground: number;
  height: number;
  headScale: number;
  color: string;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  thickness: number;
}

const FLOWER_COLORS = ['#ff7fa6', '#ff6f61', '#fff6e3', '#ffd257', '#b68df2', '#ff9b54', '#e95d9b', '#ffa8c4', '#f7e9a6'];

function createFlowerStemGeo(): THREE.BufferGeometry {
  const parts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix: THREE.Matrix4 }[] = [];
  const stem = new THREE.CylinderGeometry(0.017, 0.024, 1, 4, 1);
  parts.push({ geo: stem, color: '#4f914c', matrix: trs({ p: [0, 0.5, 0] }) });
  const leafShape = new THREE.BufferGeometry();
  leafShape.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.09, 0.035, 0.045, 0.22, 0.075, 0, 0.09, 0.035, -0.045], 3));
  leafShape.setIndex([0, 1, 2, 0, 2, 3]);
  parts.push({ geo: leafShape, color: '#70ad57', matrix: trs({ p: [0.0, 0.28, 0], r: [0.22, 0.6, 0.2] }) });
  parts.push({ geo: leafShape, color: '#5e9e50', matrix: trs({ p: [0.0, 0.5, 0], r: [-0.24, 3.5, 0.1], s: 0.86 }) });
  return mergeColored(parts, false);
}

function createPetalGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const pushPetal = (angle: number, r0: number, r1: number, halfWidth: number, lift: number): void => {
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const tx = -cz;
    const tz = cx;
    const midR = (r0 + r1) * 0.5;
    // 4-vertex diamond petal, slightly cupped upward.
    const base = [cx * r0, 0.006, cz * r0];
    const left = [cx * midR + tx * halfWidth, lift, cz * midR + tz * halfWidth];
    const tip = [cx * r1, lift * 0.45, cz * r1];
    const right = [cx * midR - tx * halfWidth, lift, cz * midR - tz * halfWidth];
    pos.push(...base, ...left, ...tip, ...base, ...tip, ...right);
  };
  const petals = 6;
  for (let i = 0; i < petals; i++) {
    pushPetal((i / petals) * TAU, 0.018, 0.145, 0.058, 0.028);
  }
  // Second, shorter whorl fills the centre and makes the bloom look fuller.
  for (let i = 0; i < petals; i++) {
    pushPetal((i / petals) * TAU + TAU / (petals * 2), 0.012, 0.1, 0.045, 0.044);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

export interface FloraResult {
  group: THREE.Group;
  flowers: THREE.Group;
  bushes: THREE.InstancedMesh;
  pads: THREE.InstancedMesh;
  flowerCount: number;
  bushCount: number;
  treeCount: number;
  palmCount: number;
}

/** Collects flower spots along the yellow path, around the gazebo and palms. */
function collectFlowers(): FlowerDatum[] {
  const rng = mulberry32(977);
  const data: FlowerDatum[] = [];
  const curve = xzCurve(YELLOW_PATH);
  const length = curve.getLength();

  const add = (x: number, z: number, color?: string, heightScale = 1): void => {
    // Keep blossoms clear of the gazebo steps and the yard fence.
    if (nearGazebo(x, z, 1.1)) return;
    if (x < 5.6 && z < 2.1) return;
    if (x > YARD.xMin - 0.02 && x < YARD.xMax + 0.25 && z > YARD.zMin - 0.25 && z < YARD.zMax + 0.3) {
      if (z > YARD.zMax - 0.11 || x > YARD.xMax - 0.15) return;
    }
    const ground = groundHeight(x, z);
    if (ground < 0.2) return;
    const height = randomRange(rng, 0.21, 0.39) * heightScale;
    data.push({
      x,
      z,
      ground,
      height,
      headScale: randomRange(rng, 0.84, 1.26) * (0.9 + heightScale * 0.1),
      color: color ?? pick(rng, FLOWER_COLORS),
      yaw: rng() * TAU,
      tiltX: randomRange(rng, -0.3, 0.3),
      tiltZ: randomRange(rng, -0.3, 0.3),
      thickness: randomRange(rng, 0.86, 1.14),
    });
  };

  const stations = Math.floor(length / 0.145);
  const tangent = new THREE.Vector3();
  const perp = new THREE.Vector3();
  for (let i = 0; i <= stations; i++) {
    const t = 0.06 + (i / Math.max(1, stations)) * 0.87;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    perp.set(-tangent.z, 0, tangent.x).normalize();
    for (const side of [-1, 1] as const) {
      const mainColor = pick(rng, FLOWER_COLORS);
      // The first bloom of each pair sits right at the path edge.
      const lat1 = side * randomRange(rng, 0.335, 0.415);
      add(p.x + perp.x * lat1 + tangent.x * randomRange(rng, -0.04, 0.04), p.z + perp.z * lat1 + tangent.z * randomRange(rng, -0.04, 0.04), mainColor);
      if (rng() < 0.6) {
        const lat2 = side * randomRange(rng, 0.44, 0.54);
        const back = randomRange(rng, -0.065, 0.065);
        add(
          p.x + perp.x * lat2 + tangent.x * back,
          p.z + perp.z * lat2 + tangent.z * back,
          rng() < 0.55 ? mainColor : undefined,
          randomRange(rng, 0.92, 1.16),
        );
      }
    }
  }

  // A flower border hugging the gazebo, leaving the entrance free.
  const entrance = GAZEBO.entranceAngle;
  for (let a = 0; a < TAU; a += 0.105) {
    const diff = Math.atan2(Math.sin(a - entrance), Math.cos(a - entrance));
    if (Math.abs(diff) < 0.5) continue;
    const r = randomRange(rng, 1.13, 1.29);
    const x = GAZEBO.x + Math.cos(a) * r;
    const z = GAZEBO.z + Math.sin(a) * r;
    if (x > YARD.xMax - 0.16) continue;
    if (rng() < 0.72) add(x + randomRange(rng, -0.035, 0.035), z + randomRange(rng, -0.035, 0.035), undefined, 1.05);
  }

  // Small sunny clusters near palms and at the yard's lawn edge.
  const clusters: Array<[number, number, number]> = [
    [2.25, 3.2, 5],
    [1.86, 3.72, 4],
    [6.25, 4.58, 5],
    [5.8, 4.95, 4],
    [5.95, 1.0, 4],
    [8.0, 1.95, 4],
    [7.86, -0.25, 3],
    [5.88, -0.82, 4],
    [7.95, -0.82, 3],
    [6.1, -2.15, 4],
    [9.1, -1.25, 4],
  ];
  for (const [cx, cz, n] of clusters) {
    const clusterColor = pick(rng, FLOWER_COLORS);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const r = rng() * 0.26;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (nearHouse(x, z, 0.05) || nearGazebo(x, z, 1.08)) continue;
      if (distanceToPolyline(x, z, YELLOW_POLY) < 0.22 || distanceToPolyline(x, z, PIER_POLY) < 0.24) continue;
      add(x, z, rng() < 0.7 ? clusterColor : undefined, 1.04);
    }
  }

  return data;
}

export function createFlowers(): { group: THREE.Group; flowerCount: number; data: FlowerDatum[] } {
  const data = collectFlowers();
  const group = new THREE.Group();
  group.name = 'flowers';

  const stemGeo = createFlowerStemGeo();
  const petalGeo = createPetalGeometry();
  const centerGeo = new THREE.IcosahedronGeometry(0.036, 0);
  centerGeo.scale(1, 0.72, 1);
  centerGeo.translate(0, 0.036, 0);

  const stemMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  const petalMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.62,
    metalness: 0,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const centerMat = new THREE.MeshStandardMaterial({
    color: '#ffc640',
    roughness: 0.58,
    metalness: 0,
    flatShading: true,
    emissive: new THREE.Color('#ff9d00'),
    emissiveIntensity: 0.12,
  });

  const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, data.length);
  const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, data.length);
  const centerMesh = new THREE.InstancedMesh(centerGeo, centerMat, data.length);

  const petalColors: THREE.Color[] = [];
  const m = new THREE.Matrix4();
  data.forEach((f, i) => {
    const thickness = f.thickness;
    dummy.position.set(f.x, f.ground + 0.002, f.z);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(thickness, f.height, thickness);
    dummy.updateMatrix();
    stemMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(f.x, f.ground + f.height - 0.004, f.z);
    dummy.rotation.set(f.tiltX, f.yaw, f.tiltZ, 'YXZ');
    dummy.scale.setScalar(f.headScale);
    dummy.updateMatrix();
    m.copy(dummy.matrix);
    petalMesh.setMatrixAt(i, m);
    centerMesh.setMatrixAt(i, m);
    petalColors.push(col(f.color));
  });
  stemMesh.instanceMatrix.needsUpdate = true;
  petalMesh.instanceMatrix.needsUpdate = true;
  centerMesh.instanceMatrix.needsUpdate = true;
  petalColors.forEach((c, i) => petalMesh.setColorAt(i, c));
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
  stemMesh.computeBoundingSphere();
  petalMesh.computeBoundingSphere();
  centerMesh.computeBoundingSphere();

  stemMesh.castShadow = false;
  petalMesh.castShadow = false;
  centerMesh.castShadow = false;
  stemMesh.receiveShadow = false;
  petalMesh.receiveShadow = false;
  centerMesh.receiveShadow = false;
  stemMesh.name = 'flower-stems';
  petalMesh.name = 'flower-petals';
  centerMesh.name = 'flower-centres';
  group.add(stemMesh, petalMesh, centerMesh);
  return { group, flowerCount: data.length, data };
}

// ---------------------------------------------------------------------------
// Bushes
// ---------------------------------------------------------------------------

function createBushGeometry(): THREE.BufferGeometry {
  const blobs: Array<[number, number, number, number]> = [
    [-0.36, 0.44, 0.02, 0.6],
    [0.34, 0.4, 0.08, 0.57],
    [0.02, 0.66, -0.08, 0.56],
    [0.06, 0.34, 0.3, 0.44],
    [-0.08, 0.46, -0.32, 0.42],
  ];
  const parts = blobs.map(([x, y, z, s], i) => ({
    geo: new THREE.IcosahedronGeometry(1, 1),
    color: i % 2 === 0 ? '#ffffff' : '#edf2e4',
    matrix: trs({ p: [x, y, z], s: [s * 1.12, s * 0.88, s], r: [i * 0.4, i * 1.1, i * 0.2] }),
  }));
  return mergeColored(parts, true);
}

export function createBushes(): { mesh: THREE.InstancedMesh; count: number } {
  const rng = mulberry32(5678);
  const spots: Array<[number, number, number]> = [
    [2.18, -1.3, 0.44],
    [3.25, -1.48, 0.33],
    [4.55, -1.52, 0.38],
    [5.45, -1.42, 0.3],
    [1.72, 3.3, 0.34],
    [6.3, 4.6, 0.38],
    [8.4, 2.25, 0.42],
    [7.85, -1.6, 0.4],
    [5.95, 4.55, 0.28],
    [4.25, 4.55, 0.26],
    [4.2, 2.5, 0.2],
  ];
  // Natural shrubs around the mountain foot.
  let tries = 0;
  while (spots.length < 23 && tries < 1500) {
    tries++;
    const x = randomRange(rng, -8.6, -1.5);
    const z = randomRange(rng, -4.8, 4.6);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'mount' || info.d > 0.86 || info.h < 1.15 || info.h > 3.7 || info.riverDist < 0.7) continue;
    if (terrainSlope(x, z) > 0.9) continue;
    if (distanceToPolyline(x, z, TRAIL_POLY) < 0.62) continue;
    if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 1.05)) continue;
    spots.push([x, z, randomRange(rng, 0.3, 0.52)]);
  }

  const geo = createBushGeometry();
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const colors = ['#4f944a', '#62a653', '#77b35b', '#579a4d', '#6eab56'];
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  for (const [x, z, s] of spots) {
    const y = groundHeight(x, z);
    mats.push(trs({ p: [x, y - 0.04, z], r: [0, rng() * TAU, 0], s: [s, s * randomRange(rng, 0.9, 1.08), s] }));
    cols.push(col(pick(rng, colors)).multiplyScalar(randomRange(rng, 0.94, 1.06)));
  }
  setInstances(mesh, mats, cols);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'bushes';
  return { mesh, count: spots.length };
}

// ---------------------------------------------------------------------------
// Lily pads
// ---------------------------------------------------------------------------

export function createLilyPads(): THREE.InstancedMesh {
  const rng = mulberry32(311);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  const geo = new THREE.CircleGeometry(1, 9, 0.35, TAU - 0.7);
  geo.rotateX(-Math.PI / 2);
  const zs = [-4.65, -4.05, -1.35, 0.72, 2.6, 3.35, 4.25, 4.85, 5.2];
  const pads: Array<{ x: number; z: number; r: number; yaw: number; c: THREE.Color }> = [];
  for (const z of zs) {
    const side = rng() > 0.5 ? 1 : -1;
    const lateral = side * (riverHalfWidth(z) - randomRange(rng, 0.12, 0.27));
    const x = riverX(z) + lateral;
    pads.push({ x, z, r: randomRange(rng, 0.085, 0.145), yaw: rng() * TAU, c: col(pick(rng, ['#4e9f5a', '#63ad58', '#79b95e'])) });
    if (rng() < 0.4) {
      const x2 = riverX(z + 0.2) - lateral;
      pads.push({ x: x2, z: z + 0.2, r: randomRange(rng, 0.07, 0.11), yaw: rng() * TAU, c: col('#5aa75c') });
    }
  }
  const mesh = new THREE.InstancedMesh(geo, mat, pads.length);
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  pads.forEach((p) => {
    mats.push(trs({ p: [p.x, 0.078, p.z], r: [0, p.yaw, 0], s: p.r }));
    cols.push(p.c);
  });
  setInstances(mesh, mats, cols);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'lily-pads';
  return mesh;
}

// ---------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------

type TreeKind = 'pine' | 'green' | 'lime' | 'autumn' | 'coral' | 'gold';

interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  yaw: number;
  kind: TreeKind;
}

const ROUND_GEOS = ['green', 'lime', 'autumn', 'coral', 'gold'] as const;

function makeRoundTrunkGeo(): THREE.BufferGeometry {
  const parts = [
    { geo: new THREE.CylinderGeometry(0.075, 0.15, 1.2, 6), color: '#7d5a40', matrix: trs({ p: [0, 0.6, 0] }) },
    { geo: new THREE.CylinderGeometry(0.035, 0.065, 0.62, 5), color: '#745238', matrix: trs({ p: [0.22, 1.03, 0.06], r: [0.2, 0, -0.82] }) },
    { geo: new THREE.CylinderGeometry(0.03, 0.055, 0.55, 5), color: '#6f4e36', matrix: trs({ p: [-0.2, 1.02, -0.05], r: [-0.15, 0, 0.82] }) },
    { geo: new THREE.CylinderGeometry(0.11, 0.21, 0.18, 6), color: '#6f5039', matrix: trs({ p: [0, 0.07, 0] }) },
  ];
  return mergeColored(parts, false);
}

function makeCanopyGeo(): THREE.BufferGeometry {
  const blobs: Array<[number, number, number, number, number, number, string]> = [
    [0, 1.63, 0, 0.74, 0.62, 0.72, '#ffffff'],
    [0.44, 1.38, 0.12, 0.53, 0.47, 0.52, '#f3f7ea'],
    [-0.4, 1.45, -0.12, 0.51, 0.45, 0.5, '#e7efe0'],
    [0.05, 2.06, 0.06, 0.48, 0.42, 0.46, '#fbfdf4'],
    [-0.12, 1.52, 0.4, 0.42, 0.37, 0.4, '#eef4e8'],
    [0.25, 1.76, -0.38, 0.4, 0.35, 0.38, '#f6f9ef'],
  ];
  const parts = blobs.map(([x, y, z, sx, sy, sz, color], i) => ({
    geo: new THREE.IcosahedronGeometry(1, 1),
    color,
    matrix: trs({ p: [x, y, z], s: [sx, sy, sz], r: [i * 0.37, i * 0.8, i * 0.21] }),
  }));
  return mergeColored(parts, true);
}

function makePineTrunkGeo(): THREE.BufferGeometry {
  const parts = [
    { geo: new THREE.CylinderGeometry(0.06, 0.125, 1.1, 6), color: '#765238', matrix: trs({ p: [0, 0.55, 0] }) },
    { geo: new THREE.CylinderGeometry(0.075, 0.16, 0.16, 6), color: '#694832', matrix: trs({ p: [0, 0.06, 0] }) },
  ];
  return mergeColored(parts, false);
}

function makePineCanopyGeo(): THREE.BufferGeometry {
  const tiers: Array<[number, number, number, number, string]> = [
    [0.64, 0.96, 0.93, 0, '#f2f7eb'],
    [0.5, 0.88, 1.45, 0.42, '#e5eee0'],
    [0.36, 0.78, 1.96, -0.35, '#f7faf1'],
    [0.23, 0.66, 2.4, 0.2, '#ebf2e3'],
  ];
  const parts = tiers.map(([r, h, y, rot, color]) => ({
    geo: new THREE.ConeGeometry(r, h, 7, 1, false),
    color,
    matrix: trs({ p: [0, y, 0], r: [0, rot, 0.02] }),
  }));
  return mergeColored(parts, true);
}

function collectTrees(): TreeSpot[] {
  const rng = mulberry32(20261230);
  const spots: TreeSpot[] = [];
  const homeKind: Record<string, TreeKind> = { autumn: 'autumn', lime: 'lime', green: 'green' };
  for (const [x, z, s, rot, kind] of HOME_TREES) {
    spots.push({ x, z, scale: s * 0.94, yaw: rot, kind: homeKind[kind] ?? 'green' });
  }

  const target = 35;
  let attempts = 0;
  let minDist = 0.65;
  while (spots.length < target && attempts < 9000) {
    attempts++;
    if (attempts === 4500) minDist = 0.54;
    const x = randomRange(rng, -9.15, 0.55);
    const z = randomRange(rng, -6.05, 5.75);
    const info = sampleTerrain(x, z);
    if (info.lobe !== 'mount' || info.d > 0.9 || info.h < 0.8 || info.h > 5.45 || info.riverDist < 0.62) continue;
    if (terrainSlope(x, z) > 1.55) continue;
    if (distanceToPolyline(x, z, TRAIL_POLY) < 0.58) continue;
    if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < minDist)) continue;

    const high = THREE.MathUtils.smoothstep(info.h, 1.6, 3.8);
    const r = rng();
    let kind: TreeKind;
    if (r < 0.32 + high * 0.34) kind = 'pine';
    else if (r < 0.68 + high * 0.18) {
      kind = pick(rng, ['green', 'lime', 'green', 'green', 'lime'] as const);
    } else {
      kind = pick(rng, ['autumn', 'gold', 'coral', 'autumn', 'gold'] as const);
    }
    const peakFade = info.h > 4.3 ? 0.82 : 1;
    const scale = (kind === 'pine' ? randomRange(rng, 0.9, 1.42) : randomRange(rng, 0.78, 1.16)) * peakFade;
    spots.push({ x, z, scale, yaw: rng() * TAU, kind });
  }
  // Placement guard: a pine once grew into the west side of the bridge.
  // Keep conifers clear of the bridge span and its approaches rather than
  // relying on chance; the filter runs after generation so the rest of the
  // forest layout stays identical.
  return spots.filter(
    (s) =>
      !(s.kind === 'pine' && s.x > -2.35 && s.x < 2.55 && s.z > 1.1 && s.z < 2.95) &&
      // Keep the summit clearing around the lighthouse free of trees.
      Math.hypot(s.x - LIGHTHOUSE.x, s.z - LIGHTHOUSE.z) > 1.65,
  );
}

export function createTrees(): { group: THREE.Group; count: number } {
  const rng = mulberry32(1111);
  const spots = collectTrees();
  const group = new THREE.Group();
  group.name = 'trees';

  const roundTrunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true });
  const pineTrunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  const pineLeafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

  const roundTrunkGeo = makeRoundTrunkGeo();
  const canopyGeo = makeCanopyGeo();
  const pineTrunkGeo = makePineTrunkGeo();
  const pineCanopyGeo = makePineCanopyGeo();

  const roundSpots = spots.filter((s) => s.kind !== 'pine');
  const pineSpots = spots.filter((s) => s.kind === 'pine');

  const buildMatrix = (s: TreeSpot): THREE.Matrix4 => {
    const y = groundHeight(s.x, s.z);
    return trs({ p: [s.x, y - 0.02, s.z], r: [0, s.yaw, 0], s: s.scale });
  };

  // Round trunk + one instanced canopy per colour family.
  if (roundSpots.length) {
    const trunk = new THREE.InstancedMesh(roundTrunkGeo, roundTrunkMat, roundSpots.length);
    roundSpots.forEach((s, i) => trunk.setMatrixAt(i, buildMatrix(s)));
    trunk.instanceMatrix.needsUpdate = true;
    trunk.computeBoundingSphere();
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.name = 'round-tree-trunks';
    group.add(trunk);
  }

  const canopyPalette: Record<string, string[]> = {
    green: ['#5b9f4e', '#66a955', '#527f47', '#72b25a'],
    lime: ['#8cc65c', '#9dd166', '#7dbb55'],
    autumn: ['#e17d42', '#e98a45', '#d97137', '#f0a14c'],
    coral: ['#e26855', '#ea7b5f', '#d75b4c', '#ef8e70'],
    gold: ['#ecb746', '#f3c65c', '#e3a63a', '#f6d277'],
  };

  for (const family of ROUND_GEOS) {
    const subset = roundSpots.filter((s) => s.kind === family);
    if (!subset.length) continue;
    const mesh = new THREE.InstancedMesh(canopyGeo, leafMat, subset.length);
    const cols: THREE.Color[] = [];
    subset.forEach((s, i) => {
      mesh.setMatrixAt(i, buildMatrix(s));
      const base = col(pick(rng, canopyPalette[family]));
      base.offsetHSL(randomRange(rng, -0.012, 0.012), randomRange(rng, -0.03, 0.03), randomRange(rng, -0.035, 0.035));
      cols.push(base);
    });
    cols.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `canopy-${family}`;
    group.add(mesh);
  }

  // Conifers.
  if (pineSpots.length) {
    const trunks = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineSpots.length);
    const crowns = new THREE.InstancedMesh(pineCanopyGeo, pineLeafMat, pineSpots.length);
    const cols: THREE.Color[] = [];
    pineSpots.forEach((s, i) => {
      const m = buildMatrix(s);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      const c = col(pick(rng, ['#3e7b4a', '#478754', '#356d42', '#529058', '#3b7352']));
      c.offsetHSL(randomRange(rng, -0.01, 0.01), randomRange(rng, -0.03, 0.03), randomRange(rng, -0.03, 0.03));
      cols.push(c);
    });
    cols.forEach((c, i) => crowns.setColorAt(i, c));
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    for (const m of [trunks, crowns]) {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    trunks.name = 'pine-trunks';
    crowns.name = 'pine-crowns';
  }

  return { group, count: spots.length };
}

// ---------------------------------------------------------------------------
// Coconut palms (instanced trunk + crown + coconuts)
// ---------------------------------------------------------------------------

function makePalmTrunkGeo(): THREE.BufferGeometry {
  const H = 2.55;
  const lean = 0.42;
  const segs = 7;
  const parts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix: THREE.Matrix4 }[] = [];
  const pt = (t: number): [number, number] => [lean * Math.pow(t, 1.8), H * t];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const [x0, y0] = pt(t0);
    const [x1, y1] = pt(t1);
    const r0 = 0.115 - t0 * 0.045;
    const r1 = 0.115 - t1 * 0.045;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const tilt = Math.atan2(dx, dy);
    parts.push({
      geo: new THREE.CylinderGeometry(r1, r0 * 1.04, len, 6, 1),
      color: i % 2 === 0 ? '#987652' : '#896947',
      matrix: trs({ p: [(x0 + x1) / 2, (y0 + y1) / 2, 0], r: [0, 0, -tilt] }),
    });
    // A raised ring at each joint sells the palm trunk silhouette.
    parts.push({
      geo: new THREE.CylinderGeometry(r1 * 1.16, r1 * 1.08, 0.045, 6, 1),
      color: '#7d6042',
      matrix: trs({ p: [x1, y1, 0], r: [0, 0, -tilt] }),
    });
  }
  // Swollen crown base.
  parts.push({
    geo: new THREE.IcosahedronGeometry(0.155, 0),
    color: '#806342',
    matrix: trs({ p: [lean, H - 0.02, 0], s: [1, 0.95, 1] }),
  });
  return mergeColored(parts, false);
}

function makePalmCrownGeo(): THREE.BufferGeometry {
  const H = 2.55;
  const lean = 0.42;
  const parts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix: THREE.Matrix4 }[] = [];
  const fronds = 10;
  const rng = mulberry32(3003);
  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * TAU + (rng() - 0.5) * 0.22;
    const long = f % 2 === 0;
    const L = long ? 1.48 + rng() * 0.14 : 1.18 + rng() * 0.12;
    const arch = long ? 0.46 : 0.6;
    const droop = long ? 0.98 : 0.72;
    const width = long ? 0.23 : 0.2;
    const segs = 6;
    const pos: number[] = [];
    const colArr: number[] = [];
    const v = (t: number, side: number, lift: number): [number, number, number] => {
      const r = L * t;
      const y = arch * Math.sin(t * Math.PI * 0.62) - droop * t * t;
      const w = width * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.9)), 0.8);
      return [r, y + lift, side * w];
    };
    const pushTri = (a: number[], b: number[], c: number[], ca: number[], cb: number[], cc: number[]): void => {
      pos.push(...a, ...b, ...c);
      colArr.push(...ca, ...cb, ...cc);
    };
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const c0 = v(t0, 0, 0.045);
      const c1 = v(t1, 0, 0.045);
      const l0 = v(t0, 1, 0);
      const l1 = v(t1, 1, 0);
      const r0 = v(t0, -1, 0);
      const r1 = v(t1, -1, 0);
      const bright = 1.0 - t0 * 0.1;
      const dim = 1.0 - t0 * 0.3;
      const cb0 = [bright, bright, bright * 0.95];
      const ce0 = [dim, dim, dim * 0.86];
      const ce1 = [dim * 0.98, dim * 0.98, dim * 0.84];
      // left half
      pushTri(c0, l0, c1, cb0, ce0, cb0);
      pushTri(l0, l1, c1, ce0, ce1, cb0);
      // right half
      pushTri(c0, c1, r0, cb0, cb0, ce0);
      pushTri(r0, c1, r1, ce0, cb0, ce1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    g.computeVertexNormals();
    const gRot = g.clone();
    gRot.rotateZ((f % 3 === 0 ? 0.15 : f % 3 === 1 ? -0.1 : 0.03));
    gRot.rotateY(angle);
    g.dispose();
    parts.push({ geo: gRot, color: '#ffffff', matrix: trs({ p: [lean, H, 0] }) });
  }
  return mergeColored(parts, true);
}

function makeCoconutGeo(): THREE.BufferGeometry {
  const H = 2.55;
  const lean = 0.42;
  const parts = [
    { geo: new THREE.IcosahedronGeometry(0.105, 1), color: '#6d4f34', matrix: trs({ p: [lean + 0.09, H - 0.15, 0.09] }) },
    { geo: new THREE.IcosahedronGeometry(0.095, 1), color: '#7a593a', matrix: trs({ p: [lean - 0.04, H - 0.2, -0.12] }) },
    { geo: new THREE.IcosahedronGeometry(0.09, 1), color: '#63472f', matrix: trs({ p: [lean - 0.11, H - 0.14, 0.1] }) },
  ];
  return mergeColored(parts, true);
}

export function createPalms(): THREE.InstancedMesh[] {
  const trunkGeo = makePalmTrunkGeo();
  const crownGeo = makePalmCrownGeo();
  const nutGeo = makeCoconutGeo();

  const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const nutMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, flatShading: true });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, PALMS.length);
  const crowns = new THREE.InstancedMesh(crownGeo, leafMat, PALMS.length);
  const nuts = new THREE.InstancedMesh(nutGeo, nutMat, PALMS.length);
  const crownColors = ['#5fa557', '#6fb15c', '#579c52', '#79b862', '#66a956', '#5ba455'];
  PALMS.forEach(([x, z, scale, rot], i) => {
    const y = groundHeight(x, z);
    // Sink the root slightly so palms on the beach slope stay grounded.
    const m = trs({ p: [x, y - 0.05, z], r: [0, rot, 0], s: scale });
    trunks.setMatrixAt(i, m);
    crowns.setMatrixAt(i, m);
    nuts.setMatrixAt(i, m);
    const c = col(crownColors[i % crownColors.length]);
    c.offsetHSL((i % 3 - 1) * 0.012, 0.02, (i % 2) * 0.02);
    crowns.setColorAt(i, c);
  });
  for (const m of [trunks, crowns, nuts]) {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = true;
    m.receiveShadow = true;
  }
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.name = 'palm-trunks';
  crowns.name = 'palm-crowns';
  nuts.name = 'palm-coconuts';
  return [trunks, crowns, nuts];
}

// ---------------------------------------------------------------------------
// Decorative meadow puffs + reeds (tiny white/yellow dots)
// ---------------------------------------------------------------------------

export function createMeadowSpecks(): THREE.InstancedMesh {
  const rng = mulberry32(7103);
  const geo = new THREE.IcosahedronGeometry(0.038, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, flatShading: true });
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  const colors = ['#fff7e0', '#ffe36e', '#ffc6d8', '#fff2c2', '#ffffff'];
  let tries = 0;
  while (mats.length < 100 && tries < 2600) {
    tries++;
    const x = randomRange(rng, -9.0, 8.7);
    const z = randomRange(rng, -5.3, 5.7);
    const info = sampleTerrain(x, z);
    if (info.h < 0.45 || info.riverDist < 0.4) continue;
    if (info.lobe === 'home') {
      if (info.d > info.greenStart - 0.04) continue;
      if (nearHouse(x, z, 0.1) || nearGazebo(x, z, 1.12)) continue;
      if (x > 2.45 && x < 4.75 && z > 4.8) continue;
      if (distanceToPolyline(x, z, YELLOW_POLY) < 0.2 || distanceToPolyline(x, z, PIER_POLY) < 0.24 || distanceToPolyline(x, z, BRIDGE_POLY) < 0.24) continue;
      if (x > YARD.xMin && x < YARD.xMax && z > YARD.zMin && z < YARD.zMax) continue;
    } else {
      if (info.d > 0.84 || info.h > 4.0 || terrainSlope(x, z) > 0.85) continue;
      if (distanceToPolyline(x, z, TRAIL_POLY) < 0.36) continue;
    }
    const s = randomRange(rng, 0.65, 1.25);
    dummy.position.set(x, info.h + 0.12 + rng() * 0.12, z);
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    dummy.scale.set(s, s * 0.7, s);
    dummy.updateMatrix();
    mats.push(dummy.matrix.clone());
    cols.push(col(pick(rng, colors)));
  }
  const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
  setInstances(mesh, mats, cols);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'meadow-specks';
  return mesh;
}

export function createFlora(): FloraResult {
  const group = new THREE.Group();
  group.name = 'flora';
  const grass = createGrass();
  const flowers = createFlowers();
  const bushes = createBushes();
  const pads = createLilyPads();
  const trees = createTrees();
  const palms = createPalms();
  const specks = createMeadowSpecks();
  group.add(grass, flowers.group, bushes.mesh, pads, trees.group, ...palms, specks);
  return {
    group,
    flowers: flowers.group,
    bushes: bushes.mesh,
    pads,
    flowerCount: flowers.flowerCount,
    bushCount: bushes.count,
    treeCount: trees.count,
    palmCount: PALMS.length,
  };
}
