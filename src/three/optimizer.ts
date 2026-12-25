import * as THREE from 'three';
import { computeObjectStats } from './geometryHelpers';
import type { BuiltVehicle } from './types';

interface AtlasRect {
  /** Padded outer rect on the atlas canvas */
  padX: number;
  padY: number;
  padW: number;
  padH: number;
  /** Inner usable rect (where UVs map to) */
  x: number;
  y: number;
  w: number;
  h: number;
}

interface MaterialTileInfo {
  rect: AtlasRect;
  isSolid: boolean;
  isPaint: boolean;
  isGlass: boolean;
  isAlphaCutout: boolean;
  aoStrength: number;
  roughness: number;
  metalness: number;
  sourceMat: THREE.MeshStandardMaterial;
  repeatX: number;
  repeatY: number;
}

interface WheelInfo {
  x: number;
  y: number;
  z: number;
  radius: number;
}

const PAD = 4;
const SOLID_INNER = 16;
const MAX_TEX_TILE = 256;

const HEAVY_UTILITY_IDS = new Set([
  'short-school-bus',
  'mini-firetruck',
  'ice-cream-truck',
  'mini-ambulance',
  'mini-tractor',
]);

const _tmpVec = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _faceNormal = new THREE.Vector3();
const _invTarget = new THREE.Matrix4();
const _relMatrix = new THREE.Matrix4();
const _tmpColor = new THREE.Color();
const _emissiveColor = new THREE.Color();

function nextPow2(value: number): number {
  let n = 64;
  while (n < value && n < 2048) {
    n *= 2;
  }
  return n;
}

function getMatTextureSource(
  map: THREE.Texture | null | undefined
): CanvasImageSource | null {
  if (!map || !map.image) {
    return null;
  }
  return map.image as CanvasImageSource;
}

function getSourceSize(img: CanvasImageSource): { w: number; h: number } {
  const anyImg = img as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const w = anyImg.naturalWidth || anyImg.width || 64;
  const h = anyImg.naturalHeight || anyImg.height || 64;
  return { w, h };
}

/**
 * Simple shelf packer that grows atlas size until all tiles fit in a compact power-of-two canvas.
 */
function packTiles(
  sizes: Array<{ key: string; w: number; h: number }>
): { width: number; height: number; rects: Map<string, AtlasRect> } {
  const sorted = [...sizes].sort((a, b) => b.h - a.h || b.w - a.w);
  let totalArea = 0;
  let maxW = 0;
  for (const s of sorted) {
    const pw = s.w + PAD * 2;
    const ph = s.h + PAD * 2;
    totalArea += pw * ph;
    if (pw > maxW) {
      maxW = pw;
    }
  }

  let atlasW = nextPow2(Math.max(maxW, Math.ceil(Math.sqrt(totalArea))));

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const rects = new Map<string, AtlasRect>();
    let curX = 0;
    let curY = 0;
    let shelfH = 0;
    let overflow = false;

    for (const s of sorted) {
      const pw = s.w + PAD * 2;
      const ph = s.h + PAD * 2;
      if (pw > atlasW) {
        overflow = true;
        break;
      }
      if (curX + pw > atlasW) {
        curX = 0;
        curY += shelfH;
        shelfH = 0;
      }
      rects.set(s.key, {
        padX: curX,
        padY: curY,
        padW: pw,
        padH: ph,
        x: curX + PAD,
        y: curY + PAD,
        w: s.w,
        h: s.h,
      });
      curX += pw;
      if (ph > shelfH) {
        shelfH = ph;
      }
    }

    const usedH = curY + shelfH;
    const atlasH = nextPow2(usedH);
    if (!overflow && atlasH <= 2048) {
      return { width: atlasW, height: atlasH, rects };
    }
    atlasW = Math.min(2048, atlasW * 2);
  }

  // Fallback (should never be reached with 16 low-poly car textures)
  const fallbackRects = new Map<string, AtlasRect>();
  return { width: 1024, height: 1024, rects: fallbackRects };
}

/**
 * Extrudes tile edges outward into the 4px padding border so bilinear filtering & mipmaps
 * never bleed neighboring tile colors across seams.
 */
function extrudeTileBorder(
  ctx: CanvasRenderingContext2D,
  rect: AtlasRect
): void {
  const { x, y, w, h } = rect;
  // Top & bottom edge rows
  ctx.drawImage(ctx.canvas, x, y, w, 1, x, y - PAD, w, PAD);
  ctx.drawImage(ctx.canvas, x, y + h - 1, w, 1, x, y + h, w, PAD);
  // Left & right edge columns (including corners from just-extruded top/bottom)
  ctx.drawImage(ctx.canvas, x, y - PAD, 1, h + PAD * 2, x - PAD, y - PAD, PAD, h + PAD * 2);
  ctx.drawImage(ctx.canvas, x + w - 1, y - PAD, 1, h + PAD * 2, x + w, y - PAD, PAD, h + PAD * 2);
}

/**
 * Draws a tile canvas into the atlas with optional pre-tiling (repeatX, repeatY)
 * and material tint multiplication, while preserving alpha for cutout decals.
 */
function drawTextureTileToAtlas(
  ctx: CanvasRenderingContext2D,
  rect: AtlasRect,
  mat: THREE.MeshStandardMaterial
): void {
  const map = mat.map;
  const img = getMatTextureSource(map);
  if (!map || !img) {
    return;
  }

  const { x, y, w, h } = rect;
  const rx = map.repeat ? map.repeat.x : 1;
  const ry = map.repeat ? map.repeat.y : 1;

  // Render onto a small scratch canvas first so alpha/tint/repeat stay isolated inside the tile
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = w;
  tileCanvas.height = h;
  const tctx = tileCanvas.getContext('2d');
  if (!tctx) {
    return;
  }

  tctx.clearRect(0, 0, w, h);

  if (Math.abs(rx - 1) > 0.001 || Math.abs(ry - 1) > 0.001) {
    const srcSize = getSourceSize(img);
    const cellW = Math.max(1, w / rx);
    const cellH = Math.max(1, h / ry);
    const cols = Math.ceil(rx);
    const rows = Math.ceil(ry);
    // Use scratch tile scaled to one repeat unit
    const unitCanvas = document.createElement('canvas');
    unitCanvas.width = Math.max(1, Math.round(srcSize.w));
    unitCanvas.height = Math.max(1, Math.round(srcSize.h));
    const uctx = unitCanvas.getContext('2d');
    if (uctx) {
      uctx.drawImage(img, 0, 0, unitCanvas.width, unitCanvas.height);
      tctx.save();
      tctx.beginPath();
      tctx.rect(0, 0, w, h);
      tctx.clip();
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          tctx.drawImage(unitCanvas, c * cellW, r * cellH, cellW, cellH);
        }
      }
      tctx.restore();
    }
  } else {
    tctx.drawImage(img, 0, 0, w, h);
  }

  // Apply non-white material tint if present (e.g. colored decal)
  const cr = mat.color.r;
  const cg = mat.color.g;
  const cb = mat.color.b;
  if (Math.abs(cr - 1) > 0.01 || Math.abs(cg - 1) > 0.01 || Math.abs(cb - 1) > 0.01) {
    tctx.globalCompositeOperation = 'multiply';
    tctx.fillStyle = `#${mat.color.getHexString()}`;
    tctx.fillRect(0, 0, w, h);
    tctx.globalCompositeOperation = 'source-over';
  }

  ctx.clearRect(rect.padX, rect.padY, rect.padW, rect.padH);
  ctx.drawImage(tileCanvas, x, y, w, h);
  extrudeTileBorder(ctx, rect);
}

/**
 * Returns actual emissive brightness (Three.js defaults emissiveIntensity to 1 even when emissive is #000000).
 */
function getEmissiveLuminance(mat: THREE.MeshStandardMaterial): number {
  if (!mat.emissive || mat.emissiveIntensity <= 0.01) {
    return 0;
  }
  const lum =
    mat.emissive.r * 0.2126 +
    mat.emissive.g * 0.7152 +
    mat.emissive.b * 0.0722;
  return lum * mat.emissiveIntensity;
}

/**
 * Detects the stylized periwinkle/indigo window glass material across all 16 models.
 */
function isGlassMaterial(mat: THREE.MeshStandardMaterial): boolean {
  if (getMatTextureSource(mat.map)) {
    return false;
  }
  if (getEmissiveLuminance(mat) > 0.05) {
    return false;
  }
  const { r, g, b } = mat.color;
  // Convert linear RGB back to approximate sRGB to match source hexes cleanly
  const sr = Math.pow(r, 1 / 2.2);
  const sg = Math.pow(g, 1 / 2.2);
  const sb = Math.pow(b, 1 / 2.2);
  return (
    sr >= 0.34 &&
    sr <= 0.58 &&
    sg >= 0.40 &&
    sg <= 0.68 &&
    sb >= 0.70 &&
    sb <= 0.94 &&
    sb - sr > 0.25 &&
    mat.roughness <= 0.32
  );
}

/**
 * Estimates per-material AO sensitivity so headlights/plates/decals stay bright and legible.
 */
function getMaterialAoStrength(
  mat: THREE.MeshStandardMaterial,
  isGlass: boolean
): number {
  if (isGlass) {
    return 0.22;
  }
  if (getEmissiveLuminance(mat) > 0.15) {
    return 0.18;
  }
  if (getMatTextureSource(mat.map)) {
    return 0.42;
  }
  return 1.0;
}

/**
 * Computes the baked display color for a solid material.
 * Since dynamic headlight/lightbar lights are disabled, lenses with emissive tints
 * are lifted slightly toward their emissive hue so they still read clearly as crisp lenses.
 */
function getBakedSolidHex(mat: THREE.MeshStandardMaterial): string {
  _tmpColor.copy(mat.color);
  const emLum = getEmissiveLuminance(mat);
  if (emLum > 0.02) {
    _emissiveColor.copy(mat.emissive);
    const mix = Math.min(0.45, mat.emissiveIntensity * 0.25);
    _tmpColor.lerp(_emissiveColor, mix);
  }
  return `#${_tmpColor.getHexString()}`;
}

/**
 * Detects which material inside `built` responds to `setPaintColor(...)`
 * without requiring edits to any of the 16 model files.
 */
function detectPaintMaterial(
  built: BuiltVehicle,
  uniqueMaterials: THREE.MeshStandardMaterial[]
): THREE.MeshStandardMaterial | null {
  if (uniqueMaterials.length === 0) {
    return null;
  }
  const savedHex = uniqueMaterials.map((m) => m.color.getHex());
  const probeHex = 0x13fa7c;
  let found: THREE.MeshStandardMaterial | null = null;
  try {
    built.setPaintColor(`#${probeHex.toString(16).padStart(6, '0')}`);
    for (let i = 0; i < uniqueMaterials.length; i += 1) {
      if (uniqueMaterials[i].color.getHex() !== savedHex[i]) {
        found = uniqueMaterials[i];
        break;
      }
    }
  } finally {
    for (let i = 0; i < uniqueMaterials.length; i += 1) {
      uniqueMaterials[i].color.setHex(savedHex[i]);
    }
  }
  return found;
}

/**
 * Computes stylized baked Vertex AO + vertical gradient factor (0.58..1.05) for a body vertex.
 * Darkens underbody, ground-facing faces, and wheel-arch cavities while subtly lifting roof faces.
 */
function computeBodyVertexAo(
  v: THREE.Vector3,
  normalY: number,
  minY: number,
  maxY: number,
  wheels: WheelInfo[]
): number {
  const heightSpan = Math.max(0.4, maxY - minY);
  const hNorm = THREE.MathUtils.clamp((v.y - minY) / heightSpan, 0, 1);

  // Subtle vertical body gradient: richer grounded base -> slightly brighter sunlit top
  let shade = THREE.MathUtils.lerp(0.74, 1.04, Math.pow(hNorm, 0.72));

  // Directional normal wrap: darken underside, slight crisp lift on roof/hood tops
  if (normalY < -0.25) {
    shade *= 0.76;
  } else if (normalY < 0.15) {
    shade *= 0.96;
  } else if (normalY > 0.65) {
    shade *= 1.03;
  }

  // Wheel-arch cavity AO hugging all 4 tires
  for (let i = 0; i < wheels.length; i += 1) {
    const w = wheels[i];
    const dy = v.y - w.y;
    const dz = v.z - w.z;
    const distYZ = Math.hypot(dy, dz);
    const dx = Math.abs(v.x - w.x);
    if (distYZ < w.radius * 1.45 && dx < 0.36 && v.y < w.y + w.radius * 1.35) {
      const radialFalloff = 1 - THREE.MathUtils.clamp((distYZ - w.radius * 0.72) / (w.radius * 0.73), 0, 1);
      const sideFalloff = 1 - THREE.MathUtils.clamp(dx / 0.36, 0, 1);
      const cavity = radialFalloff * sideFalloff;
      shade *= 1 - cavity * 0.30;
    }
  }

  return THREE.MathUtils.clamp(shade, 0.56, 1.05);
}

/**
 * Computes baked Vertex AO for a wheel vertex in spin-group local space:
 * darkens deep-dish inner rim cavities and inner back-faces for crisp 3D depth.
 */
function computeWheelVertexAo(
  v: THREE.Vector3,
  outerSign: number,
  radius: number
): number {
  const rNorm = THREE.MathUtils.clamp(Math.hypot(v.y, v.z) / Math.max(0.1, radius), 0, 1);
  const depthFromOuter = outerSign * v.x; // > 0 = outer lip, < 0 = inner car-facing side
  let shade = 0.98;

  // Inner back half facing the chassis gets stronger AO
  if (depthFromOuter < -0.02) {
    shade *= 0.62;
  } else if (rNorm < 0.62) {
    // Deep-dish inner rim barrel & hub recess
    shade *= THREE.MathUtils.lerp(0.72, 1.0, rNorm / 0.62);
  }

  return THREE.MathUtils.clamp(shade, 0.56, 1.04);
}

/**
 * Converts a list of meshes belonging to one rigid parent (body or single wheel)
 * into a single non-indexed BufferGeometry with atlas UVs, crisp flat normals,
 * and baked Vertex AO colors (zero extra draw calls!).
 */
function mergeBucketMeshes(
  bucketRoot: THREE.Object3D,
  meshes: THREE.Mesh[],
  tileMap: Map<THREE.Material, MaterialTileInfo>,
  atlasW: number,
  atlasH: number,
  aoConfig:
    | { mode: 'body'; wheels: WheelInfo[] }
    | { mode: 'wheel'; outerSign: number; radius: number }
): THREE.BufferGeometry {
  bucketRoot.updateMatrixWorld(true);
  _invTarget.copy(bucketRoot.matrixWorld).invert();

  // First pass for body bounds so vertical gradient fits each car's exact height
  let minY = Infinity;
  let maxY = -Infinity;
  if (aoConfig.mode === 'body') {
    for (const mesh of meshes) {
      const posAttr = mesh.geometry?.getAttribute('position');
      if (!posAttr) {
        continue;
      }
      _relMatrix.multiplyMatrices(_invTarget, mesh.matrixWorld);
      for (let i = 0; i < posAttr.count; i += 1) {
        _tmpVec.fromBufferAttribute(posAttr, i).applyMatrix4(_relMatrix);
        if (_tmpVec.y < minY) minY = _tmpVec.y;
        if (_tmpVec.y > maxY) maxY = _tmpVec.y;
      }
    }
    if (!Number.isFinite(minY)) {
      minY = 0;
      maxY = 1.5;
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  for (const mesh of meshes) {
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const tile = tileMap.get(rawMat);
    if (!tile) {
      continue;
    }

    const srcGeo = mesh.geometry;
    if (!srcGeo) {
      continue;
    }
    const nonIndexed = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    const posAttr = nonIndexed.getAttribute('position');
    if (!posAttr || posAttr.count < 3) {
      nonIndexed.dispose();
      continue;
    }

    const uvAttr = nonIndexed.getAttribute('uv');
    _relMatrix.multiplyMatrices(_invTarget, mesh.matrixWorld);
    const flippedWinding = _relMatrix.determinant() < 0;
    const isDoubleSide = rawMat.side === THREE.DoubleSide;
    const layer =
      rawMat instanceof THREE.Material && rawMat.polygonOffset
        ? Math.max(1, Math.min(4, Math.abs(rawMat.polygonOffsetFactor || 1)))
        : 0;
    const nudge = layer * 0.003;

    // Precompute atlas UV bounds (CanvasTexture has flipY = true -> v=1 at canvas top)
    const { x, y, w, h } = tile.rect;
    const uMin = x / atlasW;
    const uMax = (x + w) / atlasW;
    const vMax = 1 - y / atlasH;
    const vMin = 1 - (y + h) / atlasH;
    const uCenter = (uMin + uMax) * 0.5;
    const vCenter = (vMin + vMax) * 0.5;

    const cosCrease = Math.cos(
      THREE.MathUtils.degToRad(aoConfig.mode === 'wheel' ? 56 : 47)
    );
    const allowSmooth = !tile.isGlass;

    interface TriRecord {
      ax: number; ay: number; az: number; ua: number; va: number;
      bx: number; by: number; bz: number; ub: number; vb: number;
      cx: number; cy: number; cz: number; uc: number; vc: number;
      nx: number; ny: number; nz: number;
      anx: number; any: number; anz: number; // area-weighted face normal
      normalDir: number;
      kA: string; kB: string; kC: string;
    }

    const posKey = (x: number, y: number, z: number, dir: number) =>
      `${dir}|${Math.round(x * 2000)}|${Math.round(y * 2000)}|${Math.round(z * 2000)}`;

    const meshTris: TriRecord[] = [];
    const vertBuckets = allowSmooth ? new Map<string, TriRecord[]>() : null;

    const addToBucket = (key: string, tri: TriRecord) => {
      if (!vertBuckets) return;
      let list = vertBuckets.get(key);
      if (!list) {
        list = [];
        vertBuckets.set(key, list);
      }
      list.push(tri);
    };

    const triCount = Math.floor(posAttr.count / 3);
    for (let t = 0; t < triCount; t += 1) {
      const i0 = t * 3;
      const i1 = flippedWinding ? t * 3 + 2 : t * 3 + 1;
      const i2 = flippedWinding ? t * 3 + 1 : t * 3 + 2;

      _vA.fromBufferAttribute(posAttr, i0).applyMatrix4(_relMatrix);
      _vB.fromBufferAttribute(posAttr, i1).applyMatrix4(_relMatrix);
      _vC.fromBufferAttribute(posAttr, i2).applyMatrix4(_relMatrix);

      _e1.subVectors(_vB, _vA);
      _e2.subVectors(_vC, _vA);
      _faceNormal.crossVectors(_e1, _e2);
      const nLen = _faceNormal.length();
      if (nLen < 1e-8) {
        continue; // skip degenerate sliver triangle
      }
      const anx = _faceNormal.x;
      const any = _faceNormal.y;
      const anz = _faceNormal.z;
      _faceNormal.divideScalar(nLen);

      if (nudge > 0) {
        _tmpVec.copy(_faceNormal).multiplyScalar(nudge);
        _vA.add(_tmpVec);
        _vB.add(_tmpVec);
        _vC.add(_tmpVec);
      }

      const getUv = (attrIdx: number): [number, number] => {
        if (tile.isSolid || !uvAttr) {
          return [uCenter, vCenter];
        }
        const u = THREE.MathUtils.clamp(uvAttr.getX(attrIdx), 0, 1);
        const vv = THREE.MathUtils.clamp(uvAttr.getY(attrIdx), 0, 1);
        return [uMin + u * (uMax - uMin), vMin + vv * (vMax - vMin)];
      };

      const [ua0, va0] = getUv(i0);
      const [ub0, vb0] = getUv(i1);
      const [uc0, vc0] = getUv(i2);

      const frontTri: TriRecord = {
        ax: _vA.x, ay: _vA.y, az: _vA.z, ua: ua0, va: va0,
        bx: _vB.x, by: _vB.y, bz: _vB.z, ub: ub0, vb: vb0,
        cx: _vC.x, cy: _vC.y, cz: _vC.z, uc: uc0, vc: vc0,
        nx: _faceNormal.x, ny: _faceNormal.y, nz: _faceNormal.z,
        anx, any, anz,
        normalDir: 1,
        kA: allowSmooth ? posKey(_vA.x, _vA.y, _vA.z, 1) : '',
        kB: allowSmooth ? posKey(_vB.x, _vB.y, _vB.z, 1) : '',
        kC: allowSmooth ? posKey(_vC.x, _vC.y, _vC.z, 1) : '',
      };
      meshTris.push(frontTri);
      if (allowSmooth) {
        addToBucket(frontTri.kA, frontTri);
        addToBucket(frontTri.kB, frontTri);
        addToBucket(frontTri.kC, frontTri);
      }

      // Bake DoubleSide meshes into flipped back-face triangles so we keep FrontSide (1 draw call)
      if (isDoubleSide) {
        const backTri: TriRecord = {
          ax: _vA.x, ay: _vA.y, az: _vA.z, ua: ua0, va: va0,
          bx: _vC.x, by: _vC.y, bz: _vC.z, ub: uc0, vb: vc0,
          cx: _vB.x, cy: _vB.y, cz: _vB.z, uc: ub0, vc: vb0,
          nx: -_faceNormal.x, ny: -_faceNormal.y, nz: -_faceNormal.z,
          anx: -anx, any: -any, anz: -anz,
          normalDir: -1,
          kA: allowSmooth ? posKey(_vA.x, _vA.y, _vA.z, -1) : '',
          kB: allowSmooth ? posKey(_vC.x, _vC.y, _vC.z, -1) : '',
          kC: allowSmooth ? posKey(_vB.x, _vB.y, _vB.z, -1) : '',
        };
        meshTris.push(backTri);
        if (allowSmooth) {
          addToBucket(backTri.kA, backTri);
          addToBucket(backTri.kB, backTri);
          addToBucket(backTri.kC, backTri);
        }
      }
    }

    const emitVertex = (
      x: number,
      y: number,
      z: number,
      u: number,
      v: number,
      tri: TriRecord,
      key: string
    ) => {
      positions.push(x, y, z);

      let snx = tri.nx;
      let sny = tri.ny;
      let snz = tri.nz;
      if (vertBuckets && key) {
        const neighbors = vertBuckets.get(key);
        if (neighbors && neighbors.length > 1) {
          let sx = 0;
          let sy = 0;
          let sz = 0;
          for (let j = 0; j < neighbors.length; j += 1) {
            const nb = neighbors[j];
            const dot = tri.nx * nb.nx + tri.ny * nb.ny + tri.nz * nb.nz;
            if (dot >= cosCrease) {
              sx += nb.anx;
              sy += nb.any;
              sz += nb.anz;
            }
          }
          const slen = Math.hypot(sx, sy, sz);
          if (slen > 1e-8) {
            snx = sx / slen;
            sny = sy / slen;
            snz = sz / slen;
          }
        }
      }
      normals.push(snx, sny, snz);

      _tmpVec.set(x, y, z);
      const rawAo =
        aoConfig.mode === 'body'
          ? computeBodyVertexAo(_tmpVec, sny, minY, maxY, aoConfig.wheels)
          : computeWheelVertexAo(_tmpVec, aoConfig.outerSign, aoConfig.radius);
      const finalAo = THREE.MathUtils.lerp(1.0, rawAo, tile.aoStrength);
      // Subtle cool shift in deeper shadows for richer stylized shading
      const coolShift = Math.max(0, 1.0 - finalAo) * 0.08;
      colors.push(
        THREE.MathUtils.clamp(finalAo - coolShift * 0.45, 0.52, 1.0),
        THREE.MathUtils.clamp(finalAo - coolShift * 0.12, 0.52, 1.0),
        THREE.MathUtils.clamp(finalAo + coolShift * 0.28, 0.52, 1.0)
      );
      uvs.push(u, v);
    };

    for (let i = 0; i < meshTris.length; i += 1) {
      const tr = meshTris[i];
      emitVertex(tr.ax, tr.ay, tr.az, tr.ua, tr.va, tr, tr.kA);
      emitVertex(tr.bx, tr.by, tr.bz, tr.ub, tr.vb, tr, tr.kB);
      emitVertex(tr.cx, tr.cy, tr.cz, tr.uc, tr.vc, tr, tr.kC);
    }

    nonIndexed.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Optimizes any procedural BuiltVehicle into a game-ready low-draw-call rig:
 * - Packs all solid PBR swatches + procedural decals/plates/grilles into ONE albedo atlas
 * - Packs all per-part roughness & metalness values into ONE combined glTF metallicRoughness texture
 * - Merges all static body meshes into 1 mesh (`body_merged`) inside `bodyTiltGroup`
 * - Merges each wheel's sub-meshes into 1 mesh (`wheel_*_merged`) inside its `spinGroup`
 * - Bakes `DoubleSide` meshes into back-facing triangles and drops dynamic light/emissive draw calls
 * Result: 5 meshes, 1 shared MeshStandardMaterial, 5 draw calls per car (down from ~45-90).
 */
export function optimizeVehicle(
  built: BuiltVehicle,
  options?: { maxAnisotropy?: number; vehicleId?: string }
): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;
  const isHeavyUtility = options?.vehicleId
    ? HEAVY_UTILITY_IDS.has(options.vehicleId)
    : false;

  built.root.updateMatrixWorld(true);

  const originalStats = computeObjectStats(built.root);
  const wheelSpinSet = new Set<THREE.Object3D>(built.allWheelSpinGroups);

  // Measure wheel centers and radii for arch cavity AO + camber grounding
  const wheelInfos: WheelInfo[] = [];
  const wheelRadiusBySpin = new Map<THREE.Group, number>();
  const wheelHalfWBySpin = new Map<THREE.Group, number>();
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();

  for (const wg of [...built.frontWheels, ...built.rearWheels]) {
    tmpBox.setFromObject(wg);
    tmpBox.getSize(tmpSize);
    tmpBox.getCenter(tmpCenter);
    const radius = Math.max(0.2, Math.max(tmpSize.y, tmpSize.z) * 0.5);
    wheelInfos.push({
      x: wg.position.x,
      y: wg.position.y,
      z: wg.position.z,
      radius,
    });
    for (const child of wg.children) {
      if (wheelSpinSet.has(child)) {
        wheelRadiusBySpin.set(child as THREE.Group, radius);
        wheelHalfWBySpin.set(child as THREE.Group, tmpSize.x * 0.5);
      }
    }
  }

  // Collect all meshes grouped by rigid moving bucket
  const bodyMeshes: THREE.Mesh[] = [];
  const wheelMeshes = new Map<THREE.Group, THREE.Mesh[]>();
  for (const sg of built.allWheelSpinGroups) {
    wheelMeshes.set(sg, []);
  }

  const uniqueMaterials: THREE.MeshStandardMaterial[] = [];
  const matSeen = new Set<THREE.Material>();

  built.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) {
      return;
    }
    const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (rawMat instanceof THREE.MeshStandardMaterial && !matSeen.has(rawMat)) {
      matSeen.add(rawMat);
      uniqueMaterials.push(rawMat);
    }

    // Walk up to find if mesh belongs to one of the wheel spin groups
    let parent: THREE.Object3D | null = obj;
    let matchedWheel: THREE.Group | null = null;
    while (parent && parent !== built.root) {
      if (wheelSpinSet.has(parent)) {
        matchedWheel = parent as THREE.Group;
        break;
      }
      parent = parent.parent;
    }

    if (matchedWheel) {
      wheelMeshes.get(matchedWheel)?.push(obj);
    } else {
      bodyMeshes.push(obj);
    }
  });

  const originalMaterialCount = uniqueMaterials.length;
  const paintMaterial = detectPaintMaterial(built, uniqueMaterials);

  // Prepare atlas tile sizes
  const tileRequests: Array<{ key: string; w: number; h: number }> = [];
  const matKeyMap = new Map<THREE.Material, string>();
  const matGlassMap = new Map<THREE.Material, boolean>();
  let hasAlphaCutout = false;

  uniqueMaterials.forEach((mat, idx) => {
    const key = `m_${idx}`;
    matKeyMap.set(mat, key);
    const img = getMatTextureSource(mat.map);
    const isGlass = isGlassMaterial(mat);
    matGlassMap.set(mat, isGlass);
    if (img) {
      const src = getSourceSize(img);
      const rx = mat.map?.repeat?.x ?? 1;
      const ry = mat.map?.repeat?.y ?? 1;
      const targetW = Math.min(MAX_TEX_TILE, Math.max(32, Math.round(src.w * Math.min(2, rx))));
      const targetH = Math.min(MAX_TEX_TILE, Math.max(32, Math.round(src.h * Math.min(2, ry))));
      tileRequests.push({ key, w: targetW, h: targetH });
      if (mat.alphaTest > 0 || mat.transparent) {
        hasAlphaCutout = true;
      }
    } else {
      tileRequests.push({ key, w: SOLID_INNER, h: SOLID_INNER });
    }
  });

  const packed = packTiles(tileRequests);

  // Create combined albedo atlas canvas
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = packed.width;
  albedoCanvas.height = packed.height;
  const albedoCtx = albedoCanvas.getContext('2d');

  // Create combined glTF metallicRoughness canvas (R=255, G=roughness, B=metalness, A=255)
  const mrCanvas = document.createElement('canvas');
  mrCanvas.width = packed.width;
  mrCanvas.height = packed.height;
  const mrCtx = mrCanvas.getContext('2d');

  if (albedoCtx && mrCtx) {
    albedoCtx.clearRect(0, 0, packed.width, packed.height);
    mrCtx.fillStyle = 'rgb(255, 128, 25)';
    mrCtx.fillRect(0, 0, packed.width, packed.height);
  }

  const tileInfoMap = new Map<THREE.Material, MaterialTileInfo>();
  let paintRect: AtlasRect | null = null;

  for (const mat of uniqueMaterials) {
    const key = matKeyMap.get(mat);
    if (!key) {
      continue;
    }
    const rect = packed.rects.get(key);
    if (!rect) {
      continue;
    }

    const isSolid = !getMatTextureSource(mat.map);
    const isPaint = mat === paintMaterial;
    const isGlass = Boolean(matGlassMap.get(mat));
    const isAlphaCutout = !isSolid && (mat.alphaTest > 0 || mat.transparent);

    // Subtle PBR contrast boost: glossy glass, gleamier metallic rims, matte rubber
    let roughness = THREE.MathUtils.clamp(mat.roughness ?? 0.5, 0, 1);
    let metalness = THREE.MathUtils.clamp(mat.metalness ?? 0.0, 0, 1);
    if (isGlass) {
      roughness = 0.14;
      metalness = 0.28;
    } else if (metalness > 0.55) {
      roughness = Math.min(roughness, 0.22);
      metalness = Math.max(metalness, 0.78);
    } else if (roughness > 0.85 && metalness < 0.1) {
      roughness = 0.92;
      metalness = 0.02;
    }

    const rx = mat.map?.repeat?.x ?? 1;
    const ry = mat.map?.repeat?.y ?? 1;

    if (isPaint) {
      paintRect = rect;
    }

    if (albedoCtx) {
      if (isSolid) {
        const hex = getBakedSolidHex(mat);
        albedoCtx.fillStyle = hex;
        albedoCtx.fillRect(rect.padX, rect.padY, rect.padW, rect.padH);
      } else {
        drawTextureTileToAtlas(albedoCtx, rect, mat);
      }
    }

    if (mrCtx) {
      const g = Math.round(roughness * 255);
      const b = Math.round(metalness * 255);
      mrCtx.fillStyle = `rgb(255, ${g}, ${b})`;
      mrCtx.fillRect(rect.padX, rect.padY, rect.padW, rect.padH);
    }

    tileInfoMap.set(mat, {
      rect,
      isSolid,
      isPaint,
      isGlass,
      isAlphaCutout,
      aoStrength: getMaterialAoStrength(mat, isGlass),
      roughness,
      metalness,
      sourceMat: mat,
      repeatX: rx,
      repeatY: ry,
    });
  }

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = maxAniso;
  albedoTex.flipY = true;
  albedoTex.wrapS = THREE.ClampToEdgeWrapping;
  albedoTex.wrapT = THREE.ClampToEdgeWrapping;
  albedoTex.needsUpdate = true;

  const mrTex = new THREE.CanvasTexture(mrCanvas);
  mrTex.colorSpace = THREE.NoColorSpace;
  mrTex.anisotropy = 1;
  mrTex.flipY = true;
  mrTex.wrapS = THREE.ClampToEdgeWrapping;
  mrTex.wrapT = THREE.ClampToEdgeWrapping;
  mrTex.needsUpdate = true;

  // Single shared PBR material for the entire car (body + all 4 wheels) with Vertex AO
  const sharedMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: albedoTex,
    roughnessMap: mrTex,
    metalnessMap: mrTex,
    roughness: 1.0,
    metalness: 1.0,
    vertexColors: true,
    flatShading: false,
    alphaTest: hasAlphaCutout ? 0.25 : 0,
    side: THREE.FrontSide,
  });

  // Merge geometries BEFORE clearing old meshes
  const bodyMergedGeo = mergeBucketMeshes(
    built.bodyTiltGroup,
    bodyMeshes,
    tileInfoMap,
    packed.width,
    packed.height,
    { mode: 'body', wheels: wheelInfos }
  );

  const wheelMergedGeos = new Map<THREE.Group, THREE.BufferGeometry>();
  for (const [spinGroup, meshes] of wheelMeshes.entries()) {
    if (meshes.length > 0) {
      const parentWheel = spinGroup.parent;
      const isLeft = parentWheel ? parentWheel.position.x >= 0 : true;
      const outerSign = isLeft ? 1 : -1;
      const radius = wheelRadiusBySpin.get(spinGroup) ?? 0.3;
      wheelMergedGeos.set(
        spinGroup,
        mergeBucketMeshes(
          spinGroup,
          meshes,
          tileInfoMap,
          packed.width,
          packed.height,
          { mode: 'wheel', outerSign, radius }
        )
      );
    }
  }

  // Safely dispose the unmerged prototype geometries/materials/textures
  const oldDispose = built.dispose;
  oldDispose();

  // Replace bodyTiltGroup children with a single merged mesh
  built.bodyTiltGroup.clear();
  const bodyMesh = new THREE.Mesh(bodyMergedGeo, sharedMaterial);
  bodyMesh.name = `${built.root.name}_body`;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  built.bodyTiltGroup.add(bodyMesh);

  // Replace each wheel spinGroup's children with a single merged mesh
  const allMergedGeos: THREE.BufferGeometry[] = [bodyMergedGeo];
  for (const [spinGroup, geo] of wheelMergedGeos.entries()) {
    spinGroup.clear();
    const wMesh = new THREE.Mesh(geo, sharedMaterial);
    wMesh.name = `${spinGroup.name}_mesh`;
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    spinGroup.add(wMesh);
    allMergedGeos.push(geo);
  }

  // Apply tasteful negative drift camber (/ \) + flush stance with ZXY order so steering tracks cleanly
  const frontCamber = THREE.MathUtils.degToRad(isHeavyUtility ? 2.6 : 5.5);
  const rearCamber = THREE.MathUtils.degToRad(isHeavyUtility ? 1.2 : 3.0);

  const applyWheelCamber = (wg: THREE.Group, camberRad: number) => {
    const sideSign = wg.position.x >= 0 ? 1 : -1;
    // ZXY: camber tilt (Z) stays fixed in car-frame while steering (Y) rotates cleanly inside it
    wg.rotation.order = 'ZXY';
    wg.rotation.z = sideSign * camberRad;
    let halfW = 0.13;
    for (const child of wg.children) {
      const found = wheelHalfWBySpin.get(child as THREE.Group);
      if (found) {
        halfW = found;
        break;
      }
    }
    // Lift slightly to compensate lower tilted tread corner so tires stay grounded at y=0
    wg.position.y += Math.abs(Math.sin(camberRad)) * (halfW * 0.65);
    // Subtle outward track flush for sport/drift stance
    if (!isHeavyUtility) {
      wg.position.x += sideSign * 0.012;
    }
    wg.userData.basePosition = wg.position.clone();
  };

  for (const fw of built.frontWheels) {
    applyWheelCamber(fw, frontCamber);
  }
  for (const rw of built.rearWheels) {
    applyWheelCamber(rw, rearCamber);
  }

  // Keep explodeParts limited to the surviving moving units (wheels pull outward cleanly)
  const wheelSet = new Set<THREE.Object3D>([
    ...built.frontWheels,
    ...built.rearWheels,
  ]);
  const optimizedExplodeParts: THREE.Object3D[] = [];
  for (const part of built.explodeParts) {
    if (wheelSet.has(part)) {
      optimizedExplodeParts.push(part);
    }
  }

  const finalStats = computeObjectStats(built.root);
  finalStats.materials = 1;
  finalStats.drawParts = finalStats.meshes;
  finalStats.originalMeshes = originalStats.meshes;
  finalStats.originalMaterials = originalMaterialCount;

  return {
    root: built.root,
    bodyTiltGroup: built.bodyTiltGroup,
    frontWheels: built.frontWheels,
    rearWheels: built.rearWheels,
    allWheelSpinGroups: built.allWheelSpinGroups,
    explodeParts: optimizedExplodeParts,
    headlightMaterials: [],
    taillightMaterials: [],
    markerMaterials: [],
    stats: finalStats,
    setLightsEnabled: () => {
      // Dynamic light glow disabled for race-ready low-draw-call optimization
    },
    setPaintColor: (hex: string) => {
      if (!albedoCtx || !paintRect) {
        return;
      }
      albedoCtx.fillStyle = hex;
      albedoCtx.fillRect(
        paintRect.padX,
        paintRect.padY,
        paintRect.padW,
        paintRect.padH
      );
      albedoTex.needsUpdate = true;
    },
    dispose: () => {
      for (const geo of allMergedGeos) {
        geo.dispose();
      }
      albedoTex.dispose();
      mrTex.dispose();
      sharedMaterial.dispose();
    },
  };
}
