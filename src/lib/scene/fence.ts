import * as THREE from 'three';
import { YARD } from './config';
import { groundHeight } from './terrain';
import { MeshMerger, setShadows } from './utils';

function createPicketGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = 0.033;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, 0.335);
  shape.lineTo(0, 0.435);
  shape.lineTo(-hw, 0.335);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, -0.014);
  geo.computeVertexNormals();
  return geo;
}

interface FenceRun {
  a: [number, number];
  b: [number, number];
}

/** Low white picket fence following the lawn around the house yard. */
export function createYardFence(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'yard-fence';
  const { xMin, xMax, zMin, zMax, westFenceMaxZ } = YARD;

  const runs: FenceRun[] = [
    { a: [xMin, zMin], b: [xMax, zMin] }, // north
    { a: [xMax, zMin], b: [xMax, zMax] }, // east
    { a: [xMin, zMax], b: [xMax, zMax] }, // south
    { a: [xMin, zMin], b: [xMin, westFenceMaxZ] }, // west (stops at the gate opening)
  ];

  const white = new THREE.MeshStandardMaterial({ color: '#fff7e8', roughness: 0.74 });
  const whiteShade = new THREE.MeshStandardMaterial({ color: '#f0e4d0', roughness: 0.8 });
  const bucket = new MeshMerger();

  const picketMatrices: THREE.Matrix4[] = [];
  const picketColors: THREE.Color[] = [];
  const postKeys = new Set<string>();
  const dummy = new THREE.Object3D();
  const yardCenter = new THREE.Vector2((xMin + xMax) / 2, (zMin + zMax) / 2);
  const xAxis = new THREE.Vector3(1, 0, 0);

  const addPost = (x: number, z: number): void => {
    const key = `${x.toFixed(2)}:${z.toFixed(2)}`;
    if (postKeys.has(key)) return;
    postKeys.add(key);
    const gy = groundHeight(x, z) - 0.025;
    bucket.place(new THREE.BoxGeometry(0.105, 0.58, 0.105), white, { p: [x, gy + 0.29, z] });
    bucket.place(new THREE.SphereGeometry(0.064, 8, 6), whiteShade, { p: [x, gy + 0.62, z] });
    bucket.place(new THREE.BoxGeometry(0.135, 0.045, 0.135), whiteShade, { p: [x, gy + 0.55, z] });
  };

  for (const run of runs) {
    const [ax, az] = run.a;
    const [bx, bz] = run.b;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const yaw = Math.atan2(-uz, ux);

    // Inward normal (points towards the yard centre).
    let nx = -uz;
    let nz = ux;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    if ((yardCenter.x - mx) * nx + (yardCenter.y - mz) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }

    const bays = Math.max(1, Math.round(len / 1.08));

    for (let b = 0; b <= bays; b++) {
      const t = b / bays;
      addPost(ax + dx * t, az + dz * t);
    }

    // Rails span between consecutive posts, following terrain height.
    for (let b = 0; b < bays; b++) {
      for (const railH of [0.135, 0.325]) {
        const t0 = b / bays;
        const t1 = (b + 1) / bays;
        const inset = 0.03;
        const x0 = ax + dx * t0;
        const z0 = az + dz * t0;
        const x1 = ax + dx * t1;
        const z1 = az + dz * t1;
        const p0 = new THREE.Vector3(x0 + nx * inset, groundHeight(x0, z0) + railH, z0 + nz * inset);
        const p1 = new THREE.Vector3(x1 + nx * inset, groundHeight(x1, z1) + railH, z1 + nz * inset);
        const dir = new THREE.Vector3().subVectors(p1, p0);
        const railLen = dir.length() + 0.03;
        const q = new THREE.Quaternion().setFromUnitVectors(xAxis, dir.clone().normalize());
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
        bucket.add(new THREE.BoxGeometry(railLen, 0.036, 0.028), whiteShade, m);
      }
    }

    // Pickets.
    const picketSpacing = 0.168;
    const count = Math.floor(len / picketSpacing);
    const startPad = (len - (count - 1) * picketSpacing) / 2;
    for (let i = 0; i < count; i++) {
      const along = startPad + i * picketSpacing;
      // Keep clear of posts at both ends.
      if (along < 0.09 || along > len - 0.09) continue;
      const x = ax + ux * along;
      const z = az + uz * along;
      const gy = groundHeight(x, z);
      dummy.position.set(x, gy - 0.005, z);
      dummy.rotation.set(0, yaw, 0);
      const hScale = 0.96 + 0.06 * Math.sin(i * 2.3 + along);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      picketMatrices.push(dummy.matrix.clone());
      const shade = 0.975 + 0.02 * Math.sin(i * 1.7);
      picketColors.push(new THREE.Color(shade, shade * 0.985, shade * 0.955));
    }
  }

  const built = bucket.build('fence-posts-rails');
  setShadows(built, true, true);
  group.add(built);

  // Pickets are instanced, with tiny shade differences for a painted-wood feel.
  const pickets = new THREE.InstancedMesh(createPicketGeometry(), white, picketMatrices.length);
  picketMatrices.forEach((m, i) => pickets.setMatrixAt(i, m));
  picketColors.forEach((c, i) => pickets.setColorAt(i, c));
  pickets.instanceMatrix.needsUpdate = true;
  if (pickets.instanceColor) pickets.instanceColor.needsUpdate = true;
  pickets.computeBoundingSphere();
  pickets.castShadow = true;
  pickets.receiveShadow = true;
  pickets.name = 'fence-pickets';
  group.add(pickets);

  return group;
}
