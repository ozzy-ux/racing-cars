import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  createWidebodyFenderGeometry,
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
 * Procedural chevron tire tread texture + bump map (zero extra triangles!).
 */
function createKnobbyTreadTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  // LatheGeometry UVs: u (x) wraps around circumference 0->1, v (y) runs inner lip -> tread -> outer lip 0->1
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
    // Deep recessed rubber grooves & dark sidewalls
    cctx.fillStyle = '#25272b';
    cctx.fillRect(0, 0, w, h);
    bctx.fillStyle = '#181818';
    bctx.fillRect(0, 0, w, h);

    // Slightly lighter smooth sidewall bands on inner/outer lips
    cctx.fillStyle = '#383a3f';
    cctx.fillRect(0, 0, w, h * 0.14);
    cctx.fillRect(0, h * 0.86, w, h * 0.14);

    // 10 bold staggered chevron lugs wrapping around the tire circumference (matches 10-seg low-poly wheel!)
    const cols = 10;
    const step = w / cols;
    const midY = h * 0.5;
    const halfGap = h * 0.045;
    const lugW = step * 0.62;
    const slant = step * 0.36;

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

    // Draw with +1 wrap column on each side so the repeat seam at u=0/1 is seamless
    for (let i = -1; i <= cols; i += 1) {
      const x = i * step;
      // Inner-half chevron (slanted forward toward center)
      drawLug(cctx, '#474a50', x, h * 0.14, midY - halfGap, -slant);
      drawLug(bctx, '#efefef', x, h * 0.14, midY - halfGap, -slant);

      // Outer-half staggered chevron (matches bold knobby off-road / rally Kei look!)
      const xs = x + step * 0.5;
      drawLug(cctx, '#474a50', xs, h * 0.86, midY + halfGap, -slant);
      drawLug(bctx, '#efefef', xs, h * 0.86, midY + halfGap, -slant);

      // Subtle darker shoulder bite tabs wrapping onto upper sidewall edges
      drawLug(cctx, '#3f4247', x, h * 0.08, h * 0.17, -slant * 0.7);
      drawLug(bctx, '#b8b8b8', x, h * 0.08, h * 0.17, -slant * 0.7);
      drawLug(cctx, '#3f4247', xs, h * 0.92, h * 0.83, -slant * 0.7);
      drawLug(bctx, '#b8b8b8', xs, h * 0.92, h * 0.83, -slant * 0.7);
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
 * Procedural slatted horizontal retro kei grille texture.
 */
function createGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3c3b38';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#68655e';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 88);
    // Horizontal chrome-gray slats
    ctx.fillStyle = '#5c5a54';
    for (let y = 18; y <= 76; y += 16) {
      ctx.fillRect(10, y, 236, 7);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Iconic yellow Japanese Kei license plate texture ("KEI-02").
 */
function createKeiPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ecc94b';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#2d3748';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = '#1a202c';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TOKYO 50', 128, 38);
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('KEI-02', 128, 84);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Oversized knobby Kei drift wheel with dark bronze/gunmetal 6-spoke deep-dish rim.
 */
function createKeiDriftWheel(params: {
  radius: number;
  width: number;
  dishDepth: number;
  side: 'left' | 'right';
  tireMat: THREE.Material;
  rimMat: THREE.Material;
  spokeMat: THREE.Material;
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const { radius, width, dishDepth, side, tireMat, rimMat, spokeMat } = params;
  const segs = 24;

  const wheelGroup = new THREE.Group();
  wheelGroup.name = `wheel_${side}`;
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const halfW = width / 2;
  const rimOuterR = radius * 0.60;
  const rimInnerR = radius * 0.50;
  const shoulderR = radius * 0.94;
  const lipX = halfW * 0.88;

  // Chunky balloon-profile tire with chevron tread UV mapping
  const tirePts = [
    new THREE.Vector2(rimOuterR, -lipX),
    new THREE.Vector2(rimOuterR * 1.08, -halfW * 0.98),
    new THREE.Vector2(shoulderR, -halfW),
    new THREE.Vector2(radius * 0.992, -halfW * 0.56),
    new THREE.Vector2(radius, -halfW * 0.22),
    new THREE.Vector2(radius, halfW * 0.22),
    new THREE.Vector2(radius * 0.992, halfW * 0.56),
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

  // Dark bronze-charcoal deep-dish rim barrel
  const hubX = halfW * 0.55 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, lipX * 1.04),
    new THREE.Vector2(rimInnerR, lipX * 1.06),
    new THREE.Vector2(rimInnerR * 0.96, hubX),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Recessed inner dark back disc
  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.98, segs).rotateY(Math.PI / 2),
    tireMat
  );
  backDisc.position.x = hubX - 0.01;
  spinGroup.add(backDisc);

  // 6 crisp JDM bronze spokes radiating from hub cap!
  const spokeGeo = new THREE.BoxGeometry(0.032, rimInnerR * 0.92, 0.045);
  for (let i = 0; i < 3; i += 1) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.scale.y = 2.0; // full diameter bar = 2 opposite spokes in 1 mesh (saves half the draw/tris!)
    spoke.position.x = hubX + 0.018;
    spoke.rotation.x = (i * Math.PI) / 3;
    spinGroup.add(spoke);
  }

  // Center bronze lug hub
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.068, 0.05, 16).rotateZ(-Math.PI / 2),
    rimMat
  );
  hubCap.position.x = hubX + 0.028;
  spinGroup.add(hubCap);

  // Solid rear inner tire back cap (6 segs - hidden underbody)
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
 * Vehicle #2: Drift Micro Kei (کوچولوی ژاپنی)
 * Built procedurally to match drift_micro_kei_1798183367293.jpg:
 * lime green body + all-green pillars + crowned cream roof cap, stubby rear
 * trunk with ducktail lip spoiler, oversized knobby chevron tires, 6-spoke
 * dark bronze rims, front slatted grille with lime badge, and yellow KEI-02 plate.
 * Fixes reference flaws: symmetric retro mirrors, straight nose grille alignment,
 * proper wheel wells, and a complete rear view.
 */
export function buildMicroKei(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#8cc248'),
    roughness: 0.44,
    metalness: 0.12,
    flatShading: true,
  });

  const roofCream = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eae4c8'),
    roughness: 0.52,
    metalness: 0.03,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6474c4'),
    roughness: 0.26,
    metalness: 0.14,
    flatShading: true,
  });

  const trimCharcoal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#625f58'),
    roughness: 0.68,
    metalness: 0.16,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c2d30'),
    roughness: 0.85,
    metalness: 0.08,
    flatShading: true,
  });

  const wheelWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#14171c'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });

  const tread = createKnobbyTreadTexture(maxAniso);
  const tireMat = new THREE.MeshStandardMaterial({
    map: tread.map,
    bumpMap: tread.bumpMap,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4d4942'),
    roughness: 0.36,
    metalness: 0.60,
    flatShading: true,
  });

  const spokeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5f584d'),
    roughness: 0.38,
    metalness: 0.58,
    flatShading: true,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d2d8e0'),
    roughness: 0.20,
    metalness: 0.88,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff2cb'),
    emissive: new THREE.Color('#ffc44f'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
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
    emissiveIntensity: 1.1,
    roughness: 0.30,
    metalness: 0.02,
  });

  const grilleTex = createGrilleTexture(maxAniso);
  const grilleMat = new THREE.MeshStandardMaterial({
    map: grilleTex,
    roughness: 0.65,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const plateTex = createKeiPlateTexture(maxAniso);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.55,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    roofCream,
    glass,
    trimCharcoal,
    darkTrim,
    wheelWell,
    tireMat,
    rimMat,
    spokeMat,
    chrome,
    headlight,
    taillight,
    amberMarker,
    grilleMat,
    plateMat,
  ];

  const root = new THREE.Group();
  root.name = 'micro_kei_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  // Noticeably shorter, taller, cuter proportions than Compact Hatch!
  const wheelR = 0.33;
  const frontAxleZ = 0.78;
  const rearAxleZ = -0.76;
  const bodyHalfW = 0.73;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.80;

  // --- 1. LOWER BODY HULL (with stubby rear trunk deck & carved wheel wells!) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';
  const hullProfile: Array<[number, number]> = [
    [-1.22, 0.24],
    [-1.27, 0.29],
    [-1.28, 0.72],
    [-1.18, 0.80], // cute stubby trunk deck!
    [0.48, 0.80],
    [1.18, 0.70],
    [1.26, 0.62],
    [1.26, 0.29],
    [1.20, 0.24],
    // Front wheel well cutout (center z=0.78, y=0.33)
    [1.13, 0.24],
    [1.11, 0.46],
    [0.98, 0.65],
    [0.78, 0.69],
    [0.58, 0.65],
    [0.45, 0.46],
    [0.43, 0.24],
    // Sill between wheels
    [-0.41, 0.24],
    // Rear wheel well cutout (center z=-0.76, y=0.33)
    [-0.43, 0.46],
    [-0.56, 0.65],
    [-0.76, 0.69],
    [-0.96, 0.65],
    [-1.09, 0.46],
    [-1.11, 0.24],
  ];
  const hullMesh = new THREE.Mesh(
    extrudeSideProfileX(hullProfile, bodyWidth),
    bodyPaint
  );
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Subtle hood crease (flush!)
  const hoodCrease = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.022, 0.56),
    bodyPaint
  );
  hoodCrease.position.set(0, 0.748, 0.82);
  hoodCrease.rotation.x = 0.14;
  lowerBodyGroup.add(hoodCrease);

  // Solid inner dark wheel-well liner core
  const innerCore = new THREE.Mesh(
    new THREE.BoxGeometry(1.10, 0.46, 2.34),
    wheelWell
  );
  innerCore.position.set(0, 0.47, 0.01);
  lowerBodyGroup.add(innerCore);

  // Charcoal lower bottom sill strip along both flanks (distinctive reference trait!)
  const sillGeo = new THREE.BoxGeometry(0.08, 0.065, 0.88);
  for (const side of [1, -1] as const) {
    const sill = new THREE.Mesh(sillGeo, trimCharcoal);
    sill.position.set(side * (bodyHalfW + 0.02), 0.265, 0.01);
    lowerBodyGroup.add(sill);
  }

  // Dark undertray bottom plate
  const undertray = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.055, 0.88),
    darkTrim
  );
  undertray.position.set(0, 0.245, 0.01);
  lowerBodyGroup.add(undertray);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. CHUNKY WIDEBODY FENDER FLARES ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const frontFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.365,
    outerRadius: 0.47,
    topFlat: 0.40,
    bottomY: -0.075,
    width: 0.14,
    segments: 14,
  });

  const rearFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.365,
    outerRadius: 0.485,
    topFlat: 0.42,
    bottomY: -0.075,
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

  // --- 3. ALL-GREEN CABIN + CROWNED CREAM ROOF CAP (exact Kei two-tone!) ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.43;
  const cabHalfW0 = 0.695;
  const cabHalfW1 = 0.575;
  const cabFrontZ0 = 0.49;
  const cabFrontZ1 = 0.21;
  const cabRearZ0 = -0.96; // Leaves cute stubby trunk deck behind cabin!
  const cabRearZ1 = -0.71;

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
  cabinMesh.name = 'cabin_pillars';
  cabinGroup.add(cabinMesh);

  // Crowned low-poly cream roof cap (sits right on top of the lime green cabin!)
  const roofCapMesh = new THREE.Mesh(
    createTaperedPrism({
      y0: cabY1 - 0.004,
      y1: cabY1 + 0.075,
      halfW0: cabHalfW1 + 0.005,
      halfW1: cabHalfW1 - 0.06,
      zFront0: cabFrontZ1 + 0.005,
      zFront1: cabFrontZ1 - 0.09,
      zRear0: cabRearZ1 - 0.005,
      zRear1: cabRearZ1 + 0.08,
    }),
    roofCream
  );
  roofCapMesh.name = 'cream_roof_cap';
  cabinGroup.add(roofCapMesh);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.52, 0]);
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
    const tBot = 0.09;
    const tTop = 0.89;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.075;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.07;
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

  // Rear window (sloped neatly onto the stubby trunk deck)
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

  // Side windows (door window + rear quarter window framed cleanly in lime green!)
  for (const side of [1, -1] as const) {
    const tBot = 0.09;
    const tTop = 0.89;
    const eps = 0.011;

    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.09, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.55, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.55, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.09, eps);
    windowsGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(dFL, dRL, dRT, dFT) : createQuadGeometry(dRL, dFL, dFT, dRT),
        glass
      )
    );

    const qFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.62, eps);
    const qRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tBot, 0.90, eps);
    const qRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.90, eps);
    const qFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, cabRearZ0, cabRearZ1, tTop, 0.62, eps);
    windowsGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(qFL, qRL, qRT, qFT) : createQuadGeometry(qRL, qFL, qFT, qRT),
        glass
      )
    );
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.80, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. TRUNK DUCKTAIL LIP SPOILER (signature Kei detail!) ---
  const spoilerGroup = new THREE.Group();
  spoilerGroup.name = 'ducktail_spoiler';

  const duckProfile: Array<[number, number]> = [
    [-1.12, 0.77],
    [-1.24, 0.74],
    [-1.33, 0.84],
    [-1.27, 0.89],
    [-1.12, 0.81],
  ];
  const duckMesh = new THREE.Mesh(extrudeSideProfileX(duckProfile, 1.30), bodyPaint);
  spoilerGroup.add(duckMesh);

  enableShadows(spoilerGroup);
  tagExplode(spoilerGroup, [0, 0.35, -0.55]);
  bodyTiltGroup.add(spoilerGroup);
  explodeParts.push(spoilerGroup);

  // --- 6. SLIM BUMPERS, FRONT SLATTED GRILLE + LIME BADGE, PLATE & EXHAUST ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';

  // Slim dark-gray front bumper blade
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.085, 0.12),
    trimCharcoal
  );
  frontBumper.position.set(0, 0.325, 1.298);
  bumpersGroup.add(frontBumper);

  // Recessed slatted horizontal front grille (between the two round headlights!)
  const grilleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.19),
    grilleMat
  );
  grilleMesh.position.set(0, 0.50, 1.268);
  bumpersGroup.add(grilleMesh);

  // Cute signature square lime-green badge centered on grille!
  const badgeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.105, 0.095, 0.025),
    bodyPaint
  );
  badgeMesh.position.set(0, 0.50, 1.278);
  bumpersGroup.add(badgeMesh);

  // Slim dark-gray rear bumper blade
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.085, 0.12),
    trimCharcoal
  );
  rearBumper.position.set(0, 0.325, -1.308);
  bumpersGroup.add(rearBumper);

  // Yellow Japanese Kei license plate ("KEI-02") on rear panel
  const plateFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.40, 0.21, 0.028),
    darkTrim
  );
  plateFrame.position.set(0, 0.54, -1.28);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.18),
    plateMat
  );
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.54, -1.296);
  bumpersGroup.add(plateMesh);

  // Small angled chrome exhaust tip peeking below rear-left bumper
  const exhaustOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.052, 0.22, 8, 1, true).rotateX(Math.PI / 2),
    chrome
  );
  exhaustOuter.position.set(-0.42, 0.245, -1.29);
  exhaustOuter.rotation.y = 0.06;
  bumpersGroup.add(exhaustOuter);

  const exhaustHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.046, 24).rotateY(Math.PI),
    wheelWell
  );
  exhaustHole.position.set(-0.426, 0.245, -1.398);
  exhaustHole.rotation.y = 0.06;
  bumpersGroup.add(exhaustHole);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.04, 0.42]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. HEADLIGHTS & RETRO KEI TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Dual round glowing headlights flanking the slatted grille
  const hlBezelGeo = new THREE.CylinderGeometry(0.138, 0.148, 0.05, 18, 1, false).rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.112, 18);
  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, trimCharcoal);
    bezel.position.set(side * 0.51, 0.51, 1.26);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlight);
    lens.position.set(side * 0.51, 0.51, 1.288);
    lightsGroup.add(lens);
  }

  // Retro rectangular kei taillights (brake red + amber corner)
  const tlBezelGeo = new THREE.BoxGeometry(0.28, 0.13, 0.036);
  const tlRedGeo = new THREE.BoxGeometry(0.17, 0.095, 0.032);
  const tlAmberGeo = new THREE.BoxGeometry(0.07, 0.095, 0.032);
  for (const side of [1, -1] as const) {
    const cx = side * 0.51;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.56, -1.278);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.position.set(cx - side * 0.038, 0.56, -1.29);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.position.set(cx + side * 0.09, 0.56, -1.29);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.62]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRICAL RETRO DARK-GRAY MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const stalkGeo = new THREE.BoxGeometry(0.115, 0.028, 0.036);
  const capGeo = new THREE.BoxGeometry(0.13, 0.095, 0.068);
  const mGlassGeo = new THREE.PlaneGeometry(0.10, 0.07);
  const handleGeo = new THREE.BoxGeometry(0.042, 0.034, 0.18);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.70, 0.84, 0.36);

    const stalk = new THREE.Mesh(stalkGeo, trimCharcoal);
    stalk.position.set(side * 0.055, -0.015, 0);
    stalk.rotation.z = side * 0.42;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(capGeo, trimCharcoal);
    cap.position.set(side * 0.135, 0.03, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mGlassGeo, chrome);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.135, 0.03, -0.036);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    // Symmetrical door handle
    const handle = new THREE.Mesh(handleGeo, trimCharcoal);
    handle.position.set(side * (bodyHalfW + 0.015), 0.71, -0.10);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.22, 0.14]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. OVERSIZED KNOBBY KEI WHEELS (flat bottom resting flush at y = 0!) ---
  const wheelGroundY = wheelR;
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.765, z: frontAxleZ, width: 0.26, dish: 0.085, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.765, z: frontAxleZ, width: 0.26, dish: 0.085, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.79, z: rearAxleZ, width: 0.30, dish: 0.11, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.79, z: rearAxleZ, width: 0.30, dish: 0.11, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createKeiDriftWheel({
      radius: wheelR,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMat,
      rimMat,
      spokeMat,
    });
    wheelGroup.name = wp.name;
    wheelGroup.position.set(wp.x, wheelGroundY, wp.z);
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.55 : -0.55, 0, wp.isFront ? 0.14 : -0.14]);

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
      amberMarker.emissiveIntensity = enabled ? 1.1 : 0.05;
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
