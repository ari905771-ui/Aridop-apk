import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import {
  SupportedModelFormat,
  loadCustomModelFiles,
} from '../gameStudio/customLoader';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Heart,
  Move,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  Square,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ENVIRONMENT_PRESETS,
  MODEL_CATALOG,
  MODEL_CATALOG_MAP,
  STARTER_LEVELS,
  buildProceduralModel,
  createFloorTexture,
} from '../gameStudio/models';
import {
  EnvironmentPreset,
  GameHudState,
  GameLevelData,
  GameModelKind,
  SceneObjectRole,
  StudioObjectData,
  TransformMode,
} from '../gameStudio/types';
import { studioAudio } from '../gameStudio/audio';

const STORAGE_KEY_LEVEL = 'aridop_game_studio_level_v1';
const STORAGE_KEY_BEST_TIME = 'aridop_game_studio_best_time_v1';

// Module-scope reusable math helpers to prevent GC in the render loop
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

const SWATCH_COLORS = [
  '#3b82f6',
  '#10b981',
  '#fbbf24',
  '#f43f5e',
  '#a855f7',
  '#06b6d4',
  '#f97316',
  '#cbd5e1',
  '#334155',
];

const ROLE_OPTIONS: { id: SceneObjectRole; label: string }[] = [
  { id: 'prop', label: 'Dekorasi' },
  { id: 'player', label: 'Pemain' },
  { id: 'collectible', label: 'Skor' },
  { id: 'obstacle', label: 'Rintangan' },
  { id: 'enemy', label: 'Musuh' },
  { id: 'boost', label: 'Boost' },
  { id: 'goal', label: 'Finish' },
];

type DockTab = 'models' | 'object' | 'world';

interface UploadedAssetMeta {
  templateId: string;
  label: string;
  format: SupportedModelFormat;
  fileName: string;
  meshCount: number;
  hasTextures: boolean;
}

interface GameStudio3DProps {
  accentButtonClass: string;
  isOwner?: boolean;
  isSignedIn?: boolean;
  onViewCatalog?: () => void;
  onLoginClick?: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

function cloneLevel(level: GameLevelData): GameLevelData {
  return {
    ...level,
    objects: level.objects.map((o) => ({
      ...o,
      position: [...o.position] as [number, number, number],
    })),
  };
}

function loadInitialLevel(): GameLevelData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LEVEL);
    if (raw) {
      const parsed = JSON.parse(raw) as GameLevelData;
      if (parsed && Array.isArray(parsed.objects) && parsed.objects.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to starter arena
  }
  return cloneLevel(STARTER_LEVELS.arena);
}

function loadBestTime(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BEST_TIME);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function getCollisionRadius(obj: StudioObjectData): number {
  if (obj.kind === 'custom_glb') return 0.9 * obj.scale;
  return MODEL_CATALOG_MAP[obj.kind].collisionRadius * obj.scale;
}

function disposeObjectResources(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m) m.dispose();
      });
    }
  });
}

function applyPrimaryColor(
  group: THREE.Object3D,
  colorHex: string,
  metalness: number,
  roughness: number
) {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m instanceof THREE.MeshStandardMaterial && m.userData.isPrimary) {
          m.color.set(colorHex);
          m.metalness = metalness;
          m.roughness = roughness;
          if (m.emissiveIntensity > 0.2) {
            m.emissive.set(colorHex);
          }
          m.needsUpdate = true;
        }
      });
    }
  });
}

export function GameStudio3D({
  accentButtonClass,
  isOwner = false,
  isSignedIn = false,
  onViewCatalog,
  onLoginClick,
  onNotify,
}: GameStudio3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const importModelInputRef = useRef<HTMLInputElement | null>(null);
  const importJsonInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);

  const [level, setLevel] = useState<GameLevelData>(() => loadInitialLevel());
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const initial = loadInitialLevel();
    return initial.objects[0]?.id ?? null;
  });
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('models');
  const [audioOn, setAudioOn] = useState(true);
  const [uploadingModel, setUploadingModel] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [uploadedAssets, setUploadedAssets] = useState<UploadedAssetMeta[]>([]);
  const [hud, setHud] = useState<GameHudState>(() => {
    const initial = loadInitialLevel();
    return {
      mode: 'edit',
      score: 0,
      collected: 0,
      totalCollectibles: initial.objects.filter((o) => o.role === 'collectible').length,
      health: 3,
      elapsed: 0,
      bestTime: loadBestTime(),
    };
  });

  // Refs synced for the isolated WebGL render/game loop
  const levelRef = useRef<GameLevelData>(level);
  const selectedIdRef = useRef<string | null>(selectedId);
  const modeRef = useRef<GameHudState['mode']>('edit');
  const onNotifyRef = useRef(onNotify);
  const keysRef = useRef<Record<string, boolean>>({});
  const touchMoveRef = useRef({ x: 0, z: 0, jump: false });

  // Imperative bridge into Three.js scene
  const studioApiRef = useRef<{
    syncScene: (nextLevel: GameLevelData) => void;
    selectObject: (id: string | null) => void;
    setTransformMode: (m: TransformMode) => void;
    setEnvironment: (preset: EnvironmentPreset) => void;
    startPlay: () => void;
    stopPlay: () => void;
    addCustomModels: (files: File[]) => Promise<void>;
    applyTextureToSelected: (file: File) => Promise<void>;
    capturePng: () => void;
    focusObject: (id: string) => void;
  } | null>(null);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    studioAudio.enabled = audioOn;
  }, [audioOn]);

  // Mount Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL strictly for rendering cost (never changing scene content)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    const scene = new THREE.Scene();
    const initialEnv = ENVIRONMENT_PRESETS[levelRef.current.environment];
    scene.background = new THREE.Color(initialEnv.sky);
    scene.fog = new THREE.FogExp2(initialEnv.sky, initialEnv.fogDensity);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 180);
    camera.position.set(14, 11, 20);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'default' });
      } catch {
        container.innerHTML =
          '<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:24px;text-align:center;color:#a1a1aa;font-size:13px;">WebGL tidak tersedia di WebView perangkat ini. Pastikan akselerasi GPU aktif.</div>';
        return;
      }
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Procedural studio reflections (zero external HDR files)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Balanced 3-point warm/cool lighting rig
    const hemiLight = new THREE.HemisphereLight(
      initialEnv.hemiSky,
      initialEnv.hemiGround,
      initialEnv.hemiIntensity
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialEnv.keyColor, initialEnv.keyIntensity);
    keyLight.position.set(14, 24, 16);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 70;
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#93c5fd', 0.75);
    rimLight.position.set(-16, 10, -18);
    scene.add(rimLight);

    // Extended procedural terrain plane fading seamlessly into horizon fog
    let floorTex = createFloorTexture(
      initialEnv.floorBase,
      initialEnv.floorGrid,
      renderer.capabilities.getMaxAnisotropy()
    );
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.01;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Playable perimeter subtle ring marker (offset to avoid Z-fighting)
    const arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(18.5, 18.85, 64),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = 0.015;
    scene.add(arenaRing);

    // OrbitControls & TransformControls (Three.js r187 uses getHelper())
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.07;
    orbit.maxPolarAngle = Math.PI / 2 - 0.05;
    orbit.minDistance = 1.2;
    orbit.maxDistance = 60;
    orbit.target.set(0, 1.2, 0);
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    const transformHelper = transform.getHelper();
    scene.add(transformHelper);

    const meshMap = new Map<string, THREE.Object3D>();
    const customTemplates = new Map<string, THREE.Group>();

    const rebuildObject = (data: StudioObjectData): THREE.Object3D => {
      let group: THREE.Group;
      const tplKey = data.templateId ?? data.id;
      if (data.kind === 'custom_glb' && customTemplates.has(tplKey)) {
        group = cloneSkeleton(customTemplates.get(tplKey)!) as THREE.Group;
      } else if (data.kind === 'custom_glb') {
        group = buildProceduralModel('cyber_crate', data.color, data.metalness, data.roughness);
      } else {
        group = buildProceduralModel(data.kind, data.color, data.metalness, data.roughness);
      }
      group.name = data.name;
      group.userData.studioId = data.id;
      group.userData.studioKind = data.kind;
      group.userData.studioRole = data.role;
      group.position.set(data.position[0], data.position[1], data.position[2]);
      group.rotation.y = data.rotationY;
      group.scale.setScalar(data.scale);
      return group;
    };

    const syncScene = (nextLevel: GameLevelData) => {
      const keepIds = new Set(nextLevel.objects.map((o) => o.id));
      for (const [id, obj] of meshMap.entries()) {
        if (!keepIds.has(id)) {
          if (transform.object === obj) transform.detach();
          scene.remove(obj);
          if (obj.userData.studioKind !== 'custom_glb') {
            disposeObjectResources(obj);
          }
          meshMap.delete(id);
        }
      }

      nextLevel.objects.forEach((data) => {
        const existing = meshMap.get(data.id);
        if (!existing) {
          const obj = rebuildObject(data);
          scene.add(obj);
          meshMap.set(data.id, obj);
        } else if (existing.userData.studioKind !== data.kind) {
          const wasAttached = transform.object === existing;
          scene.remove(existing);
          if (existing.userData.studioKind !== 'custom_glb') {
            disposeObjectResources(existing);
          }
          const nextObj = rebuildObject(data);
          scene.add(nextObj);
          meshMap.set(data.id, nextObj);
          if (wasAttached && modeRef.current === 'edit') {
            transform.attach(nextObj);
          }
        } else {
          existing.userData.studioRole = data.role;
          if (modeRef.current === 'edit' && !transform.dragging) {
            existing.position.set(data.position[0], data.position[1], data.position[2]);
            existing.rotation.y = data.rotationY;
            existing.scale.setScalar(data.scale);
          }
          if (data.kind !== 'custom_glb') {
            applyPrimaryColor(existing, data.color, data.metalness, data.roughness);
          }
        }
      });

      const currentSel = selectedIdRef.current;
      if (modeRef.current === 'edit' && currentSel && meshMap.has(currentSel)) {
        const obj = meshMap.get(currentSel)!;
        if (transform.object !== obj) transform.attach(obj);
      } else if (!currentSel || modeRef.current !== 'edit') {
        transform.detach();
      }
    };

    const applyEnvironment = (preset: EnvironmentPreset) => {
      const cfg = ENVIRONMENT_PRESETS[preset];
      scene.background = new THREE.Color(cfg.sky);
      scene.fog = new THREE.FogExp2(cfg.sky, cfg.fogDensity);
      hemiLight.color.set(cfg.hemiSky);
      hemiLight.groundColor.set(cfg.hemiGround);
      hemiLight.intensity = cfg.hemiIntensity;
      keyLight.color.set(cfg.keyColor);
      keyLight.intensity = cfg.keyIntensity;
      floorTex.dispose();
      floorTex = createFloorTexture(
        cfg.floorBase,
        cfg.floorGrid,
        renderer.capabilities.getMaxAnisotropy()
      );
      floorMat.map = floorTex;
      floorMat.needsUpdate = true;
    };

    syncScene(levelRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Gizmo dragging updates React state cleanly on release
    const onDraggingChanged = (event: { value: unknown }) => {
      const isDragging = Boolean(event.value);
      orbit.enabled = !isDragging;
      if (!isDragging && transform.object) {
        const id = transform.object.userData.studioId as string | undefined;
        if (id) {
          const obj = transform.object;
          const nextPos: [number, number, number] = [
            Number(obj.position.x.toFixed(2)),
            Number(Math.max(0, obj.position.y).toFixed(2)),
            Number(obj.position.z.toFixed(2)),
          ];
          obj.position.y = nextPos[1];
          const nextRotY = Number(obj.rotation.y.toFixed(2));
          const nextScale = Number(
            THREE.MathUtils.clamp(obj.scale.x, 0.3, 4).toFixed(2)
          );
          obj.scale.setScalar(nextScale);
          setLevel((prev) => ({
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === id
                ? { ...o, position: nextPos, rotationY: nextRotY, scale: nextScale }
                : o
            ),
          }));
        }
      }
    };
    transform.addEventListener('dragging-changed', onDraggingChanged);

    // Click-to-select raycaster in edit mode
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (modeRef.current !== 'edit' || transform.dragging) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const roots = Array.from(meshMap.values());
      const hits = raycaster.intersectObjects(roots, true);
      if (hits.length > 0) {
        let cur: THREE.Object3D | null = hits[0].object;
        while (cur && !cur.userData.studioId) {
          cur = cur.parent;
        }
        if (cur?.userData.studioId) {
          const id = String(cur.userData.studioId);
          selectedIdRef.current = id;
          setSelectedId(id);
          setDockTab('object');
          transform.attach(cur);
          return;
        }
      }
      selectedIdRef.current = null;
      setSelectedId(null);
      transform.detach();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Play mode simulation state
    const playState = {
      active: false,
      playerObj: null as THREE.Object3D | null,
      playerVelY: 0,
      onGround: true,
      boostTimer: 0,
      invulnTimer: 0,
      score: 0,
      collected: 0,
      totalCollectibles: 0,
      health: 3,
      elapsed: 0,
      collectedIds: new Set<string>(),
      enemyOrigins: new Map<string, number>(),
      hudSyncAccum: 0,
    };

    const startPlay = () => {
      transform.detach();
      transformHelper.visible = false;
      orbit.enabled = false;
      modeRef.current = 'play';
      playState.active = true;
      playState.playerVelY = 0;
      playState.onGround = true;
      playState.boostTimer = 0;
      playState.invulnTimer = 0;
      playState.score = 0;
      playState.collected = 0;
      playState.health = 3;
      playState.elapsed = 0;
      playState.collectedIds.clear();
      playState.enemyOrigins.clear();
      playState.hudSyncAccum = 0;

      // Reset every mesh to saved level transform & show collectibles
      const curLevel = levelRef.current;
      let playerObj: THREE.Object3D | null = null;
      let totalCollectibles = 0;
      curLevel.objects.forEach((data) => {
        const obj = meshMap.get(data.id);
        if (!obj) return;
        obj.visible = true;
        obj.position.set(data.position[0], data.position[1], data.position[2]);
        obj.rotation.y = data.rotationY;
        obj.scale.setScalar(data.scale);
        if (data.role === 'player' && !playerObj) playerObj = obj;
        if (data.role === 'collectible') totalCollectibles++;
        if (data.role === 'enemy') playState.enemyOrigins.set(data.id, data.position[0]);
      });

      playState.playerObj = playerObj;
      playState.totalCollectibles = totalCollectibles;
      setHud((prev) => ({
        ...prev,
        mode: 'play',
        score: 0,
        collected: 0,
        totalCollectibles,
        health: 3,
        elapsed: 0,
      }));
      studioAudio.playJump();
      onNotifyRef.current('Mode Bermain aktif! Gunakan WASD / Panah & Spasi untuk melompat.');
    };

    const stopPlay = (nextMode: GameHudState['mode'] = 'edit') => {
      playState.active = false;
      modeRef.current = nextMode;
      if (nextMode === 'edit') {
        transformHelper.visible = true;
        orbit.enabled = true;
        const curLevel = levelRef.current;
        curLevel.objects.forEach((data) => {
          const obj = meshMap.get(data.id);
          if (!obj) return;
          obj.visible = true;
          obj.position.set(data.position[0], data.position[1], data.position[2]);
          obj.rotation.y = data.rotationY;
          obj.scale.setScalar(data.scale);
        });
        const sel = selectedIdRef.current;
        if (sel && meshMap.has(sel)) {
          transform.attach(meshMap.get(sel)!);
        }
      }
      setHud((prev) => ({
        ...prev,
        mode: nextMode,
        score: playState.score,
        collected: playState.collected,
        totalCollectibles: playState.totalCollectibles,
        health: playState.health,
        elapsed: playState.elapsed,
      }));
    };

    const addCustomModels = async (files: File[]) => {
      const loaded = await loadCustomModelFiles(
        files,
        renderer.capabilities.getMaxAnisotropy()
      );
      const newItems: StudioObjectData[] = [];
      const newAssets: UploadedAssetMeta[] = [];

      loaded.forEach((asset, index) => {
        const templateId = `tpl-${asset.format.toLowerCase()}-${Date.now()}-${index}`;
        const objId = `obj-${Date.now()}-${index}`;
        customTemplates.set(templateId, asset.group);

        newAssets.push({
          templateId,
          label: asset.label,
          format: asset.format,
          fileName: asset.fileName,
          meshCount: asset.meshCount,
          hasTextures: asset.hasTextures,
        });

        newItems.push({
          id: objId,
          templateId,
          name: `${asset.label}`,
          kind: 'custom_glb',
          role: 'prop',
          position: [
            Number(((index - (loaded.length - 1) / 2) * 3.0).toFixed(2)),
            0,
            Number((Math.random() * 2 - 1).toFixed(2)),
          ],
          rotationY: 0,
          scale: 1,
          color: '#cbd5e1',
          metalness: 0.25,
          roughness: 0.58,
          fileName: asset.fileName,
          format: asset.format,
        });
      });

      setUploadedAssets((prev) => [...newAssets, ...prev]);
      setLevel((prev) => ({ ...prev, objects: [...prev.objects, ...newItems] }));
      const lastId = newItems[newItems.length - 1]?.id ?? null;
      if (lastId) {
        selectedIdRef.current = lastId;
        setSelectedId(lastId);
        setDockTab('object');
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            focusObject(lastId);
          });
        });
      }
      studioAudio.playPlace();
      if (loaded.length === 1) {
        const only = loaded[0];
        onNotifyRef.current(
          `Model ${only.format} "${only.label}" dirender (${only.meshCount} mesh${
            only.hasTextures ? '' : ' · tambah tekstur manual bila perlu'
          }).`
        );
      } else {
        onNotifyRef.current(`${loaded.length} aset/model berhasil dirender di arena.`);
      }
    };

    const applyTextureToSelected = async (file: File) => {
      const targetId = selectedIdRef.current;
      if (!targetId) {
        onNotifyRef.current('Pilih objek 3D terlebih dahulu.', 'error');
        return;
      }
      const obj = meshMap.get(targetId);
      if (!obj) return;
      const url = URL.createObjectURL(file);
      try {
        const loader = new THREE.TextureLoader();
        const tex = await loader.loadAsync(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        obj.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial) {
                m.map = tex;
                m.color.set(0xffffff);
                m.needsUpdate = true;
              }
            });
          }
        });
        onNotifyRef.current(`Tekstur "${file.name}" diterapkan ke objek.`);
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    };

    const capturePng = () => {
      const wasHelperVisible = transformHelper.visible;
      transformHelper.visible = false;
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      transformHelper.visible = wasHelperVisible;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${levelRef.current.title.toLowerCase().replace(/\s+/g, '-')}-3d.png`;
      a.click();
      onNotifyRef.current('Tangkapan layar 3D berhasil diunduh.');
    };

    const focusObject = (id: string) => {
      const obj = meshMap.get(id);
      if (!obj) return;
      orbit.target.copy(obj.position).add(_vec3.set(0, 1.2, 0));
      orbit.update();
    };

    studioApiRef.current = {
      syncScene,
      selectObject: (id) => {
        selectedIdRef.current = id;
        if (id && meshMap.has(id) && modeRef.current === 'edit') {
          transform.attach(meshMap.get(id)!);
        } else {
          transform.detach();
        }
      },
      setTransformMode: (m) => transform.setMode(m),
      setEnvironment: applyEnvironment,
      startPlay,
      stopPlay: () => stopPlay('edit'),
      addCustomModels,
      applyTextureToSelected,
      capturePng,
      focusObject,
    };

    // ResizeObserver for crisp responsive viewport
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 280);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Continuous render loop with software-WebGL afterDraw pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const curLevel = levelRef.current;

      // Ambient prop animations (coins, drones, portal discs)
      curLevel.objects.forEach((data, idx) => {
        const obj = meshMap.get(data.id);
        if (!obj || !obj.visible) return;
        const spin = obj.getObjectByName('spinPart');
        const ring = obj.getObjectByName('ringPart');
        if (data.kind === 'crystal_coin') {
          if (spin) spin.rotation.y += dt * 1.9;
          if (ring) {
            ring.rotation.y -= dt * 1.4;
            ring.rotation.z += dt * 0.9;
          }
        } else if (data.kind === 'portal_gate') {
          if (spin) spin.rotation.z += dt * 1.1;
          if (ring) ring.rotation.z -= dt * 0.6;
        } else if (data.kind === 'sentinel_drone' && spin) {
          spin.position.y = Math.sin(t * 2.5 + idx) * 0.14;
        }
      });

      if (playState.active && playState.playerObj) {
        const player = playState.playerObj;
        playState.elapsed += dt;
        playState.boostTimer = Math.max(0, playState.boostTimer - dt);
        playState.invulnTimer = Math.max(0, playState.invulnTimer - dt);

        // Input vector from keyboard or mobile D-pad
        const keys = keysRef.current;
        const touch = touchMoveRef.current;
        let moveX = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) + touch.x;
        let moveZ = (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) - (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) + touch.z;

        const moveLen = Math.hypot(moveX, moveZ);
        if (moveLen > 0.01) {
          moveX /= Math.max(1, moveLen);
          moveZ /= Math.max(1, moveLen);
          const sprint = keys['ShiftLeft'] || keys['ShiftRight'] ? 1.45 : 1;
          const boost = playState.boostTimer > 0 ? 1.65 : 1;
          const speed = curLevel.playerSpeed * sprint * boost;
          player.position.x += moveX * speed * dt;
          player.position.z += moveZ * speed * dt;
          const targetYaw = Math.atan2(moveX, moveZ);
          player.rotation.y = THREE.MathUtils.damp(
            player.rotation.y,
            targetYaw,
            10,
            dt
          );
        }

        // Clamp within playable perimeter
        const distFromCenter = Math.hypot(player.position.x, player.position.z);
        if (distFromCenter > 18.0) {
          const factor = 18.0 / distFromCenter;
          player.position.x *= factor;
          player.position.z *= factor;
        }

        // Jump & gravity
        if ((keys['Space'] || touch.jump) && playState.onGround) {
          playState.playerVelY = 10.5;
          playState.onGround = false;
          touch.jump = false;
          studioAudio.playJump();
        }
        playState.playerVelY -= curLevel.gravity * dt;
        player.position.y += playState.playerVelY * dt;
        if (player.position.y <= 0) {
          player.position.y = 0;
          playState.playerVelY = 0;
          playState.onGround = true;
        }

        // Collisions, collectibles, boost pads, enemy patrol, goal check
        const playerRadius = 0.6;
        for (const data of curLevel.objects) {
          const obj = meshMap.get(data.id);
          if (!obj || obj === player || !obj.visible) continue;

          if (data.role === 'enemy') {
            const originX = playState.enemyOrigins.get(data.id) ?? data.position[0];
            obj.position.x = originX + Math.sin(playState.elapsed * 1.6) * 3.8;
          }

          const dx = player.position.x - obj.position.x;
          const dz = player.position.z - obj.position.z;
          const dist = Math.hypot(dx, dz);
          const minDist = playerRadius + getCollisionRadius(data);

          if (data.role === 'obstacle' && dist < minDist && player.position.y < 1.8) {
            const nx = dist > 0.001 ? dx / dist : 1;
            const nz = dist > 0.001 ? dz / dist : 0;
            const push = minDist - dist;
            player.position.x += nx * push;
            player.position.z += nz * push;
          } else if (
            data.role === 'collectible' &&
            !playState.collectedIds.has(data.id) &&
            dist < minDist + 0.35 &&
            player.position.y < 2.2
          ) {
            playState.collectedIds.add(data.id);
            obj.visible = false;
            playState.collected += 1;
            playState.score += 100;
            studioAudio.playCoin();
          } else if (data.role === 'boost' && dist < minDist && player.position.y < 0.8) {
            if (playState.boostTimer <= 0.2) studioAudio.playBoost();
            playState.boostTimer = 1.6;
          } else if (
            data.role === 'enemy' &&
            dist < minDist &&
            player.position.y < 1.9 &&
            playState.invulnTimer <= 0
          ) {
            playState.health -= 1;
            playState.invulnTimer = 1.25;
            studioAudio.playHit();
            const nx = dist > 0.001 ? dx / dist : 0;
            const nz = dist > 0.001 ? dz / dist : 1;
            player.position.x += nx * 1.8;
            player.position.z += nz * 1.8;
            if (playState.health <= 0) {
              studioAudio.playLose();
              stopPlay('lost');
              break;
            }
          } else if (data.role === 'goal' && dist < minDist && player.position.y < 2.6) {
            studioAudio.playWin();
            const finalTime = Number(playState.elapsed.toFixed(1));
            const prevBest = loadBestTime();
            const nextBest = prevBest === null ? finalTime : Math.min(prevBest, finalTime);
            try {
              localStorage.setItem(STORAGE_KEY_BEST_TIME, String(nextBest));
            } catch {
              // Ignore storage quota errors
            }
            setHud((prev) => ({
              ...prev,
              bestTime: nextBest,
            }));
            stopPlay('won');
            break;
          }
        }

        // Smooth third-person follow camera
        _desiredCam.set(player.position.x, player.position.y + 6.5, player.position.z + 10.5);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCam.x, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCam.y, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCam.z, 5, dt);
        _camTarget.set(player.position.x, player.position.y + 1.2, player.position.z);
        _vec3B.copy(orbit.target);
        _vec3B.x = THREE.MathUtils.damp(_vec3B.x, _camTarget.x, 8, dt);
        _vec3B.y = THREE.MathUtils.damp(_vec3B.y, _camTarget.y, 8, dt);
        _vec3B.z = THREE.MathUtils.damp(_vec3B.z, _camTarget.z, 8, dt);
        orbit.target.copy(_vec3B);
        camera.lookAt(_vec3B);

        // Throttle React HUD updates (~10fps) so 3D loop stays silky smooth
        playState.hudSyncAccum += dt;
        if (playState.hudSyncAccum >= 0.1) {
          playState.hudSyncAccum = 0;
          setHud((prev) => ({
            ...prev,
            score: playState.score,
            collected: playState.collected,
            health: playState.health,
            elapsed: playState.elapsed,
          }));
        }
      } else {
        orbit.update();
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      transform.removeEventListener('dragging-changed', onDraggingChanged);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      orbit.dispose();
      transform.dispose();
      meshMap.forEach((obj) => disposeObjectResources(obj));
      customTemplates.forEach((tpl) => disposeObjectResources(tpl));
      floorTex.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      arenaRing.geometry.dispose();
      envTarget.dispose();
      renderer.dispose();
      studioApiRef.current = null;
    };
  }, []);

  // Sync React level state into Three.js scene
  useEffect(() => {
    studioApiRef.current?.syncScene(level);
    setHud((prev) => ({
      ...prev,
      totalCollectibles: level.objects.filter((o) => o.role === 'collectible').length,
    }));
  }, [level]);

  useEffect(() => {
    studioApiRef.current?.setEnvironment(level.environment);
  }, [level.environment]);

  useEffect(() => {
    studioApiRef.current?.selectObject(selectedId);
  }, [selectedId]);

  useEffect(() => {
    studioApiRef.current?.setTransformMode(transformMode);
  }, [transformMode]);

  // Keyboard shortcuts (edit gizmo & play controls & hide HUD)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      keysRef.current[e.code] = true;
      if (modeRef.current === 'play' && e.code === 'Space') {
        e.preventDefault();
      }
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      } else if (modeRef.current === 'edit') {
        if (e.key.toLowerCase() === 'g') setTransformMode('translate');
        else if (e.key.toLowerCase() === 'r') setTransformMode('rotate');
        else if (e.key.toLowerCase() === 's') setTransformMode('scale');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const selectedObj = level.objects.find((o) => o.id === selectedId) ?? null;

  const handleSpawnModel = (kind: Exclude<GameModelKind, 'custom_glb'>) => {
    const meta = MODEL_CATALOG_MAP[kind];
    const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const next: StudioObjectData = {
      id,
      name: `${meta.label} ${level.objects.filter((o) => o.kind === kind).length + 1}`,
      kind,
      role: meta.defaultRole,
      position: [
        Number((Math.random() * 6 - 3).toFixed(2)),
        0,
        Number((Math.random() * 6 - 3).toFixed(2)),
      ],
      rotationY: 0,
      scale: 1,
      color: meta.defaultColor,
      metalness: meta.defaultMetalness,
      roughness: meta.defaultRoughness,
    };
    setLevel((prev) => ({ ...prev, objects: [...prev.objects, next] }));
    setSelectedId(id);
    setDockTab('object');
    studioAudio.playPlace();
    onNotify(`"${meta.label}" ditambahkan ke arena.`);
  };

  const handleUpdateSelected = (patch: Partial<StudioObjectData>) => {
    if (!selectedId) return;
    setLevel((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === selectedId ? { ...o, ...patch } : o)),
    }));
  };

  const handleDuplicateSelected = () => {
    if (!selectedObj) return;
    const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const copy: StudioObjectData = {
      ...selectedObj,
      id,
      name: `${selectedObj.name} (Salinan)`,
      position: [selectedObj.position[0] + 1.8, selectedObj.position[1], selectedObj.position[2]],
    };
    setLevel((prev) => ({ ...prev, objects: [...prev.objects, copy] }));
    setSelectedId(id);
    studioAudio.playPlace();
  };

  const handleDeleteSelected = () => {
    if (!selectedObj) return;
    setLevel((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => o.id !== selectedObj.id),
    }));
    setSelectedId(null);
    onNotify(`"${selectedObj.name}" dihapus dari arena.`);
  };

  const handleSaveLevel = () => {
    try {
      const serializable: GameLevelData = {
        ...level,
        objects: level.objects.filter((o) => o.kind !== 'custom_glb'),
      };
      localStorage.setItem(STORAGE_KEY_LEVEL, JSON.stringify(serializable));
      const skipped = level.objects.filter((o) => o.kind === 'custom_glb').length;
      onNotify(
        skipped > 0
          ? `Level disimpan (${skipped} model GLB lokal perlu diimpor ulang saat muat ulang).`
          : 'Level 3D berhasil disimpan di browser.'
      );
    } catch {
      onNotify('Gagal menyimpan level 3D.', 'error');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(level, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${level.title.toLowerCase().replace(/\s+/g, '-')}-level.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Blueprint level JSON berhasil diunduh.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as GameLevelData;
      if (!parsed || !Array.isArray(parsed.objects)) {
        throw new Error('Format JSON tidak valid.');
      }
      setLevel(parsed);
      setSelectedId(parsed.objects[0]?.id ?? null);
      onNotify(`Level "${parsed.title || 'Kustom'}" dimuat.`);
    } catch {
      onNotify('File JSON level tidak valid.', 'error');
    }
  };

  const handleImportModels = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;
    if (!studioApiRef.current) {
      onNotify('Studio 3D belum siap, silakan tunggu sebentar lalu coba lagi.', 'error');
      return;
    }
    setUploadingModel(true);
    onNotify(
      fileList.length === 1
        ? `Memuat "${fileList[0].name}"...`
        : `Memuat ${fileList.length} file ke Studio 3D...`
    );
    try {
      await studioApiRef.current.addCustomModels(fileList);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membaca model 3D. Pastikan format file valid.';
      onNotify(msg, 'error');
    } finally {
      setUploadingModel(false);
    }
  };

  const handleApplyTexture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!studioApiRef.current) {
      onNotify('Studio 3D belum siap, silakan tunggu sebentar lalu coba lagi.', 'error');
      return;
    }
    try {
      await studioApiRef.current.applyTextureToSelected(file);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menerapkan tekstur gambar.';
      onNotify(msg, 'error');
    }
  };

  const handleRespawnUploadedAsset = (asset: UploadedAssetMeta) => {
    const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const next: StudioObjectData = {
      id,
      templateId: asset.templateId,
      name: `${asset.label}`,
      kind: 'custom_glb',
      role: 'prop',
      position: [
        Number((Math.random() * 6 - 3).toFixed(2)),
        0,
        Number((Math.random() * 6 - 3).toFixed(2)),
      ],
      rotationY: 0,
      scale: 1,
      color: '#cbd5e1',
      metalness: 0.25,
      roughness: 0.58,
      fileName: asset.fileName,
      format: asset.format,
    };
    setLevel((prev) => ({ ...prev, objects: [...prev.objects, next] }));
    setSelectedId(id);
    setDockTab('object');
    studioAudio.playPlace();
    onNotify(`Model ${asset.format} "${asset.label}" ditambahkan lagi ke arena.`);
  };

  const setTouchDir = (x: number, z: number) => {
    touchMoveRef.current.x = x;
    touchMoveRef.current.z = z;
  };

  return (
    <section className="space-y-4">
      {/* Always-mounted file inputs outside conditional tabs/scroll containers for reliable Android Chrome picking */}
      <input
        ref={importModelInputRef}
        type="file"
        multiple
        onChange={(e) => void handleImportModels(e)}
        className="sr-only"
      />
      <input
        ref={textureInputRef}
        type="file"
        onChange={(e) => void handleApplyTexture(e)}
        className="sr-only"
      />
      <input
        ref={importJsonInputRef}
        type="file"
        onChange={(e) => void handleImportJson(e)}
        className="sr-only"
      />

      {!isOwner && !isSignedIn && (
        <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-zinc-300">
            Studio Game 3D terbuka untuk diuji. Masuk dengan Google untuk membuka Coby &amp; skill tambahan, atau lihat Katalog Skill.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {onViewCatalog && (
              <button
                type="button"
                onClick={onViewCatalog}
                className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-medium"
              >
                Katalog Skill
              </button>
            )}
            {onLoginClick && (
              <button
                type="button"
                onClick={onLoginClick}
                className={`px-3 py-1 rounded-lg font-medium ${accentButtonClass}`}
              >
                Login Google
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
            Studio Game 3D
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Unggah atau tarik file <span className="text-zinc-200">.ZIP, .XPS, .MESH.ASCII, .FBX, .GLB, .GLTF, .OBJ, .STL, .PLY, atau .PNG/.JPG</span> (maks. <span className="text-zinc-200 font-medium">500 MB</span> per file), lalu langsung uji mainkan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hud.mode === 'edit' ? (
            <button
              type="button"
              onClick={() => studioApiRef.current?.startPlay()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${accentButtonClass}`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Mainkan Game</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => studioApiRef.current?.stopPlay()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 border border-zinc-700 transition-colors"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Kembali ke Editor</span>
            </button>
          )}
          <button
            type="button"
            disabled={uploadingModel}
            onClick={() => importModelInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/50 text-xs font-medium text-sky-100 transition-colors disabled:opacity-60"
            title="Unggah file ZIP, XPS, FBX, GLB, OBJ, STL, PLY, atau PNG/JPG (maks. 500 MB)"
          >
            <Upload className="w-3.5 h-3.5 text-sky-300" />
            <span>{uploadingModel ? 'Memuat...' : 'Unggah'}</span>
          </button>
          <button
            type="button"
            onClick={() => studioApiRef.current?.capturePng()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141416] hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors"
            title="Unduh tangkapan layar 3D"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Foto</span>
          </button>
          <button
            type="button"
            onClick={handleSaveLevel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#141416] hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors"
            title="Simpan level di browser"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Simpan</span>
          </button>
        </div>
      </div>

      {/* Main 3D Viewport — solid surfaces over WebGL (zero backdrop-blur) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!draggingFiles) setDraggingFiles(true);
        }}
        onDragLeave={() => setDraggingFiles(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingFiles(false);
          const dropped = Array.from(e.dataTransfer.files ?? []);
          if (dropped.length === 0) return;
          if (!studioApiRef.current) {
            onNotify('Studio 3D belum siap, silakan tunggu sebentar lalu coba lagi.', 'error');
            return;
          }
          setUploadingModel(true);
          onNotify(
            dropped.length === 1
              ? `Memuat "${dropped[0].name}"...`
              : `Memuat ${dropped.length} file ke Studio 3D...`
          );
          studioApiRef.current
            .addCustomModels(dropped)
            .catch((err) => {
              onNotify(
                err instanceof Error ? err.message : 'Gagal membaca file 3D / ZIP.',
                'error'
              );
            })
            .finally(() => setUploadingModel(false));
        }}
        className={`relative w-full h-[64vh] min-h-[460px] max-h-[720px] rounded-2xl overflow-hidden bg-[#101218] border transition-colors ${
          draggingFiles ? 'border-sky-400' : 'border-zinc-800'
        }`}
      >
        {/* Isolated WebGL mount container */}
        <div ref={mountRef} className="w-full h-full touch-none" />
        {draggingFiles && (
          <div className="pointer-events-none absolute inset-0 z-20 bg-sky-950/75 flex items-center justify-center p-6">
            <div className="rounded-xl border border-dashed border-sky-400 bg-[#141416] px-6 py-4 text-center space-y-1">
              <p className="text-sm font-semibold text-sky-100">Lepaskan file ZIP / XPS / FBX / PNG</p>
              <p className="text-xs text-sky-300/80">Maksimal 500 MB per file · otomatis diekstrak &amp; dirender</p>
            </div>
          </div>
        )}

        {/* Minimal Top-Left Static HUD Badge */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-[#141416]/92 border border-zinc-800 text-[11px] font-medium text-zinc-200 flex items-center gap-2.5">
            <span>{level.title}</span>
            <span className="text-zinc-600">|</span>
            <span className="text-zinc-400">
              {hud.mode === 'edit' ? `${level.objects.length} objek` : `${hud.elapsed.toFixed(1)} dtk`}
            </span>
          </div>

          {hud.mode === 'play' && (
            <div className="px-3 py-1.5 rounded-lg bg-[#141416]/92 border border-zinc-800 text-[11px] font-medium text-zinc-200 flex items-center gap-3 tabular-nums">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Trophy className="w-3.5 h-3.5" />
                {hud.score} ({hud.collected}/{hud.totalCollectibles})
              </span>
              <span className="inline-flex items-center gap-1 text-rose-400">
                <Heart className="w-3.5 h-3.5" />
                {hud.health}
              </span>
            </div>
          )}
        </div>

        {/* Play Mode Hint / End Overlays */}
        {hud.mode === 'play' && (
          <>
            <div className="pointer-events-none hidden sm:block absolute top-3.5 right-3.5 px-3 py-1.5 rounded-lg bg-[#141416]/90 border border-zinc-800 text-[11px] text-zinc-400">
              WASD / Panah: Gerak · Spasi: Lompat · Shift: Lari
            </div>

            {/* Compact Touch Controls for Mobile */}
            <div className="sm:hidden absolute bottom-4 left-4 right-4 flex items-end justify-between pointer-events-none">
              <div className="grid grid-cols-3 gap-1.5 pointer-events-auto">
                <div />
                <button
                  type="button"
                  onPointerDown={() => setTouchDir(0, -1)}
                  onPointerUp={() => setTouchDir(0, 0)}
                  onPointerLeave={() => setTouchDir(0, 0)}
                  className="w-11 h-11 rounded-xl bg-[#141416]/92 border border-zinc-700 text-zinc-100 text-sm font-bold"
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => setTouchDir(-1, 0)}
                  onPointerUp={() => setTouchDir(0, 0)}
                  onPointerLeave={() => setTouchDir(0, 0)}
                  className="w-11 h-11 rounded-xl bg-[#141416]/92 border border-zinc-700 text-zinc-100 text-sm font-bold"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onPointerDown={() => setTouchDir(0, 1)}
                  onPointerUp={() => setTouchDir(0, 0)}
                  onPointerLeave={() => setTouchDir(0, 0)}
                  className="w-11 h-11 rounded-xl bg-[#141416]/92 border border-zinc-700 text-zinc-100 text-sm font-bold"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onPointerDown={() => setTouchDir(1, 0)}
                  onPointerUp={() => setTouchDir(0, 0)}
                  onPointerLeave={() => setTouchDir(0, 0)}
                  className="w-11 h-11 rounded-xl bg-[#141416]/92 border border-zinc-700 text-zinc-100 text-sm font-bold"
                >
                  ▶
                </button>
              </div>
              <button
                type="button"
                onPointerDown={() => {
                  touchMoveRef.current.jump = true;
                }}
                onPointerUp={() => {
                  touchMoveRef.current.jump = false;
                }}
                className="pointer-events-auto px-5 py-3.5 rounded-xl bg-blue-600/95 border border-blue-400/50 text-xs font-semibold text-white"
              >
                Lompat
              </button>
            </div>
          </>
        )}

        {(hud.mode === 'won' || hud.mode === 'lost') && (
          <div className="absolute inset-0 bg-black/70 flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#141416] border border-zinc-700 p-6 text-center space-y-4 shadow-2xl">
              <h2 className="font-serif text-2xl text-zinc-50">
                {hud.mode === 'won' ? 'Misi Selesai!' : 'Game Over'}
              </h2>
              <p className="text-xs text-zinc-300 leading-relaxed tabular-nums">
                Skor: <span className="font-semibold text-amber-300">{hud.score}</span> ({hud.collected}/{hud.totalCollectibles} kristal) · Waktu: {hud.elapsed.toFixed(1)} dtk
                {hud.bestTime !== null ? ` · Rekor: ${hud.bestTime.toFixed(1)} dtk` : ''}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => studioApiRef.current?.startPlay()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ${accentButtonClass}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Main Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={() => studioApiRef.current?.stopPlay()}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
                >
                  Kembali ke Editor
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Single Unified Collapsible Bottom Control Dock (Edit Mode Only) */}
        {hud.mode === 'edit' && (
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(940px,95%)] flex flex-col items-center transition-transform duration-200"
          >
            <button
              type="button"
              onClick={() => setDockOpen((prev) => !prev)}
              className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141416]/95 border border-zinc-700 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors"
            >
              {dockOpen ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Sembunyikan Kontrol (H)</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Tampilkan Kontrol Studio (H)</span>
                </>
              )}
            </button>

            {dockOpen && (
              <div className="w-full rounded-xl bg-[#141416]/95 border border-zinc-800 shadow-2xl overflow-hidden">
                {/* Dock Tabs */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800/80">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'models', label: 'Model 3D' },
                        { id: 'object', label: selectedObj ? `Objek: ${selectedObj.name}` : 'Objek' },
                        { id: 'world', label: 'Dunia & Level' },
                      ] as { id: DockTab; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDockTab(tab.id)}
                        className={`px-3 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate max-w-[160px] ${
                          dockTab === tab.id
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Quick Gizmo Mode Buttons */}
                  <div className="hidden sm:flex items-center gap-1">
                    {(
                      [
                        { id: 'translate', icon: Move, title: 'Pindah (G)' },
                        { id: 'rotate', icon: RotateCw, title: 'Putar (R)' },
                        { id: 'scale', icon: Scaling, title: 'Skala (S)' },
                      ] as const
                    ).map(({ id, icon: Icon, title }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTransformMode(id)}
                        title={title}
                        className={`p-1.5 rounded-md border transition-colors ${
                          transformMode === id
                            ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dock Body */}
                <div className="p-3 max-h-40 overflow-y-auto">
                  {dockTab === 'models' && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      <button
                        type="button"
                        disabled={uploadingModel}
                        onClick={() => importModelInputRef.current?.click()}
                        className="shrink-0 flex flex-col items-start justify-center px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-dashed border-sky-500/60 text-left min-w-[178px] disabled:opacity-60"
                      >
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-100">
                          <Upload className="w-3 h-3 text-sky-400" />
                          <span>
                            {uploadingModel ? 'Mengekstrak & Memuat...' : 'Unggah ZIP / XPS / FBX / PNG'}
                          </span>
                        </span>
                        <span className="text-[10px] text-zinc-400 mt-0.5">
                          Maks. 500 MB · Semua format 3D
                        </span>
                      </button>

                      {uploadedAssets.map((asset) => (
                        <button
                          key={asset.templateId}
                          type="button"
                          onClick={() => handleRespawnUploadedAsset(asset)}
                          title={`${asset.fileName} (${asset.meshCount} mesh)`}
                          className="shrink-0 flex flex-col items-start justify-center px-3 py-2 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/40 text-left min-w-[128px] transition-colors"
                        >
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-100 max-w-[140px]">
                            <span className="px-1 py-0.5 rounded bg-sky-500/25 text-[9px] font-mono text-sky-200 shrink-0">
                              {asset.format}
                            </span>
                            <span className="truncate">{asset.label}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-sky-300/80 mt-0.5">
                            <Plus className="w-2.5 h-2.5" />
                            <span>Tambah ({asset.meshCount}m)</span>
                          </span>
                        </button>
                      ))}

                      {MODEL_CATALOG.map((item) => (
                        <button
                          key={item.kind}
                          type="button"
                          onClick={() => handleSpawnModel(item.kind)}
                          title={item.description}
                          className="shrink-0 flex flex-col items-start justify-center px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-600 text-left min-w-[116px] transition-colors"
                        >
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-100">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: item.defaultColor }}
                            />
                            <span>{item.label}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 mt-0.5">
                            <Plus className="w-2.5 h-2.5" />
                            <span>Tambah</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {dockTab === 'object' &&
                    (selectedObj ? (
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-zinc-400">Peran:</span>
                          <select
                            value={selectedObj.role}
                            onChange={(e) =>
                              handleUpdateSelected({ role: e.target.value as SceneObjectRole })
                            }
                            className="px-2 py-1 rounded-md bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-100 focus:outline-none"
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-zinc-400 mr-1">Warna:</span>
                          {SWATCH_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => handleUpdateSelected({ color: hex })}
                              className={`w-5 h-5 rounded-md border ${
                                selectedObj.color === hex
                                  ? 'border-white scale-110'
                                  : 'border-zinc-700'
                              }`}
                              style={{ backgroundColor: hex }}
                              aria-label={`Warna ${hex}`}
                            />
                          ))}
                        </div>

                        <label className="flex items-center gap-2 text-[10px] text-zinc-400">
                          <span>Metalik</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedObj.metalness}
                            onChange={(e) =>
                              handleUpdateSelected({ metalness: Number(e.target.value) })
                            }
                            className="w-20 accent-zinc-100"
                          />
                        </label>

                        <label className="flex items-center gap-2 text-[10px] text-zinc-400">
                          <span>Kasar</span>
                          <input
                            type="range"
                            min={0.05}
                            max={1}
                            step={0.05}
                            value={selectedObj.roughness}
                            onChange={(e) =>
                              handleUpdateSelected({ roughness: Number(e.target.value) })
                            }
                            className="w-20 accent-zinc-100"
                          />
                        </label>

                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => textureInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                            title="Pasang gambar tekstur ke objek terpilih"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Tekstur</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => studioApiRef.current?.focusObject(selectedObj.id)}
                            className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                          >
                            Fokus
                          </button>
                          <button
                            type="button"
                            onClick={handleDuplicateSelected}
                            className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200"
                            title="Duplikat objek"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteSelected}
                            className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-rose-400"
                            title="Hapus objek"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-400 py-2">
                        Klik salah satu objek 3D di arena untuk mengubah peran game, warna, material, posisi, atau menghapusnya.
                      </p>
                    ))}

                  {dockTab === 'world' && (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-zinc-400">Suasana:</span>
                        {(Object.keys(ENVIRONMENT_PRESETS) as EnvironmentPreset[]).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLevel((prev) => ({ ...prev, environment: preset }))}
                            className={`px-2.5 py-1 rounded-md text-[11px] border ${
                              level.environment === preset
                                ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                                : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                            }`}
                          >
                            {ENVIRONMENT_PRESETS[preset].label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-zinc-400">Template:</span>
                        {(
                          [
                            { key: 'arena', label: 'Cyber Arena' },
                            { key: 'forest', label: 'Rimba' },
                            { key: 'empty', label: 'Kosong' },
                          ] as const
                        ).map((tpl) => (
                          <button
                            key={tpl.key}
                            type="button"
                            onClick={() => {
                              const next = cloneLevel(STARTER_LEVELS[tpl.key]);
                              setLevel(next);
                              setSelectedId(next.objects[0]?.id ?? null);
                              onNotify(`Template "${next.title}" dimuat.`);
                            }}
                            className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-200"
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>

                      <label className="flex items-center gap-2 text-[10px] text-zinc-400">
                        <span>Lari ({level.playerSpeed})</span>
                        <input
                          type="range"
                          min={5}
                          max={16}
                          step={0.5}
                          value={level.playerSpeed}
                          onChange={(e) =>
                            setLevel((prev) => ({
                              ...prev,
                              playerSpeed: Number(e.target.value),
                            }))
                          }
                          className="w-16 accent-zinc-100"
                        />
                      </label>

                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => setAudioOn((prev) => !prev)}
                          className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200"
                          title={audioOn ? 'Matikan efek suara' : 'Nyalakan efek suara'}
                        >
                          {audioOn ? (
                            <Volume2 className="w-3.5 h-3.5" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportJson}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                        >
                          <Download className="w-3 h-3" />
                          <span>JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => importJsonInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Muat</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact controls guide below viewport */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-400">
        <div className="rounded-xl bg-[#141416] border border-zinc-800/80 p-4 space-y-1">
          <p className="font-semibold text-zinc-200">1. ZIP, XPS, FBX, GLB, PNG (Maks. 500 MB)</p>
          <p className="leading-relaxed">
            Unggah atau tarik langsung file `.zip` (otomatis diekstrak beserta tekstur di dalam subfolder), `.xps`, `.mesh.ascii`, `.fbx`, `.glb`, `.obj`, `.stl`, `.ply`, atau gambar `.png`/`.jpg`/`.tga`/`.dds`.
          </p>
        </div>
        <div className="rounded-xl bg-[#141416] border border-zinc-800/80 p-4 space-y-1">
          <p className="font-semibold text-zinc-200">2. Gizmo &amp; Material Real-Time</p>
          <p className="leading-relaxed">
            Klik objek untuk menggeser (`G`), memutar (`R`), atau mengubah skala (`S`). Ubah peran game, warna, metalik, dan kekasaran langsung dari panel bawah.
          </p>
        </div>
        <div className="rounded-xl bg-[#141416] border border-zinc-800/80 p-4 space-y-1">
          <p className="font-semibold text-zinc-200">3. Uji Main &amp; Efek Suara</p>
          <p className="leading-relaxed">
            Tekan Mainkan Game untuk langsung mencoba arena dengan kamera third-person, lompat, kumpulkan kristal, hindari drone, dan capai portal finish.
          </p>
        </div>
      </div>
    </section>
  );
}
