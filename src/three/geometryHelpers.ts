import * as THREE from 'three';
import type { VehicleStats } from './types';

/**
 * Extrudes a 2D (z, y) side profile centered symmetrically along the X axis.
 * Input points are in (z, y) where +z is front of the car and +y is up.
 */
export function extrudeSideProfileX(
  pointsZY: Array<[number, number]>,
  width: number,
  options?: { bevelThickness?: number; bevelSize?: number; bevelSegments?: number }
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsZY[0][0], pointsZY[0][1]);
  for (let i = 1; i < pointsZY.length; i += 1) {
    shape.lineTo(pointsZY[i][0], pointsZY[i][1]);
  }
  shape.closePath();

  const bevelThickness = options?.bevelThickness ?? 0;
  const bevelSize = options?.bevelSize ?? 0;
  const bevelEnabled = bevelThickness > 0 || bevelSize > 0;

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments: options?.bevelSegments ?? 1,
    curveSegments: 1,
    steps: 1,
  });

  // ExtrudeGeometry builds in XY extruded along +Z.
  // We want shape.x -> +Z, shape.y -> +Y, extrusion -> X centered at 0.
  geo.translate(0, 0, -width / 2);
  // rotateY(-Math.PI / 2): (x, y, z) -> (-z, y, x) so shape.x maps to +Z and depth maps to X.
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a faceted widebody fender arch extruded outward along +X (positive side) or -X (mirrored).
 * Profile points lie in (localZ, localY) relative to wheel center.
 */
export function createWidebodyFenderGeometry(params: {
  innerRadius: number;
  outerRadius: number;
  width: number;
  topFlat?: number;
  bottomY: number;
  segments?: number;
}): THREE.BufferGeometry {
  const { innerRadius, outerRadius, width, bottomY, segments = 5 } = params;

  const shape = new THREE.Shape();

  // Outer arch points from rear (-Z) to front (+Z) with crisp chamfered facets
  const outerPts: Array<[number, number]> = [];
  const innerPts: Array<[number, number]> = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const angle = Math.PI - t * Math.PI; // pi (rear) -> 0 (front)
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Subtle boxy shoulder flatten on top of the widebody arch
    let oy = sinA * outerRadius;
    const ox = cosA * outerRadius * 1.06;
    if (params.topFlat !== undefined && oy > params.topFlat) {
      oy = params.topFlat;
    }
    outerPts.push([ox, Math.max(bottomY, oy)]);

    const ix = cosA * innerRadius * 1.02;
    const iy = Math.max(bottomY, sinA * innerRadius);
    innerPts.push([ix, iy]);
  }

  // Crisp straight vertical lower skirt drop (zero bell-bottom flare)
  shape.moveTo(outerPts[0][0], bottomY);
  for (let i = 0; i < outerPts.length; i += 1) {
    shape.lineTo(outerPts[i][0], outerPts[i][1]);
  }
  shape.lineTo(outerPts[outerPts.length - 1][0], bottomY);
  shape.lineTo(innerPts[innerPts.length - 1][0], bottomY);
  for (let i = innerPts.length - 1; i >= 0; i -= 1) {
    shape.lineTo(innerPts[i][0], innerPts[i][1]);
  }
  shape.lineTo(innerPts[0][0], bottomY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });

  // ExtrudeGeometry puts profile in (x, y) and depth along +z.
  // Rotate so profile.x -> +Z, profile.y -> +Y, depth (0..width) -> X (0..+width)
  geo.rotateY(-Math.PI / 2);
  // After rotateY(-PI/2): original z in [0, width] -> x in [-width, 0].
  // Shift by +width so it extrudes outward along [0, +width].
  geo.translate(width, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a quad prism from 4 corners in the YZ plane or a custom flat window/panel between 4 3D vertices.
 */
export function createQuadGeometry(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number]
): THREE.BufferGeometry {
  const positions = new Float32Array([
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2],
  ]);
  const uvs = new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 1,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a deep-dish drift wheel using LatheGeometry.
 * Oriented so the wheel rolls forward/backward around the X axis, with outer face at +X.
 */
export function createDriftWheel(params: {
  radius: number;
  width: number;
  dishDepth: number;
  side: 'left' | 'right'; // left = +X outer face, right = -X outer face
  tireMaterial: THREE.Material;
  rimLipMaterial: THREE.Material;
  rimHubMaterial: THREE.Material;
  radialSegments?: number;
  spokeCount?: number;
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const {
    radius,
    width,
    dishDepth,
    side,
    tireMaterial,
    rimLipMaterial,
    rimHubMaterial,
    radialSegments = 24,
    spokeCount = 5,
  } = params;

  const wheelGroup = new THREE.Group();
  wheelGroup.name = `wheel_${side}`;
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const halfW = width / 2;
  const rimOuterR = radius * 0.67;
  const rimInnerR = radius * 0.56;
  const tireShoulderR = radius * 0.955;
  const tireLipX = halfW * 0.88;

  // Rounder tire carcass: rolled shoulders, fuller sidewall, wide contact patch
  const tirePts = [
    new THREE.Vector2(rimOuterR, -tireLipX),
    new THREE.Vector2(rimOuterR * 1.08, -halfW * 0.98),
    new THREE.Vector2(tireShoulderR, -halfW),
    new THREE.Vector2(radius * 0.992, -halfW * 0.58),
    new THREE.Vector2(radius, -halfW * 0.22),
    new THREE.Vector2(radius, halfW * 0.22),
    new THREE.Vector2(radius * 0.992, halfW * 0.58),
    new THREE.Vector2(tireShoulderR, halfW),
    new THREE.Vector2(rimOuterR * 1.08, halfW * 0.98),
    new THREE.Vector2(rimOuterR, tireLipX),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, radialSegments);
  tireGeo.rotateZ(-Math.PI / 2);
  tireGeo.computeVertexNormals();
  const tireMesh = new THREE.Mesh(tireGeo, tireMaterial);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Deep-dish rim barrel with a rolled outer lip
  const hubX = halfW * 0.56 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.015, tireLipX * 1.05),
    new THREE.Vector2(rimOuterR * 0.96, tireLipX * 1.08),
    new THREE.Vector2(rimInnerR, tireLipX * 1.04),
    new THREE.Vector2(rimInnerR * 0.97, hubX + 0.028),
    new THREE.Vector2(rimInnerR * 0.94, hubX + 0.012),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, radialSegments);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimLipMaterial);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Recessed gunmetal center disc
  const hubGeo = new THREE.CircleGeometry(rimInnerR * 0.97, radialSegments);
  hubGeo.rotateY(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, rimHubMaterial);
  hubMesh.position.x = hubX + 0.016;
  hubMesh.receiveShadow = true;
  spinGroup.add(hubMesh);

  // Chunky 5-spoke alloy: each spoke runs from hub to inner rim
  const spokeInner = rimInnerR * 0.22;
  const spokeOuter = rimInnerR * 0.92;
  const spokeLen = spokeOuter - spokeInner;
  const spokeGeo = new THREE.BoxGeometry(0.03, spokeLen, 0.062);
  for (let i = 0; i < spokeCount; i += 1) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const midR = (spokeInner + spokeOuter) * 0.5;
    const spoke = new THREE.Mesh(spokeGeo, rimLipMaterial);
    spoke.position.set(
      hubX + 0.034,
      Math.cos(angle) * midR,
      Math.sin(angle) * midR
    );
    spoke.rotation.x = -angle;
    spoke.castShadow = true;
    spinGroup.add(spoke);
  }

  // Raised circular lug cap
  const capGeo = new THREE.CylinderGeometry(
    rimInnerR * 0.24,
    rimInnerR * 0.30,
    0.048,
    Math.max(12, Math.round(radialSegments * 0.6)),
    1,
    false
  );
  capGeo.rotateZ(-Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeo, rimLipMaterial);
  capMesh.position.x = hubX + 0.046;
  spinGroup.add(capMesh);

  const capFaceGeo = new THREE.CircleGeometry(rimInnerR * 0.22, 16);
  capFaceGeo.rotateY(Math.PI / 2);
  const capFace = new THREE.Mesh(capFaceGeo, rimHubMaterial);
  capFace.position.x = hubX + 0.072;
  spinGroup.add(capFace);

  // Inner dark back-cap so wheel looks solid from underneath/inside
  const backGeo = new THREE.CircleGeometry(rimOuterR * 0.99, radialSegments);
  backGeo.rotateY(-Math.PI / 2);
  const backMesh = new THREE.Mesh(backGeo, tireMaterial);
  backMesh.position.x = -tireLipX;
  spinGroup.add(backMesh);

  // Mirror outer face to -X for right side wheels
  if (side === 'right') {
    spinGroup.rotation.y = Math.PI;
  }

  return { wheelGroup, spinGroup };
}

/**
 * Counts total triangles, vertices, and meshes inside an Object3D subtree.
 */
export function computeObjectStats(root: THREE.Object3D): VehicleStats {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  const uniqueMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshes += 1;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) {
          uniqueMaterials.add(m);
        }
      }
      const geo = obj.geometry;
      const pos = geo.getAttribute('position');
      if (pos) {
        vertices += pos.count;
      }
      if (geo.index) {
        triangles += geo.index.count / 3;
      } else if (pos) {
        triangles += pos.count / 3;
      }
    }
  });

  return {
    triangles: Math.round(triangles),
    vertices: Math.round(vertices),
    meshes,
    drawParts: meshes,
    materials: uniqueMaterials.size,
  };
}

/**
 * Disposes every BufferGeometry inside an Object3D subtree.
 */
export function disposeGeometries(root: THREE.Object3D): void {
  const seen = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !seen.has(obj.geometry)) {
      seen.add(obj.geometry);
      obj.geometry.dispose();
    }
  });
}
