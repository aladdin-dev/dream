import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBridge } from './bridge';
import { createEnvironment } from './environment';
import { createYardFence } from './fence';
import { createFish } from './fish';
import { createFlora } from './flora';
import { createGazebo } from './gazebo';
import { createHouse } from './house';
import { createLighthouse } from './lighthouse';
import { createHousePaths, createMountainTrail } from './paths';
import { createPierAndYacht } from './pierYacht';
import { createBeachLounge, createBirds, createButterflies, createChimneySmoke, createLookoutBench, createRocks } from './props';
import { createRiver, createTerrainMesh } from './terrainMesh';
import { createGlowTexture } from './textures';

export interface IslandStats {
  drawCalls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  programs: number;
  pixelRatio: number;
  dprCap: number;
  shadowMapSize: number;
  cameraDistance: number;
  /** Current camera height above sea level (y = 0). Never allowed below the water guard. */
  cameraHeight: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  azimuthDeg: number;
  polarDeg: number;
  autoRotate: boolean;
  timeOfDay: 'day' | 'night';
  nightMix: number;
  qualityTier: 'high' | 'balanced' | 'lite';
  counts: {
    trees: number;
    palms: number;
    flowers: number;
    bushes: number;
    fish: number;
    stones: number;
  };
}

export interface IslandController {
  resetView: () => void;
  setAutoRotate: (on: boolean) => void;
  getAutoRotate: () => boolean;
  setTimeOfDay: (mode: 'day' | 'night') => void;
  getTimeOfDay: () => 'day' | 'night';
  getStats: () => IslandStats;
  dispose: () => void;
}

export interface CreateDreamIslandOptions {
  canvas: HTMLCanvasElement;
  reducedMotion?: boolean;
  onContextLost?: () => void;
  onError?: (message: string) => void;
}

function viewParams(aspect: number, height: number): { fov: number; topInset: number; bottomInset: number; sideInset: number } {
  if (aspect < 0.8) return { fov: 42, topInset: 0.266, bottomInset: 0.108, sideInset: 0.022 };
  // Short landscape screens (phones on their side) need room for the compact dock.
  if (height < 560) return { fov: 38, topInset: 0.17, bottomInset: Math.min(0.23, 68 / Math.max(1, height)), sideInset: 0.034 };
  if (aspect < 1.25) return { fov: 38, topInset: 0.228, bottomInset: 0.092, sideInset: 0.028 };
  return { fov: 36, topInset: 0.196, bottomInset: 0.068, sideInset: 0.025 };
}

interface FitSolution {
  target: THREE.Vector3;
  position: THREE.Vector3;
  distance: number;
  fov: number;
  azimuth: number;
  polar: number;
}

const INITIAL_AZIMUTH = 0.64;

/** Portrait phones have a much narrower horizontal field of view, so keep a
 *  little more distance when orbiting a close-up prop like the yacht. */
const minDistanceForAspect = (aspect: number): number => (aspect < 0.8 ? 5.5 : 4);

/**
 * Numerically frames the island inside the UI-safe part of the viewport,
 * leaving air for the wish headline above and the control bar below.
 */
function solveFit(width: number, height: number, azimuth: number, polar: number, points: readonly THREE.Vector3[]): FitSolution {
  const aspect = Math.max(0.35, width / height);
  const params = viewParams(aspect, height);
  const cam = new THREE.PerspectiveCamera(params.fov, aspect, 0.4, 600);
  const dir = new THREE.Vector3(
    Math.sin(polar) * Math.sin(azimuth),
    Math.cos(polar),
    Math.sin(polar) * Math.cos(azimuth),
  ).normalize();
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

  const yTop = 1 - 2 * params.topInset;
  const yBottom = -1 + 2 * params.bottomInset;
  const yMid = (yTop + yBottom) / 2;
  const xHalf = 1 - 2 * params.sideInset;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(params.fov / 2));
  const projectExtents = (target: THREE.Vector3, distance: number) => {
    cam.position.copy(target).addScaledVector(dir, distance);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const v = new THREE.Vector3();
    for (const p of points) {
      v.copy(p).project(cam);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
    return { minX, maxX, minY, maxY };
  };

  const evaluate = (distance: number): { target: THREE.Vector3; fits: boolean } => {
    const target = new THREE.Vector3(0.4, 1.6, 0.6);
    for (let iter = 0; iter < 4; iter++) {
      const e = projectExtents(target, distance);
      const dx = -(e.minX + e.maxX) / 2;
      const dy = yMid - (e.minY + e.maxY) / 2;
      const halfWorld = tanHalf * distance;
      target.addScaledVector(right, -dx * halfWorld * aspect);
      target.addScaledVector(camUp, -dy * halfWorld);
    }
    const e = projectExtents(target, distance);
    const fits =
      e.minX >= -xHalf &&
      e.maxX <= xHalf &&
      e.minY >= yBottom &&
      e.maxY <= yTop;
    return { target, fits };
  };

  let lo = 7;
  let hi = 85;
  let guard = 0;
  while (!evaluate(hi).fits && guard++ < 6) hi *= 1.4;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (evaluate(mid).fits) hi = mid;
    else lo = mid;
  }
  const distance = hi * 1.012;
  const { target } = evaluate(distance);
  const position = target.clone().addScaledVector(dir, distance);
  return { target, position, distance, fov: params.fov, azimuth, polar };
}

const FIT_SKIP_TOP_LEVEL = new Set(['sky', 'ocean', 'clouds', 'fish', 'chimney-smoke', 'seagulls', 'butterflies']);

/**
 * Exact world-space corners of every static prop, instanced batch included.
 * Framing real geometry (not guessed boxes) gives a tight, predictable view.
 */
function collectFitPoints(scene: THREE.Scene): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  scene.updateMatrixWorld(true);
  const pushBox = (box: THREE.Box3, matrix: THREE.Matrix4): void => {
    const b = box.clone().applyMatrix4(matrix);
    const { min, max } = b;
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) points.push(new THREE.Vector3(x, y, z));
      }
    }
  };
  for (const top of scene.children) {
    if (FIT_SKIP_TOP_LEVEL.has(top.name)) continue;
    top.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name === 'island-terrain') {
        // Terrain is one big irregular mesh: a bounding box would invent huge
        // phantom corners. Sample its real vertices instead.
        const pos = mesh.geometry.getAttribute('position');
        if (pos) {
          const stride = Math.max(1, Math.floor(pos.count / 4200));
          for (let i = 0; i < pos.count; i += stride) {
            points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
          }
        }
        return;
      }
      if (mesh.name === 'river' || mesh.name.startsWith('yacht-ripple') || mesh.name === 'lighthouse-beam') return;
      // Tiny scattered details never define the silhouette; skipping them keeps
      // the fit computation fast without changing the framing.
      if (/^(?:flower-|grass-tufts|meadow-specks|lily-pads|fence-pickets)/.test(mesh.name)) return;
      const instanced = mesh as THREE.InstancedMesh;
      if (instanced.isInstancedMesh) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const base = mesh.geometry.boundingBox;
        if (!base) return;
        const local = new THREE.Matrix4();
        const world = new THREE.Matrix4();
        for (let k = 0; k < instanced.count; k++) {
          local.fromArray(instanced.instanceMatrix.array, k * 16);
          world.multiplyMatrices(mesh.matrixWorld, local);
          pushBox(base, world);
        }
        return;
      }
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) pushBox(mesh.geometry.boundingBox, mesh.matrixWorld);
    });
  }
  return points;
}

/** Objects that can become the focus of the camera (bounding-box picking). */
const FOCUS_OBJECT_NAMES = [
  'yacht',
  'dream-house',
  'gazebo',
  'lighthouse',
  'garden-bridge',
  'beach-lounge',
  'lookout-bench',
] as const;

interface FocusBox {
  box: THREE.Box3;
  center: THREE.Vector3;
}

/**
 * Bounding boxes of the main props for cheap cursor focus picking. Rotating
 * lighthouse beams and yacht ripples are ignored so boxes stay stable.
 */
function collectFocusBoxes(scene: THREE.Scene): FocusBox[] {
  const result: FocusBox[] = [];
  scene.updateMatrixWorld(true);
  for (const name of FOCUS_OBJECT_NAMES) {
    const root = scene.getObjectByName(name);
    if (!root) continue;
    const box = new THREE.Box3();
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name === 'lighthouse-beam' || mesh.name.startsWith('yacht-ripple')) return;
      box.expandByObject(mesh);
    });
    if (!box.isEmpty()) result.push({ box, center: box.getCenter(new THREE.Vector3()) });
  }
  return result;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Builds the whole procedural world and wires up interaction and rendering. */
export async function createDreamIsland(options: CreateDreamIslandOptions): Promise<IslandController> {
  const { canvas, onContextLost: notifyContextLost, onError } = options;
  const reducedMotion = options.reducedMotion ?? prefersReducedMotion();

  // Make sure the italic display face is ready before drawing the yacht lettering.
  if (document.fonts?.load) {
    await Promise.allSettled([
      document.fonts.load('italic 600 198px "Cormorant Garamond"', 'Мечта'),
      document.fonts.load('500 16px "Manrope"', 'Остров мечты'),
    ]);
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const cores = nav.hardwareConcurrency ?? 8;
  const memory = nav.deviceMemory ?? 8;
  const lowTier = memory <= 4 || cores <= 4;
  const handheld = coarsePointer || mobileUA;
  const qualityTier: IslandStats['qualityTier'] = lowTier ? 'lite' : handheld ? 'balanced' : 'high';
  const dprCap = qualityTier === 'lite' ? 1.25 : qualityTier === 'balanced' ? 1.7 : 2;
  let pixelRatio = Math.min(window.devicePixelRatio || 1, dprCap);
  const shadowSize = qualityTier === 'high' ? 2048 : 1024;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: qualityTier !== 'lite',
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'WebGL is unavailable';
    onError?.(message);
    throw error;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = true;

  const scene = new THREE.Scene();
  scene.name = 'dream-island-scene';
  scene.fog = new THREE.FogExp2('#bfe3f7', 0.0004);

  const initialW = Math.max(1, canvas.clientWidth || window.innerWidth);
  const initialH = Math.max(1, canvas.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(36, initialW / initialH, 0.4, 3200);

  const timeUniform = { value: 0 };
  const env = createEnvironment(timeUniform);
  env.sun.shadow.mapSize.set(shadowSize, shadowSize);
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(env.fogColor);
    scene.fog.density = env.fogDensity;
  }
  scene.add(env.sky, env.ocean, env.cloudGroup, env.sun, env.sun.target, env.hemi, env.ambient);

  // ---- Build the island in layers -------------------------------------------
  scene.add(createTerrainMesh());

  const river = createRiver(timeUniform);
  scene.add(river.mesh);

  const flora = createFlora();
  scene.add(flora.group);

  const paths = createHousePaths();
  for (const p of paths) scene.add(p.group);
  const trail = createMountainTrail();
  scene.add(trail.group);

  const fish = createFish();
  scene.add(fish.group);

  const house = createHouse();
  scene.add(house.group);

  const gazebo = createGazebo();
  scene.add(gazebo.group);

  const bridge = createBridge();
  scene.add(bridge.group);

  const fence = createYardFence();
  scene.add(fence);

  const pierYacht = createPierAndYacht();
  scene.add(pierYacht.group);

  const rocks = createRocks();
  scene.add(rocks);
  const bench = createLookoutBench();
  scene.add(bench);
  const lounge = createBeachLounge();
  scene.add(lounge);
  const lighthouse = createLighthouse();
  scene.add(lighthouse.group);

  const smoke = createChimneySmoke(house.smokeOrigin);
  smoke.setPixelRatio(pixelRatio);
  scene.add(smoke.points);

  const birds = createBirds();
  scene.add(birds.group);
  const butterflies = createButterflies();
  scene.add(butterflies.group);

  // ---- Night lights: lantern halos, lit windows and soft warm point lights ---
  const glowTexture = createGlowTexture();
  const lampGlowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: new THREE.Color('#ffc57a'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const windowGlowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: new THREE.Color('#ffb65f'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glowSprites: THREE.Sprite[] = [];
  const addGlow = (pos: THREE.Vector3, size: number, kind: 'lamp' | 'window' = 'lamp'): void => {
    const sprite = new THREE.Sprite(kind === 'lamp' ? lampGlowMaterial : windowGlowMaterial);
    sprite.position.copy(pos);
    sprite.scale.set(size, size, 1);
    sprite.visible = false;
    sprite.renderOrder = 6;
    glowSprites.push(sprite);
    scene.add(sprite);
  };
  addGlow(house.lanternWorld, 1.05);
  for (const p of house.windowGlowAnchors) addGlow(p, 1.0, 'window');
  for (const p of gazebo.bulbGlowAnchors) addGlow(p, 0.4);
  addGlow(gazebo.hangingLanternWorld, 1.15);
  for (const p of bridge.lanternGlowAnchors) addGlow(p, 0.85);
  addGlow(pierYacht.mastLightWorld, 1.4);
  for (const p of pierYacht.cabinGlowAnchors) addGlow(p, 1.15, 'window');
  addGlow(lighthouse.beaconWorld, 2.1);

  const porchLight = new THREE.PointLight('#ffc27a', 0, 5.5, 2);
  porchLight.position.copy(house.lanternWorld).add(new THREE.Vector3(0, -0.12, 0.38));
  const gazeboLight = new THREE.PointLight('#ffc27a', 0, 6.5, 2);
  gazeboLight.position.copy(gazebo.interiorLightWorld);
  const mastPointLight = new THREE.PointLight('#ffe1b0', 0, 5.5, 2);
  mastPointLight.position.copy(pierYacht.mastLightWorld).add(new THREE.Vector3(0, -0.16, 0));
  const lighthouseLight = new THREE.PointLight('#ffe0a0', 0, 8, 2);
  lighthouseLight.position.copy(lighthouse.beaconWorld).add(new THREE.Vector3(0, -0.05, 0));
  scene.add(porchLight, gazeboLight, mastPointLight, lighthouseLight);

  const cabinGlassDayColor = new THREE.Color('#173847');
  const cabinGlassNightColor = new THREE.Color('#ffd28a');
  const cabinGlassDayEmissive = new THREE.Color('#000000');
  const cabinGlassNightEmissive = new THREE.Color('#ffb65c');
  const riverDay = {
    shallow: new THREE.Color('#6fe3d2'),
    mid: new THREE.Color('#2cc4c7'),
    deep: new THREE.Color('#159fb8'),
    foam: new THREE.Color('#ffffff'),
  };
  const riverNight = {
    shallow: new THREE.Color('#3e8ba3'),
    mid: new THREE.Color('#1c6682'),
    deep: new THREE.Color('#114969'),
    foam: new THREE.Color('#c8d9f0'),
  };

  let nightProgress = 0;
  let nightTarget = 0;
  let nightBlend = 0;
  let nightAnimating = false;
  const nightDuration = reducedMotion ? 0.22 : 2.15;

  const applyTimeOfDay = (mix: number): void => {
    env.setNight(mix);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(env.fogColor);
      scene.fog.density = env.fogDensity;
    }
    renderer.toneMappingExposure = env.exposure;

    const ru = river.material.uniforms;
    ru.uShallow.value.copy(riverDay.shallow).lerp(riverNight.shallow, mix);
    ru.uMid.value.copy(riverDay.mid).lerp(riverNight.mid, mix);
    ru.uDeep.value.copy(riverDay.deep).lerp(riverNight.deep, mix);
    ru.uFoam.value.copy(riverDay.foam).lerp(riverNight.foam, mix);
    ru.uGlint.value = THREE.MathUtils.lerp(1, 0.42, mix);

    house.glassMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.55, 2.8, mix);
    gazebo.glassMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.7, 3.0, mix);
    bridge.glassMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.8, 2.9, mix);

    const yachtGlass = pierYacht.cabinGlassMaterial;
    yachtGlass.color.copy(cabinGlassDayColor).lerp(cabinGlassNightColor, mix);
    yachtGlass.emissive.copy(cabinGlassDayEmissive).lerp(cabinGlassNightEmissive, mix);
    yachtGlass.emissiveIntensity = mix * 2.6;
    yachtGlass.roughness = THREE.MathUtils.lerp(0.14, 0.34, mix);
    yachtGlass.metalness = THREE.MathUtils.lerp(0.4, 0.12, mix);
    pierYacht.mastLightMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.25, 3.4, mix);
    lighthouse.setNight(mix);

    lampGlowMaterial.opacity = mix * 0.82;
    windowGlowMaterial.opacity = mix * 0.34;
    const showGlow = mix > 0.004;
    for (const sprite of glowSprites) sprite.visible = showGlow;

    porchLight.intensity = mix * 7.5;
    gazeboLight.intensity = mix * 11;
    mastPointLight.intensity = mix * 8;
    lighthouseLight.intensity = mix * 10;
  };
  applyTimeOfDay(0);

  scene.updateMatrixWorld(true);
  const fitPoints = collectFitPoints(scene);
  const focusBoxes = collectFocusBoxes(scene);
  const terrainForFocus = scene.getObjectByName('island-terrain') as THREE.Mesh | null;
  const focusRaycaster = new THREE.Raycaster();
  const focusNdc = new THREE.Vector2();
  const focusHit = new THREE.Vector3();
  const focusCandidate = new THREE.Vector3();

  // ---- Controls -------------------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  // Panning lets visitors bring any prop (most importantly the yacht) to the
  // orbit centre; the target stays bounded near the island by maxTargetRadius.
  controls.enablePan = true;
  controls.panSpeed = 0.7;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.58;
  controls.zoomSpeed = 0.8;
  // Close inspection of the yacht and props is welcome; 4 m is close enough
  // to see the deck, lettering and mast while keeping the camera outside the
  // rigging. zoomToCursor makes wheel / pinch approach the pointer (on touch
  // the middle of the pinch); a finished pinch re-centres the orbit on the
  // picked prop (see focusAtScreen), so the yacht becomes the orbit centre.
  controls.minDistance = minDistanceForAspect(initialW / initialH);
  controls.maxDistance = 68;
  controls.minPolarAngle = 0.32;
  controls.maxPolarAngle = 2.5;
  controls.zoomToCursor = true;
  controls.maxTargetRadius = 16;
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.3;
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  // Pure two-finger dolly (pan is disabled): the island must not rotate while
  // pinching, otherwise zoom-to-cursor drifts and the focus slides past the
  // yacht. Rotation is a comfortable one-finger gesture.
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
  controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
  controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;

  let hasInteracted = false;
  let aspect = initialW / initialH;
  const initialPolar = aspect < 0.8 ? 1.08 : 1.12;

  // Raycast a point under the visitor's fingers and make it the new orbit
  // centre. This is what lets a phone user pinch directly on the yacht and
  // end up orbiting around the yacht instead of the middle of the island.
  const focusAtScreen = (clientX: number, clientY: number): void => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    focusNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    focusRaycaster.setFromCamera(focusNdc, camera);
    const ray = focusRaycaster.ray;
    let bestDistance = Infinity;
    let bestCenter: THREE.Vector3 | null = null;

    for (const item of focusBoxes) {
      const hit = ray.intersectBox(item.box, focusHit);
      if (!hit) continue;
      const dist = hit.distanceTo(camera.position);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestCenter = item.center;
      }
    }
    if (terrainForFocus) {
      const hits = focusRaycaster.intersectObject(terrainForFocus, false);
      if (hits.length && hits[0].distance < bestDistance) {
        bestDistance = hits[0].distance;
        bestCenter = hits[0].point;
      }
    }
    // Open water fallback: the sea surface plane.
    if (Math.abs(ray.direction.y) > 1e-5) {
      const tOcean = (0.12 - ray.origin.y) / ray.direction.y;
      if (tOcean > 0 && tOcean < bestDistance) {
        focusCandidate.copy(ray.origin).addScaledVector(ray.direction, tOcean);
        bestDistance = tOcean;
        bestCenter = focusCandidate;
      }
    }
    if (!bestCenter) return;
    const target = controls.target.copy(bestCenter);
    // Same bounds as interactive zooming: near the island, above the water.
    const offset = target.clone().sub(controls.cursor);
    if (offset.length() > controls.maxTargetRadius) {
      target.copy(controls.cursor).addScaledVector(offset.normalize(), controls.maxTargetRadius);
    }
    target.y = Math.max(target.y, 0.12);
    camera.lookAt(target);
    controls.update();
  };

  // Pinch-to-focus: after a two-finger zoom-in the point under the fingers
  // becomes the orbit centre. Pure two-finger drags (pan) are left alone.
  const touchPoints = new Map<number, { x: number; y: number }>();
  let pinchActive = false;
  let pinchStartDist = 0;
  let pinchLastDist = 0;
  let pinchMidX = 0;
  let pinchMidY = 0;
  let focusTimer = 0;
  const readPinch = (): void => {
    const pts = [...touchPoints.values()];
    if (pts.length < 2) return;
    const [a, b] = pts;
    pinchMidX = (a.x + b.x) / 2;
    pinchMidY = (a.y + b.y) / 2;
    pinchLastDist = Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onTouchPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return;
    touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touchPoints.size === 2) {
      pinchActive = true;
      readPinch();
      pinchStartDist = pinchLastDist;
    } else if (touchPoints.size > 2) {
      pinchActive = false;
    }
  };
  const onTouchPointerMove = (event: PointerEvent): void => {
    if (!touchPoints.has(event.pointerId)) return;
    touchPoints.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinchActive) readPinch();
  };
  const onTouchPointerDone = (event: PointerEvent): void => {
    if (!touchPoints.has(event.pointerId)) return;
    const zoomedIn = pinchActive && pinchLastDist > pinchStartDist + 14;
    const midX = pinchMidX;
    const midY = pinchMidY;
    touchPoints.delete(event.pointerId);
    if (pinchActive && zoomedIn) {
      // Let OrbitControls finish applying the last dolly event first.
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(() => focusAtScreen(midX, midY), 35);
    }
    if (touchPoints.size < 2) pinchActive = false;
  };
  canvas.addEventListener('pointerdown', onTouchPointerDown);
  canvas.addEventListener('pointermove', onTouchPointerMove);
  window.addEventListener('pointerup', onTouchPointerDone);
  window.addEventListener('pointercancel', onTouchPointerDone);

  const applyFit = (fit: FitSolution, resetInteraction = false): void => {
    camera.fov = fit.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    controls.target.copy(fit.target);
    camera.position.copy(fit.position);
    controls.maxDistance = Math.max(68, fit.distance * 1.25);
    controls.minDistance = minDistanceForAspect(aspect);
    camera.lookAt(fit.target);
    controls.update();
    if (resetInteraction) hasInteracted = false;
  };

  let fit = solveFit(initialW, initialH, INITIAL_AZIMUTH, initialPolar, fitPoints);
  applyFit(fit);

  const onControlStart = (): void => {
    hasInteracted = true;
  };
  controls.addEventListener('start', onControlStart);

  const resetView = (): void => {
    fit = solveFit(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), INITIAL_AZIMUTH, aspect < 0.8 ? 1.08 : 1.12, fitPoints);
    applyFit(fit, true);
  };

  const setAutoRotate = (on: boolean): void => {
    controls.autoRotate = on;
  };

  const getAutoRotate = (): boolean => controls.autoRotate;

  // Keyboard orbit / zoom for accessible control without a pointer.
  const onKeyDown = (event: KeyboardEvent): void => {
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    let changed = false;
    switch (event.key) {
      case 'ArrowLeft':
        sph.theta += 0.14;
        changed = true;
        break;
      case 'ArrowRight':
        sph.theta -= 0.14;
        changed = true;
        break;
      case 'ArrowUp':
        sph.phi = THREE.MathUtils.clamp(sph.phi - 0.08, controls.minPolarAngle, controls.maxPolarAngle);
        changed = true;
        break;
      case 'ArrowDown':
        sph.phi = THREE.MathUtils.clamp(sph.phi + 0.08, controls.minPolarAngle, controls.maxPolarAngle);
        changed = true;
        break;
      case '+':
      case '=':
        sph.radius = Math.max(controls.minDistance, sph.radius * 0.89);
        changed = true;
        break;
      case '-':
      case '_':
        sph.radius = Math.min(controls.maxDistance, sph.radius * 1.12);
        changed = true;
        break;
      default:
        break;
    }
    if (changed) {
      event.preventDefault();
      hasInteracted = true;
      offset.setFromSpherical(sph);
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
      controls.update();
    }
  };
  canvas.addEventListener('keydown', onKeyDown);
  const onPointerDown = (): void => {
    canvas.focus({ preventScroll: true });
  };
  canvas.addEventListener('pointerdown', onPointerDown);

  // ---- Sizing, adaptive resolution, visibility ------------------------------
  let disposed = false;
  let fpsTime = 0;
  let fpsFrames = 0;
  let dprReductions = 0;
  let lastStats = { calls: 0, triangles: 0, points: 0, lines: 0 };

  const resizeRenderer = (): void => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    smoke.setPixelRatio(pixelRatio);
    aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  };

  const handleResize = (): void => {
    if (disposed) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    if (!hasInteracted) {
      aspect = w / h;
      fit = solveFit(w, h, INITIAL_AZIMUTH, aspect < 0.8 ? 1.08 : 1.12, fitPoints);
      resizeRenderer();
      applyFit(fit, false);
    } else {
      aspect = w / h;
      controls.minDistance = minDistanceForAspect(aspect);
      resizeRenderer();
    }
  };
  window.addEventListener('resize', handleResize);
  window.visualViewport?.addEventListener('resize', handleResize);
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(canvas);
  }
  resizeRenderer();

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
    renderer.setAnimationLoop(null);
    notifyContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', handleContextLost);

  const onVisibility = (): void => {
    if (disposed) return;
    if (document.hidden) {
      renderer.setAnimationLoop(null);
    } else {
      lastNow = 0;
      renderer.setAnimationLoop(frame);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  // ---- Frame loop -----------------------------------------------------------
  let elapsed = 0;
  let lastNow = 0;

  function frame(now: number): void {
    if (disposed) return;
    if (lastNow === 0) lastNow = now;
    const rawDt = Math.min(0.5, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    timeUniform.value = elapsed;

    env.update(elapsed, dt);
    fish.update(elapsed);
    pierYacht.update(elapsed);
    smoke.update(elapsed);
    birds.update(elapsed);
    butterflies.update(elapsed);
    lighthouse.update(elapsed);
    env.sky.position.copy(camera.position);

    let shadowsDirty = false;
    if (nightAnimating) {
      const step = dt / nightDuration;
      nightProgress = nightTarget > nightProgress
        ? Math.min(nightTarget, nightProgress + step)
        : Math.max(nightTarget, nightProgress - step);
      nightBlend = nightProgress * nightProgress * (3 - 2 * nightProgress);
      applyTimeOfDay(nightBlend);
      shadowsDirty = true;
      if (nightProgress === nightTarget) nightAnimating = false;
    }
    if (shadowsDirty) renderer.shadowMap.needsUpdate = true;

    // Keep the camera above the water at every zoom level and orbit angle.
    // For a given target height and distance, camera.y = target.y + dist*cos(phi),
    // so we derive the largest allowed polar angle from a minimum height. When
    // the target sits high on the mountain the camera may legitimately dip
    // below it (and even below its height) as long as it stays above the sea.
    // The target itself is not clamped here: zoom-to-cursor briefly leaves it
    // along the old view axis, and pinching must stay anchored to the object
    // under the fingers until the pinch ends and the focus is committed.
    const MIN_CAMERA_HEIGHT = 0.45;
    const orbitDistance = Math.max(0.001, camera.position.distanceTo(controls.target));
    const cosLimit = THREE.MathUtils.clamp((MIN_CAMERA_HEIGHT - controls.target.y) / orbitDistance, -0.995, 0.985);
    controls.maxPolarAngle = THREE.MathUtils.clamp(
      Math.acos(cosLimit),
      controls.minPolarAngle + 0.04,
      Math.PI - 0.1,
    );
    controls.update(dt);
    // Hard safety net for fast pinch/zoom events that changed the target in
    // the same frame.
    if (camera.position.y < MIN_CAMERA_HEIGHT) {
      camera.position.y = MIN_CAMERA_HEIGHT;
      camera.lookAt(controls.target);
    }
    renderer.render(scene, camera);

    lastStats = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      points: renderer.info.render.points,
      lines: renderer.info.render.lines,
    };

    // Adaptive resolution: only steps down, only on sustained low FPS.
    if (elapsed > 1.4 && rawDt > 0 && rawDt < 0.4) {
      fpsTime += rawDt;
      fpsFrames++;
      if (fpsTime > 1.25) {
        const fps = fpsFrames / fpsTime;
        if (fps < 45 && pixelRatio > 1.02 && dprReductions < 2) {
          pixelRatio = Math.max(1, pixelRatio - 0.25);
          dprReductions++;
          resizeRenderer();
        }
        fpsTime = 0;
        fpsFrames = 0;
      }
    }
  }

  // First render includes the one-off static shadow map.
  renderer.shadowMap.needsUpdate = true;
  env.sky.position.copy(camera.position);
  renderer.render(scene, camera);
  lastStats = {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    points: renderer.info.render.points,
    lines: renderer.info.render.lines,
  };
  renderer.setAnimationLoop(frame);

  const getStats = (): IslandStats => {
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    const info = renderer.info;
    return {
      drawCalls: lastStats.calls,
      triangles: lastStats.triangles,
      points: lastStats.points,
      lines: lastStats.lines,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      pixelRatio,
      dprCap,
      shadowMapSize: shadowSize,
      cameraDistance: Number(sph.radius.toFixed(2)),
      cameraHeight: Number(camera.position.y.toFixed(2)),
      targetX: Number(controls.target.x.toFixed(2)),
      targetY: Number(controls.target.y.toFixed(2)),
      targetZ: Number(controls.target.z.toFixed(2)),
      azimuthDeg: Number(THREE.MathUtils.radToDeg(sph.theta).toFixed(1)),
      polarDeg: Number(THREE.MathUtils.radToDeg(sph.phi).toFixed(1)),
      autoRotate: controls.autoRotate,
      timeOfDay: nightBlend >= 0.5 ? 'night' : 'day',
      nightMix: Number(nightBlend.toFixed(2)),
      qualityTier,
      counts: {
        trees: flora.treeCount,
        palms: flora.palmCount,
        flowers: flora.flowerCount,
        bushes: flora.bushCount,
        fish: fish.count,
        stones: paths.reduce((sum, p) => sum + p.stoneCount, 0) + trail.stoneCount,
      },
    };
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', handleResize);
    window.visualViewport?.removeEventListener('resize', handleResize);
    window.removeEventListener('pointerup', onTouchPointerDone);
    window.removeEventListener('pointercancel', onTouchPointerDone);
    window.clearTimeout(focusTimer);
    canvas.removeEventListener('pointerdown', onTouchPointerDown);
    canvas.removeEventListener('pointermove', onTouchPointerMove);
    resizeObserver?.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    controls.removeEventListener('start', onControlStart);
    controls.dispose();

    const materials = new Set<THREE.Material>();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
      else if (mat) materials.add(mat);
    });
    materials.forEach((m) => {
      const withMaps = m as THREE.MeshStandardMaterial;
      for (const key of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap'] as const) {
        const tex = withMaps[key];
        if (tex && typeof (tex as THREE.Texture).dispose === 'function') (tex as THREE.Texture).dispose();
      }
      m.dispose();
    });
    if (env.oceanMaterial.uniforms.uMap?.value) env.oceanMaterial.uniforms.uMap.value.dispose();
    renderer.dispose();
    if ((window as unknown as { __DREAM_ISLAND__?: IslandController }).__DREAM_ISLAND__) {
      delete (window as unknown as { __DREAM_ISLAND__?: IslandController }).__DREAM_ISLAND__;
    }
  };

  const setTimeOfDay = (mode: 'day' | 'night'): void => {
    const target = mode === 'night' ? 1 : 0;
    if (nightAnimating && nightTarget === target) return;
    if (!nightAnimating && nightProgress === target) return;
    nightTarget = target;
    nightAnimating = true;
  };
  const getTimeOfDay = (): 'day' | 'night' => (nightBlend >= 0.5 ? 'night' : 'day');

  const controller: IslandController = { resetView, setAutoRotate, getAutoRotate, setTimeOfDay, getTimeOfDay, getStats, dispose };
  (window as unknown as { __DREAM_ISLAND__?: IslandController }).__DREAM_ISLAND__ = controller;

  return controller;
}
