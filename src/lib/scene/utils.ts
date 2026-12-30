import * as THREE from 'three';

/** Small deterministic PRNG (Mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function randomRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

export interface TrsOptions {
  p?: readonly [number, number, number];
  r?: readonly [number, number, number];
  s?: number | readonly [number, number, number];
  order?: THREE.EulerOrder;
}

/** Compose a Matrix4 from position / Euler rotation / uniform-or-vector scale. */
export function trs(opts: TrsOptions): THREE.Matrix4 {
  const p = opts.p ?? [0, 0, 0];
  const r = opts.r ?? [0, 0, 0];
  const s = opts.s ?? 1;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], opts.order ?? 'XYZ'));
  const scale = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), q, scale);
}

export interface ColoredPart {
  geo: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  matrix?: THREE.Matrix4;
}

/** Linear-space THREE.Color from a CSS hex string. */
export function col(value: THREE.ColorRepresentation): THREE.Color {
  return value instanceof THREE.Color ? value.clone() : new THREE.Color(value);
}

/** Clone + transform a geometry and attach a constant vertex color. */
export function colorize(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, matrix?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const c = col(color);
  const count = g.getAttribute('position').count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  // Color-only geometry never needs UVs; dropping them avoids merge mismatches.
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  return g;
}

/**
 * Merge parts with position + normal + color attributes into one draw call.
 * Every part is made non-indexed so the result keeps a crisp low-poly look.
 */
export function mergeColored(parts: ColoredPart[], flat = true): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  for (const part of parts) {
    const g = colorize(part.geo, part.color, part.matrix);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const c = g.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      colors.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (flat) out.computeVertexNormals();
  out.computeBoundingSphere();
  return out;
}

/** Transform a list of points by a matrix. */
export function transformPoints(points: readonly THREE.Vector3[], matrix: THREE.Matrix4): THREE.Vector3[] {
  return points.map((p) => p.clone().applyMatrix4(matrix));
}

/** Cylinder between two points (useful for railings, rigging, rope). */
export function cylinderBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  radialSegments = 6,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/** Tube along a smooth curve through points. */
export function tubeThrough(points: readonly THREE.Vector3[], radius: number, material: THREE.Material, radialSegments = 6, tubularSegments = 32, closed = false): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([...points], closed, 'centripetal');
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  return new THREE.Mesh(geo, material);
}

/** Configure shadow flags on a mesh/group recursively. */
export function setShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/** Linear interpolation of an array of numbers. */
export function samplePolyline(points: readonly (readonly [number, number])[], spacing: number): { x: number; z: number; t: number }[] {
  const out: { x: number; z: number; t: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.round(dist / spacing));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, t: i + t });
    }
  }
  const last = points[points.length - 1];
  out.push({ x: last[0], z: last[1], t: points.length - 1 });
  return out;
}

/** Multiply the UV coordinates of a geometry (lets merged parts share one map). */
export function scaleUV(geo: THREE.BufferGeometry, su: number, sv: number, ou = 0, ov = 0): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/**
 * Collects transformed geometries per material and bakes each bucket into one
 * mesh. Keeps richly detailed props down to a handful of draw calls.
 */
export class MeshMerger {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geo: THREE.BufferGeometry, material: THREE.Material, matrix?: THREE.Matrix4): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const list = this.buckets.get(material);
    if (list) list.push(g);
    else this.buckets.set(material, [g]);
    return this;
  }

  /** Convenience wrapper: place a geometry with position / Euler rotation / scale. */
  place(geo: THREE.BufferGeometry, material: THREE.Material, opts: TrsOptions): this {
    return this.add(geo, material, trs(opts));
  }

  build(name = 'merged'): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [material, geos] of this.buckets) {
      const keepUv = Boolean((material as THREE.MeshStandardMaterial).map);
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      let hasNormals = true;
      for (const g of geos) {
        const pos = g.getAttribute('position');
        const nor = g.getAttribute('normal');
        const uv = g.getAttribute('uv');
        if (!nor) hasNormals = false;
        for (let i = 0; i < pos.count; i++) {
          positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
          if (keepUv) {
            if (uv) uvs.push(uv.getX(i), uv.getY(i));
            else uvs.push(0, 0);
          }
        }
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      if (hasNormals) merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      if (keepUv) merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, material);
      group.add(mesh);
    }
    return group;
  }
}
