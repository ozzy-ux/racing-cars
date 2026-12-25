import { buildBeachBuggy } from './models/beachBuggy';
import { buildCompactHatch } from './models/compactHatch';
import { buildMicroKei } from './models/microKei';
import { buildPinkLowrider } from './models/pinkLowrider';
import { buildPoliceSedan } from './models/policeSedan';
import { buildRallyCoupe } from './models/rallyCoupe';
import { buildStreetKart } from './models/streetKart';
import { buildTaxiSedan } from './models/taxiSedan';
import type { BuiltVehicle } from './types';

export type VehicleModelBuilder = (options?: {
  maxAnisotropy?: number;
  paintHex?: string;
}) => BuiltVehicle;

export interface RegisteredVehicleModel {
  builder: VehicleModelBuilder;
  defaultPaintHex: string;
}

/**
 * Registry mapping vehicle IDs from src/utils/vehicles.ts to their procedural
 * Three.js builders. Add cars #9-#16 here as each model is built.
 */
export const VEHICLE_MODEL_REGISTRY: Record<string, RegisteredVehicleModel> = {
  'compact-hatch': {
    builder: buildCompactHatch,
    defaultPaintHex: '#3ba4e6',
  },
  'micro-kei': {
    builder: buildMicroKei,
    defaultPaintHex: '#8cc248',
  },
  'beach-buggy': {
    builder: buildBeachBuggy,
    defaultPaintHex: '#35c4b8',
  },
  'street-kart': {
    builder: buildStreetKart,
    defaultPaintHex: '#f28c38',
  },
  'rally-coupe': {
    builder: buildRallyCoupe,
    defaultPaintHex: '#eaecef',
  },
  'taxi-sedan': {
    builder: buildTaxiSedan,
    defaultPaintHex: '#eea544',
  },
  'police-sedan': {
    builder: buildPoliceSedan,
    defaultPaintHex: '#383d46',
  },
  'pink-lowrider': {
    builder: buildPinkLowrider,
    defaultPaintHex: '#e85f9d',
  },
};

export function has3DModel(vehicleId: string): boolean {
  return Object.prototype.hasOwnProperty.call(VEHICLE_MODEL_REGISTRY, vehicleId);
}

export function get3DModelBuilder(vehicleId: string): VehicleModelBuilder | null {
  return VEHICLE_MODEL_REGISTRY[vehicleId]?.builder ?? null;
}

export function get3DDefaultPaint(vehicleId: string): string {
  return VEHICLE_MODEL_REGISTRY[vehicleId]?.defaultPaintHex ?? '#3ba4e6';
}

export function getReady3DModelIds(): string[] {
  return Object.keys(VEHICLE_MODEL_REGISTRY);
}
