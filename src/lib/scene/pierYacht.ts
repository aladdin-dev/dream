import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PIER, YACHT_NAME } from './config';
import { createDeckTexture, createYachtNameTexture } from './textures';
import { MeshMerger, setShadows, TAU } from './utils';

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

type P3 = [number, number, number];

function addCylinder(bucket: MeshMerger, material: THREE.Material, a: P3, b: P3, radius: number, radial = 5): void {
  const va = new THREE.Vector3(a[0], a[1], a[2]);
  const vb = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const mid = va.clone().addScaledVector(dir, 0.5);
  const geo = new THREE.CylinderGeometry(radius, radius, len, radial, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  bucket.add(geo, material, new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
}

export interface PierYachtResult {
  group: THREE.Group;
  yachtGroup: THREE.Group;
  cabinGlassMaterial: THREE.MeshStandardMaterial;
  mastLightMaterial: THREE.MeshStandardMaterial;
  mastLightWorld: THREE.Vector3;
  cabinGlowAnchors: THREE.Vector3[];
  update: (time: number) => void;
}

/** Wooden pier plus the moored sailing yacht «Мечта». */
export function createPierAndYacht(): PierYachtResult {
  const group = new THREE.Group();
  group.name = 'pier-and-yacht';

  // =========================================================================
  // PIER
  // =========================================================================
  const pier = new MeshMerger();
  const deckY = PIER.deckY;
  const pz0 = PIER.zStart + 0.08;
  const pzEnd = PIER.zEnd;
  const width = PIER.width;

  const pierWoodA = new THREE.MeshStandardMaterial({ color: '#b98452', roughness: 0.82 });
  const pierWoodB = new THREE.MeshStandardMaterial({ color: '#c99763', roughness: 0.82 });
  const pierWoodC = new THREE.MeshStandardMaterial({ color: '#aa7648', roughness: 0.84 });
  const pierBeam = new THREE.MeshStandardMaterial({ color: '#805e43', roughness: 0.86 });
  const pileMat = new THREE.MeshStandardMaterial({ color: '#74563f', roughness: 0.9 });
  const hemp = new THREE.MeshStandardMaterial({ color: '#e7d4b0', roughness: 0.92 });
  const brass = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.28, metalness: 0.68 });

  const pierPlankCount = Math.round((pzEnd - pz0) / 0.155);
  const pierStep = (pzEnd - pz0) / pierPlankCount;
  const plankMats = [pierWoodA, pierWoodB, pierWoodC];
  for (let i = 0; i < pierPlankCount; i++) {
    const z = pz0 + (i + 0.5) * pierStep;
    pier.place(box(width, 0.056, pierStep - 0.017), plankMats[i % 3], { p: [PIER.x, deckY - 0.028, z] });
  }
  // Short shore ramp board, sloping down onto the deck.
  pier.place(box(width, 0.056, 0.22), pierWoodB, {
    p: [PIER.x, deckY + 0.012, PIER.zStart - 0.055],
    r: [0.38, 0, 0],
  });
  // Two longitudinal stringers under the planks.
  for (const side of [-1, 1] as const) {
    pier.place(box(0.075, 0.11, pzEnd - pz0 + 0.2), pierBeam, {
      p: [PIER.x + side * (width / 2 - 0.11), deckY - 0.098, (pz0 + pzEnd) / 2],
    });
  }

  // Piles and cross beams.
  const pileZ = [pz0 + 0.08, 6.66, 7.33, pzEnd - 0.07];
  for (const z of pileZ) {
    pier.place(box(width + 0.08, 0.075, 0.095), pierBeam, { p: [PIER.x, deckY - 0.085, z] });
    for (const side of [-1, 1] as const) {
      const px = PIER.x + side * (width / 2 - 0.035);
      pier.place(new THREE.CylinderGeometry(0.06, 0.072, 1.42, 8), pileMat, { p: [px, 0.14, z] });
      pier.place(new THREE.CylinderGeometry(0.072, 0.072, 0.035, 8), brass, { p: [px, 0.865, z] });
    }
  }

  // Sagging rope rails connecting the piles on both sides.
  for (const side of [-1, 1] as const) {
    const px = PIER.x + side * (width / 2 - 0.035);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < pileZ.length; i++) {
      pts.push(new THREE.Vector3(px, 0.75, pileZ[i]));
      if (i < pileZ.length - 1) {
        const z0 = pileZ[i];
        const z1 = pileZ[i + 1];
        pts.push(new THREE.Vector3(px, 0.66, z0 + (z1 - z0) * 0.3));
        pts.push(new THREE.Vector3(px, 0.635, z0 + (z1 - z0) * 0.5));
        pts.push(new THREE.Vector3(px, 0.66, z0 + (z1 - z0) * 0.7));
      }
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    pier.add(new THREE.TubeGeometry(curve, 56, 0.018, 5, false), hemp);
  }
  // A pair of small mooring bollards near the outer end.
  for (const side of [-1, 1] as const) {
    pier.place(new THREE.CylinderGeometry(0.055, 0.065, 0.22, 8), pierBeam, { p: [PIER.x + side * 0.32, deckY + 0.11, pzEnd - 0.14] });
    pier.place(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 8), pierBeam, { p: [PIER.x + side * 0.32, deckY + 0.235, pzEnd - 0.14] });
  }

  const pierBuilt = pier.build('pier-materials');
  setShadows(pierBuilt, true, true);
  group.add(pierBuilt);

  // =========================================================================
  // YACHT «МЕЧТА»
  // =========================================================================
  const Y = PIER.yacht;
  const yacht = new THREE.Group();
  yacht.name = 'yacht';
  yacht.position.set(Y.x, 0, Y.z);
  group.add(yacht);

  const halfL = Y.length / 2;
  const halfBeam = Y.beam / 2;
  const yDeck = Y.deckY;
  const hullDepth = 0.78;

  const beamAt = (t: number): number => {
    if (t > 0.15) return halfBeam * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.15) / 0.85, 2)));
    return halfBeam * (1 - 0.16 * Math.pow(Math.max(0, -(t - 0.15) / 1.15), 2.2));
  };
  const depthAt = (t: number): number => hullDepth * (0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - t * t * 0.92)));
  const hullPoint = (t: number, u: number, side = 1, scale = 1): THREE.Vector3 => {
    const w = beamAt(t);
    const au = Math.abs(u);
    const flare = 1 - 0.06 * (1 - u * u);
    return new THREE.Vector3(t * halfL, yDeck - depthAt(t) * (1 - Math.pow(au, 3.4)), side * u * w * flare * scale);
  };

  // ---- Materials -----------------------------------------------------------
  const hullMat = new THREE.MeshStandardMaterial({
    color: '#fbf7ed',
    roughness: 0.24,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const hullTrim = new THREE.MeshStandardMaterial({ color: '#fbf7ed', roughness: 0.5 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#174e6b', roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide });
  const goldLineMat = new THREE.MeshStandardMaterial({ color: '#d9ac52', roughness: 0.35, metalness: 0.45, side: THREE.DoubleSide });
  const deckTex = createDeckTexture(4);
  const teakMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.76 });
  const teakTrimMat = new THREE.MeshStandardMaterial({ color: '#ad7848', roughness: 0.76 });
  const silverMat = new THREE.MeshStandardMaterial({ color: '#dde4e4', roughness: 0.3, metalness: 0.62 });
  const mastMat = new THREE.MeshStandardMaterial({ color: '#eae7dc', roughness: 0.38, metalness: 0.32 });
  const cabinGlassMat = new THREE.MeshStandardMaterial({ color: '#173847', roughness: 0.14, metalness: 0.4 });
  const mastLightMat = new THREE.MeshStandardMaterial({
    color: '#fff5d8',
    emissive: new THREE.Color('#ffd48a'),
    emissiveIntensity: 0.25,
    roughness: 0.24,
    metalness: 0,
  });
  const cushionMat = new THREE.MeshStandardMaterial({ color: '#2c8b97', roughness: 0.9 });
  const creamFabricMat = new THREE.MeshStandardMaterial({ color: '#f7efdd', roughness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({ color: '#f7f1e2', roughness: 0.88 });
  const sailTieMat = new THREE.MeshStandardMaterial({ color: '#304957', roughness: 0.62 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#584035', roughness: 0.56 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#e3cfa9', roughness: 0.92 });
  const fenderMat = new THREE.MeshStandardMaterial({ color: '#264a62', roughness: 0.6 });
  const lifebuoyMat = new THREE.MeshStandardMaterial({ color: '#fff9ed', roughness: 0.55 });
  const coralMat = new THREE.MeshStandardMaterial({ color: '#e96454', roughness: 0.65, side: THREE.DoubleSide });
  const riggingMat = new THREE.MeshStandardMaterial({ color: '#3d4b52', roughness: 0.48, metalness: 0.25 });

  // ---- Smooth hull surface --------------------------------------------------
  const stationCount = 26;
  const uCount = 14;
  const grid: THREE.Vector3[][] = [];
  for (let i = 0; i <= stationCount; i++) {
    const t = -1 + (2 * i) / stationCount;
    const row: THREE.Vector3[] = [];
    for (const side of [-1, 1]) {
      for (let j = 0; j <= uCount; j++) {
        const u = -1 + (2 * j) / uCount;
        const p = hullPoint(t, u, side);
        row.push(p);
      }
    }
    grid.push(row);
  }
  // Build port and starboard surfaces separately so the keel line stays clean.
  const hullPositions: number[] = [];
  const rowWidth = uCount + 1;
  for (const [startIndex] of [
    [0, 0],
    [rowWidth, 0],
  ] as const) {
    for (let i = 0; i < stationCount; i++) {
      for (let j = 0; j < uCount; j++) {
        const a = grid[i][startIndex + j];
        const b = grid[i][startIndex + j + 1];
        const c = grid[i + 1][startIndex + j];
        const d = grid[i + 1][startIndex + j + 1];
        hullPositions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        hullPositions.push(b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
      }
    }
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
  hullGeo.computeVertexNormals();
  hullGeo.computeBoundingSphere();
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hullMesh.name = 'yacht-hull';
  yacht.add(hullMesh);

  // ---- Deck with teak planks ------------------------------------------------
  const deckShape = new THREE.Shape();
  const outlineN = 32;
  for (let i = 0; i <= outlineN; i++) {
    const t = -1 + (2 * i) / outlineN;
    const x = t * halfL;
    const z = beamAt(t) * 0.985;
    if (i === 0) deckShape.moveTo(x, z);
    else deckShape.lineTo(x, z);
  }
  for (let i = outlineN; i >= 0; i--) {
    const t = -1 + (2 * i) / outlineN;
    deckShape.lineTo(t * halfL, -beamAt(t) * 0.985);
  }
  deckShape.closePath();
  const deckGeo = new THREE.ShapeGeometry(deckShape, 36);
  deckGeo.rotateX(-Math.PI / 2);
  deckGeo.translate(0, yDeck + 0.006, 0);
  const deckPos = deckGeo.getAttribute('position');
  const deckUv = deckGeo.getAttribute('uv');
  for (let i = 0; i < deckPos.count; i++) {
    // Planks run fore-and-aft; seams vary across the beam.
    deckUv.setXY(i, (deckPos.getZ(i) + 0.7) * 0.92 + 1, deckPos.getX(i) * 0.55 + 2);
  }
  deckUv.needsUpdate = true;
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deckGeo, teakMat);
  deckMesh.castShadow = false;
  deckMesh.receiveShadow = true;
  deckMesh.name = 'yacht-deck';
  yacht.add(deckMesh);

  // ---- Transom panel --------------------------------------------------------
  const transomPositions: number[] = [];
  const tStern = -1;
  const wStern = beamAt(tStern) * 0.994;
  const transomCenter = new THREE.Vector3(tStern * halfL, yDeck - 0.32, 0);
  const boundary: THREE.Vector3[] = [];
  for (let k = 0; k <= 12; k++) {
    const u = -1 + (2 * k) / 12;
    boundary.push(new THREE.Vector3(tStern * halfL, yDeck - depthAt(tStern) * (1 - Math.pow(Math.abs(u), 3.4)), u * wStern));
  }
  boundary.push(new THREE.Vector3(tStern * halfL, yDeck, wStern));
  boundary.push(new THREE.Vector3(tStern * halfL, yDeck, -wStern));
  for (let k = 0; k < boundary.length; k++) {
    const a = boundary[k];
    const b = boundary[(k + 1) % boundary.length];
    transomPositions.push(transomCenter.x, transomCenter.y, transomCenter.z, a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const transomGeo = new THREE.BufferGeometry();
  transomGeo.setAttribute('position', new THREE.Float32BufferAttribute(transomPositions, 3));
  transomGeo.computeVertexNormals();
  const transomMesh = new THREE.Mesh(transomGeo, hullMat);
  transomMesh.castShadow = true;
  transomMesh.receiveShadow = true;
  yacht.add(transomMesh);

  // ---- Colour stripes along the hull sides ---------------------------------
  const buildStripe = (u0: number, u1: number, material: THREE.Material, scale: number): THREE.Mesh => {
    const positions: number[] = [];
    const indices: number[] = [];
    const stations = 34;
    const rows = 2;
    const stride = rows + 1;
    for (const side of [-1, 1] as const) {
      const vertexOffset = positions.length / 3;
      for (let i = 0; i <= stations; i++) {
        const t = -0.995 + (1.99 * i) / stations;
        for (let j = 0; j < stride; j++) {
          const u = u0 + ((u1 - u0) * j) / rows;
          const p = hullPoint(t, u, side, scale);
          positions.push(p.x, p.y, p.z);
        }
      }
      for (let i = 0; i < stations; i++) {
        for (let j = 0; j < rows; j++) {
          const a = vertexOffset + i * stride + j;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  };
  yacht.add(buildStripe(0.775, 0.795, goldLineMat, 1.008));
  yacht.add(buildStripe(0.805, 0.895, stripeMat, 1.007));

  // ---- Bucket for the rest of the yacht ------------------------------------
  const yb = new MeshMerger();

  // Gunwale trim around the whole deck.
  const gunwalePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = -1 + (2 * i) / 28;
    gunwalePts.push(new THREE.Vector3(t * halfL, yDeck + 0.01, beamAt(t) * 0.985));
  }
  for (let i = 28; i >= 0; i--) {
    const t = -1 + (2 * i) / 28;
    gunwalePts.push(new THREE.Vector3(t * halfL, yDeck + 0.01, -beamAt(t) * 0.985));
  }
  const gunwaleCurve = new THREE.CatmullRomCurve3(gunwalePts, true, 'centripetal');
  yb.add(new THREE.TubeGeometry(gunwaleCurve, 96, 0.04, 6, true), hullTrim);

  // Cabin and roof.
  yb.place(new RoundedBoxGeometry(1.16, 0.38, 0.74, 3, 0.09), hullTrim, { p: [0.12, 0.77, 0] });
  yb.place(new RoundedBoxGeometry(1.24, 0.055, 0.8, 2, 0.045), hullTrim, { p: [0.12, 0.985, 0] });
  yb.place(box(1.02, 0.025, 0.68), teakTrimMat, { p: [0.1, 1.018, 0] });

  // Side windows with white frames.
  for (const side of [-1, 1] as const) {
    for (const [wx, ww] of [
      [-0.07, 0.34],
      [0.35, 0.3],
    ] as const) {
      yb.place(box(ww + 0.05, 0.215, 0.03), hullTrim, { p: [wx, 0.815, side * 0.372] });
      yb.place(box(ww, 0.17, 0.022), cabinGlassMat, { p: [wx, 0.815, side * 0.386] });
    }
    // Roof grab rail.
    yb.place(new THREE.CylinderGeometry(0.016, 0.016, 0.86, 6), silverMat, {
      p: [0.1, 1.082, side * 0.3],
      r: [0, 0, Math.PI / 2],
    });
    for (const rx of [-0.27, 0.1, 0.47]) {
      yb.place(new THREE.CylinderGeometry(0.013, 0.013, 0.06, 6), silverMat, { p: [rx, 1.055, side * 0.3] });
    }
  }
  // Front windscreen.
  yb.place(box(0.04, 0.25, 0.64), hullTrim, { p: [0.71, 0.82, 0] });
  yb.place(box(0.03, 0.2, 0.56), cabinGlassMat, { p: [0.735, 0.82, 0] });
  yb.place(box(0.035, 0.205, 0.032), hullTrim, { p: [0.75, 0.82, 0.0] });

  // Cockpit cushions and helm.
  yb.place(new RoundedBoxGeometry(0.38, 0.25, 0.95, 2, 0.045), hullTrim, { p: [-1.43, 0.705, 0] });
  yb.place(new RoundedBoxGeometry(0.34, 0.085, 0.88, 2, 0.035), cushionMat, { p: [-1.43, 0.865, 0] });
  for (const side of [-1, 1] as const) {
    yb.place(new RoundedBoxGeometry(0.66, 0.22, 0.2, 2, 0.04), hullTrim, { p: [-1.02, 0.69, side * 0.42] });
    yb.place(new RoundedBoxGeometry(0.62, 0.07, 0.175, 2, 0.03), cushionMat, { p: [-1.02, 0.835, side * 0.42] });
    yb.place(new RoundedBoxGeometry(0.07, 0.25, 0.36, 2, 0.03), cushionMat, {
      p: [-1.58, 0.99, side * 0.24],
      r: [0, 0, -0.16],
    });
  }
  // Helm console + wheel.
  yb.place(new RoundedBoxGeometry(0.3, 0.42, 0.56, 2, 0.07), hullTrim, { p: [-0.5, 0.79, 0] });
  yb.place(new RoundedBoxGeometry(0.33, 0.045, 0.6, 2, 0.05), teakTrimMat, { p: [-0.5, 1.005, 0] });
  yb.place(new THREE.TorusGeometry(0.145, 0.018, 6, 20), darkWoodMat, { p: [-0.685, 1.065, 0], r: [0, Math.PI / 2, 0] });
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI;
    addCylinder(
      yb,
      darkWoodMat,
      [-0.685, 1.065 + Math.cos(a) * 0.14, Math.sin(a) * 0.14],
      [-0.685, 1.065 - Math.cos(a) * 0.14, -Math.sin(a) * 0.14],
      0.011,
      4,
    );
  }
  yb.place(new THREE.SphereGeometry(0.035, 8, 6), brass, { p: [-0.685, 1.065, 0] });
  // Throttle lever.
  addCylinder(yb, silverMat, [-0.55, 1.02, 0.2], [-0.58, 1.23, 0.22], 0.015, 5);
  yb.place(new THREE.SphereGeometry(0.035, 6, 5), darkWoodMat, { p: [-0.58, 1.24, 0.22] });

  // Bow sunpad with a navy accent stripe.
  yb.place(new RoundedBoxGeometry(0.64, 0.075, 0.46, 2, 0.035), creamFabricMat, { p: [1.0, 0.628, 0] });
  yb.place(new RoundedBoxGeometry(0.62, 0.018, 0.075, 2, 0.02), stripeMat, { p: [1.0, 0.671, 0] });
  yb.place(new RoundedBoxGeometry(0.44, 0.06, 0.38, 2, 0.03), creamFabricMat, { p: [1.54, 0.615, 0] });

  // ---- Mast, boom and furled main sail -------------------------------------
  const mastX = 0.22;
  const mastBase = yDeck;
  const mastTop = 3.94;
  yb.place(new RoundedBoxGeometry(0.2, 0.09, 0.2, 2, 0.04), teakTrimMat, { p: [mastX, yDeck + 0.05, 0] });
  yb.place(new THREE.CylinderGeometry(0.027, 0.048, mastTop - mastBase, 10), mastMat, { p: [mastX, (mastTop + mastBase) / 2, 0] });
  yb.place(new THREE.SphereGeometry(0.042, 8, 6), brass, { p: [mastX, mastTop + 0.025, 0] });
  // Small masthead lamp: a brass fixture by day, a bright beacon at night.
  yb.place(new THREE.CylinderGeometry(0.052, 0.042, 0.035, 8), brass, { p: [mastX, mastTop + 0.062, 0] });
  yb.place(new THREE.SphereGeometry(0.063, 10, 8), mastLightMat, { p: [mastX, mastTop + 0.116, 0] });
  // Spreaders.
  yb.place(new THREE.CylinderGeometry(0.014, 0.014, 1.22, 6), mastMat, { p: [mastX, 2.74, 0], r: [Math.PI / 2, 0, 0] });
  yb.place(new THREE.SphereGeometry(0.026, 6, 5), mastMat, { p: [mastX, 2.74, 0.61] });
  yb.place(new THREE.SphereGeometry(0.026, 6, 5), mastMat, { p: [mastX, 2.74, -0.61] });

  // Boom, angled gently down towards the stern.
  addCylinder(yb, mastMat, [mastX, 1.57, 0], [-1.31, 1.37, 0], 0.032, 7);
  yb.place(new THREE.SphereGeometry(0.046, 8, 6), mastMat, { p: [mastX, 1.57, 0] });
  // Furled sail cover.
  yb.place(new THREE.CapsuleGeometry(0.105, 0.88, 5, 9), sailMat, { p: [-0.56, 1.35, 0], r: [0, 0, Math.PI / 2 + 0.095] });
  for (const sx of [-0.97, -0.56, -0.16]) {
    yb.place(new THREE.TorusGeometry(0.108, 0.012, 5, 14), sailTieMat, { p: [sx, 1.35 + (sx + 0.56) * 0.1, 0], r: [0, Math.PI / 2, 0] });
  }
  // Lazy jack / topping lift lines.
  addCylinder(yb, riggingMat, [mastX, mastTop - 0.08, 0], [-1.25, 1.39, 0], 0.009, 4);

  // Rigging.
  addCylinder(yb, riggingMat, [mastX, mastTop - 0.04, 0], [1.93, 0.68, 0], 0.011, 4); // forestay
  addCylinder(yb, riggingMat, [mastX, mastTop - 0.04, 0], [-1.86, 0.72, 0], 0.01, 4); // backstay
  for (const side of [-1, 1] as const) {
    addCylinder(yb, riggingMat, [mastX, mastTop - 0.06, 0], [mastX, 2.74, side * 0.6], 0.01, 4); // upper shroud
    addCylinder(yb, riggingMat, [mastX, 2.74, side * 0.6], [mastX, 0.65, side * 0.58], 0.01, 4); // lower shroud
    addCylinder(yb, riggingMat, [mastX, 2.74, side * 0.6], [-0.45, 0.64, side * 0.6], 0.009, 4); // aft lower
  }

  // Masthead pennant.
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([mastX, 3.92, 0, mastX, 3.74, 0, -0.24, 3.82, 0.03], 3));
  flagGeo.setIndex([0, 1, 2]);
  flagGeo.computeVertexNormals();
  yb.add(flagGeo, new THREE.MeshStandardMaterial({ color: '#e96454', roughness: 0.68, side: THREE.DoubleSide }));

  // ---- Bow rail, stern pushpit and lifebuoy --------------------------------
  const railPts: THREE.Vector3[] = [];
  const railT0 = 0.3;
  const railT1 = 0.965;
  const railSteps = 14;
  for (let i = 0; i <= railSteps; i++) {
    const t = railT0 + ((railT1 - railT0) * i) / railSteps;
    railPts.push(new THREE.Vector3(t * halfL, yDeck + 0.31, beamAt(t) * 0.93));
  }
  for (let i = railSteps; i >= 0; i--) {
    const t = railT0 + ((railT1 - railT0) * i) / railSteps;
    railPts.push(new THREE.Vector3(t * halfL, yDeck + 0.31, -beamAt(t) * 0.93));
  }
  yb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, false, 'centripetal'), 72, 0.017, 5, false), silverMat);
  for (const t of [0.32, 0.55, 0.77, 0.94]) {
    for (const side of [-1, 1] as const) {
      const x = t * halfL;
      const z = side * beamAt(t) * 0.93;
      addCylinder(yb, silverMat, [x, yDeck - 0.01, z], [x, yDeck + 0.31, z], 0.014, 5);
    }
  }
  // Stern pushpit.
  for (const side of [-1, 1] as const) {
    addCylinder(yb, silverMat, [-1.82, yDeck - 0.02, side * 0.43], [-1.82, yDeck + 0.48, side * 0.43], 0.016, 5);
  }
  addCylinder(yb, silverMat, [-1.82, yDeck + 0.48, -0.45], [-1.82, yDeck + 0.48, 0.45], 0.016, 5);
  // Lifebuoy on the stern rail.
  yb.place(new THREE.TorusGeometry(0.155, 0.045, 7, 22), lifebuoyMat, { p: [-1.86, yDeck + 0.4, 0.11], r: [0, Math.PI / 2, 0] });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    yb.place(box(0.035, 0.085, 0.095), coralMat, {
      p: [-1.865, yDeck + 0.4 + Math.sin(a) * 0.155, 0.11 + Math.cos(a) * 0.155],
      r: [a, 0, 0],
    });
  }

  // ---- Dock fenders and mooring lines --------------------------------------
  for (const fx of [-0.42, 0.08, 0.58]) {
    yb.place(new THREE.CapsuleGeometry(0.055, 0.19, 3, 7), fenderMat, { p: [fx, 0.38, -0.67] });
    addCylinder(yb, ropeMat, [fx, 0.5, -0.66], [fx, 0.65, -0.62], 0.012, 4);
  }
  addCylinder(yb, ropeMat, [0.92, 0.645, -0.56], [-0.92, 0.8, -0.84], 0.021, 5);
  addCylinder(yb, ropeMat, [-1.44, 0.66, -0.54], [-0.66, 0.8, -0.88], 0.021, 5);

  const yachtBuilt = yb.build('yacht-materials');
  setShadows(yachtBuilt, true, true);
  yacht.add(yachtBuilt);

  // ---- Name planes on both hull sides --------------------------------------
  const labelTex = createYachtNameTexture(YACHT_NAME, 8);
  const labelMat = new THREE.MeshBasicMaterial({
    map: labelTex,
    transparent: true,
    alphaTest: 0.015,
    depthWrite: false,
    toneMapped: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const labelGeo = new THREE.PlaneGeometry(1.04, 0.26);
  const labelFront = new THREE.Mesh(labelGeo, labelMat);
  labelFront.position.set(0.3, 0.462, 0.615);
  labelFront.rotation.y = 0.035;
  labelFront.renderOrder = 4;
  labelFront.name = 'yacht-name-starboard';
  const labelBack = new THREE.Mesh(labelGeo, labelMat);
  labelBack.position.set(0.3, 0.462, -0.615);
  labelBack.rotation.y = Math.PI - 0.035;
  labelBack.renderOrder = 4;
  labelBack.name = 'yacht-name-port';
  yacht.add(labelFront, labelBack);

  // ---- Foam rings where the hull meets the ocean ---------------------------
  const rippleMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rippleGeo = new THREE.RingGeometry(0.9, 1.0, 48);
  rippleGeo.rotateX(-Math.PI / 2);
  const ripple1 = new THREE.Mesh(rippleGeo, rippleMat);
  ripple1.position.set(Y.x - 0.05, 0.028, Y.z);
  ripple1.scale.set((halfL + 0.22) / 0.95, 1, (halfBeam + 0.28) / 0.95);
  ripple1.renderOrder = 1;
  ripple1.name = 'yacht-ripple';
  group.add(ripple1);

  const rippleMat2 = rippleMat.clone();
  rippleMat2.opacity = 0.055;
  const ripple2 = new THREE.Mesh(rippleGeo, rippleMat2);
  ripple2.name = 'yacht-ripple-2';
  ripple2.position.set(Y.x - 0.05, 0.026, Y.z);
  ripple2.scale.set((halfL + 0.5) / 0.95, 1, (halfBeam + 0.52) / 0.95);
  ripple2.renderOrder = 1;
  group.add(ripple2);

  const update = (time: number): void => {
    yacht.position.y = 0.025 * Math.sin(time * 0.85);
    yacht.rotation.z = 0.012 * Math.sin(time * 0.72 + 0.5);
    yacht.rotation.x = 0.014 * Math.sin(time * 0.63 + 1.2);
    const s1 = 1 + 0.018 * Math.sin(time * 1.35);
    ripple1.scale.x = ((halfL + 0.22) / 0.95) * s1;
    ripple1.scale.z = ((halfBeam + 0.28) / 0.95) * s1;
    ripple2.scale.x = ((halfL + 0.5) / 0.95) * (1.02 - 0.018 * Math.sin(time * 1.35 + 0.7));
    ripple2.scale.z = ((halfBeam + 0.52) / 0.95) * (1.02 - 0.018 * Math.sin(time * 1.35 + 0.7));
  };

  return {
    group,
    yachtGroup: yacht,
    cabinGlassMaterial: cabinGlassMat,
    mastLightMaterial: mastLightMat,
    mastLightWorld: new THREE.Vector3(Y.x + mastX, mastTop + 0.116, Y.z),
    cabinGlowAnchors: [
      new THREE.Vector3(Y.x + 0.14, 0.815, Y.z + 0.45),
      new THREE.Vector3(Y.x + 0.14, 0.815, Y.z - 0.45),
    ],
    update,
  };
}
