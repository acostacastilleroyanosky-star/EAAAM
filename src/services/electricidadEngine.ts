import type {
  AutolecturaRecord,
  BitacoraIntegrityReport,
  BitacoraPlanEntry,
  BitacoraResetMode,
  BitacoraRow,
  BitacoraSummary,
  ComputedAutolectura,
  ElectricidadPlanReconciliation,
  ElectricidadPlanServicioRecord,
} from '../types/electricidad';
import {
  getServicioEstadoMetro,
  isAutoMaintainedMetro,
  type ServicioElectricoRecord,
} from '../types/generales';
import { formatNumber } from '../utils/numberFormat';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sortReadingsChronologically(
  readings: AutolecturaRecord[]
): AutolecturaRecord[] {
  return [...readings].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return '';
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function countDaysInclusive(startDate: string, endDate: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate.trim());
  if (!m1 || !m2) return 0;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  if (t2 < t1) return 0;
  return Math.floor((t2 - t1) / 86_400_000) + 1;
}

export function getNextExpectedReadingDate(
  readings: AutolecturaRecord[],
  servicioId: string
): {
  hasPriorReadings: boolean;
  lastReading: AutolecturaRecord | null;
  nextDate: string | null;
} {
  if (!servicioId) {
    return { hasPriorReadings: false, lastReading: null, nextDate: null };
  }
  const ordered = sortReadingsChronologically(
    readings.filter((r) => r.servicioId === servicioId)
  );
  if (ordered.length === 0) {
    return { hasPriorReadings: false, lastReading: null, nextDate: null };
  }
  const lastReading = ordered[ordered.length - 1];
  const nextDate = addDaysToIsoDate(lastReading.fecha, 1) || lastReading.fecha;
  return {
    hasPriorReadings: true,
    lastReading,
    nextDate,
  };
}

/**
 * Calcula variaciones entre lecturas acumuladas consecutivas de un servicio.
 * No altera registros históricos ni asume fórmulas de facturación eléctrica.
 */
export function computeServiceReadingChain(
  readings: AutolecturaRecord[],
  servicioId: string
): ComputedAutolectura[] {
  const ordered = sortReadingsChronologically(
    readings.filter((r) => r.servicioId === servicioId)
  );

  return ordered.map((current, index) => {
    if (index === 0) {
      return {
        ...current,
        variation: {
          hasPrevious: false,
          previousFecha: null,
          deltaPico: null,
          deltaDia: null,
          deltaMadrugada: null,
          deltaReactivo: null,
          deltaActivaTotal: null,
          hasNegativeDelta: false,
        },
      };
    }

    const prev = ordered[index - 1];
    if (current.cambioMetro) {
      return {
        ...current,
        variation: {
          hasPrevious: true,
          previousFecha: prev.fecha,
          deltaPico: null,
          deltaDia: null,
          deltaMadrugada: null,
          deltaReactivo: null,
          deltaActivaTotal: null,
          hasNegativeDelta: false,
          isMeterReplacement: true,
        },
      };
    }

    const deltaPico = round2(current.lecturaPico - prev.lecturaPico);
    const deltaDia = round2(current.lecturaDia - prev.lecturaDia);
    const deltaMadrugada = round2(current.lecturaMadrugada - prev.lecturaMadrugada);
    const deltaReactivo = round2(current.lecturaReactivo - prev.lecturaReactivo);
    const hasNegativeDelta =
      deltaPico < 0 || deltaDia < 0 || deltaMadrugada < 0 || deltaReactivo < 0;

    return {
      ...current,
      variation: {
        hasPrevious: true,
        previousFecha: prev.fecha,
        deltaPico,
        deltaDia,
        deltaMadrugada,
        deltaReactivo,
        deltaActivaTotal: hasNegativeDelta
          ? null
          : round2(deltaPico + deltaDia + deltaMadrugada),
        hasNegativeDelta,
        isMeterReplacement: false,
      },
    };
  });
}

export function computeAllReadingsWithVariations(
  services: ServicioElectricoRecord[],
  readings: AutolecturaRecord[]
): Map<string, ComputedAutolectura> {
  const map = new Map<string, ComputedAutolectura>();
  for (const service of services) {
    const chain = computeServiceReadingChain(readings, service.id);
    for (const item of chain) {
      map.set(item.id, item);
    }
  }
  return map;
}

export function validateAutolectura(params: {
  candidate: {
    id?: string;
    servicioId: string;
    fecha: string;
    lecturaPico: number;
    lecturaDia: number;
    lecturaMadrugada: number;
    lecturaReactivo: number;
    cambioMetro?: boolean;
  };
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
  allowNonMonotonic?: boolean;
}): { valid: boolean; errors: Record<string, string> } {
  const { candidate, services, existingReadings } = params;
  const errors: Record<string, string> = {};

  const selectedService = services.find((s) => s.id === candidate.servicioId);
  const estadoMetro = selectedService ? getServicioEstadoMetro(selectedService) : 'operativo';
  if (!candidate.servicioId || !selectedService) {
    errors.servicioId = 'Selecciona un servicio eléctrico válido registrado en Generales.';
  } else if (!candidate.id && (estadoMetro === 'defectuoso' || estadoMetro === 'sin_servicio')) {
    errors.servicioId =
      estadoMetro === 'defectuoso'
        ? 'Este servicio tiene el metro configurado como defectuoso: el sistema mantiene la última lectura diaria automáticamente.'
        : 'Este servicio figura sin servicio: el sistema mantiene la última lectura diaria automáticamente.';
  }

  if (!candidate.fecha) {
    errors.fecha = 'La fecha de autolectura es obligatoria.';
  }

  if (
    candidate.servicioId &&
    candidate.fecha &&
    existingReadings.some(
      (r) =>
        r.id !== candidate.id &&
        r.servicioId === candidate.servicioId &&
        r.fecha === candidate.fecha
    )
  ) {
    errors.fecha =
      'Ya existe una autolectura registrada para este servicio en esa fecha. Edita el registro existente si necesitas corregirlo.';
  }

  if (Number.isNaN(candidate.lecturaPico) || candidate.lecturaPico < 0) {
    errors.lecturaPico = 'La lectura de pico debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaDia) || candidate.lecturaDia < 0) {
    errors.lecturaDia = 'La lectura de día debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaMadrugada) || candidate.lecturaMadrugada < 0) {
    errors.lecturaMadrugada = 'La lectura de madrugada debe ser un número mayor o igual a 0.';
  }
  if (Number.isNaN(candidate.lecturaReactivo) || candidate.lecturaReactivo < 0) {
    errors.lecturaReactivo = 'La lectura de reactivo debe ser un número mayor o igual a 0.';
  }

  const allowNonMonotonic = Boolean(
    params.allowNonMonotonic ||
      candidate.cambioMetro ||
      selectedService?.permitirAjusteManualPendiente
  );

  if (candidate.servicioId && candidate.fecha && !allowNonMonotonic) {
    const previousList = sortReadingsChronologically(
      existingReadings.filter(
        (r) =>
          r.servicioId === candidate.servicioId &&
          r.id !== candidate.id &&
          r.fecha < candidate.fecha
      )
    );
    const previousReading =
      previousList.length > 0 ? previousList[previousList.length - 1] : null;

    if (previousReading) {
      const checks: Array<{
        key: 'lecturaPico' | 'lecturaDia' | 'lecturaMadrugada' | 'lecturaReactivo';
        label: string;
        current: number;
        previous: number;
      }> = [
        {
          key: 'lecturaPico',
          label: 'Pico',
          current: candidate.lecturaPico,
          previous: previousReading.lecturaPico,
        },
        {
          key: 'lecturaDia',
          label: 'Día',
          current: candidate.lecturaDia,
          previous: previousReading.lecturaDia,
        },
        {
          key: 'lecturaMadrugada',
          label: 'Madrugada',
          current: candidate.lecturaMadrugada,
          previous: previousReading.lecturaMadrugada,
        },
        {
          key: 'lecturaReactivo',
          label: 'Reactivo',
          current: candidate.lecturaReactivo,
          previous: previousReading.lecturaReactivo,
        },
      ];

      const lowerLabels: string[] = [];
      for (const item of checks) {
        if (!errors[item.key] && round2(item.current) < round2(item.previous)) {
          errors[item.key] = `No puede ser menor que la lectura anterior (${formatNumber(item.previous)}).`;
          lowerLabels.push(item.label);
        }
      }

      if (lowerLabels.length > 0) {
        errors.previousComparison = `Debe revisar las autolecturas (${lowerLabels.join(', ')}): hay al menos un valor menor que la lectura anterior (${previousReading.fecha}). El error puede estar en las lecturas que está digitando hoy mismo o en la propia lectura anterior, por lo que tendría que entrar a editarla si se tecleó mal.`;
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function compareTwoReadings(
  base: AutolecturaRecord,
  target: AutolecturaRecord
) {
  const diffPico = round2(target.lecturaPico - base.lecturaPico);
  const diffDia = round2(target.lecturaDia - base.lecturaDia);
  const diffMadrugada = round2(target.lecturaMadrugada - base.lecturaMadrugada);
  const diffReactivo = round2(target.lecturaReactivo - base.lecturaReactivo);
  const hasNegative =
    diffPico < 0 || diffDia < 0 || diffMadrugada < 0 || diffReactivo < 0;

  return {
    diffPico,
    diffDia,
    diffMadrugada,
    diffReactivo,
    diffActivaTotal: hasNegative ? null : round2(diffPico + diffDia + diffMadrugada),
    hasNegative,
  };
}

function diffCalendarDays(startDate: string, endDate: string): number | null {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return null;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

/**
 * Construye la tabla Bitácora de 24 columnas para un único servicio eléctrico
 * directamente desde las autolecturas existentes:
 * - Consumo diario de la fecha D = Lectura del día siguiente - Lectura de la fecha D.
 * - Acumulados reiniciados por mes calendario ('monthly') o año ('annual') sobre la serie completa
 *   antes de aplicar el filtro visual de período.
 * - Pérdidas de Transformación y FP permanecen siempre vacías (null).
 */
export function buildServiceBitacora(params: {
  readings: AutolecturaRecord[];
  servicioId: string;
  planByDate?: Map<string, BitacoraPlanEntry>;
  resetMode?: BitacoraResetMode;
  yearFilter?: string;
  monthFilter?: string;
  dateFrom?: string;
  dateTo?: string;
  dateSearch?: string;
}): {
  rows: BitacoraRow[];
  summary: BitacoraSummary;
  integrity: BitacoraIntegrityReport;
} {
  const {
    readings,
    servicioId,
    planByDate,
    resetMode = 'monthly',
    yearFilter = 'all',
    monthFilter = 'all',
    dateFrom = '',
    dateTo = '',
    dateSearch = '',
  } = params;

  const emptySummary: BitacoraSummary = {
    totalRows: 0,
    closedDays: 0,
    pendingDays: 0,
    negativeDays: 0,
    totalConsumoPico: 0,
    totalConsumoDia: 0,
    totalConsumoMadrugada: 0,
    totalConsumoActivo: 0,
    totalConsumoReactivo: 0,
    totalPlanPico: null,
    totalPlanTotal: null,
    diffDiarioPico: null,
    diffDiarioTotal: null,
    cumplimientoPicoPct: null,
    cumplimientoTotalPct: null,
    lastAcumPlanPico: null,
    lastAcumRealPico: null,
    lastAcumDiffPico: null,
    lastAcumPlanTotal: null,
    lastAcumRealTotal: null,
    lastAcumDiffTotal: null,
  };

  const emptyIntegrity: BitacoraIntegrityReport = {
    singleServiceOnlyOk: true,
    accumulationConsistencyOk: true,
    consumptionEquationOk: true,
    duplicateDates: [],
    missingCalendarGaps: [],
    negativeReadingEvents: [],
    pendingNextReadingDates: [],
    incompleteReadingDates: [],
    hasAnyPlan: false,
    missingPlanRowsCount: 0,
    pendingLossesRowsCount: 0,
    pendingFpRowsCount: 0,
  };

  if (!servicioId) {
    return {
      rows: [],
      summary: emptySummary,
      integrity: emptyIntegrity,
    };
  }

  const ordered = sortReadingsChronologically(
    readings.filter((r) => r.servicioId === servicioId)
  );

  let currentBucket = '';
  let runningAcumRealPico = 0;
  let runningAcumRealTotal = 0;
  let runningAcumPlanPico = 0;
  let runningAcumPlanTotal = 0;

  // Auditoría de consistencia matemática por bucket en la serie completa
  const bucketDailyRealPicoSum = new Map<string, number>();
  const bucketDailyRealTotalSum = new Map<string, number>();
  const bucketLastAcumPico = new Map<string, number>();
  const bucketLastAcumTotal = new Map<string, number>();

  const fullRows: BitacoraRow[] = ordered.map((current, index) => {
    const bucket =
      resetMode === 'annual' ? current.fecha.slice(0, 4) : current.fecha.slice(0, 7);
    if (bucket !== currentBucket) {
      currentBucket = bucket;
      runningAcumRealPico = 0;
      runningAcumRealTotal = 0;
      runningAcumPlanPico = 0;
      runningAcumPlanTotal = 0;
    }

    const next = ordered[index + 1] ?? null;
    const isMeterReplacementToNext = Boolean(next?.cambioMetro);
    const consumoPico =
      next && !isMeterReplacementToNext ? round2(next.lecturaPico - current.lecturaPico) : null;
    const consumoDia =
      next && !isMeterReplacementToNext ? round2(next.lecturaDia - current.lecturaDia) : null;
    const consumoMadrugada =
      next && !isMeterReplacementToNext
        ? round2(next.lecturaMadrugada - current.lecturaMadrugada)
        : null;
    const consumoReactivo =
      next && !isMeterReplacementToNext
        ? round2(next.lecturaReactivo - current.lecturaReactivo)
        : null;

    const hasNegativeConsumption =
      next !== null &&
      !isMeterReplacementToNext &&
      ((consumoPico ?? 0) < 0 ||
        (consumoDia ?? 0) < 0 ||
        (consumoMadrugada ?? 0) < 0 ||
        (consumoReactivo ?? 0) < 0);

    const consumoTotal =
      next !== null && !isMeterReplacementToNext && !hasNegativeConsumption
        ? round2((consumoPico ?? 0) + (consumoDia ?? 0) + (consumoMadrugada ?? 0))
        : null;

    const planEntry = planByDate?.get(current.fecha);
    const rawDiarioPlanPico =
      planEntry?.planPico !== null && planEntry?.planPico !== undefined
        ? planEntry.planPico
        : null;
    const diarioPlanPico = rawDiarioPlanPico !== null ? round2(rawDiarioPlanPico) : null;
    const diarioRealPico = !hasNegativeConsumption ? consumoPico : null;
    const diarioDiffPico =
      diarioPlanPico !== null && diarioRealPico !== null
        ? round2(diarioPlanPico - diarioRealPico)
        : null;

    const rawDiarioPlanTotal =
      planEntry?.planTotal !== null && planEntry?.planTotal !== undefined
        ? planEntry.planTotal
        : null;
    const diarioPlanTotal = rawDiarioPlanTotal !== null ? round2(rawDiarioPlanTotal) : null;
    const diarioRealTotal = !hasNegativeConsumption ? consumoTotal : null;
    const diarioDiffTotal =
      diarioPlanTotal !== null && diarioRealTotal !== null
        ? round2(diarioPlanTotal - diarioRealTotal)
        : null;

    let acumRealPico: number | null = null;
    if (diarioRealPico !== null) {
      runningAcumRealPico = round2(runningAcumRealPico + diarioRealPico);
      acumRealPico = runningAcumRealPico;
      bucketDailyRealPicoSum.set(
        bucket,
        round2((bucketDailyRealPicoSum.get(bucket) ?? 0) + diarioRealPico)
      );
      bucketLastAcumPico.set(bucket, acumRealPico);
    }

    let acumPlanPico: number | null = null;
    if (rawDiarioPlanPico !== null) {
      runningAcumPlanPico += rawDiarioPlanPico;
      acumPlanPico = round2(runningAcumPlanPico);
    }

    const acumDiffPico =
      acumPlanPico !== null && acumRealPico !== null
        ? round2(acumPlanPico - acumRealPico)
        : null;

    let acumRealTotal: number | null = null;
    if (diarioRealTotal !== null) {
      runningAcumRealTotal = round2(runningAcumRealTotal + diarioRealTotal);
      acumRealTotal = runningAcumRealTotal;
      bucketDailyRealTotalSum.set(
        bucket,
        round2((bucketDailyRealTotalSum.get(bucket) ?? 0) + diarioRealTotal)
      );
      bucketLastAcumTotal.set(bucket, acumRealTotal);
    }

    let acumPlanTotal: number | null = null;
    if (rawDiarioPlanTotal !== null) {
      runningAcumPlanTotal += rawDiarioPlanTotal;
      acumPlanTotal = round2(runningAcumPlanTotal);
    }

    const acumDiffTotal =
      acumPlanTotal !== null && acumRealTotal !== null
        ? round2(acumPlanTotal - acumRealTotal)
        : null;

    return {
      readingId: current.id,
      servicioId: current.servicioId,
      fecha: current.fecha,
      lecturaPico: current.lecturaPico,
      lecturaDia: current.lecturaDia,
      lecturaMadrugada: current.lecturaMadrugada,
      lecturaReactivo: current.lecturaReactivo,
      ...(current.autoGenerada ? { autoGenerada: true } : {}),
      ...(current.estadoMetroOrigen ? { estadoMetroOrigen: current.estadoMetroOrigen } : {}),
      ...(current.cambioMetro ? { cambioMetro: true } : {}),
      ...(isMeterReplacementToNext ? { isMeterReplacementToNext: true } : {}),
      nextReadingFecha: next ? next.fecha : null,
      dayGap: next ? diffCalendarDays(current.fecha, next.fecha) : null,
      hasNegativeConsumption,
      consumoPico,
      consumoDia,
      consumoMadrugada,
      consumoTotal,
      consumoReactivo,
      perdidasTransformacion: null,
      diarioPlanPico,
      diarioRealPico,
      diarioDiffPico,
      diarioPlanTotal,
      diarioRealTotal,
      diarioDiffTotal,
      acumPlanPico,
      acumRealPico,
      acumDiffPico,
      acumPlanTotal,
      acumRealTotal,
      acumDiffTotal,
      fp: null,
    };
  });

  const normalizedSearch = dateSearch.trim();
  const rows = fullRows.filter((row) => {
    if (yearFilter !== 'all' && !row.fecha.startsWith(yearFilter)) return false;
    if (
      yearFilter !== 'all' &&
      monthFilter !== 'all' &&
      row.fecha.slice(5, 7) !== monthFilter
    ) {
      return false;
    }
    if (dateFrom && row.fecha < dateFrom) return false;
    if (dateTo && row.fecha > dateTo) return false;
    if (normalizedSearch && !row.fecha.includes(normalizedSearch)) return false;
    return true;
  });

  // Resumen del período filtrado
  let closedDays = 0;
  let pendingDays = 0;
  let negativeDays = 0;
  let totalConsumoPico = 0;
  let totalConsumoDia = 0;
  let totalConsumoMadrugada = 0;
  let totalConsumoActivo = 0;
  let totalConsumoReactivo = 0;
  let sumPlanPico = 0;
  let sumPlanTotal = 0;
  let hasPlanPico = false;
  let hasPlanTotal = false;
  let lastAcumPlanPico: number | null = null;
  let lastAcumRealPico: number | null = null;
  let lastAcumDiffPico: number | null = null;
  let lastAcumPlanTotal: number | null = null;
  let lastAcumRealTotal: number | null = null;
  let lastAcumDiffTotal: number | null = null;

  // Auditoría de integridad sobre las filas visibles
  const dateCounts = new Map<string, number>();
  const missingCalendarGaps: BitacoraIntegrityReport['missingCalendarGaps'] = [];
  const negativeReadingEvents: BitacoraIntegrityReport['negativeReadingEvents'] = [];
  const pendingNextReadingDates: string[] = [];
  const incompleteReadingDates: string[] = [];
  let missingPlanRowsCount = 0;
  let consumptionEquationOk = true;
  let singleServiceOnlyOk = true;

  for (const row of rows) {
    if (row.servicioId !== servicioId) {
      singleServiceOnlyOk = false;
    }

    dateCounts.set(row.fecha, (dateCounts.get(row.fecha) ?? 0) + 1);

    if (
      !Number.isFinite(row.lecturaPico) ||
      !Number.isFinite(row.lecturaDia) ||
      !Number.isFinite(row.lecturaMadrugada) ||
      !Number.isFinite(row.lecturaReactivo) ||
      row.lecturaPico < 0 ||
      row.lecturaDia < 0 ||
      row.lecturaMadrugada < 0 ||
      row.lecturaReactivo < 0
    ) {
      incompleteReadingDates.push(row.fecha);
    }

    if (row.diarioPlanPico === null || row.diarioPlanTotal === null) {
      missingPlanRowsCount++;
    }
    const rawPlanEntry = planByDate?.get(row.fecha);
    const rawPlanPicoVal =
      rawPlanEntry?.planPico !== null && rawPlanEntry?.planPico !== undefined
        ? rawPlanEntry.planPico
        : row.diarioPlanPico;
    const rawPlanTotalVal =
      rawPlanEntry?.planTotal !== null && rawPlanEntry?.planTotal !== undefined
        ? rawPlanEntry.planTotal
        : row.diarioPlanTotal;
    if (rawPlanPicoVal !== null && row.nextReadingFecha !== null && !row.hasNegativeConsumption) {
      hasPlanPico = true;
      sumPlanPico += rawPlanPicoVal;
    }
    if (rawPlanTotalVal !== null && row.nextReadingFecha !== null && !row.hasNegativeConsumption) {
      hasPlanTotal = true;
      sumPlanTotal += rawPlanTotalVal;
    }

    if (row.dayGap !== null && row.dayGap > 1 && row.nextReadingFecha) {
      missingCalendarGaps.push({
        fromFecha: row.fecha,
        toFecha: row.nextReadingFecha,
        missingDays: row.dayGap - 1,
      });
    }

    if (row.nextReadingFecha === null || row.isMeterReplacementToNext) {
      if (row.nextReadingFecha === null) {
        pendingDays++;
        pendingNextReadingDates.push(row.fecha);
      }
      continue;
    }

    if (row.hasNegativeConsumption) {
      negativeDays++;
      const registers: string[] = [];
      if ((row.consumoPico ?? 0) < 0) registers.push('Pico');
      if ((row.consumoDia ?? 0) < 0) registers.push('Día');
      if ((row.consumoMadrugada ?? 0) < 0) registers.push('Madrugada');
      if ((row.consumoReactivo ?? 0) < 0) registers.push('Reactivo');
      negativeReadingEvents.push({
        fecha: row.fecha,
        nextFecha: row.nextReadingFecha,
        registers,
      });
      continue;
    }

    const expectedTotal = round2(
      (row.consumoPico ?? 0) + (row.consumoDia ?? 0) + (row.consumoMadrugada ?? 0)
    );
    if (row.consumoTotal === null || Math.abs(row.consumoTotal - expectedTotal) > 0.01) {
      consumptionEquationOk = false;
    }

    closedDays++;
    totalConsumoPico = round2(totalConsumoPico + (row.consumoPico ?? 0));
    totalConsumoDia = round2(totalConsumoDia + (row.consumoDia ?? 0));
    totalConsumoMadrugada = round2(totalConsumoMadrugada + (row.consumoMadrugada ?? 0));
    totalConsumoActivo = round2(totalConsumoActivo + (row.consumoTotal ?? 0));
    totalConsumoReactivo = round2(totalConsumoReactivo + (row.consumoReactivo ?? 0));

    if (row.acumPlanPico !== null) lastAcumPlanPico = row.acumPlanPico;
    if (row.acumRealPico !== null) lastAcumRealPico = row.acumRealPico;
    if (row.acumDiffPico !== null) lastAcumDiffPico = row.acumDiffPico;
    if (row.acumPlanTotal !== null) lastAcumPlanTotal = row.acumPlanTotal;
    if (row.acumRealTotal !== null) lastAcumRealTotal = row.acumRealTotal;
    if (row.acumDiffTotal !== null) lastAcumDiffTotal = row.acumDiffTotal;
  }

  let accumulationConsistencyOk = true;
  for (const [bucket, sumPico] of bucketDailyRealPicoSum.entries()) {
    const lastPico = bucketLastAcumPico.get(bucket) ?? 0;
    if (Math.abs(sumPico - lastPico) > 0.01) {
      accumulationConsistencyOk = false;
    }
  }
  for (const [bucket, sumTotal] of bucketDailyRealTotalSum.entries()) {
    const lastTotal = bucketLastAcumTotal.get(bucket) ?? 0;
    if (Math.abs(sumTotal - lastTotal) > 0.01) {
      accumulationConsistencyOk = false;
    }
  }

  const duplicateDates = Array.from(dateCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([fecha]) => fecha);

  const totalPlanPico = hasPlanPico ? round2(sumPlanPico) : null;
  const totalPlanTotal = hasPlanTotal ? round2(sumPlanTotal) : null;
  const diffDiarioPico =
    totalPlanPico !== null ? round2(totalPlanPico - totalConsumoPico) : null;
  const diffDiarioTotal =
    totalPlanTotal !== null ? round2(totalPlanTotal - totalConsumoActivo) : null;
  const cumplimientoPicoPct =
    totalPlanPico !== null && totalPlanPico > 0
      ? round2((totalConsumoPico / totalPlanPico) * 100)
      : null;
  const cumplimientoTotalPct =
    totalPlanTotal !== null && totalPlanTotal > 0
      ? round2((totalConsumoActivo / totalPlanTotal) * 100)
      : null;

  return {
    rows,
    summary: {
      totalRows: rows.length,
      closedDays,
      pendingDays,
      negativeDays,
      totalConsumoPico,
      totalConsumoDia,
      totalConsumoMadrugada,
      totalConsumoActivo,
      totalConsumoReactivo,
      totalPlanPico,
      totalPlanTotal,
      diffDiarioPico,
      diffDiarioTotal,
      cumplimientoPicoPct,
      cumplimientoTotalPct,
      lastAcumPlanPico,
      lastAcumRealPico,
      lastAcumDiffPico,
      lastAcumPlanTotal,
      lastAcumRealTotal,
      lastAcumDiffTotal,
    },
    integrity: {
      singleServiceOnlyOk,
      accumulationConsistencyOk,
      consumptionEquationOk,
      duplicateDates,
      missingCalendarGaps,
      negativeReadingEvents,
      pendingNextReadingDates,
      incompleteReadingDates,
      hasAnyPlan: hasPlanPico || hasPlanTotal,
      missingPlanRowsCount,
      pendingLossesRowsCount: rows.length,
      pendingFpRowsCount: rows.length,
    },
  };
}

export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return 0;
  }
  return new Date(Math.trunc(year), Math.trunc(month), 0).getDate();
}

export function computeElectricidadPlanReconciliation(
  planMensualAsignado: number,
  allocations: Array<{ planDia: number; planPico: number }>
): ElectricidadPlanReconciliation {
  const asignado = round2(Math.max(0, Number(planMensualAsignado) || 0));
  let sumaPlanDia = 0;
  let sumaPlanPico = 0;
  let sumaPlanTotal = 0;
  let serviciosConPlan = 0;

  for (const item of allocations) {
    const dia = round2(Math.max(0, Number(item.planDia) || 0));
    const pico = round2(Math.max(0, Number(item.planPico) || 0));
    const total = round2(dia + pico);
    sumaPlanDia = round2(sumaPlanDia + dia);
    sumaPlanPico = round2(sumaPlanPico + pico);
    sumaPlanTotal = round2(sumaPlanTotal + total);
    if (dia > 0 || pico > 0) {
      serviciosConPlan++;
    }
  }

  const diferencia = round2(asignado - sumaPlanTotal);
  return {
    planMensualAsignado: asignado,
    sumaPlanDia,
    sumaPlanPico,
    sumaPlanTotal,
    diferencia,
    isBalanced: Math.abs(diferencia) <= 0.01,
    serviciosConPlan,
  };
}

export function buildServiceMonthlyPlanByDateMap(params: {
  servicioId: string;
  servicePlans: ElectricidadPlanServicioRecord[];
}): Map<string, BitacoraPlanEntry> {
  const map = new Map<string, BitacoraPlanEntry>();
  const { servicioId, servicePlans } = params;
  if (!servicioId) return map;

  for (const sp of servicePlans) {
    if (sp.servicioId !== servicioId) continue;
    const days = getDaysInMonth(sp.year, sp.month);
    if (days <= 0) continue;

    const cleanDia = Math.max(0, Number(sp.planDia) || 0);
    const cleanPico = Math.max(0, Number(sp.planPico) || 0);
    const cleanTotal = round2(cleanDia + cleanPico);
    const dailyPico = cleanPico / days;
    const dailyTotal = cleanTotal / days;

    const ymPrefix = `${Math.trunc(sp.year)}-${String(Math.trunc(sp.month)).padStart(2, '0')}`;
    for (let day = 1; day <= days; day++) {
      const dateStr = `${ymPrefix}-${String(day).padStart(2, '0')}`;
      map.set(dateStr, {
        planPico: dailyPico,
        planTotal: dailyTotal,
      });
    }
  }

  return map;
}

/**
 * Genera las lecturas diarias faltantes hasta targetEndDate (por defecto hoy)
 * repitiendo la última lectura registrada para servicios en estado
 * 'defectuoso' o 'sin_servicio'.
 */
export function buildMissingAutoMaintainedReadings(params: {
  services: ServicioElectricoRecord[];
  existingReadings: AutolecturaRecord[];
  targetEndDate?: string;
  actorName?: string;
}): AutolecturaRecord[] {
  const targetEndDate = params.targetEndDate || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetEndDate)) return [];

  const actor = (params.actorName ?? '').trim() || 'Sistema EAAAM (Automático)';
  const nowIso = new Date().toISOString();
  const generated: AutolecturaRecord[] = [];

  for (const service of params.services) {
    if (!isAutoMaintainedMetro(service)) continue;
    const estado = getServicioEstadoMetro(service);

    const serviceReadings = sortReadingsChronologically(
      params.existingReadings.filter((r) => r.servicioId === service.id)
    );
    if (serviceReadings.length === 0) continue;

    const lastReading = serviceReadings[serviceReadings.length - 1];
    if (!lastReading.fecha || lastReading.fecha >= targetEndDate) continue;

    const existingDates = new Set(serviceReadings.map((r) => r.fecha));
    let cursor = addDaysToIsoDate(lastReading.fecha, 1);
    let safetySteps = 0;

    while (cursor && cursor <= targetEndDate && safetySteps < 1500) {
      if (!existingDates.has(cursor)) {
        generated.push({
          id: `alec-${service.id}-${cursor}`,
          servicioId: service.id,
          fecha: cursor,
          createdAt: nowIso,
          lecturaPico: round2(lastReading.lecturaPico),
          lecturaDia: round2(lastReading.lecturaDia),
          lecturaMadrugada: round2(lastReading.lecturaMadrugada),
          lecturaReactivo: round2(lastReading.lecturaReactivo),
          observaciones:
            estado === 'defectuoso'
              ? 'Lectura automática diaria (Metro defectuoso)'
              : 'Lectura automática diaria (Sin servicio)',
          autoGenerada: true,
          estadoMetroOrigen: estado,
          ...(service.numeroMetroActivo ? { numeroMetro: service.numeroMetroActivo } : {}),
          createdBy: actor,
          updatedAt: nowIso,
          updatedBy: actor,
        });
        existingDates.add(cursor);
      }
      cursor = addDaysToIsoDate(cursor, 1);
      safetySteps += 1;
    }
  }

  return sortReadingsChronologically(generated);
}

/**
 * Genera lecturas diarias idénticas para un rango [startDate..endDate]
 * cuando un servicio está en 'defectuoso' o 'sin_servicio', reportando 0 kW.
 */
export function buildFixedRangeReadings(params: {
  servicioId: string;
  estadoMetro: 'defectuoso' | 'sin_servicio';
  startDate: string;
  endDate: string;
  lecturaPico: number;
  lecturaDia: number;
  lecturaMadrugada: number;
  lecturaReactivo: number;
  numeroMetroActivo?: string;
  actorName?: string;
}): AutolecturaRecord[] {
  const { servicioId, estadoMetro, startDate, endDate } = params;
  if (!servicioId) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return [];
  }
  if (startDate > endDate) return [];

  const pico = round2(Math.max(0, Number(params.lecturaPico) || 0));
  const dia = round2(Math.max(0, Number(params.lecturaDia) || 0));
  const mad = round2(Math.max(0, Number(params.lecturaMadrugada) || 0));
  const react = round2(Math.max(0, Number(params.lecturaReactivo) || 0));
  const actor = (params.actorName ?? '').trim() || 'Sistema EAAAM (Automático)';
  const nowIso = new Date().toISOString();
  const obs =
    estadoMetro === 'defectuoso'
      ? 'Lectura fija registrada (Metro defectuoso)'
      : 'Lectura fija registrada (Sin servicio)';

  const generated: AutolecturaRecord[] = [];
  let cursor: string | null = startDate;
  let safetySteps = 0;

  while (cursor && cursor <= endDate && safetySteps < 1500) {
    generated.push({
      id: `alec-${servicioId}-${cursor}`,
      servicioId,
      fecha: cursor,
      createdAt: nowIso,
      lecturaPico: pico,
      lecturaDia: dia,
      lecturaMadrugada: mad,
      lecturaReactivo: react,
      observaciones: obs,
      autoGenerada: true,
      estadoMetroOrigen: estadoMetro,
      ...(params.numeroMetroActivo ? { numeroMetro: params.numeroMetroActivo } : {}),
      createdBy: actor,
      updatedAt: nowIso,
      updatedBy: actor,
    });
    cursor = addDaysToIsoDate(cursor, 1);
    safetySteps += 1;
  }

  return generated;
}


