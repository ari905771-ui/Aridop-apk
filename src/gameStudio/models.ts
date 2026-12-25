import * as THREE from 'three';
import {
  EnvironmentPreset,
  GameLevelData,
  GameModelKind,
  ModelCatalogItem,
} from './types';

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    kind: 'player_bot',
    label: 'Robot Hero',
    defaultRole: 'player',
    defaultColor: '#3b82f6',
    defaultMetalness: 0.65,
    defaultRoughness: 0.28,
    collisionRadius: 0.65,
    description: 'Karakter utama dengan armor, visor bercahaya, dan sendi terpisah.',
  },
  {
    kind: 'hover_car',
    label: 'Mobil Futuristik',
    defaultRole: 'prop',
    defaultColor: '#f43f5e',
    defaultMetalness: 0.85,
    defaultRoughness: 0.2,
    collisionRadius: 1.45,
    description: 'Kendaraan sport futuristik dengan kanopi kaca dan 4 thruster.',
  },
  {
    kind: 'crystal_coin',
    label: 'Kristal Skor',
    defaultRole: 'collectible',
    defaultColor: '#fbbf24',
    defaultMetalness: 0.35,
    defaultRoughness: 0.12,
    collisionRadius: 0.6,
    description: 'Item koleksi berputar dengan prisma inti dan cincin orbit.',
  },
  {
    kind: 'sentinel_drone',
    label: 'Drone Musuh',
    defaultRole: 'enemy',
    defaultColor: '#ef4444',
    defaultMetalness: 0.72,
    defaultRoughness: 0.28,
    collisionRadius: 0.85,
    description: 'Drone patroli otomatis dengan mata sensor dan cincin rotor.',
  },
  {
    kind: 'cyber_crate',
    label: 'Peti Rintangan',
    defaultRole: 'obstacle',
    defaultColor: '#334155',
    defaultMetalness: 0.55,
    defaultRoughness: 0.48,
    collisionRadius: 0.95,
    description: 'Rintangan taktis berlapis rangka baja dan panel energi.',
  },
  {
    kind: 'watch_tower',
    label: 'Menara',
    defaultRole: 'obstacle',
    defaultColor: '#64748b',
    defaultMetalness: 0.45,
    defaultRoughness: 0.65,
    collisionRadius: 1.15,
    description: 'Menara observasi bertingkat dengan platform dan antena.',
  },
  {
    kind: 'pine_tree',
    label: 'Pohon Pinus',
    defaultRole: 'obstacle',
    defaultColor: '#15803d',
    defaultMetalness: 0.05,
    defaultRoughness: 0.82,
    collisionRadius: 0.7,
    description: 'Pohon alam berlapis 4 tajuk kerucut dengan batang kayu.',
  },
  {
    kind: 'speed_pad',
    label: 'Boost Pad',
    defaultRole: 'boost',
    defaultColor: '#06b6d4',
    defaultMetalness: 0.75,
    defaultRoughness: 0.22,
    collisionRadius: 1.25,
    description: 'Landasan akselerasi yang melesatkan pemain saat dilewati.',
  },
  {
    kind: 'portal_gate',
    label: 'Portal Finish',
    defaultRole: 'goal',
    defaultColor: '#a855f7',
    defaultMetalness: 0.65,
    defaultRoughness: 0.3,
    collisionRadius: 1.3,
    description: 'Gerbang tujuan akhir untuk menyelesaikan level game.',
  },
];

export const MODEL_CATALOG_MAP: Record<Exclude<GameModelKind, 'custom_glb'>, ModelCatalogItem> =
  MODEL_CATALOG.reduce(
    (acc, item) => {
      acc[item.kind] = item;
      return acc;
    },
    {} as Record<Exclude<GameModelKind, 'custom_glb'>, ModelCatalogItem>
  );

export const ENVIRONMENT_PRESETS: Record<
  EnvironmentPreset,
  {
    label: string;
    sky: string;
    fogDensity: number;
    keyColor: string;
    keyIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    floorBase: string;
    floorGrid: string;
  }
> = {
  studio: {
    label: 'Studio Gelap',
    sky: '#101218',
    fogDensity: 0.018,
    keyColor: '#fff2df',
    keyIntensity: 2.3,
    hemiSky: '#8bb4f8',
    hemiGround: '#1e1b24',
    hemiIntensity: 0.85,
    floorBase: '#181a21',
    floorGrid: '#2d3342',
  },
  sunset: {
    label: 'Senja Emas',
    sky: '#2c1e2e',
    fogDensity: 0.019,
    keyColor: '#ffaa6e',
    keyIntensity: 2.6,
    hemiSky: '#f4a261',
    hemiGround: '#241724',
    hemiIntensity: 0.8,
    floorBase: '#2a222b',
    floorGrid: '#553f4b',
  },
  cyber: {
    label: 'Neon Cyber',
    sky: '#090d1a',
    fogDensity: 0.02,
    keyColor: '#7dd3fc',
    keyIntensity: 2.2,
    hemiSky: '#c084fc',
    hemiGround: '#0b1120',
    hemiIntensity: 0.9,
    floorBase: '#0d1323',
    floorGrid: '#1d4ed8',
  },
  forest: {
    label: 'Rimba Pagi',
    sky: '#1a2a29',
    fogDensity: 0.02,
    keyColor: '#fef3c7',
    keyIntensity: 2.4,
    hemiSky: '#6ee7b7',
    hemiGround: '#1b211a',
    hemiIntensity: 0.9,
    floorBase: '#1d2b22',
    floorGrid: '#2c4434',
  },
};

export function createFloorTexture(
  baseHex: string,
  gridHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle surface grain for tactile realism
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % size;
    const y = (i * 193) % size;
    ctx.fillRect(x, y, 2, 2);
  }

  // Minor grid
  ctx.strokeStyle = gridHex;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 1;
  const step = size / 8;
  for (let i = 0; i <= 8; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major border
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(22, 22);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  return texture;
}

function enableShadows(group: THREE.Object3D) {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function groundGroup(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (isFinite(box.min.y)) {
    group.position.y -= box.min.y;
  }
}

export function buildProceduralModel(
  kind: Exclude<GameModelKind, 'custom_glb'>,
  primaryHex: string,
  metalness: number,
  roughness: number
): THREE.Group {
  const root = new THREE.Group();
  const primaryMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    metalness,
    roughness,
  });
  primaryMat.userData.isPrimary = true;

  const darkTrim = new THREE.MeshStandardMaterial({
    color: '#18181b',
    metalness: 0.78,
    roughness: Math.min(0.95, roughness + 0.28),
  });
  const matteTrim = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.22,
    roughness: 0.58,
  });

  switch (kind) {
    case 'player_bot': {
      // Legs
      const legGeo = new THREE.BoxGeometry(0.24, 0.55, 0.28);
      const leftLeg = new THREE.Mesh(legGeo, darkTrim);
      leftLeg.position.set(-0.2, 0.34, 0);
      const rightLeg = new THREE.Mesh(legGeo, darkTrim);
      rightLeg.position.set(0.2, 0.34, 0);
      // Boots
      const footGeo = new THREE.BoxGeometry(0.28, 0.14, 0.42);
      const leftFoot = new THREE.Mesh(footGeo, matteTrim);
      leftFoot.position.set(-0.2, 0.07, 0.06);
      const rightFoot = new THREE.Mesh(footGeo, matteTrim);
      rightFoot.position.set(0.2, 0.07, 0.06);
      // Torso
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.48), primaryMat);
      torso.position.set(0, 0.96, 0);
      // Chest core
      const coreMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.2,
      });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16), coreMat);
      core.rotation.x = Math.PI / 2;
      core.position.set(0, 1.0, 0.24);
      // Shoulders & Arms
      const shoulderGeo = new THREE.SphereGeometry(0.18, 14, 12);
      const lShoulder = new THREE.Mesh(shoulderGeo, matteTrim);
      lShoulder.position.set(-0.52, 1.18, 0);
      const rShoulder = new THREE.Mesh(shoulderGeo, matteTrim);
      rShoulder.position.set(0.52, 1.18, 0);
      const armGeo = new THREE.BoxGeometry(0.18, 0.52, 0.2);
      const lArm = new THREE.Mesh(armGeo, darkTrim);
      lArm.position.set(-0.52, 0.84, 0);
      const rArm = new THREE.Mesh(armGeo, darkTrim);
      rArm.position.set(0.52, 0.84, 0);
      // Head & Visor
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.46), primaryMat);
      head.position.set(0, 1.56, 0);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), coreMat);
      visor.position.set(0, 1.58, 0.22);
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.26, 8), darkTrim);
      antenna.position.set(0.16, 1.9, -0.05);
      // Backpack
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.22), darkTrim);
      pack.position.set(0, 1.0, -0.32);

      root.add(
        leftLeg,
        rightLeg,
        leftFoot,
        rightFoot,
        torso,
        core,
        lShoulder,
        rShoulder,
        lArm,
        rArm,
        head,
        visor,
        antenna,
        pack
      );
      break;
    }

    case 'hover_car': {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.38, 3.3), primaryMat);
      chassis.position.set(0, 0.45, 0);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 1.15), primaryMat);
      hood.position.set(0, 0.72, 0.9);
      hood.rotation.x = 0.08;
      const canopyMat = new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.92,
        roughness: 0.08,
      });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.44, 1.45), canopyMat);
      canopy.position.set(0, 0.85, -0.1);
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.36), darkTrim);
      spoiler.position.set(0, 0.96, -1.42);
      const strutGeo = new THREE.BoxGeometry(0.08, 0.32, 0.14);
      const sL = new THREE.Mesh(strutGeo, darkTrim);
      sL.position.set(-0.56, 0.78, -1.42);
      const sR = new THREE.Mesh(strutGeo, darkTrim);
      sR.position.set(0.56, 0.78, -1.42);

      // 4 glowing hover pods
      const podGeo = new THREE.CylinderGeometry(0.32, 0.26, 0.22, 16);
      const glowMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      const podPositions: [number, number, number][] = [
        [-0.86, 0.26, 1.0],
        [0.86, 0.26, 1.0],
        [-0.86, 0.26, -1.0],
        [0.86, 0.26, -1.0],
      ];
      podPositions.forEach(([x, y, z]) => {
        const pod = new THREE.Mesh(podGeo, darkTrim);
        pod.position.set(x, y, z);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 18), glowMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(x, y - 0.1, z);
        root.add(pod, rim);
      });

      const headLightMat = new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#fef08a',
        emissiveIntensity: 1.8,
      });
      const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.09, 0.08), headLightMat);
      lightStrip.position.set(0, 0.48, 1.66);

      const tailMat = new THREE.MeshStandardMaterial({
        color: '#fb7185',
        emissive: '#e11d48',
        emissiveIntensity: 1.8,
      });
      const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.08), tailMat);
      tailStrip.position.set(0, 0.5, -1.66);

      root.add(chassis, hood, canopy, spoiler, sL, sR, lightStrip, tailStrip);
      break;
    }

    case 'crystal_coin': {
      const crystalMat = new THREE.MeshStandardMaterial({
        color: primaryHex,
        emissive: primaryHex,
        emissiveIntensity: 0.45,
        metalness,
        roughness,
      });
      crystalMat.userData.isPrimary = true;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
      core.scale.set(0.85, 1.35, 0.85);
      core.position.y = 1.05;
      core.name = 'spinPart';

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.055, 10, 28), matteTrim);
      ring.position.y = 1.05;
      ring.rotation.x = Math.PI / 3;
      ring.name = 'ringPart';

      const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.1, 16), darkTrim);
      baseDisc.position.y = 0.05;

      const emitter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, 0.04, 16),
        new THREE.MeshStandardMaterial({
          color: primaryHex,
          emissive: primaryHex,
          emissiveIntensity: 0.7,
          roughness: 0.3,
        })
      );
      emitter.position.y = 0.11;

      root.add(core, ring, baseDisc, emitter);
      break;
    }

    case 'sentinel_drone': {
      const hull = new THREE.Mesh(new THREE.SphereGeometry(0.48, 20, 14), primaryMat);
      hull.scale.set(1.15, 0.72, 1.15);
      hull.position.y = 1.25;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.075, 10, 28), darkTrim);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 1.25;
      const eyeMat = new THREE.MeshStandardMaterial({
        color: '#ffedd5',
        emissive: '#ef4444',
        emissiveIntensity: 2.0,
        roughness: 0.1,
      });
      const eyeSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 16), darkTrim);
      eyeSocket.rotation.x = Math.PI / 2;
      eyeSocket.position.set(0, 1.25, 0.48);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), eyeMat);
      eye.position.set(0, 1.25, 0.54);
      const finGeo = new THREE.BoxGeometry(0.16, 0.38, 0.44);
      const finL = new THREE.Mesh(finGeo, matteTrim);
      finL.position.set(-0.62, 1.25, 0);
      const finR = new THREE.Mesh(finGeo, matteTrim);
      finR.position.set(0.62, 1.25, 0);
      const bottomPod = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.28, 12), darkTrim);
      bottomPod.rotation.x = Math.PI;
      bottomPod.position.y = 0.8;

      const hoverGroup = new THREE.Group();
      hoverGroup.name = 'spinPart';
      hoverGroup.add(hull, halo, eyeSocket, eye, finL, finR, bottomPod);
      root.add(hoverGroup);
      break;
    }

    case 'cyber_crate': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), primaryMat);
      box.position.y = 0.65;
      const capTop = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.16, 1.64), darkTrim);
      capTop.position.y = 1.3;
      const capBot = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.16, 1.64), darkTrim);
      capBot.position.y = 0.08;
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.56), trimMat);
      band.position.y = 0.68;
      const pillarGeo = new THREE.BoxGeometry(0.18, 1.32, 0.18);
      const corners: [number, number][] = [
        [-0.72, -0.72],
        [0.72, -0.72],
        [-0.72, 0.72],
        [0.72, 0.72],
      ];
      corners.forEach(([x, z]) => {
        const p = new THREE.Mesh(pillarGeo, darkTrim);
        p.position.set(x, 0.66, z);
        root.add(p);
      });
      root.add(box, capTop, capBot, band);
      break;
    }

    case 'watch_tower': {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.45, 8), darkTrim);
      plinth.position.y = 0.225;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 2.8, 8), primaryMat);
      shaft.position.y = 1.85;
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.15, 0.36, 8), darkTrim);
      deck.position.y = 3.35;
      const cabin = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.95, 8), matteTrim);
      cabin.position.y = 4.0;
      const windowBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.99, 0.99, 0.28, 8),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#38bdf8',
          emissiveIntensity: 0.7,
          roughness: 0.1,
          metalness: 0.5,
        })
      );
      windowBand.position.y = 4.08;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.26, 0.75, 8), darkTrim);
      roof.position.y = 4.82;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.15, 8), matteTrim);
      mast.position.y = 5.6;
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 10),
        new THREE.MeshStandardMaterial({
          color: '#f97316',
          emissive: '#f97316',
          emissiveIntensity: 2.0,
        })
      );
      beacon.position.y = 6.2;

      root.add(plinth, shaft, deck, cabin, windowBand, roof, mast, beacon);
      break;
    }

    case 'pine_tree': {
      const trunkMat = new THREE.MeshStandardMaterial({
        color: '#5c4033',
        roughness: 0.92,
        metalness: 0.02,
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 1.45, 9), trunkMat);
      trunk.position.y = 0.725;
      const rootMound = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.18, 9), trunkMat);
      rootMound.position.y = 0.09;

      const foliageSpecs: [number, number, number][] = [
        [1.45, 1.55, 1.5],
        [1.18, 1.4, 2.35],
        [0.9, 1.25, 3.1],
        [0.58, 1.05, 3.75],
      ];
      foliageSpecs.forEach(([radius, height, y], idx) => {
        const shade = idx % 2 === 0 ? primaryMat : primaryMat.clone();
        if (idx % 2 === 1) {
          shade.color.offsetHSL(0.015, 0, 0.05);
          shade.roughness = Math.max(0.45, roughness - 0.08);
        }
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 8), shade);
        cone.position.y = y;
        cone.rotation.y = idx * 0.45;
        root.add(cone);
      });
      root.add(trunk, rootMound);
      break;
    }

    case 'speed_pad': {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 2.8), darkTrim);
      frame.position.y = 0.06;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 2.4), primaryMat);
      plate.position.y = 0.13;
      const chevronMat = new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: primaryHex,
        emissiveIntensity: 1.7,
        roughness: 0.15,
      });
      for (let i = -1; i <= 1; i++) {
        const barL = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.16), chevronMat);
        barL.position.set(-0.28, 0.17, i * 0.65);
        barL.rotation.y = 0.45;
        const barR = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.16), chevronMat);
        barR.position.set(0.28, 0.17, i * 0.65);
        barR.rotation.y = -0.45;
        root.add(barL, barR);
      }
      root.add(frame, plate);
      break;
    }

    case 'portal_gate': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 1.3), darkTrim);
      base.position.y = 0.14;
      const pillarGeo = new THREE.BoxGeometry(0.46, 3.2, 0.68);
      const pL = new THREE.Mesh(pillarGeo, matteTrim);
      pL.position.set(-1.35, 1.74, 0);
      const pR = new THREE.Mesh(pillarGeo, matteTrim);
      pR.position.set(1.35, 1.74, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.18, 12, 32), primaryMat);
      ring.position.set(0, 1.86, 0);
      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.16, 0.06, 10, 32),
        new THREE.MeshStandardMaterial({
          color: '#f5d0fe',
          emissive: primaryHex,
          emissiveIntensity: 1.9,
        })
      );
      innerRing.position.set(0, 1.86, 0);
      innerRing.name = 'ringPart';

      const portalDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1.12, 32),
        new THREE.MeshStandardMaterial({
          color: primaryHex,
          emissive: primaryHex,
          emissiveIntensity: 1.15,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      portalDisc.position.set(0, 1.86, 0);
      portalDisc.name = 'spinPart';

      root.add(base, pL, pR, ring, innerRing, portalDisc);
      break;
    }
  }

  enableShadows(root);
  groundGroup(root);
  return root;
}

export const STARTER_LEVELS: Record<'arena' | 'forest' | 'empty', GameLevelData> = {
  arena: {
    title: 'Cyber Run Arena',
    environment: 'cyber',
    gravity: 24,
    playerSpeed: 9,
    objects: [
      {
        id: 'obj-player',
        name: 'Robot Hero',
        kind: 'player_bot',
        role: 'player',
        position: [0, 0, 12],
        rotationY: Math.PI,
        scale: 1,
        color: '#3b82f6',
        metalness: 0.65,
        roughness: 0.28,
      },
      {
        id: 'obj-boost-1',
        name: 'Boost Pad Awal',
        kind: 'speed_pad',
        role: 'boost',
        position: [0, 0, 6.5],
        rotationY: 0,
        scale: 1,
        color: '#06b6d4',
        metalness: 0.75,
        roughness: 0.22,
      },
      {
        id: 'obj-car-1',
        name: 'Mobil Display',
        kind: 'hover_car',
        role: 'prop',
        position: [-6.5, 0, 8.5],
        rotationY: 0.6,
        scale: 1,
        color: '#f43f5e',
        metalness: 0.85,
        roughness: 0.2,
      },
      {
        id: 'obj-coin-1',
        name: 'Kristal 1',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [0, 0, 2],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'obj-coin-2',
        name: 'Kristal 2',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [-4.5, 0, -2.5],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'obj-coin-3',
        name: 'Kristal 3',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [4.5, 0, -2.5],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'obj-coin-4',
        name: 'Kristal 4',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [0, 0, -8.5],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'obj-crate-1',
        name: 'Peti Kiri',
        kind: 'cyber_crate',
        role: 'obstacle',
        position: [-2.6, 0, -0.5],
        rotationY: 0,
        scale: 1,
        color: '#334155',
        metalness: 0.55,
        roughness: 0.48,
      },
      {
        id: 'obj-crate-2',
        name: 'Peti Kanan',
        kind: 'cyber_crate',
        role: 'obstacle',
        position: [2.6, 0, -0.5],
        rotationY: 0,
        scale: 1,
        color: '#334155',
        metalness: 0.55,
        roughness: 0.48,
      },
      {
        id: 'obj-drone-1',
        name: 'Drone Penjaga 1',
        kind: 'sentinel_drone',
        role: 'enemy',
        position: [0, 0, -5],
        rotationY: 0,
        scale: 1,
        color: '#ef4444',
        metalness: 0.72,
        roughness: 0.28,
      },
      {
        id: 'obj-tower-l',
        name: 'Menara Kiri',
        kind: 'watch_tower',
        role: 'obstacle',
        position: [-8.5, 0, -9],
        rotationY: 0,
        scale: 1,
        color: '#475569',
        metalness: 0.45,
        roughness: 0.65,
      },
      {
        id: 'obj-tower-r',
        name: 'Menara Kanan',
        kind: 'watch_tower',
        role: 'obstacle',
        position: [8.5, 0, -9],
        rotationY: 0,
        scale: 1,
        color: '#475569',
        metalness: 0.45,
        roughness: 0.65,
      },
      {
        id: 'obj-goal',
        name: 'Portal Finish',
        kind: 'portal_gate',
        role: 'goal',
        position: [0, 0, -14],
        rotationY: 0,
        scale: 1.15,
        color: '#a855f7',
        metalness: 0.65,
        roughness: 0.3,
      },
    ],
  },
  forest: {
    title: 'Rimba Kristal',
    environment: 'forest',
    gravity: 24,
    playerSpeed: 8.5,
    objects: [
      {
        id: 'f-player',
        name: 'Penjelajah',
        kind: 'player_bot',
        role: 'player',
        position: [0, 0, 11],
        rotationY: Math.PI,
        scale: 1,
        color: '#10b981',
        metalness: 0.45,
        roughness: 0.4,
      },
      {
        id: 'f-t1',
        name: 'Pinus 1',
        kind: 'pine_tree',
        role: 'obstacle',
        position: [-5, 0, 5],
        rotationY: 0.2,
        scale: 1.05,
        color: '#15803d',
        metalness: 0.05,
        roughness: 0.82,
      },
      {
        id: 'f-t2',
        name: 'Pinus 2',
        kind: 'pine_tree',
        role: 'obstacle',
        position: [5.5, 0, 4],
        rotationY: 1.1,
        scale: 1.18,
        color: '#166534',
        metalness: 0.05,
        roughness: 0.82,
      },
      {
        id: 'f-t3',
        name: 'Pinus 3',
        kind: 'pine_tree',
        role: 'obstacle',
        position: [-6.5, 0, -3],
        rotationY: 0.6,
        scale: 0.95,
        color: '#14532d',
        metalness: 0.05,
        roughness: 0.82,
      },
      {
        id: 'f-t4',
        name: 'Pinus 4',
        kind: 'pine_tree',
        role: 'obstacle',
        position: [6, 0, -4.5],
        rotationY: 2.1,
        scale: 1.22,
        color: '#15803d',
        metalness: 0.05,
        roughness: 0.82,
      },
      {
        id: 'f-c1',
        name: 'Kristal Rimba 1',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [-2, 0, 2],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'f-c2',
        name: 'Kristal Rimba 2',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [2.5, 0, -2.5],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'f-c3',
        name: 'Kristal Rimba 3',
        kind: 'crystal_coin',
        role: 'collectible',
        position: [0, 0, -8],
        rotationY: 0,
        scale: 1,
        color: '#fbbf24',
        metalness: 0.35,
        roughness: 0.12,
      },
      {
        id: 'f-drone',
        name: 'Penjaga Rimba',
        kind: 'sentinel_drone',
        role: 'enemy',
        position: [0, 0, -5],
        rotationY: 0,
        scale: 1,
        color: '#f97316',
        metalness: 0.65,
        roughness: 0.32,
      },
      {
        id: 'f-goal',
        name: 'Portal Hutan',
        kind: 'portal_gate',
        role: 'goal',
        position: [0, 0, -13],
        rotationY: 0,
        scale: 1.1,
        color: '#22c55e',
        metalness: 0.55,
        roughness: 0.35,
      },
    ],
  },
  empty: {
    title: 'Kanvas Kosong',
    environment: 'studio',
    gravity: 24,
    playerSpeed: 9,
    objects: [
      {
        id: 'e-player',
        name: 'Robot Hero',
        kind: 'player_bot',
        role: 'player',
        position: [0, 0, 5],
        rotationY: Math.PI,
        scale: 1,
        color: '#3b82f6',
        metalness: 0.65,
        roughness: 0.28,
      },
      {
        id: 'e-goal',
        name: 'Portal Finish',
        kind: 'portal_gate',
        role: 'goal',
        position: [0, 0, -6],
        rotationY: 0,
        scale: 1,
        color: '#a855f7',
        metalness: 0.65,
        roughness: 0.3,
      },
    ],
  },
};
