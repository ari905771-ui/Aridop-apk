import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js';
import JSZip from 'jszip';

export type SupportedModelFormat =
  | 'GLB'
  | 'GLTF'
  | 'FBX'
  | 'XPS'
  | 'OBJ'
  | 'STL'
  | 'PLY'
  | 'DAE'
  | 'IMG';

export const MAX_3D_FILE_BYTES = 500 * 1024 * 1024; // 500 MB per file
export const MAX_3D_FILE_LABEL = '500 MB';

export interface LoadedCustomModel {
  group: THREE.Group;
  format: SupportedModelFormat;
  label: string;
  fileName: string;
  sizeBytes: number;
  meshCount: number;
  hasTextures: boolean;
}

export const ACCEPTED_MODEL_EXTENSIONS =
  '.zip,.glb,.gltf,.fbx,.xps,.mesh,.ascii,.obj,.mtl,.stl,.ply,.dae,.png,.jpg,.jpeg,.webp,.tga,.bmp,.dds';

function getBasename(rawPath: string): string {
  const clean = rawPath.replace(/\\/g, '/').split('/').pop() ?? rawPath;
  return clean.toLowerCase();
}

function getFileExtension(name: string): string {
  const lower = name.trim().toLowerCase();
  if (lower.endsWith('.mesh.ascii') || lower.endsWith('.mesh.ascii.txt')) return 'mesh.ascii';
  if (lower.endsWith('.xps.txt')) return 'xps';
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot + 1) : '';
}

function formatSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Parses a numeric token safely, supporting European comma decimal separators.
 */
function parseNum(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function createBlobMap(files: File[]): {
  map: Map<string, string>;
  urls: string[];
  cleanup: () => void;
} {
  const map = new Map<string, string>();
  const urls: string[] = [];
  for (const f of files) {
    const url = URL.createObjectURL(f);
    urls.push(url);
    map.set(getBasename(f.name), url);
    map.set(f.name.toLowerCase(), url);
  }
  return {
    map,
    urls,
    cleanup: () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    },
  };
}

function createManagerWithLocalAssets(blobMap: Map<string, string>): THREE.LoadingManager {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url || url.startsWith('blob:') || url.startsWith('data:')) return url;
    let decoded = url;
    try {
      decoded = decodeURIComponent(url.split('?')[0]);
    } catch {
      decoded = url.split('?')[0];
    }
    const base = getBasename(decoded);
    if (blobMap.has(base)) return blobMap.get(base)!;
    const stem = base.replace(/\.[^.]+$/, '');
    for (const [key, blobUrl] of blobMap.entries()) {
      if (key.replace(/\.[^.]+$/, '') === stem) {
        return blobUrl;
      }
    }
    // Keep external/missing texture references from hanging or throwing CORS errors
    return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  });
  return manager;
}

async function loadTextureFromMap(
  rawName: string,
  blobMap: Map<string, string>,
  maxAniso: number
): Promise<THREE.Texture | null> {
  if (!rawName) return null;
  const base = getBasename(rawName);
  let url = blobMap.get(base);
  let matchedName = base;
  if (!url) {
    const stem = base.replace(/\.[^.]+$/, '');
    for (const [k, v] of blobMap.entries()) {
      if (k.replace(/\.[^.]+$/, '') === stem && /\.(png|jpe?g|webp|tga|bmp|dds)$/i.test(k)) {
        url = v;
        matchedName = k;
        break;
      }
    }
  }
  if (!url) return null;

  try {
    const isTga = matchedName.endsWith('.tga');
    const isDds = matchedName.endsWith('.dds');
    const loader = isTga
      ? new TGALoader()
      : isDds
      ? new DDSLoader()
      : new THREE.TextureLoader();
    const tex = await loader.loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

function isFiniteVec3(x: number, y: number, z: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(z) &&
    Math.abs(x) < 1e6 &&
    Math.abs(y) < 1e6 &&
    Math.abs(z) < 1e6
  );
}

function hasUsableNormals(normals: Float32Array): boolean {
  let validCount = 0;
  const check = Math.min(normals.length, 300);
  for (let i = 0; i < check; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (Number.isFinite(len) && len > 0.1) validCount++;
  }
  return validCount > Math.max(1, check / 12);
}

/**
 * Only apply vertex colors when they are meaningfully varied AND not all pitch black,
 * so models with zeroed exporter vertex colors never turn invisible against dark arenas.
 */
function shouldUseVertexColors(
  colors: Float32Array,
  vertexCount: number,
  hasNonWhiteColor: boolean,
  hasTex: boolean
): boolean {
  if (hasTex || !hasNonWhiteColor || vertexCount <= 0) return false;
  let lumSum = 0;
  const sample = Math.min(vertexCount, 200);
  const step = Math.max(1, Math.floor(vertexCount / sample));
  let counted = 0;
  for (let i = 0; i < vertexCount; i += step) {
    const r = colors[i * 3];
    const g = colors[i * 3 + 1];
    const b = colors[i * 3 + 2];
    lumSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    counted++;
  }
  const avgLum = counted > 0 ? lumSum / counted : 0;
  return avgLum > 0.06;
}

function buildMeshFromBuffers(
  meshName: string,
  positions: Float32Array,
  normals: Float32Array,
  colors: Float32Array,
  uvs: Float32Array,
  indices: Uint32Array,
  vertexCount: number,
  faceCount: number,
  hasNonWhiteColor: boolean,
  loadedTex: THREE.Texture | null
): THREE.Mesh | null {
  if (vertexCount <= 0) return null;

  for (let i = 0; i < positions.length; i++) {
    if (!Number.isFinite(positions[i]) || Math.abs(positions[i]) > 1e6) {
      positions[i] = 0;
    }
  }
  for (let i = 0; i < uvs.length; i++) {
    if (!Number.isFinite(uvs[i]) || Math.abs(uvs[i]) > 1e5) {
      uvs[i] = 0;
    }
  }

  // Filter out-of-range face indices safely
  let validIndices: Uint32Array | null = null;
  if (faceCount > 0 && indices.length >= 3) {
    const kept: number[] = [];
    for (let f = 0; f < indices.length - 2; f += 3) {
      const a = indices[f];
      const b = indices[f + 1];
      const c = indices[f + 2];
      if (a < vertexCount && b < vertexCount && c < vertexCount && (a !== b || b !== c)) {
        kept.push(a, b, c);
      }
    }
    if (kept.length >= 3) {
      validIndices = new Uint32Array(kept);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  if (validIndices) {
    geometry.setIndex(new THREE.BufferAttribute(validIndices, 1));
  }

  if (!hasUsableNormals(normals)) {
    geometry.computeVertexNormals();
  }

  const useVertexColors = shouldUseVertexColors(
    colors,
    vertexCount,
    hasNonWhiteColor,
    Boolean(loadedTex)
  );
  if (useVertexColors) {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    color: loadedTex ? 0xffffff : useVertexColors ? 0xffffff : 0xd4d4d8,
    map: loadedTex ?? undefined,
    vertexColors: useVertexColors,
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  material.userData.isPrimary = !loadedTex;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = meshName;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Low-allocation line cursor for huge XPS ASCII files (up to 500 MB).
 */
class TextLineCursor {
  private text: string;
  private len: number;
  private pos = 0;

  constructor(text: string) {
    this.text = text;
    this.len = text.length;
  }

  next(): string {
    while (this.pos < this.len) {
      let end = this.text.indexOf('\n', this.pos);
      if (end === -1) end = this.len;
      const raw = this.text.slice(this.pos, end).trim();
      this.pos = end + 1;
      if (raw.length > 0 && !raw.startsWith('#')) {
        return raw;
      }
    }
    return '';
  }

  nextInt(): number {
    const s = this.next();
    if (!s) return 0;
    const token = s.split(/\s+/)[0];
    const parsed = parseInt(token, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
}

/**
 * Parses XNALara / XPS ASCII (.mesh.ascii / .ascii) format into a THREE.Group.
 */
async function parseXpsAscii(
  text: string,
  blobMap: Map<string, string>,
  maxAniso: number
): Promise<{ group: THREE.Group; meshCount: number; hasTextures: boolean }> {
  const cursor = new TextLineCursor(text);
  const group = new THREE.Group();
  let meshCount = 0;
  let hasTextures = false;

  const boneCount = cursor.nextInt();
  if (boneCount < 0 || boneCount > 50000) {
    throw new Error('Struktur tulang XPS ASCII tidak valid.');
  }
  for (let b = 0; b < boneCount; b++) {
    cursor.next(); // bone name
    cursor.next(); // parent index
    cursor.next(); // x y z coords
  }

  const totalMeshes = cursor.nextInt();
  if (totalMeshes <= 0 || totalMeshes > 10000) {
    throw new Error('Jumlah mesh di file XPS ASCII tidak ditemukan atau tidak valid.');
  }

  for (let m = 0; m < totalMeshes; m++) {
    const meshName = cursor.next() || `XPS_Mesh_${m + 1}`;
    const uvLayerCount = Math.max(0, Math.min(16, cursor.nextInt()));
    const textureCount = Math.max(0, Math.min(64, cursor.nextInt()));

    let primaryTexName = '';
    for (let t = 0; t < textureCount; t++) {
      const texFile = cursor.next();
      cursor.next(); // uv layer index
      if (t === 0 && texFile) primaryTexName = texFile;
    }

    const vertexCount = cursor.nextInt();
    if (vertexCount < 0 || vertexCount > 10_000_000) {
      if (meshCount > 0) break;
      throw new Error(`Jumlah vertex tidak valid pada mesh "${meshName}".`);
    }
    if (vertexCount === 0) {
      const skipFaces = Math.max(0, cursor.nextInt());
      for (let f = 0; f < skipFaces; f++) cursor.next();
      continue;
    }

    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    let hasNonWhiteColor = false;

    for (let v = 0; v < vertexCount; v++) {
      const p = cursor.next().split(/\s+/);
      positions[v * 3] = parseNum(p[0], 0);
      positions[v * 3 + 1] = parseNum(p[1], 0);
      positions[v * 3 + 2] = parseNum(p[2], 0);

      const n = cursor.next().split(/\s+/);
      normals[v * 3] = parseNum(n[0], 0);
      normals[v * 3 + 1] = parseNum(n[1], 1);
      normals[v * 3 + 2] = parseNum(n[2], 0);

      const c = cursor.next().split(/\s+/);
      const r = THREE.MathUtils.clamp(parseNum(c[0], 255) / 255, 0, 1);
      const g = THREE.MathUtils.clamp(parseNum(c[1], 255) / 255, 0, 1);
      const b = THREE.MathUtils.clamp(parseNum(c[2], 255) / 255, 0, 1);
      if (r < 0.96 || g < 0.96 || b < 0.96) hasNonWhiteColor = true;
      colors[v * 3] = r;
      colors[v * 3 + 1] = g;
      colors[v * 3 + 2] = b;

      for (let u = 0; u < uvLayerCount; u++) {
        const uv = cursor.next().split(/\s+/);
        if (u === 0) {
          uvs[v * 2] = parseNum(uv[0], 0);
          uvs[v * 2 + 1] = 1 - parseNum(uv[1], 0);
        }
      }

      if (boneCount > 0) {
        cursor.next(); // bone indices
        cursor.next(); // bone weights
      }
    }

    const faceCount = Math.max(0, cursor.nextInt());
    const indices = new Uint32Array(faceCount * 3);
    for (let f = 0; f < faceCount; f++) {
      const tri = cursor.next().split(/\s+/);
      indices[f * 3] = Math.max(0, parseInt(tri[0], 10) || 0);
      indices[f * 3 + 1] = Math.max(0, parseInt(tri[1], 10) || 0);
      indices[f * 3 + 2] = Math.max(0, parseInt(tri[2], 10) || 0);
    }

    const loadedTex = await loadTextureFromMap(primaryTexName, blobMap, maxAniso);
    if (loadedTex) hasTextures = true;

    const mesh = buildMeshFromBuffers(
      meshName,
      positions,
      normals,
      colors,
      uvs,
      indices,
      vertexCount,
      faceCount,
      hasNonWhiteColor,
      loadedTex
    );
    if (mesh) {
      group.add(mesh);
      meshCount++;
    }
  }

  if (meshCount === 0) {
    throw new Error('Tidak ada mesh yang dapat dirender dari file XPS ASCII.');
  }

  return { group, meshCount, hasTextures };
}

/**
 * Helper reader for XNA / XPS binary files (little-endian + 7-bit LEB128 string length).
 */
class BinaryReader {
  view: DataView;
  bytes: Uint8Array;
  private decoder = new TextDecoder('utf-8');
  offset = 0;

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  uint8(): number {
    if (this.offset + 1 > this.bytes.length) throw new Error('EOF');
    return this.view.getUint8(this.offset++);
  }

  uint16(): number {
    if (this.offset + 2 > this.bytes.length) throw new Error('EOF');
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  uint32(): number {
    if (this.offset + 4 > this.bytes.length) throw new Error('EOF');
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  int32(): number {
    if (this.offset + 4 > this.bytes.length) throw new Error('EOF');
    const v = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return v;
  }

  float32(): number {
    if (this.offset + 4 > this.bytes.length) throw new Error('EOF');
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  peekUint32(atOffset: number): number {
    if (atOffset < 0 || atOffset + 4 > this.bytes.length) return -1;
    return this.view.getUint32(atOffset, true);
  }

  peekInt32(atOffset: number): number {
    if (atOffset < 0 || atOffset + 4 > this.bytes.length) return -999999;
    return this.view.getInt32(atOffset, true);
  }

  peekFloat32(atOffset: number): number {
    if (atOffset < 0 || atOffset + 4 > this.bytes.length) return NaN;
    return this.view.getFloat32(atOffset, true);
  }

  peekXnaString(atOffset: number): { value: string; nextOffset: number } | null {
    let pos = atOffset;
    let length = 0;
    let shift = 0;
    while (shift < 28) {
      if (pos >= this.bytes.length) return null;
      const b = this.bytes[pos++];
      length |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    if (length < 0 || length > 256 || pos + length > this.bytes.length) return null;
    const slice = this.bytes.subarray(pos, pos + length);
    for (let i = 0; i < slice.length; i++) {
      if (slice[i] === 0) return null;
    }
    const str = this.decoder.decode(slice);
    return { value: str, nextOffset: pos + length };
  }

  xnaString(): string {
    let length = 0;
    let shift = 0;
    while (shift < 35) {
      const b = this.uint8();
      length |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    if (length < 0 || length > 100_000 || this.offset + length > this.bytes.length) {
      throw new Error('Panjang string XPS tidak valid.');
    }
    const slice = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return this.decoder.decode(slice);
  }
}

function isPrintableName(s: string): boolean {
  if (s.length === 0 || s.length > 256) return false;
  let bad = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 32 || code === 127) bad++;
  }
  return bad === 0;
}

/**
 * Strictly validates that an offset is the true start of the XPS bones section by walking
 * ALL bones and confirming a valid mesh header (totalMeshes, meshName, uvLayers, textureCount)
 * sits immediately after the bones table.
 */
function looksLikeBonesSection(reader: BinaryReader, offset: number): number | null {
  if (offset < 0 || offset + 8 > reader.bytes.length) return null;
  const boneCount = reader.peekUint32(offset);
  if (boneCount < 0 || boneCount > 10000) return null;

  let p = offset + 4;
  for (let i = 0; i < boneCount; i++) {
    const bName = reader.peekXnaString(p);
    if (!bName || !isPrintableName(bName.value)) return null;
    p = bName.nextOffset;
    if (p + 16 > reader.bytes.length) return null;
    const parent = reader.peekInt32(p);
    if (parent < -1 || parent >= boneCount) return null;
    const x = reader.peekFloat32(p + 4);
    const y = reader.peekFloat32(p + 8);
    const z = reader.peekFloat32(p + 12);
    if (!isFiniteVec3(x, y, z) || Math.abs(x) > 100000 || Math.abs(y) > 100000 || Math.abs(z) > 100000) {
      return null;
    }
    p += 16;
  }

  // Confirm mesh table header sits cleanly right after bones table
  if (p + 12 > reader.bytes.length) return null;
  const totalMeshes = reader.peekUint32(p);
  if (totalMeshes <= 0 || totalMeshes > 5000) return null;
  const firstMeshName = reader.peekXnaString(p + 4);
  if (!firstMeshName || !isPrintableName(firstMeshName.value)) return null;
  const uvLayers = reader.peekUint32(firstMeshName.nextOffset);
  const texCount = reader.peekUint32(firstMeshName.nextOffset + 4);
  if (uvLayers < 0 || uvLayers > 16) return null;
  if (texCount < 0 || texCount > 64) return null;

  return boneCount;
}

interface XpsVertexLayout {
  tangentPerUv: boolean;
  singleTangent: boolean;
  tangentInterleaved: boolean;
  weightsMode: 'none' | 'fixed4' | 'variable';
  tangentBeforeWeights: boolean;
}

function getFixedStride(uvLayers: number, layout: XpsVertexLayout): number {
  let stride = 12 + 12 + 4 + uvLayers * 8; // pos + normal + rgba + uv[]
  if (layout.tangentPerUv) stride += uvLayers * 16;
  else if (layout.singleTangent) stride += 16;
  if (layout.weightsMode === 'fixed4') stride += 4 * 2 + 4 * 4; // uint16[4] + float32[4]
  return stride;
}

/**
 * Scores a candidate fixed vertex layout (higher is better, -1 means invalid/out of bounds).
 */
function scoreFixedLayout(
  reader: BinaryReader,
  vertsStart: number,
  vertexCount: number,
  uvLayers: number,
  layout: XpsVertexLayout
): number {
  const stride = getFixedStride(uvLayers, layout);
  const facesOffset = vertsStart + vertexCount * stride;
  if (facesOffset + 4 > reader.bytes.length) return -1;

  const faceCount = reader.peekUint32(facesOffset);
  if (faceCount < 0 || faceCount > 10_000_000) return -1;
  const facesBytes = faceCount * 12;
  if (facesOffset + 4 + facesBytes > reader.bytes.length) return -1;

  // Validate sample vertex positions
  const sampleVerts = Math.min(vertexCount, 12);
  let validVerts = 0;
  for (let v = 0; v < sampleVerts; v++) {
    const vp = vertsStart + v * stride;
    const x = reader.peekFloat32(vp);
    const y = reader.peekFloat32(vp + 4);
    const z = reader.peekFloat32(vp + 8);
    if (!isFiniteVec3(x, y, z)) return -1;
    // Also check normal vector looks unit-length-ish
    const nx = reader.peekFloat32(vp + 12);
    const ny = reader.peekFloat32(vp + 16);
    const nz = reader.peekFloat32(vp + 20);
    const nLen = Math.hypot(nx, ny, nz);
    if (Number.isFinite(nLen) && nLen >= 0.3 && nLen <= 2.2) validVerts++;
  }

  // Validate sample face indices are all < vertexCount
  const sampleFaces = Math.min(faceCount, 24);
  for (let f = 0; f < sampleFaces; f++) {
    const fp = facesOffset + 4 + f * 12;
    const a = reader.peekUint32(fp);
    const b = reader.peekUint32(fp + 4);
    const c = reader.peekUint32(fp + 8);
    if (a >= vertexCount || b >= vertexCount || c >= vertexCount) return -1;
  }

  let score = 10 + validVerts * 2;
  const afterFaces = facesOffset + 4 + facesBytes;

  if (afterFaces === reader.bytes.length) {
    // Exact EOF match — virtually certain!
    score += 100;
  } else if (afterFaces + 12 <= reader.bytes.length) {
    const nextName = reader.peekXnaString(afterFaces);
    if (nextName && isPrintableName(nextName.value)) {
      const nextUv = reader.peekUint32(nextName.nextOffset);
      const nextTex = reader.peekUint32(nextName.nextOffset + 4);
      if (nextUv >= 0 && nextUv <= 16 && nextTex >= 0 && nextTex <= 64) {
        score += 80;
      } else {
        score -= 20;
      }
    } else {
      score -= 40;
    }
  }
  return score;
}

/**
 * Detects variable bone weights mode (XPS 3.x variable weights).
 */
function tryDetectVariableWeightsLayout(
  reader: BinaryReader,
  vertsStart: number,
  vertexCount: number,
  uvLayers: number,
  tangentPerUv: boolean,
  singleTangent: boolean
): { valid: boolean; facesOffset: number; score: number } {
  let p = vertsStart;
  const tanBytes = tangentPerUv ? uvLayers * 16 : singleTangent ? 16 : 0;
  const baseBytes = 12 + 12 + 4 + uvLayers * 8 + tanBytes;

  for (let v = 0; v < vertexCount; v++) {
    if (p + baseBytes + 2 > reader.bytes.length) {
      return { valid: false, facesOffset: -1, score: -1 };
    }
    if (v < 8) {
      const x = reader.peekFloat32(p);
      const y = reader.peekFloat32(p + 4);
      const z = reader.peekFloat32(p + 8);
      if (!isFiniteVec3(x, y, z)) return { valid: false, facesOffset: -1, score: -1 };
    }
    p += baseBytes;
    const wCount = reader.view.getUint16(p, true);
    p += 2;
    if (wCount > 32) return { valid: false, facesOffset: -1, score: -1 };
    p += wCount * (2 + 4);
    if (p > reader.bytes.length) return { valid: false, facesOffset: -1, score: -1 };
  }

  if (p + 4 > reader.bytes.length) return { valid: false, facesOffset: -1, score: -1 };
  const faceCount = reader.peekUint32(p);
  if (faceCount < 0 || faceCount > 10_000_000) return { valid: false, facesOffset: -1, score: -1 };
  const facesBytes = faceCount * 12;
  if (p + 4 + facesBytes > reader.bytes.length) return { valid: false, facesOffset: -1, score: -1 };

  const sampleFaces = Math.min(faceCount, 16);
  for (let f = 0; f < sampleFaces; f++) {
    const fp = p + 4 + f * 12;
    if (
      reader.peekUint32(fp) >= vertexCount ||
      reader.peekUint32(fp + 4) >= vertexCount ||
      reader.peekUint32(fp + 8) >= vertexCount
    ) {
      return { valid: false, facesOffset: -1, score: -1 };
    }
  }

  let score = 20;
  const afterFaces = p + 4 + facesBytes;
  if (afterFaces === reader.bytes.length) {
    score += 100;
  } else if (afterFaces + 12 <= reader.bytes.length) {
    const nextName = reader.peekXnaString(afterFaces);
    if (nextName && isPrintableName(nextName.value)) {
      const nextUv = reader.peekUint32(nextName.nextOffset);
      const nextTex = reader.peekUint32(nextName.nextOffset + 4);
      if (nextUv >= 0 && nextUv <= 16 && nextTex >= 0 && nextTex <= 64) {
        score += 80;
      }
    }
  }
  return { valid: true, facesOffset: p, score };
}

/**
 * Parses XNALara / XPS binary (.xps / .mesh) format (v1, v2, v2.12+, v3.x) into a THREE.Group.
 */
async function parseXpsBinary(
  buffer: ArrayBuffer,
  blobMap: Map<string, string>,
  maxAniso: number
): Promise<{ group: THREE.Group; meshCount: number; hasTextures: boolean }> {
  const reader = new BinaryReader(buffer);
  if (buffer.byteLength < 16) {
    throw new Error('Ukuran file XPS terlalu kecil atau kosong.');
  }

  let versionMajor = 0;
  let versionMinor = 0;
  let boneCount = -1;
  let bonesOffset = 0;

  const firstUint = reader.uint32();
  if (firstUint === 323232) {
    versionMajor = reader.uint16();
    versionMinor = reader.uint16();
    try {
      reader.xnaString(); // "XNAaraL"
    } catch {
      // Continue scanning
    }
    const settingsLen = reader.remaining >= 4 ? reader.uint32() : 0;
    const afterSettingsLen = reader.offset;

    const candidateStarts: number[] = [];
    try {
      reader.xnaString(); // machineName
      reader.xnaString(); // userName
      reader.xnaString(); // filesString
      const afterFiles = reader.offset;
      candidateStarts.push(
        afterFiles,
        afterFiles + settingsLen * 4,
        afterFiles + settingsLen,
        afterSettingsLen + settingsLen * 4,
        afterSettingsLen + settingsLen
      );
    } catch {
      candidateStarts.push(afterSettingsLen + settingsLen * 4, afterSettingsLen + settingsLen);
    }

    for (const start of candidateStarts) {
      const detected = looksLikeBonesSection(reader, start);
      if (detected !== null) {
        bonesOffset = start;
        boneCount = detected;
        break;
      }
    }

    if (boneCount === -1) {
      const scanStart = Math.max(afterSettingsLen, 16);
      const scanEnd = Math.min(
        reader.bytes.length - 16,
        Math.max(afterSettingsLen + settingsLen * 4 + 8192, afterSettingsLen + 262144)
      );
      for (let off = scanStart; off < scanEnd; off++) {
        const detected = looksLikeBonesSection(reader, off);
        if (detected !== null) {
          bonesOffset = off;
          boneCount = detected;
          break;
        }
      }
    }
  } else {
    const detected = looksLikeBonesSection(reader, 0);
    if (detected !== null) {
      bonesOffset = 0;
      boneCount = detected;
    }
  }

  if (boneCount < 0 || boneCount > 20000) {
    throw new Error(
      `Header XPS biner tidak dikenali (magic: ${firstUint}, v${versionMajor}.${versionMinor}). Pastikan file adalah XPS standar (.xps/.mesh) atau .mesh.ascii.`
    );
  }

  reader.offset = bonesOffset + 4;
  for (let b = 0; b < boneCount; b++) {
    reader.xnaString();
    reader.int32();
    reader.float32();
    reader.float32();
    reader.float32();
  }

  const totalMeshes = reader.uint32();
  if (totalMeshes <= 0 || totalMeshes > 10000) {
    throw new Error('Daftar mesh XPS biner tidak valid atau kosong.');
  }

  const hasWeights = boneCount > 0;
  const preferTangents = versionMajor >= 3 || (versionMajor === 2 && versionMinor >= 12);
  let detectedLayout: XpsVertexLayout | null = null;

  const group = new THREE.Group();
  let meshCount = 0;
  let hasTextures = false;

  for (let m = 0; m < totalMeshes; m++) {
    if (reader.remaining < 12) break;
    try {
      const meshName = reader.xnaString() || `XPS_Mesh_${m + 1}`;
      const uvLayerCount = Math.max(0, reader.uint32());
      const textureCount = reader.uint32();
      if (uvLayerCount > 16 || textureCount > 128) {
        if (meshCount > 0) break;
        throw new Error(`Header UV/tekstur tidak valid pada mesh "${meshName}".`);
      }

      let primaryTexName = '';
      for (let t = 0; t < textureCount; t++) {
        const texFile = reader.xnaString();
        reader.uint32(); // uv layer index
        if (t === 0 && texFile) primaryTexName = texFile;
      }

      const vertexCount = reader.uint32();
      if (vertexCount < 0 || vertexCount > 10_000_000) {
        if (meshCount > 0) break;
        throw new Error(`Jumlah vertex tidak valid pada mesh "${meshName}".`);
      }
      if (vertexCount === 0) {
        const skipFaces = reader.uint32();
        reader.offset += skipFaces * 12;
        continue;
      }

      const vertsStart = reader.offset;

      const fixedCandidates: XpsVertexLayout[] = [];
      const weightModes: Array<'fixed4' | 'none'> = hasWeights ? ['fixed4', 'none'] : ['none'];
      const tangentOrder = preferTangents
        ? [
            { tangentPerUv: true, singleTangent: false, tangentInterleaved: true },
            { tangentPerUv: false, singleTangent: false, tangentInterleaved: false },
            { tangentPerUv: false, singleTangent: true, tangentInterleaved: false },
          ]
        : [
            { tangentPerUv: false, singleTangent: false, tangentInterleaved: false },
            { tangentPerUv: true, singleTangent: false, tangentInterleaved: true },
            { tangentPerUv: false, singleTangent: true, tangentInterleaved: false },
          ];

      for (const wm of weightModes) {
        for (const t of tangentOrder) {
          fixedCandidates.push({
            ...t,
            weightsMode: wm,
            tangentBeforeWeights: true,
          });
        }
        if (wm === 'fixed4') {
          fixedCandidates.push({
            tangentPerUv: true,
            singleTangent: false,
            tangentInterleaved: false,
            weightsMode: wm,
            tangentBeforeWeights: false,
          });
        }
      }

      let activeLayout: XpsVertexLayout | null = null;
      let variableFacesOffset = -1;
      let bestScore = -1;

      // Fast-path: check previously detected layout first
      if (detectedLayout) {
        if (detectedLayout.weightsMode === 'variable') {
          const res = tryDetectVariableWeightsLayout(
            reader,
            vertsStart,
            vertexCount,
            uvLayerCount,
            detectedLayout.tangentPerUv,
            detectedLayout.singleTangent
          );
          if (res.valid && res.score >= 40) {
            activeLayout = detectedLayout;
            variableFacesOffset = res.facesOffset;
            bestScore = res.score;
          }
        } else {
          const s = scoreFixedLayout(reader, vertsStart, vertexCount, uvLayerCount, detectedLayout);
          if (s >= 40) {
            activeLayout = detectedLayout;
            bestScore = s;
          }
        }
      }

      // Full scored search across fixed layouts
      if (!activeLayout) {
        for (const cand of fixedCandidates) {
          const s = scoreFixedLayout(reader, vertsStart, vertexCount, uvLayerCount, cand);
          if (s > bestScore) {
            bestScore = s;
            activeLayout = cand;
            variableFacesOffset = -1;
          }
        }
      }

      // Check variable bone weights (XPS 3.x) if fixed layouts didn't strongly match
      if (hasWeights && bestScore < 60) {
        for (const [tanPerUv, singleTan] of [
          [true, false],
          [false, false],
          [false, true],
        ] as const) {
          const res = tryDetectVariableWeightsLayout(
            reader,
            vertsStart,
            vertexCount,
            uvLayerCount,
            tanPerUv,
            singleTan
          );
          if (res.valid && res.score > bestScore) {
            bestScore = res.score;
            activeLayout = {
              tangentPerUv: tanPerUv,
              singleTangent: singleTan,
              tangentInterleaved: true,
              weightsMode: 'variable',
              tangentBeforeWeights: true,
            };
            variableFacesOffset = res.facesOffset;
          }
        }
      }

      if (!activeLayout || bestScore < 0) {
        if (meshCount > 0) break;
        throw new Error(`Format vertex XPS tidak cocok pada mesh "${meshName}".`);
      }
      detectedLayout = activeLayout;

      const positions = new Float32Array(vertexCount * 3);
      const normals = new Float32Array(vertexCount * 3);
      const colors = new Float32Array(vertexCount * 3);
      const uvs = new Float32Array(vertexCount * 2);
      let hasNonWhiteColor = false;

      reader.offset = vertsStart;
      for (let v = 0; v < vertexCount; v++) {
        positions[v * 3] = reader.float32();
        positions[v * 3 + 1] = reader.float32();
        positions[v * 3 + 2] = reader.float32();

        normals[v * 3] = reader.float32();
        normals[v * 3 + 1] = reader.float32();
        normals[v * 3 + 2] = reader.float32();

        const r = reader.uint8() / 255;
        const g = reader.uint8() / 255;
        const b = reader.uint8() / 255;
        reader.uint8(); // alpha
        if (r < 0.96 || g < 0.96 || b < 0.96) hasNonWhiteColor = true;
        colors[v * 3] = r;
        colors[v * 3 + 1] = g;
        colors[v * 3 + 2] = b;

        for (let u = 0; u < uvLayerCount; u++) {
          const uVal = reader.float32();
          const vVal = reader.float32();
          if (u === 0) {
            uvs[v * 2] = uVal;
            uvs[v * 2 + 1] = 1 - vVal;
          }
          if (
            activeLayout.tangentPerUv &&
            activeLayout.tangentBeforeWeights &&
            activeLayout.tangentInterleaved
          ) {
            reader.offset += 16;
          }
        }

        if (
          activeLayout.tangentPerUv &&
          activeLayout.tangentBeforeWeights &&
          !activeLayout.tangentInterleaved
        ) {
          reader.offset += uvLayerCount * 16;
        }

        if (activeLayout.singleTangent && activeLayout.tangentBeforeWeights) {
          reader.offset += 16;
        }

        if (activeLayout.weightsMode === 'fixed4') {
          reader.offset += 4 * 2 + 4 * 4;
        } else if (activeLayout.weightsMode === 'variable') {
          const wCount = reader.uint16();
          reader.offset += wCount * (2 + 4);
        }

        if (!activeLayout.tangentBeforeWeights) {
          if (activeLayout.tangentPerUv) reader.offset += uvLayerCount * 16;
          else if (activeLayout.singleTangent) reader.offset += 16;
        }
      }

      if (variableFacesOffset >= 0) {
        reader.offset = variableFacesOffset;
      }

      const faceCount = Math.max(0, reader.uint32());
      const safeFaceCount = Math.min(faceCount, Math.floor(reader.remaining / 12));
      const indices = new Uint32Array(safeFaceCount * 3);
      for (let f = 0; f < safeFaceCount; f++) {
        indices[f * 3] = reader.uint32();
        indices[f * 3 + 1] = reader.uint32();
        indices[f * 3 + 2] = reader.uint32();
      }

      const loadedTex = await loadTextureFromMap(primaryTexName, blobMap, maxAniso);
      if (loadedTex) hasTextures = true;

      const mesh = buildMeshFromBuffers(
        meshName,
        positions,
        normals,
        colors,
        uvs,
        indices,
        vertexCount,
        safeFaceCount,
        hasNonWhiteColor,
        loadedTex
      );
      if (mesh) {
        group.add(mesh);
        meshCount++;
      }
    } catch (meshErr) {
      if (meshCount > 0) break;
      throw meshErr;
    }
  }

  if (meshCount === 0) {
    throw new Error('Tidak ada mesh yang dapat dirender dari file XPS biner.');
  }

  return { group, meshCount, hasTextures };
}

/**
 * Normalizes any loaded 3D hierarchy so its visible mesh geometry fits nicely inside the arena
 * (~2.8 units tall/wide, resting cleanly on y = 0) and forces materials to stay visible.
 */
function normalizeToArena(model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const meshBox = new THREE.Box3();
  const tempBox = new THREE.Box3();
  let foundValidMeshBounds = false;

  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;

      if (!child.material) {
        const mat = new THREE.MeshStandardMaterial({
          color: 0xd4d4d8,
          roughness: 0.55,
          metalness: 0.2,
          side: THREE.DoubleSide,
        });
        mat.userData.isPrimary = true;
        child.material = mat;
      } else {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          m.side = THREE.DoubleSide;
          if (m.opacity <= 0.05) {
            m.opacity = 1;
            m.transparent = false;
            m.depthWrite = true;
          }
          if (m.alphaTest > 0.5) {
            m.alphaTest = 0.25;
          }
          if (
            m instanceof THREE.MeshStandardMaterial ||
            m instanceof THREE.MeshPhongMaterial ||
            m instanceof THREE.MeshLambertMaterial
          ) {
            if (!m.map && m.color && m.color.r === 0 && m.color.g === 0 && m.color.b === 0) {
              m.color.setHex(0xd4d4d8);
            }
          }
          m.needsUpdate = true;
        });
      }

      if (child.geometry) {
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        const gb = child.geometry.boundingBox;
        if (
          gb &&
          !gb.isEmpty() &&
          Number.isFinite(gb.min.x) &&
          Number.isFinite(gb.max.x) &&
          Number.isFinite(gb.min.y) &&
          Number.isFinite(gb.max.y) &&
          Number.isFinite(gb.min.z) &&
          Number.isFinite(gb.max.z)
        ) {
          tempBox.copy(gb).applyMatrix4(child.matrixWorld);
          const s = new THREE.Vector3();
          tempBox.getSize(s);
          if (Math.max(s.x, s.y, s.z) < 1e6) {
            meshBox.union(tempBox);
            foundValidMeshBounds = true;
          }
        }
      }
    }
  });

  if (foundValidMeshBounds && !meshBox.isEmpty()) {
    const size = new THREE.Vector3();
    meshBox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (Number.isFinite(maxDim) && maxDim > 0.0001) {
      const normalizeScale = THREE.MathUtils.clamp(2.8 / maxDim, 0.00001, 10000);
      model.scale.multiplyScalar(normalizeScale);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3();
      model.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry?.boundingBox) {
          tempBox.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld);
          scaledBox.union(tempBox);
        }
      });
      if (!scaledBox.isEmpty()) {
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        if (
          Number.isFinite(scaledCenter.x) &&
          Number.isFinite(scaledBox.min.y) &&
          Number.isFinite(scaledCenter.z)
        ) {
          model.position.x -= scaledCenter.x;
          model.position.y -= scaledBox.min.y;
          model.position.z -= scaledCenter.z;
        }
      }
    }
  }

  const wrapper = new THREE.Group();
  wrapper.add(model);
  return wrapper;
}

function countMeshes(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((c) => {
    if (c instanceof THREE.Mesh) count++;
  });
  return count;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tga', 'dds']);
const MODEL_EXTENSIONS = new Set([
  'glb',
  'gltf',
  'fbx',
  'xps',
  'mesh',
  'mesh.ascii',
  'ascii',
  'obj',
  'stl',
  'ply',
  'dae',
]);

/**
 * Peeks file magic bytes so files with missing or wrong extensions (common on Android downloads)
 * are still routed to the right parser.
 */
async function sniffExtension(file: File): Promise<string> {
  const byName = getFileExtension(file.name);
  if (
    byName === 'zip' ||
    MODEL_EXTENSIONS.has(byName) ||
    IMAGE_EXTENSIONS.has(byName) ||
    byName === 'mtl'
  ) {
    return byName;
  }

  try {
    const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    if (head.length >= 4) {
      // ZIP (PK\x03\x04)
      if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
        return 'zip';
      }
      // GLB ("glTF")
      if (head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46) {
        return 'glb';
      }
      // XPS binary (magic 323232 LE = 0xA0 0xEE 0x04 0x00)
      const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
      if (view.getUint32(0, true) === 323232) {
        return 'xps';
      }
      // PNG
      if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
        return 'png';
      }
      // JPEG
      if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
        return 'jpg';
      }
      // Text signatures
      const text = new TextDecoder('ascii', { fatal: false }).decode(head);
      if (text.startsWith('Kaydara FBX Binary')) return 'fbx';
      if (text.startsWith('ply\n') || text.startsWith('ply\r')) return 'ply';
      if (text.startsWith('<COLLADA') || text.includes('COLLADA')) return 'dae';
      if (text.startsWith('solid ')) return 'stl';
      if (text.startsWith('{') && text.includes('"asset"')) return 'gltf';
    }
  } catch {
    // Fallback to extension
  }
  return byName;
}

async function expandZipFiles(inputFiles: File[]): Promise<File[]> {
  const expanded: File[] = [];
  for (const file of inputFiles) {
    const ext = await sniffExtension(file);
    if (ext !== 'zip') {
      expanded.push(file);
      continue;
    }

    let zip: JSZip;
    try {
      const zipBuffer = await file.arrayBuffer();
      zip = await JSZip.loadAsync(zipBuffer);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'arsip rusak atau terenkripsi';
      throw new Error(`Gagal membuka arsip ZIP "${file.name}": ${reason}`);
    }

    const entries = Object.values(zip.files);
    for (const entry of entries) {
      if (entry.dir) continue;
      if (entry.name.includes('__MACOSX/') || entry.name.endsWith('.DS_Store')) continue;
      const entryExt = getFileExtension(entry.name);
      if (!MODEL_EXTENSIONS.has(entryExt) && !IMAGE_EXTENSIONS.has(entryExt) && entryExt !== 'mtl') {
        continue;
      }
      try {
        const blob = await entry.async('blob');
        if (blob.size > MAX_3D_FILE_BYTES) continue;
        const baseName = entry.name.replace(/\\/g, '/').split('/').pop() ?? entry.name;
        expanded.push(new File([blob], baseName, { type: blob.type || 'application/octet-stream' }));
      } catch {
        // Skip unreadable entry so remaining models/textures still load
      }
    }
  }
  return expanded;
}

async function buildImagePanelModel(
  file: File,
  maxAniso: number
): Promise<THREE.Group> {
  const url = URL.createObjectURL(file);
  try {
    const ext = await sniffExtension(file);
    const loader =
      ext === 'tga' ? new TGALoader() : ext === 'dds' ? new DDSLoader() : new THREE.TextureLoader();
    const tex = await loader.loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;

    const img = tex.image as { width?: number; height?: number } | undefined;
    const aspect =
      img && img.width && img.height && img.height > 0 ? img.width / img.height : 1;
    const panelH = 2.4;
    const panelW = THREE.MathUtils.clamp(panelH * aspect, 1.0, 4.2);

    const group = new THREE.Group();

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.65,
    });
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(panelW + 0.16, panelH + 0.16, 0.08),
      frameMat
    );
    frameMesh.position.y = panelH / 2 + 0.14;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    group.add(frameMesh);

    const baseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(panelW * 0.65, 1.0), 0.12, 0.55),
      frameMat
    );
    baseMesh.position.y = 0.06;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    const artMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.4,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(panelW, panelH), artMat);
    artMesh.position.set(0, panelH / 2 + 0.14, 0.045);
    group.add(artMesh);

    const artBack = artMesh.clone();
    artBack.position.z = -0.045;
    artBack.rotation.y = Math.PI;
    group.add(artBack);

    return group;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

/**
 * Loads one or more selected files (.zip archives, 3D models, textures, and standalone images)
 * supporting ZIP, GLB, GLTF, FBX, XPS (.xps / .mesh / .mesh.ascii), OBJ, STL, PLY, DAE, and PNG/JPG/TGA/DDS.
 * File limit: 500 MB per file.
 */
export async function loadCustomModelFiles(
  inputFileList: File[],
  maxAnisotropy: number
): Promise<LoadedCustomModel[]> {
  for (const f of inputFileList) {
    if (f.size > MAX_3D_FILE_BYTES) {
      throw new Error(
        `File "${f.name}" (${formatSizeMb(f.size)}) melebihi batas maksimal ${MAX_3D_FILE_LABEL}.`
      );
    }
  }

  const fileList = await expandZipFiles(inputFileList);
  if (fileList.length === 0) {
    throw new Error(
      'Arsip ZIP kosong atau tidak berisi file 3D / gambar yang didukung (.xps, .fbx, .glb, .obj, .dae, .png, dll).'
    );
  }

  const typedFiles = await Promise.all(
    fileList.map(async (f) => ({ file: f, ext: await sniffExtension(f) }))
  );

  const modelFiles = typedFiles.filter((t) => MODEL_EXTENSIONS.has(t.ext));
  const imageFiles = typedFiles.filter((t) => IMAGE_EXTENSIONS.has(t.ext));

  if (modelFiles.length === 0 && imageFiles.length > 0) {
    const imgResults: LoadedCustomModel[] = [];
    for (const { file: imgFile } of imageFiles) {
      const label =
        imgFile.name.replace(/\.(png|jpe?g|webp|bmp|tga|dds)$/i, '').slice(0, 32) || 'Gambar 3D';
      const panelGroup = await buildImagePanelModel(imgFile, maxAnisotropy);
      imgResults.push({
        group: panelGroup,
        format: 'IMG',
        label,
        fileName: imgFile.name,
        sizeBytes: imgFile.size,
        meshCount: countMeshes(panelGroup),
        hasTextures: true,
      });
    }
    return imgResults;
  }

  if (modelFiles.length === 0) {
    throw new Error(
      'Pilih minimal satu file .zip, model 3D (.xps, .mesh.ascii, .fbx, .glb, .gltf, .obj, .stl, .ply, .dae), atau gambar (.png/.jpg).'
    );
  }

  const assets = createBlobMap(fileList);
  const manager = createManagerWithLocalAssets(assets.map);
  const results: LoadedCustomModel[] = [];
  const errors: string[] = [];

  try {
    for (const { file, ext } of modelFiles) {
      const label =
        file.name
          .replace(/\.(mesh\.ascii\.txt|mesh\.ascii|xps\.txt|glb|gltf|fbx|xps|mesh|ascii|obj|stl|ply|dae)$/i, '')
          .slice(0, 32) || 'Model Kustom';
      try {
        if (ext === 'glb' || ext === 'gltf') {
          const buffer = await file.arrayBuffer();
          const loader = new GLTFLoader(manager);
          const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
            loader.parse(
              buffer,
              '',
              (res) => resolve(res),
              (err) => reject(err instanceof Error ? err : new Error('Struktur GLB/GLTF tidak didukung.'))
            );
          });
          const wrapper = normalizeToArena(gltf.scene);
          const mc = countMeshes(wrapper);
          if (mc === 0) throw new Error('File GLB/GLTF tidak berisi mesh.');
          results.push({
            group: wrapper,
            format: ext === 'glb' ? 'GLB' : 'GLTF',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: mc,
            hasTextures: true,
          });
        } else if (ext === 'fbx') {
          const buffer = await file.arrayBuffer();
          const loader = new FBXLoader(manager);
          const fbx = loader.parse(buffer, '');
          let foundTex = false;
          fbx.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((m) => {
                if (
                  m instanceof THREE.MeshPhongMaterial ||
                  m instanceof THREE.MeshStandardMaterial ||
                  m instanceof THREE.MeshLambertMaterial
                ) {
                  if (m.map) {
                    m.map.colorSpace = THREE.SRGBColorSpace;
                    m.map.anisotropy = maxAnisotropy;
                    foundTex = true;
                  } else {
                    m.userData.isPrimary = true;
                  }
                }
              });
            }
          });
          const wrapper = normalizeToArena(fbx);
          const mc = countMeshes(wrapper);
          if (mc === 0) throw new Error('File FBX tidak berisi mesh 3D yang bisa dirender.');
          results.push({
            group: wrapper,
            format: 'FBX',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: mc,
            hasTextures: foundTex,
          });
        } else if (ext === 'dae') {
          const text = await file.text();
          const loader = new ColladaLoader(manager);
          const collada = loader.parse(text, '');
          if (!collada || !collada.scene) {
            throw new Error('File Collada (.dae) tidak valid atau kosong.');
          }
          const wrapper = normalizeToArena(collada.scene);
          const mc = countMeshes(wrapper);
          if (mc === 0) throw new Error('File Collada (.dae) tidak berisi mesh.');
          results.push({
            group: wrapper,
            format: 'DAE',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: mc,
            hasTextures: true,
          });
        } else if (ext === 'mesh.ascii' || ext === 'ascii') {
          const text = await file.text();
          const parsed = await parseXpsAscii(text, assets.map, maxAnisotropy);
          const wrapper = normalizeToArena(parsed.group);
          results.push({
            group: wrapper,
            format: 'XPS',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: parsed.meshCount,
            hasTextures: parsed.hasTextures,
          });
        } else if (ext === 'xps' || ext === 'mesh') {
          const buffer = await file.arrayBuffer();
          const headSlice = new Uint8Array(buffer, 0, Math.min(256, buffer.byteLength));
          let hasNull = false;
          for (let i = 0; i < headSlice.length; i++) {
            if (headSlice[i] === 0) {
              hasNull = true;
              break;
            }
          }
          const sample = !hasNull ? new TextDecoder('utf-8', { fatal: false }).decode(headSlice) : '';
          const looksAscii = !hasNull && /^[\s\d#.,-]+(\r?\n)/.test(sample);
          const parsed = looksAscii
            ? await parseXpsAscii(new TextDecoder('utf-8').decode(buffer), assets.map, maxAnisotropy)
            : await parseXpsBinary(buffer, assets.map, maxAnisotropy);
          const wrapper = normalizeToArena(parsed.group);
          results.push({
            group: wrapper,
            format: 'XPS',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: parsed.meshCount,
            hasTextures: parsed.hasTextures,
          });
        } else if (ext === 'obj') {
          const text = await file.text();
          const objLoader = new OBJLoader(manager);
          const stem = label.toLowerCase();
          const matchingMtl =
            fileList.find(
              (f) => f.name.toLowerCase().endsWith('.mtl') && f.name.toLowerCase().includes(stem)
            ) ?? fileList.find((f) => f.name.toLowerCase().endsWith('.mtl'));
          if (matchingMtl) {
            const mtlText = await matchingMtl.text();
            const mtlLoader = new MTLLoader(manager);
            const materials = mtlLoader.parse(mtlText, '');
            materials.preload();
            objLoader.setMaterials(materials);
          }
          const obj = objLoader.parse(text);
          const wrapper = normalizeToArena(obj);
          const mc = countMeshes(wrapper);
          if (mc === 0) throw new Error('File OBJ tidak berisi mesh.');
          results.push({
            group: wrapper,
            format: 'OBJ',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: mc,
            hasTextures: Boolean(matchingMtl),
          });
        } else if (ext === 'stl') {
          const buffer = await file.arrayBuffer();
          const stlLoader = new STLLoader();
          const geo = stlLoader.parse(buffer);
          geo.computeVertexNormals();
          const mat = new THREE.MeshStandardMaterial({
            color: 0xd4d4d8,
            roughness: 0.48,
            metalness: 0.35,
            side: THREE.DoubleSide,
          });
          mat.userData.isPrimary = true;
          const mesh = new THREE.Mesh(geo, mat);
          const wrapper = normalizeToArena(mesh);
          results.push({
            group: wrapper,
            format: 'STL',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: 1,
            hasTextures: false,
          });
        } else if (ext === 'ply') {
          const buffer = await file.arrayBuffer();
          const plyLoader = new PLYLoader();
          const geo = plyLoader.parse(buffer);
          geo.computeVertexNormals();
          const hasColors = Boolean(geo.attributes.color);
          const mat = new THREE.MeshStandardMaterial({
            color: hasColors ? 0xffffff : 0xd4d4d8,
            vertexColors: hasColors,
            roughness: 0.55,
            metalness: 0.15,
            side: THREE.DoubleSide,
          });
          mat.userData.isPrimary = !hasColors;
          const mesh = new THREE.Mesh(geo, mat);
          const wrapper = normalizeToArena(mesh);
          results.push({
            group: wrapper,
            format: 'PLY',
            label,
            fileName: file.name,
            sizeBytes: file.size,
            meshCount: 1,
            hasTextures: false,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Format tidak dapat dibaca.';
        errors.push(`${file.name}: ${msg}`);
      }
    }
  } finally {
    window.setTimeout(() => assets.cleanup(), 30000);
  }

  if (results.length === 0) {
    throw new Error(
      errors.length > 0
        ? `Gagal merender model: ${errors[0]}`
        : 'Tidak ada model 3D yang berhasil dirender.'
    );
  }

  return results;
}
