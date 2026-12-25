import * as THREE from 'three';

export interface HatchMaterialSet {
  bodyPaint: THREE.MeshStandardMaterial;
  roofWhite: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  bumperGray: THREE.MeshStandardMaterial;
  darkTrim: THREE.MeshStandardMaterial;
  wheelWell: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  rimLip: THREE.MeshStandardMaterial;
  rimHub: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  amberMarker: THREE.MeshStandardMaterial;
  plateWhite: THREE.MeshStandardMaterial;
  all: THREE.Material[];
}

export function createHatchMaterials(paintHex = '#3ba4e6'): HatchMaterialSet {
  const bodyPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paintHex),
    roughness: 0.42,
    metalness: 0.14,
    flatShading: true,
  });

  const roofWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e6ebf2'),
    roughness: 0.50,
    metalness: 0.04,
    flatShading: true,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6474c4'),
    roughness: 0.26,
    metalness: 0.14,
    flatShading: true,
  });

  const bumperGray = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9f9d94'),
    roughness: 0.62,
    metalness: 0.20,
    flatShading: true,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#272e38'),
    roughness: 0.86,
    metalness: 0.08,
    flatShading: true,
  });

  const wheelWell = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#141820'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });

  const tireRubber = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#30353d'),
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true,
  });

  const rimLip = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cfd6de'),
    roughness: 0.26,
    metalness: 0.72,
    flatShading: true,
  });

  const rimHub = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a6370'),
    roughness: 0.42,
    metalness: 0.58,
    flatShading: true,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8dee6'),
    roughness: 0.18,
    metalness: 0.90,
    flatShading: true,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff1c7'),
    emissive: new THREE.Color('#ffc44d'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.0,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e33240'),
    emissive: new THREE.Color('#d91e2e'),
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

  const plateWhite = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e6e9ef'),
    roughness: 0.55,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const all: THREE.Material[] = [
    bodyPaint,
    roofWhite,
    glass,
    bumperGray,
    darkTrim,
    wheelWell,
    tireRubber,
    rimLip,
    rimHub,
    chrome,
    headlight,
    taillight,
    amberMarker,
    plateWhite,
  ];

  return {
    bodyPaint,
    roofWhite,
    glass,
    bumperGray,
    darkTrim,
    wheelWell,
    tireRubber,
    rimLip,
    rimHub,
    chrome,
    headlight,
    taillight,
    amberMarker,
    plateWhite,
    all,
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0.0, 'rgba(6, 10, 18, 0.72)');
    grad.addColorStop(0.45, 'rgba(8, 12, 22, 0.48)');
    grad.addColorStop(0.75, 'rgba(10, 14, 24, 0.14)');
    grad.addColorStop(1.0, 'rgba(10, 14, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createStudioFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.06,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, '#515f74');
    grad.addColorStop(0.45, '#394456');
    grad.addColorStop(1, '#232b38');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eaedf2';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 86);
    // Blue side band
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(8, 8, 30, 80);
    // Stylized drift tag
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DRF-01', 142, 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}
