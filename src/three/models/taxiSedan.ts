import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  createWidebodyFenderGeometry,
  disposeGeometries,
  extrudeSideProfileX,
} from '../geometryHelpers';
import type { BuiltVehicle } from '../types';

function cabinSidePoint(
  side: 1 | -1,
  halfW0: number,
  halfW1: number,
  y0: number,
  y1: number,
  zFront0: number,
  zFront1: number,
  zRear0: number,
  zRear1: number,
  tHeight: number,
  uFrontToRear: number,
  outwardOffset: number
): [number, number, number] {
  const y = THREE.MathUtils.lerp(y0, y1, tHeight);
  const halfW = THREE.MathUtils.lerp(halfW0, halfW1, tHeight) + outwardOffset;
  const zFront = THREE.MathUtils.lerp(zFront0, zFront1, tHeight);
  const zRear = THREE.MathUtils.lerp(zRear0, zRear1, tHeight);
  const z = THREE.MathUtils.lerp(zFront, zRear, uFrontToRear);
  return [side * halfW, y, z];
}

function createTaperedPrism(params: {
  y0: number;
  zFront0: number;
  zRear0: number;
  halfW0: number;
  y1: number;
  zFront1: number;
  zRear1: number;
  halfW1: number;
}): THREE.BufferGeometry {
  const { y0, zFront0, zRear0, halfW0, y1, zFront1, zRear1, halfW1 } = params;
  const v = [
    [halfW0, y0, zFront0],
    [-halfW0, y0, zFront0],
    [-halfW0, y0, zRear0],
    [halfW0, y0, zRear0],
    [halfW1, y1, zFront1],
    [-halfW1, y1, zFront1],
    [-halfW1, y1, zRear1],
    [halfW1, y1, zRear1],
  ];
  const quads: Array<[number, number, number, number]> = [
    [1, 0, 4, 5],
    [3, 2, 6, 7],
    [0, 3, 7, 4],
    [2, 1, 5, 6],
    [5, 4, 7, 6],
    [2, 3, 0, 1],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const [a, b, c, d] of quads) {
    const pA = v[a];
    const pB = v[b];
    const pC = v[c];
    const pD = v[d];
    positions.push(
      pA[0], pA[1], pA[2],
      pB[0], pB[1], pB[2],
      pC[0], pC[1], pC[2],
      pA[0], pA[1], pA[2],
      pC[0], pC[1], pC[2],
      pD[0], pD[1], pD[2]
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function tagExplode(obj: THREE.Object3D, offset: [number, number, number]): void {
  obj.userData.basePosition = obj.position.clone();
  obj.userData.explodeOffset = new THREE.Vector3(offset[0], offset[1], offset[2]);
}

/**
 * Crisp 2-row black-and-white racing checkerboard texture for the taxi livery.
 */
function createCheckerTexture(maxAnisotropy: number, cols: number): THREE.CanvasTexture {
  const cell = 32;
  const rows = 2;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#181b21' : '#f2f4f7';
        ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp vertical-slatted classic sedan chrome grille texture (8 silver bars on dark recess).
 */
function createVerticalGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark radiator backing
    ctx.fillStyle = '#33363d';
    ctx.fillRect(0, 0, 256, 128);

    // Outer silver frame
    ctx.strokeStyle = '#c8c8c4';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 114);

    // 7 inner vertical silver slats (8 dark vertical slots)
    const slats = 7;
    const innerW = 228;
    const step = innerW / (slats + 1);
    ctx.fillStyle = '#cfcfca';
    for (let i = 1; i <= slats; i++) {
      const x = Math.round(14 + i * step - 6);
      ctx.fillRect(x, 12, 12, 104);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm illuminated "TAXI" roof topper sign texture.
 */
function createTaxiSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff3cf';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#e5bc68';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#8b6830';
    ctx.font = 'bold 78px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI', 128, 67);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * NYC-inspired rear license plate ("CAB / NYC-06").
 */
function createTaxiPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1b1f27';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#1b1f27';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#f2c14e';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NYC CAB', 128, 32);
    ctx.fillStyle = '#1b1f27';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('TXI-06', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deep-dish silver-gray steelie drift wheel (flat bottom grounded at y = 0).
 */
function createTaxiWheel(params: {
  radius: number;
  width: number;
  dishDepth: number;
  side: 'left' | 'right';
  tireMat: THREE.Material;
  rimMat: THREE.Material;
  hubMat: THREE.Material;
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const { radius, width, dishDepth, side, tireMat, rimMat, hubMat } = params;
  const segs = 24;

  const wheelGroup = new THREE.Group();
  wheelGroup.name = `wheel_${side}`;
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const halfW = width / 2;
  const rimOuterR = radius * 0.66;
  const rimInnerR = radius * 0.55;
  const shoulderR = radius * 0.95;
  const lipX = halfW * 0.88;

  // 5-point outer profile (skips redundant inner lip shoulder to save 80 tris across 4 wheels)
  const tirePts = [
    new THREE.Vector2(rimOuterR * 0.99, -lipX),
    new THREE.Vector2(rimOuterR * 1.06, -halfW * 0.98),
    new THREE.Vector2(shoulderR, -halfW),
    new THREE.Vector2(radius * 0.992, -halfW * 0.58),
    new THREE.Vector2(radius, -halfW * 0.22),
    new THREE.Vector2(radius, halfW * 0.22),
    new THREE.Vector2(radius * 0.992, halfW * 0.58),
    new THREE.Vector2(shoulderR, halfW),
    new THREE.Vector2(rimOuterR * 1.06, halfW * 0.98),
    new THREE.Vector2(rimOuterR, lipX),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, segs);
  tireGeo.rotateZ(-Math.PI / 2);
  tireGeo.computeVertexNormals();
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Classic deep-dish silver-gray steelie rim barrel
  const hubX = halfW * 0.55 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.04),
    new THREE.Vector2(rimInnerR, lipX * 1.06),
    new THREE.Vector2(rimInnerR * 0.94, hubX),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.96, 24).rotateY(Math.PI / 2),
    rimMat
  );
  backDisc.position.x = hubX - 0.005;
  spinGroup.add(backDisc);

  // Open-ended center hub cap + outer hex face
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.054, 16, 1, true).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

  const hubFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.056, 24).rotateY(Math.PI / 2),
    hubMat
  );
  hubFace.position.x = hubX + 0.052;
  spinGroup.add(hubFace);

  const innerCap = new THREE.Mesh(
    new THREE.CircleGeometry(rimOuterR * 0.99, 24).rotateY(-Math.PI / 2),
    tireMat
  );
  innerCap.position.x = -lipX;
  spinGroup.add(innerCap);

  if (side === 'right') {
    spinGroup.rotation.y = Math.PI;
  }

  return { wheelGroup, spinGroup };
}

/**
 * Vehicle #6: Drift Taxi Sedan (تاکسی دریفت)
 * First medium-class 3-box sedan, matching drift_taxi_sedan_1798183369778.jpg:
 * slammed amber-yellow boxy sedan with lower front chin splitter, crisp
 * vertical-slatted classic chrome grille, 2 round glowing headlights, 2-row
 * black/white checkered taxi stripe around doors + rear quarters + tail,
 * glowing TAXI roof topper sign, dark trunk lip spoiler, deep-dish silver
 * steelie wheels, and complete rear fascia (TXI-06 + taillights + exhaust).
 * Fixes subtle reference flaw: symmetric A-pillar-mounted side mirrors.
 */
export function buildTaxiSedan(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#eea544'),
    roughness: 0.44,
    metalness: 0.06,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.25,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9a968e'),
    roughness: 0.54,
    metalness: 0.25,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#343942'),
    roughness: 0.80,
    metalness: 0.16,
    flatShading: true,
  });

  const wheelWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#14171c'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });

  const pipeMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#808792'),
    roughness: 0.36,
    metalness: 0.68,
    flatShading: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3d4047'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4abb5'),
    roughness: 0.38,
    metalness: 0.48,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#656c77'),
    roughness: 0.44,
    metalness: 0.52,
    flatShading: true,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d2d8e0'),
    roughness: 0.20,
    metalness: 0.85,
    flatShading: true,
  });

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e8eaee'),
    roughness: 0.48,
    metalness: 0.05,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff4d0'),
    emissive: new THREE.Color('#ffc94d'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.0,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e0303e'),
    emissive: new THREE.Color('#d11b2a'),
    emissiveIntensity: 1.4,
    roughness: 0.24,
    metalness: 0.05,
  });

  const amberMarker = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f58622'),
    emissive: new THREE.Color('#ff7b12'),
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.02,
  });

  const signGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffebc2'),
    emissive: new THREE.Color('#ffcf6e'),
    emissiveIntensity: 0.95,
    roughness: 0.30,
    metalness: 0.0,
  });

  const checkerDoorTex = createCheckerTexture(maxAniso, 12);
  const checkerDoorMat = new THREE.MeshStandardMaterial({
    map: checkerDoorTex,
    roughness: 0.52,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const checkerRearSideTex = createCheckerTexture(maxAniso, 4);
  const checkerRearSideMat = new THREE.MeshStandardMaterial({
    map: checkerRearSideTex,
    roughness: 0.52,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const checkerBackTex = createCheckerTexture(maxAniso, 14);
  const checkerBackMat = new THREE.MeshStandardMaterial({
    map: checkerBackTex,
    roughness: 0.52,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const grilleTex = createVerticalGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.38,
    metalness: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const taxiSignTex = createTaxiSignTexture(maxAniso);
  const taxiSignFaceMat = new THREE.MeshStandardMaterial({
    map: taxiSignTex,
    emissiveMap: taxiSignTex,
    emissive: new THREE.Color('#ffd373'),
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.0,
  });

  const rearPlateTex = createTaxiPlateTexture(maxAniso);
  const rearPlateMat = new THREE.MeshStandardMaterial({
    map: rearPlateTex,
    roughness: 0.52,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    glass,
    bumperGray,
    darkTrim,
    wheelWell,
    pipeMetal,
    tireMat,
    rimMat,
    hubMat,
    chrome,
    plateWhite,
    headlight,
    taillight,
    amberMarker,
    signGlowMat,
    checkerDoorMat,
    checkerRearSideMat,
    checkerBackMat,
    grilleMat,
    taxiSignFaceMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'taxi_sedan_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.285;
  const wheelGroundY = wheelR;
  const frontAxleZ = 0.96;
  const rearAxleZ = -0.96;
  const bodyHalfW = 0.72;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.69;

  // --- 1. LOWER 3-BOX SEDAN HULL (longer nose + distinct rear trunk + chin splitter!) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    // Lower rear tail + trunk deck
    [-1.44, 0.16],
    [-1.50, 0.23],
    [-1.50, 0.66],
    [-1.44, 0.70],
    // Cabin base beltline
    [0.54, 0.70],
    // Longer classic sedan hood sloping slightly forward
    [1.42, 0.60],
    [1.50, 0.54],
    [1.50, 0.21],
    [1.44, 0.16],
    // Front wheel well cutout
    [1.30, 0.16],
    [1.26, 0.42],
    [1.13, 0.57],
    [0.96, 0.60],
    [0.79, 0.57],
    [0.66, 0.42],
    [0.62, 0.16],
    // Slammed side sill between axles
    [-0.62, 0.16],
    // Rear wheel well cutout
    [-0.66, 0.42],
    [-0.79, 0.57],
    [-0.96, 0.60],
    [-1.13, 0.57],
    [-1.26, 0.42],
    [-1.30, 0.16],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Subtle slammed lower front chin splitter / air dam projecting below bumper!
  const chinSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.085, 0.16), bodyPaint);
  chinSplitter.position.set(0, 0.17, 1.54);
  lowerBodyGroup.add(chinSplitter);

  // Slammed wide side skirts between front & rear fenders
  const skirtGeo = new THREE.BoxGeometry(0.11, 0.095, 1.22);
  for (const side of [1, -1] as const) {
    const skirt = new THREE.Mesh(skirtGeo, bodyPaint);
    skirt.position.set(side * (bodyHalfW + 0.015), 0.195, 0);
    lowerBodyGroup.add(skirt);
  }

  // Dark inner wheel-well liner core (sized safely inside sloped hood/trunk so zero poke-through!)
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 2.66), wheelWell);
  innerCore.position.set(0, 0.35, 0);
  lowerBodyGroup.add(innerCore);

  // Iconic 2-row black/white checkered taxi stripe (doors + rear quarters + wrapping rear tail!)
  const doorCheckerGeo = new THREE.PlaneGeometry(1.24, 0.115);
  const rearSideCheckerGeo = new THREE.PlaneGeometry(0.32, 0.115);
  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const xOut = side * (bodyHalfW + 0.005);

    const doorStripe = new THREE.Mesh(doorCheckerGeo, checkerDoorMat);
    doorStripe.rotation.y = rotY;
    doorStripe.position.set(xOut, 0.505, 0);
    doorStripe.name = side === 1 ? 'checker_door_left' : 'checker_door_right';
    lowerBodyGroup.add(doorStripe);

    const rearSideStripe = new THREE.Mesh(rearSideCheckerGeo, checkerRearSideMat);
    rearSideStripe.rotation.y = rotY;
    rearSideStripe.position.set(xOut, 0.505, -1.34);
    lowerBodyGroup.add(rearSideStripe);
  }

  const backChecker = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.115), checkerBackMat);
  backChecker.rotation.y = Math.PI;
  backChecker.position.set(0, 0.365, -1.505);
  lowerBodyGroup.add(backChecker);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. BOXY WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.32,
    outerRadius: 0.435,
    topFlat: 0.39,
    bottomY: -0.105,
    width: 0.15,
    segments: 14,
  });

  const fL = new THREE.Mesh(fenderGeo, bodyPaint);
  fL.position.set(bodyHalfW - 0.01, wheelR, frontAxleZ);
  fendersGroup.add(fL);

  const fR = new THREE.Mesh(fenderGeo, bodyPaint);
  fR.rotation.y = Math.PI;
  fR.position.set(-(bodyHalfW - 0.01), wheelR, frontAxleZ);
  fendersGroup.add(fR);

  const rL = new THREE.Mesh(fenderGeo, bodyPaint);
  rL.position.set(bodyHalfW - 0.01, wheelR, rearAxleZ);
  fendersGroup.add(rL);

  const rR = new THREE.Mesh(fenderGeo, bodyPaint);
  rR.rotation.y = Math.PI;
  rR.position.set(-(bodyHalfW - 0.01), wheelR, rearAxleZ);
  fendersGroup.add(rR);

  enableShadows(fendersGroup);
  tagExplode(fendersGroup, [0, 0.14, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  // --- 3. 3-BOX SEDAN CABIN GREENHOUSE + ILLUMINATED "TAXI" ROOF SIGN ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.32;
  const cabHalfW0 = 0.68;
  const cabHalfW1 = 0.56;
  const cabFrontZ0 = 0.54;
  const cabFrontZ1 = 0.24;
  const cabRearZ0 = -0.96; // Leaves a distinct flat rear trunk deck!
  const cabRearZ1 = -0.58;

  const cabinMesh = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY0,
      y1: cabY1,
      halfW0: cabHalfW0,
      halfW1: cabHalfW1,
      zFront0: cabFrontZ0,
      zFront1: cabFrontZ1,
      zRear0: cabRearZ0,
      zRear1: cabRearZ1,
    }),
    bodyPaint
  );
  cabinMesh.name = 'cabin_shell';
  cabinGroup.add(cabinMesh);

  // Classic glowing "TAXI" roof topper box
  const signBase = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.036, 0.21), darkTrim);
  signBase.position.set(0, 1.335, -0.14);
  cabinGroup.add(signBase);

  const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.20, 0.16), signGlowMat);
  signBox.position.set(0, 1.445, -0.14);
  signBox.name = 'taxi_sign';
  cabinGroup.add(signBox);

  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.175), taxiSignFaceMat);
  signFront.position.set(0, 1.445, -0.058);
  signFront.name = 'taxi_sign_front';
  cabinGroup.add(signFront);

  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.175), taxiSignFaceMat);
  signBack.rotation.y = Math.PI;
  signBack.position.set(0, 1.445, -0.222);
  signBack.name = 'taxi_sign_back';
  cabinGroup.add(signBack);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.50, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS (windshield, rear window, 2 crisp side panes per side) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.01;

  // Front windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.09;
    const tTop = 0.89;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.075;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.07;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tTop) + nZ * faceOffset;
    const ws = new THREE.Mesh(
      createQuadGeometry([-xBot, yBot, zBot], [xBot, yBot, zBot], [xTop, yTop, zTop], [-xTop, yTop, zTop]),
      glass
    );
    ws.name = 'windshield';
    windowsGroup.add(ws);
  }

  // Rear window
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.11;
    const tTop = 0.88;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.085;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.08;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tTop) + nZ * faceOffset;
    const rw = new THREE.Mesh(
      createQuadGeometry([xBot, yBot, zBot], [-xBot, yBot, zBot], [-xTop, yTop, zTop], [xTop, yTop, zTop]),
      glass
    );
    rw.name = 'rear_window';
    windowsGroup.add(rw);
  }

  // 2 side window panes (front door + rear door) with crisp yellow B-pillar
  for (const side of [1, -1] as const) {
    const tBot = 0.10;
    const tTop = 0.88;
    const eps = 0.011;

    // Front door window
    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.08, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.49, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.56, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.12, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    // Rear door window
    const rFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.55, eps);
    const rRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.90, eps);
    const rRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.90, eps);
    const rFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.65, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(rFL, rRL, rRT, rFT) : createQuadGeometry(rRL, rFL, rFT, rRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.78, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. TRUNK LIP SPOILER & SINGLE REAR EXHAUST ---
  const aeroGroup = new THREE.Group();
  aeroGroup.name = 'spoiler_and_exhaust';

  // Sleek dark charcoal trunk lip spoiler perched at the rear edge of the trunk deck
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.068, 0.16), darkTrim);
  spoiler.position.set(0, 0.735, -1.42);
  spoiler.rotation.x = -0.18;
  spoiler.name = 'trunk_spoiler';
  aeroGroup.add(spoiler);

  // Single chunky rear right exhaust pipe tucked cleanly below rear bumper
  const exhGroup = new THREE.Group();
  exhGroup.position.set(-0.42, 0.185, -1.52);
  const exhPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.056, 0.24, 7, 1, true).rotateX(Math.PI / 2),
    pipeMetal
  );
  exhGroup.add(exhPipe);
  const exhHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.052, 7).rotateY(Math.PI),
    wheelWell
  );
  exhHole.position.z = -0.121;
  exhGroup.add(exhHole);
  aeroGroup.add(exhGroup);

  enableShadows(aeroGroup);
  tagExplode(aeroGroup, [0, 0.30, -0.52]);
  bodyTiltGroup.add(aeroGroup);
  explodeParts.push(aeroGroup);

  // --- 6. CLASSIC VERTICAL GRILLE, SLIM BUMPERS & PLATES ("TXI-06") ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  // Classic tall vertical-slatted chrome grille centered on nose
  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.25), grilleMat);
  grilleMesh.position.set(0, 0.43, 1.506);
  grilleMesh.name = 'front_grille';
  bumpersGroup.add(grilleMesh);

  // Slim gray front bumper with square corner override bumperettes
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.088, 0.12), bumperGray);
  frontBumper.position.set(0, 0.265, 1.52);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.085, 0.128, 0.14);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.50, 0.27, 1.535);
    bumpersGroup.add(fette);
  }

  // Blank crisp white lower front license plate bar
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.105, 0.025), plateWhite);
  frontPlate.position.set(0, 0.265, 1.585);
  bumpersGroup.add(frontPlate);

  // Slim gray rear bumper
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 0.12), bumperGray);
  rearBumper.position.set(0, 0.26, -1.535);
  bumpersGroup.add(rearBumper);

  // Rear NYC-style license plate ("NYC CAB / TXI-06")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.53, -1.506);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.53, -1.52);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. HEADLIGHTS, SIDE MARKERS & RETRO TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // 2 chunky round glowing headlights flanking the vertical chrome grille
  const hlBezelGeo = new THREE.CylinderGeometry(0.128, 0.138, 0.048, 18).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.106, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, darkTrim);
    bezel.position.set(side * 0.50, 0.435, 1.508);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.50, 0.435, 1.535);
    lens.name = side === 1 ? 'headlight_left' : 'headlight_right';
    lightsGroup.add(lens);
  }

  // Amber front side markers ahead of front fender flare
  const markerGeo = new THREE.BoxGeometry(0.024, 0.048, 0.062);
  for (const side of [1, -1] as const) {
    const m = new THREE.Mesh(markerGeo, amberMarker);
    m.position.set(side * (bodyHalfW + 0.006), 0.43, 1.41);
    lightsGroup.add(m);
  }

  // Rear retro rectangular taillights (flush planar lenses inside dark bezel frame)
  const tlBezelGeo = new THREE.BoxGeometry(0.30, 0.12, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.19, 0.086);
  const tlAmberGeo = new THREE.PlaneGeometry(0.072, 0.086);
  for (const side of [1, -1] as const) {
    const cx = side * 0.48;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.535, -1.506);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx - side * 0.042, 0.535, -1.522);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx + side * 0.095, 0.535, -1.522);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.60]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRIC SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.11, 0.026, 0.032);
  const capGeo = new THREE.BoxGeometry(0.105, 0.07, 0.06);
  const mGlassGeo = new THREE.PlaneGeometry(0.082, 0.05);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.028, 0.16);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.685, 0.745, 0.39);

    const stalk = new THREE.Mesh(stalkGeo, bumperGray);
    stalk.position.set(side * 0.05, -0.015, 0);
    stalk.rotation.z = side * 0.34;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, bodyPaint);
    cap.position.set(side * 0.11, 0.02, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, chrome);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.11, 0.02, -0.032);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    // Classic silver horizontal door handle just above the checkered stripe
    const handle = new THREE.Mesh(handleGeo, bumperGray);
    handle.position.set(side * (bodyHalfW + 0.012), 0.605, -0.10);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. DEEP-DISH SILVER STEELIE DRIFT WHEELS (flat bottom flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.75, z: frontAxleZ, width: 0.25, dish: 0.088, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.75, z: frontAxleZ, width: 0.25, dish: 0.088, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.77, z: rearAxleZ, width: 0.275, dish: 0.102, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.77, z: rearAxleZ, width: 0.275, dish: 0.102, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createTaxiWheel({
      radius: wheelR,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMat,
      rimMat,
      hubMat,
    });
    wheelGroup.name = wp.name;
    wheelGroup.position.set(wp.x, wheelGroundY, wp.z);
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.56 : -0.56, 0, wp.isFront ? 0.14 : -0.14]);

    root.add(wheelGroup);
    explodeParts.push(wheelGroup);
    allWheelSpinGroups.push(spinGroup);
    if (wp.isFront) {
      frontWheels.push(wheelGroup);
    } else {
      rearWheels.push(wheelGroup);
    }
  }

  const stats = computeObjectStats(root);

  return {
    root,
    bodyTiltGroup,
    frontWheels,
    rearWheels,
    allWheelSpinGroups,
    explodeParts,
    headlightMaterials: [headlight],
    taillightMaterials: [taillight],
    markerMaterials: [amberMarker, signGlowMat],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.4 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.15 : 0.05;
      signGlowMat.emissiveIntensity = enabled ? 0.95 : 0.08;
      taxiSignFaceMat.emissiveIntensity = enabled ? 1.15 : 0.08;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      checkerDoorTex.dispose();
      checkerRearSideTex.dispose();
      checkerBackTex.dispose();
      grilleTex.dispose();
      taxiSignTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
