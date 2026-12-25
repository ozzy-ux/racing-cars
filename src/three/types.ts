import type * as THREE from 'three';

export interface VehicleStats {
  triangles: number;
  vertices: number;
  meshes: number;
  drawParts: number;
  materials: number;
  originalMeshes?: number;
  originalMaterials?: number;
}

export interface BuiltVehicle {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  frontWheels: THREE.Group[];
  rearWheels: THREE.Group[];
  allWheelSpinGroups: THREE.Group[];
  explodeParts: THREE.Object3D[];
  headlightMaterials: THREE.MeshStandardMaterial[];
  taillightMaterials: THREE.MeshStandardMaterial[];
  markerMaterials: THREE.MeshStandardMaterial[];
  stats: VehicleStats;
  setLightsEnabled: (enabled: boolean) => void;
  setPaintColor: (hex: string) => void;
  dispose: () => void;
}

export type CameraPresetKey =
  | 'hero'
  | 'rear34'
  | 'side'
  | 'front'
  | 'rear'
  | 'top';

export interface CameraPreset {
  key: CameraPresetKey;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const DEFAULT_CAMERA_PRESETS: CameraPreset[] = [
  {
    key: 'hero',
    label: 'سه‌رخ جلو',
    position: [4.75, 2.95, 5.25],
    target: [0, 0.36, 0.0],
  },
  {
    key: 'rear34',
    label: 'سه‌رخ عقب',
    position: [-4.65, 2.75, -5.15],
    target: [0, 0.36, 0.0],
  },
  {
    key: 'side',
    label: 'بغل',
    position: [6.6, 1.25, 0.0],
    target: [0, 0.36, 0.0],
  },
  {
    key: 'front',
    label: 'جلو',
    position: [0, 1.15, 6.2],
    target: [0, 0.36, 0.0],
  },
  {
    key: 'rear',
    label: 'عقب',
    position: [0, 1.2, -6.2],
    target: [0, 0.36, 0.0],
  },
  {
    key: 'top',
    label: 'بالا',
    position: [0.05, 7.2, 0.85],
    target: [0, 0.45, 0],
  },
];
