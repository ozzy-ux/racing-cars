import * as THREE from 'three';
import {
  computeObjectStats,
  createQuadGeometry,
  disposeGeometries,
  extrudeSideProfileX,
} from '../geometryHelpers';
import type { BuiltVehicle } from '../types';

function createBeamBetween(
  p1: [number, number, number],
  p2: [number, number, number],
  thickness: number,
  mat: THREE.Material,
  pad = 0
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
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  return mesh;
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
 * Sporty street kart rear license plate ("KRT-04").
 */
function createKartPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f4f8';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#e87828';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 118);
    ctx.fillStyle = '#e87828';
    ctx.fillRect(10, 10, 236, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STREET 04', 128, 32);
    ctx.fillStyle = '#1e2430';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('KRT-04', 128, 86);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Smooth wide arcade drift slick wheel with silver deep-dish rim barrel.
 */
function createKartSlickWheel(params: {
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
  const rimOuterR = radius * 0.64;
  const rimInnerR = radius * 0.52;
  const shoulderR = radius * 0.96;
  const lipX = halfW * 0.88;

  // Smooth flat-shouldered drift slick tire
  const tirePts = [
    new THREE.Vector2(rimOuterR, -lipX),
    new THREE.Vector2(rimOuterR * 1.08, -halfW * 0.98),
    new THREE.Vector2(shoulderR, -halfW),
    new THREE.Vector2(radius * 0.992, -halfW * 0.60),
    new THREE.Vector2(radius, -halfW * 0.24),
    new THREE.Vector2(radius, halfW * 0.24),
    new THREE.Vector2(radius * 0.992, halfW * 0.60),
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

  // Silver-gray deep-dish lip barrel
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

  // Deep recessed dish back disc
  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(rimInnerR * 0.96, 24).rotateY(Math.PI / 2),
    hubMat
  );
  backDisc.position.x = hubX - 0.005;
  spinGroup.add(backDisc);

  // Chunky center hub cap
  const hubCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.055, 16).rotateZ(-Math.PI / 2),
    rimMat
  );
  hubCap.position.x = hubX + 0.025;
  spinGroup.add(hubCap);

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
 * Vehicle #4: Street Drift Kart (کارت خیابانی)
 * Built procedurally to match drift_street_kart_1798183661975.jpg:
 * slammed low tangerine orange chassis, crisp white doors + front splitter +
 * twin upright bumperettes + high white motorsport wing, open-top wraparound
 * periwinkle windscreen with finished dark cockpit interior, side air intakes,
 * exposed ribbed silver rear engine, dual square hood lights + dual round fogs,
 * and wide staggered smooth drift slicks (fatter/taller rear!).
 * Fixes reference flaws: real front suspension links, real dark cockpit tub with
 * bucket seat & steering wheel, symmetric bumperettes, and complete rear view.
 */
export function buildStreetKart(options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}): BuiltVehicle {
  const maxAniso = options?.maxAnisotropy ?? 4;

  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options?.paintHex ?? '#f28c38'),
    roughness: 0.40,
    metalness: 0.14,
    flatShading: true,
  });

  const accentWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eceef3'),
    roughness: 0.42,
    metalness: 0.06,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a7dd2'),
    roughness: 0.24,
    metalness: 0.16,
    side: THREE.DoubleSide, // thin open-cockpit wraparound speedster windscreen
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d3138'),
    roughness: 0.80,
    metalness: 0.16,
    flatShading: true,
  });

  const cockpitDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1d2128'),
    roughness: 0.88,
    metalness: 0.08,
    flatShading: true,
  });

  const metalEngine = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#a6b2c0'),
    roughness: 0.28,
    metalness: 0.74,
    flatShading: true,
  });

  const metalDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#565c66'),
    roughness: 0.46,
    metalness: 0.56,
    flatShading: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3d43'),
    roughness: 0.88,
    metalness: 0.05,
    flatShading: true,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9ea4ae'),
    roughness: 0.34,
    metalness: 0.62,
    flatShading: true,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#474b54'),
    roughness: 0.42,
    metalness: 0.50,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff5d6'),
    emissive: new THREE.Color('#ffc94d'),
    emissiveIntensity: 1.6,
    roughness: 0.16,
    metalness: 0.0,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e0303e'),
    emissive: new THREE.Color('#d11b2a'),
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.05,
  });

  const amberMarker = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f59a28'),
    emissive: new THREE.Color('#ff8414'),
    emissiveIntensity: 1.2,
    roughness: 0.28,
    metalness: 0.02,
  });

  const plateTex = createKartPlateTexture(maxAniso);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.50,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const allMaterials: THREE.Material[] = [
    bodyPaint,
    accentWhite,
    glass,
    darkTrim,
    cockpitDark,
    metalEngine,
    metalDark,
    tireMat,
    rimMat,
    hubMat,
    headlight,
    taillight,
    amberMarker,
    plateMat,
  ];

  const root = new THREE.Group();
  root.name = 'street_kart_root';

  const bodyTiltGroup = new THREE.Group();
  bodyTiltGroup.name = 'body_tilt_group';
  root.add(bodyTiltGroup);

  const explodeParts: THREE.Object3D[] = [];
  const frontWheels: THREE.Group[] = [];
  const rearWheels: THREE.Group[] = [];
  const allWheelSpinGroups: THREE.Group[] = [];

  // Slammed low, wide open-wheel arcade drift kart stance
  const frontWheelR = 0.255;
  const rearWheelR = 0.315;
  const frontGroundY = frontWheelR;
  const rearGroundY = rearWheelR;
  const frontAxleZ = 0.88;
  const rearAxleZ = -0.82;
  const bodyHalfW = 0.58;
  const bodyWidth = bodyHalfW * 2;

  // --- 1. SLAMMED ORANGE CHASSIS TUB + WHITE DOOR PANELS & FRONT SPLITTER ---
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis_tub';

  // Sleek low wedge profile with tall muscular rear engine deck haunches
  const hullProfile: Array<[number, number]> = [
    [-1.16, 0.14],
    [-1.26, 0.20],
    [-1.26, 0.58],
    [-1.10, 0.68],
    [-0.50, 0.72], // rear deck fairing behind cockpit!
    [-0.36, 0.66],
    [-0.32, 0.28], // open cockpit footwell floor!
    [0.34, 0.28],
    [0.36, 0.62], // dashboard cowl
    [1.08, 0.44], // low racing nose slope
    [1.22, 0.32],
    [1.22, 0.16],
    [1.12, 0.14],
  ];
  const hullMesh = new THREE.Mesh(extrudeSideProfileX(hullProfile, bodyWidth), bodyPaint);
  hullMesh.name = 'hull_shell';
  chassisGroup.add(hullMesh);

  // Subtle dark underbody floor tray
  const floorTray = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 2.26), cockpitDark);
  floorTray.position.set(0, 0.145, -0.02);
  chassisGroup.add(floorTray);

  // Side white racing door panels + dark recessed rear air-intake scoop pods
  const doorProfile: Array<[number, number]> = [
    [-0.24, 0.20],
    [0.44, 0.20],
    [0.40, 0.60],
    [-0.32, 0.60],
  ];
  const doorGeo = extrudeSideProfileX(doorProfile, 0.032);
  const handleGeo = new THREE.BoxGeometry(0.036, 0.028, 0.14);

  // Rear haunch pod flanking the cockpit and curving up over the wide rear slicks
  const podProfile: Array<[number, number]> = [
    [-1.18, 0.18],
    [-1.24, 0.52],
    [-1.08, 0.67],
    [-0.56, 0.72],
    [-0.28, 0.62],
    [-0.36, 0.18],
  ];
  const podGeo = extrudeSideProfileX(podProfile, 0.12);
  const ventGeo = new THREE.BoxGeometry(0.04, 0.22, 0.12);

  for (const side of [1, -1] as const) {
    // Side sill rail framing cockpit walls
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.72), bodyPaint);
    wall.position.set(side * (bodyHalfW - 0.04), 0.44, 0.02);
    chassisGroup.add(wall);

    // Crisp white door panel overlay
    const door = new THREE.Mesh(doorGeo, accentWhite);
    door.position.set(side * (bodyHalfW + 0.008), 0, 0);
    door.name = side === 1 ? 'door_panel_left' : 'door_panel_right';
    chassisGroup.add(door);

    const handle = new THREE.Mesh(handleGeo, metalDark);
    handle.position.set(side * (bodyHalfW + 0.026), 0.54, -0.14);
    chassisGroup.add(handle);

    // Muscular rear fender/air-intake haunch pod
    const pod = new THREE.Mesh(podGeo, bodyPaint);
    pod.position.set(side * (bodyHalfW + 0.04), 0, 0);
    chassisGroup.add(pod);

    // Dark angled side air intake vent cut into leading edge of rear pod
    const vent = new THREE.Mesh(ventGeo, cockpitDark);
    vent.position.set(side * (bodyHalfW + 0.095), 0.38, -0.35);
    vent.rotation.x = -0.32;
    chassisGroup.add(vent);
  }

  // Front aggressive low white splitter lip + twin upright bumperettes!
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.055, 0.22), accentWhite);
  splitter.position.set(0, 0.145, 1.24);
  splitter.name = 'front_splitter';
  chassisGroup.add(splitter);

  const bumperetteGeo = new THREE.BoxGeometry(0.075, 0.22, 0.11);
  for (const side of [1, -1] as const) {
    const bt = new THREE.Mesh(bumperetteGeo, accentWhite);
    bt.position.set(side * 0.28, 0.24, 1.25);
    bt.rotation.x = -0.16;
    chassisGroup.add(bt);
  }

  // Dark recessed front radiator air dam between bumperettes
  const noseVent = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.03), cockpitDark);
  noseVent.position.set(0, 0.24, 1.22);
  chassisGroup.add(noseVent);

  // Rear dark diffuser + "KRT-04" plate
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.12, 0.09), darkTrim);
  diffuser.position.set(0, 0.19, -1.24);
  chassisGroup.add(diffuser);

  const plateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.025), darkTrim);
  plateFrame.position.set(0, 0.43, -1.258);
  chassisGroup.add(plateFrame);

  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.155), plateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, 0.43, -1.273);
  plateMesh.name = 'rear_plate';
  chassisGroup.add(plateMesh);

  enableShadows(chassisGroup);
  tagExplode(chassisGroup, [0, 0, 0]);
  bodyTiltGroup.add(chassisGroup);
  explodeParts.push(chassisGroup);

  // --- 2. FRONT & REAR SUSPENSION STUB AXLES (zero floating wheels!) ---
  const suspGroup = new THREE.Group();
  suspGroup.name = 'suspension_axles';
  for (const side of [1, -1] as const) {
    suspGroup.add(
      createBeamBetween([side * 0.48, 0.24, frontAxleZ + 0.06], [side * 0.72, frontGroundY, frontAxleZ], 0.048, darkTrim),
      createBeamBetween([side * 0.48, 0.20, frontAxleZ - 0.06], [side * 0.72, frontGroundY, frontAxleZ], 0.048, darkTrim),
      createBeamBetween([side * 0.52, 0.28, rearAxleZ], [side * 0.76, rearGroundY, rearAxleZ], 0.065, darkTrim)
    );
  }
  enableShadows(suspGroup);
  tagExplode(suspGroup, [0, -0.16, 0]);
  bodyTiltGroup.add(suspGroup);
  explodeParts.push(suspGroup);

  // --- 3. OPEN COCKPIT INTERIOR (seat, dash, steering wheel — fixes hollow plank!) ---
  const cockpitGroup = new THREE.Group();
  cockpitGroup.name = 'cockpit_interior';

  // Bucket seat backrest + low cushion
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.10), darkTrim);
  seatBack.position.set(0, 0.52, -0.25);
  seatBack.rotation.x = -0.22;
  seatBack.name = 'cockpit_seat';
  cockpitGroup.add(seatBack);

  const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.36), darkTrim);
  seatBase.position.set(0, 0.33, -0.04);
  cockpitGroup.add(seatBase);

  // Low racing dash cowling + angled steering column/wheel
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.16), darkTrim);
  dash.position.set(0, 0.58, 0.28);
  cockpitGroup.add(dash);

  const steerWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.088, 0.018, 5, 8),
    metalDark
  );
  steerWheel.position.set(0, 0.62, 0.14);
  steerWheel.rotation.x = -0.35;
  cockpitGroup.add(steerWheel);

  enableShadows(cockpitGroup);
  tagExplode(cockpitGroup, [0, 0.28, 0]);
  bodyTiltGroup.add(cockpitGroup);
  explodeParts.push(cockpitGroup);

  // --- 4. OPEN-TOP WRAPAROUND PERIWINKLE WINDSCREEN (NO ROOF!) ---
  const screenGroup = new THREE.Group();
  screenGroup.name = 'windscreen';

  const wBotY = 0.62;
  const wTopY = 0.90;
  const fBotZ = 0.36;
  const fTopZ = 0.14;
  const sBotZ = -0.28;
  const sTopZ = -0.22;
  const hwBot = 0.56;
  const hwTop = 0.48;

  // Sloped front windscreen
  const frontGlass = new THREE.Mesh(
    createQuadGeometry(
      [-hwBot, wBotY, fBotZ],
      [hwBot, wBotY, fBotZ],
      [hwTop, wTopY, fTopZ],
      [-hwTop, wTopY, fTopZ]
    ),
    glass
  );
  frontGlass.name = 'windshield';
  screenGroup.add(frontGlass);

  // Wraparound side windscreens tapering neatly toward cockpit rear
  for (const side of [1, -1] as const) {
    const pFL: [number, number, number] = [side * hwBot, wBotY, fBotZ];
    const pRL: [number, number, number] = [side * hwBot, wBotY, sBotZ];
    const pRT: [number, number, number] = [side * hwTop, wTopY - 0.06, sTopZ];
    const pFT: [number, number, number] = [side * hwTop, wTopY, fTopZ];
    screenGroup.add(
      new THREE.Mesh(
        side === 1 ? createQuadGeometry(pFL, pRL, pRT, pFT) : createQuadGeometry(pRL, pFL, pFT, pRT),
        glass
      )
    );
  }

  enableShadows(screenGroup, false, true);
  tagExplode(screenGroup, [0, 0.62, 0]);
  bodyTiltGroup.add(screenGroup);
  explodeParts.push(screenGroup);

  // --- 5. EXPOSED REAR SILVER SUPERCHARGER ENGINE + TWIN EXHAUSTS ---
  const engineGroup = new THREE.Group();
  engineGroup.name = 'rear_engine';

  const engBlock = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.36), metalDark);
  engBlock.position.set(0, 0.72, -0.68);
  engineGroup.add(engBlock);

  const supercharger = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.28), metalEngine);
  supercharger.position.set(0, 0.85, -0.68);
  supercharger.name = 'engine_block';
  engineGroup.add(supercharger);

  // Twin side intake manifold ribs
  const ribGeo = new THREE.BoxGeometry(0.08, 0.09, 0.065);
  for (const side of [1, -1] as const) {
    for (const rz of [-0.59, -0.68, -0.77]) {
      const rib = new THREE.Mesh(ribGeo, metalEngine);
      rib.position.set(side * 0.21, 0.76, rz);
      rib.rotation.z = side * 0.38;
      engineGroup.add(rib);
    }
  }

  // Twin centered chunky chrome/dark exhaust tips peeking from rear diffuser
  const exhGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.18, 6, 1, true).rotateX(Math.PI / 2);
  const exhHoleGeo = new THREE.CircleGeometry(0.042, 24).rotateY(Math.PI);
  for (const side of [1, -1] as const) {
    const pipeGroup = new THREE.Group();
    pipeGroup.position.set(side * 0.20, 0.205, -1.29);
    const pipe = new THREE.Mesh(exhGeo, metalEngine);
    pipeGroup.add(pipe);
    const hole = new THREE.Mesh(exhHoleGeo, cockpitDark);
    hole.position.z = -0.091;
    pipeGroup.add(hole);
    engineGroup.add(pipeGroup);
  }

  enableShadows(engineGroup);
  tagExplode(engineGroup, [0, 0.38, -0.25]);
  bodyTiltGroup.add(engineGroup);
  explodeParts.push(engineGroup);

  // --- 6. HIGH WHITE MOTORSPORT WING (twin angled struts + endplates!) ---
  const wingGroup = new THREE.Group();
  wingGroup.name = 'rear_wing';

  for (const side of [1, -1] as const) {
    wingGroup.add(
      createBeamBetween([side * 0.30, 0.66, -0.88], [side * 0.34, 1.07, -1.04], 0.068, accentWhite)
    );
  }

  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.068, 0.32), accentWhite);
  wingBlade.position.set(0, 1.10, -1.05);
  wingBlade.rotation.x = 0.20;
  wingBlade.name = 'wing_blade';
  wingGroup.add(wingBlade);

  const endplateGeo = new THREE.BoxGeometry(0.046, 0.24, 0.38);
  for (const side of [1, -1] as const) {
    const ep = new THREE.Mesh(endplateGeo, accentWhite);
    ep.position.set(side * 0.69, 1.10, -1.05);
    ep.rotation.x = 0.14;
    wingGroup.add(ep);
  }

  enableShadows(wingGroup);
  tagExplode(wingGroup, [0, 0.44, -0.58]);
  bodyTiltGroup.add(wingGroup);
  explodeParts.push(wingGroup);

  // --- 7. SIGNATURE DUAL SQUARE HOOD HEADLIGHTS + ROUND FOGS + TAILLIGHTS ---
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'lights';

  // Glowing flat square headlights flush on sloped orange hood shoulders!
  const sqLightGeo = new THREE.PlaneGeometry(0.24, 0.17);
  const fogBezelGeo = new THREE.CylinderGeometry(0.088, 0.095, 0.045, 8).rotateX(Math.PI / 2);
  const fogLensGeo = new THREE.CircleGeometry(0.072, 18);
  for (const side of [1, -1] as const) {
    const sq = new THREE.Mesh(sqLightGeo, headlight);
    sq.position.set(side * 0.39, 0.48, 0.96);
    sq.rotation.x = -Math.PI / 2 + 0.245;
    sq.name = side === 1 ? 'hood_light_left' : 'hood_light_right';
    lightsGroup.add(sq);

    // Round glowing lower fog lamps flanking the white bumperettes
    const bezel = new THREE.Mesh(fogBezelGeo, darkTrim);
    bezel.position.set(side * 0.42, 0.26, 1.21);
    lightsGroup.add(bezel);

    const fog = new THREE.Mesh(fogLensGeo, headlight);
    fog.position.set(side * 0.42, 0.26, 1.236);
    lightsGroup.add(fog);
  }

  // Rear sleek rectangular taillights flanking KRT-04 plate
  const tlBezelGeo = new THREE.BoxGeometry(0.26, 0.11, 0.032);
  const tlRedGeo = new THREE.BoxGeometry(0.16, 0.076, 0.028);
  const tlAmberGeo = new THREE.BoxGeometry(0.06, 0.076, 0.028);
  for (const side of [1, -1] as const) {
    const cx = side * 0.40;
    const bezel = new THREE.Mesh(tlBezelGeo, darkTrim);
    bezel.position.set(cx, 0.43, -1.258);
    lightsGroup.add(bezel);

    const redLens = new THREE.Mesh(tlRedGeo, taillight);
    redLens.position.set(cx - side * 0.036, 0.43, -1.270);
    lightsGroup.add(redLens);

    const amberLens = new THREE.Mesh(tlAmberGeo, amberMarker);
    amberLens.position.set(cx + side * 0.082, 0.43, -1.270);
    lightsGroup.add(amberLens);
  }

  tagExplode(lightsGroup, [0, 0.04, 0.56]);
  bodyTiltGroup.add(lightsGroup);
  explodeParts.push(lightsGroup);

  // --- 8. STAGGERED SMOOTH WIDE DRIFT SLICKS (resting dead flat at y = 0!) ---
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
    { name: 'wheel_fl', x: 0.74, y: frontGroundY, z: frontAxleZ, radius: frontWheelR, width: 0.24, dish: 0.085, side: 'left', isFront: true },
    { name: 'wheel_fr', x: -0.74, y: frontGroundY, z: frontAxleZ, radius: frontWheelR, width: 0.24, dish: 0.085, side: 'right', isFront: true },
    { name: 'wheel_rl', x: 0.80, y: rearGroundY, z: rearAxleZ, radius: rearWheelR, width: 0.34, dish: 0.125, side: 'left', isFront: false },
    { name: 'wheel_rr', x: -0.80, y: rearGroundY, z: rearAxleZ, radius: rearWheelR, width: 0.34, dish: 0.125, side: 'right', isFront: false },
  ];

  for (const wp of wheelPlacements) {
    const { wheelGroup, spinGroup } = createKartSlickWheel({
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
    tagExplode(wheelGroup, [wp.side === 'left' ? 0.58 : -0.58, 0, wp.isFront ? 0.16 : -0.16]);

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
      headlight.emissiveIntensity = enabled ? 1.6 : 0.08;
      taillight.emissiveIntensity = enabled ? 1.45 : 0.1;
      amberMarker.emissiveIntensity = enabled ? 1.2 : 0.05;
    },
    setPaintColor: (hex: string) => {
      bodyPaint.color.set(hex);
    },
    dispose: () => {
      disposeGeometries(root);
      plateTex.dispose();
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
