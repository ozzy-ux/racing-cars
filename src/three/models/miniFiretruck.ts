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
 * Classic warm silver vertical-slatted front grille (7 slats / 8 dark slots).
 */
function createFireGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#33363c';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#ddd9cc';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 146);
    const slats = 7;
    const step = 228 / (slats + 1);
    ctx.fillStyle = '#e5e0d4';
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
 * Crisp horizontal corrugated metallic roll-up shutter door texture.
 */
function createShutterTexture(maxAnisotropy: number, rows: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d3d7de';
    ctx.fillRect(0, 0, 256, 256);

    const rowH = 256 / rows;
    for (let i = 0; i < rows; i += 1) {
      const y = i * rowH;
      ctx.fillStyle = i % 2 === 0 ? '#dcdfe5' : '#cdd2da';
      ctx.fillRect(0, y, 256, rowH);
      ctx.fillStyle = '#8b929d';
      ctx.fillRect(0, y + rowH - 3, 256, 3);
      ctx.fillStyle = '#eef1f5';
      ctx.fillRect(0, y + 1, 256, 2);
    }

    // Side metallic guide tracks
    ctx.strokeStyle = '#737982';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rear license plate texture ("FIRE DEPT / FIR-13").
 */
function createFirePlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#c92334';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#c92334';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FIRE RESCUE', 128, 32);
    ctx.fillStyle = '#1f232a';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('FIR-13', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Heavy-class chunky dark gunmetal drift steelie wheel (8-seg LatheGeometry flush at y = wheelR).
 */
function createFireWheel(params: {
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
  const rimOuterR = radius * 0.63;
  const rimInnerR = radius * 0.52;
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
    new THREE.CircleGeometry(rimInnerR * 0.99, segs).rotateY(Math.PI / 2),
    rimMat
  );
  backDisc.position.x = hubX - 0.004;
  spinGroup.add(backDisc);

  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.064, 0.08, 0.054, 16, 1, true).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

  const hubFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.064, 24).rotateY(Math.PI / 2),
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
 * Vehicle #13: Drift Mini Firetruck (آتش‌نشانی کوچولو)
 * Matched to drift_mini_firetruck_1798147744504.jpg:
 * chunky two-tone red & white widebody crew-cab fire engine with vertical
 * slatted grille, glowing round headlights & amber corner markers, 3-piece
 * glowing red/white/blue roof lightbar, white crew doors & window surrounds
 * with twin handles per side, boxy rear equipment module with silver ribbed
 * roll-up shutters (sides + rear), twin silver roof handrails, long silver
 * ladder on dual brackets, dark chunky gunmetal drift steelies, symmetric
 * red side mirrors, and finished rear fascia + FIR-13 plate.
 */
export function buildMiniFiretruck(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#cf2438'),
    roughness: 0.38,
    metalness: 0.08,
    flatShading: true,
  });

  const whiteDoor = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eaeef3'),
    roughness: 0.48,
    metalness: 0.04,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.14,
    flatShading: true,
  });

  const silverMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b8bec7'),
    roughness: 0.34,
    metalness: 0.56,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b4b0a7'),
    roughness: 0.50,
    metalness: 0.26,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d3138'),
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

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#34383f'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a5059'),
    roughness: 0.42,
    metalness: 0.46,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4abb4'),
    roughness: 0.36,
    metalness: 0.58,
    flatShading: true,
  });

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eaecf0'),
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
    color: new THREE.Color('#f58c22'),
    emissive: new THREE.Color('#ff7b12'),
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.02,
  });

  const sirenRed = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f0323e'),
    emissive: new THREE.Color('#ff1c2c'),
    emissiveIntensity: 1.5,
    roughness: 0.20,
    metalness: 0.04,
  });

  const sirenWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f5f8fc'),
    emissive: new THREE.Color('#dce9ff'),
    emissiveIntensity: 0.95,
    roughness: 0.20,
    metalness: 0.02,
  });

  const sirenBlue = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c5fff'),
    emissive: new THREE.Color('#1d4eff'),
    emissiveIntensity: 1.55,
    roughness: 0.20,
    metalness: 0.04,
  });

  const grilleTex = createFireGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.42,
    metalness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const sideShutterTex = createShutterTexture(maxAniso, 14);
  const sideShutterMat = new THREE.MeshStandardMaterial({
    map: sideShutterTex,
    roughness: 0.40,
    metalness: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rearShutterTex = createShutterTexture(maxAniso, 12);
  const rearShutterMat = new THREE.MeshStandardMaterial({
    map: rearShutterTex,
    roughness: 0.40,
    metalness: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rearPlateTex = createFirePlateTexture(maxAniso);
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
    whiteDoor,
    glass,
    silverMetal,
    bumperGray,
    darkTrim,
    wheelWell,
    tireMat,
    rimMat,
    hubMat,
    plateWhite,
    headlight,
    taillight,
    amberMarker,
    sirenRed,
    sirenWhite,
    sirenBlue,
    grilleMat,
    sideShutterMat,
    rearShutterMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'mini_firetruck_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.295;
  const wheelGroundY = wheelR; // 8-seg LatheGeometry bottom vertex sits at -wheelR
  const frontAxleZ = 1.00;
  const rearAxleZ = -1.04;
  const bodyHalfW = 0.74;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.68;

  // --- 1. LOWER FIRETRUCK CHASSIS + WHITE LOWER CREW DOORS ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    [-1.56, 0.18],
    [-1.62, 0.24],
    [-1.62, beltlineY],
    [0.58, beltlineY],
    [1.48, 0.60],
    [1.56, 0.54],
    [1.56, 0.23],
    [1.50, 0.18],
    // Front wheel well cutout
    [1.36, 0.18],
    [1.32, 0.44],
    [1.18, 0.59],
    [1.00, 0.62],
    [0.82, 0.59],
    [0.68, 0.44],
    [0.64, 0.18],
    // Rocker sill
    [-0.68, 0.18],
    // Rear wheel well cutout
    [-0.72, 0.44],
    [-0.86, 0.59],
    [-1.04, 0.62],
    [-1.22, 0.59],
    [-1.36, 0.44],
    [-1.40, 0.18],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Dark inner wheel-well liner core
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.34, 2.86), wheelWell);
  innerCore.position.set(0, 0.36, -0.02);
  lowerBodyGroup.add(innerCore);

  // Crisp white lower crew cab door panels on both sides (matches two-tone photo!)
  const whiteDoorGeo = new THREE.PlaneGeometry(0.92, 0.42);
  for (const side of [1, -1] as const) {
    const panel = new THREE.Mesh(whiteDoorGeo, whiteDoor);
    panel.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    panel.position.set(side * (bodyHalfW + 0.005), 0.47, 0.08);
    lowerBodyGroup.add(panel);
  }

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. CHUNKY 3-FACET WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.33,
    outerRadius: 0.45,
    topFlat: 0.405,
    bottomY: -0.11,
    width: 0.155,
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

  // --- 3. TWO-TONE CREW CAB + DISTINCT REAR EQUIPMENT MODULE ---
  const upperGroup = new THREE.Group();
  upperGroup.name = 'cab_and_equipment_box';

  const cabY0 = beltlineY - 0.005;
  const cabY1 = 1.38;
  const cabHalfW0 = 0.72;
  const cabHalfW1 = 0.62;
  const cabFrontZ0 = 0.56;
  const cabFrontZ1 = 0.28;
  const cabRearZ0 = -0.38;
  const cabRearZ1 = -0.32;

  const cabMesh = new THREE.Mesh(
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
  cabMesh.name = 'cab_shell';
  upperGroup.add(cabMesh);

  // Crisp white upper side greenhouse overlays covering both sloped side cab faces!
  for (const side of [1, -1] as const) {
    const eps = 0.006;
    const pFL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, 0, 0, eps);
    const pRL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, 0, 1, eps);
    const pRT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, 1, 1, eps);
    const pFT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, 1, 0, eps);
    upperGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(pFL, pRL, pRT, pFT) : createQuadGeometry(pRL, pFL, pFT, pRT),
        whiteDoor
      )
    );
  }

  // Distinct boxy red rear equipment module separated cleanly behind the crew cab!
  const rearBox = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth, 0.72, 1.18),
    bodyPaint
  );
  rearBox.position.set(0, beltlineY + 0.355, -1.03);
  rearBox.name = 'equipment_box';
  upperGroup.add(rearBox);

  // Dark subtle structural coupler gap block between crew cab and rear module
  const gapBlock = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.62, 0.14), darkTrim);
  gapBlock.position.set(0, beltlineY + 0.28, -0.42);
  upperGroup.add(gapBlock);

  enableShadows(upperGroup);
  tagExplode(upperGroup, [0, 0.44, 0]);
  bodyTiltGroup.add(upperGroup);
  explodeParts.push(upperGroup);

  // --- 4. PERIWINKLE WINDOWS ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.012;

  // Front raked windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.09;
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

  // Two crisp tall crew-cab side windows per side
  for (const side of [1, -1] as const) {
    const tBot = 0.10;
    const tTop = 0.88;
    const eps = 0.014;

    const dFL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.07, eps);
    const dRL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.50, eps);
    const dRT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.54, eps);
    const dFT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.09, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    const cFL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.58, eps);
    const cRL = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.90, eps);
    const cRT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.90, eps);
    const cFT = cabSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.62, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(cFL, cRL, cRT, cFT) : createQuadGeometry(cRL, cFL, cFT, cRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.68, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. SILVER RIBBED ROLL-UP SHUTTERS (LEFT, RIGHT & REAR!) ---
  const shutterGroup = new THREE.Group();
  shutterGroup.name = 'equipment_shutters';

  const sideShutterGeo = new THREE.PlaneGeometry(0.96, 0.58);
  const pullGeo = new THREE.BoxGeometry(0.025, 0.024, 0.16);
  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const xOut = side * (bodyHalfW + 0.005);

    const door = new THREE.Mesh(sideShutterGeo, sideShutterMat);
    door.rotation.y = rotY;
    door.position.set(xOut, 1.03, -1.03);
    shutterGroup.add(door);

    const pull = new THREE.Mesh(pullGeo, darkTrim);
    pull.position.set(xOut + side * 0.01, 0.77, -1.03);
    shutterGroup.add(pull);
  }

  const rearShutter = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.56), rearShutterMat);
  rearShutter.rotation.y = Math.PI;
  rearShutter.position.set(0, 1.02, -1.625);
  shutterGroup.add(rearShutter);

  const rearPull = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.025), darkTrim);
  rearPull.position.set(0, 0.77, -1.635);
  shutterGroup.add(rearPull);

  enableShadows(shutterGroup);
  tagExplode(shutterGroup, [0, 0.34, -0.32]);
  bodyTiltGroup.add(shutterGroup);
  explodeParts.push(shutterGroup);

  // --- 6. 3-PIECE GLOWING ROOF LIGHTBAR (RED / WHITE / BLUE!) ---
  const lightbarGroup = new THREE.Group();
  lightbarGroup.name = 'roof_lightbar';
  lightbarGroup.position.set(0, 1.38, 0.04);

  const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.032, 0.22), bumperGray);
  barBase.position.y = 0.045;
  lightbarGroup.add(barBase);

  const footGeo = new THREE.BoxGeometry(0.036, 0.055, 0.036);
  for (const fx of [-0.34, 0.34]) {
    for (const fz of [-0.07, 0.07]) {
      const foot = new THREE.Mesh(footGeo, silverMetal);
      foot.position.set(fx, 0.02, fz);
      lightbarGroup.add(foot);
    }
  }

  const lensGeo = createTaperedPrism({
    y0: 0.06,
    y1: 0.175,
    halfW0: 0.135,
    halfW1: 0.118,
    zFront0: 0.10,
    zFront1: 0.075,
    zRear0: -0.10,
    zRear1: -0.075,
  });

  const leftRed = new THREE.Mesh(lensGeo, sirenRed);
  leftRed.position.x = 0.27;
  lightbarGroup.add(leftRed);

  const midWhite = new THREE.Mesh(lensGeo, sirenWhite);
  midWhite.position.x = 0;
  lightbarGroup.add(midWhite);

  const rightBlue = new THREE.Mesh(lensGeo, sirenBlue);
  rightBlue.position.x = -0.27;
  lightbarGroup.add(rightBlue);

  enableShadows(lightbarGroup);
  tagExplode(lightbarGroup, [0, 0.78, 0.08]);
  bodyTiltGroup.add(lightbarGroup);
  explodeParts.push(lightbarGroup);

  // --- 7. SILVER ROOF HANDRAILS & LONG LADDER ON DUAL BRACKETS ---
  const ladderGroup = new THREE.Group();
  ladderGroup.name = 'roof_ladder_and_rails';
  const boxTopY = beltlineY + 0.715; // 1.395

  // Twin side safety handrails with front/rear vertical posts
  const sideRailGeo = new THREE.BoxGeometry(0.048, 0.048, 1.16);
  const postGeo = new THREE.BoxGeometry(0.048, 0.11, 0.048);
  for (const side of [1, -1] as const) {
    const rx = side * 0.65;
    const rail = new THREE.Mesh(sideRailGeo, silverMetal);
    rail.position.set(rx, boxTopY + 0.11, -1.03);
    ladderGroup.add(rail);

    for (const pz of [-0.48, -1.56]) {
      const post = new THREE.Mesh(postGeo, silverMetal);
      post.position.set(rx, boxTopY + 0.055, pz);
      ladderGroup.add(post);
    }
  }

  // Dual mounting brackets supporting the long silver center ladder
  const bracketGeo = new THREE.BoxGeometry(0.54, 0.11, 0.06);
  for (const bz of [-0.56, -1.42]) {
    const br = new THREE.Mesh(bracketGeo, silverMetal);
    br.position.set(0, boxTopY + 0.05, bz);
    ladderGroup.add(br);
  }

  // Center silver ladder (2 long side rails + 6 crisp rungs)
  const ladderY = boxTopY + 0.125;
  const ladderBeamGeo = new THREE.BoxGeometry(0.052, 0.068, 1.48);
  for (const side of [1, -1] as const) {
    const beam = new THREE.Mesh(ladderBeamGeo, silverMetal);
    beam.position.set(side * 0.24, ladderY, -0.94);
    ladderGroup.add(beam);
  }

  const rungGeo = new THREE.BoxGeometry(0.46, 0.036, 0.046);
  for (let i = 0; i < 6; i += 1) {
    const rz = -0.34 - i * 0.24;
    const rung = new THREE.Mesh(rungGeo, silverMetal);
    rung.position.set(0, ladderY, rz);
    ladderGroup.add(rung);
  }

  enableShadows(ladderGroup);
  tagExplode(ladderGroup, [0, 0.88, -0.18]);
  bodyTiltGroup.add(ladderGroup);
  explodeParts.push(ladderGroup);

  // --- 8. VERTICAL-SLATTED GRILLE, BUMPERS & PLATES ("FIR-13") ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.29), grilleMat);
  grilleMesh.position.set(0, 0.435, 1.566);
  bumpersGroup.add(grilleMesh);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.09, 0.12), bumperGray);
  frontBumper.position.set(0, 0.26, 1.585);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.088, 0.135, 0.145);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.50, 0.268, 1.60);
    bumpersGroup.add(fette);
  }

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.024), plateWhite);
  frontPlate.position.set(0, 0.26, 1.65);
  bumpersGroup.add(frontPlate);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.10, 0.15), bumperGray);
  rearBumper.position.set(0, 0.26, -1.66);
  bumpersGroup.add(rearBumper);

  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.48, -1.628);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.48, -1.642);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 9. ROUND HEADLIGHTS, AMBER CORNER MARKERS & REAR TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  const hlBezelGeo = new THREE.CylinderGeometry(0.136, 0.146, 0.048, 18, 1, true).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.112, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, darkTrim);
    bezel.position.set(side * 0.52, 0.44, 1.566);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.52, 0.44, 1.594);
    lens.name = side === 1 ? 'headlight_left' : 'headlight_right';
    lightsGroup.add(lens);
  }

  // Round amber front side markers cleanly ahead of front widebody flares
  const markerGeo = new THREE.CircleGeometry(0.036, 18);
  for (const side of [1, -1] as const) {
    const marker = new THREE.Mesh(markerGeo, amberMarker);
    marker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    marker.position.set(side * (bodyHalfW + 0.008), 0.37, 1.495);
    lightsGroup.add(marker);
  }

  // Rear vertical emergency taillights flanking the rear roll-up shutter
  const tlBezelGeo = new THREE.BoxGeometry(0.13, 0.24, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.09, 0.12);
  const tlAmberGeo = new THREE.PlaneGeometry(0.09, 0.068);
  for (const side of [1, -1] as const) {
    const cx = side * 0.60;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.48, -1.628);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx, 0.515, -1.644);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx, 0.41, -1.644);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.58]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 10. SYMMETRIC RED SIDE MIRRORS & 4 CREW-CAB DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.12, 0.026, 0.030);
  const capGeo = new THREE.BoxGeometry(0.105, 0.072, 0.056);
  const mGlassGeo = new THREE.PlaneGeometry(0.082, 0.052);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.026, 0.13);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.72, 0.74, 0.42);

    const stalk = new THREE.Mesh(stalkGeo, bodyPaint);
    stalk.position.set(side * 0.05, -0.015, 0);
    stalk.rotation.z = side * 0.34;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, bodyPaint);
    cap.position.set(side * 0.11, 0.022, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, glass);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.11, 0.022, -0.030);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    // Front + rear crew-cab door handles
    for (const hz of [0.24, -0.18]) {
      const handle = new THREE.Mesh(handleGeo, rimMat);
      handle.position.set(side * (bodyHalfW + 0.014), 0.59, hz);
      trimGroup.add(handle);
    }
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 11. CHUNKY DARK GUNMETAL DRIFT STEELIES (flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.77, z: frontAxleZ, width: 0.26, dish: 0.09, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.77, z: frontAxleZ, width: 0.26, dish: 0.09, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.78, z: rearAxleZ, width: 0.285, dish: 0.105, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.78, z: rearAxleZ, width: 0.285, dish: 0.105, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createFireWheel({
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
    taillightMaterials: [taillight],
    markerMaterials: [amberMarker, sirenRed, sirenWhite, sirenBlue],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.4 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.15 : 0.05;
      sirenRed.emissiveIntensity = enabled ? 1.5 : 0.1;
      sirenWhite.emissiveIntensity = enabled ? 0.95 : 0.08;
      sirenBlue.emissiveIntensity = enabled ? 1.55 : 0.1;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      grilleTex.dispose();
      sideShutterTex.dispose();
      rearShutterTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
