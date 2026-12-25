import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { BackgroundSettings } from '../types';

interface EarthBackgroundProps {
  settings: BackgroundSettings;
  paused?: boolean;
}

/**
 * Generates a crisp procedural equirectangular Earth albedo + night-lights texture
 * with layered value noise continents, bathymetric oceans, polar ice caps, and subtle clouds.
 * Zero external file requests or 404 risks.
 */
function createProceduralEarthTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
  night: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width;
  cloudCanvas.height = height;
  const cCtx = cloudCanvas.getContext('2d')!;

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = width;
  nightCanvas.height = height;
  const nCtx = nightCanvas.getContext('2d')!;

  const hash = (x: number, y: number, z: number) => {
    let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const smooth = (t: number) => t * t * (3 - 2 * t);

  const noise3 = (x: number, y: number, z: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const fz = smooth(z - iz);

    const n000 = hash(ix, iy, iz);
    const n100 = hash(ix + 1, iy, iz);
    const n010 = hash(ix, iy + 1, iz);
    const n110 = hash(ix + 1, iy + 1, iz);
    const n001 = hash(ix, iy, iz + 1);
    const n101 = hash(ix + 1, iy, iz + 1);
    const n011 = hash(ix, iy + 1, iz + 1);
    const n111 = hash(ix + 1, iy + 1, iz + 1);

    const nx00 = n000 + (n100 - n000) * fx;
    const nx10 = n010 + (n110 - n010) * fx;
    const nx01 = n001 + (n101 - n001) * fx;
    const nx11 = n011 + (n111 - n011) * fx;
    const nxy0 = nx00 + (nx10 - nx00) * fy;
    const nxy1 = nx01 + (nx11 - nx01) * fy;
    return nxy0 + (nxy1 - nxy0) * fz;
  };

  const fbm = (x: number, y: number, z: number, octaves: number) => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      val += amp * noise3(x * freq, y * freq, z * freq);
      freq *= 2.02;
      amp *= 0.5;
    }
    return val;
  };

  const aImg = aCtx.createImageData(width, height);
  const cImg = cCtx.createImageData(width, height);
  const nImg = nCtx.createImageData(width, height);

  for (let py = 0; py < height; py++) {
    const v = py / (height - 1);
    const phi = v * Math.PI; // 0 = north pole, PI = south pole
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const absLat = Math.abs(cosPhi);

    for (let px = 0; px < width; px++) {
      const u = px / width;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sy = cosPhi;
      const sz = sinPhi * Math.sin(theta);

      // Seamless spherical 3D noise for realistic continents
      const cont = fbm(sx * 2.1 + 1.4, sy * 2.1 - 0.7, sz * 2.1 + 2.3, 5);
      const detail = fbm(sx * 6.5 - 2.1, sy * 6.5 + 1.2, sz * 6.5 - 0.4, 3);
      const elevation = cont * 0.78 + detail * 0.22;

      const idx = (py * width + px) * 4;
      let r = 0;
      let g = 0;
      let b = 0;

      if (absLat > 0.88 - detail * 0.08) {
        // Polar ice caps
        r = 212;
        g = 224;
        b = 236;
      } else if (elevation < 0.505) {
        // Bathymetric ocean blues
        const depth = Math.max(0, Math.min(1, elevation / 0.505));
        r = Math.round(7 + depth * 18);
        g = Math.round(28 + depth * 64);
        b = Math.round(72 + depth * 92);
      } else if (elevation < 0.53) {
        // Coastal shelf & beaches
        r = 46;
        g = 118;
        b = 132;
      } else if (elevation < 0.65) {
        // Temperate forest / tropical green / desert belt
        const dry = Math.max(0, 1 - Math.abs(absLat - 0.34) * 5.2) * detail;
        if (dry > 0.46) {
          r = Math.round(145 + detail * 42);
          g = Math.round(128 + detail * 32);
          b = Math.round(88 + detail * 20);
        } else {
          r = Math.round(32 + elevation * 58);
          g = Math.round(76 + elevation * 82);
          b = Math.round(42 + detail * 30);
        }
      } else {
        // Highlands & snow peaks
        const high = Math.min(1, (elevation - 0.65) / 0.25);
        r = Math.round(92 + high * 110);
        g = Math.round(92 + high * 112);
        b = Math.round(96 + high * 116);
      }

      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      // Subtle glowing city clusters along coastal land
      const isCoastLand = elevation >= 0.515 && elevation <= 0.62 && absLat < 0.72;
      if (isCoastLand) {
        const spark = hash(Math.floor(px * 0.5), Math.floor(py * 0.5), 9);
        const cityNoise = fbm(sx * 9.0, sy * 9.0, sz * 9.0, 2);
        if (spark > 0.72 && cityNoise > 0.54) {
          const glow = Math.min(255, Math.round((cityNoise - 0.5) * 680));
          nImg.data[idx] = glow;
          nImg.data[idx + 1] = Math.round(glow * 0.78);
          nImg.data[idx + 2] = Math.round(glow * 0.38);
          nImg.data[idx + 3] = 255;
        }
      }

      // Soft swirling cloud wisps
      const cloudVal = fbm(sx * 3.4 + 4.1, sy * 4.2, sz * 3.4 - 1.7, 4);
      if (cloudVal > 0.56) {
        const alpha = Math.min(200, Math.round(((cloudVal - 0.56) / 0.28) * 185));
        cImg.data[idx] = 232;
        cImg.data[idx + 1] = 240;
        cImg.data[idx + 2] = 252;
        cImg.data[idx + 3] = alpha;
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const clouds = new THREE.CanvasTexture(cloudCanvas);
  clouds.colorSpace = THREE.SRGBColorSpace;
  clouds.anisotropy = maxAnisotropy;

  const night = new THREE.CanvasTexture(nightCanvas);
  night.colorSpace = THREE.SRGBColorSpace;
  night.anisotropy = maxAnisotropy;

  return { albedo, clouds, night };
}

function EarthGlobeCanvas({
  earthSpeed,
  opacity,
  earthPhotoUrl,
}: {
  earthSpeed: number;
  opacity: number;
  earthPhotoUrl: string | null;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(earthSpeed);
  const texLoaderRef = useRef<((url: string | null) => void) | null>(null);

  useEffect(() => {
    speedRef.current = earthSpeed;
  }, [earthSpeed]);

  useEffect(() => {
    texLoaderRef.current?.(earthPhotoUrl);
  }, [earthPhotoUrl]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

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

    const width = Math.max(window.innerWidth, 320);
    const height = Math.max(window.innerHeight, 320);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 5.1);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const procedural = createProceduralEarthTextures(maxAniso);

    // Space starfield using BufferGeometry Points (lightweight & crisp)
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.09,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Tilted Earth axis group
    const earthPivot = new THREE.Group();
    earthPivot.position.set(1.15, -0.35, -0.3);
    earthPivot.rotation.z = THREE.MathUtils.degToRad(23.4);
    scene.add(earthPivot);

    const earthGeo = new THREE.SphereGeometry(1.78, 64, 48);
    const earthMat = new THREE.MeshStandardMaterial({
      map: procedural.albedo,
      emissive: new THREE.Color('#ffbe5c'),
      emissiveMap: procedural.night,
      emissiveIntensity: 0.7,
      roughness: 0.76,
      metalness: 0.08,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    earthPivot.add(earthMesh);

    const cloudsGeo = new THREE.SphereGeometry(1.815, 48, 36);
    const cloudsMat = new THREE.MeshStandardMaterial({
      map: procedural.clouds,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      roughness: 0.9,
      metalness: 0,
    });
    const cloudsMesh = new THREE.Mesh(cloudsGeo, cloudsMat);
    earthPivot.add(cloudsMesh);

    // Fresnel atmospheric rim glow shader
    const atmoGeo = new THREE.SphereGeometry(1.94, 48, 36);
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = pow(0.68 - dot(vNormal, vViewDir), 3.0);
          gl_FragColor = vec4(0.28, 0.64, 1.0, clamp(rim, 0.0, 0.85));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    earthPivot.add(atmoMesh);

    // Warm sun key + subtle cool space fill
    const sunLight = new THREE.DirectionalLight('#fff2db', 2.45);
    sunLight.position.set(6, 3.5, 5.5);
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight('#60a5fa', '#09090b', 0.45);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    rimLight.position.set(-5, -1, -4);
    scene.add(rimLight);

    // Allow swapping procedural map with user-uploaded Earth photo seamlessly
    const textureLoader = new THREE.TextureLoader();
    let customTexture: THREE.Texture | null = null;
    const applyCustomPhoto = (url: string | null) => {
      if (!url) {
        if (customTexture) {
          customTexture.dispose();
          customTexture = null;
        }
        earthMat.map = procedural.albedo;
        earthMat.emissiveMap = procedural.night;
        earthMat.emissiveIntensity = 0.7;
        cloudsMesh.visible = true;
        earthMat.needsUpdate = true;
        return;
      }
      textureLoader.load(url, (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        if (customTexture) customTexture.dispose();
        customTexture = tex;
        earthMat.map = tex;
        earthMat.emissiveMap = null;
        earthMat.emissiveIntensity = 0;
        cloudsMesh.visible = false;
        earthMat.needsUpdate = true;
      });
    };
    texLoaderRef.current = applyCustomPhoto;
    if (earthPhotoUrl) applyCustomPhoto(earthPhotoUrl);

    const onResize = () => {
      const w = Math.max(window.innerWidth, 320);
      const h = Math.max(window.innerHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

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
      const rotRate = 0.08 + speedRef.current * 0.35;
      earthMesh.rotation.y += dt * rotRate;
      cloudsMesh.rotation.y += dt * rotRate * 1.24;
      stars.rotation.y += dt * 0.012;
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      texLoaderRef.current = null;
      earthGeo.dispose();
      earthMat.dispose();
      cloudsGeo.dispose();
      cloudsMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      procedural.albedo.dispose();
      procedural.clouds.dispose();
      procedural.night.dispose();
      if (customTexture) customTexture.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-300"
      style={{ opacity }}
      aria-hidden="true"
    />
  );
}

export function EarthBackground({ settings, paused = false }: EarthBackgroundProps) {
  if (settings.mode === 'obsidian' || paused) return null;

  if (settings.mode === 'earth') {
    return (
      <>
        <div
          className="fixed inset-0 pointer-events-none z-0 bg-[radial-gradient(ellipse_at_75%_40%,rgba(14,50,96,0.34),rgba(10,10,11,0.95)_68%)]"
          aria-hidden="true"
        />
        <EarthGlobeCanvas
          earthSpeed={settings.earthSpeed}
          opacity={settings.opacity}
          earthPhotoUrl={settings.earthPhotoUrl}
        />
      </>
    );
  }

  if (settings.mode === 'aurora') {
    return (
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{ opacity: settings.opacity }}
        aria-hidden="true"
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_22%,rgba(37,99,235,0.22),transparent_44%),radial-gradient(circle_at_82%_18%,rgba(16,185,129,0.16),transparent_40%),radial-gradient(circle_at_55%_82%,rgba(99,102,241,0.16),transparent_45%)]" />
      </div>
    );
  }

  if (settings.mode === 'grid') {
    return (
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          opacity: settings.opacity * 0.5,
          backgroundImage:
            'linear-gradient(to right, rgba(63,63,70,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(63,63,70,0.35) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
        aria-hidden="true"
      />
    );
  }

  // Custom photo background mode (optional spinning globe texture using the photo)
  return (
    <>
      {settings.customPhotoUrl ? (
        settings.photoRotateGlobe ? (
          <EarthGlobeCanvas
            earthSpeed={settings.earthSpeed}
            opacity={settings.opacity}
            earthPhotoUrl={settings.customPhotoUrl}
          />
        ) : (
          <div
            className="fixed inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat"
            style={{
              opacity: settings.opacity * 0.55,
              backgroundImage: `url("${settings.customPhotoUrl}")`,
            }}
            aria-hidden="true"
          />
        )
      ) : (
        <EarthGlobeCanvas
          earthSpeed={settings.earthSpeed}
          opacity={settings.opacity}
          earthPhotoUrl={null}
        />
      )}
      <div
        className="fixed inset-0 pointer-events-none z-0 bg-gradient-to-b from-[#0A0A0B]/70 via-[#0A0A0B]/60 to-[#0A0A0B]/88"
        aria-hidden="true"
      />
    </>
  );
}
