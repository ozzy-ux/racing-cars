import * as THREE from 'three';
import {
  computeObjectStats,
  createDriftWheel,
  createQuadGeometry,
  createWidebodyFenderGeometry,
  disposeGeometries,
  extrudeSideProfileX,
} from '../geometryHelpers';
import { createHatchMaterials, createPlateTexture } from '../materials';
import type { BuiltVehicle } from '../types';

/**
 * Helper to create a clean watertight tapered greenhouse frustum (8 vertices)
 * between a bottom rectangle (y0) and top rectangle (y1).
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

  // 8 corners:
  // bottom: 0=FL(+X,+Z), 1=FR(-X,+Z), 2=RR(-X,-Z), 3=RL(+X,-Z)
  // top:    4=FL(+X,+Z), 5=FR(-X,+Z), 6=RR(-X,-Z), 7=RL(+X,-Z)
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

  // Counter-clockwise winding viewed from outside for every face
  const quads: Array<[number, number, number, number]> = [
    [1, 0, 4, 5], // Front (+Z)
    [3, 2, 6, 7], // Rear (-Z)
    [0, 3, 7, 4], // Left (+X)
    [2, 1, 5, 6], // Right (-X)
    [5, 4, 7, 6], // Top (+Y)
    [2, 3, 0, 1], // Bottom (-Y)
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  for (const [a, b, c, d] of quads) {
    const pA = v[a];
    const pB = v[b];
    const pC = v[c];
    const pD = v[d];
    // Split quad into 2 non-indexed triangles for crisp flat shading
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
 * Helper to linearly interpolate along the cabin side wall from bottom (t=0) to top (t=1)
 * and front (u=0) to rear (u=1) for exact flush window placement.
 */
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

/** Samples a wheel-arch opening from front lip to rear lip in (z, y). */
function sampleWheelArch(
  centerZ: number,
  radiusZ: number,
  radiusY: number,
  sillY: number,
  steps: number
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = t * Math.PI; // 0 = front (+Z) -> PI = rear (-Z)
    const z = centerZ + Math.cos(angle) * radiusZ;
    const y = sillY + Math.sin(angle) * radiusY;
    pts.push([z, y]);
  }
  return pts;
}

/**
 * Vehicle #1: Drift Compact Hatch (هاچ‌بک شهری کوچولو)
 * Built procedurally to match drift_compact_hatch_1798183365402.jpg while fixing
 * its reference flaws: symmetric side mirrors, anchored two-endplate rear wing,
 * clean symmetrical bumperettes, real wheel well liners, and a complete rear view.
 */
export function buildCompactHatch(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const mats = createHatchMaterials(options?.paintHex ?? '#3ba4e6');
  const plateTex = createPlateTexture(options?.maxAnisotropy ?? 4);
  mats.plateWhite.map = plateTex;
  mats.plateWhite.needsUpdate = true;

  const root = new THREE.Group();
  root.name = 'compact_hatch_root';

  // Body group tilts during drift/suspension preview while wheels stay planted on y=0
  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  // Core shared dimensions
  const wheelR = 0.31;
  const frontAxleZ = 0.90;
  const rearAxleZ = -0.88;
  const bodyHalfW = 0.78;
  const bodyWidth = bodyHalfW * 2;
  const beltlineY = 0.79;

  // --- 1. LOWER MAIN BODY HULL (with carved wheel arch cutouts!) ---
  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = 'lower_body';
  const hullProfile: Array<[number, number]> = [
    // Start rear bottom -> go CCW around rear -> hood -> front -> bottom cutouts
    [-1.36, 0.21],
    [-1.43, 0.25],
    [-1.46, 0.38],
    [-1.46, 0.58],
    [-1.42, 0.72],
    [-1.32, 0.79],
    [0.22, 0.795],
    [0.57, 0.79],
    [1.08, 0.75],
    [1.30, 0.70],
    [1.42, 0.64],
    [1.45, 0.52],
    [1.45, 0.32],
    [1.40, 0.24],
    [1.34, 0.21],
    // Front wheel arch cutout
    ...sampleWheelArch(frontAxleZ, 0.355, 0.355, 0.21, 12),
    // Rocker sill span between wheels
    [-0.525, 0.21],
    // Rear wheel arch cutout
    ...sampleWheelArch(rearAxleZ, 0.355, 0.355, 0.21, 12),
  ];
  const hullGeo = extrudeSideProfileX(hullProfile, bodyWidth, {
    bevelThickness: 0.014,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  const hullMesh = new THREE.Mesh(hullGeo, mats.bodyPaint);
  hullMesh.name = 'hull_shell';
  lowerBodyGroup.add(hullMesh);

  // Subtle central hood raised ridge seated cleanly flush with beltline
  const hoodRidgeGeo = new THREE.BoxGeometry(0.88, 0.018, 0.70);
  const hoodRidge = new THREE.Mesh(hoodRidgeGeo, mats.bodyPaint);
  hoodRidge.position.set(0, 0.748, 0.98);
  hoodRidge.rotation.x = 0.11;
  lowerBodyGroup.add(hoodRidge);

  // Dark recessed front grille between the round lamps
  const grilleGeo = new THREE.BoxGeometry(0.50, 0.12, 0.035);
  const grilleMesh = new THREE.Mesh(grilleGeo, mats.darkTrim);
  grilleMesh.position.set(0, 0.505, 1.472);
  lowerBodyGroup.add(grilleMesh);
  const grilleBarGeo = new THREE.BoxGeometry(0.46, 0.012, 0.016);
  for (const gy of [0.472, 0.505, 0.538]) {
    const bar = new THREE.Mesh(grilleBarGeo, mats.bumperGray);
    bar.position.set(0, gy, 1.490);
    lowerBodyGroup.add(bar);
  }

  // Front lower chin air dam / valence recess
  const valenceGeo = new THREE.BoxGeometry(1.18, 0.12, 0.08);
  const valenceMesh = new THREE.Mesh(valenceGeo, mats.darkTrim);
  valenceMesh.position.set(0, 0.26, 1.405);
  lowerBodyGroup.add(valenceMesh);

  // Dark solid recessed chassis/undertray + inner wheel well liners (zero see-through!)
  const undertrayGeo = new THREE.BoxGeometry(1.18, 0.46, 2.66);
  const undertrayMesh = new THREE.Mesh(undertrayGeo, mats.wheelWell);
  undertrayMesh.position.set(0, 0.44, 0.01);
  lowerBodyGroup.add(undertrayMesh);

  // Bottom skid plate slightly below sills
  const skidGeo = new THREE.BoxGeometry(1.42, 0.06, 1.02);
  const skidMesh = new THREE.Mesh(skidGeo, mats.darkTrim);
  skidMesh.position.set(0, 0.22, 0.01);
  lowerBodyGroup.add(skidMesh);

  enableShadows(lowerBodyGroup);
  tagExplode(lowerBodyGroup, [0, 0.0, 0]);
  bodyTiltGroup.add(lowerBodyGroup);
  explodeParts.push(lowerBodyGroup);

  // --- 2. WIDEBODY FENDER FLARES & SIDE SKIRTS ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';

  const frontFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.348,
    outerRadius: 0.488,
    bottomY: -0.10,
    width: 0.155,
    segments: 14,
  });

  const rearFenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.348,
    outerRadius: 0.498,
    bottomY: -0.10,
    width: 0.19,
    segments: 14,
  });

  // Left (+X) & Right (-X) fenders using rotation.y = PI for clean outward normals
  const fL = new THREE.Mesh(frontFenderGeo, mats.bodyPaint);
  fL.position.set(bodyHalfW - 0.01, wheelR, frontAxleZ);
  fendersGroup.add(fL);

  const fR = new THREE.Mesh(frontFenderGeo, mats.bodyPaint);
  fR.rotation.y = Math.PI;
  fR.position.set(-(bodyHalfW - 0.01), wheelR, frontAxleZ);
  fendersGroup.add(fR);

  const rL = new THREE.Mesh(rearFenderGeo, mats.bodyPaint);
  rL.position.set(bodyHalfW - 0.01, wheelR, rearAxleZ);
  fendersGroup.add(rL);

  const rR = new THREE.Mesh(rearFenderGeo, mats.bodyPaint);
  rR.rotation.y = Math.PI;
  rR.position.set(-(bodyHalfW - 0.01), wheelR, rearAxleZ);
  fendersGroup.add(rR);

  // Sculpted side skirt rocker extensions joining front & rear fenders
  const skirtGeo = new THREE.BoxGeometry(0.10, 0.10, 1.04);
  for (const side of [1, -1] as const) {
    const skirt = new THREE.Mesh(skirtGeo, mats.bodyPaint);
    skirt.position.set(side * (bodyHalfW + 0.042), 0.262, 0.01);
    fendersGroup.add(skirt);
  }

  // Dark cylindrical wheel-well liners so the arches read as real cavities
  const wellGeo = new THREE.CylinderGeometry(0.332, 0.332, 0.22, 18, 1, true);
  wellGeo.rotateZ(Math.PI / 2);
  for (const z of [frontAxleZ, rearAxleZ]) {
    for (const side of [1, -1] as const) {
      const well = new THREE.Mesh(wellGeo, mats.wheelWell);
      well.position.set(side * (bodyHalfW - 0.08), wheelR, z);
      fendersGroup.add(well);
    }
  }

  enableShadows(fendersGroup);
  tagExplode(fendersGroup, [0, 0.15, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  // --- 3. CABIN GREENHOUSE (White roof frame + Blue C-pillar shell) ---
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'cabin_greenhouse';

  const cabY0 = beltlineY - 0.01;
  const cabY1 = 1.44;
  const cabHalfW0 = 0.74;
  const cabHalfW1 = 0.625;
  const cabFrontZ0 = 0.56;
  const cabFrontZ1 = 0.24;
  // Split seam where white roof meets blue C-pillar flank
  const seamZ0 = -0.86;
  const seamZ1 = -0.78;
  const cabRearZ0 = -1.32;
  const cabRearZ1 = -0.96;

  // Front/main greenhouse box in crisp WHITE (A-pillars, B-pillars, roof cap!)
  const whiteCabinGeo = createTaperedPrism({
    y0: cabY0,
    y1: cabY1,
    halfW0: cabHalfW0,
    halfW1: cabHalfW1,
    zFront0: cabFrontZ0,
    zFront1: cabFrontZ1,
    zRear0: seamZ0,
    zRear1: seamZ1,
  });
  const whiteCabinMesh = new THREE.Mesh(whiteCabinGeo, mats.roofWhite);
  whiteCabinMesh.name = 'white_roof_frame';
  cabinGroup.add(whiteCabinMesh);

  // Rear C-pillar / hatch upper block in SKY BLUE (seamlessly merges into blue flank & wing)
  const blueRearGeo = createTaperedPrism({
    y0: cabY0,
    y1: cabY1 - 0.002,
    halfW0: cabHalfW0,
    halfW1: cabHalfW1,
    zFront0: seamZ0,
    zFront1: seamZ1,
    zRear0: cabRearZ0,
    zRear1: cabRearZ1,
  });
  const blueRearMesh = new THREE.Mesh(blueRearGeo, mats.bodyPaint);
  blueRearMesh.name = 'blue_c_pillar';
  cabinGroup.add(blueRearMesh);

  enableShadows(cabinGroup);
  tagExplode(cabinGroup, [0, 0.55, 0]);
  bodyTiltGroup.add(cabinGroup);
  explodeParts.push(cabinGroup);

  // --- 4. MATTE PERIWINKLE-BLUE WINDOWS (aligned strictly on sloped cabin planes!) ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows';

  // Helper to inset quad along the front/rear sloped face
  const faceOffset = 0.009;
  // Front windshield
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabFrontZ0 - cabFrontZ1);
    const nY = (cabFrontZ0 - cabFrontZ1) / nLen;
    const nZ = (cabY1 - cabY0) / nLen;
    const tBot = 0.08;
    const tTop = 0.90;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.08;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.075;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabFrontZ0, cabFrontZ1, tTop) + nZ * faceOffset;
    const wsGeo = createQuadGeometry(
      [-xBot, yBot, zBot],
      [xBot, yBot, zBot],
      [xTop, yTop, zTop],
      [-xTop, yTop, zTop]
    );
    const wsMesh = new THREE.Mesh(wsGeo, mats.glass);
    wsMesh.name = 'windshield';
    windowsGroup.add(wsMesh);
  }

  // Rear hatch window (on the sloped blue rear face)
  {
    const nLen = Math.hypot(cabY1 - cabY0, cabRearZ1 - cabRearZ0);
    const nY = (cabRearZ1 - cabRearZ0) / nLen;
    const nZ = -(cabY1 - cabY0) / nLen;
    const tBot = 0.14;
    const tTop = 0.87;
    const xBot = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tBot) - 0.10;
    const xTop = THREE.MathUtils.lerp(cabHalfW0, cabHalfW1, tTop) - 0.095;
    const yBot = THREE.MathUtils.lerp(cabY0, cabY1, tBot) + nY * faceOffset;
    const zBot = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tBot) + nZ * faceOffset;
    const yTop = THREE.MathUtils.lerp(cabY0, cabY1, tTop) + nY * faceOffset;
    const zTop = THREE.MathUtils.lerp(cabRearZ0, cabRearZ1, tTop) + nZ * faceOffset;
    const rwGeo = createQuadGeometry(
      [xBot, yBot, zBot],
      [-xBot, yBot, zBot],
      [-xTop, yTop, zTop],
      [xTop, yTop, zTop]
    );
    const rwMesh = new THREE.Mesh(rwGeo, mats.glass);
    rwMesh.name = 'rear_window';
    windowsGroup.add(rwMesh);

    // Crisp anchored rear windshield wiper seated at bottom edge of rear window
    const wiperPivot = new THREE.Group();
    wiperPivot.position.set(0.0, yBot + 0.015, zBot - 0.016);
    const pivotCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.028, 12).rotateX(Math.PI / 2),
      mats.darkTrim
    );
    wiperPivot.add(pivotCap);

    const wiperBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.026, 0.02),
      mats.darkTrim
    );
    wiperBlade.position.set(-0.18, 0.055, -0.008);
    wiperBlade.rotation.z = -0.26;
    wiperPivot.rotation.x = Math.atan2(cabRearZ1 - cabRearZ0, cabY1 - cabY0);
    wiperPivot.add(wiperBlade);
    windowsGroup.add(wiperPivot);
  }

  // Left & Right side windows (Door window + Rear Quarter window on white frame)
  for (const side of [1, -1] as const) {
    const tBot = 0.085;
    const tTop = 0.89;
    const eps = 0.011;

    // Front door window (u from 0.08 to 0.56 along white cabin section)
    const dFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tBot, 0.08, eps);
    const dRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tBot, 0.56, eps);
    const dRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tTop, 0.56, eps);
    const dFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tTop, 0.08, eps);

    const doorWinGeo =
      side === 1
        ? createQuadGeometry(dFL, dRL, dRT, dFT)
        : createQuadGeometry(dRL, dFL, dFT, dRT);
    windowsGroup.add(new THREE.Mesh(doorWinGeo, mats.glass));

    // Rear quarter window (u from 0.62 to 0.96 along white cabin section, ending right at blue C-pillar!)
    const qFL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tBot, 0.62, eps);
    const qRL = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tBot, 0.96, eps);
    const qRT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tTop, 0.96, eps);
    const qFT = cabinSidePoint(side, cabHalfW0, cabHalfW1, cabY0, cabY1, cabFrontZ0, cabFrontZ1, seamZ0, seamZ1, tTop, 0.62, eps);

    const qtrWinGeo =
      side === 1
        ? createQuadGeometry(qFL, qRL, qRT, qFT)
        : createQuadGeometry(qRL, qFL, qFT, qRT);
    windowsGroup.add(new THREE.Mesh(qtrWinGeo, mats.glass));
  }

  enableShadows(windowsGroup, false, true);
  tagExplode(windowsGroup, [0, 0.85, 0]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // --- 5. COMPACT ROOF-LIP SPOILER seated on the rear edge of the white roof ---
  const spoilerGroup = new THREE.Group();
  spoilerGroup.name = 'roof_spoiler';

  const wingBladeGeo = new THREE.BoxGeometry(1.22, 0.048, 0.24);
  const wingBlade = new THREE.Mesh(wingBladeGeo, mats.bodyPaint);
  wingBlade.position.set(0, 1.462, -0.92);
  wingBlade.rotation.x = -0.22;
  spoilerGroup.add(wingBlade);

  const lipGeo = new THREE.BoxGeometry(1.24, 0.032, 0.10);
  const lip = new THREE.Mesh(lipGeo, mats.bodyPaint);
  lip.position.set(0, 1.442, -0.80);
  spoilerGroup.add(lip);

  const endplateProfile: Array<[number, number]> = [
    [-0.72, 1.38],
    [-1.00, 1.36],
    [-1.04, 1.50],
    [-0.90, 1.53],
    [-0.74, 1.46],
  ];
  const endplateGeo = extrudeSideProfileX(endplateProfile, 0.042);
  for (const side of [1, -1] as const) {
    const ep = new THREE.Mesh(endplateGeo, mats.bodyPaint);
    ep.position.x = side * 0.59;
    spoilerGroup.add(ep);
  }

  enableShadows(spoilerGroup);
  tagExplode(spoilerGroup, [0, 0.95, -0.45]);
  bodyTiltGroup.add(spoilerGroup);
  explodeParts.push(spoilerGroup);

  // --- 6. SYMMETRICAL FRONT & REAR BUMPERS ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers';

  // Front bumper + sleek symmetrical bumperettes (clean gap below headlights)
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.088, 0.11),
    mats.bumperGray
  );
  frontBumper.position.set(0, 0.292, 1.492);
  bumpersGroup.add(frontBumper);

  const bumperCornerGeo = new THREE.BoxGeometry(0.16, 0.088, 0.10);
  for (const side of [1, -1] as const) {
    const corner = new THREE.Mesh(bumperCornerGeo, mats.bumperGray);
    corner.position.set(side * 0.78, 0.292, 1.445);
    corner.rotation.y = side * 0.42;
    bumpersGroup.add(corner);
  }

  const guardGeo = new THREE.BoxGeometry(0.09, 0.11, 0.12);
  for (const side of [1, -1] as const) {
    const fg = new THREE.Mesh(guardGeo, mats.bumperGray);
    fg.position.set(side * 0.46, 0.296, 1.502);
    bumpersGroup.add(fg);
  }

  // Rear bumper + wrapped corners
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.088, 0.11),
    mats.bumperGray
  );
  rearBumper.position.set(0, 0.302, -1.505);
  bumpersGroup.add(rearBumper);

  for (const side of [1, -1] as const) {
    const corner = new THREE.Mesh(bumperCornerGeo, mats.bumperGray);
    corner.position.set(side * 0.78, 0.302, -1.455);
    corner.rotation.y = side * -0.42;
    bumpersGroup.add(corner);

    const rg = new THREE.Mesh(guardGeo, mats.bumperGray);
    rg.position.set(side * 0.46, 0.306, -1.515);
    bumpersGroup.add(rg);
  }

  // Rear license plate mounted cleanly on the rear hatch panel
  const plateFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.18, 0.03),
    mats.darkTrim
  );
  plateFrame.position.set(0, 0.56, -1.498);
  bumpersGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.15),
    mats.plateWhite
  );
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.56, -1.516);
  bumpersGroup.add(plateMesh);

  // Compact angled chrome drift exhaust tip peeking under rear-left bumper
  const exhaustGeo = new THREE.CylinderGeometry(0.052, 0.058, 0.28, 16, 1, true);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustOuter = new THREE.Mesh(exhaustGeo, mats.chrome);
  exhaustOuter.position.set(-0.46, 0.23, -1.52);
  exhaustOuter.rotation.y = 0.08;
  bumpersGroup.add(exhaustOuter);

  const exhaustHole = new THREE.Mesh(
    new THREE.CircleGeometry(0.052, 16).rotateY(Math.PI),
    mats.wheelWell
  );
  exhaustHole.position.set(-0.47, 0.23, -1.655);
  exhaustHole.rotation.y = 0.08;
  bumpersGroup.add(exhaustHole);

  enableShadows(bumpersGroup);
  tagExplode(bumpersGroup, [0, -0.05, 0.45]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  // --- 7. HEADLIGHTS, TAILLIGHTS & AMBER SIDE MARKERS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Round glowing front headlights in crisp beveled circular housings
  const hlHousingGeo = new THREE.CylinderGeometry(0.128, 0.138, 0.048, 20, 1, false);
  hlHousingGeo.rotateX(Math.PI / 2);
  const hlRingGeo = new THREE.TorusGeometry(0.118, 0.012, 8, 20);
  const hlLensGeo = new THREE.CircleGeometry(0.104, 20);

  for (const side of [1, -1] as const) {
    const housing = new THREE.Mesh(hlHousingGeo, mats.bumperGray);
    housing.position.set(side * 0.50, 0.545, 1.468);
    lightsGroup.add(housing);

    const ring = new THREE.Mesh(hlRingGeo, mats.chrome);
    ring.position.set(side * 0.50, 0.545, 1.494);
    lightsGroup.add(ring);

    const lens = new THREE.Mesh(hlLensGeo, mats.headlight);
    lens.position.set(side * 0.50, 0.545, 1.496);
    lightsGroup.add(lens);
  }

  // Amber side markers cleanly seated ahead of front widebody fender cheeks
  const markerGeo = new THREE.CircleGeometry(0.036, 12);
  for (const side of [1, -1] as const) {
    const marker = new THREE.Mesh(markerGeo, mats.amberMarker);
    marker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    marker.position.set(side * 0.788, 0.485, 1.385);
    lightsGroup.add(marker);
  }

  // Rear dual-segment rectangular taillights (brake red + amber corner)
  const tlBezelGeo = new THREE.BoxGeometry(0.32, 0.125, 0.04);
  const tlRedGeo = new THREE.BoxGeometry(0.20, 0.092, 0.035);
  const tlAmberGeo = new THREE.BoxGeometry(0.075, 0.092, 0.035);

  for (const side of [1, -1] as const) {
    const cx = side * 0.53;
    const bezel = new THREE.Mesh(tlBezelGeo, mats.darkTrim);
    bezel.position.set(cx, 0.58, -1.495);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, mats.taillight);
    redLens.position.set(cx - side * 0.042, 0.58, -1.512);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, mats.amberMarker);
    amberLens.position.set(cx + side * 0.105, 0.58, -1.512);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.05, 0.65]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. SYMMETRICAL SIDE MIRRORS & DOOR HANDLES ---
  const trimGroup = new THREE.Group();
  trimGroup.name = 'mirrors_and_handles';

  const mirrorStalkGeo = new THREE.BoxGeometry(0.11, 0.035, 0.045);
  const mirrorCapGeo = new THREE.BoxGeometry(0.12, 0.10, 0.075);
  const mirrorGlassGeo = new THREE.PlaneGeometry(0.095, 0.072);
  const handleGeo = new THREE.BoxGeometry(0.045, 0.038, 0.21);

  for (const side of [1, -1] as const) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.name = side === 1 ? 'mirror_left' : 'mirror_right';
    mirrorUnit.position.set(side * 0.74, 0.855, 0.42);

    const stalk = new THREE.Mesh(mirrorStalkGeo, mats.bodyPaint);
    stalk.position.set(side * 0.05, -0.02, 0);
    stalk.rotation.z = side * 0.36;
    mirrorUnit.add(stalk);

    const cap = new THREE.Mesh(mirrorCapGeo, mats.bodyPaint);
    cap.position.set(side * 0.12, 0.025, 0);
    mirrorUnit.add(cap);

    const mGlass = new THREE.Mesh(mirrorGlassGeo, mats.chrome);
    mGlass.rotation.y = Math.PI;
    mGlass.position.set(side * 0.12, 0.025, -0.04);
    mirrorUnit.add(mGlass);

    trimGroup.add(mirrorUnit);

    // Symmetrical door handle
    const handle = new THREE.Mesh(handleGeo, mats.bumperGray);
    handle.position.set(side * (bodyHalfW + 0.015), 0.70, -0.10);
    trimGroup.add(handle);
  }

  enableShadows(trimGroup);
  tagExplode(trimGroup, [0, 0.25, 0.15]);
  bodyTiltGroup.add(trimGroup);
  explodeParts.push(trimGroup);

  // --- 9. FOUR DEEP-DISH LOW-POLY DRIFT WHEELS (resting flush on y = 0!) ---
  const wheelPlacements: Array<{
    name: string;
    x: number;
    z: number;
    width: number;
    dish: number;
    side: 'left' | 'right';
    isFront: boolean;
  }> = [
    { name: 'wheel_fl', x: 0.79, z: frontAxleZ, width: 0.25, dish: 0.09, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.79, z: frontAxleZ, width: 0.25, dish: 0.09, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.81, z: rearAxleZ, width: 0.29, dish: 0.115, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.81, z: rearAxleZ, width: 0.29, dish: 0.115, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createDriftWheel({
      radius: wheelR,
      width: wp.width,
      dishDepth: wp.dish,
      side: wp.side,
      tireMaterial: mats.tireRubber,
      rimLipMaterial: mats.rimLip,
      rimHubMaterial: mats.rimHub,
      radialSegments: 24,
      spokeCount: 5,
    });
    wheelGroup.name = wp.name;
    wheelGroup.position.set(wp.x, wheelR, wp.z);
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.55 : -0.55, 0, wp.isFront ? 0.15 : -0.15]);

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
    headlightMaterials: [mats.headlight],
    taillightMaterials: [mats.taillight],
    markerMaterials: [mats.amberMarker],
    stats,
    setLightsEnabled: (enabled: boolean) => {
      mats.headlight.emissiveIntensity = enabled ? 2.0 : 0.08;
      mats.taillight.emissiveIntensity = enabled ? 1.4 : 0.1;
      mats.amberMarker.emissiveIntensity = enabled ? 1.1 : 0.05;
    },
    setPaintColor: (hex: string) => {
      mats.bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      plateTex.dispose();
      for (const m of mats.all) {
        m.dispose();
      }
    },
  };
}
