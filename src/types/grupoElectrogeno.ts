export type OperationTypeCode = 'IA' | 'SC' | 'Abast' | (string & {});

export interface GeneratorParameters {
  indiceSinCargaLh: number;
  indiceConCargaLh: number;
  coeficienteEnergia: number;
  parametroCoberturaReserva1: number;
  parametroCoberturaReserva2: number;
  recordatorioOperativo: string;
}

export interface ParameterChangeHistoryEntry {
  id: string;
  changedAt: string;
  changedBy: string;
  motivo: string;
  previous: GeneratorParameters;
  next: GeneratorParameters;
}

export interface GeneratorRecord {
  id: string;
  provincia: string;
  municipio: string;
  organismo: string;
  empresa: string;
  entidadObjetivo: string;
  marca: string;
  capacidadKva: number;
  idgee: string;
  estado: 'Activo' | 'En mantenimiento' | 'Inactivo';
  tarjetaId?: string | null;
  parameters: GeneratorParameters;
  parameterHistory: ParameterChangeHistoryEntry[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface OperationTypeConfig {
  codigo: OperationTypeCode;
  descripcion: string;
  protectedCode: boolean;
}

export interface GeneratorOperationRecord {
  id: string;
  generatorId: string;
  fecha: string; // YYYY-MM-DD
  tipoOperacion: OperationTypeCode;
  horaInicial: string; // HH:MM
  horaFinal: string; // HH:MM
  horometroInicial: number;
  horometroFinal: number;
  combustibleAbastecido: number;
  combustibleConsumido: number;
  /**
   * Saldo inicial explícito utilizado únicamente cuando esta operación ocupa
   * la primera posición cronológica del grupo electrógeno.
   */
  existenciaInicialManual?: number | null;
  /**
   * Coeficiente vigente aplicado al guardar/recalcular esta operación.
   * Evita alteraciones silenciosas sobre registros históricos al cambiar parámetros.
   */
  coeficienteEnergiaAplicado: number;
  observaciones: string;
  firmaSupervisor: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ComputedGeneratorOperation extends GeneratorOperationRecord {
  ordenCronologico: number;
  esPrimerRegistro: boolean;
  tiempoTrabajado: number;
  intervaloHorarioHoras: number;
  cruzaMedianoche: boolean;
  hasTimeMismatchWarning: boolean;
  timeMismatchMessage: string | null;
  energiaGenerada: number;
  existenciaAnterior: number;
  existenciaActual: number;
  ic: number | null;
  coberturaHoras: number | null;
  coberturaDias: number | null;
  bajoReservaMinima: boolean;
}

export interface GeneratorUneMonthlyRecord {
  id: string;
  generatorId: string;
  year: number;
  month: number; // 1..12
  combustibleCertificadoUne: number;
  observaciones?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MonthlyCumulativeRow {
  month: number; // 1..12
  monthLabel: string;
  horasTrabajadas: number;
  combustibleConsumido: number;
  indiceConsumoReal: number | null;
  combustibleCertificadoUne: number;
  energiaGenerada: number;
  combustibleAbastecido: number;
  operacionesCount: number;
}

export interface CumulativeSummaryResult {
  year: number;
  generatorId: string;
  months: MonthlyCumulativeRow[];
  totals: {
    horasTrabajadas: number;
    combustibleConsumido: number;
    indiceConsumoReal: number | null;
    combustibleCertificadoUne: number;
    energiaGenerada: number;
    combustibleAbastecido: number;
    operacionesCount: number;
  };
}

export interface GeePeriodFilter {
  year: number;
  month: number | 'all';
  dateFrom: string;
  dateTo: string;
}

export interface GeneratorDashboardStats {
  totalHorasTrabajadas: number;
  totalEnergiaGenerada: number;
  totalCombustibleAbastecido: number;
  totalCombustibleConsumido: number;
  existenciaActualCombustible: number | null;
  indiceRealConsumo: number | null;
  coberturaHoras: number | null;
  coberturaDias: number | null;
  bajoReservaMinima: boolean;
  operacionesPeriodoCount: number;
  operacionesTotalesGeneradorCount: number;
  ultimaOperacion: ComputedGeneratorOperation | null;
  ultimaOperacionPeriodo: ComputedGeneratorOperation | null;
  alertasHorarioCount: number;
  monthlySeries: Array<{
    key: string;
    month: number;
    label: string;
    horasTrabajadas: number;
    combustibleConsumido: number;
    combustibleAbastecido: number;
    energiaGenerada: number;
  }>;
}

export interface GrupoElectrogenoPersistedState {
  version: 1;
  anexo1Seed2026Applied?: boolean;
  anexo1TimeSync2026Applied?: boolean;
  generators: GeneratorRecord[];
  operationTypes: OperationTypeConfig[];
  operations: GeneratorOperationRecord[];
  uneMonthly: GeneratorUneMonthlyRecord[];
}
