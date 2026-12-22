import type { GeneralesCatalogState } from '../types/generales';

/**
 * Estado inicial vacío para el módulo Generales antes de sincronizar con Firebase Firestore.
 */
export const GENERALES_DEMO_NOTICE =
  'Catálogos maestros sincronizados con Firebase Firestore.';

export function createInitialGeneralesDemoData(): GeneralesCatalogState {
  return {
    combustible: [],
    choferes: [],
    vehiculos: [],
    tarjetas: [],
    fincimex: [],
    servicios_electricos: [],
    actividades: [],
    areas: [],
    tipos_vehiculo: [],
    historial_chofer_vehiculo: [],
  };
}
