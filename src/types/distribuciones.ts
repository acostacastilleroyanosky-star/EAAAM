export type FuelSlotKey = 'B-90' | 'B-94' | 'DIESEL';

export type PlanStatus =
  | 'Borrador'
  | 'Aprobado'
  | 'En ejecución'
  | 'Cumplido'
  | 'Cerrado'
  | 'Anulado';

export type PlanExecutionStatus = 'Pendiente' | 'Parcial' | 'Cumplido' | 'Excedido';

export type AssignmentStatus = 'Activa' | 'Suspendida' | 'Completada';

export type DistributionDocStatus = 'Borrador' | 'Confirmada' | 'Cerrada';

export type DistributionDetailOrigin =
  | 'movimientos_combustible'
  | 'registro_manual'
  | 'importado_excel';

export interface PlanModificationLog {
  id: string;
  changedAt: string;
  changedBy: string;
  motivo: string;
  previousLitros: number;
  nextLitros: number;
  previousImporteCup: number;
  nextImporteCup: number;
  previousEstado: PlanStatus;
  nextEstado: PlanStatus;
}

/**
 * Hoja de referencia: `Planes`
 */
export interface FuelPlanRecord {
  id: string;
  codigo: string;
  nombre: string;
  year: number;
  month: number; // 1..12
  combustibleId: string;
  cantidadPlanificadaLitros: number;
  importePlanificadoCup: number;
  estado: PlanStatus;
  observaciones: string;
  modificationHistory: PlanModificationLog[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Hoja de referencia: `Control (Asignaciones)`
 * Los números de tarjetas se preservan estrictamente como texto (ej. "0669", "0636").
 */
export interface FuelAssignmentRecord {
  id: string;
  planId: string;
  year: number;
  month: number; // 1..12
  tarjetaId: string;
  numeroTarjetaSnapshot: string;
  vehiculoId: string | null;
  choferId: string | null;
  combustibleId: string;
  area: string;
  cantidadAsignadaLitros: number;
  importeAsignadoCup: number;
  estado: AssignmentStatus;
  observaciones: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Cabecera documental de la distribución diaria (`Distribuciones`)
 */
export interface DailyDistributionRecord {
  id: string;
  codigo: string;
  fecha: string; // YYYY-MM-DD
  year: number;
  month: number;
  codigoEntidad: string; // 113-0-14518
  nombreEntidad: string; // EAA Aguas Mariel
  aprobadoPor: string;
  observaciones: string;
  estado: DistributionDocStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Detalle individual por operación/movimiento dentro de una distribución diaria.
 * Mantiene trazabilidad 1:1 con movimientos de origen sin agrupar destructivamente.
 */
export interface DailyDistributionDetailRecord {
  id: string;
  distributionId: string;
  fecha: string; // YYYY-MM-DD
  tarjetaId: string;
  numeroTarjetaSnapshot: string;
  vehiculoId: string | null;
  choferId: string | null;
  combustibleId: string;
  planId: string | null;
  assignmentId: string | null;
  sourceMovementId: string | null;
  numeroComprobante: string;
  origen: DistributionDetailOrigin;
  planLitros: number;
  litros: number;
  precioAplicado: number;
  importeCup: number;
  observaciones: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Abastecimientos registrados por procedimientos distintos a tarjetas de flota
 * para consolidar sin duplicaciones en `RESUMEN DE CARGAS Y ABAST`.
 */
export interface OtherFuelSupplyRecord {
  id: string;
  fecha: string; // YYYY-MM-DD
  combustibleId: string;
  procedimiento: string;
  documento: string;
  destino: string;
  litros: number;
  precioAplicado: number;
  importeCup: number;
  observaciones: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Hoja de referencia: `Lista` (Catálogos y configuración auxiliar propia de Distribuciones)
 */
export interface DistribucionesAuxiliaryCatalogs {
  codigoEntidad: string;
  nombreEntidad: string;
  aprobadoPorDefault: string;
  excluirTarjetasReservaEnDiaria: boolean;
  excluirSinVehiculoOperativoEnDiaria: boolean;
  fuelSlotMappings: Record<string, FuelSlotKey>;
  procedimientosAbastecimiento: string[];
}

export interface DistribucionesPersistedState {
  version: 1;
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  distributions: DailyDistributionRecord[];
  details: DailyDistributionDetailRecord[];
  otherSupplies: OtherFuelSupplyRecord[];
  auxiliary: DistribucionesAuxiliaryCatalogs;
}

export interface DistribucionesPeriodFilter {
  year: number;
  month: number | 'all';
  fecha: string;
}

export interface ResolvedCardRelation {
  tarjetaId: string;
  numeroTarjeta: string;
  tarjetaEstado: string;
  combustibleId: string;
  combustibleNombre: string;
  fuelSlot: FuelSlotKey | null;
  vehiculoId: string | null;
  matricula: string;
  equipo: string;
  area: string;
  vehiculoEstado: string | null;
  choferId: string | null;
  responsable: string;
  hasMissingVehicle: boolean;
  hasMissingDriver: boolean;
  hasMissingFuel: boolean;
  isReserva: boolean;
  isOperativeVehicle: boolean;
  isOrdinaryEligible: boolean;
  warnings: string[];
}

export interface FuelSlotCellValues {
  planLitros: number;
  litros: number;
  importeCup: number;
}

export interface DailyDistributionMatrixRow {
  rowKey: string;
  numero: number;
  tarjetaId: string;
  numeroTarjeta: string;
  responsable: string;
  area: string;
  equipo: string;
  chapa: string;
  combustibleId: string;
  combustibleNombre: string;
  b90: FuelSlotCellValues;
  b94: FuelSlotCellValues;
  diesel: FuelSlotCellValues;
  hasRelationWarning: boolean;
  hasPriceWarning: boolean;
  warnings: string[];
  isExcludedFromOrdinary: boolean;
  exclusionReason: string | null;
  sourceDetailsCount: number;
  hasUnsyncedMovements: boolean;
}

export interface DailyOperationTraceItem {
  id: string;
  sourceType: 'detalle_guardado' | 'movimiento_sin_sincronizar';
  fecha: string;
  tarjetaId: string;
  numeroTarjeta: string;
  matricula: string;
  responsable: string;
  combustibleId: string;
  combustibleNombre: string;
  fuelSlot: FuelSlotKey | null;
  planId: string | null;
  assignmentId: string | null;
  sourceMovementId: string | null;
  numeroComprobante: string;
  planLitros: number;
  litros: number;
  precioAplicado: number;
  importeCup: number;
  hasPriceWarning: boolean;
  hasRelationWarning: boolean;
  warningMessage: string | null;
  observaciones: string;
}

export interface DailyDistributionDocumentModel {
  fecha: string;
  year: number;
  month: number;
  codigoEntidad: string;
  nombreEntidad: string;
  aprobadoPor: string;
  observaciones: string;
  estadoDocumento: DistributionDocStatus | 'Vista previa (sin guardar)';
  savedDistribution: DailyDistributionRecord | null;
  ordinaryRows: DailyDistributionMatrixRow[];
  excludedRows: DailyDistributionMatrixRow[];
  operationTraceItems: DailyOperationTraceItem[];
  unsyncedMovementsCount: number;
  warnings: string[];
  totals: {
    b90: FuelSlotCellValues;
    b94: FuelSlotCellValues;
    diesel: FuelSlotCellValues;
    totalPlanLitros: number;
    totalLitros: number;
    totalImporteCup: number;
  };
}

export interface ComputedPlanMetrics {
  plan: FuelPlanRecord;
  combustibleNombre: string;
  fuelSlot: FuelSlotKey | null;
  asignacionesCount: number;
  tarjetasInvolucradas: number;
  vehiculosInvolucrados: number;
  planificadoLitros: number;
  planificadoCup: number;
  asignadoLitros: number;
  asignadoCup: number;
  distribuidoLitros: number;
  distribuidoCup: number;
  saldoPorAsignarLitros: number;
  saldoPendienteDistribuirLitros: number;
  saldoPendienteDistribuirCup: number;
  porcentajeAsignado: number;
  porcentajeCumplimiento: number;
  executionStatus: PlanExecutionStatus;
}

export interface ComputedAssignmentMetrics {
  assignment: FuelAssignmentRecord;
  planCodigo: string;
  planNombre: string;
  relation: ResolvedCardRelation | null;
  numeroTarjeta: string;
  responsable: string;
  area: string;
  equipo: string;
  matricula: string;
  combustibleNombre: string;
  asignadoLitros: number;
  asignadoCup: number;
  distribuidoLitros: number;
  distribuidoCup: number;
  diferenciaLitros: number;
  diferenciaCup: number;
  porcentajeCumplimiento: number;
  executionStatus: PlanExecutionStatus;
}

export interface ControlDistributionRow {
  id: string;
  year: number;
  month: number;
  planId: string;
  planCodigo: string;
  planNombre: string;
  assignmentId: string | null;
  tarjetaId: string | null;
  numeroTarjeta: string;
  matricula: string;
  responsable: string;
  area: string;
  combustibleId: string;
  combustibleNombre: string;
  cantidadPlanificadaLitros: number;
  cantidadAsignadaLitros: number;
  cantidadDistribuidaLitros: number;
  diferenciaPlanLitros: number;
  diferenciaAsignacionLitros: number;
  importePlanificadoCup: number;
  importeDistribuidoCup: number;
  porcentajeCumplimiento: number;
  executionStatus: PlanExecutionStatus;
  scope: 'plan_global' | 'asignacion_tarjeta';
}

export interface ConsolidatedLoadSupplyItem {
  id: string;
  fecha: string;
  origenCategoria: 'Carga mediante tarjeta' | 'Abastecimiento por otro procedimiento';
  procedimiento: string;
  documento: string;
  numeroTarjeta: string;
  matricula: string;
  responsable: string;
  combustibleId: string;
  combustibleNombre: string;
  litros: number;
  precioAplicado: number;
  importeCup: number;
  observaciones: string;
  sourceModule: 'control_combustible' | 'distribuciones_otros' | 'grupo_electrogeno';
}

export interface DistribucionesDashboardStats {
  totalPlanificadoLitros: number;
  totalPlanificadoCup: number;
  totalAsignadoLitros: number;
  totalAsignadoCup: number;
  totalDistribuidoLitros: number;
  totalDistribuidoCup: number;
  totalPendienteLitros: number;
  totalPendienteCup: number;
  porcentajeCumplimiento: number;
  tarjetasInvolucradas: number;
  vehiculosInvolucrados: number;
  distribucionesRealizadas: number;
  litrosPorCombustible: {
    combustibleId: string;
    nombre: string;
    slot: FuelSlotKey | null;
    planificadoLitros: number;
    asignadoLitros: number;
    distribuidoLitros: number;
    distribuidoCup: number;
  }[];
  monthlyEvolution: {
    month: number;
    label: string;
    planificadoLitros: number;
    asignadoLitros: number;
    distribuidoLitros: number;
    distribuidoCup: number;
  }[];
  planComplianceList: ComputedPlanMetrics[];
  integrityWarnings: string[];
}
