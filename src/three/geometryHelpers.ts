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
 * Offsets a 2D (z, y) arch polyline outward by a constant perpendicular distance `d`
 * using exact line-line miter intersections. Endpoints are intersected with `y = bottomY`
 * so the legs sit flush on the sill while keeping exact uniform thickness top to bottom.
 */
function offsetArchPolyline(
  pts: Array<[number, number]>,
  d: number,
  bottomY: number
): Array<[number, number]> {
  const segCount = pts.length - 1;
  const lines: Array<{ pz: number; py: number; dz: number; dy: number }> = [];

  for (let i = 0; i < segCount; i += 1) {
    const [z0, y0] = pts[i];
    const [z1, y1] = pts[i + 1];
    const dz = z1 - z0;
    const dy = y1 - y0;
    const len = Math.hypot(dz, dy) || 1;
    // pts runs rear(-Z) -> up(+Y) -> front(+Z), so outward normal is (-dy, dz)/len
    const nz = -dy / len;
    const ny = dz / len;
    lines.push({ pz: z0 + nz * d, py: y0 + ny * d, dz, dy });
  }

  const out: Array<[number, number]> = [];

  // Start endpoint: intersect first offset line with horizontal y = bottomY
  {
    const l = lines[0];
    const t = Math.abs(l.dy) > 1e-6 ? (bottomY - l.py) / l.dy : 0;
    out.push([l.pz + l.dz * t, bottomY]);
  }

  // Interior miter corners
  for (let i = 1; i < segCount; i += 1) {
    const a = lines[i - 1];
    const b = lines[i];
    const denom = a.dz * b.dy - a.dy * b.dz;
    if (Math.abs(denom) < 1e-6) {
      out.push([b.pz, b.py]);
    } else {
      const rz = b.pz - a.pz;
      const ry = b.py - a.py;
      const t = (rz * b.dy - ry * b.dz) / denom;
      out.push([a.pz + a.dz * t, a.py + a.dy * t]);
    }
  }

  // End endpoint: intersect last offset line with horizontal y = bottomY
  {
    const l = lines[segCount - 1];
    const t = Math.abs(l.dy) > 1e-6 ? (bottomY - l.py) / l.dy : 0;
    out.push([l.pz + l.dz * t, bottomY]);
  }

  return out;
}

/**
 * Creates a crisp flat-topped 5-facet widebody fender arch with strictly uniform
 * perpendicular thickness across the legs, shoulder chamfers, and flat crown.
 * Profile points lie in (localZ, localY) relative to wheel center.
 * Extrudes outward along +X (mirror via rotation.y = Math.PI for the opposite side).
 */
export function createWidebodyFenderGeometry(params: {
  innerRadius: number;
  outerRadius: number;
  width: number;
  topFlat?: number;
  bottomY: number;
  segments?: number;
}): THREE.BufferGeometry {
  const { innerRadius, outerRadius, width, topFlat, bottomY, segments = 4 } = params;

  const isBoxy = segments <= 3;
  const outerTopY = topFlat !== undefined ? Math.min(outerRadius, topFlat) : outerRadius * 0.90;

  // Single uniform perpendicular band thickness across the entire arch
  const bandRoot = THREE.MathUtils.clamp(outerTopY - innerRadius, 0.062, 0.085);
  // Crisp uniform shoulder bevel from body root (x=0) down to outer wheel lip (x=width)
  const bandLip = bandRoot * 0.78;

  // Concentric flat-topped 5-facet inner wheel-well cutout (full clearance over tire)
  const iTopY = innerRadius;
  const iTopHalfZ = innerRadius * (isBoxy ? 0.45 : 0.43);
  const iShoulderZ = innerRadius * (isBoxy ? 0.88 : 0.87);
  const iShoulderY = innerRadius * (isBoxy ? 0.63 : 0.65);
  const iBaseZ = innerRadius * 1.03;

  const inner: Array<[number, number]> = [
    [-iBaseZ, bottomY],
    [-iShoulderZ, iShoulderY],
    [-iTopHalfZ, iTopY],
    [iTopHalfZ, iTopY],
    [iShoulderZ, iShoulderY],
    [iBaseZ, bottomY],
  ];

  // Exact parallel miter offsets guarantee identical thickness on every facet!
  const outerRoot = offsetArchPolyline(inner, bandRoot, bottomY);
  const outerLip = offsetArchPolyline(inner, bandLip, bottomY);

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    u0: number,
    u1: number
  ) => {
    positions.push(
      a[0], a[1], a[2],
      b[0], b[1], b[2],
      c[0], c[1], c[2],
      a[0], a[1], a[2],
      c[0], c[1], c[2],
      d[0], d[1], d[2]
    );
    uvs.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
  };

  const count = outerRoot.length;
  for (let i = 0; i < count - 1; i += 1) {
    const u0 = i / (count - 1);
    const u1 = (i + 1) / (count - 1);

    const oR0: [number, number, number] = [0, outerRoot[i][1], outerRoot[i][0]];
    const oR1: [number, number, number] = [0, outerRoot[i + 1][1], outerRoot[i + 1][0]];
    const oL0: [number, number, number] = [width, outerLip[i][1], outerLip[i][0]];
    const oL1: [number, number, number] = [width, outerLip[i + 1][1], outerLip[i + 1][0]];
    const iL0: [number, number, number] = [width, inner[i][1], inner[i][0]];
    const iL1: [number, number, number] = [width, inner[i + 1][1], inner[i + 1][0]];
    const iR0: [number, number, number] = [0, inner[i][1], inner[i][0]];
    const iR1: [number, number, number] = [0, inner[i + 1][1], inner[i + 1][0]];

    // 1. Sloped outer widebody shoulder face (body root -> outer wheel lip)
    pushQuad(oR0, oR1, oL1, oL0, u0, u1);
    // 2. Crisp flat side arch face (+X outward)
    pushQuad(oL0, oL1, iL1, iL0, u0, u1);
    // 3. Inner wheel-well arch ceiling (facing tire)
    pushQuad(iR0, iL0, iL1, iR1, u0, u1);
    // 4. Inner body-side back face (-X outward, keeps mesh watertight in exploded view)
    pushQuad(oR0, iR0, iR1, oR1, u0, u1);
  }

  // Bottom foot caps (y = bottomY, outward normal -Y)
  pushQuad(
    [0, bottomY, outerRoot[0][0]],
    [width, bottomY, outerLip[0][0]],
    [width, bottomY, inner[0][0]],
    [0, bottomY, inner[0][0]],
    0,
    1
  );
  const last = count - 1;
  pushQuad(
    [0, bottomY, outerRoot[last][0]],
    [0, bottomY, inner[last][0]],
    [width, bottomY, inner[last][0]],
    [width, bottomY, outerLip[last][0]],
    0,
    1
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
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
 * Builds a chunky deep-dish low-poly drift wheel using LatheGeometry.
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
}): { wheelGroup: THREE.Group; spinGroup: THREE.Group } {
  const {
    radius,
    width,
    dishDepth,
    side,
    tireMaterial,
    rimLipMaterial,
    rimHubMaterial,
    radialSegments = 10,
  } = params;

  const wheelGroup = new THREE.Group();
  wheelGroup.name = `wheel_${side}`;
  const spinGroup = new THREE.Group();
  spinGroup.name = `wheel_spin_${side}`;
  wheelGroup.add(spinGroup);

  const halfW = width / 2;
  const rimOuterR = radius * 0.67;
  const rimInnerR = radius * 0.56;
  const tireShoulderR = radius * 0.94;
  const tireLipX = halfW * 0.88;

  // Lean low-poly tire profile (5 points = crisp sidewall bevel + wide tread, no hidden inner face)
  const tirePts = [
    new THREE.Vector2(rimOuterR, -tireLipX),
    new THREE.Vector2(tireShoulderR, -halfW),
    new THREE.Vector2(radius, -halfW * 0.68),
    new THREE.Vector2(radius, halfW * 0.68),
    new THREE.Vector2(tireShoulderR, halfW),
    new THREE.Vector2(rimOuterR, tireLipX),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, radialSegments);
  tireGeo.rotateZ(-Math.PI / 2);
  tireGeo.computeVertexNormals();
  const tireMesh = new THREE.Mesh(tireGeo, tireMaterial);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Lean deep-dish rim barrel + outer lip (open back facing axle)
  const hubX = halfW * 0.56 - dishDepth;
  const rimPts = [
    new THREE.Vector2(rimOuterR * 1.01, tireLipX * 1.04),
    new THREE.Vector2(rimInnerR, tireLipX * 1.06),
    new THREE.Vector2(rimInnerR * 0.96, hubX + 0.015),
  ];
  const rimGeo = new THREE.LatheGeometry(rimPts, radialSegments);
  rimGeo.rotateZ(-Math.PI / 2);
  rimGeo.computeVertexNormals();
  const rimMesh = new THREE.Mesh(rimGeo, rimLipMaterial);
  rimMesh.castShadow = true;
  rimMesh.receiveShadow = true;
  spinGroup.add(rimMesh);

  // Recessed gunmetal center disc (single outward-facing low-poly cap + hub)
  const hubGeo = new THREE.CircleGeometry(rimInnerR * 0.97, radialSegments);
  hubGeo.rotateY(Math.PI / 2);
  const hubMesh = new THREE.Mesh(hubGeo, rimHubMaterial);
  hubMesh.position.x = hubX + 0.016;
  hubMesh.receiveShadow = true;
  spinGroup.add(hubMesh);

  // Raised hexagonal lug cap (gives crisp visual spin feedback!)
  const capGeo = new THREE.CylinderGeometry(
    rimInnerR * 0.28,
    rimInnerR * 0.35,
    0.06,
    6,
    1,
    false
  );
  capGeo.rotateZ(-Math.PI / 2);
  const capMesh = new THREE.Mesh(capGeo, rimLipMaterial);
  capMesh.position.x = hubX + 0.04;
  spinGroup.add(capMesh);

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
