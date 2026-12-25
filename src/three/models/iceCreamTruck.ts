import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  createWidebodyFenderGeometry,
  disposeGeometries,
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

/**
 * Procedural waffle cone criss-cross diamond texture (warm golden tan).
 */
function createWaffleConeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e7bf76';
    ctx.fillRect(0, 0, size, size);

    const step = 32;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#b9833d';
    ctx.beginPath();
    for (let i = -size; i <= size * 2; i += step) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i, 0);
      ctx.lineTo(i - size, size);
    }
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#f5da9d';
    ctx.beginPath();
    for (let i = -size; i <= size * 2; i += step) {
      ctx.moveTo(i + 4, 0);
      ctx.lineTo(i + size + 4, size);
      ctx.moveTo(i - 4, 0);
      ctx.lineTo(i - size - 4, size);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp 6-stripe pastel awning texture (pink, cream, mint, pink, cream, mint).
 */
function createPastelAwningTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const colors = ['#eba0bc', '#efe9c8', '#8fe0c6', '#eba0bc', '#efe9c8', '#8fe0c6'];
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width / colors.length;
    for (let i = 0; i < colors.length; i += 1) {
      ctx.fillStyle = colors[i];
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
 * Classic warm silver/off-white vertical-slatted front grille (7 slats / 8 dark slots).
 */
function createGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#534f4c';
    ctx.fillRect(0, 0, 256, 176);
    ctx.strokeStyle = '#cfc9be';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 240, 160);
    const slats = 7;
    const step = 224 / (slats + 1);
    ctx.fillStyle = '#dbd5ca';
    for (let i = 1; i <= slats; i += 1) {
      ctx.fillRect(Math.round(16 + i * step - 7), 14, 14, 148);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean pastel cream & mint license plate texture ("ICE CREAM / ICE-14").
 */
function createIcePlateTexture(maxAnisotropy: number, showHeader: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f3f1ea';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#7fc6b1';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    if (showHeader) {
      ctx.fillStyle = '#e795b4';
      ctx.fillRect(10, 10, 236, 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ICE CREAM', 128, 32);
      ctx.fillStyle = '#2d3b37';
      ctx.font = 'bold 54px Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('ICE-14', 128, 86);
    } else {
      ctx.fillStyle = '#3b4a46';
      ctx.font = 'bold 58px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ICE-14', 128, 66);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lean chunky deep-dish wheel (8-sided LatheGeometry grounded flush at y = wheelR).
 */
function createIceWheel(params: {
  radius: number;
  width: number;
  dishDepth: number;
  side: 'left' | 'right';
  tireMat: THREE.Material;
  rimMat: THREE.Material;
  hubMat: THREE.Material;
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const { radius, width, dishDepth, side, tireMat, rimMat, hubMat } = params;
  const hw = width / 2;
  const segs = 24;

  const wheelGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const rimOuterR = radius * 0.635;
  const rimInnerR = radius * 0.55;
  const lipX = hw * 0.92;
  // Open 4-point low-poly tire tread + sidewalls (~48 tris per tire)
  const tirePts = [
    new THREE.Vector2(rimOuterR * 0.985, -lipX),
    new THREE.Vector2(radius * 0.96, -hw),
    new THREE.Vector2(radius, -hw * 0.55),
    new THREE.Vector2(radius, hw * 0.55),
    new THREE.Vector2(radius * 0.96, hw),
    new THREE.Vector2(rimOuterR * 0.985, lipX),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, segs);
  tireGeo.rotateZ(-Math.PI / 2);
  spinGroup.add(new THREE.Mesh(tireGeo, tireMat));

  // Solid inward-facing deep-dish rim lip & barrel
  const hubX = lipX * 0.85 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.02),
    new THREE.Vector2(rimInnerR, lipX * 1.04),
    new THREE.Vector2(rimInnerR * 0.95, hubX - 0.004),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  spinGroup.add(new THREE.Mesh(rimGeo, rimMat));

  // Outer recessed rim face disc overlapping rim inner barrel cleanly
  const discGeo = new THREE.CircleGeometry(rimInnerR * 0.99, segs);
  discGeo.rotateY(Math.PI / 2);
  const discMesh = new THREE.Mesh(discGeo, rimMat);
  discMesh.position.x = hubX;
  spinGroup.add(discMesh);

  // Raised hexagonal lug cap
  const hubGeo = new THREE.CylinderGeometry(rimInnerR * 0.36, rimInnerR * 0.44, 0.055, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  hubMesh.position.x = hubX + 0.022;
  spinGroup.add(hubMesh);

  // Inner tire back cap so wheel is solid from underneath
  const backGeo = new THREE.CircleGeometry(rimOuterR * 1.02, segs);
  backGeo.rotateY(-Math.PI / 2);
  const backMesh = new THREE.Mesh(backGeo, tireMat);
  backMesh.position.x = -lipX;
  spinGroup.add(backMesh);

  if (side === 'right') {
    spinGroup.rotation.y = Math.PI;
  }

  return { wheelGroup, spinGroup };
}

export function buildIceCreamTruck(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;
  const baseMintHex = options?.paintHex ?? '#8fe0c6';

  const waffleTex = createWaffleConeTexture(maxAniso);
  const awningTex = createPastelAwningTexture(maxAniso);
  const grilleTex = createGrilleTexture(maxAniso);
  const frontPlateTex = createIcePlateTexture(maxAniso, false);
  const rearPlateTex = createIcePlateTexture(maxAniso, true);
  const textures: THREE.Texture[] = [waffleTex, awningTex, grilleTex, frontPlateTex, rearPlateTex];

  // --- Materials ---
  const mintPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseMintHex),
    roughness: 0.46,
    metalness: 0.04,
    flatShading: true,
  });
  const creamPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#efe9c8'),
    roughness: 0.48,
    metalness: 0.03,
    flatShading: true,
  });
  const pinkStripe = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eba0bc'),
    roughness: 0.46,
    metalness: 0.03,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const awningMat = new THREE.MeshStandardMaterial({
    map: awningTex,
    roughness: 0.5,
    metalness: 0.02,
    flatShading: true,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7f94d8'),
    roughness: 0.22,
    metalness: 0.14,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const silverTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#bbb9b5'),
    roughness: 0.44,
    metalness: 0.28,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bumperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a6a4a0'),
    roughness: 0.48,
    metalness: 0.34,
    flatShading: true,
  });
  const darkSeam = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5f5c58'),
    roughness: 0.72,
    metalness: 0.1,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const waffleMat = new THREE.MeshStandardMaterial({
    map: waffleTex,
    roughness: 0.68,
    metalness: 0.02,
    flatShading: true,
  });
  const strawberryScoopMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eb93b7'),
    roughness: 0.5,
    metalness: 0.02,
    flatShading: true,
  });
  const vanillaScoopMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef1f4'),
    roughness: 0.52,
    metalness: 0.02,
    flatShading: true,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.5,
    metalness: 0.22,
    flatShading: true,
  });
  const frontPlateMat = new THREE.MeshStandardMaterial({
    map: frontPlateTex,
    roughness: 0.48,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const rearPlateMat = new THREE.MeshStandardMaterial({
    map: rearPlateTex,
    roughness: 0.48,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff5d6'),
    emissive: new THREE.Color('#ffd97a'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.05,
    flatShading: true,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#de3434'),
    emissive: new THREE.Color('#c91818'),
    emissiveIntensity: 0.9,
    roughness: 0.24,
    metalness: 0.08,
    flatShading: true,
  });
  const amberMarkerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f5a638'),
    emissive: new THREE.Color('#db8114'),
    emissiveIntensity: 0.48,
    roughness: 0.28,
    metalness: 0.05,
    flatShading: true,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#474543'),
    roughness: 0.86,
    metalness: 0.06,
    flatShading: true,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b6b5b2'),
    roughness: 0.36,
    metalness: 0.42,
    flatShading: true,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d2d1ce'),
    roughness: 0.32,
    metalness: 0.48,
    flatShading: true,
  });
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f737a'),
    roughness: 0.48,
    metalness: 0.56,
    flatShading: true,
  });
  const underbodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#303338'),
    roughness: 0.9,
    metalness: 0.08,
    flatShading: true,
  });

  const allMaterials: THREE.Material[] = [
    mintPaint,
    creamPaint,
    pinkStripe,
    awningMat,
    glass,
    silverTrim,
    bumperMat,
    darkSeam,
    waffleMat,
    strawberryScoopMat,
    vanillaScoopMat,
    grilleMat,
    frontPlateMat,
    rearPlateMat,
    headlightMat,
    taillightMat,
    amberMarkerMat,
    tireMat,
    rimMat,
    hubMat,
    exhaustMat,
    underbodyMat,
  ];

  // --- Proportions (short wide boxy pastel step-van matching photo) ---
  const bodyWidth = 1.48;
  const bodyHalfW = bodyWidth / 2; // 0.74
  const rearZ = -1.56;
  const frontZ = 1.50;
  const cabFrontBaseZ = 0.86;
  const cabFrontTopZ = 0.56;
  const roofBottomY = 1.44;
  const roofTopY = 1.56;
  const beltMintTopY = 0.51;
  const stripeTopY = 0.60;
  const hoodRearY = 0.85;
  const hoodFrontY = 0.76;
  const underY = 0.17;

  const frontAxleZ = 0.96;
  const rearAxleZ = -1.04;
  const wheelR = 0.255;
  const wheelWidth = 0.21;
  const wheelTrackX = 0.765;
  const wheelGroundY = wheelR; // 8-seg LatheGeometry rotated -PI/2 around Z grounds flush at 0.0000

  const root = new THREE.Group();
  root.name = 'ice_cream_truck_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];

  // --- 1. Lower Mint Body & Sloped Front Hood ---
  const lowerGroup = new THREE.Group();
  lowerGroup.name = 'lower_body';
  tagExplode(lowerGroup, [0, -0.06, 0]);
  bodyTiltGroup.add(lowerGroup);
  explodeParts.push(lowerGroup);

  // Underbody pan
  const floorPan = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWidth - 0.12, frontZ - rearZ - 0.1),
    underbodyMat
  );
  floorPan.rotation.x = Math.PI / 2;
  floorPan.position.set(0, underY - 0.002, (frontZ + rearZ) / 2);
  lowerGroup.add(floorPan);

  // Lower mint skirt box
  const mintSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth, beltMintTopY - underY, frontZ - rearZ),
    mintPaint
  );
  mintSkirt.position.set(0, (underY + beltMintTopY) / 2, (frontZ + rearZ) / 2);
  lowerGroup.add(mintSkirt);

  // Front cream nose block above mint skirt (sloped hood top)
  const hoodSlopeGeo = new THREE.BufferGeometry();
  {
    const xL = -bodyHalfW;
    const xR = bodyHalfW;
    const zB = cabFrontBaseZ;
    const zF = frontZ;
    const y0 = beltMintTopY;
    const yB = hoodRearY;
    const yF = hoodFrontY;
    const v = [
      [xR, y0, zF],
      [xL, y0, zF],
      [xL, y0, zB],
      [xR, y0, zB],
      [xR, yF, zF],
      [xL, yF, zF],
      [xL, yB, zB],
      [xR, yB, zB],
    ];
    const quads: Array<[number, number, number, number]> = [
      [1, 0, 4, 5],
      [0, 3, 7, 4],
      [2, 1, 5, 6],
      [5, 4, 7, 6],
    ];
    const pos: number[] = [];
    for (const [a, b, c, d] of quads) {
      pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
    }
    hoodSlopeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hoodSlopeGeo.computeVertexNormals();
  }
  const hoodBlock = new THREE.Mesh(hoodSlopeGeo, creamPaint);
  hoodBlock.name = 'front_hood';
  lowerGroup.add(hoodBlock);

  // --- 2. Upper Cream Cargo Box, Pink Waist Stripe & Mint Roof ---
  const upperGroup = new THREE.Group();
  upperGroup.name = 'upper_body';
  tagExplode(upperGroup, [0, 0.24, 0]);
  bodyTiltGroup.add(upperGroup);
  explodeParts.push(upperGroup);

  const upperShape = new THREE.BufferGeometry();
  {
    const xL = -bodyHalfW;
    const xR = bodyHalfW;
    const zR = rearZ;
    const zFB = cabFrontBaseZ;
    const zFT = cabFrontTopZ;
    const y0 = beltMintTopY;
    const y1 = roofBottomY;
    const v = [
      [xR, y0, zFB],
      [xL, y0, zFB],
      [xL, y0, zR],
      [xR, y0, zR],
      [xR, y1, zFT],
      [xL, y1, zFT],
      [xL, y1, zR],
      [xR, y1, zR],
    ];
    const quads: Array<[number, number, number, number]> = [
      [1, 0, 4, 5],
      [3, 2, 6, 7],
      [0, 3, 7, 4],
      [2, 1, 5, 6],
      [5, 4, 7, 6],
    ];
    const pos: number[] = [];
    for (const [a, b, c, d] of quads) {
      pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
    }
    upperShape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    upperShape.computeVertexNormals();
  }
  const upperBodyMesh = new THREE.Mesh(upperShape, creamPaint);
  upperBodyMesh.name = 'cargo_and_cab_shell';
  upperGroup.add(upperBodyMesh);

  // Pastel pink waist stripe (clean PlaneGeometry decals with polygonOffset)
  const stripeH = stripeTopY - beltMintTopY; // 0.09
  const stripeY = (beltMintTopY + stripeTopY) / 2; // 0.555
  const rearStripe = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWidth, stripeH),
    pinkStripe
  );
  rearStripe.rotation.y = Math.PI;
  rearStripe.position.set(0, stripeY, rearZ - 0.004);
  upperGroup.add(rearStripe);

  for (const side of [1, -1] as const) {
    const cargoStripe = new THREE.Mesh(new THREE.PlaneGeometry(1.54, stripeH), pinkStripe);
    cargoStripe.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    cargoStripe.position.set(side * (bodyHalfW + 0.004), stripeY, -0.79);
    upperGroup.add(cargoStripe);

    const noseStripe = new THREE.Mesh(new THREE.PlaneGeometry(1.0, stripeH), pinkStripe);
    noseStripe.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    noseStripe.position.set(side * (bodyHalfW + 0.004), stripeY, 1.00);
    upperGroup.add(noseStripe);
  }

  // Flat mint overhanging roof slab
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth + 0.03, roofTopY - roofBottomY, cabFrontTopZ - rearZ + 0.04),
    mintPaint
  );
  roofCap.position.set(0, (roofBottomY + roofTopY) / 2, (cabFrontTopZ + rearZ) / 2 + 0.01);
  roofCap.name = 'mint_roof_cap';
  upperGroup.add(roofCap);

  // --- 3. Widebody Fenders (4 crisp 3-segment chamfered mint arches) ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';
  tagExplode(fendersGroup, [0, 0.08, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.28,
    outerRadius: 0.40,
    width: 0.19,
    topFlat: 0.34,
    bottomY: underY - wheelGroundY,
    segments: 12,
  });

  for (const [z, side, name] of [
    [frontAxleZ, 1, 'fender_fl'],
    [frontAxleZ, -1, 'fender_fr'],
    [rearAxleZ, 1, 'fender_rl'],
    [rearAxleZ, -1, 'fender_rr'],
  ] as const) {
    const fMesh = new THREE.Mesh(fenderGeo, mintPaint);
    fMesh.name = name;
    if (side === 1) {
      fMesh.position.set(bodyHalfW - 0.02, wheelGroundY, z);
    } else {
      fMesh.rotation.y = Math.PI;
      fMesh.position.set(-(bodyHalfW - 0.02), wheelGroundY, z);
    }
    fendersGroup.add(fMesh);
  }

  // --- 4. Glass, Cab Doors, Serving Windows & Rear Doors (lean PlaneGeometry overlays) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows_and_doors';
  tagExplode(windowsGroup, [0, 0.14, 0.1]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // Sloped front windshield
  {
    const eps = 0.008;
    const dz = cabFrontTopZ - cabFrontBaseZ;
    const dy = roofBottomY - hoodRearY;
    const len = Math.hypot(dz, dy);
    const ny = -dz / len;
    const nz = dy / len;
    const wHalf = bodyHalfW - 0.085;
    const pAt = (t: number, x: number): [number, number, number] => [
      x,
      THREE.MathUtils.lerp(hoodRearY + 0.04, roofBottomY - 0.05, t) + ny * eps,
      THREE.MathUtils.lerp(cabFrontBaseZ - 0.015, cabFrontTopZ + 0.015, t) + nz * eps,
    ];
    const wsMesh = new THREE.Mesh(
      createQuadGeometry(pAt(0, -wHalf), pAt(0, wHalf), pAt(1, wHalf), pAt(1, -wHalf)),
      glass
    );
    wsMesh.name = 'front_windshield';
    windowsGroup.add(wsMesh);
  }

  const handleGeo = new THREE.BoxGeometry(0.032, 0.026, 0.10);
  const doorFrameGeo = new THREE.PlaneGeometry(0.52, 1.13);
  const doorGlassGeo = new THREE.PlaneGeometry(0.36, 0.48);
  const winFrameGeo = new THREE.PlaneGeometry(1.02, 0.48);
  const winPaneGeo = new THREE.PlaneGeometry(0.95, 0.41);
  const mullionGeo = new THREE.PlaneGeometry(0.036, 0.42);
  const sillGeo = new THREE.BoxGeometry(0.052, 0.036, 1.04);

  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;

    // Mint cab door frame + blue upper glass + silver handle
    const doorFrame = new THREE.Mesh(doorFrameGeo, mintPaint);
    doorFrame.rotation.y = rotY;
    doorFrame.position.set(side * (bodyHalfW + 0.006), 0.84, 0.24);
    windowsGroup.add(doorFrame);

    const doorGlass = new THREE.Mesh(doorGlassGeo, glass);
    doorGlass.rotation.y = rotY;
    doorGlass.position.set(side * (bodyHalfW + 0.011), 1.10, 0.24);
    windowsGroup.add(doorGlass);

    const handle = new THREE.Mesh(handleGeo, silverTrim);
    handle.position.set(side * (bodyHalfW + 0.02), 0.72, 0.06);
    windowsGroup.add(handle);

    // Front triangular/trapezoidal quarter window between door & A-pillar
    const qX = side * (bodyHalfW + 0.009);
    const qFL: [number, number, number] = [qX, 0.86, 0.79];
    const qRL: [number, number, number] = [qX, 0.86, 0.54];
    const qRT: [number, number, number] = [qX, 1.34, 0.54];
    const qFT: [number, number, number] = [qX, 1.34, 0.59];
    windowsGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(qFL, qRL, qRT, qFT) : createQuadGeometry(qRL, qFL, qFT, qRT),
        glass
      )
    );

    // Serving window on cargo box
    const winZ = -0.78;
    const winY = 0.99;

    const frameBack = new THREE.Mesh(winFrameGeo, silverTrim);
    frameBack.rotation.y = rotY;
    frameBack.position.set(side * (bodyHalfW + 0.006), winY, winZ);
    windowsGroup.add(frameBack);

    const winPane = new THREE.Mesh(winPaneGeo, glass);
    winPane.rotation.y = rotY;
    winPane.position.set(side * (bodyHalfW + 0.011), winY, winZ);
    windowsGroup.add(winPane);

    const mullion = new THREE.Mesh(mullionGeo, silverTrim);
    mullion.rotation.y = rotY;
    mullion.position.set(side * (bodyHalfW + 0.015), winY, winZ);
    windowsGroup.add(mullion);

    const sill = new THREE.Mesh(sillGeo, silverTrim);
    sill.position.set(side * (bodyHalfW + 0.022), winY - 0.228, winZ);
    windowsGroup.add(sill);
  }

  // Rear cargo double-door seam, twin windows, and handles
  const rearSeam = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.78), darkSeam);
  rearSeam.rotation.y = Math.PI;
  rearSeam.position.set(0, 0.995, rearZ - 0.006);
  windowsGroup.add(rearSeam);

  const rFrameGeo = new THREE.PlaneGeometry(0.38, 0.36);
  const rGlassGeo = new THREE.PlaneGeometry(0.31, 0.29);
  for (const side of [1, -1] as const) {
    const rWinFrame = new THREE.Mesh(rFrameGeo, silverTrim);
    rWinFrame.rotation.y = Math.PI;
    rWinFrame.position.set(side * 0.30, 1.07, rearZ - 0.006);
    windowsGroup.add(rWinFrame);

    const rWinGlass = new THREE.Mesh(rGlassGeo, glass);
    rWinGlass.rotation.y = Math.PI;
    rWinGlass.position.set(side * 0.30, 1.07, rearZ - 0.011);
    windowsGroup.add(rWinGlass);

    const rHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.085, 0.024), silverTrim);
    rHandle.position.set(side * 0.085, 0.74, rearZ - 0.014);
    windowsGroup.add(rHandle);
  }

  // --- 5. Pastel 6-Stripe Scalloped Awnings (single textured roof + flat scallop tabs!) ---
  const awningGroup = new THREE.Group();
  awningGroup.name = 'serving_awnings';
  tagExplode(awningGroup, [0, 0.22, 0]);
  bodyTiltGroup.add(awningGroup);
  explodeParts.push(awningGroup);

  const stripeMats = [pinkStripe, creamPaint, mintPaint, pinkStripe, creamPaint, mintPaint];
  const awningTotalW = 1.06;
  const stripeW = awningTotalW / stripeMats.length;
  const awningDepth = 0.21;
  const awningZStart = -0.78 - awningTotalW / 2;
  // Rotate BoxGeometry so UV stripes run cleanly along Z (across the awning) matching the valance tabs!
  const canopyGeo = new THREE.BoxGeometry(awningTotalW, 0.032, awningDepth).rotateY(Math.PI / 2);
  const tabGeo = new THREE.CircleGeometry(stripeW * 0.5, 4, Math.PI, Math.PI);
  // Make tabs face outward along +X (and -X via rotation)
  const sideMatAwning = new THREE.MeshStandardMaterial({
    map: awningTex,
    roughness: 0.5,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const tabMats = stripeMats.map((m) =>
    new THREE.MeshStandardMaterial({
      color: m.color.clone(),
      roughness: 0.5,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  allMaterials.push(sideMatAwning, ...tabMats);

  for (const side of [1, -1] as const) {
    const sideAwning = new THREE.Group();
    sideAwning.position.set(side * (bodyHalfW + 0.008), 1.32, 0);
    const tilt = side === 1 ? -0.45 : 0.45;

    const canopy = new THREE.Mesh(canopyGeo, sideMatAwning);
    canopy.position.set(side * (awningDepth * 0.45), -0.04, -0.78);
    canopy.rotation.z = tilt;
    sideAwning.add(canopy);

    const outerX = side * (awningDepth * 0.90);
    for (let i = 0; i < stripeMats.length; i += 1) {
      const zCenter = awningZStart + (i + 0.5) * stripeW;
      const tab = new THREE.Mesh(tabGeo, tabMats[i]);
      tab.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
      tab.position.set(outerX, -0.088, zCenter);
      sideAwning.add(tab);
    }
    awningGroup.add(sideAwning);
  }

  // --- 6. GIANT ROOF ICE CREAM CONE (seated flush on mint roof y = 1.56!) ---
  const coneGroup = new THREE.Group();
  coneGroup.name = 'roof_ice_cream_cone';
  tagExplode(coneGroup, [0, 0.62, 0]);
  bodyTiltGroup.add(coneGroup);
  explodeParts.push(coneGroup);

  const icePivot = new THREE.Group();
  // Exact slope angle so BOTH waffle cone tip (rear) AND pink scoop bottom kiss roof y = 1.56
  const coneTiltX = -0.31;
  icePivot.position.set(0, roofTopY + 0.275, -0.18);
  icePivot.rotation.x = coneTiltX;
  coneGroup.add(icePivot);

  // Waffle cone (8-seg crisp low-poly cone; tip points -Z)
  const waffleConeGeo = new THREE.ConeGeometry(0.24, 0.92, 8, 1);
  waffleConeGeo.rotateX(-Math.PI / 2);
  const waffleCone = new THREE.Mesh(waffleConeGeo, waffleMat);
  waffleCone.position.set(0, 0, -0.44);
  waffleCone.name = 'waffle_cone';
  icePivot.add(waffleCone);

  // Chunky faceted pastel pink strawberry scoop collar (8 segs × bevelled profile)
  const pinkPts = [
    new THREE.Vector2(0.01, -0.22),
    new THREE.Vector2(0.25, -0.20),
    new THREE.Vector2(0.34, -0.06),
    new THREE.Vector2(0.345, 0.08),
    new THREE.Vector2(0.25, 0.21),
    new THREE.Vector2(0.01, 0.23),
  ];
  const pinkScoopGeo = new THREE.LatheGeometry(pinkPts, 8);
  pinkScoopGeo.rotateX(Math.PI / 2);
  const pinkScoop = new THREE.Mesh(pinkScoopGeo, strawberryScoopMat);
  pinkScoop.position.set(0, 0.015, 0.14);
  pinkScoop.name = 'strawberry_scoop';
  icePivot.add(pinkScoop);

  // Crisp low-poly vanilla white front scoop (symmetric faceted 8×4 sphere)
  const whiteScoopGeo = new THREE.SphereGeometry(0.235, 8, 4);
  whiteScoopGeo.scale(0.98, 0.96, 1.04);
  const whiteScoop = new THREE.Mesh(whiteScoopGeo, vanillaScoopMat);
  whiteScoop.position.set(0, 0.03, 0.42);
  whiteScoop.name = 'vanilla_scoop';
  icePivot.add(whiteScoop);

  // --- 7. Bumpers, Grille & Exhaust ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';
  tagExplode(bumpersGroup, [0, -0.06, 0.16]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.31, 0.036), grilleMat);
  grilleMesh.position.set(0, 0.45, frontZ + 0.012);
  bumpersGroup.add(grilleMesh);

  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth + 0.10, 0.12, 0.14),
    bumperMat
  );
  frontBumper.position.set(0, 0.23, frontZ + 0.065);
  bumpersGroup.add(frontBumper);

  for (const side of [1, -1] as const) {
    const fBumperette = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.165, 0.085), bumperMat);
    fBumperette.position.set(side * 0.42, 0.255, frontZ + 0.095);
    bumpersGroup.add(fBumperette);

    const rBumperette = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.155, 0.08), bumperMat);
    rBumperette.position.set(side * 0.42, 0.255, rearZ - 0.082);
    bumpersGroup.add(rBumperette);
  }

  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.145), frontPlateMat);
  fPlate.position.set(0, 0.23, frontZ + 0.14);
  bumpersGroup.add(fPlate);

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth + 0.10, 0.12, 0.13),
    bumperMat
  );
  rearBumper.position.set(0, 0.23, rearZ - 0.055);
  bumpersGroup.add(rearBumper);

  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.195), rearPlateMat);
  rPlate.rotation.y = Math.PI;
  rPlate.position.set(0, 0.46, rearZ - 0.015);
  bumpersGroup.add(rPlate);

  const exhaustGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.16, 6, 1, true);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhaustGeo, exhaustMat);
  exhaust.position.set(0.46, 0.155, rearZ - 0.065);
  bumpersGroup.add(exhaust);

  // --- 8. Lights (lean open-ended bezels + glowing CircleGeometry lenses) ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';
  tagExplode(lightsGroup, [0, 0.04, 0.20]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  const hlBezelGeo = new THREE.CylinderGeometry(0.128, 0.128, 0.036, 18, 1, true);
  hlBezelGeo.rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.112, 18);
  const markerGeo = new THREE.PlaneGeometry(0.09, 0.058);

  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, silverTrim);
    bezel.position.set(side * 0.48, 0.46, frontZ + 0.016);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlightMat);
    lens.position.set(side * 0.48, 0.46, frontZ + 0.034);
    lightsGroup.add(lens);

    // Rear red taillights
    const tlFrame = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.11), darkSeam);
    tlFrame.rotation.y = Math.PI;
    tlFrame.position.set(side * 0.49, 0.48, rearZ - 0.008);
    lightsGroup.add(tlFrame);

    const tlLens = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.078), taillightMat);
    tlLens.rotation.y = Math.PI;
    tlLens.position.set(side * 0.49, 0.48, rearZ - 0.014);
    lightsGroup.add(tlLens);

    // Front amber corner marker lights
    const fMarker = new THREE.Mesh(markerGeo, amberMarkerMat);
    fMarker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    fMarker.position.set(side * (bodyHalfW + 0.008), 0.65, frontZ - 0.07);
    lightsGroup.add(fMarker);
  }

  // --- 9. Symmetric Side Mirrors ---
  const mirrorsGroup = new THREE.Group();
  mirrorsGroup.name = 'side_mirrors';
  tagExplode(mirrorsGroup, [0, 0.12, 0.04]);
  bodyTiltGroup.add(mirrorsGroup);
  explodeParts.push(mirrorsGroup);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * bodyHalfW, 0.90, 0.56);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.026, 0.026), silverTrim);
    arm.position.set(side * 0.05, 0, 0);
    mirrorUnit.add(arm);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.10), creamPaint);
    housing.position.set(side * 0.105, 0.045, 0);
    mirrorUnit.add(housing);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.115), glass);
    face.rotation.y = Math.PI;
    face.position.set(side * 0.105, 0.045, -0.054);
    mirrorUnit.add(face);

    mirrorsGroup.add(mirrorUnit);
  }

  // --- 10. Four Deep-Dish Chunky Wheels (grounded exact at y = 0.0000) ---
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelDefs: Array<{
    name: string;
    x: number;
    z: number;
    side: 'left' | 'right';
    isFront: boolean;
    offset: [number, number, number];
  }> = [
    { name: 'wheel_fl', x: wheelTrackX, z: frontAxleZ, side: 'left', isFront: true, offset: [0.36, -0.05, 0.14] },
    { name: 'wheel_fr', x: -wheelTrackX, z: frontAxleZ, side: 'right', isFront: true, offset: [-0.36, -0.05, 0.14] },
    { name: 'wheel_rl', x: wheelTrackX, z: rearAxleZ, side: 'left', isFront: false, offset: [0.36, -0.05, -0.14] },
    { name: 'wheel_rr', x: -wheelTrackX, z: rearAxleZ, side: 'right', isFront: false, offset: [-0.36, -0.05, -0.14] },
  ];

  for (const def of wheelDefs) {
    const { wheelGroup, spinGroup } = createIceWheel({
      radius: wheelR,
      width: wheelWidth,
      dishDepth: 0.065,
      side: def.side,
      tireMat,
      rimMat,
      hubMat,
    });
    wheelGroup.name = def.name;
    wheelGroup.position.set(def.x, wheelGroundY, def.z);
    tagExplode(wheelGroup, def.offset);
    root.add(wheelGroup);
    explodeParts.push(wheelGroup);
    allWheelSpinGroups.push(spinGroup);
    if (def.isFront) {
      frontWheels.push(wheelGroup);
    } else {
      rearWheels.push(wheelGroup);
    }
  }

  enableShadows(root, true, true);
  const stats = computeObjectStats(root);

  const setLightsEnabled = (enabled: boolean): void => {
    headlightMat.emissiveIntensity = enabled ? 1.55 : 0.06;
    taillightMat.emissiveIntensity = enabled ? 0.9 : 0.06;
    amberMarkerMat.emissiveIntensity = enabled ? 0.48 : 0.05;
  };

  const setPaintColor = (hex: string): void => {
    mintPaint.color.set(hex);
  };

  const dispose = (): void => {
    disposeGeometries(root);
    for (const mat of allMaterials) {
      mat.dispose();
    }
    for (const tex of textures) {
      tex.dispose();
    }
  };

  return {
    root,
    bodyTiltGroup,
    frontWheels,
    rearWheels,
    allWheelSpinGroups,
    explodeParts,
    headlightMaterials: [headlightMat],
    taillightMaterials: [taillightMat],
    markerMaterials: [amberMarkerMat],
    stats,
    setLightsEnabled,
    setPaintColor,
    dispose,
  };
}
