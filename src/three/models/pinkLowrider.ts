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
 * Retro horizontal chrome eggcrate grille texture for the classic lowrider nose.
 */
function createChromeGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark recessed backing behind bright chrome bars
    ctx.fillStyle = '#4f5158';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle horizontal chrome bars (4 rows)
    ctx.fillStyle = '#dce0e6';
    for (const y of [10, 38, 66, 94, 118]) {
      ctx.fillRect(0, y, 512, 9);
    }

    // Crisp vertical chrome eggcrate dividers
    ctx.fillStyle = '#cbd0d8';
    for (let x = 28; x < 512; x += 36) {
      ctx.fillRect(x, 0, 5, 128);
    }

    // Bright chrome outer frame
    ctx.strokeStyle = '#e6eaf0';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 114);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cheerful retro floral pinstripe band decal for the pink lowrider doors!
 */
function createFloralStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Multi-tone lowrider horizontal pinstriping band
    ctx.fillStyle = '#c8c8d0';
    ctx.fillRect(0, 26, w, 6);
    ctx.fillStyle = '#e89b44';
    ctx.fillRect(0, 36, w, 12);
    ctx.fillStyle = '#e8c456';
    ctx.fillRect(0, 52, w, 6);
    ctx.fillStyle = '#c8c8d0';
    ctx.fillRect(0, 62, w, 5);

    const drawFlower = (cx: number, cy: number, r: number, petalColor: string, centerColor: string) => {
      ctx.fillStyle = petalColor;
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r * 0.65, cy + Math.sin(a) * r * 0.65, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = centerColor;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawLeaf = (cx: number, cy: number, rx: number, ry: number, angle: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = '#6db36b';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Leaves tucked along the pinstripe
    drawLeaf(125, 34, 14, 6, -0.45);
    drawLeaf(178, 56, 13, 6, 0.35);
    drawLeaf(288, 38, 12, 5, -0.4);
    drawLeaf(365, 58, 14, 6, 0.4);
    drawLeaf(442, 34, 12, 5, -0.3);

    // Classic retro daisy/hibiscus flowers matching the reference photo
    drawFlower(86, 48, 22, '#f0cb48', '#d97828');
    drawFlower(218, 46, 14, '#7dd0a8', '#f0cb48');
    drawFlower(322, 46, 17, '#f2db66', '#e07036');
    drawFlower(412, 48, 13, '#ffe3e8', '#f0cb48');
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dense mirror-chrome radial wire-spoke lowrider wheel texture (36 spokes + knock-off spinner!).
 */
function createWireSpokeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    // Deep dark brake-drum void behind shiny wire spokes
    ctx.fillStyle = '#20242b';
    ctx.fillRect(0, 0, size, size);

    // Outer chrome rim ring
    ctx.strokeStyle = '#dde2ea';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(c, c, 114, 0, Math.PI * 2);
    ctx.stroke();

    // 32 fine bright chrome wire spokes (criss-cross shine!)
    ctx.strokeStyle = '#cfd5df';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI * 2) / 32;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 28, c + Math.sin(a) * 28);
      ctx.lineTo(c + Math.cos(a + 0.08) * 112, c + Math.sin(a + 0.08) * 112);
      ctx.stroke();
    }

    // Center bright chrome ring
    ctx.fillStyle = '#b9c0cc';
    ctx.beginPath();
    ctx.arc(c, c, 34, 0, Math.PI * 2);
    ctx.fill();

    // Classic 3-wing chrome knock-off spinner
    ctx.strokeStyle = '#eef2f7';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 - Math.PI / 6;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(a) * 32, c + Math.sin(a) * 32);
      ctx.stroke();
    }

    ctx.fillStyle = '#737a87';
    ctx.beginPath();
    ctx.arc(c, c, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vintage California-inspired lowrider rear plate ("CRUISER / LOW-08").
 */
function createLowriderPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2ead4';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#e05895';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#e05895';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CRUISER', 128, 32);
    ctx.fillStyle = '#202634';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('LOW-08', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ultra-deep shiny chrome wire-spoke lowrider wheel (flat bottom grounded at y = 0).
 */
function createLowriderWheel(params: {
  radius: number;
  width: number;
  dishDepth: number;
  side: 'left' | 'right';
  tireMat: THREE.Material;
  chromeMat: THREE.Material;
  spokeMat: THREE.Material;
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const { radius, width, dishDepth, side, tireMat, chromeMat, spokeMat } = params;
  const segs = 24;

  const wheelGroup = new THREE.Group();
  wheelGroup.name = `wheel_${side}`;
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const halfW = width / 2;
  const rimOuterR = radius * 0.72;
  const rimInnerR = radius * 0.62;
  const shoulderR = radius * 0.96;
  const lipX = halfW * 0.88;

  // Low-profile stretched tire (5-point outer profile, saves 80 hidden inner tris)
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

  // Ultra-deep mirror-chrome dish outer barrel
  const hubX = halfW * 0.56 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.05),
    new THREE.Vector2(rimInnerR, lipX * 1.08),
    new THREE.Vector2(rimInnerR * 0.96, hubX),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, chromeMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Dense 32-spoke chrome wire wheel disc recessed deep inside barrel
  const spokeDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.98, 24).rotateY(Math.PI / 2),
    spokeMat
  );
  spokeDisc.position.x = hubX - 0.002;
  spinGroup.add(spokeDisc);

  // Tiny center chrome spinner cap boss
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.048, 0.042, 16, 1, true).rotateZ(-Math.PI / 2),
    chromeMat
  );
  hubCap.position.x = hubX + 0.020;
  spinGroup.add(hubCap);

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
 * Vehicle #8: Drift Pink Lowrider (لورایدر صورتی)
 * Matched to drift_pink_lowrider_1798183369065.jpg:
 * slammed long & wide '64-style cruiser in hot pink with vintage cream vinyl
 * roof, quad round headlights in chrome bezels flanking wide horizontal chrome
 * eggcrate grille, sculpted chrome bumpers with override guards, floral
 * pinstripe door livery, ultra-deep mirror-chrome wire-spoke wheels, and
 * finished triple-round '64 Impala rear taillights + LOW-08 plate + twin pipes.
 * Fixes subtle reference flaw: symmetric A-pillar-mounted chrome side mirrors.
 */
export function buildPinkLowrider(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#e85f9d'),
    roughness: 0.34,
    metalness: 0.14,
    flatShading: true,
  });

  const creamRoof = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eae3cc'),
    roughness: 0.62,
    metalness: 0.02,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.15,
    flatShading: true,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8dde6'),
    roughness: 0.20,
    metalness: 0.86,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d3138'),
    roughness: 0.82,
    metalness: 0.14,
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

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eceae2'),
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
    emissiveIntensity: 1.45,
    roughness: 0.24,
    metalness: 0.05,
  });

  const reverseLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f4f6fa'),
    emissive: new THREE.Color('#e8edf5'),
    emissiveIntensity: 0.65,
    roughness: 0.24,
    metalness: 0.05,
  });

  const grilleTex = createChromeGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.26,
    metalness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const floralTex = createFloralStripeTexture(maxAniso);
  const floralMat = new THREE.MeshStandardMaterial({
    map: floralTex,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.46,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const wireTex = createWireSpokeTexture(maxAniso);
  const wireMat = new THREE.MeshStandardMaterial({
    map: wireTex,
    roughness: 0.24,
    metalness: 0.78,
  });

  const rearPlateTex = createLowriderPlateTexture(maxAniso);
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
    creamRoof,
    glass,
    chrome,
    darkTrim,
    wheelWell,
    tireMat,
    plateWhite,
    headlight,
    taillight,
    reverseLight,
    grilleMat,
    floralMat,
    wireMat,
    rearPlateMat,
  ];

  const root = new THREE.Group();
  root.name = 'pink_lowrider_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelR = 0.27;
  const wheelGroundY = wheelR;
  const frontAxleZ = 1.06;
  const rearAxleZ = -1.04;
  const bodyHalfW = 0.74;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.61;

  // --- 1. LONG, SLAMMED '64 CRUISER HULL (with center hood & trunk crease ribs!) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';

  const hullProfile: Array<[number, number]> = [
    // Low long rear deck
    [-1.60, 0.14],
    [-1.66, 0.20],
    [-1.66, 0.56],
    [-1.58, 0.61],
    // Long low beltline
    [0.54, 0.62],
    // Long flat sleek hood sloping gently down to classic brow
    [1.58, 0.56],
    [1.66, 0.50],
    [1.66, 0.20],
    [1.60, 0.14],
    // Front wheel well cutout
    [1.38, 0.14],
    [1.34, 0.39],
    [1.22, 0.53],
    [1.06, 0.56],
    [0.90, 0.53],
    [0.78, 0.39],
    [0.74, 0.14],
    // Very long slammed rocker sill
    [-0.72, 0.14],
    // Rear wheel well cutout
    [-0.76, 0.39],
    [-0.88, 0.53],
    [-1.04, 0.56],
    [-1.20, 0.53],
    [-1.32, 0.39],
    [-1.36, 0.14],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Subtle center hood crease rib (iconic '64 Impala detail!)
  const hoodRib = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.96), bodyPaint);
  hoodRib.position.set(0, 0.598, 1.08);
  hoodRib.rotation.x = 0.058;
  lowerBodyGroup.add(hoodRib);

  // Subtle center trunk deck crease rib
  const trunkRib = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.62), bodyPaint);
  trunkRib.position.set(0, 0.598, -1.26);
  trunkRib.rotation.x = -0.025;
  lowerBodyGroup.add(trunkRib);

  // Dark inner wheel-well liner core (sized safely inside long sloped hood/trunk)
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.30, 2.94), wheelWell);
  innerCore.position.set(0, 0.31, 0.01);
  lowerBodyGroup.add(innerCore);

  // Retro floral pinstripe door bands + rear chrome quarter molding!
  const floralGeo = new THREE.PlaneGeometry(1.42, 0.21);
  const qTrimGeo = new THREE.PlaneGeometry(0.28, 0.045);
  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const xOut = side * (bodyHalfW + 0.005);

    const floral = new THREE.Mesh(floralGeo, floralMat);
    floral.rotation.y = rotY;
    floral.position.set(xOut, 0.39, 0.02);
    floral.name = side === 1 ? 'floral_left' : 'floral_right';
    lowerBodyGroup.add(floral);

    const qTrim = new THREE.Mesh(qTrimGeo, chrome);
    qTrim.rotation.y = rotY;
    qTrim.position.set(xOut, 0.41, -1.50);
    lowerBodyGroup.add(qTrim);
  }

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. SLEEK SWEPT WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.305,
    outerRadius: 0.415,
    topFlat: 0.37,
    bottomY: -0.105,
    width: 0.145,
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
  tagExplode(fendersGroup, [0, 0.13, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  // --- 3. LOW VINTAGE CREAM VINYL LANDAU ROOF ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_vinyl_roof';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.07;
  const cabHalfW0 = 0.70;
  const cabHalfW1 = 0.59;
  const cabFrontZ0 = 0.56;
  const cabFrontZ1 = 0.24;
  const cabRearZ0 = -0.94;
  const cabRearZ1 = -0.60;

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
    creamRoof
  );
  cabinMesh.name = 'cabin_shell';
  cabinGroup.add(cabinMesh);

  // Subtle softly crowned low-poly roof cap for classic padded vinyl-top look
  const roofCrown = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY1 - 0.002,
      y1: cabY1 + 0.055,
      halfW0: cabHalfW1,
      halfW1: cabHalfW1 - 0.08,
      zFront0: cabFrontZ1,
      zFront1: cabFrontZ1 - 0.08,
      zRear0: cabRearZ1,
      zRear1: cabRearZ1 + 0.08,
    }),
    creamRoof
  );
  cabinGroup.add(roofCrown);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.48, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. PERIWINKLE WINDOWS + SLEEK CHROME WINDOW TRIM ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';
  const faceOffset = 0.01;

  // Sloped front windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.08;
    const tTop = 0.88;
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
    const tBot = 0.12;
    const tTop = 0.86;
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

  // Sleek 2-pane lowrider side glass divided by thin chrome center post + beltline chrome trim
  for (const side of [1, -1] as const) {
    const tBot = 0.09;
    const tTop = 0.86;
    const eps = 0.011;

    // Front door glass
    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.08, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.56, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.62, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.11, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT), glass)
    );

    // Rear quarter glass
    const rFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.60, eps);
    const rRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.90, eps);
    const rRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.89, eps);
    const rFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.66, eps);
    windowsGroup.add(
      new THREE.Mesh(side === 1 ? createQuadGeometry(rFL, rRL, rRT, rFT) : createQuadGeometry(rRL, rFL, rFT, rRT), glass)
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.74, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. WIDE CHROME EGGCRATE GRILLE, SCULPTED BUMPERS, PLATES ("LOW-08") & EXHAUSTS ---
  const chromeGroup = new THREE.Group();
  chromeGroup.name = 'chrome_bumpers_and_grille';

  // Wide horizontal chrome eggcrate grille
  const grilleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.165), grilleMat);
  grilleMesh.position.set(0, 0.39, 1.666);
  grilleMesh.name = 'front_grille';
  chromeGroup.add(grilleMesh);

  // Sculpted chunky chrome front bumper + override guards
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.095, 0.14), chrome);
  frontBumper.position.set(0, 0.245, 1.68);
  chromeGroup.add(frontBumper);

  const guardGeo = new THREE.BoxGeometry(0.088, 0.135, 0.155);
  for (const side of [1, -1] as const) {
    const fGuard = new THREE.Mesh(guardGeo, chrome);
    fGuard.position.set(side * 0.42, 0.255, 1.695);
    chromeGroup.add(fGuard);

    const rGuard = new THREE.Mesh(guardGeo, chrome);
    rGuard.position.set(side * 0.46, 0.255, -1.695);
    chromeGroup.add(rGuard);
  }

  // Blank crisp white lower front plate between chrome bumper guards
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.095, 0.024), plateWhite);
  frontPlate.position.set(0, 0.24, 1.752);
  chromeGroup.add(frontPlate);

  // Sculpted chrome rear bumper
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.095, 0.14), chrome);
  rearBumper.position.set(0, 0.245, -1.68);
  chromeGroup.add(rearBumper);

  // Rear lowrider plate ("CRUISER / LOW-08")
  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.024), darkTrim);
  plateFrame.position.set(0, 0.44, -1.664);
  chromeGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.15), rearPlateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.44, -1.678);
  plateMesh.name = 'rear_plate';
  chromeGroup.add(plateMesh);

  // Twin sleek chrome exhaust pipes tucked under rear bumper
  const exhGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.24, 7, 1, true).rotateX(Math.PI / 2);
  const exhHoleGeo = new THREE.CircleGeometry(0.044, 7).rotateY(Math.PI);
  for (const side of [1, -1] as const) {
    const exhGroup = new THREE.Group();
    exhGroup.position.set(side * 0.48, 0.16, -1.67);
    const pipe = new THREE.Mesh(exhGeo, chrome);
    exhGroup.add(pipe);
    const hole = new THREE.Mesh(exhHoleGeo, wheelWell);
    hole.position.z = -0.121;
    exhGroup.add(hole);
    chromeGroup.add(exhGroup);
  }

  enableShadows(chromeGroup);
  tagExplode(chromeGroup, [0, -0.05, 0.46]);
  bodyTiltGroup.add(chromeGroup);
  explodeParts.push(chromeGroup);

  // --- 6. QUAD ROUND FRONT HEADLIGHTS & TRIPLE-ROUND '64 IMPALA TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Iconic chrome quad headlight rectangular surround housings + 4 round glowing lamps
  const quadBezelGeo = new THREE.BoxGeometry(0.34, 0.165, 0.036);
  const hlLensGeo = new THREE.CircleGeometry(0.068, 18);
  for (const side of [1, -1] as const) {
    const cx = side * 0.56;
    const housing = new THREE.Mesh(quadBezelGeo, chrome);
    housing.position.set(cx, 0.39, 1.662);
    lightsGroup.add(housing);

    const innerX = cx - side * 0.082;
    const outerX = cx + side * 0.082;

    const innerLens = new THREE.Mesh(hlLensGeo, headlight);
    innerLens.position.set(innerX, 0.39, 1.682);
    innerLens.name = side === 1 ? 'headlight_inner_left' : 'headlight_inner_right';
    lightsGroup.add(innerLens);

    const outerLens = new THREE.Mesh(hlLensGeo, headlight);
    outerLens.position.set(outerX, 0.39, 1.682);
    outerLens.name = side === 1 ? 'headlight_outer_left' : 'headlight_outer_right';
    lightsGroup.add(outerLens);
  }

  // Iconic '64 Impala triple-round rear taillights (red, red, white reverse inner!)
  const tlBarGeo = new THREE.BoxGeometry(0.46, 0.145, 0.028);
  const tlRingGeo = new THREE.CircleGeometry(0.058, 18);
  const tlDotGeo = new THREE.CircleGeometry(0.048, 18);
  for (const side of [1, -1] as const) {
    const cx = side * 0.48;
    const bar = new THREE.Mesh(tlBarGeo, chrome);
    bar.position.set(cx, 0.44, -1.662);
    lightsGroup.add(bar);

    for (let i = 0; i < 3; i++) {
      const lx = cx + side * (i - 1) * 0.14;
      const ring = new THREE.Mesh(tlRingGeo, darkTrim);
      ring.rotation.y = Math.PI;
      ring.position.set(lx, 0.44, -1.678);
      lightsGroup.add(ring);

      const dot = new THREE.Mesh(tlDotGeo, i === 0 ? reverseLight : taillight);
      dot.rotation.y = Math.PI;
      dot.position.set(lx, 0.44, -1.682);
      if (i === 1) {
        dot.name = side === 1 ? 'taillight_left' : 'taillight_right';
      }
      lightsGroup.add(dot);
    }
  }

  tagExplode(lightsGroup, [0, 0.04, 0.62]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 7. SYMMETRIC CHROME SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.11, 0.024, 0.030);
  const capGeo = new THREE.BoxGeometry(0.10, 0.064, 0.052);
  const mGlassGeo = new THREE.PlaneGeometry(0.078, 0.046);
  const handleGeo = new THREE.BoxGeometry(0.032, 0.026, 0.16);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.70, 0.665, 0.39);

    const stalk = new THREE.Mesh(stalkGeo, chrome);
    stalk.position.set(side * 0.05, -0.014, 0);
    stalk.rotation.z = side * 0.32;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, chrome);
    cap.position.set(side * 0.105, 0.018, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, glass);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.105, 0.018, -0.028);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    const handle = new THREE.Mesh(handleGeo, chrome);
    handle.position.set(side * (bodyHalfW + 0.012), 0.545, -0.18);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.12]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 8. MIRROR-CHROME DEEP-DISH WIRE-SPOKE WHEELS (flat bottom flush at y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.77, z: frontAxleZ, width: 0.25, dish: 0.095, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.77, z: frontAxleZ, width: 0.25, dish: 0.095, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.78, z: rearAxleZ, width: 0.265, dish: 0.108, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.78, z: rearAxleZ, width: 0.265, dish: 0.108, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createLowriderWheel({
      radius: wheelR,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMat,
      chromeMat: chrome,
      spokeMat: wireMat,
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
    taillightMaterials: [taillight, reverseLight],
    markerMaterials: [],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      headlight.emissiveIntensity = enabled ? 1.55 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.45 : 0.1;
      reverseLight.emissiveIntensity = enabled ? 0.65 : 0.05;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      grilleTex.dispose();
      floralTex.dispose();
      wireTex.dispose();
      rearPlateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
