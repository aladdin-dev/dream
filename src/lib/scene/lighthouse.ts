import * as THREE from 'three';
import { LIGHTHOUSE } from './config';
import { groundHeight } from './terrain';
import { MeshMerger, setShadows } from './utils';

export interface LighthouseHandles {
  group: THREE.Group;
  /** World position of the glowing prism; also used for the night halo and light. */
  beaconWorld: THREE.Vector3;
  crystalMaterial: THREE.MeshStandardMaterial;
  beamMaterial: THREE.ShaderMaterial;
  setNight: (mix: number) => void;
  /** Rotates the faceted prism and its two beams around the lantern axis. */
  update: (time: number) => void;
}

/**
 * Small lighthouse on the mountain summit. The lantern is a faceted hexagonal
 * prism which glows warmly at night and turns slowly, sending two faint
 * opposite beams over the island.
 */
export function createLighthouse(): LighthouseHandles {
  const group = new THREE.Group();
  group.name = 'lighthouse';

  // Sink the base to the lowest point of the summit pad so no edge floats on
  // the small irregularities of the mountain top.
  let baseY = groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    baseY = Math.min(baseY, groundHeight(LIGHTHOUSE.x + Math.cos(a) * 0.58, LIGHTHOUSE.z + Math.sin(a) * 0.58));
  }
  baseY -= 0.02;
  group.position.set(LIGHTHOUSE.x, baseY, LIGHTHOUSE.z);

  const stone = new THREE.MeshStandardMaterial({ color: '#d5c9b6', roughness: 0.92, flatShading: true });
  const tower = new THREE.MeshStandardMaterial({ color: '#f7efdf', roughness: 0.84 });
  const coral = new THREE.MeshStandardMaterial({ color: '#d2674b', roughness: 0.8 });
  const teal = new THREE.MeshStandardMaterial({ color: '#28636c', roughness: 0.68, metalness: 0.12 });
  const brass = new THREE.MeshStandardMaterial({ color: '#e2b24e', roughness: 0.3, metalness: 0.68 });

  const bucket = new MeshMerger();

  // Octagonal stone plinth, partly buried in the summit.
  bucket.place(new THREE.CylinderGeometry(0.54, 0.6, 0.34, 8), stone, { p: [0, 0.17, 0] });
  // Tapered cream tower with two coral bands.
  const towerH = 1.12;
  bucket.place(new THREE.CylinderGeometry(0.21, 0.32, towerH, 14), tower, { p: [0, 0.34 + towerH / 2, 0] });
  bucket.place(new THREE.CylinderGeometry(0.278, 0.292, 0.09, 14), coral, { p: [0, 0.76, 0] });
  bucket.place(new THREE.CylinderGeometry(0.228, 0.24, 0.085, 14), coral, { p: [0, 1.32, 0] });
  // A tiny arched doorway facing the bridge / house side.
  const doorYaw = 0.62;
  const doorX = Math.sin(doorYaw) * 0.305;
  const doorZ = Math.cos(doorYaw) * 0.305;
  bucket.place(new THREE.BoxGeometry(0.145, 0.28, 0.035), teal, {
    p: [doorX, 0.5, doorZ],
    r: [0, doorYaw, 0],
  });
  bucket.place(new THREE.BoxGeometry(0.19, 0.045, 0.05), stone, {
    p: [doorX, 0.375, doorZ],
    r: [0, doorYaw, 0],
  });
  // Two small windows higher up.
  for (const a of [doorYaw + 1.9, doorYaw - 1.9]) {
    const r = 0.255;
    bucket.place(new THREE.BoxGeometry(0.09, 0.13, 0.03), teal, {
      p: [Math.sin(a) * r, 1.08, Math.cos(a) * r],
      r: [0, a, 0],
    });
  }

  // Gallery: deck, brackets and railing.
  bucket.place(new THREE.CylinderGeometry(0.37, 0.3, 0.075, 14), teal, { p: [0, 1.475, 0] });
  bucket.place(new THREE.CylinderGeometry(0.245, 0.215, 0.085, 12), stone, { p: [0, 1.55, 0] });
  const railR = 0.335;
  const railTop = 1.69;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    bucket.place(new THREE.BoxGeometry(0.024, 0.2, 0.024), teal, {
      p: [Math.cos(a) * railR, 1.6, Math.sin(a) * railR],
    });
  }
  const rail = new THREE.TorusGeometry(railR, 0.016, 5, 28);
  rail.rotateX(Math.PI / 2);
  bucket.place(rail, teal, { p: [0, railTop, 0] });

  // Lantern room mullions (kept open so the faceted prism stays visible).
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    bucket.place(new THREE.BoxGeometry(0.02, 0.38, 0.02), teal, {
      p: [Math.cos(a) * 0.2, 1.74, Math.sin(a) * 0.2],
    });
  }
  bucket.place(new THREE.CylinderGeometry(0.23, 0.23, 0.035, 12), teal, { p: [0, 1.93, 0] });

  // Conical teal roof and brass finial.
  bucket.place(new THREE.ConeGeometry(0.285, 0.3, 8), teal, { p: [0, 2.1, 0] });
  bucket.place(new THREE.SphereGeometry(0.042, 8, 6), brass, { p: [0, 2.265, 0] });
  bucket.place(new THREE.CylinderGeometry(0.009, 0.009, 0.13, 5), brass, { p: [0, 2.34, 0] });

  const built = bucket.build('lighthouse-materials');
  setShadows(built, true, true);
  group.add(built);

  // ---- Rotating faceted prism + beams ---------------------------------------
  const crystalMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8f0ef'),
    emissive: new THREE.Color('#7ad8e8'),
    emissiveIntensity: 0.3,
    roughness: 0.18,
    metalness: 0.12,
    flatShading: true,
  });
  const prismGroup = new THREE.Group();
  prismGroup.name = 'lighthouse-prism';
  prismGroup.position.set(0, 1.745, 0);
  group.add(prismGroup);

  const prismBody = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.34, 6, 1), crystalMaterial);
  prismGroup.add(prismBody);
  const prismCap = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.15, 6, 1), crystalMaterial);
  prismCap.position.y = 0.245;
  prismGroup.add(prismCap);
  const prismFoot = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.09, 6, 1), crystalMaterial);
  prismFoot.rotation.x = Math.PI;
  prismFoot.position.y = -0.215;
  prismGroup.add(prismFoot);

  const beamMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#ffe4ad') },
      uOpacity: { value: 0 },
      uLength: { value: 4.8 },
    },
    vertexShader: /* glsl */ `
      varying float vAlong;
      uniform float uLength;
      void main() {
        vAlong = position.z / uLength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlong;
      void main() {
        float t = clamp(vAlong, 0.0, 1.0);
        // Fade in just after the apex, then die away smoothly with distance.
        float body = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.8);
        gl_FragColor = vec4(uColor, body * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const beamLength = 4.8;
  const beamGeo = new THREE.CylinderGeometry(0.85, 0.02, beamLength, 24, 1, true);
  // Lay the cone along +Z with the narrow end at the prism.
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, beamLength / 2);
  const beams: THREE.Mesh[] = [];
  for (const yaw of [0, Math.PI]) {
    const beam = new THREE.Mesh(beamGeo, beamMaterial);
    beam.name = 'lighthouse-beam';
    beam.rotation.y = yaw;
    beam.frustumCulled = false;
    beam.castShadow = false;
    beam.receiveShadow = false;
    beam.renderOrder = 5;
    beam.visible = false;
    prismGroup.add(beam);
    beams.push(beam);
  }

  const crystalDay = new THREE.Color('#d8f0ef');
  const crystalNight = new THREE.Color('#fff1c9');
  const emissiveDay = new THREE.Color('#7ad8e8');
  const emissiveNight = new THREE.Color('#ffd77a');

  const setNight = (mix: number): void => {
    crystalMaterial.color.copy(crystalDay).lerp(crystalNight, mix);
    crystalMaterial.emissive.copy(emissiveDay).lerp(emissiveNight, mix);
    crystalMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.3, 3.6, mix);
    beamMaterial.uniforms.uOpacity.value = mix * 0.34;
    const show = mix > 0.006;
    for (const beam of beams) beam.visible = show;
  };

  const update = (time: number): void => {
    prismGroup.rotation.y = time * 1.05;
  };

  const beaconWorld = new THREE.Vector3(LIGHTHOUSE.x, baseY + 1.745, LIGHTHOUSE.z);
  return { group, beaconWorld, crystalMaterial, beamMaterial, setNight, update };
}
