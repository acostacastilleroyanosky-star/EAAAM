import type {
  ComputedGeneratorOperation,
  CumulativeSummaryResult,
  GeneratorDashboardStats,
  GeneratorOperationRecord,
  GeneratorParameters,
  GeneratorRecord,
  GeneratorUneMonthlyRecord,
  MonthlyCumulativeRow,
} from '../types/grupoElectrogeno';
import { formatNumber } from '../utils/numberFormat';

export const SPANISH_MONTHS = [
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

export const SPANISH_MONTHS_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

export function addHoursToClockTime(horaInicial: string, hoursDelta: number): string {
  const startMin = parseTimeToMinutes(horaInicial);
  if (startMin === null || !Number.isFinite(hoursDelta) || hoursDelta < 0) {
    return '';
  }

  const deltaMinutes = Math.round(hoursDelta * 60);
  const totalMinutes = ((startMin + deltaMinutes) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeTimeIntervalHours(
  horaInicial: string,
  horaFinal: string
): { hours: number | null; cruzaMedianoche: boolean } {
  const startMin = parseTimeToMinutes(horaInicial);
  const endMin = parseTimeToMinutes(horaFinal);
  if (startMin === null || endMin === null) {
    return { hours: null, cruzaMedianoche: false };
  }

  if (endMin >= startMin) {
    return { hours: round2((endMin - startMin) / 60), cruzaMedianoche: false };
  }

  // Cruce de medianoche (ej. 23:00 a 01:00 -> 2.00 h)
  return { hours: round2((24 * 60 - startMin + endMin) / 60), cruzaMedianoche: true };
}

export function evaluateHorometerVsTimeWarning(
  horometroInicial: number,
  horometroFinal: number,
  horaInicial: string,
  horaFinal: string
): {
  tiempoTrabajado: number;
  intervaloHorarioHoras: number;
  cruzaMedianoche: boolean;
  hasTimeMismatchWarning: boolean;
  timeMismatchMessage: string | null;
} {
  const tiempoTrabajado = round2(Math.max(0, horometroFinal - horometroInicial));
  if (!horaInicial.trim() || !horaFinal.trim()) {
    return {
      tiempoTrabajado,
      intervaloHorarioHoras: 0,
      cruzaMedianoche: false,
      hasTimeMismatchWarning: false,
      timeMismatchMessage: null,
    };
  }

  const { hours, cruzaMedianoche } = computeTimeIntervalHours(horaInicial, horaFinal);

  if (hours === null) {
    return {
      tiempoTrabajado,
      intervaloHorarioHoras: 0,
      cruzaMedianoche: false,
      hasTimeMismatchWarning: false,
      timeMismatchMessage: null,
    };
  }

  const diff = Math.abs(tiempoTrabajado - hours);
  if (diff > 0.05) {
    return {
      tiempoTrabajado,
      intervaloHorarioHoras: hours,
      cruzaMedianoche,
      hasTimeMismatchWarning: true,
      timeMismatchMessage: `El tiempo calculado por horómetro (${formatNumber(tiempoTrabajado)} h) no coincide con el intervalo entre hora inicial y hora final (${formatNumber(hours)} h). Los valores ingresados se conservan sin modificación para su revisión.`,
    };
  }

  return {
    tiempoTrabajado,
    intervaloHorarioHoras: hours,
    cruzaMedianoche,
    hasTimeMismatchWarning: false,
    timeMismatchMessage: null,
  };
}

export function computeCoverage(
  existenciaActual: number,
  params: GeneratorParameters
): {
  coberturaHoras: number | null;
  coberturaDias: number | null;
  bajoReservaMinima: boolean;
} {
  const reservaMinima = params.parametroCoberturaReserva1 + params.parametroCoberturaReserva2;
  const bajoReservaMinima = existenciaActual < reservaMinima;

  if (params.indiceConCargaLh <= 0) {
    return {
      coberturaHoras: null,
      coberturaDias: null,
      bajoReservaMinima,
    };
  }

  const horas = round2((existenciaActual - reservaMinima) / params.indiceConCargaLh);
  const dias = round2(horas / 24);

  return {
    coberturaHoras: horas,
    coberturaDias: dias,
    bajoReservaMinima,
  };
}

export function sortGeneratorOperationsChronologically<
  T extends Pick<
    GeneratorOperationRecord,
    'fecha' | 'horaInicial' | 'horometroInicial' | 'createdAt' | 'id'
  >
>(operations: T[]): T[] {
  return [...operations].sort((a, b) => {
    const fechaCmp = a.fecha.localeCompare(b.fecha);
    if (fechaCmp !== 0) return fechaCmp;

    if (a.horometroInicial !== b.horometroInicial) {
      return a.horometroInicial - b.horometroInicial;
    }

    if (a.horaInicial && b.horaInicial && a.horaInicial !== b.horaInicial) {
      return a.horaInicial.localeCompare(b.horaInicial);
    }

    const createdCmp = a.createdAt.localeCompare(b.createdAt);
    if (createdCmp !== 0) return createdCmp;

    return a.id.localeCompare(b.id);
  });
}

export function computeGeneratorOperationChain(
  generator: GeneratorRecord,
  operations: GeneratorOperationRecord[]
): ComputedGeneratorOperation[] {
  const filtered = operations.filter((op) => op.generatorId === generator.id);
  const sorted = sortGeneratorOperationsChronologically(filtered);

  const result: ComputedGeneratorOperation[] = [];
  let runningExistencia = 0;

  sorted.forEach((op, index) => {
    const esPrimerRegistro = index === 0;
    const existenciaAnterior = esPrimerRegistro
      ? round2(Number(op.existenciaInicialManual ?? 0))
      : runningExistencia;

    const timeEval = evaluateHorometerVsTimeWarning(
      op.horometroInicial,
      op.horometroFinal,
      op.horaInicial,
      op.horaFinal
    );

    const coef = Number.isFinite(op.coeficienteEnergiaAplicado)
      ? op.coeficienteEnergiaAplicado
      : generator.parameters.coeficienteEnergia;

    const energiaGenerada = round2(op.combustibleConsumido * coef);
    const existenciaActual = round2(
      existenciaAnterior + op.combustibleAbastecido - op.combustibleConsumido
    );

    const ic =
      timeEval.tiempoTrabajado > 0
        ? round2(op.combustibleConsumido / timeEval.tiempoTrabajado)
        : null;

    const coverage = computeCoverage(existenciaActual, generator.parameters);

    runningExistencia = existenciaActual;

    result.push({
      ...op,
      ordenCronologico: index + 1,
      esPrimerRegistro,
      tiempoTrabajado: timeEval.tiempoTrabajado,
      intervaloHorarioHoras: timeEval.intervaloHorarioHoras,
      cruzaMedianoche: timeEval.cruzaMedianoche,
      hasTimeMismatchWarning: timeEval.hasTimeMismatchWarning,
      timeMismatchMessage: timeEval.timeMismatchMessage,
      energiaGenerada,
      existenciaAnterior,
      existenciaActual,
      ic,
      coberturaHoras: coverage.coberturaHoras,
      coberturaDias: coverage.coberturaDias,
      bajoReservaMinima: coverage.bajoReservaMinima,
    });
  });

  return result;
}

export interface OperationValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  computedChain: ComputedGeneratorOperation[];
  isCandidateFirstChronological: boolean;
}

export function validateOperationCandidate(params: {
  generator: GeneratorRecord;
  existingOperations: GeneratorOperationRecord[];
  candidate: GeneratorOperationRecord;
  isEdit: boolean;
}): OperationValidationResult {
  const { generator, existingOperations, candidate, isEdit } = params;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!candidate.fecha) errors.push('La fecha de operación es obligatoria.');
  if (!candidate.tipoOperacion.trim()) errors.push('El tipo de operación es obligatorio.');

  if (candidate.horaInicial.trim() && parseTimeToMinutes(candidate.horaInicial) === null) {
    errors.push('La hora inicial debe tener formato válido (HH:MM).');
  }
  if (candidate.horaFinal.trim() && parseTimeToMinutes(candidate.horaFinal) === null) {
    errors.push('La hora final debe tener formato válido (HH:MM).');
  }

  const numericFields: Array<[string, number]> = [
    ['Horómetro inicial', candidate.horometroInicial],
    ['Horómetro final', candidate.horometroFinal],
    ['Combustible abastecido', candidate.combustibleAbastecido],
    ['Combustible consumido', candidate.combustibleConsumido],
  ];

  for (const [label, val] of numericFields) {
    if (!Number.isFinite(val) || val < 0) {
      errors.push(`${label} debe ser un valor numérico mayor o igual a 0.`);
    }
  }

  if (
    Number.isFinite(candidate.horometroInicial) &&
    Number.isFinite(candidate.horometroFinal) &&
    candidate.horometroFinal < candidate.horometroInicial
  ) {
    errors.push('El horómetro final no puede ser menor que el horómetro inicial.');
  }

  const hasAbast =
    Number.isFinite(candidate.combustibleAbastecido) && candidate.combustibleAbastecido > 0;
  const hasCons =
    Number.isFinite(candidate.combustibleConsumido) && candidate.combustibleConsumido > 0;
  const cleanTipoOp = candidate.tipoOperacion.trim();

  if (hasAbast && hasCons && cleanTipoOp !== 'IA+Abast') {
    errors.push(
      'Cuando se registran combustible abastecido y consumido mayores a 0, el tipo de operación debe ser IA+Abast.'
    );
  } else if (hasAbast && !hasCons && cleanTipoOp !== 'Abast') {
    errors.push(
      'Cuando solo se registra combustible abastecido mayor a 0, el tipo de operación debe ser Abast.'
    );
  } else if (!hasAbast && hasCons && cleanTipoOp !== 'IA' && cleanTipoOp !== 'SC') {
    errors.push(
      'Cuando solo se registra combustible consumido mayor a 0, el tipo de operación debe ser IA o SC.'
    );
  }

  const nextOps = isEdit
    ? existingOperations.map((op) => (op.id === candidate.id ? candidate : op))
    : [...existingOperations, candidate];

  const generatorOpsSorted = sortGeneratorOperationsChronologically(
    nextOps.filter((op) => op.generatorId === generator.id)
  );
  const isCandidateFirstChronological =
    generatorOpsSorted.length > 0 && generatorOpsSorted[0].id === candidate.id;

  if (isCandidateFirstChronological) {
    if (
      candidate.existenciaInicialManual === undefined ||
      candidate.existenciaInicialManual === null ||
      !Number.isFinite(candidate.existenciaInicialManual) ||
      candidate.existenciaInicialManual < 0
    ) {
      errors.push(
        'Por ser el primer registro cronológico del grupo, debes especificar explícitamente la existencia inicial de combustible (>= 0 L).'
      );
    }
  }

  const computedChain = computeGeneratorOperationChain(generator, nextOps);

  const negativeRow = computedChain.find((row) => row.existenciaActual < 0);
  if (negativeRow) {
    errors.push(
      `La operación provoca una existencia negativa (${formatNumber(negativeRow.existenciaActual)} L) en la fecha ${negativeRow.fecha} (${negativeRow.horaInicial}). Verifica el saldo inicial, abastecimientos o consumos.`
    );
  }

  const candidateComputed = computedChain.find((row) => row.id === candidate.id);
  if (candidateComputed?.hasTimeMismatchWarning && candidateComputed.timeMismatchMessage) {
    warnings.push(candidateComputed.timeMismatchMessage);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    computedChain,
    isCandidateFirstChronological,
  };
}

export function validateOperationDeletion(params: {
  generator: GeneratorRecord;
  existingOperations: GeneratorOperationRecord[];
  operationIdToDelete: string;
}): { valid: boolean; reason?: string } {
  const { generator, existingOperations, operationIdToDelete } = params;
  const remaining = existingOperations.filter((op) => op.id !== operationIdToDelete);
  const generatorRemaining = sortGeneratorOperationsChronologically(
    remaining.filter((op) => op.generatorId === generator.id)
  );

  // Si se elimina la primera operación pero quedan operaciones posteriores sin existenciaInicialManual,
  // promovemos con la existencia anterior de la eliminada o exigimos consistencia explícita.
  const deletedOp = existingOperations.find((op) => op.id === operationIdToDelete);
  if (generatorRemaining.length > 0 && deletedOp) {
    const chainBefore = computeGeneratorOperationChain(generator, existingOperations);
    const wasFirst = chainBefore[0]?.id === operationIdToDelete;
    if (wasFirst && generatorRemaining[0].existenciaInicialManual == null) {
      return {
        valid: false,
        reason:
          'Este registro establece la existencia inicial de la serie cronológica. Edita primero el siguiente registro para definir su existencia inicial antes de eliminar este.',
      };
    }
  }

  const chainAfter = computeGeneratorOperationChain(generator, remaining);
  const broken = chainAfter.find((row) => row.existenciaActual < 0);
  if (broken) {
    return {
      valid: false,
      reason: `No se puede eliminar la operación porque dejaría una existencia negativa (${formatNumber(broken.existenciaActual)} L) el ${broken.fecha}.`,
    };
  }

  return { valid: true };
}

export function computeMonthlyCumulativeSummary(params: {
  generator: GeneratorRecord;
  operations: GeneratorOperationRecord[];
  uneRecords: GeneratorUneMonthlyRecord[];
  year: number;
}): CumulativeSummaryResult {
  const { generator, operations, uneRecords, year } = params;
  const chain = computeGeneratorOperationChain(generator, operations);

  const months: MonthlyCumulativeRow[] = SPANISH_MONTHS.map((label, idx) => {
    const monthNum = idx + 1;
    const monthPrefix = `${year}-${String(monthNum).padStart(2, '0')}`;
    const monthOps = chain.filter((op) => op.fecha.startsWith(monthPrefix));

    const horasTrabajadas = round2(
      monthOps.reduce((acc, item) => acc + item.tiempoTrabajado, 0)
    );
    const combustibleConsumido = round2(
      monthOps.reduce((acc, item) => acc + item.combustibleConsumido, 0)
    );
    const energiaGenerada = round2(
      monthOps.reduce((acc, item) => acc + item.energiaGenerada, 0)
    );
    const combustibleAbastecido = round2(
      monthOps.reduce((acc, item) => acc + item.combustibleAbastecido, 0)
    );

    const indiceConsumoReal =
      horasTrabajadas > 0 ? round2(combustibleConsumido / horasTrabajadas) : null;

    const uneEntry = uneRecords.find(
      (u) => u.generatorId === generator.id && u.year === year && u.month === monthNum
    );
    const combustibleCertificadoUne = round2(uneEntry?.combustibleCertificadoUne ?? 0);

    return {
      month: monthNum,
      monthLabel: label,
      horasTrabajadas,
      combustibleConsumido,
      indiceConsumoReal,
      combustibleCertificadoUne,
      energiaGenerada,
      combustibleAbastecido,
      operacionesCount: monthOps.length,
    };
  });

  const totalHoras = round2(months.reduce((acc, m) => acc + m.horasTrabajadas, 0));
  const totalConsumido = round2(months.reduce((acc, m) => acc + m.combustibleConsumido, 0));
  const totalUne = round2(months.reduce((acc, m) => acc + m.combustibleCertificadoUne, 0));
  const totalEnergia = round2(months.reduce((acc, m) => acc + m.energiaGenerada, 0));
  const totalAbastecido = round2(months.reduce((acc, m) => acc + m.combustibleAbastecido, 0));
  const totalOps = months.reduce((acc, m) => acc + m.operacionesCount, 0);

  return {
    year,
    generatorId: generator.id,
    months,
    totals: {
      horasTrabajadas: totalHoras,
      combustibleConsumido: totalConsumido,
      // El índice total nunca suma índices mensuales: divide total consumido / total horas
      indiceConsumoReal: totalHoras > 0 ? round2(totalConsumido / totalHoras) : null,
      combustibleCertificadoUne: totalUne,
      energiaGenerada: totalEnergia,
      combustibleAbastecido: totalAbastecido,
      operacionesCount: totalOps,
    },
  };
}

export function computeGeneratorDashboardStats(params: {
  generator: GeneratorRecord;
  operations: GeneratorOperationRecord[];
  year: number;
  month: number | 'all';
  dateFrom?: string;
  dateTo?: string;
}): GeneratorDashboardStats {
  const { generator, operations, year, month, dateFrom = '', dateTo = '' } = params;
  const fullChain = computeGeneratorOperationChain(generator, operations);
  const isRangeActive = Boolean(dateFrom.trim() || dateTo.trim());

  const yearPrefix = `${year}-`;
  const monthPrefix =
    month === 'all' ? yearPrefix : `${year}-${String(month).padStart(2, '0')}`;

  const periodOps = isRangeActive
    ? fullChain.filter((op) => {
        if (dateFrom && op.fecha < dateFrom) return false;
        if (dateTo && op.fecha > dateTo) return false;
        return true;
      })
    : fullChain.filter((op) => op.fecha.startsWith(monthPrefix));

  const yearOps = fullChain.filter((op) => op.fecha.startsWith(yearPrefix));

  const totalHorasTrabajadas = round2(
    periodOps.reduce((acc, op) => acc + op.tiempoTrabajado, 0)
  );
  const totalEnergiaGenerada = round2(
    periodOps.reduce((acc, op) => acc + op.energiaGenerada, 0)
  );
  const totalCombustibleAbastecido = round2(
    periodOps.reduce((acc, op) => acc + op.combustibleAbastecido, 0)
  );
  const totalCombustibleConsumido = round2(
    periodOps.reduce((acc, op) => acc + op.combustibleConsumido, 0)
  );

  const ultimaOperacion = fullChain.length > 0 ? fullChain[fullChain.length - 1] : null;
  const ultimaOperacionPeriodo =
    periodOps.length > 0 ? periodOps[periodOps.length - 1] : null;

  const existenciaActualCombustible = ultimaOperacionPeriodo
    ? ultimaOperacionPeriodo.existenciaActual
    : null;

  const indiceRealConsumo =
    totalHorasTrabajadas > 0
      ? round2(totalCombustibleConsumido / totalHorasTrabajadas)
      : null;

  const coverage =
    existenciaActualCombustible !== null
      ? computeCoverage(existenciaActualCombustible, generator.parameters)
      : { coberturaHoras: null, coberturaDias: null, bajoReservaMinima: false };

  let monthlySeries: GeneratorDashboardStats['monthlySeries'];

  if (isRangeActive) {
    const monthKeys = Array.from(new Set(periodOps.map((op) => op.fecha.slice(0, 7)))).sort();
    monthlySeries = monthKeys.map((ymKey, idx) => {
      const [yrStr, mStr] = ymKey.split('-');
      const mNum = Number(mStr);
      const shortMonth = SPANISH_MONTHS_SHORT[mNum - 1] ?? mStr;
      const mOps = periodOps.filter((op) => op.fecha.startsWith(ymKey));
      return {
        key: ymKey,
        month: idx + 1,
        label: `${shortMonth} ${yrStr.slice(2)}`,
        horasTrabajadas: round2(mOps.reduce((acc, op) => acc + op.tiempoTrabajado, 0)),
        combustibleConsumido: round2(
          mOps.reduce((acc, op) => acc + op.combustibleConsumido, 0)
        ),
        combustibleAbastecido: round2(
          mOps.reduce((acc, op) => acc + op.combustibleAbastecido, 0)
        ),
        energiaGenerada: round2(mOps.reduce((acc, op) => acc + op.energiaGenerada, 0)),
      };
    });
  } else {
    monthlySeries = SPANISH_MONTHS_SHORT.map((label, idx) => {
      const mPrefix = `${year}-${String(idx + 1).padStart(2, '0')}`;
      const mOps = yearOps.filter((op) => op.fecha.startsWith(mPrefix));
      return {
        key: mPrefix,
        month: idx + 1,
        label,
        horasTrabajadas: round2(mOps.reduce((acc, op) => acc + op.tiempoTrabajado, 0)),
        combustibleConsumido: round2(
          mOps.reduce((acc, op) => acc + op.combustibleConsumido, 0)
        ),
        combustibleAbastecido: round2(
          mOps.reduce((acc, op) => acc + op.combustibleAbastecido, 0)
        ),
        energiaGenerada: round2(mOps.reduce((acc, op) => acc + op.energiaGenerada, 0)),
      };
    });
  }

  return {
    totalHorasTrabajadas,
    totalEnergiaGenerada,
    totalCombustibleAbastecido,
    totalCombustibleConsumido,
    existenciaActualCombustible,
    indiceRealConsumo,
    coberturaHoras: coverage.coberturaHoras,
    coberturaDias: coverage.coberturaDias,
    bajoReservaMinima: coverage.bajoReservaMinima,
    operacionesPeriodoCount: periodOps.length,
    operacionesTotalesGeneradorCount: fullChain.length,
    ultimaOperacion,
    ultimaOperacionPeriodo,
    alertasHorarioCount: periodOps.filter((op) => op.hasTimeMismatchWarning).length,
    monthlySeries,
  };
}
