import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  createWidebodyFenderGeometry,
  disposeGeometries,
  extrudeSideProfileX,
} from '../geometryHelpers';
import type { BuiltVehicle } from '../types';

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

function cabSidePoint(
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

/**
 * Classic warm off-white vertical-slatted front grille (7 slats / 8 dark slots).
 */
function createGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3a3d44';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#dbd5c7';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 146);
    const slats = 7;
    const step = 228 / (slats + 1);
    ctx.fillStyle = '#e2dccd';
    for (let i = 1; i <= slats; i += 1) {
      ctx.fillRect(Math.round(14 + i * step - 7), 12, 14, 136);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bold 2-bar red racing stripe decal texture for the taco truck sides & rear.
 */
function createDoubleStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 96);
    ctx.fillStyle = '#cf3f2e';
    ctx.fillRect(0, 8, 256, 30);
    ctx.fillRect(0, 56, 256, 30);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp 7-stripe red-and-cream food-truck serving awning texture.
 */
function createAwningStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const stripes = 7;
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#cf3f2e' : '#eee5ca';
      ctx.fillRect(i * w, 0, Math.ceil(w), 64);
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
 * Rear license plate texture ("STREET FOOD / TCO-11").
 */
function createTacoPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f5ebd1';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#cf3f2e';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#cf3f2e';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#fff5d8';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STREET TACO', 128, 32);
    ctx.fillStyle = '#251e18';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('TCO-11', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle toasted tortilla speckle texture for the giant roof taco shell.
 */
function createTacoShellTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e8c448';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#c89b30';
    for (const [x, y, r] of [
      [24, 38, 4],
      [62, 22, 3.5],
      [98, 52, 4.5],
      [40, 82, 3],
      [82, 92, 4],
      [18, 106, 3],
      [108, 28, 3],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deep-dish silver-gray drift steelie wheel (8-sided LatheGeometry grounded at y = wheelR).
 */
function createTacoWheel(params: {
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

  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.07, 0.052, 16, 1, true).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

  const hubFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.054, 24).rotateY(Math.PI / 2),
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
 * Vehicle #11: Street Taco Truck (فودتراک تاکو)
 * Matched to drift_taco_van_1798183669038.jpg:
 * warm golden-orange widebody food truck with cream greenhouse pillars,
 * flat orange roof cap, bold twin red horizontal side/rear stripes, tall
 * vertical-slatted grille with round headlights & amber corner markers,
 * hero serving window with cream counter shelf & red/cream striped awning,
 * giant low-poly yellow hard-shell taco on dual cradle stands (filled with
 * beef, lettuce, diced tomatoes & cheese), deep-dish steelies, symmetric
 * cream mirrors, and finished rear cargo doors + TCO-11 plate.
 */
export function buildTacoVan(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#eba144'),
    roughness: 0.44,
    metalness: 0.05,
    flatShading: true,
  });

  const creamUpper = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eae1c6'),
    roughness: 0.56,
    metalness: 0.02,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a49e94'),
    roughness: 0.54,
    metalness: 0.24,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c3037'),
    roughness: 0.84,
    metalness: 0.10,
    flatShading: true,
  });

  const wheelWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#14171c'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });

  const pipeMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#868d96'),
    roughness: 0.34,
    metalness: 0.72,
    flatShading: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#393c43'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a8aeb8'),
    roughness: 0.36,
    metalness: 0.48,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#646b75'),
    roughness: 0.44,
    metalness: 0.52,
    flatShading: true,
  });

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eaecf0'),
    roughness: 0.48,
    metalness: 0.05,
    flatShading: true,
  });

  const cradleTan = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b69e7d'),
    roughness: 0.72,
    metalness: 0.06,
    flatShading: true,
  });

  const beefMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#70482e'),
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  const lettuceMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8dc446'),
    roughness: 0.80,
    metalness: 0.0,
    flatShading: true,
  });

  const tomatoMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#dd4335'),
    roughness: 0.55,
    metalness: 0.02,
    flatShading: true,
  });

  const cheeseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f2e6b0'),
    roughness: 0.65,
    metalness: 0.0,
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
    color: new THREE.Color('#f58c22'),
    emissive: new THREE.Color('#ff7b12'),
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.02,
  });

  const grilleTex = createGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.42,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const stripeTex = createDoubleStripeTexture(maxAniso);
  const stripeMat = new THREE.MeshStandardMaterial({
    map: stripeTex,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.50,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const awningTex = createAwningStripeTexture(maxAniso);
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex,
    roughness: 0.62,
    metalness: 0.02,
    flatShading: true,
  });

  const tacoShellTex = createTacoShellTexture(maxAniso);
  const tacoShellMat = new THREE.MeshStandardMaterial({
    map: tacoShellTex,
    roughness: 0.72,
    metalness: 0.02,
    flatShading: true,
  });

  const rearPlateTex = createTacoPlateTexture(maxAniso);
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
    creamUpper,
    glass,
    bumperGray,
    darkTrim,
    wheelWell,
    pipeMetal,
    tireMat,
    rimMat,
    hubMat,
    plateWhite,
    cradleTan,
    beefMat,
    lettuceMat,
    tomatoMat,
    cheeseMat,
    headlight,
    taillight,
    amberMarker,
    grilleMat,
    stripeMat,
    awningMat,
    tacoShellMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'taco_van_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.285;
  const wheelGroundY = wheelR; // 8-seg LatheGeometry bottom vertex sits at -wheelR
  const frontAxleZ = 0.96;
  const rearAxleZ = -0.94;
  const bodyHalfW = 0.72;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.66;

  // --- 1. LOWER ORANGE FOOD TRUCK HULL + TWIN RED RACING STRIPES ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    [-1.42, 0.16],
    [-1.48, 0.22],
    [-1.48, beltlineY],
    [0.54, beltlineY],
    [1.43, 0.59],
    [1.50, 0.53],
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
    // Rocker sill
    [-0.60, 0.16],
    // Rear wheel well cutout
    [-0.64, 0.42],
    [-0.77, 0.57],
    [-0.94, 0.60],
    [-1.11, 0.57],
    [-1.24, 0.42],
    [-1.28, 0.16],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Dark inner wheel-well liner core
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 2.66), wheelWell);
  innerCore.position.set(0, 0.35, 0.01);
  lowerBodyGroup.add(innerCore);

  // Twin bold red racing stripes on both sides + rear quarters + wrapping tail
  const doorStripeGeo = new THREE.PlaneGeometry(1.22, 0.24);
  const qStripeGeo = new THREE.PlaneGeometry(0.24, 0.24);
  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const xOut = side * (bodyHalfW + 0.005);

    const doorStripe = new THREE.Mesh(doorStripeGeo, stripeMat);
    doorStripe.rotation.y = rotY;
    doorStripe.position.set(xOut, 0.41, 0.0);
    lowerBodyGroup.add(doorStripe);

    const qStripe = new THREE.Mesh(qStripeGeo, stripeMat);
    qStripe.rotation.y = rotY;
    qStripe.position.set(xOut, 0.41, -1.36);
    lowerBodyGroup.add(qStripe);
  }

  const rearStripe = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.24), stripeMat);
  rearStripe.rotation.y = Math.PI;
  rearStripe.position.set(0, 0.41, -1.485);
  lowerBodyGroup.add(rearStripe);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. SHARP 3-FACET WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.32,
    outerRadius: 0.43,
    topFlat: 0.39,
    bottomY: -0.105,
    width: 0.148,
    segments: 12,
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

  // --- 3. CREAM UPPER VAN BOX + FLAT ORANGE ROOF CAP ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.005;
  const cabY1 = 1.24;
  const cabHalfW0 = 0.70;
  const cabHalfW1 = 0.62;
  const cabFrontZ0 = 0.54;
  const cabFrontZ1 = 0.24;
  const cabRearZ0 = -1.48;
  const cabRearZ1 = -1.42;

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
    creamUpper
  );
  cabinMesh.name = 'cabin_shell';
  cabinGroup.add(cabinMesh);

  // Distinct warm golden-orange flat roof slab cap (matches reference photo!)
  const roofTopY = 1.34;
  const roofCap = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY1 - 0.002,
      y1: roofTopY,
      halfW0: cabHalfW1,
      halfW1: cabHalfW1 - 0.02,
      zFront0: cabFrontZ1,
      zFront1: cabFrontZ1 - 0.03,
      zRear0: cabRearZ1,
      zRear1: cabRearZ1 + 0.02,
    }),
    bodyPaint
  );
  roofCap.name = 'roof_cap';
  cabinGroup.add(roofCap);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.44, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS (windshield, cab doors, serving window, rear doors) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.011;

  // Sloped front windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.08;
    const tTop = 0.90;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.075;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.068;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tTop) + nZ * faceOffset;
    windowsGroup.add(
      new THREE.Mesh(
        createQuadGeometry([-xBot, yBot, zBot], [xBot, yBot, zBot], [xTop, yTop, zTop], [-xTop, yTop, zTop]),
        glass
      )
    );
  }

  // Side cab door windows + long rear food-truck serving window (+X hero side!)
  for (const side of [1, -1] as const) {
    const tBot = 0.11;
    const tTop = 0.89;
    const eps = 0.011;

    const dFL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.04, eps);
    const dRL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.28, eps);
    const dRT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.25, eps);
    const dFT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.04, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    const sFL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot + 0.08, 0.34, eps);
    const sRL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot + 0.08, 0.88, eps);
    const sRT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop - 0.04, 0.89, eps);
    const sFT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop - 0.04, 0.32, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(sFL, sRL, sRT, sFT) : createQuadGeometry(sRL, sFL, sFT, sRT), glass)
    );
  }

  // Dual rear cargo door windows
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.22;
    const tTop = 0.84;
    const outerXBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.14;
    const outerXTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.13;
    const innerX = 0.05;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tTop) + nZ * faceOffset;

    windowsGroup.add(
      new THREE.Mesh(
        createQuadGeometry([outerXBot, yBot, zBot], [innerX, yBot, zBot], [innerX, yTop, zTop], [outerXTop, yTop, zTop]),
        glass
      )
    );
    windowsGroup.add(
      new THREE.Mesh(
        createQuadGeometry([-innerX, yBot, zBot], [-outerXBot, yBot, zBot], [-outerXTop, yTop, zTop], [-innerX, yTop, zTop]),
        glass
      )
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.68, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. RED & CREAM STRIPED SERVING AWNING + COUNTER SHELF (+X HERO SIDE) ---
  const awningGroup = new THREE.Group();
  awningGroup.name = 'serving_awning';

  // Angled striped canopy box (rotateY so U stripes run along Z matching the valance!)
  const awningLen = 1.06;
  const awningDepth = 0.36;
  const canopyGeo = new THREE.BoxGeometry(awningLen, 0.048, awningDepth).rotateY(Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, awningMat);
  canopy.position.set(0.76, 1.18, -0.78);
  canopy.rotation.z = -0.34;
  awningGroup.add(canopy);

  // Vertical striped front valance lip hanging cleanly off the canopy edge
  const valance = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, awningLen), awningMat);
  valance.position.set(0.925, 1.085, -0.78);
  awningGroup.add(valance);

  // Cream serving counter shelf right below the hero window
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 1.02), creamUpper);
  shelf.position.set(0.74, 0.72, -0.78);
  awningGroup.add(shelf);

  // Dark subtle rear cargo door center seam
  const doorSeam = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.90), darkTrim);
  doorSeam.rotation.y = Math.PI;
  doorSeam.position.set(0, 0.78, -1.486);
  awningGroup.add(doorSeam);

  enableShadows(awningGroup);
  tagExplode(awningGroup, [0.42, 0.44, 0]);
  bodyTiltGroup.add(awningGroup);
  explodeParts.push(awningGroup);

  // --- 6. GIANT LOW-POLY ROOF TACO ON DUAL CRADLE STANDS! ---
  const tacoGroup = new THREE.Group();
  tacoGroup.name = 'roof_taco';
  tacoGroup.position.set(0, roofTopY, -0.10);

  // 2 tan cradle support stands bolted to the flat orange roof
  const standShape = new THREE.Shape();
  standShape.moveTo(-0.20, 0);
  standShape.lineTo(0.20, 0);
  standShape.lineTo(0.14, 0.14);
  standShape.lineTo(-0.14, 0.14);
  standShape.closePath();
  const standGeo = new THREE.ExtrudeGeometry(standShape, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 1,
  });
  standGeo.translate(0, 0, -0.025);
  for (const sz of [0.30, -0.30]) {
    const stand = new THREE.Mesh(standGeo, cradleTan);
    stand.position.set(0, -0.005, sz);
    tacoGroup.add(stand);
  }

  // Iconic giant half-moon hard-shell yellow taco (oriented lengthwise along Z!)
  const tacoShellShape = new THREE.Shape();
  tacoShellShape.moveTo(-0.56, 0);
  tacoShellShape.lineTo(-0.52, 0.24);
  tacoShellShape.lineTo(-0.28, 0.46);
  tacoShellShape.lineTo(0.0, 0.54);
  tacoShellShape.lineTo(0.28, 0.46);
  tacoShellShape.lineTo(0.52, 0.24);
  tacoShellShape.lineTo(0.56, 0);
  tacoShellShape.closePath();

  const shellWallGeo = new THREE.ExtrudeGeometry(tacoShellShape, {
    depth: 0.044,
    bevelEnabled: false,
    curveSegments: 1,
  });
  shellWallGeo.translate(0, 0, -0.022);
  shellWallGeo.rotateY(Math.PI / 2); // half-moon profile runs along Z!
  shellWallGeo.computeVertexNormals();

  // Slightly splayed left & right crispy tortilla walls meeting at the bottom fold!
  const shellPivotY = 0.09;
  for (const side of [1, -1] as const) {
    const wall = new THREE.Mesh(shellWallGeo, tacoShellMat);
    wall.position.set(side * 0.068, shellPivotY, 0);
    wall.rotation.z = side * -0.24;
    wall.name = side === 1 ? 'taco_shell_left' : 'taco_shell_right';
    tacoGroup.add(wall);
  }

  // Rounded bottom tortilla fold keel bridging left & right shells
  const foldKeel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.12, 16).rotateX(Math.PI / 2),
    tacoShellMat
  );
  foldKeel.position.set(0, shellPivotY + 0.02, 0);
  tacoGroup.add(foldKeel);

  // Seasoned brown beef filling tucked cleanly inside the taco U-fold!
  const beefCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.26, 0.98),
    beefMat
  );
  beefCore.position.set(0, shellPivotY + 0.16, 0);
  tacoGroup.add(beefCore);

  // Bright green shredded lettuce ridge peeking out above both curved rims!
  const lettuceRidge = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.14, 0.86),
    lettuceMat
  );
  lettuceRidge.position.set(0, shellPivotY + 0.36, 0);
  tacoGroup.add(lettuceRidge);

  const lettuceTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.10, 0.56),
    lettuceMat
  );
  lettuceTop.position.set(0, shellPivotY + 0.45, 0);
  tacoGroup.add(lettuceTop);

  // Vibrant diced red tomato & pale cheese/onion cubes scattered along the taco crest!
  const cubeGeo = new THREE.BoxGeometry(0.11, 0.09, 0.11);
  const toppings: Array<[number, number, number, THREE.Material, number]> = [
    [0.04, 0.49, 0.24, tomatoMat, 0.35],
    [-0.05, 0.46, 0.06, cheeseMat, -0.25],
    [0.03, 0.52, -0.10, tomatoMat, 0.42],
    [-0.04, 0.44, -0.28, cheeseMat, 0.18],
    [0.01, 0.40, 0.40, cheeseMat, -0.4],
    [0.02, 0.39, -0.40, tomatoMat, 0.22],
  ];
  for (const [tx, ty, tz, mat, rot] of toppings) {
    const piece = new THREE.Mesh(cubeGeo, mat);
    piece.position.set(tx, shellPivotY + ty, tz);
    piece.rotation.set(rot, rot * 1.4, -rot * 0.7);
    tacoGroup.add(piece);
  }

  enableShadows(tacoGroup);
  tagExplode(tacoGroup, [0, 0.88, 0]);
  bodyTiltGroup.add(tacoGroup);
  explodeParts.push(tacoGroup);

  // --- 7. VERTICAL-SLATTED GRILLE, BUMPERS, PLATES ("TCO-11") & EXHAUST ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.28), grilleMat);
  grilleMesh.position.set(0, 0.425, 1.506);
  bumpersGroup.add(grilleMesh);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.084, 0.12), bumperGray);
  frontBumper.position.set(0, 0.255, 1.525);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.086, 0.13, 0.145);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.49, 0.262, 1.54);
    bumpersGroup.add(fette);
  }

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.025), plateWhite);
  frontPlate.position.set(0, 0.255, 1.59);
  bumpersGroup.add(frontPlate);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.088, 0.12), bumperGray);
  rearBumper.position.set(0, 0.25, -1.515);
  bumpersGroup.add(rearBumper);

  // Rear license plate ("STREET TACO / TCO-11")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.45, -1.486);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.45, -1.50);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  // Single tucked rear chrome tailpipe
  const exhGroup = new THREE.Group();
  exhGroup.position.set(-0.42, 0.175, -1.50);
  const exhPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.048, 0.22, 6, 1, true).rotateX(Math.PI / 2),
    pipeMetal
  );
  exhGroup.add(exhPipe);
  const exhHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.045, 24).rotateY(Math.PI),
    wheelWell
  );
  exhHole.position.z = -0.111;
  exhGroup.add(exhHole);
  bumpersGroup.add(exhGroup);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 8. LARGE ROUND HEADLIGHTS, AMBER MARKERS & REAR TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  const hlBezelGeo = new THREE.CylinderGeometry(0.132, 0.142, 0.048, 18, 1, true).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.11, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, darkTrim);
    bezel.position.set(side * 0.50, 0.43, 1.506);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.50, 0.43, 1.534);
    lens.name = side === 1 ? 'headlight_left' : 'headlight_right';
    lightsGroup.add(lens);
  }

  // Round amber side markers cleanly ahead of front widebody flares
  const markerGeo = new THREE.CircleGeometry(0.036, 18);
  for (const side of [1, -1] as const) {
    const marker = new THREE.Mesh(markerGeo, amberMarker);
    marker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    marker.position.set(side * (bodyHalfW + 0.008), 0.365, 1.445);
    lightsGroup.add(marker);
  }

  // Rear vertical food-truck taillights
  const tlBezelGeo = new THREE.BoxGeometry(0.14, 0.24, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.095, 0.12);
  const tlAmberGeo = new THREE.PlaneGeometry(0.095, 0.068);
  for (const side of [1, -1] as const) {
    const cx = side * 0.58;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.45, -1.486);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx, 0.485, -1.502);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx, 0.38, -1.502);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.58]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 9. SYMMETRIC CREAM SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.12, 0.026, 0.030);
  const capGeo = new THREE.BoxGeometry(0.105, 0.072, 0.056);
  const mGlassGeo = new THREE.PlaneGeometry(0.082, 0.052);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.028, 0.16);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.695, 0.72, 0.40);

    const stalk = new THREE.Mesh(stalkGeo, bumperGray);
    stalk.position.set(side * 0.05, -0.015, 0);
    stalk.rotation.z = side * 0.34;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, creamUpper);
    cap.position.set(side * 0.11, 0.022, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, glass);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.11, 0.022, -0.030);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    const handle = new THREE.Mesh(handleGeo, bumperGray);
    handle.position.set(side * (bodyHalfW + 0.012), 0.575, 0.02);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 10. DEEP-DISH STEELIE DRIFT WHEELS (flat bottom flush at y = 0!) ---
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
    { name: 'wheel_rl', x: 0.76, z: rearAxleZ, width: 0.275, dish: 0.102, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.76, z: rearAxleZ, width: 0.275, dish: 0.102, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createTacoWheel({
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
    markerMaterials: [amberMarker],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.4 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.15 : 0.05;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      grilleTex.dispose();
      stripeTex.dispose();
      awningTex.dispose();
      tacoShellTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
