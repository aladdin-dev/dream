import * as THREE from 'three';
import { riverDX, riverHalfWidth, riverX } from './terrain';
import { col, mergeColored, mulberry32, randomRange, TAU, trs } from './utils';

const FISH_COLORS = [
  '#ff7a59',
  '#ffb347',
  '#ffe066',
  '#ff86a8',
  '#5bc8ff',
  '#46d7c5',
  '#b28cff',
  '#ff5c6e',
  '#a6e25f',
  '#ff9a52',
  '#f7e15e',
  '#62b8ff',
];

// Fish stay strictly inside the real river channel, between the two mouths.
const Z_MIN = -3.55;
const Z_MAX = 5.75;

interface FishState {
  seedZ: number;
  dir: number;
  speed: number;
  lateral: number;
  scale: number;
  phase: number;
  color: THREE.Color;
}

/** Low-poly tropical fish, pointing along +X, made for top-down readability. */
function createFishGeometry(): THREE.BufferGeometry {
  const parts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix?: THREE.Matrix4 }[] = [];

  // Plump body.
  parts.push({
    geo: new THREE.SphereGeometry(0.5, 7, 4),
    color: '#ffffff',
    matrix: trs({ p: [0.07, 0, 0], s: [0.54, 0.145, 0.175] }),
  });

  // Forked tail fan in the horizontal plane.
  const tail = new THREE.BufferGeometry();
  tail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.17, 0.0, 0.025, -0.43, 0.0, 0.19, -0.3, 0.0, 0.0,
        -0.17, 0.0, -0.025, -0.3, 0.0, 0.0, -0.43, 0.0, -0.19,
      ],
      3,
    ),
  );
  tail.computeVertexNormals();
  parts.push({ geo: tail, color: '#f4f0e6' });

  // Pectoral fins.
  const fins = new THREE.BufferGeometry();
  fins.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.08, 0.0, 0.07, 0.02, 0.0, 0.23, 0.17, 0.0, 0.15,
        0.08, 0.0, -0.07, 0.17, 0.0, -0.15, 0.02, 0.0, -0.23,
      ],
      3,
    ),
  );
  fins.computeVertexNormals();
  parts.push({ geo: fins, color: '#e9e2d4' });

  // A small dorsal fin gives the silhouette some lift.
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute([-0.02, 0.055, 0, 0.12, 0.06, 0, 0.08, 0.155, 0], 3));
  dorsal.setIndex([0, 1, 2]);
  dorsal.computeVertexNormals();
  parts.push({ geo: dorsal, color: '#f6f1e6' });

  // Tiny eyes sit near the nose.
  const eyeGeo = new THREE.IcosahedronGeometry(0.032, 0);
  parts.push({ geo: eyeGeo, color: '#10202a', matrix: trs({ p: [0.285, 0.045, 0.062] }) });
  parts.push({ geo: eyeGeo, color: '#10202a', matrix: trs({ p: [0.285, 0.045, -0.062] }) });

  return mergeColored(parts, true);
}

export interface FishHandles {
  group: THREE.Group;
  count: number;
  update: (time: number) => void;
}

export function createFish(): FishHandles {
  const rng = mulberry32(808);
  const count = 12;
  const fish: FishState[] = [];
  for (let i = 0; i < count; i++) {
    fish.push({
      // Stratified along the river so colourful fish are always visible in
      // every stretch of the channel, not clumped in one hidden bend.
      seedZ: Z_MIN + ((i + 0.5 + randomRange(rng, -0.28, 0.28)) / count) * (Z_MAX - Z_MIN),
      dir: i % 2 === 0 ? 1 : -1,
      speed: randomRange(rng, 0.23, 0.46),
      lateral: randomRange(rng, -0.82, 0.82),
      scale: randomRange(rng, 0.82, 1.22),
      phase: rng() * TAU,
      color: col(FISH_COLORS[i % FISH_COLORS.length]),
    });
  }

  const geometry = createFishGeometry();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.04,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  fish.forEach((f, i) => mesh.setColorAt(i, f.color));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'river-fish';

  // Soft elliptical wake rings follow each fish.
  const ringGeo = new THREE.RingGeometry(0.43, 0.54, 16);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, count);
  rings.frustumCulled = false;
  rings.renderOrder = 2;
  rings.name = 'fish-wakes';

  const group = new THREE.Group();
  group.name = 'fish';
  group.add(rings, mesh);

  const dummy = new THREE.Object3D();
  const range = Z_MAX - Z_MIN;

  const update = (time: number): void => {
    for (let i = 0; i < count; i++) {
      const f = fish[i];
      const raw = f.seedZ + f.dir * f.speed * time;
      const zTravelled = (((raw - Z_MIN) % range) + range) % range;
      const z = Z_MIN + zTravelled;
      const half = riverHalfWidth(z);
      const lateralOffset = f.lateral * (half - 0.24);
      const x = riverX(z) + lateralOffset;

      // Fade fish in and out near the river mouths instead of popping.
      const fadeIn = THREE.MathUtils.smoothstep(z - Z_MIN, 0.15, 0.6);
      const fadeOut = THREE.MathUtils.smoothstep(Z_MAX - z, 0.15, 0.6);
      const visibility = Math.min(fadeIn, fadeOut);

      const slope = riverDX(z);
      const fx = slope * f.dir;
      const fz = f.dir;
      const len = Math.hypot(fx, fz);
      const yaw = Math.atan2(-fz / len, fx / len);
      const wiggle = Math.sin(time * (4.2 + f.speed * 7.5) + f.phase) * 0.24;
      const bob = Math.sin(time * 1.8 + f.phase) * 0.008;
      const s = f.scale * visibility * (0.5 + 0.5 * visibility);

      dummy.position.set(x, 0.098 + bob, z);
      dummy.rotation.set(0, yaw + wiggle, Math.sin(time * 2.1 + f.phase) * 0.07);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const pulse = 1 + 0.1 * Math.sin(time * 3.0 + f.phase);
      dummy.position.set(x - Math.cos(yaw) * 0.04, 0.073, z + Math.sin(yaw) * 0.04);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(s * 0.86 * pulse, 1, s * 0.56 * pulse);
      dummy.updateMatrix();
      rings.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
  };

  // Initial pose so the very first frame is already populated.
  update(0);

  return { group, count, update };
}
