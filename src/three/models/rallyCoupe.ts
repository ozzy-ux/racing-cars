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
 * Crisp Group-B rally front license plate ("STAGE 05").
 */
function createRallyPlateTexture(
  maxAnisotropy: number,
  mainText: string,
  topText: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#d63345';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#d63345';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(topText, 128, 32);
    ctx.fillStyle = '#1b202b';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(mainText, 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * White deep-dish Group-B rally wheel wrapped in chunky low-poly drift rubber.
 */
function createRallyWheel(params: {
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
  const rimOuterR = radius * 0.65;
  const rimInnerR = radius * 0.54;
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

  // Iconic bright white deep-dish rally rim lip
  const hubX = halfW * 0.55 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.04),
    new THREE.Vector2(rimInnerR, lipX * 1.06),
    new THREE.Vector2(rimInnerR * 0.95, hubX),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Crisp recessed white/silver inner turbofan disc
  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.97, 24).rotateY(Math.PI / 2),
    rimMat
  );
  backDisc.position.x = hubX - 0.005;
  spinGroup.add(backDisc);

  // Dark center hub lug boss (open-ended cylinder + outer cap, saves hidden inner cap)
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.052, 16, 1, true).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.024;
  spinGroup.add(hubCap);

  const hubFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.056, 24).rotateY(Math.PI / 2),
    hubMat
  );
  hubFace.position.x = hubX + 0.050;
  spinGroup.add(hubFace);

  // Hidden inner rear tire back cap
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
 * Vehicle #5: Pocket Rally Coupe (کوپه‌ی رالی)
 * Built procedurally to match drift_rally_coupe_1798183667603.jpg:
 * crisp chalk-white Group-B fastback widebody, crimson red side skirts +
 * twin side racing pinstripes + roof air scoop + huge Group-B rear wing,
 * symmetric 5-lamp front rally light array, white deep-dish rally wheels,
 * twin angled rear-deck exhaust stacks, and complete rear view (RLY-05).
 * Fixes reference flaws: dead-level symmetric front rally fog pods (instead
 * of crooked AI heights), symmetric side mirrors attached cleanly to A-pillars,
 * carved dark wheel wells, and finished rear fascia.
 */
export function buildRallyCoupe(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#eaecef'),
    roughness: 0.42,
    metalness: 0.08,
    flatShading: true,
  });

  const accentRed = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d63345'),
    roughness: 0.40,
    metalness: 0.14,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.25,
    metalness: 0.15,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8f8d88'),
    roughness: 0.56,
    metalness: 0.22,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c3037'),
    roughness: 0.84,
    metalness: 0.14,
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
    metalness: 0.65,
    flatShading: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3d43'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#edeff4'),
    roughness: 0.36,
    metalness: 0.12,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a5f69'),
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
    color: new THREE.Color('#f58c28'),
    emissive: new THREE.Color('#ff7b12'),
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.02,
  });

  const rearPlateTex = createRallyPlateTexture(maxAniso, 'RLY-05', 'STAGE 05');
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
    accentRed,
    glass,
    bumperGray,
    darkTrim,
    wheelWell,
    pipeMetal,
    tireMat,
    rimMat,
    hubMat,
    chrome,
    headlight,
    taillight,
    amberMarker,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'rally_coupe_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.295;
  const wheelGroundY = wheelR;
  const frontAxleZ = 0.86;
  const rearAxleZ = -0.86;
  const bodyHalfW = 0.72;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.74;

  // --- 1. LOWER BODY HULL (carved wheel wells + fastback rear deck!) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    [-1.30, 0.20],
    [-1.36, 0.26],
    [-1.36, 0.70],
    [-1.24, 0.75],
    [0.52, 0.75],
    [1.24, 0.63],
    [1.34, 0.55],
    [1.34, 0.26],
    [1.28, 0.20],
    // Front wheel well cutout
    [1.20, 0.20],
    [1.17, 0.44],
    [1.04, 0.60],
    [0.86, 0.64],
    [0.68, 0.60],
    [0.55, 0.44],
    [0.52, 0.20],
    // Side sill between wheels
    [-0.52, 0.20],
    // Rear wheel well cutout
    [-0.55, 0.44],
    [-0.68, 0.60],
    [-0.86, 0.64],
    [-1.04, 0.60],
    [-1.17, 0.44],
    [-1.20, 0.20],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Subtle hood power dome (flush & proud matching exact hood slope 0.165 rad)
  const hoodDome = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.026, 0.62), bodyPaint);
  hoodDome.position.set(0, 0.703, 0.88);
  hoodDome.rotation.x = 0.165;
  lowerBodyGroup.add(hoodDome);

  // Dark inner wheel-well liner core (sized safely inside sloped nose/tail)
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.34, 2.38), wheelWell);
  innerCore.position.set(0, 0.37, 0);
  lowerBodyGroup.add(innerCore);

  // Bold crimson-red side-skirt aero blades + twin horizontal racing pinstripes (door + rear quarter)!
  const skirtGeo = new THREE.BoxGeometry(0.10, 0.10, 1.04);
  const thickStripeGeo = new THREE.PlaneGeometry(1.04, 0.055);
  const thinStripeGeo = new THREE.PlaneGeometry(1.04, 0.022);
  const rearThickStripeGeo = new THREE.PlaneGeometry(0.24, 0.055);
  const rearThinStripeGeo = new THREE.PlaneGeometry(0.24, 0.022);
  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const xOut = side * (bodyHalfW + 0.004);

    const skirt = new THREE.Mesh(skirtGeo, accentRed);
    skirt.position.set(side * (bodyHalfW + 0.02), 0.23, 0);
    lowerBodyGroup.add(skirt);

    // Lower thicker red stripe
    const st1 = new THREE.Mesh(thickStripeGeo, accentRed);
    st1.rotation.y = rotY;
    st1.position.set(xOut, 0.34, 0);
    lowerBodyGroup.add(st1);

    // Upper thinner red pinstripe
    const st2 = new THREE.Mesh(thinStripeGeo, accentRed);
    st2.rotation.y = rotY;
    st2.position.set(xOut, 0.405, 0);
    lowerBodyGroup.add(st2);

    // Rear quarter twin red stripe continuation behind rear flare
    const rSt1 = new THREE.Mesh(rearThickStripeGeo, accentRed);
    rSt1.rotation.y = rotY;
    rSt1.position.set(xOut, 0.34, -1.24);
    lowerBodyGroup.add(rSt1);

    const rSt2 = new THREE.Mesh(rearThinStripeGeo, accentRed);
    rSt2.rotation.y = rotY;
    rSt2.position.set(xOut, 0.405, -1.24);
    lowerBodyGroup.add(rSt2);
  }

  // Red rear fascia lower twin stripe connecting both sides cleanly
  const rearStripe1 = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.055), accentRed);
  rearStripe1.rotation.y = Math.PI;
  rearStripe1.position.set(0, 0.34, -1.364);
  lowerBodyGroup.add(rearStripe1);

  const rearStripe2 = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.022), accentRed);
  rearStripe2.rotation.y = Math.PI;
  rearStripe2.position.set(0, 0.405, -1.364);
  lowerBodyGroup.add(rearStripe2);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. GROUP-B ANGULAR WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const frontFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.335,
    outerRadius: 0.445,
    topFlat: 0.38,
    bottomY: -0.095,
    width: 0.14,
    segments: 14,
  });
  const rearFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.335,
    outerRadius: 0.46,
    topFlat: 0.40,
    bottomY: -0.095,
    width: 0.165,
    segments: 14,
  });

  const fL = new THREE.Mesh(frontFenderGeo, bodyPaint);
  fL.position.set(bodyHalfW - 0.01, wheelR, frontAxleZ);
  fendersGroup.add(fL);

  const fR = new THREE.Mesh(frontFenderGeo, bodyPaint);
  fR.rotation.y = Math.PI;
  fR.position.set(-(bodyHalfW - 0.01), wheelR, frontAxleZ);
  fendersGroup.add(fR);

  const rL = new THREE.Mesh(rearFenderGeo, bodyPaint);
  rL.position.set(bodyHalfW - 0.01, wheelR, rearAxleZ);
  fendersGroup.add(rL);

  const rR = new THREE.Mesh(rearFenderGeo, bodyPaint);
  rR.rotation.y = Math.PI;
  rR.position.set(-(bodyHalfW - 0.01), wheelR, rearAxleZ);
  fendersGroup.add(rR);

  enableShadows(fendersGroup);
  tagExplode(fendersGroup, [0, 0.14, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  // --- 3. FASTBACK CABIN GREENHOUSE + RED ROOF AIR SCOOP ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.38;
  const cabHalfW0 = 0.685;
  const cabHalfW1 = 0.565;
  const cabFrontZ0 = 0.53;
  const cabFrontZ1 = 0.22;
  const cabRearZ0 = -1.24; // steeply swept Group-B fastback tail!
  const cabRearZ1 = -0.34;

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

  // Iconic crimson-red rally roof air scoop with dark front intake recess
  const scoopProfile: Array<[number, number]> = [
    [-0.24, 1.375],
    [0.14, 1.375],
    [0.14, 1.445],
    [-0.08, 1.455],
    [-0.24, 1.39],
  ];
  const scoopMesh = new THREE.Mesh(extrudeSideProfileX(scoopProfile, 0.34), accentRed);
  scoopMesh.name = 'roof_scoop';
  cabinGroup.add(scoopMesh);

  const scoopVent = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.044), darkTrim);
  scoopVent.position.set(0, 1.41, 0.143);
  cabinGroup.add(scoopVent);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.50, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS (windshield, fastback rear glass, 3 side panes!) ---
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

  // Steep sloped fastback rear window
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.16;
    const tTop = 0.88;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.095;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.09;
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

  // Iconic 2-section side windows + triangular fastback quarter window
  for (const side of [1, -1] as const) {
    const tBot = 0.10;
    const tTop = 0.88;
    const eps = 0.011;

    // Front door window
    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.08, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.38, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.44, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.12, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    // Narrow center B-quarter pane (matches Group-B reference!)
    const mFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.43, eps);
    const mRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.56, eps);
    const mRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.68, eps);
    const mFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.51, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(mFL, mRL, mRT, mFT) : createQuadGeometry(mRL, mFL, mFT, mRT), glass)
    );

    // Swept rear quarter window
    const qFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.61, eps);
    const qRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot + 0.14, 0.86, eps);
    const qRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.90, eps);
    const qFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.75, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(qFL, qRL, qRT, qFT) : createQuadGeometry(qRL, qFL, qFT, qRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.78, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. AGGRESSIVE GROUP-B CRIMSON REAR WING + TWIN REAR DECK EXHAUSTS ---
  const aeroGroup = new THREE.Group();
  aeroGroup.name = 'rear_wing_and_exhaust';

  // Swept chunky crimson-red wing sideplates rising from the fastback rear deck
  const sideplateProfile: Array<[number, number]> = [
    [-0.98, 0.72],
    [-1.22, 0.72],
    [-1.40, 1.24],
    [-1.16, 1.24],
    [-1.10, 1.12],
    [-0.98, 0.82],
  ];
  const spGeo = extrudeSideProfileX(sideplateProfile, 0.068);
  for (const side of [1, -1] as const) {
    const sp = new THREE.Mesh(spGeo, accentRed);
    sp.position.x = side * 0.56;
    aeroGroup.add(sp);
  }

  // Wide elevated crimson rear wing blade
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.072, 0.28), accentRed);
  wingBlade.position.set(0, 1.20, -1.26);
  wingBlade.rotation.x = 0.14;
  wingBlade.name = 'wing_blade';
  aeroGroup.add(wingBlade);

  // Twin angled metallic-gray rally pipes emerging through a sleek dark mounting boot on the fastback deck!
  const exhBoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.17), darkTrim);
  exhBoot.position.set(0, 0.995, -0.89);
  exhBoot.rotation.x = -0.625;
  aeroGroup.add(exhBoot);

  const exhGeo = new THREE.CylinderGeometry(0.054, 0.058, 0.32, 7, 1, true).rotateX(Math.PI / 2);
  const exhHoleGeo = new THREE.CircleGeometry(0.054, 7).rotateY(Math.PI);
  for (const side of [1, -1] as const) {
    const pipeGroup = new THREE.Group();
    pipeGroup.position.set(side * 0.09, 1.055, -0.92);
    pipeGroup.rotation.x = 0.56;
    const pipe = new THREE.Mesh(exhGeo, pipeMetal);
    pipeGroup.add(pipe);
    const hole = new THREE.Mesh(exhHoleGeo, wheelWell);
    hole.position.z = -0.161;
    pipeGroup.add(hole);
    aeroGroup.add(pipeGroup);
  }

  enableShadows(aeroGroup);
  tagExplode(aeroGroup, [0, 0.38, -0.58]);
  bodyTiltGroup.add(aeroGroup);
  explodeParts.push(aeroGroup);

  // --- 6. SLIM BUMPERS, GRILLE & REAR PLATE ("RLY-05") ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_trim';

  // Slim gray front rally bumper bar with corner bumperettes
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.085, 0.11), bumperGray);
  frontBumper.position.set(0, 0.295, 1.37);
  bumpersGroup.add(frontBumper);

  const fetteGeo = new THREE.BoxGeometry(0.085, 0.125, 0.13);
  for (const side of [1, -1] as const) {
    const fette = new THREE.Mesh(fetteGeo, bumperGray);
    fette.position.set(side * 0.52, 0.30, 1.38);
    bumpersGroup.add(fette);
  }

  // Blank crisp white rally front lower plate bar
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.025), rimMat);
  frontPlate.position.set(0, 0.295, 1.43);
  bumpersGroup.add(frontPlate);

  // Recessed dark horizontal front grille bar cleanly framed inside the vertical nose face
  const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.145, 0.025), darkTrim);
  grilleBar.position.set(0, 0.455, 1.344);
  bumpersGroup.add(grilleBar);

  // Slim gray rear bumper
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.085, 0.11), bumperGray);
  rearBumper.position.set(0, 0.295, -1.39);
  bumpersGroup.add(rearBumper);

  // Rear motorsport rally plate ("STAGE 05 / RLY-05")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.026), darkTrim);
  plateFrame.position.set(0, 0.50, -1.362);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.50, -1.377);
  plateMesh.name = 'rear_plate';
  bumpersGroup.add(plateMesh);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.44]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. SYMMETRIC 5-LAMP FRONT RALLY LIGHT ARRAY (fixes crooked AI photo!) + TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Outer pair: 2 main round headlights
  const mainBezelGeo = new THREE.CylinderGeometry(0.115, 0.122, 0.055, 8).rotateX(Math.PI / 2);
  const mainLensGeo = new THREE.CircleGeometry(0.096, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(mainBezelGeo, darkTrim);
    bezel.position.set(side * 0.53, 0.46, 1.352);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(mainLensGeo, headlight);
    lens.position.set(side * 0.53, 0.46, 1.382);
    lens.name = side === 1 ? 'headlight_outer_left' : 'headlight_outer_right';
    lightsGroup.add(lens);
  }

  // Inner row: 3 DEAD-LEVEL, perfectly symmetric bold rally fog pods!
  const fogPodGeo = new THREE.CylinderGeometry(0.094, 0.088, 0.095, 8).rotateX(Math.PI / 2);
  const fogLensGeo = new THREE.CircleGeometry(0.077, 18);
  for (const fx of [-0.24, 0, 0.24]) {
    const pod = new THREE.Mesh(fogPodGeo, bumperGray);
    pod.position.set(fx, 0.455, 1.38);
    lightsGroup.add(pod);

    const lens = new THREE.Mesh(fogLensGeo, headlight);
    lens.position.set(fx, 0.455, 1.43);
    lens.name = fx === 0 ? 'rally_fog_center' : fx > 0 ? 'rally_fog_left' : 'rally_fog_right';
    lightsGroup.add(lens);
  }

  // Amber front side turn markers ahead of front fender flare
  const markerGeo = new THREE.BoxGeometry(0.024, 0.048, 0.062);
  for (const side of [1, -1] as const) {
    const m = new THREE.Mesh(markerGeo, amberMarker);
    m.position.set(side * (bodyHalfW + 0.006), 0.45, 1.255);
    lightsGroup.add(m);
  }

  // Rear retro rectangular rally taillights (flush planar lenses inside dark bezel frame)
  const tlBezelGeo = new THREE.BoxGeometry(0.28, 0.12, 0.028);
  const tlRedGeo = new THREE.PlaneGeometry(0.17, 0.086);
  const tlAmberGeo = new THREE.PlaneGeometry(0.07, 0.086);
  for (const side of [1, -1] as const) {
    const cx = side * 0.48;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.51, -1.362);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.rotation.y = Math.PI;
    redLens.position.set(cx - side * 0.038, 0.51, -1.378);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.rotation.y = Math.PI;
    amberLens.position.set(cx + side * 0.09, 0.51, -1.378);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.62]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRIC WHITE SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.11, 0.026, 0.032);
  const capGeo = new THREE.BoxGeometry(0.11, 0.072, 0.06);
  const mGlassGeo = new THREE.PlaneGeometry(0.085, 0.052);
  const handleGeo = new THREE.BoxGeometry(0.04, 0.03, 0.17);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.69, 0.78, 0.39);

    const stalk = new THREE.Mesh(stalkGeo, bumperGray);
    stalk.position.set(side * 0.05, -0.015, 0);
    stalk.rotation.z = side * 0.35;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, bodyPaint);
    cap.position.set(side * 0.115, 0.02, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, chrome);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.115, 0.02, -0.032);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    const handle = new THREE.Mesh(handleGeo, bumperGray);
    handle.position.set(side * (bodyHalfW + 0.014), 0.64, -0.14);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.14]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. WHITE DEEP-DISH RALLY WHEELS (flat bottom flush at y = 0!) ---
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
    { name: 'wheel_rl', x: 0.77, z: rearAxleZ, width: 0.28, dish: 0.105, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.77, z: rearAxleZ, width: 0.28, dish: 0.105, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createRallyWheel({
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
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
