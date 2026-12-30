import * as THREE from 'three';
import { BRIDGE } from './config';
import { groundHeight } from './terrain';
import { MeshMerger, setShadows } from './utils';

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

export interface BridgeResult {
  group: THREE.Group;
  xCenter: number;
  zCenter: number;
  glassMaterial: THREE.MeshStandardMaterial;
  lanternGlowAnchors: THREE.Vector3[];
}

/** A white arched garden footbridge with a warm teak deck and lantern posts. */
export function createBridge(): BridgeResult {
  const zCenter = BRIDGE.z;
  const xWest = BRIDGE.xWest;
  const xEast = BRIDGE.xEast;
  const length = xEast - xWest;
  const xCenter = (xEast + xWest) / 2;
  const yWest = groundHeight(xWest, zCenter);
  const yEast = groundHeight(xEast, zCenter);
  const rise = BRIDGE.rise;
  const halfW = BRIDGE.width / 2;

  const group = new THREE.Group();
  group.name = 'garden-bridge';
  group.position.set(xCenter, 0, zCenter);

  const bucket = new MeshMerger();

  const white = new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 0.68 });
  const whiteShade = new THREE.MeshStandardMaterial({ color: '#efe3cf', roughness: 0.78 });
  const woodA = new THREE.MeshStandardMaterial({ color: '#b98351', roughness: 0.78 });
  const woodB = new THREE.MeshStandardMaterial({ color: '#c69360', roughness: 0.78 });
  const woodC = new THREE.MeshStandardMaterial({ color: '#ad7848', roughness: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.28, metalness: 0.68 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#2f4647', roughness: 0.45, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#ffe1a1',
    emissive: new THREE.Color('#ffb04d'),
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  const localX = (s: number): number => -length / 2 + s * length;
  const deckY = (s: number): number => yWest + (yEast - yWest) * s + 4 * rise * s * (1 - s) + 0.06;
  const slopeAt = (s: number): number => (yEast - yWest + 4 * rise * (1 - 2 * s)) / length;

  // ---- Deck planks ---------------------------------------------------------
  const plankCount = 20;
  const step = length / plankCount;
  const plankLen = step - 0.014;
  const woods = [woodA, woodB, woodC];
  for (let i = 0; i < plankCount; i++) {
    const s = (i + 0.5) / plankCount;
    const x = localX(s);
    bucket.place(box(plankLen, 0.058, BRIDGE.width + 0.03), woods[i % 3], {
      p: [x, deckY(s) - 0.029, 0],
      r: [0, 0, Math.atan(slopeAt(s))],
    });
    // Dark rim under each plank hints at the gaps between boards.
    if (i % 2 === 0) {
      bucket.place(box(0.012, 0.05, BRIDGE.width - 0.02), woodC, {
        p: [x - plankLen / 2 - 0.001, deckY(s) - 0.055, 0],
        r: [0, 0, Math.atan(slopeAt(s))],
      });
    }
  }

  // ---- Curved structural beams and rails ----------------------------------
  const curveSamples = 9;
  const sidePoints = (z: number, yOff: number, sFrom = 0, sTo = 1, count = curveSamples): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const s = sFrom + ((sTo - sFrom) * i) / (count - 1);
      pts.push(new THREE.Vector3(localX(s), deckY(s) + yOff, z));
    }
    return pts;
  };
  const tube = (pts: THREE.Vector3[], radius: number, radial = 6): THREE.TubeGeometry =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 30, radius, radial, false);

  for (const side of [-1, 1] as const) {
    const zRail = side * (halfW - 0.035);
    const zBeam = side * (halfW - 0.08);

    // Curved white stringers under the deck.
    bucket.place(tube(sidePoints(zBeam, -0.105), 0.06), whiteShade, {});
    // Handrail and mid rail.
    bucket.place(tube(sidePoints(zRail, 0.6), 0.038), white, {});
    bucket.place(tube(sidePoints(zRail, 0.3), 0.024, 5), white, {});
    // Slender white balusters between deck and handrail.
    for (let k = 1; k <= 15; k++) {
      const s = k / 16;
      bucket.place(box(0.032, 0.57, 0.032), white, {
        p: [localX(s), deckY(s) + 0.3, zRail],
        r: [0, 0, Math.atan(slopeAt(s))],
      });
    }
  }

  // ---- Posts, finials and lanterns ----------------------------------------
  const postS = [0, 0.2, 0.4, 0.6, 0.8, 1];
  for (const s of postS) {
    const isEnd = s === 0 || s === 1;
    for (const side of [-1, 1] as const) {
      const z = side * (halfW - 0.035);
      const base = deckY(s) - 0.06;
      const top = deckY(s) + (isEnd ? 0.74 : 0.7);
      const h = top - base;
      const x = localX(s);
      bucket.place(box(0.072, h, 0.072), white, { p: [x, base + h / 2, z] });
      // Decorative collar and post cap.
      bucket.place(box(0.11, 0.045, 0.11), whiteShade, { p: [x, deckY(s) + 0.5, z] });
      bucket.place(box(0.115, 0.05, 0.115), white, { p: [x, top + 0.02, z] });

      if (isEnd) {
        // Warm little lantern on each entrance post.
        bucket.place(new THREE.SphereGeometry(0.05, 8, 6), brass, { p: [x, top + 0.065, z] });
        bucket.place(box(0.015, 0.09, 0.015), darkMetal, { p: [x, top + 0.11, z] });
        bucket.place(box(0.105, 0.14, 0.105), glass, { p: [x, top + 0.205, z] });
        for (const [ox, oz] of [
          [-0.056, -0.056],
          [0.056, -0.056],
          [-0.056, 0.056],
          [0.056, 0.056],
        ] as const) {
          bucket.place(box(0.016, 0.15, 0.016), darkMetal, { p: [x + ox, top + 0.205, z + oz] });
        }
        bucket.place(box(0.135, 0.03, 0.135), darkMetal, { p: [x, top + 0.29, z] });
        bucket.place(new THREE.ConeGeometry(0.098, 0.075, 4), darkMetal, { p: [x, top + 0.345, z], r: [0, Math.PI / 4, 0] });
        bucket.place(new THREE.SphereGeometry(0.028, 6, 5), brass, { p: [x, top + 0.4, z] });
      } else {
        bucket.place(new THREE.SphereGeometry(0.045, 8, 6), brass, { p: [x, top + 0.075, z] });
      }
    }
  }

  // Two extra cross-braces under the arch (just visible from low angles).
  for (const s of [0.3, 0.7]) {
    bucket.place(box(0.07, 0.07, BRIDGE.width - 0.12), whiteShade, {
      p: [localX(s), deckY(s) - 0.13, 0],
    });
  }

  const built = bucket.build('bridge-materials');
  setShadows(built, true, true);
  group.add(built);

  // Landing shoes on each bank help the bridge settle into the lawn.
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#e7d7b8', roughness: 0.9 });
  for (const [x, s] of [
    [localX(0) - 0.02, 0],
    [localX(1) + 0.02, 1],
  ] as const) {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, BRIDGE.width + 0.14), shoeMat);
    shoe.position.set(x, deckY(s) - 0.08, 0);
    shoe.castShadow = true;
    shoe.receiveShadow = true;
    group.add(shoe);
  }

  const lanternGlowAnchors: THREE.Vector3[] = [];
  for (const s of [0, 1]) {
    for (const side of [-1, 1] as const) {
      lanternGlowAnchors.push(new THREE.Vector3(
        xCenter + localX(s),
        deckY(s) + 0.945,
        zCenter + side * (halfW - 0.035),
      ));
    }
  }
  return { group, xCenter, zCenter, glassMaterial: glass, lanternGlowAnchors };
}
