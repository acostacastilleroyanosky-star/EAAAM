export type PeriodoModuloId =
  | 'control_combustible'
  | 'distribuciones'
  | 'electricidad'
  | 'grupo_electrogeno'
  | 'operaciones';

export const PERIODO_MODULOS_ALL: PeriodoModuloId[] = [
  'control_combustible',
  'distribuciones',
  'electricidad',
  'grupo_electrogeno',
  'operaciones',
];

export const PERIODO_MODULO_LABELS: Record<PeriodoModuloId, string> = {
  control_combustible: 'Control de Combustible',
  distribuciones: 'Distribuciones',
  electricidad: 'Electricidad',
  grupo_electrogeno: 'Grupo Electrógeno',
  operaciones: 'Operaciones',
};

export interface PeriodoCerradoRecord {
  /** Clave del período en formato YYYY-MM */
  id: string;
  year: number;
  month: number;
  cerrado: boolean;
  motivo: string;
  modulosBloqueados: PeriodoModuloId[];
  cerradoPor: string;
  cerradoPorUid: string;
  cerradoEn: string;
  reabiertoPor?: string | null;
  reabiertoEn?: string | null;
  updatedAt: string;
  updatedBy: string;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function buildAccountingPeriodId(year: number, month: number): string {
  const safeYear = Math.min(2100, Math.max(2000, Math.trunc(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.trunc(month)));
  return `${String(safeYear).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}`;
}

export function extractPeriodIdFromDate(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  const trimmed = fecha.trim();
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(trimmed)) return null;
  const year = Number(trimmed.slice(0, 4));
  const month = Number(trimmed.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return `${trimmed.slice(0, 4)}-${trimmed.slice(5, 7)}`;
}

export function formatAccountingPeriodLabel(periodId: string): string {
  if (!/^\d{4}-\d{2}$/.test(periodId)) return periodId;
  const year = periodId.slice(0, 4);
  const monthNum = Number(periodId.slice(5, 7));
  const monthName = MONTH_NAMES_ES[monthNum - 1] ?? periodId.slice(5, 7);
  return `${monthName} ${year}`;
}

export function isRecordLockingModule(
  record: PeriodoCerradoRecord | null | undefined,
  moduleId: PeriodoModuloId
): boolean {
  if (!record || record.cerrado !== true) return false;
  if (!Array.isArray(record.modulosBloqueados) || record.modulosBloqueados.length === 0) {
    return true;
  }
  return record.modulosBloqueados.includes(moduleId);
}

export function getLockedPeriodRecord(
  periodos: readonly PeriodoCerradoRecord[],
  moduleId: PeriodoModuloId,
  periodId: string | null | undefined
): PeriodoCerradoRecord | null {
  if (!periodId) return null;
  const found = periodos.find((p) => p.id === periodId);
  return isRecordLockingModule(found, moduleId) ? found! : null;
}

export function getLockedPeriodForDate(
  periodos: readonly PeriodoCerradoRecord[],
  moduleId: PeriodoModuloId,
  fecha: string | null | undefined
): PeriodoCerradoRecord | null {
  const periodId = extractPeriodIdFromDate(fecha);
  return getLockedPeriodRecord(periodos, moduleId, periodId);
}

export function getLockedPeriodForYearMonth(
  periodos: readonly PeriodoCerradoRecord[],
  moduleId: PeriodoModuloId,
  year: number,
  month: number
): PeriodoCerradoRecord | null {
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return getLockedPeriodRecord(periodos, moduleId, buildAccountingPeriodId(year, month));
}
