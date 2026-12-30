import { describe, expect, it } from 'vitest';
import {
  BEACH_LOUNGE,
  BRIDGE,
  BRIDGE_PATH,
  GAZEBO,
  HOUSE,
  LIGHTHOUSE,
  MOUNTAIN_TRAIL,
  PALMS,
  PIER,
  PIER_PATH,
  RIVER,
  WISH_TEXT,
  YACHT_NAME,
  YARD,
  YELLOW_PATH,
} from '../src/lib/scene/config';
import {
  groundHeight,
  inRiver,
  riverHalfWidth,
  riverX,
  sampleTerrain,
  terrainSlope,
} from '../src/lib/scene/terrain';

describe('пожелание и название яхты', () => {
  it('текст пожелания совпадает с требованием', () => {
    expect(WISH_TEXT).toBe('Пусть в этом году твоя заветная мечта наконец обретёт свой берег');
  });

  it('на бортах яхты — название «Мечта»', () => {
    expect(YACHT_NAME).toBe('Мечта');
  });
});

describe('рельеф острова', () => {
  it('дом и беседка стоят на ровном зелёном плато домашней части', () => {
    const house = sampleTerrain(HOUSE.x, HOUSE.z);
    const gazebo = sampleTerrain(GAZEBO.x, GAZEBO.z);
    expect(house.lobe).toBe('home');
    expect(gazebo.lobe).toBe('home');
    expect(house.h).toBeGreaterThan(1.45);
    expect(gazebo.h).toBeGreaterThan(1.4);
    expect(Math.abs(house.h - gazebo.h)).toBeLessThan(0.08);
  });

  it('южный пляж полого спускается от плато к морю', () => {
    // Sample east of the sun-lounger shelf, which is levelled separately.
    const heights = [4.3, 4.8, 5.4, 5.9, 6.25].map((z) => groundHeight(6.2, z));
    expect(heights[0]).toBeGreaterThan(1.3);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeLessThan(heights[i - 1]);
    expect(heights[heights.length - 1]).toBeLessThan(0.25);
    // Waterline: the shore gives way to the sea.
    expect(sampleTerrain(6.2, 6.85).h).toBeLessThan(0);
  });

  it('под лежаками вырезана ровная песчаная полка под подиум', () => {
    const { x, z, padHalfW, padHalfD, padHeight, padBlend } = BEACH_LOUNGE;
    for (const dx of [-padHalfW, 0, padHalfW]) {
      for (const dz of [-padHalfD, 0, padHalfD]) {
        expect(sampleTerrain(x + dx, z + dz).h).toBeLessThanOrEqual(padHeight + 1e-6);
      }
    }
    // Beyond the blend the natural beach slope is untouched.
    expect(sampleTerrain(x, z - padHalfD - padBlend - 0.2).h).toBeGreaterThan(padHeight + 0.2);
  });

  it('гора заметно выше домашней части и имеет каменистую вершину', () => {
    const home = sampleTerrain(HOUSE.x, HOUSE.z);
    let peak = { h: -Infinity, x: 0, z: 0 };
    for (let x = -7; x <= -2; x += 0.1) {
      for (let z = -4; z <= 2; z += 0.1) {
        const h = sampleTerrain(x, z).h;
        if (h > peak.h) peak = { h, x, z };
      }
    }
    expect(peak.h).toBeGreaterThan(5.8);
    expect(peak.h - home.h).toBeGreaterThan(4);
    expect(sampleTerrain(peak.x, peak.z).lobe).toBe('mount');
  });

  it('маяк стоит на самой высокой части горы', () => {
    expect(sampleTerrain(LIGHTHOUSE.x, LIGHTHOUSE.z).lobe).toBe('mount');
    expect(groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z)).toBeGreaterThan(6);
  });

  it('на горе встречаются и крутые, и пологие участки', () => {
    const slopes: number[] = [];
    for (let x = -8; x <= -1.5; x += 0.4) {
      for (let z = -4.5; z <= 4.5; z += 0.4) {
        const info = sampleTerrain(x, z);
        if (info.lobe === 'mount' && info.d < 0.85 && info.h > 1.5) slopes.push(terrainSlope(x, z));
      }
    }
    expect(slopes.length).toBeGreaterThan(30);
    expect(Math.max(...slopes)).toBeGreaterThan(0.8);
    expect(Math.min(...slopes)).toBeLessThan(0.35);
  });
});

describe('река и пролив', () => {
  it('извилистая река проходит через центр острова и делит его на две части', () => {
    const meanders = [];
    for (let z = -3.0; z <= 3.0; z += 0.3) {
      const x = riverX(z);
      const info = sampleTerrain(x, z);
      expect(info.h).toBeLessThan(-0.55);
      expect(inRiver(x, z, 0.02)).toBe(true);
    }
    // Winding: the centreline swings by more than a unit across the island.
    for (let z = -4.5; z <= 4.8; z += 0.3) meanders.push(riverX(z));
    expect(Math.max(...meanders) - Math.min(...meanders)).toBeGreaterThan(1.2);
    for (let z = RIVER.zMin; z <= RIVER.zMax; z += 0.25) {
      expect(sampleTerrain(riverX(z), z).h).toBeLessThan(0);
    }

    for (const z of [-2.4, -1, 0.5, 1.85, 2.8, 3.8]) {
      const half = riverHalfWidth(z);
      const leftHeights: number[] = [];
      const rightHeights: number[] = [];
      for (let off = 0.8; off <= 2.2; off += 0.1) {
        leftHeights.push(sampleTerrain(riverX(z) - half - off, z).h);
        rightHeights.push(sampleTerrain(riverX(z) + half + off, z).h);
      }
      expect(sampleTerrain(riverX(z) - half - 1.0, z).lobe).toBe('mount');
      expect(sampleTerrain(riverX(z) + half + 1.0, z).lobe).toBe('home');
      expect(Math.max(...leftHeights)).toBeGreaterThan(0.3);
      expect(Math.max(...rightHeights)).toBeGreaterThan(0.3);
    }
  });

  it('река достаточно широка для рыб и моста', () => {
    for (let z = RIVER.zMin + 0.5; z <= RIVER.zMax - 0.5; z += 0.4) {
      expect(riverHalfWidth(z)).toBeGreaterThanOrEqual(0.59);
    }
    expect(BRIDGE.xEast - BRIDGE.xWest).toBeGreaterThan(3);
    expect(sampleTerrain(riverX(BRIDGE.z), BRIDGE.z).h).toBeLessThan(-0.5);
  });

  it('за пределы острова река не уходит: нет «реки-призрака» в открытом море', () => {
    // These coordinates once produced a false shallow ribbon in the ocean map.
    for (const [x, z] of [
      [0.56, 9.55],
      [0.86, 12.26],
      [-4, 8],
      [5, 10],
      [riverX(9), 9],
      [riverX(12), 12],
    ] as const) {
      expect(sampleTerrain(x, z).h).toBeLessThan(-0.7);
    }
    // And the water beyond the mouths is consistently deep on the centreline.
    expect(sampleTerrain(riverX(RIVER.zMax + 1.6), RIVER.zMax + 1.6).h).toBeLessThan(-0.7);
    expect(sampleTerrain(riverX(RIVER.zMin - 1.2), RIVER.zMin - 1.2).h).toBeLessThan(-0.7);
  });
});

describe('мостик, дорожки и ориентиры', () => {
  it('берега моста находятся примерно на одной высоте', () => {
    const west = groundHeight(BRIDGE.xWest, BRIDGE.z);
    const east = groundHeight(BRIDGE.xEast, BRIDGE.z);
    expect(west).toBeGreaterThan(1.2);
    expect(east).toBeGreaterThan(1.2);
    expect(Math.abs(west - east)).toBeLessThan(0.18);
  });

  it('дорожка к беседке лежит на плато, а дорожки к мосту и пирсу подходят к своим берегам', () => {
    for (const [x, z] of YELLOW_PATH) {
      const info = sampleTerrain(x, z);
      expect(info.lobe).toBe('home');
      expect(info.h).toBeGreaterThan(1.45);
    }
    for (const [x, z] of BRIDGE_PATH) {
      expect(sampleTerrain(x, z).lobe).toBe('home');
      expect(groundHeight(x, z)).toBeGreaterThan(1.4);
    }
    expect(Math.hypot(BRIDGE_PATH[BRIDGE_PATH.length - 1][0] - BRIDGE.xEast, BRIDGE_PATH[BRIDGE_PATH.length - 1][1] - BRIDGE.z)).toBeLessThan(0.35);

    const pierRoot = PIER_PATH[PIER_PATH.length - 1];
    expect(Math.abs(pierRoot[0] - PIER.x)).toBeLessThan(0.15);
    expect(groundHeight(pierRoot[0], pierRoot[1])).toBeGreaterThan(0.35);
    // The pier itself reaches out over open water.
    expect(sampleTerrain(PIER.x, PIER.zStart + 0.8).h).toBeLessThan(0.05);
    expect(sampleTerrain(PIER.x, PIER.zEnd).h).toBeLessThan(-0.5);
  });

  it('беседка стоит на дальней стороне дворика, внутри ограды', () => {
    expect(GAZEBO.x).toBeGreaterThan(HOUSE.x + 1.5);
    expect(GAZEBO.x).toBeGreaterThan(YARD.xMin);
    expect(GAZEBO.x - 1.0).toBeGreaterThan(YARD.xMin);
    expect(GAZEBO.x + 1.0).toBeLessThan(YARD.xMax);
    expect(GAZEBO.z).toBeGreaterThan(YARD.zMin);
    expect(GAZEBO.z).toBeLessThan(YARD.zMax);
  });

  it('пирс и яхта находятся у моря, а пальмы — на домашней стороне', () => {
    expect(PIER.zStart).toBeGreaterThan(5.4);
    expect(PIER.zEnd).toBeGreaterThan(PIER.zStart);
    expect(PIER.yacht.z).toBeGreaterThan(PIER.zEnd - 0.3);
    expect(PALMS.length).toBeGreaterThanOrEqual(4);
    for (const [x, z] of PALMS) {
      expect(sampleTerrain(x, z).lobe).toBe('home');
      expect(groundHeight(x, z)).toBeGreaterThan(0.15);
    }
  });

  it('тропа на горе поднимается от моста к смотровой площадке', () => {
    const heights = MOUNTAIN_TRAIL.map(([x, z]) => groundHeight(x, z));
    expect(heights[0]).toBeGreaterThan(1.3);
    expect(heights[heights.length - 1]).toBeGreaterThan(3.6);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThanOrEqual(heights[i - 1] - 0.25);
    for (const [x, z] of MOUNTAIN_TRAIL) expect(sampleTerrain(x, z).lobe).toBe('mount');
  });
});
