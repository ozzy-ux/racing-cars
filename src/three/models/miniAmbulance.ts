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
 * Classic vertical-slatted white/silver front grille (7 slats / 8 dark slots).
 */
function createGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#534f4c';
    ctx.fillRect(0, 0, 256, 176);
    ctx.strokeStyle = '#d5d2cc';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 240, 160);
    const slats = 7;
    const step = 224 / (slats + 1);
    ctx.fillStyle = '#e4e2dc';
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
 * Crisp side red stripe decal carrying bold white "AMBULANCE" lettering on the rear box section.
 */
function createAmbulanceStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ce2f38';
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = '#f5f7fa';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AMBULANCE', 256, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp red medical cross on a clean transparent background.
 */
function createRedCrossTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#ce2f38';
    // Thick balanced medical cross
    ctx.fillRect(88, 22, 80, 212);
    ctx.fillRect(22, 88, 212, 80);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean emergency license plate texture ("EMS / AMB-15").
 */
function createAmbulancePlateTexture(
  maxAnisotropy: number,
  showHeader: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f3f5f8';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#ce2f38';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    if (showHeader) {
      ctx.fillStyle = '#ce2f38';
      ctx.fillRect(10, 10, 236, 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('RESCUE EMS', 128, 32);
      ctx.fillStyle = '#20262e';
      ctx.font = 'bold 54px Arial, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('AMB-15', 128, 86);
    } else {
      ctx.fillStyle = '#20262e';
      ctx.font = 'bold 58px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AMB-15', 128, 66);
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
function createAmbulanceWheel(params: {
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

  const discGeo = new THREE.CircleGeometry(rimInnerR * 0.99, segs);
  discGeo.rotateY(Math.PI / 2);
  const discMesh = new THREE.Mesh(discGeo, rimMat);
  discMesh.position.x = hubX;
  spinGroup.add(discMesh);

  const hubGeo = new THREE.CylinderGeometry(rimInnerR * 0.36, rimInnerR * 0.44, 0.055, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, hubMat);
  hubMesh.position.x = hubX + 0.022;
  spinGroup.add(hubMesh);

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

export function buildMiniAmbulance(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;
  const baseWhiteHex = options?.paintHex ?? '#edf0f4';

  const grilleTex = createGrilleTexture(maxAniso);
  const stripeTex = createAmbulanceStripeTexture(maxAniso);
  const crossTex = createRedCrossTexture(maxAniso);
  const frontPlateTex = createAmbulancePlateTexture(maxAniso, false);
  const rearPlateTex = createAmbulancePlateTexture(maxAniso, true);
  const textures: THREE.Texture[] = [
    grilleTex,
    stripeTex,
    crossTex,
    frontPlateTex,
    rearPlateTex,
  ];

  // --- Materials ---
  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseWhiteHex),
    roughness: 0.44,
    metalness: 0.04,
    flatShading: true,
  });
  const redStripe = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ce2f38'),
    roughness: 0.44,
    metalness: 0.04,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const ambulanceBannerMat = new THREE.MeshStandardMaterial({
    map: stripeTex,
    roughness: 0.44,
    metalness: 0.04,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const redCrossMat = new THREE.MeshStandardMaterial({
    map: crossTex,
    transparent: true,
    alphaTest: 0.25,
    roughness: 0.42,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8096dc'),
    roughness: 0.22,
    metalness: 0.14,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const silverTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b8bcc2'),
    roughness: 0.4,
    metalness: 0.34,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const bumperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a4a6aa'),
    roughness: 0.46,
    metalness: 0.36,
    flatShading: true,
  });
  const darkSeam = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a4f57'),
    roughness: 0.72,
    metalness: 0.12,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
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
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.05,
    flatShading: true,
  });
  const beaconRedMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ff545c'),
    emissive: new THREE.Color('#f22938'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.05,
    flatShading: true,
  });
  const beaconBlueMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5cb8ff'),
    emissive: new THREE.Color('#2185ff'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.05,
    flatShading: true,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#444649'),
    roughness: 0.86,
    metalness: 0.06,
    flatShading: true,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b6b9be'),
    roughness: 0.36,
    metalness: 0.44,
    flatShading: true,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7c8087'),
    roughness: 0.36,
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
    color: new THREE.Color('#2d3036'),
    roughness: 0.9,
    metalness: 0.08,
    flatShading: true,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    redStripe,
    ambulanceBannerMat,
    redCrossMat,
    glass,
    silverTrim,
    bumperMat,
    darkSeam,
    grilleMat,
    frontPlateMat,
    rearPlateMat,
    headlightMat,
    taillightMat,
    amberMarkerMat,
    beaconRedMat,
    beaconBlueMat,
    tireMat,
    rimMat,
    hubMat,
    exhaustMat,
    underbodyMat,
  ];

  // --- Proportions (short wide boxy ambulance with stepped taller patient box) ---
  const bodyWidth = 1.46;
  const bodyHalfW = bodyWidth / 2; // 0.73
  const rearZ = -1.56;
  const frontZ = 1.50;
  const boxFrontZ = -0.14;
  const cabFrontBaseZ = 0.82;
  const cabFrontTopZ = 0.54;
  const underY = 0.16;
  const beltY = 0.68;
  const hoodRearY = 0.76;
  const hoodFrontY = 0.68;
  const cabRoofY = 1.43;
  const boxTopY = 1.56;

  const frontAxleZ = 0.98;
  const rearAxleZ = -1.04;
  const wheelR = 0.255;
  const wheelWidth = 0.215;
  const wheelTrackX = 0.76;
  const wheelGroundY = wheelR; // 8-seg LatheGeometry rotated -PI/2 around Z grounds flush at 0.0000

  const root = new THREE.Group();
  root.name = 'mini_ambulance_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];

  // --- 1. Lower Chassis & Sloped Front Hood ---
  const lowerGroup = new THREE.Group();
  lowerGroup.name = 'lower_body';
  tagExplode(lowerGroup, [0, -0.06, 0]);
  bodyTiltGroup.add(lowerGroup);
  explodeParts.push(lowerGroup);

  const floorPan = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWidth - 0.12, frontZ - rearZ - 0.1),
    underbodyMat
  );
  floorPan.rotation.x = Math.PI / 2;
  floorPan.position.set(0, underY - 0.002, (frontZ + rearZ) / 2);
  lowerGroup.add(floorPan);

  // Main white lower body slab
  const lowerSlab = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth, beltY - underY, frontZ - rearZ),
    bodyPaint
  );
  lowerSlab.position.set(0, (underY + beltY) / 2, (frontZ + rearZ) / 2);
  lowerGroup.add(lowerSlab);

  // Subtle sloped white hood cap above beltline
  const hoodSlopeGeo = new THREE.BufferGeometry();
  {
    const xL = -bodyHalfW;
    const xR = bodyHalfW;
    const zB = cabFrontBaseZ;
    const zF = frontZ;
    const y0 = beltY;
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
  const hoodMesh = new THREE.Mesh(hoodSlopeGeo, bodyPaint);
  hoodMesh.name = 'front_hood';
  lowerGroup.add(hoodMesh);

  // --- 2. Tapered Front Cab & Taller Rear Patient Box ---
  const upperGroup = new THREE.Group();
  upperGroup.name = 'cab_and_patient_box';
  tagExplode(upperGroup, [0, 0.24, 0]);
  bodyTiltGroup.add(upperGroup);
  explodeParts.push(upperGroup);

  // Tapered white front cab (slightly narrower at top so it feels crisp and agile!)
  const cabGeo = new THREE.BufferGeometry();
  {
    const w0 = bodyHalfW;
    const w1 = bodyHalfW - 0.05;
    const y0 = beltY;
    const y1 = cabRoofY;
    const zFB = cabFrontBaseZ;
    const zFT = cabFrontTopZ;
    const zR = boxFrontZ;
    const v = [
      [w0, y0, zFB],  // 0 FRB
      [-w0, y0, zFB], // 1 FLB
      [-w0, y0, zR],  // 2 RLB
      [w0, y0, zR],   // 3 RRB
      [w1, y1, zFT],  // 4 FRT
      [-w1, y1, zFT], // 5 FLT
      [-w1, y1, zR],  // 6 RLT
      [w1, y1, zR],   // 7 RRT
    ];
    const quads: Array<[number, number, number, number]> = [
      [1, 0, 4, 5], // sloped windshield front
      [0, 3, 7, 4], // right side (+X)
      [2, 1, 5, 6], // left side (-X)
      [5, 4, 7, 6], // cab roof
    ];
    const pos: number[] = [];
    for (const [a, b, c, d] of quads) {
      pos.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
    }
    cabGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cabGeo.computeVertexNormals();
  }
  const cabMesh = new THREE.Mesh(cabGeo, bodyPaint);
  cabMesh.name = 'cab_shell';
  upperGroup.add(cabMesh);

  // Distinct taller boxy rear patient module (flush sides with lower body)
  const patientBoxLen = boxFrontZ - rearZ; // 1.42
  const patientBoxH = boxTopY - beltY; // 0.88
  const patientBox = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth, patientBoxH, patientBoxLen),
    bodyPaint
  );
  patientBox.position.set(0, (beltY + boxTopY) / 2, (boxFrontZ + rearZ) / 2);
  patientBox.name = 'patient_box';
  upperGroup.add(patientBox);

  // --- 3. Widebody Fenders (4 chunky chamfered white arches) ---
  const fendersGroup = new THREE.Group();
  fendersGroup.name = 'widebody_fenders';
  tagExplode(fendersGroup, [0, 0.08, 0]);
  bodyTiltGroup.add(fendersGroup);
  explodeParts.push(fendersGroup);

  const fenderGeo = createWidebodyFenderGeometry({
    innerRadius: 0.285,
    outerRadius: 0.41,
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
    const fMesh = new THREE.Mesh(fenderGeo, bodyPaint);
    fMesh.name = name;
    if (side === 1) {
      fMesh.position.set(bodyHalfW - 0.02, wheelGroundY, z);
    } else {
      fMesh.rotation.y = Math.PI;
      fMesh.position.set(-(bodyHalfW - 0.02), wheelGroundY, z);
    }
    fendersGroup.add(fMesh);
  }

  // --- 4. Red Livery Stripes, "AMBULANCE" Banner & Medical Cross Decals ---
  const liveryGroup = new THREE.Group();
  liveryGroup.name = 'ambulance_livery';
  tagExplode(liveryGroup, [0, 0.16, 0]);
  bodyTiltGroup.add(liveryGroup);
  explodeParts.push(liveryGroup);

  const boxHalfW = bodyHalfW; // flush with lower body
  const crossGeo = new THREE.PlaneGeometry(0.56, 0.56);
  const bannerGeo = new THREE.PlaneGeometry(1.38, 0.145);
  const upperStripeCabGeo = new THREE.PlaneGeometry(1.60, 0.135);
  const lowerStripeCabGeo = new THREE.PlaneGeometry(0.92, 0.145);

  for (const side of [1, -1] as const) {
    const rotY = side === 1 ? Math.PI / 2 : -Math.PI / 2;

    // Large red medical cross centered on each patient box side
    const sideCross = new THREE.Mesh(crossGeo, redCrossMat);
    sideCross.rotation.y = rotY;
    sideCross.position.set(side * (boxHalfW + 0.005), 1.15, -0.85);
    liveryGroup.add(sideCross);

    // Bold upper red band along rear box with white "AMBULANCE" lettering
    const boxBanner = new THREE.Mesh(bannerGeo, ambulanceBannerMat);
    boxBanner.rotation.y = rotY;
    boxBanner.position.set(side * (boxHalfW + 0.005), 0.615, -0.85);
    liveryGroup.add(boxBanner);

    // Matching upper red stripe along cab & front nose side
    const cabUpperStripe = new THREE.Mesh(upperStripeCabGeo, redStripe);
    cabUpperStripe.rotation.y = rotY;
    cabUpperStripe.position.set(side * (bodyHalfW + 0.005), 0.60, 0.66);
    liveryGroup.add(cabUpperStripe);

    // Lower red stripe between front & rear wheel arches (matches double-stripe side!)
    const cabLowerStripe = new THREE.Mesh(lowerStripeCabGeo, redStripe);
    cabLowerStripe.rotation.y = rotY;
    cabLowerStripe.position.set(side * (bodyHalfW + 0.005), 0.34, -0.03);
    liveryGroup.add(cabLowerStripe);
  }

  // Rear red stripe band wrapping below rear doors
  const rearStripeBand = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyWidth, 0.145),
    redStripe
  );
  rearStripeBand.rotation.y = Math.PI;
  rearStripeBand.position.set(0, 0.615, rearZ - 0.005);
  liveryGroup.add(rearStripeBand);

  // Small crisp red cross centered above rear double-door handles
  const rearCross = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), redCrossMat);
  rearCross.rotation.y = Math.PI;
  rearCross.position.set(0, 1.38, rearZ - 0.008);
  liveryGroup.add(rearCross);

  // --- 5. Glass Windows & Rear Double Doors ---
  const windowsGroup = new THREE.Group();
  windowsGroup.name = 'windows_and_doors';
  tagExplode(windowsGroup, [0, 0.14, 0.08]);
  bodyTiltGroup.add(windowsGroup);
  explodeParts.push(windowsGroup);

  // Large sloped front windshield
  {
    const eps = 0.009;
    const dz = cabFrontTopZ - cabFrontBaseZ;
    const dy = cabRoofY - hoodRearY;
    const len = Math.hypot(dz, dy);
    const ny = -dz / len;
    const nz = dy / len;
    const pAt = (t: number, xFrac: number): [number, number, number] => {
      const halfW = THREE.MathUtils.lerp(bodyHalfW, bodyHalfW - 0.05, t) - 0.08;
      return [
        xFrac * halfW,
        THREE.MathUtils.lerp(hoodRearY + 0.03, cabRoofY - 0.06, t) + ny * eps,
        THREE.MathUtils.lerp(cabFrontBaseZ - 0.015, cabFrontTopZ + 0.015, t) + nz * eps,
      ];
    };
    const wsMesh = new THREE.Mesh(
      createQuadGeometry(pAt(0, -1), pAt(0, 1), pAt(1, 1), pAt(1, -1)),
      glass
    );
    wsMesh.name = 'front_windshield';
    windowsGroup.add(wsMesh);
  }

  // Twin side windows per cab side (front trapezoidal door glass + narrow rear quarter glass)
  const sideHandleGeo = new THREE.BoxGeometry(0.034, 0.026, 0.12);
  for (const side of [1, -1] as const) {
    const xAt = (t: number): number =>
      side * (THREE.MathUtils.lerp(bodyHalfW, bodyHalfW - 0.05, t) + 0.008);

    // Front door glass
    const fBL: [number, number, number] = [xAt(0.08), 0.74, 0.73];
    const fRL: [number, number, number] = [xAt(0.08), 0.74, 0.25];
    const fRT: [number, number, number] = [xAt(0.92), 1.36, 0.25];
    const fFT: [number, number, number] = [xAt(0.92), 1.36, 0.50];
    windowsGroup.add(
      new THREE.Mesh(
        side === 1
          ? createQuadGeometry(fBL, fRL, fRT, fFT)
          : createQuadGeometry(fRL, fBL, fFT, fRT),
        glass
      )
    );

    // Rear narrow cab glass separated by white B-pillar
    const rBL: [number, number, number] = [xAt(0.08), 0.74, 0.17];
    const rRL: [number, number, number] = [xAt(0.08), 0.74, -0.09];
    const rRT: [number, number, number] = [xAt(0.92), 1.36, -0.09];
    const rFT: [number, number, number] = [xAt(0.92), 1.36, 0.17];
    windowsGroup.add(
      new THREE.Mesh(
        side === 1
          ? createQuadGeometry(rBL, rRL, rRT, rFT)
          : createQuadGeometry(rRL, rBL, rFT, rRT),
        glass
      )
    );

    // Silver door handle inside white stripe gap
    const handle = new THREE.Mesh(sideHandleGeo, silverTrim);
    handle.position.set(side * (bodyHalfW + 0.018), 0.475, 0.18);
    windowsGroup.add(handle);
  }

  // Rear patient-box double doors seam, twin tall windows & vertical silver grab handles
  const rearSeam = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.56), darkSeam);
  rearSeam.rotation.y = Math.PI;
  rearSeam.position.set(0, 0.965, rearZ - 0.006);
  windowsGroup.add(rearSeam);

  const rWinFrameGeo = new THREE.PlaneGeometry(0.42, 0.42);
  const rWinGlassGeo = new THREE.PlaneGeometry(0.35, 0.35);
  for (const side of [1, -1] as const) {
    const rFrame = new THREE.Mesh(rWinFrameGeo, silverTrim);
    rFrame.rotation.y = Math.PI;
    rFrame.position.set(side * 0.35, 1.07, rearZ - 0.006);
    windowsGroup.add(rFrame);

    const rGlass = new THREE.Mesh(rWinGlassGeo, glass);
    rGlass.rotation.y = Math.PI;
    rGlass.position.set(side * 0.35, 1.07, rearZ - 0.011);
    windowsGroup.add(rGlass);

    const rHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.10, 0.026), silverTrim);
    rHandle.position.set(side * 0.10, 0.78, rearZ - 0.014);
    windowsGroup.add(rHandle);
  }

  // --- 6. Roof Emergency Lightbar (red / silver / blue glowing siren bar) ---
  const lightbarGroup = new THREE.Group();
  lightbarGroup.name = 'roof_lightbar';
  tagExplode(lightbarGroup, [0, 0.44, 0]);
  bodyTiltGroup.add(lightbarGroup);
  explodeParts.push(lightbarGroup);

  const lbBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.22), darkSeam);
  lbBase.position.set(0, cabRoofY + 0.02, 0.30);
  lightbarGroup.add(lbBase);

  const lbRed = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.095, 0.19), beaconRedMat);
  lbRed.position.set(0.255, cabRoofY + 0.088, 0.30);
  lightbarGroup.add(lbRed);

  const lbCenter = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.09, 0.185), silverTrim);
  lbCenter.position.set(0, cabRoofY + 0.085, 0.30);
  lightbarGroup.add(lbCenter);

  const lbBlue = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.095, 0.19), beaconBlueMat);
  lbBlue.position.set(-0.255, cabRoofY + 0.088, 0.30);
  lightbarGroup.add(lbBlue);

  // --- 7. Bumpers, Grille, Plates & Exhaust ---
  const bumpersGroup = new THREE.Group();
  bumpersGroup.name = 'bumpers_and_grille';
  tagExplode(bumpersGroup, [0, -0.06, 0.16]);
  bodyTiltGroup.add(bumpersGroup);
  explodeParts.push(bumpersGroup);

  const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.30, 0.036), grilleMat);
  grilleMesh.position.set(0, 0.44, frontZ + 0.012);
  bumpersGroup.add(grilleMesh);

  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth + 0.10, 0.12, 0.14),
    bumperMat
  );
  frontBumper.position.set(0, 0.22, frontZ + 0.065);
  bumpersGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth + 0.12, 0.12, 0.14),
    bumperMat
  );
  rearBumper.position.set(0, 0.22, rearZ - 0.06);
  bumpersGroup.add(rearBumper);

  for (const side of [1, -1] as const) {
    const fBumperette = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.165, 0.085), bumperMat);
    fBumperette.position.set(side * 0.42, 0.245, frontZ + 0.095);
    bumpersGroup.add(fBumperette);

    const rBumperette = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.085), bumperMat);
    rBumperette.position.set(side * 0.42, 0.245, rearZ - 0.085);
    bumpersGroup.add(rBumperette);
  }

  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.145), frontPlateMat);
  fPlate.position.set(0, 0.22, frontZ + 0.14);
  bumpersGroup.add(fPlate);

  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.195), rearPlateMat);
  rPlate.rotation.y = Math.PI;
  rPlate.position.set(0, 0.42, rearZ - 0.015);
  bumpersGroup.add(rPlate);

  const exhaustGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.16, 6, 1, true);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhaustGeo, exhaustMat);
  exhaust.position.set(0.46, 0.145, rearZ - 0.065);
  bumpersGroup.add(exhaust);

  // --- 8. Lights (open-ended bezels + glowing round headlights + rear taillights + amber dots) ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';
  tagExplode(lightsGroup, [0, 0.04, 0.20]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  const hlBezelGeo = new THREE.CylinderGeometry(0.128, 0.128, 0.036, 18, 1, true);
  hlBezelGeo.rotateX(Math.PI / 2);
  const hlLensGeo = new THREE.CircleGeometry(0.112, 18);
  const markerGeo = new THREE.CircleGeometry(0.038, 18);

  for (const side of [1, -1] as const) {
    const bezel = new THREE.Mesh(hlBezelGeo, silverTrim);
    bezel.position.set(side * 0.49, 0.44, frontZ + 0.016);
    lightsGroup.add(bezel);

    const lens = new THREE.Mesh(hlLensGeo, headlightMat);
    lens.position.set(side * 0.49, 0.44, frontZ + 0.034);
    lightsGroup.add(lens);

    // Amber side marker dot ahead of front fender arch
    const fMarker = new THREE.Mesh(markerGeo, amberMarkerMat);
    fMarker.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    fMarker.position.set(side * (bodyHalfW + 0.008), 0.42, 1.455);
    lightsGroup.add(fMarker);

    // Rear red taillights
    const tlFrame = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.115), darkSeam);
    tlFrame.rotation.y = Math.PI;
    tlFrame.position.set(side * 0.50, 0.43, rearZ - 0.008);
    lightsGroup.add(tlFrame);

    const tlLens = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.082), taillightMat);
    tlLens.rotation.y = Math.PI;
    tlLens.position.set(side * 0.50, 0.43, rearZ - 0.014);
    lightsGroup.add(tlLens);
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
    mirrorUnit.position.set(side * bodyHalfW, 0.78, 0.62);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.026, 0.026), silverTrim);
    arm.position.set(side * 0.05, 0, 0);
    mirrorUnit.add(arm);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.135, 0.095), bodyPaint);
    housing.position.set(side * 0.105, 0.045, 0);
    mirrorUnit.add(housing);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.11), glass);
    face.rotation.y = Math.PI;
    face.position.set(side * 0.105, 0.045, -0.052);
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
    const { wheelGroup, spinGroup } = createAmbulanceWheel({
      radius: wheelR,
      width: wheelWidth,
      dishDepth: 0.07,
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
    amberMarkerMat.emissiveIntensity = enabled ? 0.55 : 0.05;
    beaconRedMat.emissiveIntensity = enabled ? 1.5 : 0.1;
    beaconBlueMat.emissiveIntensity = enabled ? 1.5 : 0.1;
  };

  const setPaintColor = (hex: string): void => {
    bodyPaint.color.set(hex);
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
    markerMaterials: [amberMarkerMat, beaconRedMat, beaconBlueMat],
    stats,
    setLightsEnabled,
    setPaintColor,
    dispose,
  };
}
