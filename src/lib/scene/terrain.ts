import { BEACH_LOUNGE, HOME_ISLAND, MOUNTAIN_ISLAND, RIVER } from './config';

export type LobeName = 'home' | 'mount';

export interface TerrainInfo {
  /** Height above sea level; negative values are below the waterline. */
  h: number;
  lobe: LobeName;
  /** Normalised radial distance from the lobe centre (1 ≈ coastline). */
  d: number;
  theta: number;
  /** 0..1 weight of the seaward (south-east) beach sector on the home lobe. */
  sea: number;
  /** Edge falloff: 1 on the plateau, 0 at the coast. */
  edge: number;
  /** Signed distance to the nearest river bank; negative inside the river. */
  riverDist: number;
  /** Sum of mountain peak contributions. */
  peak: number;
  /** Where the flat green plateau ends (home lobe only). */
  greenStart: number;
}

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Winding river centreline. */
export function riverX(z: number): number {
  return -0.6 + 0.72 * Math.sin(0.42 * z + 0.35) + 0.1 * z;
}

/** Derivative dx/dz of the river centreline. */
export function riverDX(z: number): number {
  return 0.72 * 0.42 * Math.cos(0.42 * z + 0.35) + 0.1;
}

export function riverHalfWidth(z: number): number {
  return 0.7 + 0.075 * Math.sin(0.83 * z + 0.4) + 0.03 * Math.sin(2.1 * z + 0.2);
}

/** Organic coastline variation, shared by sampling and water shaders. */
export function angularScale(theta: number, phase: number): number {
  return (
    1 +
    0.055 * Math.sin(3 * theta + phase) +
    0.032 * Math.sin(5 * theta + phase * 1.7) +
    0.018 * Math.sin(2 * theta - phase * 0.6)
  );
}

/** Deterministic 2D value noise (0..1). */
export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm(x: number, z: number): number {
  return valueNoise(x, z) * 0.6 + valueNoise(x * 2.03 + 11.7, z * 2.03 - 5.1) * 0.3 + valueNoise(x * 4.1 - 3.3, z * 4.1 + 8.2) * 0.1;
}

/** Evaluates the bank factor that lowers land next to the river. */
function bankFactor(riverDist: number): number {
  if (riverDist <= 0) return 0;
  return smoothstep(0, RIVER.bankWidth, riverDist);
}

/** Depth of the river bed. Inside the island the banks meet the water at y=0
 *  and slope smoothly under the river ribbon, so the mesh is continuous. */
function riverBedHeight(riverDist: number): number {
  return -0.68 * smoothstep(0, 0.34, Math.max(0, -riverDist));
}

/**
 * Single source of truth for the island silhouette and heights.
 * The home lobe lies east of the river, the mountain lobe west of it.
 */
export function sampleTerrain(x: number, z: number): TerrainInfo {
  const rx = riverX(z);
  const half = riverHalfWidth(z);
  const riverDist = Math.abs(x - rx) - half;
  const lobe: LobeName = x < rx ? 'mount' : 'home';

  if (lobe === 'home') {
    const L = HOME_ISLAND;
    const dx = (x - L.cx) / L.rx;
    const dz = (z - L.cz) / L.rz;
    const theta = Math.atan2(dz, dx);
    const R = angularScale(theta, L.phase);
    const d = Math.hypot(dx, dz) / R;
    const sea = smoothstep(0.15, 0.85, 0.5 + 0.5 * Math.cos(theta - L.beachAngle));
    const greenStart = lerp(0.77, 0.67, sea);
    const edge = 1 - smoothstep(greenStart, 1.035, d);

    let h: number;
    if (d <= 1.035) {
      const undulation = 0.014 * Math.sin(x * 1.55) * Math.cos(z * 1.25);
      h = L.baseHeight * edge + undulation * smoothstep(greenStart, greenStart - 0.12, d);
    } else {
      h = -0.78 * smoothstep(1.035, 1.18, d);
    }

    // The channel only cuts through dry land. Inside the river the terrain
    // continues as a smooth bed (hidden under the water ribbon), and outside
    // the channel it rises continuously from the waterline into the bank.
    if (d <= 1.035 && riverDist <= 0) {
      // Shallows smoothly at the coast, then reaches full depth inside.
      h = riverBedHeight(riverDist) * smoothstep(1.035, 0.95, d);
    } else if (d <= 1.035) {
      h *= bankFactor(riverDist);
    }

    // Small level shelf for the beach sun-lounger podium. Only terrain above
    // the shelf height is cut down and smoothly blended into the surrounding
    // beach, so the shoreline and the sea are left untouched.
    const padDx = Math.max(Math.abs(x - BEACH_LOUNGE.x) - BEACH_LOUNGE.padHalfW, 0);
    const padDz = Math.max(Math.abs(z - BEACH_LOUNGE.z) - BEACH_LOUNGE.padHalfD, 0);
    const padDist = Math.hypot(padDx, padDz);
    if (padDist < BEACH_LOUNGE.padBlend && h > BEACH_LOUNGE.padHeight) {
      const padMix = 1 - smoothstep(0, BEACH_LOUNGE.padBlend, padDist);
      h = lerp(h, BEACH_LOUNGE.padHeight, padMix);
    }

    return { h, lobe, d, theta, sea, edge, riverDist, peak: 0, greenStart };
  }

  const M = MOUNTAIN_ISLAND;
  const dx = (x - M.cx) / M.rx;
  const dz = (z - M.cz) / M.rz;
  const theta = Math.atan2(dz, dx);
  const R = angularScale(theta, M.phase);
  const d = Math.hypot(dx, dz) / R;
  const greenStart = 0.68;
  const edge = 1 - smoothstep(greenStart, 1.035, d);

  let peak = 0;
  for (const p of M.peaks) {
    const px = (x - p.x) / p.sx;
    const pz = (z - p.z) / p.sz;
    peak += p.height * Math.exp(-(px * px + pz * pz));
  }

  let h: number;
  if (d <= 1.035) {
    const plateau = M.baseHeight + 0.02 * Math.sin(x * 1.1 + z * 0.8);
    h = edge * (plateau + peak);
  } else {
    h = -0.78 * smoothstep(1.035, 1.18, d);
  }

  if (d <= 1.035 && riverDist <= 0) {
    h = riverBedHeight(riverDist) * smoothstep(1.035, 0.95, d);
  } else if (d <= 1.035) {
    h *= bankFactor(riverDist);
  }

  return { h, lobe, d, theta, sea: 0, edge, riverDist, peak, greenStart };
}

/** Local slope magnitude (rise over run) from central differences. */
export function terrainSlope(x: number, z: number, eps = 0.09): number {
  const hx = sampleTerrain(x + eps, z).h - sampleTerrain(x - eps, z).h;
  const hz = sampleTerrain(x, z + eps).h - sampleTerrain(x, z - eps).h;
  return Math.hypot(hx, hz) / (2 * eps);
}

/** Ground height helper for placing props; never returns less than zero. */
export function groundHeight(x: number, z: number): number {
  return Math.max(0, sampleTerrain(x, z).h);
}

/** True when the point is inside the carved river channel. */
export function inRiver(x: number, z: number, margin = 0): boolean {
  return Math.abs(x - riverX(z)) < riverHalfWidth(z) + margin;
}

/** A point across the river at longitudinal coordinate z (lateral along x). */
export function riverPoint(z: number, lateral = 0): { x: number; z: number } {
  return { x: riverX(z) + lateral, z };
}

/** Points bounding the main island — used for camera fitting and ocean map. */
export const WORLD_BOUNDS = {
  mapXMin: -15,
  mapXMax: 16.5,
  mapZMin: -11,
  mapZMax: 14.5,
  plumeRadius: 1400,
} as const;
