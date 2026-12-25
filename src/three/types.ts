import type * as THREE from 'three';

export interface VehicleStats {
  triangles: number;
  vertices: number;
  meshes: number;
  drawParts: number;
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
    position: [4.25, 2.75, 4.7],
    target: [0, 0.56, 0.0],
  },
  {
    key: 'rear34',
    label: 'سه‌رخ عقب',
    position: [-4.15, 2.45, -4.6],
    target: [0, 0.56, 0.0],
  },
  {
    key: 'side',
    label: 'بغل',
    position: [6.0, 1.15, 0.0],
    target: [0, 0.56, 0.0],
  },
  {
    key: 'front',
    label: 'جلو',
    position: [0, 1.05, 5.6],
    target: [0, 0.55, 0.0],
  },
  {
    key: 'rear',
    label: 'عقب',
    position: [0, 1.1, -5.6],
    target: [0, 0.56, 0.0],
  },
  {
    key: 'top',
    label: 'بالا',
    position: [0.05, 6.8, 0.8],
    target: [0, 0.5, 0],
  },
];
