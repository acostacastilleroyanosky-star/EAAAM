import type { FincimexMovementRecord, FuelMovementRecord } from '../types/combustible';

export const COMBUSTIBLE_DEMO_NOTICE =
  'Modelo en blanco en memoria vinculado a Generales (sin conexión a Supabase todavía).';

export function createInitialFuelMovementsDemoData(): FuelMovementRecord[] {
  return [];
}

export function createInitialFincimexMovementsDemoData(): FincimexMovementRecord[] {
  return [];
}
