import { formatMoney, formatNumber } from '../utils/numberFormat';
import type {
  ApplicablePriceResult,
  CardSubmayorPeriodResult,
  ComputedCardMovement,
  ComputedFincimexMovement,
  FincimexMovementRecord,
  FincimexPeriodResult,
  FuelMovementRecord,
} from '../types/combustible';
import type {
  CombustibleRecord,
  CuentaFincimexRecord,
  TarjetaCombustibleRecord,
} from '../types/generales';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Resuelve el precio por litro aplicable a una fecha específica consultando el historial de precios.
 */
export function getApplicableFuelPrice(
  combustible: CombustibleRecord | undefined,
  fecha: string
): ApplicablePriceResult {
  if (!combustible) {
    return { precio: 0, fechaDesde: '', fechaHasta: null, isFallback: true };
  }

  const history = [...combustible.historialPrecios].sort((a, b) =>
    a.fechaDesde.localeCompare(b.fechaDesde)
  );

  if (history.length === 0) {
    return {
      precio: combustible.precioPorLitro,
      fechaDesde: combustible.fechaVigencia,
      fechaHasta: null,
      isFallback: false,
    };
  }

  // Buscar coincidencia exacta de rango [fechaDesde, fechaHasta]
  const exactMatches = history.filter(
    (entry) =>
      entry.fechaDesde <= fecha &&
      (entry.fechaHasta === null || fecha <= entry.fechaHasta)
  );

  if (exactMatches.length > 0) {
    const matched = exactMatches[exactMatches.length - 1];
    return {
      precio: matched.precio,
      fechaDesde: matched.fechaDesde,
      fechaHasta: matched.fechaHasta,
      isFallback: false,
    };
  }

  // Si la fecha es anterior al registro histórico más antiguo, se usa el más antiguo marcando fallback
  const earliest = history[0];
  return {
    precio: earliest.precio,
    fechaDesde: earliest.fechaDesde,
    fechaHasta: earliest.fechaHasta,
    isFallback: true,
  };
}

export function sortMovementsChronologically(
  movements: FuelMovementRecord[]
): FuelMovementRecord[] {
  return [...movements].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    if (a.hora && b.hora && a.hora !== b.hora) {
      return a.hora.localeCompare(b.hora);
    }
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Calcula la cadena completa de saldos cronológicos de una tarjeta (desde su saldo inicial).
 */
export function computeFullCardChain(
  tarjeta: TarjetaCombustibleRecord,
  fuel: CombustibleRecord | undefined,
  allMovements: FuelMovementRecord[]
): ComputedCardMovement[] {
  const cardMovements = sortMovementsChronologically(
    allMovements.filter((m) => m.tarjetaId === tarjeta.id)
  );

  // Precio de referencia inicial para expresar el saldo inicial en litros equivalentes
  const earliestHistoryPrice =
    fuel && fuel.historialPrecios.length > 0
      ? [...fuel.historialPrecios].sort((a, b) => a.fechaDesde.localeCompare(b.fechaDesde))[0]
          .precio
      : fuel?.precioPorLitro ?? 1;
  const safeBasePrice = earliestHistoryPrice > 0 ? earliestHistoryPrice : 1;

  let runningCup = round2(tarjeta.saldoInicial);
  let runningLitros = round2(tarjeta.saldoInicial / safeBasePrice);

  return cardMovements.map((mov) => {
    const saldoInicialCup = runningCup;
    const saldoInicialLitros = runningLitros;

    const isCarga = mov.tipoOperacion === 'Carga';
    const cargaCup = isCarga ? round2(mov.importeCup) : 0;
    const cargaLitros = isCarga ? round2(mov.litros) : 0;
    const consumoCup = !isCarga ? round2(mov.importeCup) : 0;
    const consumoLitros = !isCarga ? round2(mov.litros) : 0;

    runningCup = round2(saldoInicialCup + cargaCup - consumoCup);
    runningLitros = round2(saldoInicialLitros + cargaLitros - consumoLitros);

    return {
      ...mov,
      saldoInicialCup,
      saldoInicialLitros,
      cargaCup,
      cargaLitros,
      consumoCup,
      consumoLitros,
      saldoFinalCup: runningCup,
      saldoFinalLitros: runningLitros,
    };
  });
}

/**
 * Calcula el submayor de una tarjeta para un período (año + mes opcional).
 */
export function computeCardSubmayorPeriod(
  tarjeta: TarjetaCombustibleRecord,
  fuel: CombustibleRecord | undefined,
  allMovements: FuelMovementRecord[],
  year: string, // 'all' | '2026'
  month: string // 'all' | '01'..'12'
): CardSubmayorPeriodResult {
  const fullChain = computeFullCardChain(tarjeta, fuel, allMovements);

  const periodStart =
    year === 'all'
      ? null
      : month === 'all'
        ? `${year}-01-01`
        : `${year}-${month}-01`;

  const periodEnd =
    year === 'all'
      ? null
      : month === 'all'
        ? `${year}-12-31`
        : `${year}-${month}-31`;

  const beforePeriod = periodStart
    ? fullChain.filter((m) => m.fecha < periodStart)
    : [];

  const inPeriod = fullChain.filter((m) => {
    if (periodStart && m.fecha < periodStart) return false;
    if (periodEnd && m.fecha > periodEnd) return false;
    return true;
  });

  const earliestHistoryPrice =
    fuel && fuel.historialPrecios.length > 0
      ? [...fuel.historialPrecios].sort((a, b) => a.fechaDesde.localeCompare(b.fechaDesde))[0]
          .precio
      : fuel?.precioPorLitro ?? 1;
  const safeBasePrice = earliestHistoryPrice > 0 ? earliestHistoryPrice : 1;

  const saldoInicialCup =
    beforePeriod.length > 0
      ? beforePeriod[beforePeriod.length - 1].saldoFinalCup
      : round2(tarjeta.saldoInicial);

  const saldoInicialLitros =
    beforePeriod.length > 0
      ? beforePeriod[beforePeriod.length - 1].saldoFinalLitros
      : round2(tarjeta.saldoInicial / safeBasePrice);

  const totalCargasCup = round2(inPeriod.reduce((acc, m) => acc + m.cargaCup, 0));
  const totalCargasLitros = round2(inPeriod.reduce((acc, m) => acc + m.cargaLitros, 0));
  const totalConsumosCup = round2(inPeriod.reduce((acc, m) => acc + m.consumoCup, 0));
  const totalConsumosLitros = round2(inPeriod.reduce((acc, m) => acc + m.consumoLitros, 0));

  const saldoFinalCup = round2(saldoInicialCup + totalCargasCup - totalConsumosCup);
  const saldoFinalLitros = round2(
    saldoInicialLitros + totalCargasLitros - totalConsumosLitros
  );

  return {
    tarjetaId: tarjeta.id,
    saldoInicialCup,
    saldoInicialLitros,
    totalCargasCup,
    totalCargasLitros,
    totalConsumosCup,
    totalConsumosLitros,
    saldoFinalCup,
    saldoFinalLitros,
    movimientos: inPeriod,
  };
}

/**
 * Calcula los saldos actuales de todas las tarjetas a partir de sus movimientos.
 */
export function computeCurrentBalancesMap(
  tarjetas: TarjetaCombustibleRecord[],
  fuels: CombustibleRecord[],
  movements: FuelMovementRecord[]
): Map<string, { saldoCup: number; saldoLitros: number; movementsCount: number }> {
  const fuelMap = new Map(fuels.map((f) => [f.id, f]));
  const result = new Map<
    string,
    { saldoCup: number; saldoLitros: number; movementsCount: number }
  >();

  for (const tarjeta of tarjetas) {
    const fuel = fuelMap.get(tarjeta.combustibleId);
    const summary = computeCardSubmayorPeriod(tarjeta, fuel, movements, 'all', 'all');
    result.set(tarjeta.id, {
      saldoCup: summary.saldoFinalCup,
      saldoLitros: summary.saldoFinalLitros,
      movementsCount: summary.movimientos.length,
    });
  }

  return result;
}

/**
 * Valida que crear, editar o eliminar un movimiento no genere saldos negativos ni duplicados.
 */
export function validateCardMovementChange(params: {
  nextMovements: FuelMovementRecord[];
  tarjeta: TarjetaCombustibleRecord;
  fuel: CombustibleRecord | undefined;
  candidateMovement?: FuelMovementRecord;
}): { valid: boolean; error: string | null } {
  const { nextMovements, tarjeta, fuel, candidateMovement } = params;

  if (candidateMovement) {
    const voucher = candidateMovement.numeroComprobante.trim().toLowerCase();
    const duplicated = nextMovements.some(
      (m) =>
        m.id !== candidateMovement.id &&
        m.tarjetaId === candidateMovement.tarjetaId &&
        m.numeroComprobante.trim().toLowerCase() === voucher
    );
    if (duplicated) {
      return {
        valid: false,
        error: `El comprobante "${candidateMovement.numeroComprobante}" ya está registrado para la tarjeta ${tarjeta.numeroTarjeta}.`,
      };
    }
  }

  const chain = computeFullCardChain(tarjeta, fuel, nextMovements);
  const negativeStep = chain.find(
    (step) => step.saldoFinalCup < -0.009 || step.saldoFinalLitros < -0.009
  );

  if (negativeStep) {
    return {
      valid: false,
      error: `La operación deja saldo negativo en la tarjeta ${tarjeta.numeroTarjeta} el día ${negativeStep.fecha} (comprobante ${negativeStep.numeroComprobante}: saldo resultante ${formatMoney(negativeStep.saldoFinalCup)} / ${formatNumber(negativeStep.saldoFinalLitros)} L).`,
    };
  }

  return { valid: true, error: null };
}

/**
 * Submayor de cuentas FINCIMEX:
 * Total entradas = Crédito + Devoluciones + Otras entradas
 * Total salidas  = Débito + Enganches POS + Otras salidas
 * Saldo final    = Saldo inicial + Total entradas − Total salidas
 */
export function computeFincimexPeriod(
  cuenta: CuentaFincimexRecord,
  allEntries: FincimexMovementRecord[],
  year: string,
  month: string
): FincimexPeriodResult {
  const sorted = [...allEntries]
    .filter((e) => e.cuentaId === cuenta.id)
    .sort((a, b) => {
      const d = a.fecha.localeCompare(b.fecha);
      if (d !== 0) return d;
      const c = a.createdAt.localeCompare(b.createdAt);
      if (c !== 0) return c;
      return a.id.localeCompare(b.id);
    });

  let running = round2(cuenta.saldoCorrespondiente);
  const fullChain: ComputedFincimexMovement[] = sorted.map((entry) => {
    const saldoInicial = running;
    const totalEntradas = round2(entry.credito + entry.devoluciones + entry.otrasEntradas);
    const totalSalidas = round2(entry.debito + entry.enganchePos + entry.otrasSalidas);
    const saldoFinal = round2(saldoInicial + totalEntradas - totalSalidas);
    running = saldoFinal;

    return {
      ...entry,
      saldoInicial,
      totalEntradas,
      totalSalidas,
      saldoFinal,
    };
  });

  const periodStart =
    year === 'all'
      ? null
      : month === 'all'
        ? `${year}-01-01`
        : `${year}-${month}-01`;
  const periodEnd =
    year === 'all'
      ? null
      : month === 'all'
        ? `${year}-12-31`
        : `${year}-${month}-31`;

  const before = periodStart ? fullChain.filter((e) => e.fecha < periodStart) : [];
  const inPeriod = fullChain.filter((e) => {
    if (periodStart && e.fecha < periodStart) return false;
    if (periodEnd && e.fecha > periodEnd) return false;
    return true;
  });

  const saldoInicial =
    before.length > 0 ? before[before.length - 1].saldoFinal : round2(cuenta.saldoCorrespondiente);

  const totalDebitos = round2(inPeriod.reduce((a, e) => a + e.debito, 0));
  const totalCreditos = round2(inPeriod.reduce((a, e) => a + e.credito, 0));
  const totalEnganchesPos = round2(inPeriod.reduce((a, e) => a + e.enganchePos, 0));
  const totalDevoluciones = round2(inPeriod.reduce((a, e) => a + e.devoluciones, 0));
  const totalOtrasEntradas = round2(inPeriod.reduce((a, e) => a + e.otrasEntradas, 0));
  const totalOtrasSalidas = round2(inPeriod.reduce((a, e) => a + e.otrasSalidas, 0));

  const saldoFinal = round2(
    saldoInicial +
      (totalCreditos + totalDevoluciones + totalOtrasEntradas) -
      (totalDebitos + totalEnganchesPos + totalOtrasSalidas)
  );

  return {
    cuentaId: cuenta.id,
    saldoInicial,
    totalDebitos,
    totalCreditos,
    totalEnganchesPos,
    totalDevoluciones,
    totalOtrasEntradas,
    totalOtrasSalidas,
    saldoFinal,
    movimientos: inPeriod,
  };
}

export function validateFincimexChange(
  cuenta: CuentaFincimexRecord,
  nextEntries: FincimexMovementRecord[],
  candidate?: FincimexMovementRecord
): { valid: boolean; error: string | null } {
  if (candidate) {
    const doc = candidate.documento.trim().toLowerCase();
    const dup = nextEntries.some(
      (e) =>
        e.id !== candidate.id &&
        e.cuentaId === candidate.cuentaId &&
        e.documento.trim().toLowerCase() === doc
    );
    if (dup) {
      return {
        valid: false,
        error: `El documento "${candidate.documento}" ya existe en la cuenta ${cuenta.identificacionCuenta}.`,
      };
    }
  }

  const period = computeFincimexPeriod(cuenta, nextEntries, 'all', 'all');
  const negative = period.movimientos.find((m) => m.saldoFinal < -0.009);
  if (negative) {
    return {
      valid: false,
      error: `El movimiento del ${negative.fecha} (${negative.documento}) produciría un saldo negativo (${formatMoney(negative.saldoFinal)}) en la cuenta ${cuenta.identificacionCuenta}.`,
    };
  }

  return { valid: true, error: null };
}
