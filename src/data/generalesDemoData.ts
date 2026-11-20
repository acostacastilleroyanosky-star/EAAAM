import type { GeneralesCatalogState } from '../types/generales';

/**
 * Estado inicial en blanco (en memoria) para el módulo Generales.
 * Los registros creados durante la sesión viven en memoria hasta conectar Supabase.
 */
export const GENERALES_DEMO_NOTICE =
  'Modelo en blanco en memoria (sin conexión a Supabase todavía).';

export function createInitialGeneralesDemoData(): GeneralesCatalogState {
  return {
    combustible: [],
    choferes: [],
    vehiculos: [],
    tarjetas: [],
    fincimex: [],
    servicios_electricos: [],
    actividades: [],
  };
}
