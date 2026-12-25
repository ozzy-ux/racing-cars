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
 * Classic warm off-white vertical-slatted pickup grille (8 slats on dark radiator recess).
 */
function createPickupGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#393d44';
    ctx.fillRect(0, 0, 256, 160);

    // Outer cream-silver surround
    ctx.strokeStyle = '#d9d4c6';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 146);

    // 7 crisp vertical cream-silver bars forming 8 vertical dark slots
    const slats = 7;
    const innerW = 228;
    const step = innerW / (slats + 1);
    ctx.fillStyle = '#e0dbcd';
    for (let i = 1; i <= slats; i += 1) {
      const x = Math.round(14 + i * step - 7);
      ctx.fillRect(x, 12, 14, 136);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm illuminated "PIZZA" roof topper sign texture matching drift_pizza_pickup_1798147742321.jpg.
 */
function createPizzaSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff5d8';
    ctx.fillRect(0, 0, 320, 128);
    ctx.strokeStyle = '#e7cf9a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 310, 118);
    ctx.fillStyle = '#9c7340';
    ctx.font = 'bold 76px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PIZZA', 160, 67);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Minimal stylized cardboard pizza box top texture.
 */
function createPizzaBoxTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c8af86';
    ctx.fillRect(0, 0, size, size);

    // Subtle lid fold bevel lines
    ctx.strokeStyle = '#ab9067';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, size - 20, size - 20);

    // Minimal retro delivery emblem (soft red circle ring + slice lines)
    ctx.strokeStyle = '#b4533c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 54, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#b4533c';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOT!', size / 2, size / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rear license plate texture ("DELIVERY / PZA-09").
 */
function createPizzaPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2ead9';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#cf432d';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#cf432d';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#fff5e0';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOT DELIVERY', 128, 32);
    ctx.fillStyle = '#24201c';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('PZA-09', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deep-dish steelie drift wheel (flat bottom grounded flush at y = 0).
 */
function createPickupWheel(params: {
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

  // Lean 5-point outer tire profile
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

  // Deep-dish silver-gray steelie barrel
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
    new THREE.CylinderGeometry(0.054, 0.07, 0.054, 16, 1, true).rotateZ(-Math.PI / 2),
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
 * Vehicle #9: Drift Pizza Pickup (وانت پیک پیتزا)
 * Matched to drift_pizza_pickup_1798147742321.jpg:
 * slammed widebody tomato-red mini pickup with cream tapered cab & glowing
 * "PIZZA" roof topper sign, tall vertical-slatted cream-silver grille flanked
 * by large round headlights, amber front corner markers, recessed hollow cargo
 * bed containing a tall stack of 6 kraft cardboard pizza boxes, twin slanted
 * rear exhaust stacks, crisp silver bumpers with bumperettes, deep-dish drift
 * steelies, and finished rear tailgate (taillights + PZA-09 plate).
 * Fixes subtle reference flaw: symmetric A-pillar-mounted cream side mirrors.
 */
export function buildPizzaPickup(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#df4d36'),
    roughness: 0.42,
    metalness: 0.06,
    flatShading: true,
  });

  const creamCab = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e8e0c9'),
    roughness: 0.54,
    metalness: 0.03,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.25,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a49e93'),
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

  const bedLiner = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#26282e'),
    roughness: 0.92,
    metalness: 0.06,
    flatShading: true,
  });

  const wheelWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#14171c'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });

  const pipeMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#777d87'),
    roughness: 0.36,
    metalness: 0.68,
    flatShading: true,
  });

  const cardboardMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c7ad82'),
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
  });

  const cardboardSeamMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9e8259'),
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#393c43'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a7adb7'),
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

  const handleSilver = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b6b9be'),
    roughness: 0.34,
    metalness: 0.62,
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

  const signGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f5ebd2'),
    emissive: new THREE.Color('#ffd37c'),
    emissiveIntensity: 0.85,
    roughness: 0.32,
    metalness: 0.0,
  });

  const grilleTex = createPickupGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.42,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const pizzaSignTex = createPizzaSignTexture(maxAniso);
  const pizzaSignFaceMat = new THREE.MeshStandardMaterial({
    map: pizzaSignTex,
    emissiveMap: pizzaSignTex,
    emissive: new THREE.Color('#ffd685'),
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.0,
  });

  const boxTopTex = createPizzaBoxTopTexture(maxAniso);
  const boxTopMat = new THREE.MeshStandardMaterial({
    map: boxTopTex,
    roughness: 0.86,
    metalness: 0.0,
  });

  const rearPlateTex = createPizzaPlateTexture(maxAniso);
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
    creamCab,
    glass,
    bumperGray,
    darkTrim,
    bedLiner,
    wheelWell,
    pipeMetal,
    cardboardMat,
    cardboardSeamMat,
    tireMat,
    rimMat,
    hubMat,
    plateWhite,
    handleSilver,
    headlight,
    taillight,
    amberMarker,
    signGlowMat,
    grilleMat,
    pizzaSignFaceMat,
    boxTopMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'pizza_pickup_root';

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
  const rearAxleZ = -0.94;
  const bodyHalfW = 0.72;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.66;
  const bedFrontZ = -0.34;
  const bedRearZ = -1.50;
  const bedWallThickness = 0.14;
  const bedFloorY = 0.36;

  // --- 1. LOWER PICKUP HULL (SOLID FRONT/CAB + HOLLOW RECESSED CARGO BED) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  // Solid front & cab lower body with front wheel arch cutout
  const frontHullProfile: Array<[number, number]> = [
    [bedFrontZ, 0.16],
    [bedFrontZ, beltlineY],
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
  ];
  const frontHullMesh = new THREE.Mesh(
    extrudeSideProfileX(frontHullProfile, bodyWidth),
    bodyPaint
  );
  frontHullMesh.name = 'front_hull';
  lowerBodyGroup.add(frontHullMesh);

  // Hollow bed left & right side walls with rear wheel well cutouts
  const bedWallProfile: Array<[number, number]> = [
    [bedRearZ + 0.06, 0.16],
    [bedRearZ, 0.22],
    [bedRearZ, beltlineY],
    [bedFrontZ, beltlineY],
    [bedFrontZ, 0.16],
    // Rear wheel well cutout
    [-0.60, 0.16],
    [-0.64, 0.42],
    [-0.77, 0.57],
    [-0.94, 0.60],
    [-1.11, 0.57],
    [-1.24, 0.42],
    [-1.28, 0.16],
  ];
  const bedWallGeo = extrudeSideProfileX(bedWallProfile, bedWallThickness);
  for (const side of [1, -1] as const) {
    const wall = new THREE.Mesh(bedWallGeo, bodyPaint);
    wall.position.x = side * (bodyHalfW - bedWallThickness / 2);
    wall.name = side === 1 ? 'bed_wall_left' : 'bed_wall_right';
    lowerBodyGroup.add(wall);
  }

  // Rear tailgate (slightly thicker lower slab with crisp top lip)
  const tailgate = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth - bedWallThickness * 2 + 0.02, beltlineY - 0.16, 0.14),
    bodyPaint
  );
  tailgate.position.set(0, (beltlineY + 0.16) / 2, bedRearZ + 0.07);
  tailgate.name = 'tailgate';
  lowerBodyGroup.add(tailgate);

  // Recessed cargo bed floor (single upward plane inside the hollow walls)
  const bedInnerW = bodyWidth - bedWallThickness * 2 + 0.02;
  const bedLen = bedFrontZ - bedRearZ - 0.12;
  const bedFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(bedInnerW, bedLen).rotateX(-Math.PI / 2),
    bedLiner
  );
  bedFloor.position.set(0, bedFloorY, (bedFrontZ + bedRearZ + 0.12) / 2);
  bedFloor.name = 'bed_floor';
  lowerBodyGroup.add(bedFloor);

  // Red front bulkhead floor backing so zero gaps show behind front wheels
  const underChassis = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 2.58), wheelWell);
  underChassis.position.set(0, 0.27, 0.02);
  lowerBodyGroup.add(underChassis);

  // Low inner bed wheel-arch tubs so bed interior looks authentic from top/rear
  const tubGeo = new THREE.BoxGeometry(0.14, 0.20, 0.56);
  for (const side of [1, -1] as const) {
    const tub = new THREE.Mesh(tubGeo, bedLiner);
    tub.position.set(side * (bodyHalfW - bedWallThickness - 0.05), bedFloorY + 0.09, rearAxleZ);
    lowerBodyGroup.add(tub);
  }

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

  // --- 3. CREAM TAPERED PICKUP CABIN + GLOWING "PIZZA" ROOF TOPPER ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.28;
  const cabHalfW0 = 0.68;
  const cabHalfW1 = 0.54;
  const cabFrontZ0 = 0.52;
  const cabFrontZ1 = 0.22;
  const cabRearZ0 = -0.35;
  const cabRearZ1 = -0.25;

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
    creamCab
  );
  cabinMesh.name = 'cabin_shell';
  cabinGroup.add(cabinMesh);

  // Glowing warm-cream "PIZZA" roof topper box
  const signBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.032, 0.18), darkTrim);
  signBase.position.set(0, 1.292, -0.02);
  cabinGroup.add(signBase);

  const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.23, 0.13), signGlowMat);
  signBox.position.set(0, 1.415, -0.02);
  signBox.name = 'pizza_sign';
  cabinGroup.add(signBox);

  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.195), pizzaSignFaceMat);
  signFront.position.set(0, 1.415, 0.047);
  signFront.name = 'pizza_sign_front';
  cabinGroup.add(signFront);

  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.195), pizzaSignFaceMat);
  signBack.rotation.y = Math.PI;
  signBack.position.set(0, 1.415, -0.087);
  signBack.name = 'pizza_sign_back';
  cabinGroup.add(signBack);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.50, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS (windshield, rear cab window, 2 crisp panes per side) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.01;

  // Raked front windshield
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
    const ws = new THREE.Mesh(
      createQuadGeometry([-xBot, yBot, zBot], [xBot, yBot, zBot], [xTop, yTop, zTop], [-xTop, yTop, zTop]),
      glass
    );
    ws.name = 'windshield';
    windowsGroup.add(ws);
  }

  // Rear cab window facing the cargo bed
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.16;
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

  // Two side window panes per side (wide front door window + narrow rear quarter pane)
  for (const side of [1, -1] as const) {
    const tBot = 0.09;
    const tTop = 0.89;
    const eps = 0.011;

    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.08, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.62, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.62, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.11, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    const qFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.70, eps);
    const qRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.92, eps);
    const qRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.91, eps);
    const qFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.71, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(qFL, qRL, qRT, qFT) : createQuadGeometry(qRL, qFL, qFT, qRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.78, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. STACKED CARDBOARD PIZZA BOXES & TWIN SLANTED EXHAUST STACKS ---
  const cargoGroup = new THREE.Group();
  cargoGroup.name = 'pizza_cargo_and_pipes';

  const boxCount = 5;
  const boxSize = 0.66;
  const boxH = 0.09;
  const seamH = 0.015;
  const stackCenterZ = -0.73;
  const yawOffsets = [0.02, -0.04, 0.03, -0.02, 0.045];
  const boxSideGeo = new THREE.BoxGeometry(boxSize, boxH, boxSize);

  // Single dark recessed seam core inside the stack (replaces 4 separate seam boxes)
  const totalStackH = boxCount * boxH + (boxCount - 1) * seamH - 0.02;
  const seamCore = new THREE.Mesh(
    new THREE.BoxGeometry(boxSize * 0.94, totalStackH, boxSize * 0.94),
    cardboardSeamMat
  );
  seamCore.position.set(0, bedFloorY + totalStackH / 2 + 0.01, stackCenterZ);
  cargoGroup.add(seamCore);

  for (let i = 0; i < boxCount; i += 1) {
    const baseY = bedFloorY + i * (boxH + seamH);
    const boxMaterials =
      i === boxCount - 1
        ? [cardboardMat, cardboardMat, boxTopMat, cardboardMat, cardboardMat, cardboardMat]
        : cardboardMat;
    const box = new THREE.Mesh(boxSideGeo, boxMaterials);
    box.position.set((i % 2 === 0 ? 1 : -1) * 0.008, baseY + boxH / 2, stackCenterZ);
    box.rotation.y = yawOffsets[i];
    box.name = `pizza_box_${i + 1}`;
    cargoGroup.add(box);
  }

  // Twin slanted steel exhaust stacks rising out behind the pizza box stack!
  const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.22), darkTrim);
  manifold.position.set(0, bedFloorY + 0.08, -1.24);
  cargoGroup.add(manifold);

  const pipeGeo = new THREE.CylinderGeometry(0.064, 0.070, 0.68, 7, 1, true);
  const pipeHoleGeo = new THREE.CircleGeometry(0.062, 7).rotateX(-Math.PI / 2);

  for (const side of [1, -1] as const) {
    const pipeUnit = new THREE.Group();
    pipeUnit.name = side === 1 ? 'exhaust_stack_left' : 'exhaust_stack_right';
    pipeUnit.position.set(side * 0.088, bedFloorY + 0.34, -1.25);
    pipeUnit.rotation.x = -0.32;

    const tube = new THREE.Mesh(pipeGeo, pipeMetal);
    pipeUnit.add(tube);

    const hole = new THREE.Mesh(pipeHoleGeo, wheelWell);
    hole.position.y = 0.338;
    pipeUnit.add(hole);

    cargoGroup.add(pipeUnit);
  }

  enableShadows(cargoGroup);
  tagExplode(cargoGroup, [0, 0.56, -0.34]);
  bodyTiltGroup.add(cargoGroup);
  explodeParts.push(cargoGroup);

  // --- 6. VERTICAL-SLATTED GRILLE, BUMPERS, BUMPERETTES & PLATES ("PZA-09") ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.28), grilleMat);
  grilleMesh.position.set(0, 0.425, 1.506);
  grilleMesh.name = 'front_grille';
  bumpersGroup.add(grilleMesh);

  // Slim gray front bumper with vertical corner bumperettes
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.084, 0.12), bumperGray);
  frontBumper.position.set(0, 0.255, 1.525);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.086, 0.13, 0.145);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.49, 0.262, 1.54);
    bumpersGroup.add(fette);
  }

  // Blank white front license plate bar between bumperettes
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.025), plateWhite);
  frontPlate.position.set(0, 0.255, 1.59);
  bumpersGroup.add(frontPlate);

  // Clean flat rear gray step bumper (matches reference photo)
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.088, 0.12), bumperGray);
  rearBumper.position.set(0, 0.25, -1.535);
  bumpersGroup.add(rearBumper);

  // Rear license plate ("HOT DELIVERY / PZA-09")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.46, -1.506);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.46, -1.52);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. LARGE ROUND HEADLIGHTS, AMBER SIDE MARKERS & TAILLIGHTS ---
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

  // Round amber side markers ahead of front wheel arches
  const markerGeo = new THREE.CircleGeometry(0.036, 18);
  for (const side of [1, -1] as const) {
    const marker = new THREE.Mesh(markerGeo, amberMarker);
    marker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    marker.position.set(side * (bodyHalfW + 0.008), 0.365, 1.445);
    lightsGroup.add(marker);
  }

  // Rear pickup rectangular taillights on left & right of tailgate
  const tlBezelGeo = new THREE.BoxGeometry(0.24, 0.17, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.19, 0.095);
  const tlAmberGeo = new THREE.PlaneGeometry(0.19, 0.045);
  for (const side of [1, -1] as const) {
    const cx = side * 0.54;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.48, -1.506);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx, 0.505, -1.522);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx, 0.425, -1.522);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.60]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRIC CREAM SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.12, 0.026, 0.030);
  const capGeo = new THREE.BoxGeometry(0.105, 0.072, 0.056);
  const mGlassGeo = new THREE.PlaneGeometry(0.082, 0.052);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.028, 0.17);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.685, 0.72, 0.39);

    const stalk = new THREE.Mesh(stalkGeo, bumperGray);
    stalk.position.set(side * 0.05, -0.015, 0);
    stalk.rotation.z = side * 0.34;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, creamCab);
    cap.position.set(side * 0.11, 0.022, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, glass);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.11, 0.022, -0.030);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    // Classic horizontal silver door handle
    const handle = new THREE.Mesh(handleGeo, handleSilver);
    handle.position.set(side * (bodyHalfW + 0.012), 0.565, -0.14);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. DEEP-DISH DRIFT WHEELS (flat bottom flush at y = 0!) ---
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
    const { wheelGroup, spinGroup } = createPickupWheel({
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
      signGlowMat.emissiveIntensity = enabled ? 0.85 : 0.08;
      pizzaSignFaceMat.emissiveIntensity = enabled ? 1.15 : 0.08;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      grilleTex.dispose();
      pizzaSignTex.dispose();
      boxTopTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
