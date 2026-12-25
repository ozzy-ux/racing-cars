import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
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

/**
 * Crisp industrial stencil "LOADER" texture for the charcoal loader boom arms.
 */
function createLoaderDecalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = '#aeb3bc';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LOADER', 128, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Heavy-equipment hazard rear license plate texture ("HEAVY / LDR-16").
 */
function createTractorPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f0bd32';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#2f3237';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#2f3237';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#f0bd32';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HEAVY DUTY', 128, 32);
    ctx.fillStyle = '#1f2226';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('LDR-16', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a chunky cogged low-poly tractor tire with REAL 3D radial tread lugs!
 * Uses 16 radial segments alternating between outerR (lug peak) and grooveR (valley).
 * Because 16 % 4 === 0, angle = -PI/2 is an even index (lug peak), so placing the wheel
 * center at y = outerR grounds Box3.min.y strictly at 0.0000!
 */
function createCoggedTireGeometry(
  outerR: number,
  grooveR: number,
  rimR: number,
  width: number
): THREE.BufferGeometry {
  const segs = 32; // 8 chunky radial lugs, each spanning 2 arc segments
  const hw = width / 2;
  const treadHW = hw * 0.86;
  const pos: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number]
  ) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  const lugRadius = (index: number) => (index % 4 < 2 ? outerR : grooveR);

  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    // Two arc samples per lug keep the chunky tread while rounding the carcass
    const r0 = lugRadius(i);
    const r1 = lugRadius(i + 1);

    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    // Outer tread face (normal outward in YZ plane)
    pushQuad(
      [treadHW, s0 * r0, c0 * r0],
      [treadHW, s1 * r1, c1 * r1],
      [-treadHW, s1 * r1, c1 * r1],
      [-treadHW, s0 * r0, c0 * r0]
    );

    // Outer (+X) sidewall sloping from tread edge down to rim lip
    pushQuad(
      [hw * 0.92, s0 * rimR, c0 * rimR],
      [hw * 0.92, s1 * rimR, c1 * rimR],
      [treadHW, s1 * r1, c1 * r1],
      [treadHW, s0 * r0, c0 * r0]
    );

    // Inner (-X) sidewall sloping from rim lip up to tread edge
    pushQuad(
      [-treadHW, s0 * r0, c0 * r0],
      [-treadHW, s1 * r1, c1 * r1],
      [-hw * 0.92, s1 * rimR, c1 * rimR],
      [-hw * 0.92, s0 * rimR, c0 * rimR]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function createTractorWheel(params: {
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
  const rimOuterR = radius * 0.565;
  const rimInnerR = radius * 0.495;
  const grooveR = radius * 0.905;
  const tireBeadX = hw * 0.92;
  const segs = 32;

  const wheelGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const tireGeo = createCoggedTireGeometry(radius, grooveR, rimOuterR * 0.985, width);
  spinGroup.add(new THREE.Mesh(tireGeo, tireMat));

  // Solid inward-facing deep-dish rim lip & barrel (16 segs matching cogged tire bead!)
  const hubX = tireBeadX * 0.85 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, tireBeadX * 1.02),
    new THREE.Vector2(rimInnerR, tireBeadX * 1.04),
    new THREE.Vector2(rimInnerR * 0.95, hubX - 0.004),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, segs);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  spinGroup.add(new THREE.Mesh(rimGeo, rimMat));

  // Recessed outer rim face disc overlapping rim inner barrel cleanly
  const discGeo = new THREE.CircleGeometry(rimInnerR * 0.99, segs);
  discGeo.rotateY(Math.PI / 2);
  const discMesh = new THREE.Mesh(discGeo, rimMat);
  discMesh.position.x = hubX;
  spinGroup.add(discMesh);

  // Heavy industrial hub cap
  const hubGeo = new THREE.CylinderGeometry(rimInnerR * 0.36, rimInnerR * 0.46, 0.068, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  hubMesh.position.x = hubX + 0.024;
  spinGroup.add(hubMesh);

  // Inner back cap so wheel stays completely solid from underneath/opposite side
  const backGeo = new THREE.CircleGeometry(rimOuterR * 1.06, 24);
  backGeo.rotateY(-Math.PI / 2);
  const backMesh = new THREE.Mesh(backGeo, tireMat);
  backMesh.position.x = -tireBeadX;
  spinGroup.add(backMesh);

  if (side === 'right') {
    spinGroup.rotation.y = Math.PI;
  }

  return { wheelGroup, spinGroup };
}

export function buildMiniTractor(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;
  const baseYellowHex = options?.paintHex ?? '#f0bd32';

  const loaderDecalTex = createLoaderDecalTexture(maxAniso);
  const plateTex = createTractorPlateTexture(maxAniso);
  const textures: THREE.Texture[] = [loaderDecalTex, plateTex];

  // --- Materials ---
  const yellowPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseYellowHex),
    roughness: 0.44,
    metalness: 0.05,
    flatShading: true,
  });
  const charcoalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#50545b'),
    roughness: 0.62,
    metalness: 0.22,
    flatShading: true,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3e44'),
    roughness: 0.72,
    metalness: 0.28,
    flatShading: true,
  });
  const bucketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b6b8be'),
    roughness: 0.42,
    metalness: 0.46,
    flatShading: true,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8ccd2'),
    roughness: 0.28,
    metalness: 0.64,
    flatShading: true,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7f95dc'),
    roughness: 0.2,
    metalness: 0.14,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const loaderDecalMat = new THREE.MeshStandardMaterial({
    map: loaderDecalTex,
    transparent: true,
    alphaTest: 0.2,
    roughness: 0.5,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.48,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff5d6'),
    emissive: new THREE.Color('#ffd97a'),
    emissiveIntensity: 1.65,
    roughness: 0.18,
    metalness: 0.05,
    flatShading: true,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f0452e'),
    emissive: new THREE.Color('#db3214'),
    emissiveIntensity: 1.15,
    roughness: 0.24,
    metalness: 0.08,
    flatShading: true,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#424447'),
    roughness: 0.88,
    metalness: 0.06,
    flatShading: true,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#adb0b6'),
    roughness: 0.36,
    metalness: 0.44,
    flatShading: true,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f737a'),
    roughness: 0.4,
    metalness: 0.46,
    flatShading: true,
  });

  const allMaterials: THREE.Material[] = [
    yellowPaint,
    charcoalMat,
    darkIronMat,
    bucketMat,
    chromeMat,
    glass,
    loaderDecalMat,
    plateMat,
    headlightMat,
    taillightMat,
    tireMat,
    rimMat,
    hubMat,
  ];

  // --- Proportions (iconic compact loader with HUGE rear wheels vs small front wheels!) ---
  const frontR = 0.285;
  const frontW = 0.23;
  const frontAxleZ = 0.72;
  const frontTrackX = 0.67;

  const rearR = 0.445; // ~1.56x larger than front wheels!
  const rearW = 0.33;
  const rearAxleZ = -0.78;
  const rearTrackX = 0.73;

  const root = new THREE.Group();
  root.name = 'mini_tractor_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];

  // --- 1. Chassis Tub, Axles & Side Boarding Steps ---
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis_and_steps';
  tagExplode(chassisGroup, [0, -0.08, 0]);
  bodyTiltGroup.add(chassisGroup);
  explodeParts.push(chassisGroup);

  // Main charcoal industrial belly tub
  const mainTub = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.36, 1.88), charcoalMat);
  mainTub.position.set(0, 0.48, -0.04);
  chassisGroup.add(mainTub);

  // Front & rear heavy axle beams bridging wheels
  const frontAxle = new THREE.Mesh(new THREE.BoxGeometry(frontTrackX * 2 - 0.1, 0.12, 0.14), darkIronMat);
  frontAxle.position.set(0, frontR, frontAxleZ);
  chassisGroup.add(frontAxle);

  const rearAxle = new THREE.Mesh(new THREE.BoxGeometry(rearTrackX * 2 - 0.1, 0.16, 0.18), darkIronMat);
  rearAxle.position.set(0, rearR, rearAxleZ);
  chassisGroup.add(rearAxle);

  // Side boarding steps between front & rear wheels (deep recessed 2-step housing matching photo!)
  for (const side of [1, -1] as const) {
    const stepGroup = new THREE.Group();
    stepGroup.name = side === 1 ? 'boarding_steps_l' : 'boarding_steps_r';
    const stepZ = -0.04;
    const stepLen = 0.44;
    const innerX = side * 0.41;
    const outerX = side * 0.65;
    const midX = (innerX + outerX) / 2;
    const spanX = Math.abs(outerX - innerX);

    // Bottom horizontal floor tread lip (protrudes fully to outerX)
    const bottomTread = new THREE.Mesh(
      new THREE.BoxGeometry(spanX, 0.045, stepLen),
      charcoalMat
    );
    bottomTread.position.set(midX, 0.325, stepZ);
    stepGroup.add(bottomTread);

    // Middle recessed horizontal step tread
    const midTread = new THREE.Mesh(
      new THREE.BoxGeometry(spanX * 0.78, 0.042, stepLen - 0.06),
      charcoalMat
    );
    midTread.position.set(innerX + side * (spanX * 0.39), 0.485, stepZ);
    stepGroup.add(midTread);

    // Solid thick rear side cheek wall (vertical against rear fender front)
    const rearWall = new THREE.Mesh(
      new THREE.BoxGeometry(spanX, 0.34, 0.048),
      charcoalMat
    );
    rearWall.position.set(midX, 0.47, stepZ - stepLen / 2 + 0.024);
    stepGroup.add(rearWall);

    // Solid sloped front side cheek wall (angled industrial step guard!)
    const frontCheekGeo = extrudeSideProfileX(
      [
        [stepZ + stepLen / 2 - 0.06, 0.305],
        [stepZ + stepLen / 2 + 0.015, 0.305],
        [stepZ + stepLen / 2 - 0.025, 0.64],
        [stepZ + stepLen / 2 - 0.085, 0.64],
      ],
      spanX
    );
    const frontWall = new THREE.Mesh(frontCheekGeo, charcoalMat);
    frontWall.position.set(midX, 0, 0);
    stepGroup.add(frontWall);

    chassisGroup.add(stepGroup);
  }

  // --- 2. Narrow Yellow Engine Hood + Charcoal Center Stripe ---
  const hoodGroup = new THREE.Group();
  hoodGroup.name = 'engine_hood';
  tagExplode(hoodGroup, [0, 0.18, 0.10]);
  bodyTiltGroup.add(hoodGroup);
  explodeParts.push(hoodGroup);

  // Extruded chamfered yellow hood side profile (tall at cowl, slopes subtly forward)
  const hoodGeo = extrudeSideProfileX(
    [
      [0.14, 0.62],
      [1.04, 0.62],
      [1.04, 0.89],
      [0.86, 1.00],
      [0.14, 1.06],
    ],
    0.72
  );
  const hoodMesh = new THREE.Mesh(hoodGeo, yellowPaint);
  hoodMesh.name = 'hood_body';
  hoodGroup.add(hoodMesh);

  // Bold charcoal center stripe running along the top hood & down the headlight nose!
  const stripeGeo = extrudeSideProfileX(
    [
      [0.14, 0.99],
      [0.86, 0.94],
      [1.052, 0.84],
      [1.052, 0.64],
      [1.02, 0.64],
      [1.02, 0.90],
      [0.86, 1.008],
      [0.14, 1.068],
    ],
    0.28
  );
  const stripeMesh = new THREE.Mesh(stripeGeo, charcoalMat);
  hoodGroup.add(stripeMesh);

  // --- 3. Tall Tapered Industrial Cab & Yellow Overhanging Roof ---
  const cabGroup = new THREE.Group();
  cabGroup.name = 'tractor_cab';
  tagExplode(cabGroup, [0, 0.34, -0.06]);
  bodyTiltGroup.add(cabGroup);
  explodeParts.push(cabGroup);

  const cabY0 = 0.66;
  const cabY1 = 1.72;
  const cabHalfW0 = 0.52;
  const cabHalfW1 = 0.44;
  const cabZF0 = 0.22;
  const cabZF1 = 0.12;
  const cabZR0 = -0.82;
  const cabZR1 = -0.74;

  // Tapered charcoal cab core
  const cabGeo = new THREE.BufferGeometry();
  {
    const v = [
      [cabHalfW0, cabY0, cabZF0],   // 0 FRB
      [-cabHalfW0, cabY0, cabZF0],  // 1 FLB
      [-cabHalfW0, cabY0, cabZR0],  // 2 RLB
      [cabHalfW0, cabY0, cabZR0],   // 3 RRB
      [cabHalfW1, cabY1, cabZF1],   // 4 FRT
      [-cabHalfW1, cabY1, cabZF1],  // 5 FLT
      [-cabHalfW1, cabY1, cabZR1],  // 6 RLT
      [cabHalfW1, cabY1, cabZR1],   // 7 RRT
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
    cabGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cabGeo.computeVertexNormals();
  }
  const cabCore = new THREE.Mesh(cabGeo, charcoalMat);
  cabCore.name = 'cab_cage';
  cabGroup.add(cabCore);

  // Yellow overhanging cab roof cap
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.13, 0.96),
    yellowPaint
  );
  roofCap.position.set(0, cabY1 + 0.065, (cabZF1 + cabZR1) / 2 + 0.01);
  roofCap.name = 'cab_roof';
  cabGroup.add(roofCap);

  // Front windshield glass
  {
    const eps = 0.009;
    const pAt = (t: number, xFrac: number): [number, number, number] => {
      const hw = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, t) - 0.065;
      return [
        xFrac * hw,
        THREE.MathUtils.lerp(1.06, cabY1 - 0.06, t) + eps * 0.12,
        THREE.MathUtils.lerp(cabZF0, cabZF1, t) + eps,
      ];
    };
    const ws = new THREE.Mesh(
      createQuadGeometry(pAt(0, -1), pAt(0, 1), pAt(1, 1), pAt(1, -1)),
      glass
    );
    cabGroup.add(ws);
  }

  // Rear cab window glass
  {
    const eps = 0.009;
    const pAt = (t: number, xFrac: number): [number, number, number] => {
      const hw = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, t) - 0.075;
      return [
        xFrac * hw,
        THREE.MathUtils.lerp(1.04, cabY1 - 0.07, t) + eps * 0.12,
        THREE.MathUtils.lerp(cabZR0, cabZR1, t) - eps,
      ];
    };
    const rw = new THREE.Mesh(
      createQuadGeometry(pAt(0, 1), pAt(0, -1), pAt(1, -1), pAt(1, 1)),
      glass
    );
    cabGroup.add(rw);
  }

  // Twin side cab windows (front door + narrow rear quarter) + silver door handles
  const doorHandleGeo = new THREE.BoxGeometry(0.032, 0.028, 0.12);
  for (const side of [1, -1] as const) {
    const xAt = (t: number): number =>
      side * (THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, t) + 0.008);

    const makeSidePane = (tB: number, tT: number, zFB: number, zRB: number, zFT: number, zRT: number) => {
      const pFL: [number, number, number] = [xAt(tB), THREE.MathUtils.lerp(cabY0, cabY1, tB), zFB];
      const pRL: [number, number, number] = [xAt(tB), THREE.MathUtils.lerp(cabY0, cabY1, tB), zRB];
      const pRT: [number, number, number] = [xAt(tT), THREE.MathUtils.lerp(cabY0, cabY1, tT), zRT];
      const pFT: [number, number, number] = [xAt(tT), THREE.MathUtils.lerp(cabY0, cabY1, tT), zFT];
      return new THREE.Mesh(
        side === 1
          ? createQuadGeometry(pFL, pRL, pRT, pFT)
          : createQuadGeometry(pRL, pFL, pFT, pRT),
        glass
      );
    };

    cabGroup.add(makeSidePane(0.36, 0.93, 0.10, -0.34, 0.04, -0.34));
    cabGroup.add(makeSidePane(0.36, 0.93, -0.42, -0.71, -0.42, -0.66));

    const handle = new THREE.Mesh(doorHandleGeo, chromeMat);
    handle.position.set(side * (cabHalfW0 + 0.005), 0.94, -0.14);
    cabGroup.add(handle);
  }

  // --- 4. Crisp Angled Yellow Rear Fenders ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'rear_fenders';
  tagExplode(fendersGroup, [0, 0.14, -0.10]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  const rearFenderGeo = extrudeSideProfileX(
    [
      [-0.28, 0.56],
      [-0.44, 0.96],
      [-1.08, 0.99],
      [-1.24, 0.84],
      [-1.17, 0.78],
      [-1.04, 0.91],
      [-0.50, 0.89],
      [-0.36, 0.54],
    ],
    0.34
  );

  for (const side of [1, -1] as const) {
    const rf = new THREE.Mesh(rearFenderGeo, yellowPaint);
    rf.position.set(side * 0.72, 0, 0);
    rf.name = side === 1 ? 'rear_fender_l' : 'rear_fender_r';
    fendersGroup.add(rf);
  }

  // --- 5. Tall Vertical Silver Exhaust Stack (right/-X side bolted into hood matching photo!) ---
  const exhaustGroup = new THREE.Group();
  exhaustGroup.name = 'exhaust_stack';
  tagExplode(exhaustGroup, [-0.24, 0.28, 0.04]);
  bodyTiltGroup.add(exhaustGroup);
  explodeParts.push(exhaustGroup);

  const exX = -0.43;
  const exZ = 0.30;

  // Horizontal mounting elbow anchoring stack solidly into the yellow hood wall (zero floating!)
  const mountElbow = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.085, 0.085),
    darkIronMat
  );
  mountElbow.position.set(-0.375, 0.90, exZ);
  exhaustGroup.add(mountElbow);

  // One-piece stepped vertical muffler & lower neck via LatheGeometry (clean crisp low-poly bevels!)
  const stackPts = [
    new THREE.Vector2(0.036, 0.86),
    new THREE.Vector2(0.044, 0.96),
    new THREE.Vector2(0.078, 1.00),
    new THREE.Vector2(0.078, 1.50),
    new THREE.Vector2(0.044, 1.54),
    new THREE.Vector2(0.042, 1.72),
  ];
  const stackGeo = new THREE.LatheGeometry(stackPts, 7);
  const stackBody = new THREE.Mesh(stackGeo, chromeMat);
  stackBody.position.set(exX, 0, exZ);
  exhaustGroup.add(stackBody);

  // Forward-angled exhaust spout matching photo silhouette (leans slightly forward/+Z)
  const tipPivot = new THREE.Group();
  tipPivot.position.set(exX, 1.71, exZ);
  tipPivot.rotation.x = 0.50;
  exhaustGroup.add(tipPivot);

  const tipPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.041, 0.042, 0.17, 7, 1, true),
    chromeMat
  );
  tipPipe.position.set(0, 0.075, 0);
  tipPivot.add(tipPipe);

  // Dark inner bore cap inside tip opening so exhaust looks genuinely hollow from front 3/4 view!
  const boreCap = new THREE.Mesh(
    new THREE.CircleGeometry(0.039, 7).rotateX(-Math.PI / 2),
    darkIronMat
  );
  boreCap.position.set(0, 0.158, 0);
  tipPivot.add(boreCap);

  // --- 6. Front Loader Boom Arms, Pistons & Hollow Silver Bucket ---
  const loaderGroup = new THREE.Group();
  loaderGroup.name = 'front_loader_assembly';
  tagExplode(loaderGroup, [0, 0.06, 0.36]);
  bodyTiltGroup.add(loaderGroup);
  explodeParts.push(loaderGroup);

  // Twin heavy charcoal boom arms with crisp "LOADER" decals
  const boomGeo = extrudeSideProfileX(
    [
      [0.24, 0.80],
      [0.34, 0.80],
      [0.34, 0.58],
      [1.14, 0.28],
      [1.14, 0.40],
      [0.24, 0.82],
    ],
    0.095
  );
  // Simpler crisp diagonal arm bar matching photo cleanly
  const boomBarGeo = extrudeSideProfileX(
    [
      [0.20, 0.62],
      [0.36, 0.52],
      [1.15, 0.24],
      [1.15, 0.37],
      [0.34, 0.78],
      [0.20, 0.80],
    ],
    0.09
  );
  boomGeo.dispose();

  const decalGeo = new THREE.PlaneGeometry(0.46, 0.115);
  for (const side of [1, -1] as const) {
    const arm = new THREE.Mesh(boomBarGeo, charcoalMat);
    arm.position.set(side * 0.43, 0, 0);
    loaderGroup.add(arm);

    // Outward-facing "LOADER" stencil on angled boom face
    const decal = new THREE.Mesh(decalGeo, loaderDecalMat);
    decal.rotation.order = 'YXZ';
    decal.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    decal.rotation.x = 0.0;
    decal.rotation.z = side === 1 ? 0.44 : -0.44;
    decal.position.set(side * 0.48, 0.56, 0.66);
    loaderGroup.add(decal);

    // Silver hydraulic tilt cylinder tucked beneath boom arm
    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.58, 6, 1, true),
      chromeMat
    );
    piston.position.set(side * 0.425, 0.40, 0.72);
    piston.rotation.x = 1.24;
    loaderGroup.add(piston);
  }

  // Hollow silver-gray front loader bucket (extruded C-scoop + twin triangular cheek plates!)
  const bucketWidth = 1.18;
  const bucketShellGeo = extrudeSideProfileX(
    [
      [1.10, 0.14],
      [1.50, 0.14],
      [1.48, 0.19],
      [1.17, 0.21],
      [1.18, 0.48],
      [1.10, 0.50],
    ],
    bucketWidth
  );
  const bucketShell = new THREE.Mesh(bucketShellGeo, bucketMat);
  bucketShell.name = 'loader_bucket';
  loaderGroup.add(bucketShell);

  const cheekGeo = extrudeSideProfileX(
    [
      [1.10, 0.14],
      [1.50, 0.14],
      [1.18, 0.48],
      [1.10, 0.50],
    ],
    0.045
  );
  for (const side of [1, -1] as const) {
    const cheek = new THREE.Mesh(cheekGeo, bucketMat);
    cheek.position.set(side * (bucketWidth / 2 - 0.022), 0, 0);
    loaderGroup.add(cheek);
  }

  // Crossbar linking bucket rear to boom arm tips
  const bucketBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.10, 0.08), darkIronMat);
  bucketBar.position.set(0, 0.30, 1.12);
  loaderGroup.add(bucketBar);

  // --- 7. Lights (twin glowing nose headlights + rear orange-red taillights) ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';
  tagExplode(lightsGroup, [0, 0.06, 0.16]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  const hlBezelGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.036, 18, 1, true);
  hlBezelGeo.rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.098, 18);

  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, chromeMat);
    bezel.position.set(side * 0.21, 0.78, 1.052);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlightMat);
    lens.position.set(side * 0.21, 0.78, 1.069);
    lightsGroup.add(lens);

    // Rear fender-tip red-orange taillights
    const tlFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.05), darkIronMat);
    tlFrame.position.set(side * 0.68, 0.89, -1.16);
    lightsGroup.add(tlFrame);

    const tlLens = new THREE.Mesh(new THREE.PlaneGeometry(0.125, 0.062), taillightMat);
    tlLens.rotation.y = Math.PI;
    tlLens.position.set(side * 0.68, 0.89, -1.188);
    lightsGroup.add(tlLens);
  }

  // --- 8. Rear Counterweight, Tow Hitch & "LDR-16" Plate ---
  const rearGroup = new THREE.Group();
  rearGroup.name = 'rear_counterweight';
  tagExplode(rearGroup, [0, -0.02, -0.22]);
  bodyTiltGroup.add(rearGroup);
  explodeParts.push(rearGroup);

  const counterweight = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.24, 0.22), charcoalMat);
  counterweight.position.set(0, 0.56, -1.04);
  rearGroup.add(counterweight);

  const hitchBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.14), darkIronMat);
  hitchBlock.position.set(0, 0.42, -1.18);
  rearGroup.add(hitchBlock);

  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.17), plateMat);
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, 0.56, -1.155);
  rearGroup.add(rearPlate);

  // --- 9. Asymmetric Cogged Tractor Wheels (BOTH grounded exact at y = 0.0000!) ---
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  const wheelDefs: Array<{
    name: string;
    x: number;
    y: number;
    z: number;
    r: number;
    w: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
    offset: [number, number, number];
  }> = [
    { name: 'wheel_fl', x: frontTrackX, y: frontR, z: frontAxleZ, r: frontR, w: frontW, dish: 0.055, side: 'left', isFront: true, offset: [0.34, -0.04, 0.14] },
    { name: 'wheel_fr', x: -frontTrackX, y: frontR, z: frontAxleZ, r: frontR, w: frontW, dish: 0.055, side: 'right', isFront: true, offset: [-0.34, -0.04, 0.14] },
    { name: 'wheel_rl', x: rearTrackX, y: rearR, z: rearAxleZ, r: rearR, w: rearW, dish: 0.095, side: 'left', isFront: false, offset: [0.42, -0.04, -0.16] },
    { name: 'wheel_rr', x: -rearTrackX, y: rearR, z: rearAxleZ, r: rearR, w: rearW, dish: 0.095, side: 'right', isFront: false, offset: [-0.42, -0.04, -0.16] },
  ];

  for (const def of wheelDefs) {
    const { wheelGroup, spinGroup } = createTractorWheel({
      radius: def.r,
      width: def.w,
      dishDepth: def.dish,
      side: def.side,
      tireMat,
      rimMat,
      hubMat,
    });
    wheelGroup.name = def.name;
    wheelGroup.position.set(def.x, def.y, def.z);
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
    headlightMat.emissiveIntensity = enabled ? 1.65 : 0.06;
    taillightMat.emissiveIntensity = enabled ? 1.15 : 0.06;
  };

  const setPaintColor = (hex: string): void => {
    yellowPaint.color.set(hex);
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
    markerMaterials: [],
    stats,
    setLightsEnabled,
    setPaintColor,
    dispose,
  };
}
