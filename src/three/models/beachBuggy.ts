import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  disposeGeometries,
  extrudeSideProfileX,
} from '../geometryHelpers';
import type { BuiltVehicle } from '../types';

/**
 * Watertight tapered prism between bottom rectangle (y0) and top rectangle (y1).
 */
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
 * Crisp rectangular structural tube/beam connecting two exact 3D points (perfect joints!).
 */
function createBeamBetween(
  p1: [number, number, number],
  p2: [number, number, number],
  thickness: number,
  mat: THREE.Material,
  pad = 0.015
): THREE.Mesh {
  const v1 = new THREE.Vector3(...p1);
  const v2 = new THREE.Vector3(...p2);
  const dir = v2.clone().sub(v1);
  const len = dir.length();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(thickness, thickness, len + pad),
    mat
  );
  mesh.position.copy(v1).add(v2).multiplyScalar(0.5);
  const up = new THREE.Vector3(0, 1, 0);
  const normDir = dir.clone().normalize();
  if (Math.abs(normDir.dot(up)) > 0.99) {
    up.set(1, 0, 0);
  }
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normDir);
  return mesh;
}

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
 * Heavy off-road chevron-lugged tire texture oriented for LatheGeometry UVs
 * (u wraps around wheel circumference, v runs inner lip -> tread -> outer lip).
 */
function createBuggyTreadTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 128;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d');

  if (cctx && bctx) {
    // Deep recessed rubber grooves
    cctx.fillStyle = '#24262b';
    cctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#181818';
    bctx.fillRect(0, 0, w, h);

    // Smooth dark sidewall bands on edges
    cctx.fillStyle = '#36383e';
    cctx.fillRect(0, 0, w, h * 0.14);
    cctx.fillRect(0, h * 0.86, w, h * 0.14);

    // 10 wide staggered chevron dune-buggy paddles matching 10-seg low-poly wheel
    const cols = 10;
    const step = w / cols;
    const midY = h * 0.5;
    const halfGap = h * 0.04;
    const lugW = step * 0.64;
    const slant = step * 0.34;

    const drawLug = (
      ctx: CanvasRenderingContext2D,
      fill: string,
      xBase: number,
      yEdge: number,
      yInner: number,
      slantOffset: number
    ) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(xBase + slantOffset, yEdge);
      ctx.lineTo(xBase + slantOffset + lugW, yEdge);
      ctx.lineTo(xBase + lugW, yInner);
      ctx.lineTo(xBase, yInner);
      ctx.closePath();
      ctx.fill();
    };

    for (let i = -1; i <= cols; i += 1) {
      const x = i * step;
      // Inner chevron lug
      drawLug(cctx, '#494c54', x, h * 0.14, midY - halfGap, -slant);
      drawLug(bctx, '#efefef', x, h * 0.14, midY - halfGap, -slant);

      // Outer staggered chevron lug
      const xs = x + step * 0.5;
      drawLug(cctx, '#494c54', xs, h * 0.86, midY + halfGap, -slant);
      drawLug(bctx, '#efefef', xs, h * 0.86, midY + halfGap, -slant);

      // Chunky shoulder lugs wrapping slightly onto sidewall
      drawLug(cctx, '#3e4148', x, h * 0.07, h * 0.17, -slant * 0.65);
      drawLug(bctx, '#bbbbbb', x, h * 0.07, h * 0.17, -slant * 0.65);
      drawLug(cctx, '#3e4148', xs, h * 0.93, h * 0.83, -slant * 0.65);
      drawLug(bctx, '#bbbbbb', xs, h * 0.93, h * 0.83, -slant * 0.65);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/**
 * Recessed slatted front nose grille vent texture.
 */
function createBuggyGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#474338';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#6c6652';
    for (let y = 14; y <= 76; y += 16) {
      ctx.fillRect(10, y, 236, 8);
    }
    ctx.strokeStyle = '#d8b745';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 90);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sporty beach buggy rear license plate ("BUG-03").
 */
function createBuggyPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2d04e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1f5e5b';
    ctx.lineWidth = 9;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = '#194947';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DUNES 03', 128, 36);
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUG-03', 128, 84);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Wide off-road balloon wheel with deep-dish dark steelie rim (matches reference photo).
 */
function createBuggyWheel(params: {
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
  const rimOuterR = radius * 0.56;
  const rimInnerR = radius * 0.45;
  const shoulderR = radius * 0.94;
  const lipX = halfW * 0.86;

  // Big balloon off-road chevron tire
  const tirePts = [
    new THREE.Vector2(rimOuterR, -lipX),
    new THREE.Vector2(rimOuterR * 1.08, -halfW * 0.98),
    new THREE.Vector2(shoulderR, -halfW),
    new THREE.Vector2(radius * 0.992, -halfW * 0.58),
    new THREE.Vector2(radius, -halfW * 0.22),
    new THREE.Vector2(radius, halfW * 0.22),
    new THREE.Vector2(radius * 0.992, halfW * 0.58),
    new THREE.Vector2(shoulderR, halfW),
    new THREE.Vector2(rimOuterR * 1.08, halfW * 0.98),
    new THREE.Vector2(rimOuterR, lipX),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, segs);
  tireGeo.rotateZ(-Math.PI / 2);
  tireGeo.computeVertexNormals();
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Deep-dish dark gunmetal steelie rim barrel
  const hubX = halfW * 0.56 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.03),
    new THREE.Vector2(rimInnerR, lipX * 1.05),
    new THREE.Vector2(rimInnerR * 0.94, hubX),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Deep recessed dish back disc (6 segs - shaded inside steelie barrel)
  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.96, 24).rotateY(Math.PI / 2),
    rimMat
  );
  backDisc.position.x = hubX - 0.005;
  spinGroup.add(backDisc);

  // Center raised axle hub boss
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.088, 0.06, 16).rotateZ(-Math.PI / 2),
    hubMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

  // Solid rear inner tire back cap (6 segs - hidden facing chassis)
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
 * Vehicle #3: Drift Beach Buggy (باگی ساحلی)
 * Built procedurally to match drift_beach_buggy_1798183371833.jpg:
 * narrow open-wheel turquoise chassis, yellow hood stripe + lower door panels,
 * full external yellow roll cage with dual round roof fog lights, exposed
 * silver rear engine with dual angled exhausts, twin-strut rear wing, and
 * staggered wide chevron off-road tires (fatter/taller rear!).
 * Fixes reference flaws: adds real suspension/axle shafts connecting wheels to
 * chassis, perfectly symmetric roll cage joints, centered hood stripe/grille,
 * symmetric headlight pods + amber turn signals, and complete rear view.
 */
export function buildBeachBuggy(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#35c4b8'),
    roughness: 0.42,
    metalness: 0.14,
    flatShading: true,
  });

  const accentYellow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f0cb48'),
    roughness: 0.44,
    metalness: 0.08,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7bd0'),
    roughness: 0.25,
    metalness: 0.15,
    flatShading: true,
  });

  const chassisDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d3138'),
    roughness: 0.80,
    metalness: 0.22,
    flatShading: true,
  });

  const metalEngine = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4b0be'),
    roughness: 0.30,
    metalness: 0.72,
    flatShading: true,
  });

  const metalDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#535963'),
    roughness: 0.45,
    metalness: 0.58,
    flatShading: true,
  });

  const tread = createBuggyTreadTexture(maxAniso);
  const tireMat = new THREE.MeshStandardMaterial({
    map: tread.map,
    bumpMap: tread.bumpMap,
    bumpScale: 0.045,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3e4148'),
    roughness: 0.42,
    metalness: 0.48,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c2f35'),
    roughness: 0.40,
    metalness: 0.55,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff4d0'),
    emissive: new THREE.Color('#ffc94d'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.0,
  });

  const fogLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe875'),
    emissive: new THREE.Color('#ffbf24'),
    emissiveIntensity: 1.65,
    roughness: 0.20,
    metalness: 0.0,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e0303e'),
    emissive: new THREE.Color('#d11b2a'),
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.05,
  });

  const amberMarker = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f58c28'),
    emissive: new THREE.Color('#ff7b12'),
    emissiveIntensity: 1.15,
    roughness: 0.30,
    metalness: 0.02,
  });

  const grilleTex = createBuggyGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.65,
    metalness: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const plateTex = createBuggyPlateTexture(maxAniso);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.52,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    accentYellow,
    glass,
    chassisDark,
    metalEngine,
    metalDark,
    tireMat,
    rimMat,
    hubMat,
    headlight,
    fogLight,
    taillight,
    amberMarker,
    grilleMat,
    plateMat,
  ];

  const root = new THREE.Group();
  root.name = 'beach_buggy_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  // Aggressive open-wheel staggered beach buggy proportions
  const frontWheelR = 0.32;
  const rearWheelR = 0.375;
  const frontGroundY = frontWheelR;
  const rearGroundY = rearWheelR;
  const frontAxleZ = 0.88;
  const rearAxleZ = -0.82;
  const bodyHalfW = 0.56;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.72;

  // --- 1. NARROW OPEN-WHEEL TURQUOISE CHASSIS TUB + YELLOW ACCENTS ---
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis_tub';

  // Side profile: low sloped nose -> flat beltline -> stubby rear engine deck!
  const tubProfile: Array<[number, number]> = [
    [-1.16, 0.29],
    [-1.24, 0.36],
    [-1.24, 0.68],
    [-1.12, 0.72],
    [0.54, 0.72],
    [1.16, 0.58],
    [1.24, 0.48],
    [1.22, 0.32],
    [1.08, 0.26],
    [-1.08, 0.26],
  ];
  const tubMesh = new THREE.Mesh(extrudeSideProfileX(tubProfile, bodyWidth), bodyPaint);
  tubMesh.name = 'tub_shell';
  chassisGroup.add(tubMesh);

  // Dark underbody skid plate (connects cleanly between front/rear axle bays)
  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.06, 1.98), chassisDark);
  skidPlate.position.set(0, 0.26, -0.02);
  chassisGroup.add(skidPlate);

  // Centered raised yellow hood stripe curving down the nose face!
  const hoodStripeProfile: Array<[number, number]> = [
    [0.52, 0.726],
    [1.165, 0.586],
    [1.25, 0.48],
    [1.23, 0.322],
    [1.16, 0.322],
    [1.16, 0.46],
    [0.52, 0.68],
  ];
  const hoodStripe = new THREE.Mesh(
    extrudeSideProfileX(hoodStripeProfile, 0.56),
    accentYellow
  );
  hoodStripe.name = 'yellow_hood_stripe';
  chassisGroup.add(hoodStripe);

  // Recessed front grille vent cleanly centered inside the yellow nose!
  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.145), grilleMat);
  grilleMesh.position.set(0, 0.405, 1.242);
  grilleMesh.rotation.x = 0.12;
  grilleMesh.name = 'front_grille';
  chassisGroup.add(grilleMesh);

  // Symmetrical yellow side door trapezoid panels + silver door handles!
  const doorProfile: Array<[number, number]> = [
    [-0.44, 0.32],
    [0.44, 0.32],
    [0.56, 0.70],
    [-0.24, 0.70],
  ];
  const doorGeo = extrudeSideProfileX(doorProfile, 0.024);
  const handleGeo = new THREE.BoxGeometry(0.036, 0.032, 0.16);
  for (const side of [1, -1] as const) {
    const doorPanel = new THREE.Mesh(doorGeo, accentYellow);
    doorPanel.position.set(side * (bodyHalfW + 0.008), 0, 0);
    doorPanel.name = side === 1 ? 'door_panel_left' : 'door_panel_right';
    chassisGroup.add(doorPanel);

    const handle = new THREE.Mesh(handleGeo, metalEngine);
    handle.position.set(side * (bodyHalfW + 0.025), 0.62, -0.14);
    handle.name = side === 1 ? 'door_handle_left' : 'door_handle_right';
    chassisGroup.add(handle);
  }

  // Yellow rear license plate ("BUG-03") on rear vertical valance
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.026), chassisDark);
  plateFrame.position.set(0, 0.49, -1.242);
  chassisGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.16), plateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.49, -1.258);
  plateMesh.name = 'rear_plate';
  chassisGroup.add(plateMesh);

  enableShadows(chassisGroup);
  tagExplode(chassisGroup, [0, 0, 0]);
  bodyTiltGroup.add(chassisGroup);
  explodeParts.push(chassisGroup);

  // --- 2. FRONT & REAR SUSPENSION ARMS / AXLES (fixes floating wheels from reference!) ---
  const suspGroup = new THREE.Group();
  suspGroup.name = 'suspension_axles';

  for (const side of [1, -1] as const) {
    // Front upper/lower A-arm links reaching neatly to front hub
    suspGroup.add(
      createBeamBetween([side * 0.48, 0.36, frontAxleZ + 0.07], [side * 0.74, frontGroundY + 0.03, frontAxleZ], 0.052, chassisDark),
      createBeamBetween([side * 0.48, 0.28, frontAxleZ - 0.07], [side * 0.74, frontGroundY - 0.02, frontAxleZ], 0.052, chassisDark)
    );
    // Rear solid axle half-shaft + angled trailing link
    suspGroup.add(
      createBeamBetween([side * 0.46, 0.35, rearAxleZ], [side * 0.76, rearGroundY, rearAxleZ], 0.07, chassisDark),
      createBeamBetween([side * 0.46, 0.31, rearAxleZ + 0.24], [side * 0.74, rearGroundY - 0.02, rearAxleZ], 0.05, metalDark)
    );
  }

  enableShadows(suspGroup);
  tagExplode(suspGroup, [0, -0.18, 0]);
  bodyTiltGroup.add(suspGroup);
  explodeParts.push(suspGroup);

  // --- 3. CABIN GREENHOUSE (tall flat-topped turquoise cabin — no roof cap!) ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.42;
  const cabHalfW0 = 0.55;
  const cabHalfW1 = 0.47;
  const cabFrontZ0 = 0.54;
  const cabFrontZ1 = 0.25;
  const cabRearZ0 = -0.34; // Leaves open rear engine bay!
  const cabRearZ1 = -0.26;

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

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.48, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.01;

  // Front windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.08;
    const tTop = 0.90;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.06;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.055;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tTop) + nZ * faceOffset;
    const ws = new THREE.Mesh(
      createQuadGeometry(
        [-xBot, yBot, zBot],
        [xBot, yBot, zBot],
        [xTop, yTop, zTop],
        [-xTop, yTop, zTop]
      ),
      glass
    );
    ws.name = 'windshield';
    windowsGroup.add(ws);
  }

  // Rear bulkhead window
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.20;
    const tTop = 0.88;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.07;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.065;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tTop) + nZ * faceOffset;
    const rw = new THREE.Mesh(
      createQuadGeometry(
        [xBot, yBot, zBot],
        [-xBot, yBot, zBot],
        [-xTop, yTop, zTop],
        [xTop, yTop, zTop]
      ),
      glass
    );
    rw.name = 'rear_window';
    windowsGroup.add(rw);
  }

  // Side door windows (tall clean periwinkle panes)
  for (const side of [1, -1] as const) {
    const tBot = 0.08;
    const tTop = 0.90;
    const eps = 0.011;
    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.10, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.88, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.88, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.10, eps);
    windowsGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT),
        glass
      )
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.72, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. SIGNATURE EXTERNAL YELLOW ROLL CAGE + ROOF FOG LIGHTS ---
  const cageGroup = new THREE.Group();
  cageGroup.name = 'roll_cage';
  const tubeW = 0.056;

  // Perfectly symmetric left/right cage arches seated flush on cabin corners (zero jutting stubs!)
  const rTopX = 0.43;
  const rDeckX = 0.49;
  const fZ = 0.24;
  const mZ = -0.24;
  const bZ = -0.82;
  const fTopY = 1.50;
  const rTopY = 1.50;
  const deckY = 0.70;

  for (const side of [1, -1] as const) {
    const pFrontRoof: [number, number, number] = [side * rTopX, fTopY, fZ];
    const pFrontBase: [number, number, number] = [side * rTopX, cabY1 - 0.03, fZ];
    const pRearCorner: [number, number, number] = [side * rTopX, rTopY, mZ];
    const pRearDeck: [number, number, number] = [side * rDeckX, deckY, bZ];
    const pMidBase: [number, number, number] = [side * rTopX, cabY1 - 0.03, mZ];

    // Mitered exact tube lengths (pad = 0 on risers, tubeW on horizontal rail for clean flush corners)
    cageGroup.add(
      createBeamBetween(pFrontBase, pFrontRoof, tubeW, accentYellow, 0),
      createBeamBetween(pFrontRoof, pRearCorner, tubeW, accentYellow, tubeW),
      createBeamBetween(pRearCorner, pRearDeck, tubeW, accentYellow, 0.01),
      createBeamBetween(pRearCorner, pMidBase, tubeW, accentYellow, 0)
    );
  }

  // Symmetric roof crossbars (front header + center + rear header + rear deck tie-bar)
  cageGroup.add(
    createBeamBetween([rTopX, fTopY, fZ], [-rTopX, fTopY, fZ], tubeW, accentYellow, tubeW),
    createBeamBetween([rTopX, fTopY, 0.0], [-rTopX, fTopY, 0.0], tubeW * 0.88, accentYellow, 0),
    createBeamBetween([rTopX, rTopY, mZ], [-rTopX, rTopY, mZ], tubeW, accentYellow, tubeW),
    createBeamBetween([rDeckX - 0.025, 1.04, -0.57], [-(rDeckX - 0.025), 1.04, -0.57], tubeW * 0.84, accentYellow, 0)
  );

  // Dual round yellow rally fog lights mounted cleanly beneath/against the front roof header bar
  // (8-seg round dark-metal housing so pods pop cleanly off the yellow bar instead of blurring into it!)
  const fogHousingGeo = new THREE.CylinderGeometry(0.082, 0.074, 0.078, 8).rotateX(Math.PI / 2);
  const fogLensGeo = new THREE.CircleGeometry(0.064, 18);
  for (const side of [1, -1] as const) {
    const housing = new THREE.Mesh(fogHousingGeo, metalDark);
    housing.position.set(side * 0.23, 1.485, fZ + 0.055);
    housing.name = side === 1 ? 'roof_fog_left' : 'roof_fog_right';
    cageGroup.add(housing);

    const lens = new THREE.Mesh(fogLensGeo, fogLight);
    lens.position.set(side * 0.23, 1.485, fZ + 0.096);
    cageGroup.add(lens);
  }

  enableShadows(cageGroup);
  tagExplode(cageGroup, [0, 0.90, 0]);
  bodyTiltGroup.add(cageGroup);
  explodeParts.push(cageGroup);

  // --- 6. EXPOSED REAR SILVER ENGINE BLOCK + DUAL EXHAUST PIPES ---
  const engineGroup = new THREE.Group();
  engineGroup.name = 'rear_engine';

  // Engine lower crankcase block
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.46), metalDark);
  block.position.set(0, 0.84, -0.58);
  engineGroup.add(block);

  // Ribbed silver top plenum / airbox
  const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.40), metalEngine);
  plenum.position.set(0, 1.04, -0.56);
  plenum.name = 'engine_block';
  engineGroup.add(plenum);

  // Cylinder valve cover ribs (3 per bank)
  const ribGeo = new THREE.BoxGeometry(0.11, 0.12, 0.075);
  for (const side of [1, -1] as const) {
    for (const rz of [-0.46, -0.58, -0.70]) {
      const rib = new THREE.Mesh(ribGeo, metalEngine);
      rib.position.set(side * 0.26, 0.91, rz);
      rib.rotation.z = side * 0.35;
      engineGroup.add(rib);
    }
  }

  // Dual angled stubby rear exhaust pipes (grouped so mouth hole sits dead-center!)
  const exhGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.34, 6, 1, true).rotateX(Math.PI / 2);
  const exhHoleGeo = new THREE.CircleGeometry(0.044, 24).rotateY(Math.PI);
  for (const side of [1, -1] as const) {
    const pipeGroup = new THREE.Group();
    pipeGroup.position.set(side * 0.26, 0.80, -0.94);
    pipeGroup.rotation.x = 0.22; // tilts -Z rear tip cleanly UP!
    const pipe = new THREE.Mesh(exhGeo, metalDark);
    pipeGroup.add(pipe);
    const hole = new THREE.Mesh(exhHoleGeo, chassisDark);
    hole.position.z = -0.171;
    pipeGroup.add(hole);
    engineGroup.add(pipeGroup);
  }

  enableShadows(engineGroup);
  tagExplode(engineGroup, [0, 0.36, -0.35]);
  bodyTiltGroup.add(engineGroup);
  explodeParts.push(engineGroup);

  // --- 7. TWIN-STRUT REAR TURQUOISE WING / SPOILER ---
  const wingGroup = new THREE.Group();
  wingGroup.name = 'rear_wing';

  // Angled twin dark-gray wing struts rising from the rear deck
  for (const side of [1, -1] as const) {
    wingGroup.add(
      createBeamBetween([side * 0.28, 0.70, -0.95], [side * 0.34, 1.13, -1.16], 0.06, metalDark)
    );
  }

  // Sleek angled turquoise wing blade
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.062, 0.30), bodyPaint);
  wingBlade.position.set(0, 1.15, -1.18);
  wingBlade.rotation.x = 0.22;
  wingBlade.name = 'wing_blade';
  wingGroup.add(wingBlade);

  // Wing side endplates
  const endplateGeo = new THREE.BoxGeometry(0.042, 0.20, 0.36);
  for (const side of [1, -1] as const) {
    const ep = new THREE.Mesh(endplateGeo, bodyPaint);
    ep.position.set(side * 0.59, 1.15, -1.18);
    ep.rotation.x = 0.14;
    wingGroup.add(ep);
  }

  enableShadows(wingGroup);
  tagExplode(wingGroup, [0, 0.42, -0.68]);
  bodyTiltGroup.add(wingGroup);
  explodeParts.push(wingGroup);

  // --- 8. HEADLIGHT PODS, AMBER MARKERS & RETRO TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Dual proud round headlight pods perched cleanly ON TOP of the sloped front hood cheeks (zero sinking!)
  const podGeo = new THREE.CylinderGeometry(0.108, 0.098, 0.13, 8).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.088, 18);
  const podMountGeo = new THREE.BoxGeometry(0.068, 0.065, 0.08);
  const turnGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.03, 16).rotateX(Math.PI / 2);
  for (const side of [1, -1] as const) {
    // Mounting stalk seated directly into hood slope (y~0.59 at z=1.10) up into pod bottom
    const mount = new THREE.Mesh(podMountGeo, metalDark);
    mount.position.set(side * 0.41, 0.605, 1.10);
    lightsGroup.add(mount);

    const pod = new THREE.Mesh(podGeo, accentYellow);
    pod.position.set(side * 0.41, 0.70, 1.11);
    pod.name = side === 1 ? 'headlight_pod_left' : 'headlight_pod_right';
    lightsGroup.add(pod);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.41, 0.70, 1.178);
    lightsGroup.add(lens);

    // Small round amber turn dot flush on front nose valance beneath each headlight
    const turn = new THREE.Mesh(turnGeo, amberMarker);
    turn.position.set(side * 0.41, 0.41, 1.240);
    lightsGroup.add(turn);
  }

  // Rear retro rectangular taillights flanking the BUG-03 plate
  const tlBezelGeo = new THREE.BoxGeometry(0.24, 0.115, 0.034);
  const tlRedGeo = new THREE.BoxGeometry(0.145, 0.082, 0.03);
  const tlAmberGeo = new THREE.BoxGeometry(0.06, 0.082, 0.03);
  for (const side of [1, -1] as const) {
    const cx = side * 0.37;
    const bezel = new THREE.Mesh(tlBezelGeo, chassisDark);
    bezel.position.set(cx, 0.50, -1.242);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.position.set(cx - side * 0.032, 0.50, -1.254);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.position.set(cx + side * 0.076, 0.50, -1.254);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.05, 0.58]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 9. STAGGERED OPEN-WHEEL OFF-ROAD TIRES (flat bottom flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    y: number;
    z: number;
    radius: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.80, y: frontGroundY, z: frontAxleZ, radius: frontWheelR, width: 0.28, dish: 0.095, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.80, y: frontGroundY, z: frontAxleZ, radius: frontWheelR, width: 0.28, dish: 0.095, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.86, y: rearGroundY, z: rearAxleZ, radius: rearWheelR, width: 0.37, dish: 0.13, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.86, y: rearGroundY, z: rearAxleZ, radius: rearWheelR, width: 0.37, dish: 0.13, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createBuggyWheel({
      radius: wp.radius,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMat,
      rimMat,
      hubMat,
    });
    wheelGroup.name = wp.name;
    wheelGroup.position.set(wp.x, wp.y, wp.z);
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.62 : -0.62, 0, wp.isFront ? 0.18 : -0.18]);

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
    headlightMaterials: [headlight, fogLight],
    taillightMaterials: [taillight],
    markerMaterials: [amberMarker],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      fogLight.emissiveIntensity = enabled ? 1.65 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.4 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.15 : 0.05;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      tread.map.dispose();
      tread.bumpMap.dispose();
      grilleTex.dispose();
      plateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
