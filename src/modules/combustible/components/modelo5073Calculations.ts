import {
  computeCardSubmayorPeriod,
  round2,
} from '../../../services/combustibleEngine';
import { buildServiceBitacora } from '../../../services/electricidadEngine';
import { computeGeneratorOperationChain } from '../../../services/grupoElectrogenoEngine';
import {
  buildAcumuladoAnteriorKey,
  buildPeriodKey,
  type Modelo5073AcumuladoAnteriorRecord,
  type Modelo5073EntregaRecord,
} from '../../../services/modelo5073Repository';
import type { BoletaAsignacionRecord } from '../../../services/boletaAsignacionRepository';
import type { AutolecturaRecord } from '../../../types/electricidad';
import type { ServicioElectricoRecord } from '../../../types/generales';
import type { GrupoElectrogenoPersistedState } from '../../../types/grupoElectrogeno';
import {
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS,
  type Modelo5073AcumuladoFila,
  type Modelo5073MonthKey,
} from './modelo5073Config';

export interface PeriodFuelTotals {
  gasolinaLitros: number;
  gasolinaMilesL: number;
  gasolinaEspecialLitros: number;
  gasolinaEspecialMilesL: number;
  dieselLitros: number;
  dieselMilesL: number;
}

export interface Col11Resolution {
  saldoAnterior: number | null;
  saldoSource: 'manual' | 'auto' | 'missing';
  sourcePeriodKey: string | null;
  col7MilesL: number;
  col9MilesL: number;
  col11: number | null;
}

export interface Col6Resolution {
  value: number | null;
  source: 'manual' | 'auto' | 'gee_chain' | 'missing';
  saldoAnterior: number | null;
  sourcePeriodKey: string | null;
  entradasMilesL: number;
  salidasMilesL: number;
  tooltip: string;
}

export interface Col14Resolution {
  value: number | null;
  source: 'calculated' | 'anchored' | 'live_snapshot' | 'historical_fallback' | 'missing';
  anchorMonth: number | null;
  anchorValue: number | null;
  periodDelta: number;
  tooltip: string;
}

export function normalizeFuelLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function isGasolinaRegularFor5073(nombre: string): boolean {
  const n = normalizeFuelLabel(nombre);
  if (!n) return false;
  if (n.includes('b-90') || n.includes('b90') || n.includes('b-91') || n.includes('b91')) {
    return true;
  }
  if (n.includes('gasolina') && n.includes('regular')) {
    return true;
  }
  return (
    n.includes('gasolina') &&
    !n.includes('especial') &&
    !n.includes('b-94') &&
    !n.includes('b94') &&
    !n.includes('b-95') &&
    !n.includes('b95') &&
    !n.includes('motor') &&
    !n.includes('b-83') &&
    !n.includes('b83') &&
    !n.includes('avion') &&
    !n.includes('b-100') &&
    !n.includes('b100')
  );
}

export function isGasolinaEspecialFor5073(nombre: string): boolean {
  const n = normalizeFuelLabel(nombre);
  if (!n) return false;
  if (n.includes('b-94') || n.includes('b94') || n.includes('b-95') || n.includes('b95')) {
    return true;
  }
  return n.includes('gasolina') && n.includes('especial');
}

export function isDieselRegularFor5073(nombre: string): boolean {
  const n = normalizeFuelLabel(nombre);
  if (!n) return false;
  return (n.includes('diesel') || n.includes('gasoil')) && !n.includes('especial');
}

export function getPrevPeriod(year: number, month: number): { year: number; month: number } {
  if (month <= 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

export function formatPeriodShort(periodKeyStr: string | null): string {
  if (!periodKeyStr || !/^\d{4}-\d{2}$/.test(periodKeyStr)) return '';
  return `${periodKeyStr.slice(5, 7)}/${periodKeyStr.slice(0, 4)}`;
}

export function computeAsignadoForPeriod(
  boletas: readonly BoletaAsignacionRecord[],
  fuelNameById: Map<string, string>,
  year: number,
  month: number
): PeriodFuelTotals {
  let gasolinaLitros = 0;
  let gasolinaEspecialLitros = 0;
  let dieselLitros = 0;

  for (const bol of boletas) {
    if (bol.year !== year || bol.month !== month) continue;
    for (const linea of bol.lineas) {
      const nombreActual = fuelNameById.get(linea.combustibleId) ?? linea.combustibleNombre;
      if (isGasolinaRegularFor5073(nombreActual)) {
        gasolinaLitros += linea.cantidadLitros;
      } else if (isGasolinaEspecialFor5073(nombreActual)) {
        gasolinaEspecialLitros += linea.cantidadLitros;
      } else if (isDieselRegularFor5073(nombreActual)) {
        dieselLitros += linea.cantidadLitros;
      }
    }
  }

  return {
    gasolinaLitros,
    gasolinaMilesL: gasolinaLitros > 0 ? gasolinaLitros / 1000 : 0,
    gasolinaEspecialLitros,
    gasolinaEspecialMilesL: gasolinaEspecialLitros > 0 ? gasolinaEspecialLitros / 1000 : 0,
    dieselLitros,
    dieselMilesL: dieselLitros > 0 ? dieselLitros / 1000 : 0,
  };
}

export function computeConsumoForPeriod(
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2],
  year: number,
  month: number
): PeriodFuelTotals {
  const yearStr = String(year);
  const monthStr = String(month).padStart(2, '0');
  let gasolinaLitros = 0;
  let gasolinaEspecialLitros = 0;
  let dieselLitros = 0;

  for (const fuel of combustibles) {
    const isGasReg = isGasolinaRegularFor5073(fuel.nombre);
    const isGasEsp = isGasolinaEspecialFor5073(fuel.nombre);
    const isDiesel = isDieselRegularFor5073(fuel.nombre);
    if (!isGasReg && !isGasEsp && !isDiesel) continue;

    const cardsOfFuel = tarjetas.filter((t) => t.combustibleId === fuel.id);
    const fuelConsumoLitros = round2(
      cardsOfFuel.reduce((acc, card) => {
        const period = computeCardSubmayorPeriod(card, fuel, fuelMovements, yearStr, monthStr);
        return acc + period.totalConsumosLitros;
      }, 0)
    );

    if (isGasReg) {
      gasolinaLitros = round2(gasolinaLitros + fuelConsumoLitros);
    } else if (isGasEsp) {
      gasolinaEspecialLitros = round2(gasolinaEspecialLitros + fuelConsumoLitros);
    } else if (isDiesel) {
      dieselLitros = round2(dieselLitros + fuelConsumoLitros);
    }
  }

  return {
    gasolinaLitros,
    gasolinaMilesL: gasolinaLitros > 0 ? gasolinaLitros / 1000 : 0,
    gasolinaEspecialLitros,
    gasolinaEspecialMilesL: gasolinaEspecialLitros > 0 ? gasolinaEspecialLitros / 1000 : 0,
    dieselLitros,
    dieselMilesL: dieselLitros > 0 ? dieselLitros / 1000 : 0,
  };
}

export function getManualSaldoFromRecord(
  record: Modelo5073EntregaRecord | undefined,
  fuelKey: 'gasolina' | 'gasolina_especial' | 'diesel'
): number | null {
  if (!record) return null;
  const raw =
    fuelKey === 'gasolina'
      ? record.saldoAnteriorGasolinaMilesL
      : fuelKey === 'gasolina_especial'
        ? record.saldoAnterior042Col11
        : record.saldoAnteriorDieselMilesL;
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? round2(raw) : null;
}

export function resolveSaldoAndCol11(
  fuelKey: 'gasolina' | 'gasolina_especial' | 'diesel',
  targetYear: number,
  targetMonth: number,
  entregasByKey: Map<string, Modelo5073EntregaRecord>,
  boletas: readonly BoletaAsignacionRecord[],
  fuelNameById: Map<string, string>,
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2]
): Col11Resolution {
  const getCol7And9 = (y: number, m: number) => {
    const asig = computeAsignadoForPeriod(boletas, fuelNameById, y, m);
    const cons = computeConsumoForPeriod(combustibles, tarjetas, fuelMovements, y, m);
    return {
      col7: round2(
        fuelKey === 'gasolina'
          ? asig.gasolinaMilesL
          : fuelKey === 'gasolina_especial'
            ? asig.gasolinaEspecialMilesL
            : asig.dieselMilesL
      ),
      col9: round2(
        fuelKey === 'gasolina'
          ? cons.gasolinaMilesL
          : fuelKey === 'gasolina_especial'
            ? cons.gasolinaEspecialMilesL
            : cons.dieselMilesL
      ),
    };
  };

  const targetKey = buildPeriodKey(targetYear, targetMonth);
  const targetManual = getManualSaldoFromRecord(entregasByKey.get(targetKey), fuelKey);
  const targetCols = getCol7And9(targetYear, targetMonth);

  if (targetManual !== null) {
    return {
      saldoAnterior: targetManual,
      saldoSource: 'manual',
      sourcePeriodKey: null,
      col7MilesL: targetCols.col7,
      col9MilesL: targetCols.col9,
      col11: round2(targetManual + targetCols.col7 - targetCols.col9),
    };
  }

  const chain: { year: number; month: number; key: string; manual: number | null }[] = [];
  let cursor = getPrevPeriod(targetYear, targetMonth);
  let anchorFound = false;

  for (let step = 0; step < 36; step += 1) {
    const key = buildPeriodKey(cursor.year, cursor.month);
    const manual = getManualSaldoFromRecord(entregasByKey.get(key), fuelKey);
    chain.push({ year: cursor.year, month: cursor.month, key, manual });
    if (manual !== null) {
      anchorFound = true;
      break;
    }
    cursor = getPrevPeriod(cursor.year, cursor.month);
  }

  if (!anchorFound) {
    return {
      saldoAnterior: null,
      saldoSource: 'missing',
      sourcePeriodKey: null,
      col7MilesL: targetCols.col7,
      col9MilesL: targetCols.col9,
      col11: null,
    };
  }

  let runningCol11 = 0;
  let lastKey = '';
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const item = chain[i];
    const saldoIn = item.manual !== null ? item.manual : runningCol11;
    const cols = getCol7And9(item.year, item.month);
    runningCol11 = round2(saldoIn + cols.col7 - cols.col9);
    lastKey = item.key;
  }

  return {
    saldoAnterior: runningCol11,
    saldoSource: 'auto',
    sourcePeriodKey: lastKey,
    col7MilesL: targetCols.col7,
    col9MilesL: targetCols.col9,
    col11: round2(runningCol11 + targetCols.col7 - targetCols.col9),
  };
}

export function computeElectricidadConsumoMwhForPeriod(
  servicios: readonly ServicioElectricoRecord[],
  readings: AutolecturaRecord[],
  year: number,
  month: number
): number {
  if (servicios.length === 0 || readings.length === 0) return 0;
  const yearStr = String(year);
  const monthStr = String(month).padStart(2, '0');
  let totalKwh = 0;

  for (const svc of servicios) {
    const res = buildServiceBitacora({
      readings,
      servicioId: svc.id,
      yearFilter: yearStr,
      monthFilter: monthStr,
    });
    totalKwh += res.summary.totalConsumoActivo;
  }
  return round2(totalKwh / 1000);
}

export interface GeeMonthlyStats {
  cantidadActivos: number;
  potenciaInstaladaMw: number;
  abastecidoLitros: number;
  abastecidoMilesL: number;
  consumidoLitros: number;
  consumidoMilesL: number;
  energiaGeneradaMwh: number;
  existenciaFinalMilesL: number | null;
  hasAnyOperations: boolean;
}

export function computeGeeStatsForPeriod(
  gee: GrupoElectrogenoPersistedState,
  year: number,
  month: number
): GeeMonthlyStats {
  const activeGens = gee.generators.filter((g) => g.estado !== 'Inactivo');
  const cantidadActivos = activeGens.length;
  const totalKva = activeGens.reduce(
    (acc, g) => acc + (Number.isFinite(g.capacidadKva) ? g.capacidadKva : 0),
    0
  );
  const potenciaInstaladaMw = round2(totalKva / 1000);

  const monthPrefix = buildPeriodKey(year, month);
  const monthEndPrefix = `${monthPrefix}-31`;
  let abastecidoL = 0;
  let consumidoL = 0;
  let energiaKwh = 0;
  let existenciaSumL = 0;
  let hasUpToPeriodOp = false;

  for (const gen of gee.generators) {
    const chain = computeGeneratorOperationChain(gen, gee.operations);
    for (const op of chain) {
      if (op.fecha.startsWith(monthPrefix)) {
        abastecidoL += op.combustibleAbastecido;
        consumidoL += op.combustibleConsumido;
        energiaKwh += op.energiaGenerada;
      }
    }
    const upToMonth = chain.filter((op) => op.fecha <= monthEndPrefix);
    if (upToMonth.length > 0) {
      hasUpToPeriodOp = true;
      existenciaSumL += upToMonth[upToMonth.length - 1].existenciaActual;
    }
  }

  return {
    cantidadActivos,
    potenciaInstaladaMw,
    abastecidoLitros: round2(abastecidoL),
    abastecidoMilesL: round2(abastecidoL / 1000),
    consumidoLitros: round2(consumidoL),
    consumidoMilesL: round2(consumidoL / 1000),
    energiaGeneradaMwh: round2(energiaKwh / 1000),
    existenciaFinalMilesL: hasUpToPeriodOp ? round2(existenciaSumL / 1000) : null,
    hasAnyOperations: gee.operations.length > 0,
  };
}

export interface GeeTarjetaConsumoStats {
  hasLinkedCard: boolean;
  linkedCardNumbers: string[];
  consumoLitros: number;
  consumoMilesL: number;
}

export function computeGeeTarjetaConsumoForPeriod(
  gee: GrupoElectrogenoPersistedState,
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2],
  year: number,
  month: number
): GeeTarjetaConsumoStats {
  const uniqueCardIds = Array.from(
    new Set(
      gee.generators
        .map((g) => (typeof g.tarjetaId === 'string' ? g.tarjetaId.trim() : ''))
        .filter((id) => id.length > 0)
    )
  );

  if (uniqueCardIds.length === 0) {
    return {
      hasLinkedCard: false,
      linkedCardNumbers: [],
      consumoLitros: 0,
      consumoMilesL: 0,
    };
  }

  const yearStr = String(year);
  const monthStr = String(month).padStart(2, '0');
  let consumoLitros = 0;
  const linkedCardNumbers: string[] = [];

  for (const cardId of uniqueCardIds) {
    const card = tarjetas.find((t) => t.id === cardId);
    if (!card) continue;
    linkedCardNumbers.push(card.numeroTarjeta);
    const fuel = combustibles.find((f) => f.id === card.combustibleId);
    if (!fuel) continue;
    const period = computeCardSubmayorPeriod(card, fuel, fuelMovements, yearStr, monthStr);
    consumoLitros = round2(consumoLitros + period.totalConsumosLitros);
  }

  return {
    hasLinkedCard: linkedCardNumbers.length > 0,
    linkedCardNumbers,
    consumoLitros,
    consumoMilesL: consumoLitros > 0 ? round2(consumoLitros / 1000) : 0,
  };
}

function getManualCol6FromRecord(
  record: Modelo5073EntregaRecord | undefined,
  fila: '140' | '220' | '970'
): number | null {
  if (!record) return null;
  const raw =
    fila === '140'
      ? record.saldoAnterior140Col6
      : fila === '220'
        ? record.saldoAnterior220Col6
        : record.saldoAnterior970Col6;
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? round2(raw) : null;
}

export interface Row140Flow {
  col1: number;
  col2: number;
  col3: number;
  col4: number;
  col5: number;
}

export function computeRow140FlowForPeriod(
  gee: GrupoElectrogenoPersistedState,
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2],
  year: number,
  month: number
): Row140Flow {
  const g = computeGeeStatsForPeriod(gee, year, month);
  const t = computeGeeTarjetaConsumoForPeriod(
    gee,
    combustibles,
    tarjetas,
    fuelMovements,
    year,
    month
  );
  // Col. 1 (Fila 140) = Col. 1 (Fila 970) = combustible abastecido GEE (Miles L)
  const col1 = g.abastecidoLitros > 0 ? round2(g.abastecidoMilesL) : 0;
  // Col. 3 (Fila 140) = Col. 3 (Fila 970) − Col. 9 (Fila 970)
  const col3Row970 = g.consumidoLitros > 0 ? round2(g.consumidoMilesL) : 0;
  const col9Row970 = t.hasLinkedCard && t.consumoLitros > 0 ? round2(t.consumoMilesL) : 0;
  const col3 =
    g.consumidoLitros > 0 || col9Row970 > 0 ? round2(col3Row970 - col9Row970) : 0;
  // Col. 2, 4 y 5 aún sin fuentes enlazadas (0)
  return { col1, col2: 0, col3, col4: 0, col5: 0 };
}

export function resolveCol6Inventory(
  fila: '140' | '220' | '970',
  targetYear: number,
  targetMonth: number,
  entregasByKey: Map<string, Modelo5073EntregaRecord>,
  gee: GrupoElectrogenoPersistedState,
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[] = [],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][] = [],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2] = []
): Col6Resolution {
  const targetKey = buildPeriodKey(targetYear, targetMonth);
  const targetManual = getManualCol6FromRecord(entregasByKey.get(targetKey), fila);

  // Para fila 970 (Diesel Total utilizado en GEE): saldo anterior + abastecimiento GEE - consumo GEE
  if (fila === '970') {
    const targetGee = computeGeeStatsForPeriod(gee, targetYear, targetMonth);

    if (targetManual !== null) {
      const value = round2(
        targetManual + targetGee.abastecidoMilesL - targetGee.consumidoMilesL
      );
      return {
        value,
        source: 'manual',
        saldoAnterior: targetManual,
        sourcePeriodKey: null,
        entradasMilesL: targetGee.abastecidoMilesL,
        salidasMilesL: targetGee.consumidoMilesL,
        tooltip: `Inventario Final GEE (Fila 970): ${targetManual.toFixed(2)} (base manual) + ${targetGee.abastecidoMilesL.toFixed(2)} (abast. GEE) − ${targetGee.consumidoMilesL.toFixed(2)} (consumo GEE) = ${value.toFixed(2)} Miles L`,
      };
    }

    const chain: { year: number; month: number; key: string; manual: number | null }[] = [];
    let cursor = getPrevPeriod(targetYear, targetMonth);
    let anchorFound = false;

    for (let step = 0; step < 36; step += 1) {
      const key = buildPeriodKey(cursor.year, cursor.month);
      const manual = getManualCol6FromRecord(entregasByKey.get(key), '970');
      chain.push({ year: cursor.year, month: cursor.month, key, manual });
      if (manual !== null) {
        anchorFound = true;
        break;
      }
      cursor = getPrevPeriod(cursor.year, cursor.month);
    }

    if (anchorFound) {
      let running = 0;
      let lastKey = '';
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        const item = chain[i];
        const saldoIn = item.manual !== null ? item.manual : running;
        const g = computeGeeStatsForPeriod(gee, item.year, item.month);
        running = round2(saldoIn + g.abastecidoMilesL - g.consumidoMilesL);
        lastKey = item.key;
      }
      const value = round2(running + targetGee.abastecidoMilesL - targetGee.consumidoMilesL);
      return {
        value,
        source: 'auto',
        saldoAnterior: running,
        sourcePeriodKey: lastKey,
        entradasMilesL: targetGee.abastecidoMilesL,
        salidasMilesL: targetGee.consumidoMilesL,
        tooltip: `Inventario Final GEE (Fila 970): ${running.toFixed(2)} (heredado ${formatPeriodShort(lastKey)}) + ${targetGee.abastecidoMilesL.toFixed(2)} (abast. GEE) − ${targetGee.consumidoMilesL.toFixed(2)} (consumo GEE) = ${value.toFixed(2)} Miles L`,
      };
    }

    if (targetGee.existenciaFinalMilesL !== null) {
      return {
        value: targetGee.existenciaFinalMilesL,
        source: 'gee_chain',
        saldoAnterior: null,
        sourcePeriodKey: null,
        entradasMilesL: targetGee.abastecidoMilesL,
        salidasMilesL: targetGee.consumidoMilesL,
        tooltip: `Inventario Final GEE (Fila 970): existencia final acumulada en Grupo Electrógeno = ${targetGee.existenciaFinalMilesL.toFixed(2)} Miles L`,
      };
    }

    return {
      value: null,
      source: 'missing',
      saldoAnterior: null,
      sourcePeriodKey: null,
      entradasMilesL: 0,
      salidasMilesL: 0,
      tooltip: '',
    };
  }

  // Para fila 140 (Diesel Regular): Col. 6 mes anterior + Col. 1 + Col. 2 − Col. 3 − Col. 4 − Col. 5
  if (fila === '140') {
    const targetFlow = computeRow140FlowForPeriod(
      gee,
      combustibles,
      tarjetas,
      fuelMovements,
      targetYear,
      targetMonth
    );
    const entradas = round2(targetFlow.col1 + targetFlow.col2);
    const salidas = round2(targetFlow.col3 + targetFlow.col4 + targetFlow.col5);

    const buildRow140Tooltip = (base: number, origin: string, total: number) =>
      `Inventario Final (Fila 140): ${base.toFixed(2)} (${origin}) + ${targetFlow.col1.toFixed(2)} (Col. 1) + ${targetFlow.col2.toFixed(2)} (Col. 2) − ${targetFlow.col3.toFixed(2)} (Col. 3) − ${targetFlow.col4.toFixed(2)} (Col. 4) − ${targetFlow.col5.toFixed(2)} (Col. 5) = ${total.toFixed(2)} Miles L`;

    if (targetManual !== null) {
      const value = round2(targetManual + entradas - salidas);
      return {
        value,
        source: 'manual',
        saldoAnterior: targetManual,
        sourcePeriodKey: null,
        entradasMilesL: entradas,
        salidasMilesL: salidas,
        tooltip: buildRow140Tooltip(targetManual, 'base manual', value),
      };
    }

    const chain: { year: number; month: number; key: string; manual: number | null }[] = [];
    let cursor = getPrevPeriod(targetYear, targetMonth);
    let anchorFound = false;

    for (let step = 0; step < 36; step += 1) {
      const key = buildPeriodKey(cursor.year, cursor.month);
      const manual = getManualCol6FromRecord(entregasByKey.get(key), '140');
      chain.push({ year: cursor.year, month: cursor.month, key, manual });
      if (manual !== null) {
        anchorFound = true;
        break;
      }
      cursor = getPrevPeriod(cursor.year, cursor.month);
    }

    if (anchorFound) {
      let running = 0;
      let lastKey = '';
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        const item = chain[i];
        const saldoIn = item.manual !== null ? item.manual : running;
        const flow = computeRow140FlowForPeriod(
          gee,
          combustibles,
          tarjetas,
          fuelMovements,
          item.year,
          item.month
        );
        running = round2(saldoIn + flow.col1 + flow.col2 - flow.col3 - flow.col4 - flow.col5);
        lastKey = item.key;
      }
      const value = round2(running + entradas - salidas);
      return {
        value,
        source: 'auto',
        saldoAnterior: running,
        sourcePeriodKey: lastKey,
        entradasMilesL: entradas,
        salidasMilesL: salidas,
        tooltip: buildRow140Tooltip(running, `heredado ${formatPeriodShort(lastKey)}`, value),
      };
    }

    return {
      value: null,
      source: 'missing',
      saldoAnterior: null,
      sourcePeriodKey: null,
      entradasMilesL: 0,
      salidasMilesL: 0,
      tooltip: '',
    };
  }

  // Para fila 220: se arrastra el inventario físico registrado en Datos históricos
  const note = 'Base de Datos históricos (sin módulo de lubricantes todavía).';

  if (targetManual !== null) {
    return {
      value: targetManual,
      source: 'manual',
      saldoAnterior: targetManual,
      sourcePeriodKey: null,
      entradasMilesL: 0,
      salidasMilesL: 0,
      tooltip: `Inventario Final (Fila ${fila}): ${targetManual.toFixed(2)} Miles L. ${note}`,
    };
  }

  let cursor = getPrevPeriod(targetYear, targetMonth);
  for (let step = 0; step < 36; step += 1) {
    const key = buildPeriodKey(cursor.year, cursor.month);
    const manual = getManualCol6FromRecord(entregasByKey.get(key), fila);
    if (manual !== null) {
      return {
        value: manual,
        source: 'auto',
        saldoAnterior: manual,
        sourcePeriodKey: key,
        entradasMilesL: 0,
        salidasMilesL: 0,
        tooltip: `Inventario Final (Fila ${fila}): ${manual.toFixed(2)} Miles L (heredado de ${formatPeriodShort(key)}). ${note}`,
      };
    }
    cursor = getPrevPeriod(cursor.year, cursor.month);
  }

  return {
    value: null,
    source: 'missing',
    saldoAnterior: null,
    sourcePeriodKey: null,
    entradasMilesL: 0,
    salidasMilesL: 0,
    tooltip: '',
  };
}

export function resolveCol14ForRow(params: {
  fila: Modelo5073AcumuladoFila;
  year: number;
  month: number;
  acumuladoByKey: Map<string, Modelo5073AcumuladoAnteriorRecord>;
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[];
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][];
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2];
  serviciosElectricos: readonly ServicioElectricoRecord[];
  electricidadReadings: AutolecturaRecord[];
  gee: GrupoElectrogenoPersistedState;
}): Col14Resolution {
  const {
    fila,
    year,
    month,
    acumuladoByKey,
    combustibles,
    tarjetas,
    fuelMovements,
    serviciosElectricos,
    electricidadReadings,
    gee,
  } = params;

  const meta = MODELO_5073_ACUMULADO_ANTERIOR_FILAS.find((f) => f.fila === fila);
  const um = meta?.um ?? '';
  const rec = acumuladoByKey.get(buildAcumuladoAnteriorKey(year, fila));
  const currentMonthKey = `m${String(month).padStart(2, '0')}` as Modelo5073MonthKey;
  const savedCurrent = rec?.[currentMonthKey];
  const hasSavedCurrent = typeof savedCurrent === 'number' && Number.isFinite(savedCurrent);

  // Filas de estado instantáneo (no se acumulan mes a mes)
  if (fila === '954') {
    const stats = computeGeeStatsForPeriod(gee, year, month);
    if (stats.cantidadActivos > 0) {
      return {
        value: stats.cantidadActivos,
        source: 'live_snapshot',
        anchorMonth: null,
        anchorValue: null,
        periodDelta: stats.cantidadActivos,
        tooltip: `Cantidad de grupos electrógenos activos/operativos: ${stats.cantidadActivos} ${um}`,
      };
    }
    if (hasSavedCurrent) {
      return {
        value: savedCurrent,
        source: 'historical_fallback',
        anchorMonth: month,
        anchorValue: savedCurrent,
        periodDelta: 0,
        tooltip: `Valor guardado en Datos históricos (${year}): ${savedCurrent.toFixed(2)} ${um}`,
      };
    }
    return { value: null, source: 'missing', anchorMonth: null, anchorValue: null, periodDelta: 0, tooltip: '' };
  }

  if (fila === '958') {
    const stats = computeGeeStatsForPeriod(gee, year, month);
    if (stats.potenciaInstaladaMw > 0) {
      return {
        value: stats.potenciaInstaladaMw,
        source: 'live_snapshot',
        anchorMonth: null,
        anchorValue: null,
        periodDelta: stats.potenciaInstaladaMw,
        tooltip: `Potencia instalada GEE (Σ kVA ÷ 1 000): ${stats.potenciaInstaladaMw.toFixed(2)} ${um}`,
      };
    }
    if (hasSavedCurrent) {
      return {
        value: savedCurrent,
        source: 'historical_fallback',
        anchorMonth: month,
        anchorValue: savedCurrent,
        periodDelta: 0,
        tooltip: `Valor guardado en Datos históricos (${year}): ${savedCurrent.toFixed(2)} ${um}`,
      };
    }
    return { value: null, source: 'missing', anchorMonth: null, anchorValue: null, periodDelta: 0, tooltip: '' };
  }

  // Obtener consumo real de un mes específico del mismo año
  const getMonthlyValue = (m: number): number | null => {
    if (fila === '041') {
      return round2(computeConsumoForPeriod(combustibles, tarjetas, fuelMovements, year, m).gasolinaMilesL);
    }
    if (fila === '042') {
      return round2(computeConsumoForPeriod(combustibles, tarjetas, fuelMovements, year, m).gasolinaEspecialMilesL);
    }
    if (fila === '140' || fila === '920') {
      return round2(computeConsumoForPeriod(combustibles, tarjetas, fuelMovements, year, m).dieselMilesL);
    }
    if (fila === '950') {
      return computeElectricidadConsumoMwhForPeriod(serviciosElectricos, electricidadReadings, year, m);
    }
    if (fila === '960') {
      return computeGeeStatsForPeriod(gee, year, m).energiaGeneradaMwh;
    }
    if (fila === '970') {
      return computeGeeStatsForPeriod(gee, year, m).consumidoMilesL;
    }
    // Fila 220 (Aceite lubricante motor): sin módulo de origen todavía
    return null;
  };

  // Buscar último mes anterior del mismo año guardado en Datos históricos (ancla acumulada)
  let anchorMonth: number | null = null;
  let anchorValue: number | null = null;
  for (let m = month - 1; m >= 1; m -= 1) {
    const mk = `m${String(m).padStart(2, '0')}` as Modelo5073MonthKey;
    const val = rec?.[mk];
    if (typeof val === 'number' && Number.isFinite(val)) {
      anchorMonth = m;
      anchorValue = round2(val);
      break;
    }
  }

  if (fila === '220') {
    if (hasSavedCurrent) {
      return {
        value: savedCurrent,
        source: 'historical_fallback',
        anchorMonth: month,
        anchorValue: savedCurrent,
        periodDelta: 0,
        tooltip: `Acumulado guardado en Datos históricos (${month}/${year}): ${savedCurrent.toFixed(2)} ${um}`,
      };
    }
    if (anchorMonth !== null && anchorValue !== null) {
      return {
        value: anchorValue,
        source: 'anchored',
        anchorMonth,
        anchorValue,
        periodDelta: 0,
        tooltip: `Acumulado arrastrado desde ${String(anchorMonth).padStart(2, '0')}/${year} (sin módulo de lubricantes todavía): ${anchorValue.toFixed(2)} ${um}`,
      };
    }
    return { value: null, source: 'missing', anchorMonth: null, anchorValue: null, periodDelta: 0, tooltip: '' };
  }

  const startMonth = anchorMonth !== null ? anchorMonth + 1 : 1;
  let periodDelta = 0;
  for (let m = startMonth; m <= month; m += 1) {
    periodDelta = round2(periodDelta + (getMonthlyValue(m) ?? 0));
  }

  if (anchorMonth !== null && anchorValue !== null) {
    const total = round2(anchorValue + periodDelta);
    const sourceLabel =
      fila === '950'
        ? 'Electricidad'
        : fila === '960' || fila === '970'
          ? 'Grupo Electrógeno'
          : 'Resumen (tarjetas)';
    return {
      value: total,
      source: 'anchored',
      anchorMonth,
      anchorValue,
      periodDelta,
      tooltip: `Consumo Acumulado REAL (Fila ${fila}): ${anchorValue.toFixed(2)} (acumulado hasta ${String(anchorMonth).padStart(2, '0')}/${year}) + ${periodDelta.toFixed(2)} (${sourceLabel}) = ${total.toFixed(2)} ${um}`,
    };
  }

  if (periodDelta > 0) {
    const sourceLabel =
      fila === '950'
        ? 'Electricidad'
        : fila === '960' || fila === '970'
          ? 'Grupo Electrógeno'
          : 'Resumen (tarjetas)';
    return {
      value: periodDelta,
      source: 'calculated',
      anchorMonth: null,
      anchorValue: null,
      periodDelta,
      tooltip: `Consumo Acumulado REAL (Fila ${fila}): suma ${startMonth === month ? `${String(month).padStart(2, '0')}/${year}` : `01–${String(month).padStart(2, '0')}/${year}`} desde ${sourceLabel} = ${periodDelta.toFixed(2)} ${um}`,
    };
  }

  if (hasSavedCurrent) {
    return {
      value: savedCurrent,
      source: 'historical_fallback',
      anchorMonth: month,
      anchorValue: savedCurrent,
      periodDelta: 0,
      tooltip: `Valor guardado en Datos históricos (${String(month).padStart(2, '0')}/${year}): ${savedCurrent.toFixed(2)} ${um}`,
    };
  }

  return {
    value: null,
    source: 'missing',
    anchorMonth: null,
    anchorValue: null,
    periodDelta: 0,
    tooltip: '',
  };
}
