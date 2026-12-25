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
 * Classic yellow vertical-slatted school bus front grille (9 dark slots).
 */
function createBusGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#33363c';
    ctx.fillRect(0, 0, 256, 144);
    ctx.strokeStyle = '#eec038';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 130);
    const slats = 8;
    const step = 228 / (slats + 1);
    ctx.fillStyle = '#f2c43c';
    for (let i = 1; i <= slats; i += 1) {
      ctx.fillRect(Math.round(14 + i * step - 6), 10, 12, 124);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bold twin black horizontal school-bus rub-rail stripes decal texture.
 */
function createRubRailTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 96);
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, 8, 256, 26);
    ctx.fillRect(0, 62, 256, 26);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp octagonal red STOP sign face texture with bold white border + lettering.
 */
function createStopSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d32e2e';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f5f6f8';
    ctx.font = 'bold 74px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOP', size / 2, size / 2 + 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rear license plate texture ("SCHOOL BUS / BUS-12").
 */
function createBusPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f4cb42';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1d2128';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#1d2128';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#f4cb42';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SCHOOL BUS', 128, 32);
    ctx.fillStyle = '#1d2128';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUS-12', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Heavy-class chunky steelie drift wheel (8-seg LatheGeometry grounded flush at y = wheelR).
 */
function createBusWheel(params: {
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
  const rimOuterR = radius * 0.64;
  const rimInnerR = radius * 0.53;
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
    new THREE.CylinderGeometry(0.064, 0.082, 0.056, 16, 1, true).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

  const hubFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.064, 24).rotateY(Math.PI / 2),
    hubMat
  );
  hubFace.position.x = hubX + 0.054;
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
 * Vehicle #12: Drift School Bus (مینی‌اتوبوس مدرسه)
 * Matched to drift_school_bus_1798147743559.jpg:
 * heavy-class chunky widebody yellow short bus with stepped conventional hood
 * flanked by low fender decks, tall chamfered bus roof, vertical yellow-slat
 * front grille, dual red/amber header warning light pods + 3 glowing roof
 * clearance lights (front & rear), twin black horizontal rub-rail stripes,
 * 4 side windows per side, side-mounted red octagonal STOP sign on black
 * hinge bracket, heavy charcoal steel bumpers, chunky gunmetal drift steelies,
 * and finished rear emergency door + BUS-12 plate.
 */
export function buildShortSchoolBus(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#f2c138'),
    roughness: 0.44,
    metalness: 0.05,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperSteel = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f6a60'),
    roughness: 0.62,
    metalness: 0.28,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#272b32'),
    roughness: 0.86,
    metalness: 0.08,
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
    color: new THREE.Color('#393c43'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#626872'),
    roughness: 0.42,
    metalness: 0.46,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9ea4ad'),
    roughness: 0.38,
    metalness: 0.56,
    flatShading: true,
  });

  const stopBorderWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f2f4f7'),
    roughness: 0.52,
    metalness: 0.02,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff4d0'),
    emissive: new THREE.Color('#ffc94d'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.0,
  });

  const redLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e0303e'),
    emissive: new THREE.Color('#d11b2a'),
    emissiveIntensity: 1.45,
    roughness: 0.24,
    metalness: 0.05,
  });

  const amberMarker = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f59a28'),
    emissive: new THREE.Color('#ff8814'),
    emissiveIntensity: 1.35,
    roughness: 0.26,
    metalness: 0.02,
  });

  const grilleTex = createBusGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.42,
    metalness: 0.20,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rubRailTex = createRubRailTexture(maxAniso);
  const rubRailMat = new THREE.MeshStandardMaterial({
    map: rubRailTex,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.78,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const stopTex = createStopSignTexture(maxAniso);
  const stopFaceMat = new THREE.MeshStandardMaterial({
    map: stopTex,
    roughness: 0.46,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rearPlateTex = createBusPlateTexture(maxAniso);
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
    bumperSteel,
    darkTrim,
    wheelWell,
    pipeMetal,
    tireMat,
    rimMat,
    hubMat,
    stopBorderWhite,
    headlight,
    redLight,
    amberMarker,
    grilleMat,
    rubRailMat,
    stopFaceMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'school_bus_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.305;
  const wheelGroundY = wheelR; // 8-seg LatheGeometry bottom vertex sits at -wheelR
  const frontAxleZ = 1.04;
  const rearAxleZ = -0.98;
  const bodyHalfW = 0.78;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.76;

  // --- 1. LOWER HEAVY BUS HULL + STEPPED CONVENTIONAL HOOD + RUB-RAIL STRIPES ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    [-1.56, 0.18],
    [-1.62, 0.24],
    [-1.62, beltlineY],
    [0.64, beltlineY],
    [1.52, 0.66],
    [1.58, 0.60],
    [1.58, 0.23],
    [1.52, 0.18],
    // Front wheel well cutout
    [1.38, 0.18],
    [1.34, 0.44],
    [1.21, 0.60],
    [1.04, 0.63],
    [0.87, 0.60],
    [0.74, 0.44],
    [0.70, 0.18],
    // Rocker sill
    [-0.62, 0.18],
    // Rear wheel well cutout
    [-0.66, 0.44],
    [-0.79, 0.60],
    [-0.98, 0.63],
    [-1.17, 0.60],
    [-1.30, 0.44],
    [-1.34, 0.18],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Iconic raised center conventional school-bus engine hood!
  const raisedHood = new THREE.Mesh(
    extrudeSideProfileX(
      [
        [0.60, 0.60],
        [0.60, 0.89],
        [1.50, 0.78],
        [1.58, 0.72],
        [1.58, 0.30],
      ],
      0.92
    ),
    bodyPaint
  );
  raisedHood.name = 'raised_hood';
  lowerBodyGroup.add(raisedHood);

  // Dark inner wheel-well liner core
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, 2.86), wheelWell);
  innerCore.position.set(0, 0.37, -0.02);
  lowerBodyGroup.add(innerCore);

  // Twin bold black horizontal rub-rail stripes on both bus sides + wrapping rear!
  const sideRailGeo = new THREE.PlaneGeometry(2.26, 0.25);
  for (const side of [1, -1] as const) {
    const rail = new THREE.Mesh(sideRailGeo, rubRailMat);
    rail.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    rail.position.set(side * (bodyHalfW + 0.005), 0.73, -0.49);
    lowerBodyGroup.add(rail);
  }

  const rearRail = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.25), rubRailMat);
  rearRail.rotation.y = Math.PI;
  rearRail.position.set(0, 0.73, -1.625);
  lowerBodyGroup.add(rearRail);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. CHUNKY 3-FACET WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.34,
    outerRadius: 0.46,
    topFlat: 0.42,
    bottomY: -0.115,
    width: 0.16,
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

  // --- 3. TALL BOXY SCHOOL BUS CABIN + CHAMFERED ROOF ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'bus_cabin';

  const cabY0 = beltlineY - 0.005;
  const cabY1 = 1.54;
  const cabHalfW0 = 0.78;
  const cabHalfW1 = 0.72;
  const cabFrontZ0 = 0.66;
  const cabFrontZ1 = 0.50;
  const cabRearZ0 = -1.62;
  const cabRearZ1 = -1.56;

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

  // Crisp chamfered school-bus roof crown
  const roofTopY = 1.72;
  const roofCap = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY1 - 0.002,
      y1: roofTopY,
      halfW0: cabHalfW1,
      halfW1: cabHalfW1 - 0.14,
      zFront0: cabFrontZ1,
      zFront1: cabFrontZ1 - 0.16,
      zRear0: cabRearZ1,
      zRear1: cabRearZ1 + 0.14,
    }),
    bodyPaint
  );
  roofCap.name = 'roof_cap';
  cabinGroup.add(roofCap);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.44, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS (windshield, 4×2 side panes, 2 rear emergency panes) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.011;

  // Wide front school-bus windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.16;
    const tTop = 0.78;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.08;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.075;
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

  // 4 evenly spaced passenger windows per side
  for (const side of [1, -1] as const) {
    const tBot = 0.20;
    const tTop = 0.79;
    const eps = 0.011;
    const ranges: Array<[number, number]> = [
      [0.04, 0.23],
      [0.27, 0.46],
      [0.50, 0.69],
      [0.73, 0.92],
    ];
    for (const [u0, u1] of ranges) {
      const y0 = THREE.MathUtils.lerp(cabY0, cabY1, tBot);
      const y1 = THREE.MathUtils.lerp(cabY0, cabY1, tTop);
      const x0 = side * (THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) + eps);
      const x1 = side * (THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) + eps);
      const zF0 = THREE.MathUtils.lerp(cabFrontZ0, cabRearZ0, u0);
      const zR0 = THREE.MathUtils.lerp(cabFrontZ0, cabRearZ0, u1);
      const zF1 = THREE.MathUtils.lerp(cabFrontZ1, cabRearZ1, u0);
      const zR1 = THREE.MathUtils.lerp(cabFrontZ1, cabRearZ1, u1);

      windowsGroup.add(
        new THREE.Mesh(
          side === 1
            ? createQuadGeometry([x0, y0, zF0], [x0, y0, zR0], [x1, y1, zR1], [x1, y1, zF1])
            : createQuadGeometry([x0, y0, zR0], [x0, y0, zF0], [x1, y1, zF1], [x1, y1, zR1]),
          glass
        )
      );
    }
  }

  // Dual rear emergency door windows
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.24;
    const tTop = 0.78;
    const outerXBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.14;
    const outerXTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.13;
    const innerX = 0.08;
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

  // --- 5. SIDE-MOUNTED RED OCTAGONAL STOP SIGN (+X HERO SIDE!) ---
  const stopGroup = new THREE.Group();
  stopGroup.name = 'stop_sign';

  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.12), darkTrim);
  hinge.position.set(bodyHalfW + 0.015, 0.72, 0.36);
  stopGroup.add(hinge);

  // White rimmed octagon + red STOP face (rotated sideways along X!)
  const stopRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.185, 0.026, 8).rotateZ(Math.PI / 2).rotateX(Math.PI / 8),
    stopBorderWhite
  );
  stopRim.position.set(bodyHalfW + 0.042, 0.72, 0.18);
  stopGroup.add(stopRim);

  const stopDiscGeo = new THREE.CircleGeometry(0.162, 8, Math.PI / 8);
  const stopFaceOut = new THREE.Mesh(stopDiscGeo, stopFaceMat);
  stopFaceOut.rotation.y = Math.PI / 2;
  stopFaceOut.position.set(bodyHalfW + 0.058, 0.72, 0.18);
  stopGroup.add(stopFaceOut);

  enableShadows(stopGroup);
  tagExplode(stopGroup, [0.46, 0.16, 0.08]);
  bodyTiltGroup.add(stopGroup);
  explodeParts.push(stopGroup);

  // --- 6. GRILLE, HEAVY STEEL BUMPERS, PLATES ("BUS-12") & EXHAUST ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.36), grilleMat);
  grilleMesh.position.set(0, 0.51, 1.586);
  bumpersGroup.add(grilleMesh);

  // Heavy chunky charcoal-steel front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.15, 0.18), bumperSteel);
  frontBumper.position.set(0, 0.25, 1.62);
  bumpersGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.15, 0.18), bumperSteel);
  rearBumper.position.set(0, 0.25, -1.66);
  bumpersGroup.add(rearBumper);

  // Subtle rear emergency door seam outline
  const doorSeam = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 1.06), darkTrim);
  doorSeam.rotation.y = Math.PI;
  doorSeam.position.set(0, 0.86, -1.626);
  bumpersGroup.add(doorSeam);

  // Rear license plate ("SCHOOL BUS / BUS-12")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.46, -1.628);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.46, -1.642);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  // Single tucked rear steel tailpipe
  const exhGroup = new THREE.Group();
  exhGroup.position.set(-0.48, 0.19, -1.64);
  const exhPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.056, 0.24, 6, 1, true).rotateX(Math.PI / 2),
    pipeMetal
  );
  exhGroup.add(exhPipe);
  const exhHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.052, 24).rotateY(Math.PI),
    wheelWell
  );
  exhHole.position.z = -0.121;
  exhGroup.add(exhHole);
  bumpersGroup.add(exhGroup);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. HEADLIGHTS, WARNING PODS, ROOF MARKER LIGHTS & REAR TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // 2 big round glowing headlights on outer front cheeks
  const hlBezelGeo = new THREE.CylinderGeometry(0.142, 0.152, 0.048, 18, 1, true).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.118, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, darkTrim);
    bezel.position.set(side * 0.59, 0.485, 1.586);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.59, 0.485, 1.614);
    lens.name = side === 1 ? 'headlight_left' : 'headlight_right';
    lightsGroup.add(lens);
  }

  // Front & rear dark header warning pods (outer red + inner amber glowing lamps!)
  const podGeo = new THREE.BoxGeometry(0.32, 0.14, 0.036);
  const warnGeo = new THREE.CircleGeometry(0.054, 7);
  for (const side of [1, -1] as const) {
    // Front brow warning pod (sloped gently to match front windshield angle)
    const fPod = new THREE.Mesh(podGeo, darkTrim);
    fPod.position.set(side * 0.48, 1.44, 0.515);
    fPod.rotation.x = -0.19;
    lightsGroup.add(fPod);

    const fOuter = new THREE.Mesh(warnGeo, redLight);
    fOuter.position.set(side * 0.555, 1.44, 0.538);
    fOuter.rotation.x = -0.19;
    lightsGroup.add(fOuter);

    const fInner = new THREE.Mesh(warnGeo, amberMarker);
    fInner.position.set(side * 0.405, 1.44, 0.538);
    fInner.rotation.x = -0.19;
    lightsGroup.add(fInner);

    // Rear brow warning pod
    const rPod = new THREE.Mesh(podGeo, darkTrim);
    rPod.position.set(side * 0.48, 1.44, -1.568);
    lightsGroup.add(rPod);

    const rOuter = new THREE.Mesh(warnGeo, redLight);
    rOuter.rotation.y = Math.PI;
    rOuter.position.set(side * 0.555, 1.44, -1.592);
    lightsGroup.add(rOuter);

    const rInner = new THREE.Mesh(warnGeo, amberMarker);
    rInner.rotation.y = Math.PI;
    rInner.position.set(side * 0.405, 1.44, -1.592);
    lightsGroup.add(rInner);
  }

  // 3 tiny glowing roof clearance dots on front (amber) and rear (red) roof slopes
  const dotGeo = new THREE.CircleGeometry(0.036, 18);
  for (const dx of [-0.15, 0, 0.15]) {
    const fDot = new THREE.Mesh(dotGeo, amberMarker);
    fDot.position.set(dx, 1.665, 0.395);
    fDot.rotation.x = -0.78;
    lightsGroup.add(fDot);

    const rDot = new THREE.Mesh(dotGeo, redLight);
    rDot.position.set(dx, 1.665, -1.475);
    rDot.rotation.order = 'YXZ';
    rDot.rotation.set(-0.72, Math.PI, 0);
    lightsGroup.add(rDot);
  }

  // Rear rectangular taillights on lower corners
  const tlBezelGeo = new THREE.BoxGeometry(0.24, 0.16, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.18, 0.088);
  const tlAmberGeo = new THREE.PlaneGeometry(0.18, 0.042);
  for (const side of [1, -1] as const) {
    const cx = side * 0.56;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.46, -1.628);
    lightsGroup.add(bezel);

    const rLens = new THREE.Mesh(tlRedGeo, redLight);
    rLens.rotation.y = Math.PI;
    rLens.position.set(cx, 0.486, -1.644);
    lightsGroup.add(rLens);

    const aLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    aLens.rotation.y = Math.PI;
    aLens.position.set(cx, 0.41, -1.644);
    lightsGroup.add(aLens);
  }

  tagExplode(lightsGroup, [0, 0.08, 0.56]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. HEAVY-CLASS CHUNKY GUNMETAL DRIFT STEELIE WHEELS (flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.80, z: frontAxleZ, width: 0.28, dish: 0.095, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.80, z: frontAxleZ, width: 0.28, dish: 0.095, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.82, z: rearAxleZ, width: 0.30, dish: 0.11, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.82, z: rearAxleZ, width: 0.30, dish: 0.11, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createBusWheel({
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
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.58 : -0.58, 0, wp.isFront ? 0.14 : -0.14]);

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
    taillightMaterials: [redLight],
    markerMaterials: [amberMarker],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      redLight.emissiveIntensity = enabled ? 1.45 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.35 : 0.05;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      grilleTex.dispose();
      rubRailTex.dispose();
      stopTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
