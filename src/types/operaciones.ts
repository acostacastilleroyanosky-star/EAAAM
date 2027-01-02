import type { ServicioElectricoRecord } from './generales';

/**
 * Actividades del catálogo de Servicios Eléctricos (Generales) autorizadas
 * para mostrarse y operarse dentro del módulo Operaciones.
 * Nota: se mantienen intactas las 10 clasificaciones existentes en Generales.
 */
export const OPERACIONES_ACTIVIDADES_PERMITIDAS = [
  'Estaciones de Bombeo',
  'Estaciones de Rebombeo',
] as const;

export type OperacionActividadPermitida =
  (typeof OPERACIONES_ACTIVIDADES_PERMITIDAS)[number];

function normalizeActivityText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Determina si una actividad corresponde a bombeo o rebombeo de agua potable.
 * Excluye explícitamente 'Rebombeo de Residuales' y el resto de actividades.
 */
export function isOperacionesBombeoActivity(
  actividad: string | null | undefined
): boolean {
  if (!actividad) return false;
  const norm = normalizeActivityText(actividad);
  return (
    norm === 'estaciones de bombeo' ||
    norm === 'estaciones de rebombeo' ||
    norm === 'bombeo de agua'
  );
}

/**
 * Normaliza la etiqueta de actividad para visualización y filtrado en Operaciones.
 */
export function getOperacionActividadLabel(
  actividad: string | null | undefined
): OperacionActividadPermitida | 'Otra actividad' {
  if (!actividad) return 'Otra actividad';
  const norm = normalizeActivityText(actividad);
  if (norm === 'estaciones de bombeo' || norm === 'bombeo de agua') {
    return 'Estaciones de Bombeo';
  }
  if (norm === 'estaciones de rebombeo') {
    return 'Estaciones de Rebombeo';
  }
  return 'Otra actividad';
}

export interface OperacionBombeoRecord {
  id: string;
  servicioId: string;
  fecha: string;
  /** Total de horas diarias que bombeó agua la estación (0 a 24). */
  horasBombeo: number;
  observaciones: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface OperacionStationAlert {
  service: ServicioElectricoRecord;
  lastRecord: OperacionBombeoRecord | null;
  lastFecha: string | null;
  lastHoras: number | null;
}

export interface OperacionesStationSummary {
  service: ServicioElectricoRecord;
  actividadLabel: OperacionActividadPermitida | 'Otra actividad';
  totalRegistros: number;
  diasConBombeo: number;
  diasEnCero: number;
  totalHoras: number;
  promedioHorasDia: number;
  maxHorasDia: number;
  minHorasDia: number;
  /** Porcentaje de horas bombeadas respecto a 24h * días registrados. */
  porcentajeDisponibilidad24h: number;
  ultimaFecha: string | null;
  ultimasHoras: number | null;
}

export interface OperacionesPeriodTotals {
  estacionesTotal: number;
  estacionesConRegistros: number;
  estacionesSinRegistros: number;
  totalRegistros: number;
  totalHoras: number;
  promedioHorasRegistro: number;
}
