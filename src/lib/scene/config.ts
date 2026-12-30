/**
 * Central art-direction and layout configuration.
 * All island geometry is procedural, so changing sizes or positions here
 * is enough to re-compose the scene without touching mesh builders.
 */

export const WISH_TEXT =
  'Пусть в этом году твоя заветная мечта наконец обретёт свой берег';

export const YACHT_NAME = 'Мечта';

export type Vec2 = readonly [x: number, z: number];

export const HOME_ISLAND = {
  cx: 3.55,
  cz: 0.55,
  rx: 6.75,
  rz: 6.05,
  baseHeight: 1.55,
  phase: 0.7,
  /** Direction (radians) where the wide sandy beach opens to the sea. */
  beachAngle: 0.8,
} as const;

export const MOUNTAIN_ISLAND = {
  cx: -4.35,
  cz: -0.25,
  rx: 4.95,
  rz: 5.65,
  baseHeight: 1.45,
  phase: 2.1,
  peaks: [
    { x: -4.9, z: -0.7, height: 4.65, sx: 2.05, sz: 2.35 },
    { x: -3.0, z: -2.75, height: 1.25, sx: 1.35, sz: 1.55 },
    { x: -5.95, z: 1.35, height: 0.85, sx: 1.3, sz: 1.9 },
  ],
} as const;

/** The little lighthouse stands on the highest point of the mountain lobe. */
export const LIGHTHOUSE = {
  x: -4.88,
  z: -0.68,
} as const;

export const RIVER = {
  // Short stubs beyond the real mouths let the ribbon fade into the sea
  // without painting foam or river water far out in the bay.
  zMin: -4.35,
  zMax: 6.35,
  bankWidth: 0.54,
} as const;

export const BRIDGE = {
  z: 1.85,
  xEast: 1.98,
  xWest: -1.48,
  width: 0.92,
  rise: 0.5,
} as const;

export const HOUSE = {
  x: 3.85,
  z: 0,
  width: 2.8,
  depth: 2.0,
  terraceOverhang: 0.3,
  terraceDepth: 0.68,
  terraceXOverhang: 0.3,
} as const;

export const GAZEBO = {
  x: 6.85,
  z: 0.05,
  floorRadius: 1.0,
  columnRadius: 0.82,
  roofRadius: 1.28,
  columns: 6,
  entranceAngle: Math.PI / 2,
} as const;

export const PIER = {
  x: 5.12,
  zStart: 5.84,
  zEnd: 8.06,
  width: 0.86,
  deckY: 0.5,
  yacht: {
    x: 6.4,
    z: 8.74,
    length: 3.9,
    beam: 1.28,
    deckY: 0.58,
  },
} as const;

/**
 * Sun-loungers and parasol on the beach. Their shared podium needs a level
 * footprint, so the terrain sampler cuts a small sandy shelf into the beach
 * here (only lowering ground, never raising it) and props.ts builds a low
 * wooden deck on top of it.
 */
export const BEACH_LOUNGE = {
  x: 3.58,
  z: 5.9,
  yaw: 0.12,
  halfW: 0.86,
  halfD: 0.74,
  /** Flat shelf half-extents (a little larger than the deck) and blend width. */
  padHalfW: 0.95,
  padHalfD: 0.87,
  padHeight: 0.42,
  padBlend: 0.75,
} as const;

export const YARD = {
  xMin: 5.62,
  xMax: 8.22,
  zMin: -1.12,
  zMax: 2.4,
  /** The west fence has a wide gate opening into the house terrace. */
  westFenceMaxZ: 1.05,
} as const;

/** Yellow stepping-stone path: house terrace → gazebo. */
export const YELLOW_PATH: Vec2[] = [
  [5.5, 1.38],
  [5.82, 1.76],
  [6.24, 1.93],
  [6.64, 1.86],
  [6.92, 1.58],
  [6.92, 1.16],
];

/** Light flagstone path: house terrace → pier. */
export const PIER_PATH: Vec2[] = [
  [4.95, 2.2],
  [4.88, 2.72],
  [4.94, 3.36],
  [5.04, 4.08],
  [5.1, 4.82],
  [5.12, 5.58],
];

/** Light flagstone path: house terrace → bridge. */
export const BRIDGE_PATH: Vec2[] = [
  [3.28, 2.22],
  [2.96, 2.22],
  [2.66, 2.16],
  [2.33, 2.05],
  [2.02, 1.88],
];

/** Earth trail on the mountain: bridge landing → lookout bench. */
export const MOUNTAIN_TRAIL: Vec2[] = [
  [-1.48, 1.85],
  [-2.05, 2.05],
  [-2.62, 1.84],
  [-3.12, 1.5],
  [-3.66, 1.38],
  [-4.14, 1.42],
  [-4.6, 1.28],
  [-5.0, 1.34],
  [-5.32, 1.46],
];

/** Coconut palms on the home side: [x, z, scale, rotation]. */
export const PALMS: ReadonlyArray<readonly [number, number, number, number]> = [
  [8.55, 2.6, 1.08, 0.7],
  [9.0, -0.75, 0.96, 4.6],
  [7.55, -1.88, 1.12, 4.1],
  [7.35, 4.8, 0.96, 5.3],
  [1.58, -2.55, 0.92, 3.3],
];

/** A few extra broadleaf trees soften the home side silhouette. */
export const HOME_TREES: ReadonlyArray<readonly [number, number, number, number, string]> = [
  [5.25, -2.55, 0.92, 2.1, 'lime'],
  [2.72, -1.92, 0.72, 4.4, 'green'],
];

export const TERRACE = {
  /** Top of the front stone terrace, relative to local ground. */
  y: 0.25,
} as const;
