import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HOUSE } from './config';
import { createFlagstoneTexture, createRoofTileTexture } from './textures';
import { groundHeight } from './terrain';
import { mergeColored, MeshMerger, mulberry32, pick, randomRange, scaleUV, setShadows, trs, TAU } from './utils';

export interface HouseResult {
  group: THREE.Group;
  baseY: number;
  smokeOrigin: THREE.Vector3;
  glassMaterial: THREE.MeshStandardMaterial;
  lanternWorld: THREE.Vector3;
  windowGlowAnchors: THREE.Vector3[];
}

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

function triangleGeo(a: [number, number, number], b: [number, number, number], c: [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
  g.setIndex([0, 1, 2]);
  g.computeVertexNormals();
  return g;
}

function mul(parent: THREE.Matrix4, local: THREE.Matrix4): THREE.Matrix4 {
  return new THREE.Matrix4().multiplyMatrices(parent, local);
}

export function createHouse(): HouseResult {
  const baseY = groundHeight(HOUSE.x, HOUSE.z);
  const group = new THREE.Group();
  group.name = 'dream-house';
  group.position.set(HOUSE.x, baseY, HOUSE.z);

  const bucket = new MeshMerger();
  const rng = mulberry32(5501);
  const decorParts: { geo: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix?: THREE.Matrix4 }[] = [];

  // ---- Materials -----------------------------------------------------------
  const stucco = new THREE.MeshStandardMaterial({ color: '#f6e6c9', roughness: 0.93 });
  const gableMat = new THREE.MeshStandardMaterial({ color: '#f6e6c9', roughness: 0.93, side: THREE.DoubleSide });
  const foundationMat = new THREE.MeshStandardMaterial({ color: '#d6c3a3', roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.72 });
  const roofTex = createRoofTileTexture(4);
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.86, metalness: 0 });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: '#b75a39', roughness: 0.82 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: '#1c6d7c', roughness: 0.56 });
  const shutterDark = new THREE.MeshStandardMaterial({ color: '#155867', roughness: 0.6 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#1f8b92', roughness: 0.48 });
  const doorDark = new THREE.MeshStandardMaterial({ color: '#16747c', roughness: 0.52 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#ffe4a6',
    emissive: new THREE.Color('#ffb755'),
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.05,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.28, metalness: 0.68 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#2d4345', roughness: 0.45, metalness: 0.35 });
  const chimneyMat = new THREE.MeshStandardMaterial({ color: '#d8b18d', roughness: 0.92 });
  const clayMat = new THREE.MeshStandardMaterial({ color: '#c46844', roughness: 0.86 });
  const terraceMat = new THREE.MeshStandardMaterial({ color: '#e2d0b0', roughness: 0.88 });
  const flagTex = createFlagstoneTexture(4);
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.9, metalness: 0 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#ad7346', roughness: 0.82 });

  // ---- Body, plinth, gables -------------------------------------------------
  bucket.place(new RoundedBoxGeometry(3.06, 0.4, 2.26, 2, 0.055), foundationMat, { p: [0, 0.02, 0] });
  // Roof/wall envelope rule: the long walls must reach up into the roof slab
  // (see eaveY/halfDepth below). The roof underside at the wall plane z = ±1.0
  // is ≈2.227, so a wall top of 2.30 always overlaps it — never leave air
  // between the wall and the roof planes.
  const wallTop = 2.3;
  bucket.place(new RoundedBoxGeometry(2.8, wallTop - 0.22, 2.0, 3, 0.06), stucco, { p: [0, (wallTop + 0.22) / 2, 0] });
  // A slim white string course under the eaves.
  bucket.place(box(2.86, 0.055, 2.06), trim, { p: [0, 1.89, 0] });

  // Gable triangles (east and west). Their lower corners sit BELOW the roof
  // underside at the gable plane and the apex sits INSIDE the roof slab, so
  // the sloping edges penetrate the roof and close the former see-through
  // wedge between attic walls and roof.
  bucket.place(triangleGeo([1.401, 2.16, 1.02], [1.401, 2.16, -1.02], [1.401, 3.33, 0]), gableMat, {});
  bucket.place(triangleGeo([-1.401, 2.16, -1.02], [-1.401, 2.16, 1.02], [-1.401, 3.33, 0]), gableMat, {});

  // ---- Main roof ------------------------------------------------------------
  const eaveY = 2.04;
  const ridgeY = 3.32;
  const halfDepth = 1.24;
  const rise = ridgeY - eaveY;
  const slopeAngle = Math.atan2(rise, halfDepth);
  const slopeLen = Math.hypot(rise, halfDepth);
  const roofW = 3.28;

  // Front slope (+Z) and back slope (-Z). Slabs are centred on the exact roof
  // plane through (eaveY, halfDepth) and (ridgeY, 0); no floating offsets.
  // Keep the overhang small (the slab covers the wall top at z = ±1.0).
  bucket.place(scaleUV(box(roofW, 0.085, slopeLen + 0.06), 2.7, 2.15), roofMat, {
    p: [0, (eaveY + ridgeY) / 2, halfDepth / 2],
    r: [slopeAngle, 0, 0],
  });
  bucket.place(scaleUV(box(roofW, 0.085, slopeLen + 0.06), 2.7, 2.15), roofMat, {
    p: [0, (eaveY + ridgeY) / 2, -halfDepth / 2],
    r: [-slopeAngle, 0, 0],
  });
  // Ridge cap.
  bucket.place(scaleUV(new THREE.CylinderGeometry(0.075, 0.075, roofW + 0.06, 8, 1), 1, 3), ridgeMat, {
    p: [0, ridgeY + 0.06, 0],
    r: [0, 0, Math.PI / 2],
  });
  // Eave fascias.
  bucket.place(box(roofW, 0.09, 0.075), trim, { p: [0, eaveY + 0.005, halfDepth + 0.015] });
  bucket.place(box(roofW, 0.09, 0.075), trim, { p: [0, eaveY + 0.005, -halfDepth - 0.015] });
  // White rake boards on both gables.
  for (const side of [-1, 1] as const) {
    bucket.place(box(0.065, 0.115, slopeLen + 0.08), trim, {
      p: [side * (roofW / 2 + 0.005), (eaveY + ridgeY) / 2 + 0.008, halfDepth / 2],
      r: [slopeAngle, 0, 0],
    });
    bucket.place(box(0.065, 0.115, slopeLen + 0.08), trim, {
      p: [side * (roofW / 2 + 0.005), (eaveY + ridgeY) / 2 + 0.008, -halfDepth / 2],
      r: [-slopeAngle, 0, 0],
    });
  }

  // ---- Dormer ---------------------------------------------------------------
  // Dormer rule: the window's top frame must end well below the dormer roof
  // edge (and below the pediment beam). Here the frame ends at 2.97 while the
  // roof eave is at 3.06 and the pediment starts at 3.01, so the cornice can
  // never overlap the glass or its frame.
  const dx0 = 0.37;
  const dBodyBottom = 2.35;
  const dBodyTop = 3.05;
  bucket.place(new RoundedBoxGeometry(0.6, dBodyTop - dBodyBottom, 0.56, 2, 0.035), stucco, {
    p: [dx0, (dBodyTop + dBodyBottom) / 2, 0.62],
  });
  const dEave = 3.06;
  const dRidge = 3.34;
  const dHalfW = 0.38;
  const dRise = dRidge - dEave;
  const dAngle = Math.atan2(dRise, dHalfW);
  const dSlope = Math.hypot(dRise, dHalfW) + 0.035;
  bucket.place(scaleUV(box(dSlope, 0.058, 0.68), 0.55, 0.62), roofMat, {
    p: [dx0 - dHalfW / 2, (dEave + dRidge) / 2, 0.64],
    r: [0, 0, dAngle],
  });
  bucket.place(scaleUV(box(dSlope, 0.058, 0.68), 0.55, 0.62), roofMat, {
    p: [dx0 + dHalfW / 2, (dEave + dRidge) / 2, 0.64],
    r: [0, 0, -dAngle],
  });
  bucket.place(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 6), ridgeMat, {
    p: [dx0, dRidge + 0.035, 0.64],
    r: [Math.PI / 2, 0, 0],
  });
  // Dormer gable face + trim.
  bucket.place(triangleGeo([dx0 - 0.37, 3.01, 0.905], [dx0 + 0.37, 3.01, 0.905], [dx0, 3.33, 0.905]), gableMat, {});
  bucket.place(box(0.78, 0.055, 0.065), trim, { p: [dx0, 3.015, 0.915] });
  bucket.place(box(0.085, 0.085, 0.055), trim, { p: [dx0, 3.24, 0.92] });

  // ---- Chimney --------------------------------------------------------------
  bucket.place(new RoundedBoxGeometry(0.36, 1.0, 0.36, 2, 0.035), chimneyMat, { p: [0.95, 3.13, -0.38] });
  bucket.place(box(0.48, 0.085, 0.48), chimneyMat, { p: [0.95, 3.67, -0.38] });
  bucket.place(new THREE.CylinderGeometry(0.082, 0.1, 0.24, 8), clayMat, { p: [0.87, 3.82, -0.38] });
  bucket.place(new THREE.CylinderGeometry(0.082, 0.1, 0.2, 8), clayMat, { p: [1.04, 3.8, -0.4] });
  bucket.place(new THREE.CylinderGeometry(0.095, 0.095, 0.035, 8), ridgeMat, { p: [0.87, 3.95, -0.38] });

  // ---- Front terrace, step and flagstones -----------------------------------
  bucket.place(new RoundedBoxGeometry(3.36, 0.25, 0.68, 2, 0.045), terraceMat, { p: [0, 0.125, 1.34] });
  const flagTop = scaleUV(new THREE.PlaneGeometry(3.26, 0.6, 1, 1).rotateX(-Math.PI / 2), 2.65, 0.5);
  bucket.place(flagTop, flagMat, { p: [0, 0.253, 1.34] });
  bucket.place(new RoundedBoxGeometry(2.45, 0.13, 0.36, 2, 0.035), terraceMat, { p: [0.1, 0.065, 1.86] });
  const flagStep = scaleUV(new THREE.PlaneGeometry(2.35, 0.29, 1, 1).rotateX(-Math.PI / 2), 1.85, 0.25);
  bucket.place(flagStep, flagMat, { p: [0.1, 0.133, 1.86] });

  // ---- Windows --------------------------------------------------------------
  const addWindow = (
    parent: THREE.Matrix4,
    w: number,
    h: number,
    opts: { shutters?: boolean; flowerBox?: boolean; panes?: 'cross' | 'h' | 'none' } = {},
  ): void => {
    const { shutters = true, flowerBox = false, panes = 'cross' } = opts;
    // White frame and glowing glass.
    bucket.add(box(w + 0.16, h + 0.18, 0.075), trim, mul(parent, trs({ p: [0, 0, 0.025] })));
    bucket.add(box(w, h, 0.032), glassMat, mul(parent, trs({ p: [0, 0, 0.07] })));
    if (panes === 'cross' || panes === 'h') {
      bucket.add(box(w, 0.036, 0.036), trim, mul(parent, trs({ p: [0, 0, 0.089] })));
    }
    if (panes === 'cross') {
      bucket.add(box(0.036, h, 0.036), trim, mul(parent, trs({ p: [0, 0, 0.089] })));
    }
    // Sill.
    bucket.add(box(w + 0.26, 0.065, 0.18), trim, mul(parent, trs({ p: [0, -(h / 2 + 0.092), 0.065] })));

    if (shutters) {
      for (const side of [-1, 1] as const) {
        const sx = side * (w / 2 + 0.19);
        bucket.add(box(0.205, h + 0.08, 0.052), shutterMat, mul(parent, trs({ p: [sx, 0, 0.03] })));
        for (let s = -1.5; s <= 1.5; s += 1) {
          bucket.add(box(0.145, 0.025, 0.022), shutterDark, mul(parent, trs({ p: [sx, s * (h / 4.2), 0.06] })));
        }
        bucket.add(box(0.05, h + 0.1, 0.06), shutterDark, mul(parent, trs({ p: [side * (w / 2 + 0.085), 0, 0.035] })));
      }
    }

    if (flowerBox) {
      bucket.add(box(w + 0.3, 0.145, 0.2), woodMat, mul(parent, trs({ p: [0, -(h / 2 + 0.225), 0.17] })));
      // Small bushy plants + blossoms spill from the window box.
      const n = 7;
      for (let i = 0; i < n; i++) {
        const fx = (i / (n - 1) - 0.5) * (w + 0.22) + randomRange(rng, -0.035, 0.035);
        const local = trs({
          p: [fx, -(h / 2 + 0.15) + randomRange(rng, 0.02, 0.14), 0.19 + randomRange(rng, -0.04, 0.08)],
          s: [randomRange(rng, 0.07, 0.105), randomRange(rng, 0.065, 0.1), randomRange(rng, 0.07, 0.1)],
          r: [rng() * 2, rng() * TAU, rng() * 2],
        });
        decorParts.push({ geo: new THREE.IcosahedronGeometry(1, 0), color: pick(rng, ['#5b9f4f', '#6eae56', '#4f9149']), matrix: mul(parent, local) });
        if (i % 2 === 0) {
          const localB = trs({
            p: [fx + randomRange(rng, -0.035, 0.035), -(h / 2 + 0.12) + randomRange(rng, 0.08, 0.18), 0.22 + randomRange(rng, 0.0, 0.05)],
            s: randomRange(rng, 0.036, 0.055),
          });
          decorParts.push({ geo: new THREE.IcosahedronGeometry(1, 0), color: pick(rng, ['#ff7fa6', '#fff3da', '#ffd257', '#ff6f61']), matrix: mul(parent, localB) });
        }
      }
    }
  };

  // Front wall (+Z, z = 1.0).
  addWindow(trs({ p: [0.74, 1.23, 1.0] }), 0.5, 0.62, { shutters: true, flowerBox: true });
  addWindow(trs({ p: [-1.1, 1.25, 1.0] }), 0.21, 0.56, { shutters: false, panes: 'h' });
  // East wall (+X, x = 1.4) — fully visible from the default view.
  addWindow(trs({ p: [1.4, 1.23, -0.14], r: [0, Math.PI / 2, 0] }), 0.54, 0.62, { shutters: true, flowerBox: true });
  // West wall (-X).
  addWindow(trs({ p: [-1.4, 1.23, 0.08], r: [0, -Math.PI / 2, 0] }), 0.5, 0.6, { shutters: true, flowerBox: false });
  // Dormer front window.
  addWindow(trs({ p: [dx0, 2.72, 0.895] }), 0.32, 0.32, { shutters: false, panes: 'cross' });

  // Round gable windows ("portholes") east & west.
  for (const side of [-1, 1] as const) {
    const M = trs({ p: [side * 1.407, 2.72, 0], r: [0, side * (Math.PI / 2), 0] });
    const disc = new THREE.CircleGeometry(0.158, 20);
    bucket.add(disc, glassMat, mul(M, trs({ p: [0, 0, 0.012] })));
    const ring = new THREE.TorusGeometry(0.182, 0.033, 6, 24);
    bucket.add(ring, shutterMat, mul(M, trs({ p: [0, 0, 0.036] })));
    const outerRing = new THREE.TorusGeometry(0.228, 0.026, 6, 24);
    bucket.add(outerRing, trim, mul(M, trs({ p: [0, 0, 0.02] })));
    bucket.add(box(0.3, 0.026, 0.03), trim, mul(M, trs({ p: [0, 0, 0.042] })));
    bucket.add(box(0.026, 0.3, 0.03), trim, mul(M, trs({ p: [0, 0, 0.042] })));
  }

  // ---- Front door -----------------------------------------------------------
  const doorX = -0.55;
  const doorBottom = 0.255;
  const makeArch = (halfW: number, straightH: number, depth: number, bevel: number): THREE.ExtrudeGeometry => {
    const s = new THREE.Shape();
    s.moveTo(-halfW, 0);
    s.lineTo(halfW, 0);
    s.lineTo(halfW, straightH);
    s.absarc(0, straightH, halfW, 0, Math.PI, false);
    s.lineTo(-halfW, 0);
    const g = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
      curveSegments: 12,
      steps: 1,
    });
    g.computeVertexNormals();
    return g;
  };
  // White arched frame, then teal door leaf.
  bucket.place(makeArch(0.32, 0.76, 0.04, 0.012), trim, { p: [doorX, doorBottom, 1.0] });
  bucket.place(makeArch(0.265, 0.7, 0.06, 0.012), doorMat, { p: [doorX, doorBottom + 0.005, 1.022] });
  // Inset panels, slightly darker for depth.
  bucket.place(box(0.31, 0.3, 0.018), doorDark, { p: [doorX, doorBottom + 0.29, 1.094] });
  bucket.place(box(0.31, 0.18, 0.018), doorDark, { p: [doorX, doorBottom + 0.61, 1.094] });
  // Door porthole.
  const portholeY = doorBottom + 0.86;
  bucket.place(new THREE.CircleGeometry(0.062, 18), glassMat, { p: [doorX, portholeY, 1.104] });
  bucket.place(new THREE.TorusGeometry(0.072, 0.016, 6, 18), trim, { p: [doorX, portholeY, 1.107] });
  // Knob, backplate and decorative studs.
  bucket.place(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 12), brassMat, {
    p: [doorX + 0.185, doorBottom + 0.46, 1.092],
    r: [Math.PI / 2, 0, 0],
  });
  bucket.place(new THREE.SphereGeometry(0.032, 8, 6), brassMat, { p: [doorX + 0.185, doorBottom + 0.46, 1.12] });
  for (const [sx, sy] of [
    [-0.19, 0.15],
    [0.19, 0.15],
    [-0.19, 0.72],
    [0.19, 0.72],
  ] as const) {
    bucket.place(new THREE.SphereGeometry(0.014, 6, 4), brassMat, { p: [doorX + sx, doorBottom + sy, 1.095] });
  }

  // ---- Porch columns and pediment -------------------------------------------
  const porchCenterX = -0.575;
  const colZ = 1.56;
  for (const cx of [-1.25, 0.1]) {
    bucket.place(box(0.19, 0.11, 0.19), trim, { p: [cx, 0.305, colZ] });
    bucket.place(new THREE.CylinderGeometry(0.052, 0.06, 1.96, 10), trim, { p: [cx, 1.345, colZ] });
    bucket.place(new THREE.CylinderGeometry(0.075, 0.055, 0.075, 10), trim, { p: [cx, 2.33, colZ] });
    bucket.place(box(0.19, 0.1, 0.19), trim, { p: [cx, 2.4, colZ] });
  }
  // Entablature beam.
  bucket.place(box(1.68, 0.115, 0.15), trim, { p: [porchCenterX, 2.5, colZ] });
  // Porch gable roof, ridge running front-to-back.
  const pEave = 2.56;
  const pRidge = 2.99;
  const pHalfW = 0.87;
  const pRise = pRidge - pEave;
  const pAngle = Math.atan2(pRise, pHalfW);
  const pSlope = Math.hypot(pRise, pHalfW) + 0.04;
  bucket.place(scaleUV(box(pSlope, 0.065, 0.88), 0.68, 0.7), roofMat, {
    p: [porchCenterX - pHalfW / 2, (pEave + pRidge) / 2, 1.42],
    r: [0, 0, pAngle],
  });
  bucket.place(scaleUV(box(pSlope, 0.065, 0.88), 0.68, 0.7), roofMat, {
    p: [porchCenterX + pHalfW / 2, (pEave + pRidge) / 2, 1.42],
    r: [0, 0, -pAngle],
  });
  bucket.place(new THREE.CylinderGeometry(0.042, 0.042, 0.9, 6), ridgeMat, {
    p: [porchCenterX, pRidge + 0.032, 1.42],
    r: [Math.PI / 2, 0, 0],
  });
  // Pediment face and ornament.
  bucket.place(triangleGeo([porchCenterX - 0.84, 2.575, 1.865], [porchCenterX + 0.84, 2.575, 1.865], [porchCenterX, 2.985, 1.865]), gableMat, {});
  bucket.place(box(1.76, 0.07, 0.07), trim, { p: [porchCenterX, 2.565, 1.88] });
  bucket.place(new THREE.CircleGeometry(0.088, 16), brassMat, { p: [porchCenterX, 2.72, 1.882] });
  // Small sun-ray accent around the medallion.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    bucket.place(box(0.018, 0.055, 0.018), brassMat, {
      p: [porchCenterX + Math.cos(a) * 0.133, 2.72 + Math.sin(a) * 0.133, 1.882],
      r: [0, 0, a - Math.PI / 2],
    });
  }

  // ---- Wall lantern next to the door ---------------------------------------
  const lx = -0.05;
  bucket.place(box(0.09, 0.17, 0.028), darkMetal, { p: [lx, 1.62, 1.012] });
  bucket.place(box(0.032, 0.032, 0.17), darkMetal, { p: [lx, 1.72, 1.09] });
  bucket.place(box(0.11, 0.15, 0.11), glassMat, { p: [lx, 1.6, 1.16] });
  bucket.place(box(0.16, 0.038, 0.16), darkMetal, { p: [lx, 1.695, 1.16] });
  bucket.place(box(0.14, 0.03, 0.14), darkMetal, { p: [lx, 1.515, 1.16] });
  for (const [ox, oz] of [
    [-0.06, -0.06],
    [0.06, -0.06],
    [-0.06, 0.06],
    [0.06, 0.06],
  ] as const) {
    bucket.place(box(0.018, 0.16, 0.018), darkMetal, { p: [lx + ox, 1.6, 1.16 + oz] });
  }

  // ---- Merged house meshes --------------------------------------------------
  const houseMesh = bucket.build('house-materials');
  setShadows(houseMesh, true, true);
  group.add(houseMesh);

  // ---- Coloured decorations (window boxes, pots, vines) ---------------------
  // Terracotta pots with flowering plants flanking the door.
  const plantSpots: Array<[number, number, string]> = [
    [-0.04, 1.16, '#ff7fa6'],
    [-1.03, 1.15, '#ffd257'],
  ];
  for (const [px, pz, blossom] of plantSpots) {
    const potY = 0.25;
    decorParts.push({
      geo: new THREE.CylinderGeometry(0.115, 0.085, 0.2, 8),
      color: '#c96f4d',
      matrix: trs({ p: [px, potY + 0.1, pz] }),
    });
    decorParts.push({
      geo: new THREE.CylinderGeometry(0.122, 0.122, 0.032, 8),
      color: '#b86242',
      matrix: trs({ p: [px, potY + 0.205, pz] }),
    });
    for (let i = 0; i < 4; i++) {
      const a = rng() * TAU;
      const r = rng() * 0.07;
      decorParts.push({
        geo: new THREE.IcosahedronGeometry(1, 0),
        color: pick(rng, ['#5d9f4f', '#70ae57', '#4f9149']),
        matrix: trs({
          p: [px + Math.cos(a) * r, potY + 0.29 + rng() * 0.12, pz + Math.sin(a) * r],
          s: [randomRange(rng, 0.075, 0.115), randomRange(rng, 0.07, 0.1), randomRange(rng, 0.075, 0.115)],
        }),
      });
    }
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU;
      const r = 0.03 + rng() * 0.09;
      decorParts.push({
        geo: new THREE.IcosahedronGeometry(1, 0),
        color: i % 2 === 0 ? blossom : '#fff3da',
        matrix: trs({
          p: [px + Math.cos(a) * r, potY + 0.38 + rng() * 0.11, pz + Math.sin(a) * r],
          s: randomRange(rng, 0.035, 0.052),
        }),
      });
    }
  }

  // Flowering vine climbing the front-right corner of the house.
  const vineLeafColors = ['#4f924b', '#63a352', '#76b15b', '#579a4f'];
  const vineFlowerColors = ['#e75c9b', '#ff7faa', '#f58db7', '#d94b8c'];
  const vineAnchor: Array<[number, number, number]> = [];
  const bloomAnchor: Array<[number, number, number]> = [];
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const y = 0.38 + t * 1.88;
    const spread = Math.sin(t * Math.PI) * 0.18 + 0.04;
    const x = 1.33 - rng() * spread - (t > 0.72 ? (t - 0.72) * 1.9 : 0);
    const z = 1.045 + rng() * 0.035;
    vineAnchor.push([x, y, z]);
    if (i % 2 === 0 && i < 24) {
      bloomAnchor.push([x + randomRange(rng, -0.035, 0.035), y + randomRange(rng, -0.04, 0.04), z + 0.055]);
      if (rng() < 0.55) bloomAnchor.push([x + randomRange(rng, -0.07, 0.07), y + randomRange(rng, -0.07, 0.07), z + 0.06]);
    }
  }
  for (const [x, y, z] of vineAnchor) {
    decorParts.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: pick(rng, vineLeafColors),
      matrix: trs({ p: [x, y, z], s: [randomRange(rng, 0.065, 0.105), randomRange(rng, 0.055, 0.09), 0.055], r: [rng() * 2, rng() * 2, rng() * 2] }),
    });
  }
  for (const [x, y, z] of bloomAnchor) {
    decorParts.push({
      geo: new THREE.IcosahedronGeometry(1, 0),
      color: pick(rng, vineFlowerColors),
      matrix: trs({ p: [x, y, z], s: [randomRange(rng, 0.045, 0.067), randomRange(rng, 0.045, 0.06), 0.045] }),
    });
  }

  const decorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true });
  const decorGeo = mergeColored(decorParts, true);
  const decorMesh = new THREE.Mesh(decorGeo, decorMat);
  decorMesh.castShadow = true;
  decorMesh.receiveShadow = true;
  decorMesh.name = 'house-flowers-vine';
  group.add(decorMesh);

  // Thin dark streak inside the chimney pot so it reads as an opening.
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.07, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#2c201a' }),
  );
  hole.position.set(0.87, 3.969, -0.38);
  group.add(hole);

  const smokeOrigin = new THREE.Vector3(HOUSE.x + 0.87, baseY + 4.02, HOUSE.z - 0.38);
  const lanternWorld = new THREE.Vector3(HOUSE.x + lx, baseY + 1.6, HOUSE.z + 1.16);
  const windowGlowAnchors = [
    new THREE.Vector3(HOUSE.x + 0.74, baseY + 1.23, HOUSE.z + 1.12),
    new THREE.Vector3(HOUSE.x + 1.53, baseY + 1.23, HOUSE.z - 0.14),
  ];
  return { group, baseY, smokeOrigin, glassMaterial: glassMat, lanternWorld, windowGlowAnchors };
}
