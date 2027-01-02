import { compareServiciosElectricos } from '../services/generalesRepository';
import type { ServicioElectricoRecord } from '../types/generales';
import {
  getOperacionActividadLabel,
  isOperacionesBombeoActivity,
  type EficienciaMotorHistoryEntry,
  type OperacionBombeoRecord,
  type OperacionEstacionConfigRecord,
  type OperacionStationAlert,
  type OperacionesPeriodTotals,
  type OperacionesStationSummary,
} from '../types/operaciones';
import { addDaysToIsoDate, round2 } from './electricidadEngine';

export const MAX_HORAS_BOMBEO_DIA = 24;
export const MIN_HORAS_BOMBEO_DIA = 0;

/**
 * Filtra y ordena únicamente los servicios eléctricos asociados a
 * 'Estaciones de Bombeo' (Bombeo de Agua) y 'Estaciones de Rebombeo'.
 */
export function filterOperacionesBombeoServices(
  services: readonly ServicioElectricoRecord[]
): ServicioElectricoRecord[] {
  return services
    .filter((s) => isOperacionesBombeoActivity(s.actividad))
    .sort(compareServiciosElectricos);
}

/**
 * Ordena registros diarios cronológicamente por fecha y marca de creación.
 */
export function sortOperacionesChronologically(
  records: readonly OperacionBombeoRecord[]
): OperacionBombeoRecord[] {
  return [...records].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

/**
 * Calcula la fecha siguiente esperada para registrar horas de bombeo en una estación.
 * Si no existen registros previos devuelve nextDate: null.
 */
export function getNextExpectedOperacionDate(
  records: readonly OperacionBombeoRecord[],
  servicioId: string
): {
  hasPriorRecords: boolean;
  lastRecord: OperacionBombeoRecord | null;
  nextDate: string | null;
} {
  if (!servicioId) {
    return { hasPriorRecords: false, lastRecord: null, nextDate: null };
  }
  const ordered = sortOperacionesChronologically(
    records.filter((r) => r.servicioId === servicioId)
  );
  if (ordered.length === 0) {
    return { hasPriorRecords: false, lastRecord: null, nextDate: null };
  }
  const lastRecord = ordered[ordered.length - 1];
  const nextDate = addDaysToIsoDate(lastRecord.fecha, 1) || lastRecord.fecha;
  return {
    hasPriorRecords: true,
    lastRecord,
    nextDate,
  };
}

/**
 * Obtiene el registro previo más reciente estrictamente anterior a `beforeDate`
 * (si se especifica), útil para mostrar la referencia rápida en el formulario.
 */
export function getPreviousOperacionRecord(
  records: readonly OperacionBombeoRecord[],
  servicioId: string,
  options?: { excludeId?: string; beforeDate?: string }
): OperacionBombeoRecord | null {
  if (!servicioId) return null;
  const list = sortOperacionesChronologically(
    records.filter((r) => {
      if (r.servicioId !== servicioId) return false;
      if (options?.excludeId && r.id === options.excludeId) return false;
      if (options?.beforeDate && r.fecha >= options.beforeDate) return false;
      return true;
    })
  );
  return list.length > 0 ? list[list.length - 1] : null;
}

/**
 * Valida un registro diario de horas de bombeo:
 * - La estación debe existir y pertenecer a Estaciones de Bombeo / Estaciones de Rebombeo.
 * - Fecha válida en formato YYYY-MM-DD y sin duplicado para (servicioId, fecha).
 * - Horas entre 0 y 24 (finitas).
 * - Observaciones máximo 500 caracteres.
 */
export function validateOperacionBombeo(params: {
  candidate: {
    id?: string;
    servicioId: string;
    fecha: string;
    horasBombeo: number;
    observaciones?: string;
  };
  services: readonly ServicioElectricoRecord[];
  existingRecords: readonly OperacionBombeoRecord[];
}): { valid: boolean; errors: Record<string, string> } {
  const { candidate, services, existingRecords } = params;
  const errors: Record<string, string> = {};

  const selectedService = services.find((s) => s.id === candidate.servicioId);
  if (!candidate.servicioId || !selectedService) {
    errors.servicioId =
      'Selecciona una estación válida registrada en Generales.';
  } else if (!isOperacionesBombeoActivity(selectedService.actividad)) {
    errors.servicioId =
      'Solo se permiten servicios asociados a Estaciones de Bombeo o Estaciones de Rebombeo.';
  }

  const trimmedFecha = (candidate.fecha ?? '').trim();
  if (!trimmedFecha) {
    errors.fecha = 'La fecha del registro es obligatoria.';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedFecha)) {
    errors.fecha = 'La fecha debe tener formato AAAA-MM-DD.';
  } else {
    const [y, m, d] = trimmedFecha.split('-').map(Number);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (
      parsed.getUTCFullYear() !== y ||
      parsed.getUTCMonth() + 1 !== m ||
      parsed.getUTCDate() !== d
    ) {
      errors.fecha = 'La fecha ingresada no es una fecha válida del calendario.';
    }
  }

  if (
    candidate.servicioId &&
    trimmedFecha &&
    !errors.fecha &&
    existingRecords.some(
      (r) =>
        r.id !== candidate.id &&
        r.servicioId === candidate.servicioId &&
        r.fecha === trimmedFecha
    )
  ) {
    errors.fecha =
      'Ya existe un registro de horas de bombeo para esta estación en esa fecha. Edita el registro existente si necesitas corregirlo.';
  }

  if (!Number.isFinite(candidate.horasBombeo)) {
    errors.horasBombeo = 'Ingresa el total de horas bombeadas (número entre 0 y 24).';
  } else if (candidate.horasBombeo < MIN_HORAS_BOMBEO_DIA) {
    errors.horasBombeo = 'Las horas diarias de bombeo no pueden ser negativas.';
  } else if (candidate.horasBombeo > MAX_HORAS_BOMBEO_DIA) {
    errors.horasBombeo = 'Las horas diarias de bombeo no pueden superar las 24 horas del día.';
  }

  if (candidate.observaciones && candidate.observaciones.length > 500) {
    errors.observaciones = 'Las observaciones no pueden exceder 500 caracteres.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Genera el listado de alertas informativas por estación mostrando la última fecha
 * y horas registradas (o null si aún no tiene registros).
 */
export function buildOperacionesStationAlerts(
  services: readonly ServicioElectricoRecord[],
  records: readonly OperacionBombeoRecord[]
): OperacionStationAlert[] {
  const allowedServices = filterOperacionesBombeoServices(services);
  const latestByService = new Map<string, OperacionBombeoRecord>();

  for (const r of records) {
    const prev = latestByService.get(r.servicioId);
    if (!prev || r.fecha > prev.fecha || (r.fecha === prev.fecha && (r.createdAt || '') > (prev.createdAt || ''))) {
      latestByService.set(r.servicioId, r);
    }
  }

  return allowedServices.map((service) => {
    const lastRecord = latestByService.get(service.id) ?? null;
    return {
      service,
      lastRecord,
      lastFecha: lastRecord?.fecha ?? null,
      lastHoras: lastRecord ? round2(lastRecord.horasBombeo) : null,
    };
  });
}

/**
 * Filtra registros de bombeo por estación, actividad, año y mes.
 */
export function filterOperacionesRecords(params: {
  records: readonly OperacionBombeoRecord[];
  services: readonly ServicioElectricoRecord[];
  servicioId?: string;
  actividadFilter?: string;
  yearFilter?: string;
  monthFilter?: string;
}): OperacionBombeoRecord[] {
  const {
    records,
    services,
    servicioId = 'todos',
    actividadFilter = 'todas',
    yearFilter = 'all',
    monthFilter = 'all',
  } = params;

  const allowedServiceById = new Map(
    filterOperacionesBombeoServices(services).map((s) => [s.id, s])
  );

  return records.filter((r) => {
    const svc = allowedServiceById.get(r.servicioId);
    if (!svc) return false;
    if (servicioId !== 'todos' && r.servicioId !== servicioId) return false;
    if (
      actividadFilter !== 'todas' &&
      getOperacionActividadLabel(svc.actividad) !== actividadFilter
    ) {
      return false;
    }
    if (yearFilter !== 'all' && !r.fecha.startsWith(yearFilter)) return false;
    if (
      yearFilter !== 'all' &&
      monthFilter !== 'all' &&
      r.fecha.slice(5, 7) !== monthFilter
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Calcula resúmenes estadísticos por estación y totales consolidados para el período.
 * Incluye estaciones con 0 registros dentro del período para detectar pendientes.
 */
export function buildOperacionesStationSummaries(params: {
  services: readonly ServicioElectricoRecord[];
  records: readonly OperacionBombeoRecord[];
  actividadFilter?: string;
  yearFilter?: string;
  monthFilter?: string;
}): {
  summaries: OperacionesStationSummary[];
  totals: OperacionesPeriodTotals;
} {
  const {
    services,
    records,
    actividadFilter = 'todas',
    yearFilter = 'all',
    monthFilter = 'all',
  } = params;

  const allowedServices = filterOperacionesBombeoServices(services).filter((svc) => {
    if (actividadFilter === 'todas') return true;
    return getOperacionActividadLabel(svc.actividad) === actividadFilter;
  });

  const recordsByService = new Map<string, OperacionBombeoRecord[]>();
  for (const r of records) {
    if (yearFilter !== 'all' && !r.fecha.startsWith(yearFilter)) continue;
    if (
      yearFilter !== 'all' &&
      monthFilter !== 'all' &&
      r.fecha.slice(5, 7) !== monthFilter
    ) {
      continue;
    }
    const bucket = recordsByService.get(r.servicioId);
    if (bucket) {
      bucket.push(r);
    } else {
      recordsByService.set(r.servicioId, [r]);
    }
  }

  let estacionesConRegistros = 0;
  let totalRegistros = 0;
  let totalHoras = 0;

  const summaries: OperacionesStationSummary[] = allowedServices.map((service) => {
    const ordered = sortOperacionesChronologically(
      recordsByService.get(service.id) ?? []
    );
    const count = ordered.length;

    if (count === 0) {
      return {
        service,
        actividadLabel: getOperacionActividadLabel(service.actividad),
        totalRegistros: 0,
        diasConBombeo: 0,
        diasEnCero: 0,
        totalHoras: 0,
        promedioHorasDia: 0,
        maxHorasDia: 0,
        minHorasDia: 0,
        porcentajeDisponibilidad24h: 0,
        ultimaFecha: null,
        ultimasHoras: null,
      };
    }

    estacionesConRegistros += 1;
    let sum = 0;
    let diasConBombeo = 0;
    let diasEnCero = 0;
    let maxH = -Infinity;
    let minH = Infinity;

    for (const r of ordered) {
      const h = round2(Math.max(0, Math.min(24, Number(r.horasBombeo) || 0)));
      sum += h;
      if (h > 0) diasConBombeo += 1;
      else diasEnCero += 1;
      if (h > maxH) maxH = h;
      if (h < minH) minH = h;
    }

    const stationTotalHoras = round2(sum);
    totalRegistros += count;
    totalHoras += stationTotalHoras;
    const last = ordered[ordered.length - 1];

    return {
      service,
      actividadLabel: getOperacionActividadLabel(service.actividad),
      totalRegistros: count,
      diasConBombeo,
      diasEnCero,
      totalHoras: stationTotalHoras,
      promedioHorasDia: round2(stationTotalHoras / count),
      maxHorasDia: round2(maxH),
      minHorasDia: round2(minH),
      porcentajeDisponibilidad24h: round2((stationTotalHoras / (count * 24)) * 100),
      ultimaFecha: last.fecha,
      ultimasHoras: round2(last.horasBombeo),
    };
  });

  const roundedTotalHoras = round2(totalHoras);
  const totals: OperacionesPeriodTotals = {
    estacionesTotal: allowedServices.length,
    estacionesConRegistros,
    estacionesSinRegistros: Math.max(0, allowedServices.length - estacionesConRegistros),
    totalRegistros,
    totalHoras: roundedTotalHoras,
    promedioHorasRegistro:
      totalRegistros > 0 ? round2(roundedTotalHoras / totalRegistros) : 0,
  };

  return { summaries, totals };
}

export const MAX_POTENCIA_KW = 100000;
export const MIN_EFICIENCIA_PCT = 0;
export const MAX_EFICIENCIA_PCT = 100;
export const MAX_EFICIENCIA_HISTORY_ENTRIES = 200;

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() + 1 === m &&
    parsed.getUTCDate() === d
  );
}

/**
 * Ordena entradas del histórico de eficiencia por fecha de vigencia y marca temporal.
 */
export function sortEficienciaHistoryChronologically(
  entries: readonly EficienciaMotorHistoryEntry[]
): EficienciaMotorHistoryEntry[] {
  return [...entries].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return (a.changedAt || '').localeCompare(b.changedAt || '');
  });
}

/**
 * Valida los datos técnicos de una bomba (potencia kW, eficiencia % y fecha de vigencia).
 */
export function validateOperacionEstacionConfig(input: {
  potenciaKw: number;
  eficienciaMotorPct: number;
  fechaEficiencia: string;
  motivo?: string;
  observaciones?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (!Number.isFinite(input.potenciaKw) || input.potenciaKw < 0) {
    errors.potenciaKw = 'La potencia debe ser un número mayor o igual a 0 kW.';
  } else if (input.potenciaKw > MAX_POTENCIA_KW) {
    errors.potenciaKw = `La potencia no puede superar ${MAX_POTENCIA_KW} kW.`;
  }

  if (
    !Number.isFinite(input.eficienciaMotorPct) ||
    input.eficienciaMotorPct < MIN_EFICIENCIA_PCT ||
    input.eficienciaMotorPct > MAX_EFICIENCIA_PCT
  ) {
    errors.eficienciaMotorPct = 'La eficiencia del motor debe estar entre 0 % y 100 %.';
  }

  const trimmedDate = (input.fechaEficiencia ?? '').trim();
  if (!trimmedDate) {
    errors.fechaEficiencia = 'Indica la fecha de vigencia de la eficiencia del motor.';
  } else if (!isValidIsoCalendarDate(trimmedDate)) {
    errors.fechaEficiencia = 'Ingresa una fecha válida en formato AAAA-MM-DD.';
  }

  if (input.motivo && input.motivo.length > 300) {
    errors.motivo = 'El motivo del cambio no puede exceder 300 caracteres.';
  }

  if (input.observaciones && input.observaciones.length > 500) {
    errors.observaciones = 'Las observaciones no pueden exceder 500 caracteres.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Construye la nueva configuración de una estación anexando un registro fechado
 * en `historialEficiencia` cuando cambia la eficiencia, la potencia o la fecha de vigencia
 * (o al guardar por primera vez). Conserva íntegro el histórico previo.
 */
export function buildUpdatedEstacionConfigRecord(params: {
  servicioId: string;
  existing: OperacionEstacionConfigRecord | null | undefined;
  potenciaKw: number;
  eficienciaMotorPct: number;
  fechaEficiencia: string;
  motivo?: string;
  observaciones?: string;
  actorName: string;
  nowIso?: string;
}): {
  record: OperacionEstacionConfigRecord;
  historyEntryAdded: boolean;
  changed: boolean;
} {
  const {
    servicioId,
    existing,
    potenciaKw,
    eficienciaMotorPct,
    fechaEficiencia,
    motivo = '',
    observaciones,
    actorName,
    nowIso = new Date().toISOString(),
  } = params;

  const cleanPotencia = round2(Math.max(0, Math.min(MAX_POTENCIA_KW, potenciaKw)));
  const cleanEficiencia = round2(
    Math.max(MIN_EFICIENCIA_PCT, Math.min(MAX_EFICIENCIA_PCT, eficienciaMotorPct))
  );
  const cleanFecha = fechaEficiencia.trim();
  const cleanMotivo = motivo.trim().slice(0, 300);
  const cleanObs = (observaciones ?? existing?.observaciones ?? '').trim().slice(0, 500);
  const cleanActor = actorName.trim() || 'Usuario EAAAM';

  const priorHistory = Array.isArray(existing?.historialEficiencia)
    ? existing.historialEficiencia
    : [];

  const isFirst = !existing;
  const potenciaChanged = isFirst || round2(existing.potenciaKw) !== cleanPotencia;
  const eficienciaChanged =
    isFirst || round2(existing.eficienciaMotorPct) !== cleanEficiencia;
  const fechaChanged = isFirst || existing.fechaEficiencia !== cleanFecha;
  const obsChanged = isFirst || (existing.observaciones ?? '') !== cleanObs;

  const historyEntryAdded = isFirst || eficienciaChanged || potenciaChanged || fechaChanged;
  const changed = historyEntryAdded || obsChanged;

  let nextHistory = [...priorHistory];
  if (historyEntryAdded) {
    const entry: EficienciaMotorHistoryEntry = {
      id: `efh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fecha: cleanFecha,
      eficienciaAnteriorPct: existing ? round2(existing.eficienciaMotorPct) : null,
      eficienciaNuevaPct: cleanEficiencia,
      potenciaKwAnterior: existing ? round2(existing.potenciaKw) : null,
      potenciaKwNueva: cleanPotencia,
      motivo:
        cleanMotivo ||
        (isFirst ? 'Configuración inicial de bomba y eficiencia' : 'Actualización técnica'),
      changedAt: nowIso,
      changedBy: cleanActor,
    };
    nextHistory = sortEficienciaHistoryChronologically([...priorHistory, entry]);
    if (nextHistory.length > MAX_EFICIENCIA_HISTORY_ENTRIES) {
      nextHistory = nextHistory.slice(nextHistory.length - MAX_EFICIENCIA_HISTORY_ENTRIES);
    }
  }

  // El valor vigente siempre corresponde a la entrada con fecha más reciente si existe histórico
  const latestEntry = nextHistory.length > 0 ? nextHistory[nextHistory.length - 1] : null;
  const effectiveFecha =
    latestEntry && cleanFecha < latestEntry.fecha
      ? latestEntry.fecha
      : cleanFecha;
  const effectiveEficiencia =
    latestEntry && cleanFecha < latestEntry.fecha
      ? latestEntry.eficienciaNuevaPct
      : cleanEficiencia;

  const record: OperacionEstacionConfigRecord = {
    id: servicioId,
    servicioId,
    potenciaKw: cleanPotencia,
    eficienciaMotorPct: effectiveEficiencia,
    fechaEficiencia: effectiveFecha,
    historialEficiencia: nextHistory,
    observaciones: cleanObs,
    createdAt: existing?.createdAt || nowIso,
    createdBy: existing?.createdBy || cleanActor,
    updatedAt: nowIso,
    updatedBy: cleanActor,
  };

  return { record, historyEntryAdded, changed };
}

/**
 * Resuelve la eficiencia (%) y potencia (kW) vigentes en una fecha específica (AAAA-MM-DD)
 * a partir del histórico fechado de la estación. Útil para cálculos históricos de energía.
 */
export function getEficienciaVigenteEnFecha(
  config: OperacionEstacionConfigRecord | null | undefined,
  fechaIso: string
): {
  potenciaKw: number;
  eficienciaMotorPct: number;
  fechaVigencia: string | null;
} | null {
  if (!config) return null;
  const ordered = sortEficienciaHistoryChronologically(config.historialEficiencia ?? []);
  if (ordered.length === 0) {
    return {
      potenciaKw: round2(config.potenciaKw),
      eficienciaMotorPct: round2(config.eficienciaMotorPct),
      fechaVigencia: config.fechaEficiencia || null,
    };
  }
  const eligible = ordered.filter((entry) => entry.fecha <= fechaIso);
  if (eligible.length > 0) {
    const match = eligible[eligible.length - 1];
    return {
      potenciaKw: round2(match.potenciaKwNueva),
      eficienciaMotorPct: round2(match.eficienciaNuevaPct),
      fechaVigencia: match.fecha,
    };
  }
  return {
    potenciaKw: round2(config.potenciaKw),
    eficienciaMotorPct: round2(config.eficienciaMotorPct),
    fechaVigencia: config.fechaEficiencia || ordered[0].fecha,
  };
}

