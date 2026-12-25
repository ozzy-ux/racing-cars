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

function vanSidePoint(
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
 * Vintage rear California coastal plate texture ("COAST / SRF-10").
 */
function createSurferPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f4ebd2';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#387e96';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#387e96';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#f4ebd2';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SUNSET COAST', 128, 32);
    ctx.fillStyle = '#202b36';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('SRF-10', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Classic rear VW-bus horizontal engine bay louver vent decal texture.
 */
function createEngineVentTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 96);
    ctx.fillStyle = '#26586a';
    for (let y = 10; y <= 76; y += 16) {
      ctx.fillRect(8, y, 106, 9);
      ctx.fillRect(142, y, 106, 9);
    }
    // Subtle dark engine hatch handle recess dot
    ctx.fillStyle = '#1e4250';
    ctx.fillRect(120, 42, 16, 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Retro cream-dish steelie camper van wheel (flat bottom grounded flush at y = 0).
 */
function createSurferWheel(params: {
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
  const rimOuterR = radius * 0.68;
  const rimInnerR = radius * 0.56;
  const shoulderR = radius * 0.95;
  const lipX = halfW * 0.88;

  // 5-point outer tire profile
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

  // Cream deep-dish vintage steelie barrel (echoes the cream upper van roof!)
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

  // Classic convex gray center hubcap
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.052, 16, 1, true).rotateZ(-Math.PI / 2),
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
 * Vehicle #10: Surfer Camper Van (ون موج‌سوار)
 * Matched to drift_surfer_van_1798183667995.jpg:
 * classic T1-inspired slammed widebody camper van in coastal teal-blue and
 * vintage cream two-tone with signature front V-chevron nose, split 2-pane
 * windshield, chamfered roof, gray metal roof rack carrying a yellow thruster
 * surfboard (3 upward fins + 2 tie-down straps), warm cream deep-dish steelie
 * wheels, round glowing headlights + amber bullet turn signals, symmetric
 * cream side mirrors, and finished rear fascia (window + louvers + SRF-10 plate).
 */
export function buildSurferVan(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#3b849b'),
    roughness: 0.44,
    metalness: 0.08,
    flatShading: true,
  });

  const creamUpper = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eae3cb'),
    roughness: 0.56,
    metalness: 0.02,
    flatShading: true,
  });

  const surfboardYellow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ecc966'),
    roughness: 0.36,
    metalness: 0.04,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4a09a'),
    roughness: 0.54,
    metalness: 0.24,
    flatShading: true,
  });

  const rackMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#777c84'),
    roughness: 0.46,
    metalness: 0.52,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c313a'),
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
    color: new THREE.Color('#393c43'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimCream = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e6dfc4'),
    roughness: 0.42,
    metalness: 0.18,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#80868f'),
    roughness: 0.38,
    metalness: 0.55,
    flatShading: true,
  });

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e8eaee'),
    roughness: 0.48,
    metalness: 0.05,
    flatShading: true,
  });

  const pipeMetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8d949e'),
    roughness: 0.34,
    metalness: 0.72,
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

  const vChevronMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eae3cb'),
    roughness: 0.56,
    metalness: 0.02,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const rearPlateTex = createSurferPlateTexture(maxAniso);
  const rearPlateMat = new THREE.MeshStandardMaterial({
    map: rearPlateTex,
    roughness: 0.52,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const ventTex = createEngineVentTexture(maxAniso);
  const ventMat = new THREE.MeshStandardMaterial({
    map: ventTex,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    creamUpper,
    surfboardYellow,
    glass,
    bumperGray,
    rackMetal,
    darkTrim,
    wheelWell,
    tireMat,
    rimCream,
    hubMat,
    plateWhite,
    pipeMetal,
    headlight,
    taillight,
    amberMarker,
    vChevronMat,
    rearPlateMat,
    ventMat,
  ];

  const root = new THREE.Group();
  root.name = 'surfer_van_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.275;
  const wheelGroundY = wheelR;
  const frontAxleZ = 0.90;
  const rearAxleZ = -0.92;
  const bodyHalfW = 0.72;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.68;

  // --- 1. LOWER TEAL VAN HULL + SIGNATURE FRONT V-CHEVRON ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    [-1.40, 0.16],
    [-1.46, 0.22],
    [-1.46, beltlineY],
    [1.46, beltlineY],
    [1.46, 0.21],
    [1.40, 0.16],
    // Front wheel well cutout
    [1.24, 0.16],
    [1.20, 0.42],
    [1.06, 0.56],
    [0.90, 0.59],
    [0.74, 0.56],
    [0.60, 0.42],
    [0.56, 0.16],
    // Rocker sill
    [-0.58, 0.16],
    // Rear wheel well cutout
    [-0.62, 0.42],
    [-0.76, 0.56],
    [-0.92, 0.59],
    [-1.08, 0.56],
    [-1.22, 0.42],
    [-1.26, 0.16],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Dark inner wheel-well liner core
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 2.66), wheelWell);
  innerCore.position.set(0, 0.35, -0.01);
  lowerBodyGroup.add(innerCore);

  // Signature VW T1 cream V-chevron on front nose!
  const vShape = new THREE.Shape();
  vShape.moveTo(-0.72, beltlineY);
  vShape.lineTo(0.72, beltlineY);
  vShape.lineTo(0.72, beltlineY - 0.04);
  vShape.lineTo(0.08, 0.31);
  vShape.lineTo(-0.08, 0.31);
  vShape.lineTo(-0.72, beltlineY - 0.04);
  vShape.closePath();
  const vChevron = new THREE.Mesh(new THREE.ShapeGeometry(vShape), vChevronMat);
  vChevron.position.set(0, 0, 1.465);
  vChevron.name = 'front_v_chevron';
  lowerBodyGroup.add(vChevron);

  // Rear engine louver vent decal (0 extra triangles beyond 1 quad!)
  const ventPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.24), ventMat);
  ventPlane.rotation.y = Math.PI;
  ventPlane.position.set(0, 0.42, -1.466);
  lowerBodyGroup.add(ventPlane);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. CRISP BOXY WIDEBODY FENDER FLARES (3-facet matching reference!) ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.31,
    outerRadius: 0.42,
    topFlat: 0.38,
    bottomY: -0.105,
    width: 0.145,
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

  // --- 3. CREAM UPPER GREENHOUSE + CHAMFERED BUS ROOF ---
  const upperGroup = new THREE.Group();
  upperGroup.name = 'cream_upper_roof';

  const cabY0 = beltlineY - 0.005;
  const cabY1 = 1.24;
  const cabHalfW0 = 0.72;
  const cabHalfW1 = 0.65;
  const cabFrontZ0 = 1.46;
  const cabFrontZ1 = 1.20;
  const cabRearZ0 = -1.46;
  const cabRearZ1 = -1.32;

  const upperMesh = new THREE.Mesh(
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
  upperMesh.name = 'upper_shell';
  upperGroup.add(upperMesh);

  // Crisp chamfered roof cap (matches the beveled low-poly bus roof silhouette!)
  const roofY1 = 1.38;
  const roofCap = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY1 - 0.002,
      y1: roofY1,
      halfW0: cabHalfW1,
      halfW1: cabHalfW1 - 0.14,
      zFront0: cabFrontZ1,
      zFront1: cabFrontZ1 - 0.18,
      zRear0: cabRearZ1,
      zRear1: cabRearZ1 + 0.14,
    }),
    creamUpper
  );
  roofCap.name = 'roof_cap';
  upperGroup.add(roofCap);

  enableShadows(upperGroup);
  tagExplode(upperGroup, [0, 0.44, 0]);
  bodyTiltGroup.add(upperGroup);
  explodeParts.push(upperGroup);

  // --- 4. SPLIT 2-PANE WINDSHIELD, SIDE PANES & REAR WINDOW ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.011;

  // Classic VW split windshield (left + right panes with thick cream center pillar)
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.14;
    const tTop = 0.90;
    const outerXBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.075;
    const outerXTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.07;
    const innerX = 0.036;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tTop) + nZ * faceOffset;

    windowsGroup.add(
      new THREE.Mesh(
        createQuadGeometry([innerX, yBot, zBot], [outerXBot, yBot, zBot], [outerXTop, yTop, zTop], [innerX, yTop, zTop]),
        glass
      )
    );
    windowsGroup.add(
      new THREE.Mesh(
        createQuadGeometry([-outerXBot, yBot, zBot], [-innerX, yBot, zBot], [-innerX, yTop, zTop], [-outerXTop, yTop, zTop]),
        glass
      )
    );
  }

  // Wide rear window
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.18;
    const tTop = 0.88;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.12;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.11;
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

  // 2 side window panes per side (front cab door + long camper rear window)
  for (const side of [1, -1] as const) {
    const tBot = 0.14;
    const tTop = 0.89;
    const eps = 0.011;

    const dFL = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.05, eps);
    const dRL = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.34, eps);
    const dRT = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.34, eps);
    const dFT = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.06, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    const rFL = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.38, eps);
    const rRL = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.84, eps);
    const rRT = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.85, eps);
    const rFT = vanSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.38, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(rFL, rRL, rRT, rFT) : createQuadGeometry(rRL, rFL, rFT, rRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.68, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. GRAY ROOF RACK & YELLOW THRUSTER SURFBOARD (3 upward fins + straps!) ---
  const rackGroup = new THREE.Group();
  rackGroup.name = 'roof_rack_and_surfboard';

  const rackRailY = 1.49;
  const rackHalfW = 0.44;
  const rackLen = 1.38;
  const rackCenterZ = -0.06;

  // 2 longitudinal side rails
  const sideRailGeo = new THREE.BoxGeometry(0.044, 0.042, rackLen);
  for (const side of [1, -1] as const) {
    const rail = new THREE.Mesh(sideRailGeo, rackMetal);
    rail.position.set(side * rackHalfW, rackRailY, rackCenterZ);
    rackGroup.add(rail);
  }

  // 2 crossbars supporting the surfboard
  const crossGeo = new THREE.BoxGeometry(rackHalfW * 2 + 0.04, 0.036, 0.044);
  for (const cz of [0.36, -0.48]) {
    const bar = new THREE.Mesh(crossGeo, rackMetal);
    bar.position.set(0, rackRailY - 0.015, cz);
    rackGroup.add(bar);
  }

  // 4 slightly splayed roof rack legs seated cleanly onto the flat cream roof
  const legGeo = new THREE.BoxGeometry(0.04, 0.145, 0.044);
  for (const side of [1, -1] as const) {
    for (const lz of [0.56, -0.68]) {
      const leg = new THREE.Mesh(legGeo, rackMetal);
      leg.position.set(side * (rackHalfW + 0.015), roofY1 + 0.055, lz);
      leg.rotation.z = side * 0.24;
      rackGroup.add(leg);
    }
  }

  // Yellow thruster surfboard (riding fins-up, nose pointing forward +Z!)
  const boardShape = new THREE.Shape();
  boardShape.moveTo(0, 1.12); // sharp nose
  boardShape.lineTo(0.22, 0.52);
  boardShape.lineTo(0.25, -0.32);
  boardShape.lineTo(0.14, -1.00);
  boardShape.lineTo(-0.14, -1.00);
  boardShape.lineTo(-0.25, -0.32);
  boardShape.lineTo(-0.22, 0.52);
  boardShape.closePath();

  const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: 0.048,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  boardGeo.rotateX(Math.PI / 2);
  boardGeo.computeVertexNormals();

  const boardGroup = new THREE.Group();
  boardGroup.name = 'surfboard';
  boardGroup.position.set(0, rackRailY + 0.052, -0.02);

  const boardMesh = new THREE.Mesh(boardGeo, surfboardYellow);
  boardGroup.add(boardMesh);

  // 3 swept-back upward-pointing thruster fins on the tail (leading edge slopes rear!)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.24, 0);
  finShape.lineTo(0.21, 0.16);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.018,
    bevelEnabled: false,
    curveSegments: 1,
  });
  finGeo.translate(0, 0, -0.009);
  finGeo.rotateY(Math.PI / 2); // fin edge points cleanly back along -Z
  finGeo.computeVertexNormals();

  const centerFin = new THREE.Mesh(finGeo, surfboardYellow);
  centerFin.position.set(0, 0.0, -0.78);
  boardGroup.add(centerFin);

  for (const side of [1, -1] as const) {
    const sideFin = new THREE.Mesh(finGeo, surfboardYellow);
    sideFin.position.set(side * 0.135, 0.0, -0.62);
    sideFin.scale.setScalar(0.82);
    sideFin.rotation.z = side * -0.14;
    boardGroup.add(sideFin);
  }

  // 2 dark tie-down straps wrapping across the surfboard directly over the crossbars
  const strapGeo = new THREE.BoxGeometry(0.51, 0.058, 0.036);
  for (const sz of [0.38, -0.46]) {
    const strap = new THREE.Mesh(strapGeo, darkTrim);
    strap.position.set(0, -0.022, sz);
    boardGroup.add(strap);
  }

  rackGroup.add(boardGroup);

  enableShadows(rackGroup);
  tagExplode(rackGroup, [0, 0.88, 0]);
  bodyTiltGroup.add(rackGroup);
  explodeParts.push(rackGroup);

  // --- 6. BUMPERS, PLATES ("SRF-10") & SINGLE REAR EXHAUST ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_plates';

  // Chunky gray front bumper with vertical corner override bumperettes
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.095, 0.13), bumperGray);
  frontBumper.position.set(0, 0.25, 1.48);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.088, 0.138, 0.145);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.49, 0.258, 1.495);
    bumpersGroup.add(fette);
  }

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.024), plateWhite);
  frontPlate.position.set(0, 0.25, 1.548);
  bumpersGroup.add(frontPlate);

  // Clean rear gray bumper
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.095, 0.13), bumperGray);
  rearBumper.position.set(0, 0.25, -1.495);
  bumpersGroup.add(rearBumper);

  // Rear coastal plate ("SUNSET COAST / SRF-10")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.024), darkTrim);
  plateFrame.position.set(0, 0.56, -1.466);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.56, -1.48);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  // Single tucked rear chrome tailpipe
  const exhGroup = new THREE.Group();
  exhGroup.position.set(0.42, 0.175, -1.48);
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

  // --- 7. ROUND HEADLIGHTS, AMBER BULLET SIGNALS & RETRO TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // 2 big round classic VW headlights flanking the cream V-chevron
  const hlBezelGeo = new THREE.CylinderGeometry(0.132, 0.142, 0.048, 18, 1, true).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.11, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, bumperGray);
    bezel.position.set(side * 0.50, 0.44, 1.466);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.50, 0.44, 1.494);
    lens.name = side === 1 ? 'headlight_left' : 'headlight_right';
    lightsGroup.add(lens);
  }

  // Iconic small round amber bullet turn signals above each headlight
  const turnGeo = new THREE.CircleGeometry(0.042, 18);
  for (const side of [1, -1] as const) {
    const turn = new THREE.Mesh(turnGeo, amberMarker);
    turn.position.set(side * 0.55, 0.605, 1.468);
    lightsGroup.add(turn);
  }

  // Rear retro vertical camper taillights
  const tlBezelGeo = new THREE.BoxGeometry(0.13, 0.24, 0.026);
  const tlRedGeo = new THREE.PlaneGeometry(0.09, 0.12);
  const tlAmberGeo = new THREE.PlaneGeometry(0.09, 0.068);
  for (const side of [1, -1] as const) {
    const cx = side * 0.58;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.46, -1.466);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx, 0.495, -1.482);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx, 0.39, -1.482);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.56]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRIC CREAM SIDE MIRRORS & SILVER DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.11, 0.024, 0.028);
  const capGeo = new THREE.BoxGeometry(0.10, 0.072, 0.054);
  const mGlassGeo = new THREE.PlaneGeometry(0.078, 0.05);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.026, 0.16);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.715, 0.74, 1.16);

    const stalk = new THREE.Mesh(stalkGeo, bumperGray);
    stalk.position.set(side * 0.048, -0.014, 0);
    stalk.rotation.z = side * 0.32;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, creamUpper);
    cap.position.set(side * 0.105, 0.022, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, glass);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.105, 0.022, -0.029);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    const handle = new THREE.Mesh(handleGeo, bumperGray);
    handle.position.set(side * (bodyHalfW + 0.012), 0.59, 0.12);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. CREAM DEEP-DISH CLASSIC STEELIE WHEELS (flat bottom flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.74, z: frontAxleZ, width: 0.24, dish: 0.088, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.74, z: frontAxleZ, width: 0.24, dish: 0.088, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.76, z: rearAxleZ, width: 0.265, dish: 0.102, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.76, z: rearAxleZ, width: 0.265, dish: 0.102, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createSurferWheel({
      radius: wheelR,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMat,
      rimMat: rimCream,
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
      rearPlateTex.dispose();
      ventTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
