import * as THREE from 'three';
import { BRIDGE_PATH, MOUNTAIN_TRAIL, PIER_PATH, YELLOW_PATH, type Vec2 } from './config';
import { groundHeight, sampleTerrain } from './terrain';
import { mulberry32, pick, randomRange, TAU } from './utils';

export interface PathBuildOptions {
  points: Vec2[];
  step: number;
  radius: [number, number];
  colors: readonly string[];
  verticalScale?: number;
  tiltToGround?: boolean;
  wobble?: number;
  seed?: number;
  /** Skip the last few pads (e.g. before a bench). */
  skipEnd?: number;
}

/** Build a smooth XZ curve from layout points; y is always zero. */
export function xzCurve(points: Vec2[]): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
}

/** Three slightly irregular, flat, beveled stepping stones. */
export function createStoneGeometries(seed = 1, depth = 0.055, bevel = 0.014): THREE.ExtrudeGeometry[] {
  const out: THREE.ExtrudeGeometry[] = [];
  for (let v = 0; v < 3; v++) {
    const rng = mulberry32(seed + v * 37);
    const sides = 7 + Math.floor(rng() * 3);
    const shape = new THREE.Shape();
    const phase = rng() * TAU;
    for (let i = 0; i < sides; i++) {
      const a = phase + (i / sides) * TAU;
      const r = 0.84 + rng() * 0.26;
      const x = Math.cos(a) * r * 1.06;
      const y = Math.sin(a) * r * 0.94;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 1.05,
      bevelSegments: 1,
      curveSegments: 1,
      steps: 1,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, bevel, 0);
    geo.computeVertexNormals();
    out.push(geo);
  }
  return out;
}

export interface BuiltPath {
  group: THREE.Group;
  stoneCount: number;
}

/** Instanced stepping-stone path that hugs the terrain. */
export function createSteppingPath(opts: PathBuildOptions): BuiltPath {
  const {
    points,
    step,
    radius,
    colors,
    verticalScale = 1,
    tiltToGround = false,
    wobble = 0.025,
    seed = 5,
    skipEnd = 0,
  } = opts;
  const rng = mulberry32(seed);
  const curve = xzCurve(points);
  const length = curve.getLength();
  const count = Math.max(1, Math.floor(length / step) - skipEnd);
  const geos = createStoneGeometries(seed + 11, 0.055 * verticalScale, 0.014 * verticalScale);

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0,
  });

  const buckets: THREE.Matrix4[][] = [[], [], []];
  const bucketColors: THREE.Color[][] = [[], [], []];

  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const perp = new THREE.Vector3();
  const tangent = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : 0.06 + (i / (count - 1)) * 0.88;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    perp.set(-tangent.z, 0, tangent.x).normalize();
    const lateral = (i % 2 === 0 ? 1 : -1) * (0.018 + rng() * wobble);
    const x = p.x + perp.x * lateral;
    const z = p.z + perp.z * lateral;
    const r = randomRange(rng, radius[0], radius[1]);
    const squash = randomRange(rng, 0.86, 1.04);
    const yaw = rng() * TAU;

    if (tiltToGround) {
      const info = sampleTerrain(x, z);
      const e = 0.16;
      const nx = sampleTerrain(x + e, z).h - sampleTerrain(x - e, z).h;
      const nz = sampleTerrain(x, z + e).h - sampleTerrain(x, z - e).h;
      const n = new THREE.Vector3(-nx / (2 * e), 1, -nz / (2 * e)).normalize();
      q.setFromUnitVectors(up, n);
      qYaw.setFromAxisAngle(up, yaw);
      q.multiply(qYaw);
      posV.set(x, Math.max(0.02, info.h) + 0.012, z);
    } else {
      q.setFromAxisAngle(up, yaw);
      posV.set(x, groundHeight(x, z) + 0.006, z);
    }

    scaleV.set(r, 1, r * squash);
    m.compose(posV, q, scaleV);
    const variant = Math.floor(rng() * 3) % 3;
    buckets[variant].push(m.clone());
    const base = new THREE.Color(pick(rng, colors));
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    base.setHSL(hsl.h + randomRange(rng, -0.006, 0.006), hsl.s, Math.min(0.96, Math.max(0.2, hsl.l + randomRange(rng, -0.025, 0.025))));
    bucketColors[variant].push(base);
  }

  const group = new THREE.Group();
  group.name = 'stone-path';
  let stoneCount = 0;
  for (let v = 0; v < 3; v++) {
    if (!buckets[v].length) continue;
    const mesh = new THREE.InstancedMesh(geos[v], material, buckets[v].length);
    buckets[v].forEach((mat, i) => {
      mesh.setMatrixAt(i, mat);
      mesh.setColorAt(i, bucketColors[v][i]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    stoneCount += buckets[v].length;
  }
  return { group, stoneCount };
}

/** The three ready-made paths around the house. */
export function createHousePaths(): BuiltPath[] {
  return [
    createSteppingPath({
      points: YELLOW_PATH,
      step: 0.23,
      radius: [0.15, 0.184],
      colors: ['#d9981c', '#e2a426', '#cb8a14', '#e8ae30', '#d4931a'],
      verticalScale: 1.1,
      wobble: 0.024,
      seed: 31,
    }),
    createSteppingPath({
      points: PIER_PATH,
      step: 0.26,
      radius: [0.138, 0.17],
      colors: ['#efe3d0', '#f6ecdc', '#e5d8c3', '#f0e3cf'],
      verticalScale: 0.82,
      wobble: 0.028,
      seed: 47,
    }),
    createSteppingPath({
      points: BRIDGE_PATH,
      step: 0.235,
      radius: [0.138, 0.168],
      colors: ['#efe3d0', '#f6ecdc', '#e5d8c3', '#f0e3cf'],
      verticalScale: 0.82,
      wobble: 0.02,
      seed: 59,
    }),
  ];
}

/** Warm earth stepping stones climbing the mountain trail. */
export function createMountainTrail(): BuiltPath {
  return createSteppingPath({
    points: MOUNTAIN_TRAIL,
    step: 0.255,
    radius: [0.135, 0.175],
    colors: ['#b59064', '#c29f71', '#aa865b', '#c9aa7d'],
    verticalScale: 0.55,
    tiltToGround: true,
    wobble: 0.035,
    seed: 83,
    skipEnd: 2,
  });
}

/** Distance from a point to a polyline (used to keep trees off paths). */
export function distanceToPolyline(x: number, z: number, points: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  return best;
}
