import type { ServicioElectricoEstadoMetro } from './generales';

export interface AutolecturaRecord {
  id: string;
  servicioId: string;
  fecha: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  lecturaPico: number;
  lecturaDia: number;
  lecturaMadrugada: number;
  lecturaReactivo: number;
  observaciones: string;
  autoGenerada?: boolean;
  estadoMetroOrigen?: ServicioElectricoEstadoMetro;
  cambioMetro?: boolean;
  numeroMetro?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ReadingVariation {
  hasPrevious: boolean;
  previousFecha: string | null;
  deltaPico: number | null;
  deltaDia: number | null;
  deltaMadrugada: number | null;
  deltaReactivo: number | null;
  deltaActivaTotal: number | null;
  hasNegativeDelta: boolean;
  isMeterReplacement?: boolean;
}

export interface ComputedAutolectura extends AutolecturaRecord {
  variation: ReadingVariation;
}

export type BitacoraResetMode = 'monthly' | 'annual';

export interface BitacoraPlanEntry {
  planPico: number | null;
  planTotal: number | null;
}

export interface BitacoraRow {
  readingId: string;
  servicioId: string;
  // Grupo 1: Información y lecturas del contador (5 columnas)
  fecha: string; // YYYY-MM-DD
  lecturaPico: number;
  lecturaDia: number;
  lecturaMadrugada: number;
  lecturaReactivo: number;
  autoGenerada?: boolean;
  estadoMetroOrigen?: ServicioElectricoEstadoMetro;
  cambioMetro?: boolean;
  isMeterReplacementToNext?: boolean;
  // Metadatos del cierre con la siguiente lectura
  nextReadingFecha: string | null;
  dayGap: number | null;
  hasNegativeConsumption: boolean;
  // Grupo 2: Consumo diario (5 columnas: siguiente - actual)
  consumoPico: number | null;
  consumoDia: number | null;
  consumoMadrugada: number | null;
  consumoTotal: number | null;
  consumoReactivo: number | null;
  // Grupo 3: Pérdidas (1 columna - siempre vacía hasta definición)
  perdidasTransformacion: null;
  // Grupo 4: Consumo diario pico (3 columnas)
  diarioPlanPico: number | null;
  diarioRealPico: number | null;
  diarioDiffPico: number | null;
  // Grupo 5: Consumo diario total (3 columnas)
  diarioPlanTotal: number | null;
  diarioRealTotal: number | null;
  diarioDiffTotal: number | null;
  // Grupo 6: Consumo acumulado pico (3 columnas)
  acumPlanPico: number | null;
  acumRealPico: number | null;
  acumDiffPico: number | null;
  // Grupo 7: Consumo acumulado total (3 columnas)
  acumPlanTotal: number | null;
  acumRealTotal: number | null;
  acumDiffTotal: number | null;
  // Grupo 8: Información complementaria (1 columna - FP siempre vacía hasta definición)
  fp: null;
}

export interface BitacoraIntegrityReport {
  singleServiceOnlyOk: boolean;
  accumulationConsistencyOk: boolean;
  consumptionEquationOk: boolean;
  duplicateDates: string[];
  missingCalendarGaps: Array<{
    fromFecha: string;
    toFecha: string;
    missingDays: number;
  }>;
  negativeReadingEvents: Array<{
    fecha: string;
    nextFecha: string;
    registers: string[];
  }>;
  pendingNextReadingDates: string[];
  incompleteReadingDates: string[];
  hasAnyPlan: boolean;
  missingPlanRowsCount: number;
  pendingLossesRowsCount: number;
  pendingFpRowsCount: number;
}

export interface BitacoraSummary {
  totalRows: number;
  closedDays: number;
  pendingDays: number;
  negativeDays: number;
  totalConsumoPico: number;
  totalConsumoDia: number;
  totalConsumoMadrugada: number;
  totalConsumoActivo: number;
  totalConsumoReactivo: number;
  totalPlanPico: number | null;
  totalPlanTotal: number | null;
  diffDiarioPico: number | null;
  diffDiarioTotal: number | null;
  cumplimientoPicoPct: number | null;
  cumplimientoTotalPct: number | null;
  lastAcumPlanPico: number | null;
  lastAcumRealPico: number | null;
  lastAcumDiffPico: number | null;
  lastAcumPlanTotal: number | null;
  lastAcumRealTotal: number | null;
  lastAcumDiffTotal: number | null;
}

export interface ElectricidadPlanMensualRecord {
  id: string; // e.g. eplan-2026-01
  year: number;
  month: number; // 1..12
  planMensualAsignado: number; // kWh asignado por organismo superior
  organismo: string;
  observaciones: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ElectricidadPlanServicioRecord {
  id: string; // e.g. eplansvc-2026-01-<servicioId>
  planMensualId: string;
  servicioId: string;
  year: number;
  month: number;
  planDia: number; // kWh
  planPico: number; // kWh
  planTotal: number; // planDia + planPico (kWh)
  observaciones: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ElectricidadPlanesPersistedState {
  monthlyPlans: ElectricidadPlanMensualRecord[];
  servicePlans: ElectricidadPlanServicioRecord[];
}

export interface ElectricidadPlanReconciliation {
  planMensualAsignado: number;
  sumaPlanDia: number;
  sumaPlanPico: number;
  sumaPlanTotal: number;
  diferencia: number; // planMensualAsignado - sumaPlanTotal
  isBalanced: boolean; // Math.abs(diferencia) <= 0.01
  serviciosConPlan: number;
}



