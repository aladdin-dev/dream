import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GAZEBO } from './config';
import { createDeckTexture } from './textures';
import { groundHeight } from './terrain';
import { MeshMerger, mulberry32, pick, randomRange, scaleUV, setShadows, trs, TAU } from './utils';

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

export interface GazeboResult {
  group: THREE.Group;
  baseY: number;
  glassMaterial: THREE.MeshStandardMaterial;
  bulbGlowAnchors: THREE.Vector3[];
  hangingLanternWorld: THREE.Vector3;
  interiorLightWorld: THREE.Vector3;
}

export function createGazebo(): GazeboResult {
  const baseY = groundHeight(GAZEBO.x, GAZEBO.z) - 0.01;
  const group = new THREE.Group();
  group.name = 'gazebo';
  group.position.set(GAZEBO.x, baseY, GAZEBO.z);

  const rng = mulberry32(6102);
  const bucket = new MeshMerger();

  const white = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.72 });
  const whiteShade = new THREE.MeshStandardMaterial({ color: '#eee2cd', roughness: 0.8 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#e4d3b3', roughness: 0.9 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#f4ead8', roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#c86d44', roughness: 0.86, flatShading: true });
  const ribMat = new THREE.MeshStandardMaterial({ color: '#a95033', roughness: 0.86 });
  const brass = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.28, metalness: 0.68 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#304547', roughness: 0.45, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#ffe1a1',
    emissive: new THREE.Color('#ffad4d'),
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });
  const cushion = new THREE.MeshStandardMaterial({ color: '#2d8a96', roughness: 0.88 });

  const deckTex = createDeckTexture(4);
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.8 });
  const deckGeo = scaleUV(new THREE.CircleGeometry(0.98, 28).rotateX(-Math.PI / 2), 1.85, 1.85);
  bucket.place(deckGeo, deckMat, { p: [0, 0.236, 0] });

  // ---- Base and step -------------------------------------------------------
  bucket.place(new THREE.CylinderGeometry(GAZEBO.floorRadius + 0.05, GAZEBO.floorRadius + 0.09, 0.3, 24), plinthMat, { p: [0, 0.065, 0] });
  bucket.place(new THREE.CylinderGeometry(GAZEBO.floorRadius * 0.99, GAZEBO.floorRadius * 0.99, 0.055, 24), plinthMat, { p: [0, 0.19, 0] });
  bucket.place(new RoundedBoxGeometry(1.0, 0.12, 0.32, 2, 0.035), plinthMat, { p: [0, 0.055, 1.17] });

  // ---- Columns -------------------------------------------------------------
  const colY0 = 0.255;
  const shaftH = 1.56;
  const colTop = colY0 + 0.09 + shaftH + 0.04; // 1.945
  const entrance = GAZEBO.entranceAngle;
  const angles: number[] = [];
  for (let i = 0; i < GAZEBO.columns; i++) {
    angles.push(entrance + Math.PI / 6 + (i / GAZEBO.columns) * TAU);
  }
  const rCol = GAZEBO.columnRadius;
  const columnPos = angles.map((a) => ({ x: Math.cos(a) * rCol, z: Math.sin(a) * rCol, a }));

  for (const c of columnPos) {
    bucket.place(box(0.155, 0.09, 0.155), white, { p: [c.x, colY0 + 0.045, c.z], r: [0, -c.a, 0] });
    bucket.place(new THREE.CylinderGeometry(0.047, 0.06, shaftH, 10), white, { p: [c.x, colY0 + 0.09 + shaftH / 2, c.z] });
    bucket.place(new THREE.CylinderGeometry(0.076, 0.052, 0.065, 10), white, { p: [c.x, colY0 + 0.09 + shaftH + 0.03, c.z] });
    bucket.place(box(0.18, 0.07, 0.18), white, { p: [c.x, colTop - 0.035, c.z], r: [0, -c.a, 0] });
  }

  // ---- Low railings on all panels except the entrance ----------------------
  const railTopY = 0.9;
  const railBottomY = 0.45;
  const panelCount = GAZEBO.columns;
  for (let i = 0; i < panelCount; i++) {
    const a0 = angles[i];
    const a1 = angles[(i + 1) % panelCount];
    const midAngle = Math.atan2(Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2));
    const p0 = new THREE.Vector3(Math.cos(a0) * rCol, 0, Math.sin(a0) * rCol);
    const p1 = new THREE.Vector3(Math.cos(a1) * rCol, 0, Math.sin(a1) * rCol);
    // Skip the panel facing the yellow path (between the two entrance columns).
    const isEntrancePanel = Math.abs(Math.atan2(Math.sin(midAngle - entrance), Math.cos(midAngle - entrance))) < 0.01;
    if (isEntrancePanel) continue;

    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const mx = (p0.x + p1.x) / 2;
    const mz = (p0.z + p1.z) / 2;
    // Rails stop just inside columns.
    const railLen = len - 0.13;
    bucket.place(box(railLen, 0.06, 0.07), white, { p: [mx, railTopY, mz], r: [0, yaw, 0] });
    bucket.place(box(railLen, 0.05, 0.055), whiteShade, { p: [mx, railBottomY, mz], r: [0, yaw, 0] });
    const balusters = 4;
    for (let b = 1; b <= balusters; b++) {
      const t = b / (balusters + 1);
      const bx = p0.x + dx * t;
      const bz = p0.z + dz * t;
      bucket.place(box(0.034, railTopY - railBottomY - 0.03, 0.034), white, { p: [bx, (railTopY + railBottomY) / 2, bz], r: [0, yaw, 0] });
      bucket.place(new THREE.SphereGeometry(0.037, 6, 4), white, { p: [bx, railTopY + 0.045, bz] });
    }
  }

  // ---- Fascia, roof, ribs ---------------------------------------------------
  const eaveY = 2.0;
  const fascia = new THREE.CylinderGeometry(1.27, 1.27, 0.14, 12, 1, false);
  bucket.place(fascia, white, { p: [0, eaveY - 0.02, 0] });
  bucket.place(new THREE.CylinderGeometry(1.18, 1.18, 0.055, 12), whiteShade, { p: [0, eaveY - 0.1, 0] });

  const roofBaseY = eaveY + 0.02;
  const roofR = GAZEBO.roofRadius;
  const roofH = 0.92;
  const cone = new THREE.ConeGeometry(roofR, roofH, 12, 1, false);
  bucket.place(cone, roofMat, { p: [0, roofBaseY + roofH / 2, 0], r: [0, Math.PI / 12, 0] });

  // Raised ribs following each facet edge.
  const ribRise = roofH;
  const ribRun = roofR - 0.07;
  const ribLen = Math.hypot(ribRun, ribRise) + 0.04;
  const ribAngle = Math.atan2(ribRise, ribRun);
  const midR = 0.07 + ribRun / 2;
  const midY = roofBaseY + ribRise / 2 + 0.025;
  for (let i = 0; i < 12; i++) {
    const phi = (i / 12) * TAU + Math.PI / 12;
    const local = trs({ p: [0, midY, midR], r: [ribAngle, 0, 0] });
    const m = new THREE.Matrix4().multiplyMatrices(trs({ r: [0, phi, 0] }).clone(), local);
    bucket.add(box(0.04, 0.035, ribLen), ribMat, m);
  }
  // Eave edge trim ring.
  bucket.place(new THREE.TorusGeometry(roofR * 0.985, 0.035, 6, 12), ribMat, { p: [0, roofBaseY + 0.015, 0], r: [Math.PI / 2, 0, 0] });

  // Finial.
  const apexY = roofBaseY + roofH;
  bucket.place(new THREE.SphereGeometry(0.075, 10, 8), brass, { p: [0, apexY + 0.035, 0] });
  bucket.place(new THREE.CylinderGeometry(0.012, 0.042, 0.32, 8), brass, { p: [0, apexY + 0.2, 0] });
  bucket.place(new THREE.SphereGeometry(0.046, 8, 6), brass, { p: [0, apexY + 0.38, 0] });

  // Tiny warm bulbs dotted along the eave.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    bucket.place(new THREE.SphereGeometry(0.042, 8, 6), glass, { p: [Math.cos(a) * 1.235, eaveY - 0.135, Math.sin(a) * 1.235] });
    bucket.place(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), darkMetal, { p: [Math.cos(a) * 1.235, eaveY - 0.075, Math.sin(a) * 1.235] });
  }

  // ---- Bench, cushions and hanging lantern ---------------------------------
  const seatY = 0.6;
  bucket.place(box(0.96, 0.065, 0.3), frameMat, { p: [0, seatY, -0.45] });
  bucket.place(box(0.96, 0.34, 0.06), frameMat, { p: [0, seatY + 0.22, -0.615], r: [-0.14, 0, 0] });
  for (const lx of [-0.39, 0.39]) {
    bucket.place(box(0.07, 0.34, 0.07), whiteShade, { p: [lx, 0.42, -0.57] });
    bucket.place(box(0.07, 0.34, 0.07), whiteShade, { p: [lx, 0.42, -0.33] });
    bucket.place(box(0.085, 0.065, 0.34), white, { p: [lx, seatY + 0.16, -0.6], r: [-0.14, 0, 0] });
  }
  bucket.place(new RoundedBoxGeometry(0.86, 0.085, 0.25, 2, 0.035), cushion, { p: [0, seatY + 0.075, -0.45] });
  for (const cx of [-0.22, 0.22]) {
    bucket.place(new RoundedBoxGeometry(0.39, 0.3, 0.075, 2, 0.03), cushion, { p: [cx, seatY + 0.25, -0.585], r: [-0.14, 0, 0] });
  }
  // Small round side table with a teapot-like lamp base? Keep a simple round table.
  bucket.place(new THREE.CylinderGeometry(0.24, 0.24, 0.045, 14), frameMat, { p: [-0.35, 0.83, 0.12] });
  bucket.place(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 8), whiteShade, { p: [-0.35, 0.51, 0.12] });
  bucket.place(new THREE.CylinderGeometry(0.17, 0.2, 0.055, 12), whiteShade, { p: [-0.35, 0.225, 0.12] });

  // Hanging lantern under the roof.
  bucket.place(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 5), darkMetal, { p: [0, apexY - 0.27, 0] });
  bucket.place(box(0.055, 0.085, 0.055), darkMetal, { p: [0, apexY - 0.04, 0] });
  bucket.place(new THREE.ConeGeometry(0.14, 0.1, 6), darkMetal, { p: [0, apexY - 0.5, 0] });
  bucket.place(box(0.13, 0.18, 0.13), glass, { p: [0, apexY - 0.63, 0] });
  for (const [ox, oz] of [
    [-0.065, -0.065],
    [0.065, -0.065],
    [-0.065, 0.065],
    [0.065, 0.065],
  ] as const) {
    bucket.place(box(0.018, 0.2, 0.018), darkMetal, { p: [ox, apexY - 0.63, oz] });
  }
  bucket.place(box(0.17, 0.032, 0.17), darkMetal, { p: [0, apexY - 0.735, 0] });

  // A little vase of flowers on the side table.
  const decor: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix?: THREE.Matrix4 }[] = [];
  decor.push({ geo: new THREE.CylinderGeometry(0.045, 0.06, 0.13, 8), color: '#3a8e99', matrix: trs({ p: [-0.35, 0.92, 0.12] }) });
  for (let i = 0; i < 5; i++) {
    const a = rng() * TAU;
    const r = randomRange(rng, 0.01, 0.075);
    decor.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: pick(rng, ['#ff7fa6', '#fff3da', '#ffd257', '#ff6f61']),
      matrix: trs({ p: [-0.35 + Math.cos(a) * r, 1.01 + rng() * 0.06, 0.12 + Math.sin(a) * r], s: randomRange(rng, 0.04, 0.058) }),
    });
  }
  for (let i = 0; i < 3; i++) {
    decor.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: '#5c9e50',
      matrix: trs({ p: [-0.35 + (i - 1) * 0.055, 0.99, 0.12 + (i % 2) * 0.03 - 0.015], s: [0.05, 0.04, 0.05] }),
    });
  }
  // Creeper at the base of one column (uses a fixed column).
  const creepCol = columnPos[0];
  for (let i = 0; i < 7; i++) {
    decor.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: pick(rng, ['#5b9f4f', '#6eae56', '#79b45b']),
      matrix: trs({
        p: [creepCol.x + randomRange(rng, -0.13, 0.13), 0.32 + rng() * 0.32, creepCol.z + randomRange(rng, -0.11, 0.11)],
        s: [randomRange(rng, 0.075, 0.11), randomRange(rng, 0.065, 0.095), randomRange(rng, 0.075, 0.11)],
      }),
    });
  }

  const built = bucket.build('gazebo-materials');
  setShadows(built, true, true);
  group.add(built);

  const decorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true });
  const decorMesh = new THREE.Mesh(
    (() => {
      // Reuse mergeColored through a tiny local import-free helper via MeshMerger-like parts.
      const pos: number[] = [];
      const nor: number[] = [];
      const colr: number[] = [];
      const tmp = new THREE.Color();
      for (const part of decor) {
        const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
        if (part.matrix) g.applyMatrix4(part.matrix);
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        tmp.set(part.color);
        const p = g.getAttribute('position');
        const n = g.getAttribute('normal');
        for (let i = 0; i < p.count; i++) {
          pos.push(p.getX(i), p.getY(i), p.getZ(i));
          nor.push(n.getX(i), n.getY(i), n.getZ(i));
          colr.push(tmp.r, tmp.g, tmp.b);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
      geo.computeBoundingSphere();
      return geo;
    })(),
    decorMat,
  );
  decorMesh.castShadow = true;
  decorMesh.receiveShadow = true;
  decorMesh.name = 'gazebo-decor';
  group.add(decorMesh);

  const bulbGlowAnchors: THREE.Vector3[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    bulbGlowAnchors.push(new THREE.Vector3(GAZEBO.x + Math.cos(a) * 1.235, baseY + eaveY - 0.135, GAZEBO.z + Math.sin(a) * 1.235));
  }
  return {
    group,
    baseY,
    glassMaterial: glass,
    bulbGlowAnchors,
    hangingLanternWorld: new THREE.Vector3(GAZEBO.x, baseY + apexY - 0.63, GAZEBO.z),
    interiorLightWorld: new THREE.Vector3(GAZEBO.x, baseY + 1.95, GAZEBO.z),
  };
}
