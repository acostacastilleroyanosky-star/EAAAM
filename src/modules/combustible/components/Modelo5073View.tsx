import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  History,
  Info,
  Loader2,
  Lock,
  LockOpen,
  Printer,
  Settings2,
  X,
} from 'lucide-react';
import { ClosedPeriodBanner } from '../../../components/ui/ClosedPeriodBanner';
import { useAppData } from '../../../context/AppDataContext';
import { getLockedPeriodForYearMonth } from '../../../types/periodos';
import {
  subscribeBoletasAsignacion,
  type BoletaAsignacionRecord,
} from '../../../services/boletaAsignacionRepository';
import { round2 } from '../../../services/combustibleEngine';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import { recordAuditSafely } from '../../../services/auditRepository';
import {
  buildAcumuladoAnteriorKey,
  buildPeriodKey,
  closeModelo5073MonthBatchDb,
  deleteModelo5073ConfigVersionDb,
  moveOrCopyModelo5073AcumuladoMonthDb,
  reopenModelo5073MonthDb,
  resolveModelo5073ConfigForPeriod,
  saveModelo5073AcumuladoAnteriorBatchDb,
  saveModelo5073ConfigVersionDb,
  saveModelo5073EntregaDb,
  subscribeModelo5073AcumuladoAnterior,
  subscribeModelo5073ConfigVersions,
  subscribeModelo5073Entregas,
  type Modelo5073AcumuladoAnteriorRecord,
  type Modelo5073ConfigVersionRecord,
  type Modelo5073EntregaRecord,
  type Modelo5073MonthValues,
  type Modelo5073TipoCentro,
} from '../../../services/modelo5073Repository';
import { downloadSafeCsv } from '../../../utils/exportSanitize';
import { formatNumber } from '../../../utils/numberFormat';
import { Modelo5073CierreModal } from './Modelo5073CierreModal';
import { Modelo5073ConfigModal } from './Modelo5073ConfigModal';
import { Modelo5073HistoricoModal } from './Modelo5073HistoricoModal';
import {
  computeAsignadoForPeriod,
  computeConsumoForPeriod,
  computeGeeStatsForPeriod,
  computeGeeTarjetaConsumoForPeriod,
  formatPeriodShort,
  getPrevPeriod,
  resolveCol14ForRow,
  resolveCol6Inventory,
  resolveSaldoAndCol11,
  type Col11Resolution,
  type Col14Resolution,
  type Col6Resolution,
} from './modelo5073Calculations';
import {
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS,
  MODELO_5073_COLUMNS,
  MODELO_5073_METADATA,
  MODELO_5073_MONTHS,
  MODELO_5073_ROWS,
  MODELO_5073_SALDOS_ANTERIORES_FIELDS,
  MODELO_5073_SIGNATORIES,
  type Modelo5073AcumuladoFila,
  type Modelo5073MonthKey,
  type Modelo5073SaldoAnteriorKey,
} from './modelo5073Config';

function getNextPeriod(year: number, month: number): { year: number; month: number } {
  if (month >= 12) return { year: year + 1, month: 1 };
  return { year, month: month + 1 };
}

function parseDisplayedNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? round2(num) : null;
}

function formatIsoDateTime(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface Modelo5073ViewProps {
  readOnly?: boolean;
  isAdmin?: boolean;
  currentUserLabel?: string;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function Modelo5073View({
  readOnly = false,
  isAdmin = false,
  currentUserLabel = 'Usuario EAAAM',
  onNotify,
}: Modelo5073ViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>(String(currentYear));
  const [selectedMonth, setSelectedMonth] = useState<string>(
    String(now.getMonth() + 1).padStart(2, '0')
  );

  const { catalogs, fuelMovements, electricidadReadings, grupoElectrogeno, periodosCerrados } = useAppData();

  const lockedAccountingPeriod = useMemo(
    () =>
      getLockedPeriodForYearMonth(
        periodosCerrados,
        'control_combustible',
        Number(selectedYear),
        Number(selectedMonth)
      ),
    [periodosCerrados, selectedYear, selectedMonth]
  );
  const [configVersions, setConfigVersions] = useState<Modelo5073ConfigVersionRecord[]>([]);
  const [entregas, setEntregas] = useState<Modelo5073EntregaRecord[]>([]);
  const [acumuladoAnterior, setAcumuladoAnterior] = useState<Modelo5073AcumuladoAnteriorRecord[]>(
    []
  );
  const [boletas, setBoletas] = useState<BoletaAsignacionRecord[]>([]);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [historicoModalOpen, setHistoricoModalOpen] = useState(false);
  const [cierreModalMode, setCierreModalMode] = useState<'close' | 'reopen' | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [deletingVersionId, setDeletingVersionId] = useState<string | null>(null);
  const [savingEntrega, setSavingEntrega] = useState(false);
  const [savingCierre, setSavingCierre] = useState(false);
  const [savingSaldos, setSavingSaldos] = useState(false);
  const [savingAnioAnterior, setSavingAnioAnterior] = useState(false);
  const [movingAcumulado, setMovingAcumulado] = useState(false);
  const [clearingPeriodKey, setClearingPeriodKey] = useState<string | null>(null);

  useEffect(() => {
    const unsubConfig = subscribeModelo5073ConfigVersions(
      (list) => setConfigVersions(list),
      (err) => {
        onNotify(
          'Error al cargar configuración 5073',
          formatReadableFirebaseError(err, 'No se pudo leer el historial de configuraciones.'),
          'error'
        );
      }
    );
    const unsubEntregas = subscribeModelo5073Entregas(
      (list) => setEntregas(list),
      (err) => {
        onNotify(
          'Error al cargar fechas de entrega 5073',
          formatReadableFirebaseError(err, 'No se pudieron leer las fechas de entrega.'),
          'error'
        );
      }
    );
    const unsubAcum = subscribeModelo5073AcumuladoAnterior(
      (list) => setAcumuladoAnterior(list),
      (err) => {
        onNotify(
          'Error al cargar acumulados del año anterior',
          formatReadableFirebaseError(
            err,
            'No se pudieron leer los consumos acumulados históricos del Modelo 5073.'
          ),
          'error'
        );
      }
    );
    const unsubBoletas = subscribeBoletasAsignacion(
      (list) => setBoletas(list),
      (err) => {
        onNotify(
          'Error al cargar asignaciones para el 5073',
          formatReadableFirebaseError(
            err,
            'No se pudieron leer las asignaciones de Distribuciones.'
          ),
          'error'
        );
      }
    );
    return () => {
      unsubConfig();
      unsubEntregas();
      unsubAcum();
      unsubBoletas();
    };
  }, [onNotify]);

  const yearOptions = useMemo(() => {
    const years: string[] = [];
    const startYear = Math.min(2020, currentYear - 5);
    const endYear = currentYear + 2;
    for (let y = endYear; y >= startYear; y -= 1) {
      years.push(String(y));
    }
    return years;
  }, [currentYear]);

  const selectedMonthLabel = useMemo(
    () =>
      MODELO_5073_MONTHS.find((m) => m.value === selectedMonth)?.label ?? 'Noviembre',
    [selectedMonth]
  );

  const periodKey = buildPeriodKey(selectedYear, selectedMonth);

  const entregasByKey = useMemo(
    () => new Map(entregas.map((e) => [e.id, e])),
    [entregas]
  );

  const currentEntrega = entregasByKey.get(periodKey) ?? null;
  const isCurrentMonthClosed = currentEntrega?.cerrado === true;

  const nextPeriod = useMemo(
    () => getNextPeriod(Number(selectedYear), Number(selectedMonth)),
    [selectedYear, selectedMonth]
  );
  const nextPeriodKey = buildPeriodKey(nextPeriod.year, nextPeriod.month);
  const nextEntrega = entregasByKey.get(nextPeriodKey) ?? null;
  const nextMonthLabel = useMemo(() => {
    const mStr = String(nextPeriod.month).padStart(2, '0');
    return MODELO_5073_MONTHS.find((m) => m.value === mStr)?.label ?? mStr;
  }, [nextPeriod.month]);

  const deliveryDate = currentEntrega?.fechaEntrega ?? '';

  const acumuladoByKey = useMemo(
    () => new Map(acumuladoAnterior.map((r) => [r.id, r])),
    [acumuladoAnterior]
  );

  const acumuladoMetaByFila = useMemo(
    () => new Map(MODELO_5073_ACUMULADO_ANTERIOR_FILAS.map((f) => [f.fila, f])),
    []
  );

  const deliveryParts = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
      return { day: '', month: '', year: '' };
    }
    return {
      year: deliveryDate.slice(0, 4),
      month: deliveryDate.slice(5, 7),
      day: deliveryDate.slice(8, 10),
    };
  }, [deliveryDate]);

  // Resolver datos institucionales y firmantes SIN efecto retroactivo
  const effectiveConfig = useMemo(
    () =>
      resolveModelo5073ConfigForPeriod(
        configVersions,
        Number(selectedYear),
        Number(selectedMonth),
        deliveryDate
      ),
    [configVersions, selectedYear, selectedMonth, deliveryDate]
  );

  const resolvedCentro =
    effectiveConfig?.centroInformante || MODELO_5073_METADATA.centroInformante;
  const resolvedCodigo =
    effectiveConfig?.codigoCentroInformante || MODELO_5073_METADATA.codigoCentroInformante;
  const resolvedTipo: Modelo5073TipoCentro = effectiveConfig?.tipoCentro ?? 'consumidor';
  const resolvedSignatories: readonly string[] = [
    effectiveConfig?.directorAreaEnergetica ?? '',
    effectiveConfig?.directorEconomico ?? '',
    effectiveConfig?.directorGeneral ?? '',
  ];

  const fuelNameById = useMemo(
    () => new Map(catalogs.combustible.map((c) => [c.id, c.nombre])),
    [catalogs.combustible]
  );

  // Asignado en el mes (Columna 7) desde Distribuciones / Asignaciones, en Miles de Litros (÷ 1000)
  const asignadoCol7 = useMemo(
    () =>
      computeAsignadoForPeriod(
        boletas,
        fuelNameById,
        Number(selectedYear),
        Number(selectedMonth)
      ),
    [boletas, fuelNameById, selectedYear, selectedMonth]
  );

  // Consumo total en el mes (Columna 9) desde el mismo cálculo del módulo Resumen, en Miles de Litros (÷ 1000)
  const consumoCol9 = useMemo(
    () =>
      computeConsumoForPeriod(
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements,
        Number(selectedYear),
        Number(selectedMonth)
      ),
    [catalogs.combustible, catalogs.tarjetas, fuelMovements, selectedYear, selectedMonth]
  );

  // Saldo Final (Columna 11) = Saldo Final mes anterior + Columna 7 − Columna 9 (en Miles L)
  const col11Gasolina = useMemo(
    () =>
      resolveSaldoAndCol11(
        'gasolina',
        Number(selectedYear),
        Number(selectedMonth),
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      ),
    [
      selectedYear,
      selectedMonth,
      entregasByKey,
      boletas,
      fuelNameById,
      catalogs.combustible,
      catalogs.tarjetas,
      fuelMovements,
    ]
  );

  const col11GasolinaEspecial = useMemo(
    () =>
      resolveSaldoAndCol11(
        'gasolina_especial',
        Number(selectedYear),
        Number(selectedMonth),
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      ),
    [
      selectedYear,
      selectedMonth,
      entregasByKey,
      boletas,
      fuelNameById,
      catalogs.combustible,
      catalogs.tarjetas,
      fuelMovements,
    ]
  );

  const col11Diesel = useMemo(
    () =>
      resolveSaldoAndCol11(
        'diesel',
        Number(selectedYear),
        Number(selectedMonth),
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      ),
    [
      selectedYear,
      selectedMonth,
      entregasByKey,
      boletas,
      fuelNameById,
      catalogs.combustible,
      catalogs.tarjetas,
      fuelMovements,
    ]
  );

  // Estadísticas mensuales de Grupo Electrógeno (incluye combustible abastecido y consumido en Resumen acumulativo)
  const geeStatsForPeriod = useMemo(
    () =>
      computeGeeStatsForPeriod(
        grupoElectrogeno,
        Number(selectedYear),
        Number(selectedMonth)
      ),
    [grupoElectrogeno, selectedYear, selectedMonth]
  );

  // Consumo mensual de la tarjeta magnética asociada al GEE (Columna 9, Fila 970)
  const geeTarjetaCol9 = useMemo(
    () =>
      computeGeeTarjetaConsumoForPeriod(
        grupoElectrogeno,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements,
        Number(selectedYear),
        Number(selectedMonth)
      ),
    [
      grupoElectrogeno,
      catalogs.combustible,
      catalogs.tarjetas,
      fuelMovements,
      selectedYear,
      selectedMonth,
    ]
  );

  // Inventario Final (Columna 6) para filas 140, 220 y 970
  const col6Map = useMemo(() => {
    const y = Number(selectedYear);
    const m = Number(selectedMonth);
    const map = new Map<string, Col6Resolution>();
    for (const fila of ['140', '220', '970'] as const) {
      map.set(
        fila,
        resolveCol6Inventory(
          fila,
          y,
          m,
          entregasByKey,
          grupoElectrogeno,
          catalogs.combustible,
          catalogs.tarjetas,
          fuelMovements
        )
      );
    }
    return map;
  }, [
    selectedYear,
    selectedMonth,
    entregasByKey,
    grupoElectrogeno,
    catalogs.combustible,
    catalogs.tarjetas,
    fuelMovements,
  ]);

  // Consumo Acumulado REAL (Columna 14) para las 10 filas configuradas
  const col14Map = useMemo(() => {
    const y = Number(selectedYear);
    const m = Number(selectedMonth);
    const map = new Map<Modelo5073AcumuladoFila, Col14Resolution>();
    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      map.set(
        row.fila,
        resolveCol14ForRow({
          fila: row.fila,
          year: y,
          month: m,
          acumuladoByKey,
          combustibles: catalogs.combustible,
          tarjetas: catalogs.tarjetas,
          fuelMovements,
          serviciosElectricos: catalogs.servicios_electricos,
          electricidadReadings,
          gee: grupoElectrogeno,
        })
      );
    }
    return map;
  }, [
    selectedYear,
    selectedMonth,
    acumuladoByKey,
    catalogs.combustible,
    catalogs.tarjetas,
    catalogs.servicios_electricos,
    fuelMovements,
    electricidadReadings,
    grupoElectrogeno,
  ]);

  const formatCol11Tooltip = (label: string, res: Col11Resolution): string => {
    if (res.saldoAnterior === null || res.col11 === null) return '';
    const originText =
      res.saldoSource === 'manual'
        ? 'manual'
        : `heredado de ${formatPeriodShort(res.sourcePeriodKey)}`;
    return `Saldo Final ${label} (${selectedMonthLabel} ${selectedYear}): ${res.saldoAnterior.toFixed(2)} (${originText}) + ${res.col7MilesL.toFixed(2)} (Col. 7) − ${res.col9MilesL.toFixed(2)} (Col. 9) = ${res.col11.toFixed(2)} Miles L`;
  };

  const getDataCellDisplay = (
    fila: string,
    colNum: number
  ): { text: string; title?: string; isNegative?: boolean } => {
    if (
      colNum === 1 &&
      (fila === '140' || fila === '970') &&
      geeStatsForPeriod.abastecidoLitros > 0
    ) {
      const formatted = geeStatsForPeriod.abastecidoMilesL.toFixed(2);
      const sourceNote =
        fila === '140'
          ? `Mismo valor que Col. 1, Fila 970 · Abastecido GEE (${selectedMonthLabel} ${selectedYear}): ${formatNumber(geeStatsForPeriod.abastecidoLitros)} L ÷ 1 000 = ${formatted} Miles L (Grupo Electrógeno / Resumen acumulativo)`
          : `Compras a CUPET / Abastecido GEE (${selectedMonthLabel} ${selectedYear}): ${formatNumber(geeStatsForPeriod.abastecidoLitros)} L ÷ 1 000 = ${formatted} Miles L (Grupo Electrógeno / Resumen acumulativo)`;
      return {
        text: formatted,
        title: sourceNote,
      };
    }
    if (colNum === 3 && fila === '970' && geeStatsForPeriod.consumidoLitros > 0) {
      const formatted = geeStatsForPeriod.consumidoMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Consumo Directo GEE (${selectedMonthLabel} ${selectedYear}): ${formatNumber(geeStatsForPeriod.consumidoLitros)} L ÷ 1 000 = ${formatted} Miles L (Grupo Electrógeno / Resumen acumulativo)`,
      };
    }
    if (colNum === 3 && fila === '140') {
      const col3Row970 =
        geeStatsForPeriod.consumidoLitros > 0
          ? round2(geeStatsForPeriod.consumidoMilesL)
          : 0;
      const col9Row970 =
        geeTarjetaCol9.hasLinkedCard && geeTarjetaCol9.consumoLitros > 0
          ? round2(geeTarjetaCol9.consumoMilesL)
          : 0;
      if (geeStatsForPeriod.consumidoLitros > 0 || col9Row970 > 0) {
        const diff = round2(col3Row970 - col9Row970);
        return {
          text: diff.toFixed(2),
          title: `Consumo Directo (Fila 140): ${col3Row970.toFixed(2)} (Col. 3, Fila 970) − ${col9Row970.toFixed(2)} (Col. 9, Fila 970) = ${diff.toFixed(2)} Miles L`,
          isNegative: diff < 0,
        };
      }
    }
    if (colNum === 6 && (fila === '140' || fila === '220' || fila === '970')) {
      const res = col6Map.get(fila);
      if (res && res.value !== null) {
        return {
          text: res.value.toFixed(2),
          title: res.tooltip,
          isNegative: res.value < 0,
        };
      }
    }
    if (colNum === 7 && fila === '041' && asignadoCol7.gasolinaLitros > 0) {
      const formatted = asignadoCol7.gasolinaMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Asignado ${selectedMonthLabel} ${selectedYear}: ${formatNumber(asignadoCol7.gasolinaLitros)} L ÷ 1 000 = ${formatted} Miles L (Distribuciones / Asignaciones)`,
      };
    }
    if (colNum === 7 && fila === '042' && asignadoCol7.gasolinaEspecialLitros > 0) {
      const formatted = asignadoCol7.gasolinaEspecialMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Asignado ${selectedMonthLabel} ${selectedYear}: ${formatNumber(asignadoCol7.gasolinaEspecialLitros)} L ÷ 1 000 = ${formatted} Miles L (Distribuciones / Asignaciones)`,
      };
    }
    if (colNum === 7 && fila === '140' && asignadoCol7.dieselLitros > 0) {
      const formatted = asignadoCol7.dieselMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Asignado ${selectedMonthLabel} ${selectedYear}: ${formatNumber(asignadoCol7.dieselLitros)} L ÷ 1 000 = ${formatted} Miles L (Distribuciones / Asignaciones)`,
      };
    }
    if (colNum === 9 && fila === '041' && consumoCol9.gasolinaLitros > 0) {
      const formatted = consumoCol9.gasolinaMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Consumo ${selectedMonthLabel} ${selectedYear}: ${formatNumber(consumoCol9.gasolinaLitros)} L ÷ 1 000 = ${formatted} Miles L (Resumen — Gasolina Regular)`,
      };
    }
    if (colNum === 9 && fila === '042' && consumoCol9.gasolinaEspecialLitros > 0) {
      const formatted = consumoCol9.gasolinaEspecialMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Consumo ${selectedMonthLabel} ${selectedYear}: ${formatNumber(consumoCol9.gasolinaEspecialLitros)} L ÷ 1 000 = ${formatted} Miles L (Resumen — Gasolina Especial)`,
      };
    }
    if (colNum === 9 && fila === '140' && consumoCol9.dieselLitros > 0) {
      const formatted = consumoCol9.dieselMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Consumo ${selectedMonthLabel} ${selectedYear}: ${formatNumber(consumoCol9.dieselLitros)} L ÷ 1 000 = ${formatted} Miles L (Resumen — Diésel)`,
      };
    }
    if (
      colNum === 9 &&
      fila === '970' &&
      geeTarjetaCol9.hasLinkedCard &&
      geeTarjetaCol9.consumoLitros > 0
    ) {
      const formatted = geeTarjetaCol9.consumoMilesL.toFixed(2);
      const cardsLabel = geeTarjetaCol9.linkedCardNumbers.join(', ');
      return {
        text: formatted,
        title: `Consumo tarjeta asociada al GEE (${cardsLabel} · ${selectedMonthLabel} ${selectedYear}): ${formatNumber(geeTarjetaCol9.consumoLitros)} L ÷ 1 000 = ${formatted} Miles L`,
      };
    }
    if (colNum === 11 && fila === '041' && col11Gasolina.col11 !== null) {
      return {
        text: col11Gasolina.col11.toFixed(2),
        title: formatCol11Tooltip('Gasolina Regular', col11Gasolina),
        isNegative: col11Gasolina.col11 < 0,
      };
    }
    if (colNum === 11 && fila === '042' && col11GasolinaEspecial.col11 !== null) {
      return {
        text: col11GasolinaEspecial.col11.toFixed(2),
        title: formatCol11Tooltip('Gasolina Especial', col11GasolinaEspecial),
        isNegative: col11GasolinaEspecial.col11 < 0,
      };
    }
    if (colNum === 11 && fila === '140' && col11Diesel.col11 !== null) {
      return {
        text: col11Diesel.col11.toFixed(2),
        title: formatCol11Tooltip('Diésel Regular', col11Diesel),
        isNegative: col11Diesel.col11 < 0,
      };
    }
    if (colNum === 14) {
      const meta = acumuladoMetaByFila.get(fila as Modelo5073AcumuladoFila);
      if (meta) {
        const res = col14Map.get(meta.fila);
        if (res && res.value !== null) {
          return {
            text: res.value.toFixed(2),
            title: res.tooltip,
            isNegative: res.value < 0,
          };
        }
      }
    }
    if (colNum === 15) {
      const meta = acumuladoMetaByFila.get(fila as Modelo5073AcumuladoFila);
      if (meta) {
        const prevYear = Number(selectedYear) - 1;
        const rec = acumuladoByKey.get(buildAcumuladoAnteriorKey(prevYear, fila));
        const monthKey = `m${selectedMonth}` as Modelo5073MonthKey;
        const val = rec?.[monthKey];
        if (typeof val === 'number' && Number.isFinite(val)) {
          return {
            text: val.toFixed(2),
            title: `Consumo acumulado ${selectedMonthLabel} ${prevYear} (Año anterior · Datos históricos): ${val.toFixed(2)} ${meta.um}`,
          };
        }
      }
    }
    return { text: '' };
  };

  const getCellDisplay = (
    fila: string,
    colNum: number
  ): { text: string; title?: string; isNegative?: boolean } => {
    if (fila === '999') {
      let sum = 0;
      let count = 0;
      for (const r of MODELO_5073_ROWS) {
        if (r.kind !== 'data' || r.blockedColumns.includes(colNum)) continue;
        const parsed = parseDisplayedNumber(getDataCellDisplay(r.fila, colNum).text);
        if (parsed !== null) {
          sum += parsed;
          count += 1;
        }
      }
      if (count === 0) return { text: '' };
      const total = round2(sum);
      return {
        text: total.toFixed(2),
        title: `Suma de control Columna ${colNum} (${count} ${count === 1 ? 'fila con dato' : 'filas con datos'}): ${total.toFixed(2)}`,
        isNegative: total < 0,
      };
    }
    return getDataCellDisplay(fila, colNum);
  };

  const handleDeliveryDateChange = async (nextDate: string) => {
    if (readOnly || isCurrentMonthClosed) return;
    setSavingEntrega(true);
    try {
      await saveModelo5073EntregaDb({
        year: Number(selectedYear),
        month: Number(selectedMonth),
        fechaEntrega: nextDate,
        existingRecord: currentEntrega,
        updatedBy: currentUserLabel,
      });
      recordAuditSafely({
        action: 'EDITAR',
        module: 'control_combustible',
        entity: 'Modelo 5073-09 · Entrega',
        recordId: buildPeriodKey(Number(selectedYear), Number(selectedMonth)),
        summary: nextDate
          ? `Fecha de entrega ${nextDate} (${selectedMonthLabel} ${selectedYear})`
          : `Fecha de entrega limpiada (${selectedMonthLabel} ${selectedYear})`,
        actorName: currentUserLabel,
        metadata: { year: Number(selectedYear), month: Number(selectedMonth), fechaEntrega: nextDate },
      });
      onNotify(
        nextDate ? 'Fecha de entrega guardada' : 'Fecha de entrega limpiada',
        nextDate
          ? `Se registró la entrega ${nextDate} para ${selectedMonthLabel} ${selectedYear}.`
          : `Se quitó la fecha de entrega de ${selectedMonthLabel} ${selectedYear}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar fecha de entrega',
        formatReadableFirebaseError(err, 'No se pudo actualizar la fecha en Firebase.'),
        'error'
      );
    } finally {
      setSavingEntrega(false);
    }
  };

  const resolveAutoStatusForTarget = useMemo(
    () => (targetYear: number, targetMonth: number) => {
      const col041 = resolveSaldoAndCol11(
        'gasolina',
        targetYear,
        targetMonth,
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      );
      const col042 = resolveSaldoAndCol11(
        'gasolina_especial',
        targetYear,
        targetMonth,
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      );
      const col140 = resolveSaldoAndCol11(
        'diesel',
        targetYear,
        targetMonth,
        entregasByKey,
        boletas,
        fuelNameById,
        catalogs.combustible,
        catalogs.tarjetas,
        fuelMovements
      );
      return {
        col041: {
          saldoAnterior: col041.saldoAnterior,
          saldoSource: col041.saldoSource,
          sourcePeriodKey: col041.sourcePeriodKey,
        },
        col042: {
          saldoAnterior: col042.saldoAnterior,
          saldoSource: col042.saldoSource,
          sourcePeriodKey: col042.sourcePeriodKey,
        },
        col140: {
          saldoAnterior: col140.saldoAnterior,
          saldoSource: col140.saldoSource,
          sourcePeriodKey: col140.sourcePeriodKey,
        },
      };
    },
    [entregasByKey, boletas, fuelNameById, catalogs.combustible, catalogs.tarjetas, fuelMovements]
  );

  const handleSaveMesAnterior = async (
    targetYear: number,
    targetMonth: number,
    closingLabel: string,
    values: Record<Modelo5073SaldoAnteriorKey, number | null>
  ) => {
    if (readOnly) return;
    setSavingSaldos(true);
    try {
      const targetKey = buildPeriodKey(targetYear, targetMonth);
      const existingTarget = entregasByKey.get(targetKey) ?? null;
      await saveModelo5073EntregaDb({
        year: targetYear,
        month: targetMonth,
        ...values,
        existingRecord: existingTarget,
        updatedBy: currentUserLabel,
      });
      const targetMonthStr = String(targetMonth).padStart(2, '0');
      const targetMonthLabel =
        MODELO_5073_MONTHS.find((m) => m.value === targetMonthStr)?.label ?? targetMonthStr;
      recordAuditSafely({
        action: 'EDITAR',
        module: 'control_combustible',
        entity: 'Modelo 5073-09 · Saldos cierre',
        recordId: targetKey,
        summary: `Saldos base de cierre ${closingLabel} guardados para ${targetMonthLabel} ${targetYear}`,
        actorName: currentUserLabel,
        metadata: { targetKey, closingLabel },
      });
      onNotify(
        'Saldos de cierre guardados',
        `Se guardó el cierre de ${closingLabel} como base inicial para ${targetMonthLabel} ${targetYear}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar saldos anteriores',
        formatReadableFirebaseError(err, 'No se pudieron guardar los saldos en Firebase.'),
        'error'
      );
    } finally {
      setSavingSaldos(false);
    }
  };

  const handleClearMesAnterior = async (
    targetYear: number,
    targetMonth: number,
    closingLabel: string
  ) => {
    if (readOnly) return;
    const targetKey = buildPeriodKey(targetYear, targetMonth);
    setClearingPeriodKey(targetKey);
    try {
      const existingTarget = entregasByKey.get(targetKey) ?? null;
      await saveModelo5073EntregaDb({
        year: targetYear,
        month: targetMonth,
        saldoAnteriorGasolinaMilesL: null,
        saldoAnteriorDieselMilesL: null,
        saldoAnterior042Col11: null,
        saldoAnterior140Col6: null,
        saldoAnterior220Col6: null,
        saldoAnterior970Col6: null,
        existingRecord: existingTarget,
        updatedBy: currentUserLabel,
      });
      recordAuditSafely({
        action: 'ELIMINAR',
        module: 'control_combustible',
        entity: 'Modelo 5073-09 · Saldos cierre',
        recordId: targetKey,
        summary: `Limpiados saldos manuales de cierre ${closingLabel}`,
        actorName: currentUserLabel,
        sensitive: true,
        metadata: { targetKey, closingLabel },
      });
      onNotify(
        'Saldos de cierre eliminados',
        `Se quitaron los saldos manuales correspondientes al cierre de ${closingLabel}.`,
        'info'
      );
    } catch (err) {
      onNotify(
        'Error al limpiar saldos de cierre',
        formatReadableFirebaseError(err, 'No se pudieron eliminar los saldos en Firebase.'),
        'error'
      );
    } finally {
      setClearingPeriodKey(null);
    }
  };

  const handleMoveAcumuladoMonth = async (input: {
    fromYear: number;
    fromMonthKey: Modelo5073MonthKey;
    toYear: number;
    toMonthKey: Modelo5073MonthKey;
    deleteSource: boolean;
  }): Promise<boolean> => {
    if (readOnly) return false;
    setMovingAcumulado(true);
    try {
      const movedCount = await moveOrCopyModelo5073AcumuladoMonthDb({
        ...input,
        records: acumuladoAnterior,
        updatedBy: currentUserLabel,
      });
      if (movedCount === 0) {
        onNotify(
          'Sin valores para trasladar',
          'El mes de origen seleccionado no tiene valores guardados.',
          'warning'
        );
        return false;
      }
      const fromLabel =
        MODELO_5073_MONTHS.find((m) => m.value === input.fromMonthKey.slice(1))?.label ??
        input.fromMonthKey;
      const toLabel =
        MODELO_5073_MONTHS.find((m) => m.value === input.toMonthKey.slice(1))?.label ??
        input.toMonthKey;
      recordAuditSafely({
        action: input.deleteSource ? 'EDITAR' : 'IMPORTAR',
        module: 'control_combustible',
        entity: 'Modelo 5073-09 · Acumulado histórico',
        recordId: `${input.toYear}-${input.toMonthKey}`,
        summary: `${movedCount} filas ${input.deleteSource ? 'movidas' : 'copiadas'} de ${fromLabel} ${input.fromYear} a ${toLabel} ${input.toYear}`,
        actorName: currentUserLabel,
        metadata: { movedCount, deleteSource: input.deleteSource },
      });
      onNotify(
        input.deleteSource ? 'Valores movidos correctamente' : 'Valores copiados correctamente',
        `${movedCount} ${movedCount === 1 ? 'fila' : 'filas'} ${input.deleteSource ? 'movidas' : 'copiadas'} de ${fromLabel} ${input.fromYear} a ${toLabel} ${input.toYear}.`,
        'success'
      );
      return true;
    } catch (err) {
      onNotify(
        'Error al mover valores',
        formatReadableFirebaseError(err, 'No se pudieron trasladar los valores en Firebase.'),
        'error'
      );
      return false;
    } finally {
      setMovingAcumulado(false);
    }
  };

  const handleSaveAnioAnterior = async (
    referenceYear: number,
    dirtyEntries: {
      year: number;
      fila: Modelo5073AcumuladoFila;
      values: Modelo5073MonthValues;
    }[]
  ) => {
    if (readOnly) return;
    setSavingAnioAnterior(true);
    try {
      await saveModelo5073AcumuladoAnteriorBatchDb(dirtyEntries, currentUserLabel);
      recordAuditSafely({
        action: 'EDITAR',
        module: 'control_combustible',
        entity: 'Modelo 5073-09 · Acumulado año anterior',
        recordId: String(referenceYear),
        summary: `Actualizadas ${dirtyEntries.length} filas de acumulado ${referenceYear}`,
        actorName: currentUserLabel,
        metadata: { referenceYear, rowsCount: dirtyEntries.length },
      });
      onNotify(
        `Consumo acumulado ${referenceYear} guardado`,
        `Se actualizaron ${dirtyEntries.length} ${dirtyEntries.length === 1 ? 'fila' : 'filas'} para la Columna 15.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar acumulado del año anterior',
        formatReadableFirebaseError(err, 'No se pudieron guardar los acumulados en Firebase.'),
        'error'
      );
    } finally {
      setSavingAnioAnterior(false);
    }
  };

  const handleSaveConfigVersion = async (input: {
    vigenteDesde: string;
    centroInformante: string;
    codigoCentroInformante: string;
    tipoCentro: Modelo5073TipoCentro;
    directorAreaEnergetica: string;
    directorEconomico: string;
    directorGeneral: string;
  }) => {
    if (readOnly) return;
    setSavingConfig(true);
    try {
      const existing = configVersions.find((v) => v.vigenteDesde === input.vigenteDesde);
      await saveModelo5073ConfigVersionDb({
        id: existing?.id,
        ...input,
        updatedBy: currentUserLabel,
      });
      recordAuditSafely({
        action: 'CONFIG',
        module: 'control_combustible',
        entity: 'Configuración Modelo 5073-09',
        recordId: existing?.id ?? input.vigenteDesde,
        summary: `Vigencia desde ${input.vigenteDesde} (${input.centroInformante})`,
        actorName: currentUserLabel,
        sensitive: true,
        metadata: { vigenteDesde: input.vigenteDesde, codigoCentroInformante: input.codigoCentroInformante },
      });
      setConfigModalOpen(false);
      onNotify(
        'Configuración 5073 guardada',
        `Los cambios aplican a partir del ${input.vigenteDesde} sin modificar períodos anteriores.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar configuración',
        formatReadableFirebaseError(err, 'No se pudo guardar en Firebase.'),
        'error'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDeleteConfigVersion = async (id: string) => {
    if (readOnly) return;
    setDeletingVersionId(id);
    try {
      await deleteModelo5073ConfigVersionDb(id);
      recordAuditSafely({
        action: 'ELIMINAR',
        module: 'control_combustible',
        entity: 'Configuración Modelo 5073-09',
        recordId: id,
        summary: `Eliminada versión de configuración 5073-09 (${id})`,
        actorName: currentUserLabel,
        sensitive: true,
      });
      onNotify(
        'Vigencia eliminada',
        'Se eliminó el registro del historial de configuraciones del Modelo 5073-09.',
        'info'
      );
    } catch (err) {
      onNotify(
        'Error al eliminar vigencia',
        formatReadableFirebaseError(err, 'No se pudo eliminar la vigencia seleccionada.'),
        'error'
      );
    } finally {
      setDeletingVersionId(null);
    }
  };

  // Valores actuales y guardados para la vista previa del cierre de mes
  const cierrePreviewData = (() => {
    const monthKey = `m${selectedMonth}` as Modelo5073MonthKey;
    const col14Values: Partial<Record<Modelo5073AcumuladoFila, number | null>> = {};
    const existingAcumValues: Partial<Record<Modelo5073AcumuladoFila, number | null>> = {};
    for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
      col14Values[row.fila] = parseDisplayedNumber(getCellDisplay(row.fila, 14).text);
      const rec = acumuladoByKey.get(buildAcumuladoAnteriorKey(Number(selectedYear), row.fila));
      existingAcumValues[row.fila] = rec?.[monthKey] ?? null;
    }

    const saldosCierreValues: Partial<Record<Modelo5073SaldoAnteriorKey, number | null>> = {};
    const existingNextSaldos: Partial<Record<Modelo5073SaldoAnteriorKey, number | null>> = {};
    for (const field of MODELO_5073_SALDOS_ANTERIORES_FIELDS) {
      saldosCierreValues[field.key] = parseDisplayedNumber(
        getCellDisplay(field.fila, field.columna).text
      );
      existingNextSaldos[field.key] = nextEntrega?.[field.key] ?? null;
    }

    return { col14Values, existingAcumValues, saldosCierreValues, existingNextSaldos };
  })();

  const handleConfirmCloseMonth = async () => {
    if (readOnly || isCurrentMonthClosed) return;
    setSavingCierre(true);
    try {
      const col14Clean: Partial<Record<Modelo5073AcumuladoFila, number>> = {};
      for (const row of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
        const v = cierrePreviewData.col14Values[row.fila];
        if (typeof v === 'number' && Number.isFinite(v)) col14Clean[row.fila] = v;
      }
      const saldosClean: Partial<Record<Modelo5073SaldoAnteriorKey, number>> = {};
      for (const field of MODELO_5073_SALDOS_ANTERIORES_FIELDS) {
        const v = cierrePreviewData.saldosCierreValues[field.key];
        if (typeof v === 'number' && Number.isFinite(v)) saldosClean[field.key] = v;
      }

      const result = await closeModelo5073MonthBatchDb({
        year: Number(selectedYear),
        month: Number(selectedMonth),
        existingEntrega: currentEntrega,
        nextExistingEntrega: nextEntrega,
        col14Values: col14Clean,
        existingAcumuladoRecords: acumuladoAnterior,
        saldosCierre: saldosClean,
        closedBy: currentUserLabel,
      });

      recordAuditSafely({
        action: 'CERRAR',
        module: 'control_combustible',
        entity: 'Cierre Modelo 5073-09',
        recordId: buildPeriodKey(Number(selectedYear), Number(selectedMonth)),
        summary: `Mes cerrado: ${selectedMonthLabel} ${selectedYear}`,
        actorName: currentUserLabel,
        sensitive: true,
        metadata: {
          year: Number(selectedYear),
          month: Number(selectedMonth),
          savedAcumRows: result.savedAcumRows,
          savedSaldosCount: result.savedSaldosCount,
        },
      });

      setCierreModalMode(null);
      onNotify(
        `Mes cerrado: ${selectedMonthLabel} ${selectedYear}`,
        `Candado activado. Se guardaron ${result.savedAcumRows} filas en acumulado por mes y ${result.savedSaldosCount} saldos base para ${nextMonthLabel} ${nextPeriod.year}.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al cerrar el mes',
        formatReadableFirebaseError(err, 'No se pudo completar el cierre del período en Firebase.'),
        'error'
      );
    } finally {
      setSavingCierre(false);
    }
  };

  const handleConfirmReopenMonth = async () => {
    if (!isAdmin || !isCurrentMonthClosed) return;
    setSavingCierre(true);
    try {
      await reopenModelo5073MonthDb({
        year: Number(selectedYear),
        month: Number(selectedMonth),
        existingEntrega: currentEntrega,
        updatedBy: currentUserLabel,
      });
      recordAuditSafely({
        action: 'REABRIR',
        module: 'control_combustible',
        entity: 'Cierre Modelo 5073-09',
        recordId: buildPeriodKey(Number(selectedYear), Number(selectedMonth)),
        summary: `Mes reabierto: ${selectedMonthLabel} ${selectedYear}`,
        actorName: currentUserLabel,
        sensitive: true,
        metadata: { year: Number(selectedYear), month: Number(selectedMonth) },
      });
      setCierreModalMode(null);
      onNotify(
        `Mes reabierto: ${selectedMonthLabel} ${selectedYear}`,
        'El candado fue retirado. El período vuelve a estar disponible para edición y cierre.',
        'info'
      );
    } catch (err) {
      onNotify(
        'Error al reabrir el mes',
        formatReadableFirebaseError(err, 'No se pudo quitar el candado en Firebase.'),
        'error'
      );
    } finally {
      setSavingCierre(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Productos (A)',
      'FILA (B)',
      'U. M. (C)',
      ...MODELO_5073_COLUMNS.map((c) => `${c.num} - ${c.label}`),
    ];

    const metaRows: (string | number)[][] = [
      ['Modelo', MODELO_5073_METADATA.codigoModelo, `${selectedMonthLabel} ${selectedYear}`],
      ['Centro informante', resolvedCentro, resolvedCodigo],
      ['Clasificación', resolvedTipo === 'servicentro' ? 'Servicentro' : 'Consumidor', ''],
      ['Fecha de entrega', deliveryDate || 'Sin definir', ''],
      [
        'Saldo mes anterior (Miles L)',
        `041 Gasolina Reg.: ${col11Gasolina.saldoAnterior !== null ? `${col11Gasolina.saldoAnterior.toFixed(2)} (${col11Gasolina.saldoSource === 'manual' ? 'Manual' : `Heredado ${formatPeriodShort(col11Gasolina.sourcePeriodKey)}`})` : 'Sin definir'}`,
        `140 Diésel Reg.: ${col11Diesel.saldoAnterior !== null ? `${col11Diesel.saldoAnterior.toFixed(2)} (${col11Diesel.saldoSource === 'manual' ? 'Manual' : `Heredado ${formatPeriodShort(col11Diesel.sourcePeriodKey)}`})` : 'Sin definir'}`,
      ],
      [
        'Directores',
        `Energética: ${resolvedSignatories[0] || '—'}`,
        `Económico: ${resolvedSignatories[1] || '—'} · General: ${resolvedSignatories[2] || '—'}`,
      ],
      [],
    ];

    const dataRows = MODELO_5073_ROWS.filter((r) => r.kind !== 'separator').map((row) => [
      row.producto,
      row.fila,
      row.um,
      ...MODELO_5073_COLUMNS.map((col) =>
        row.blockedColumns.includes(col.num) ? 'N/A' : getCellDisplay(row.fila, col.num).text
      ),
    ]);

    downloadSafeCsv(
      `eaaam_modelo_5073_${selectedYear}_${selectedMonth}.csv`,
      headers,
      [...metaRows, ...dataRows]
    );
    onNotify(
      'Plantilla CSV exportada',
      `Se descargó el Modelo 5073-09 correspondiente a ${selectedMonthLabel} ${selectedYear}.`,
      'success'
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra de filtros y acciones */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B4F8A]">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            <span>Período del modelo</span>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="modelo-5073-mes"
              className="text-xs font-medium text-slate-600"
            >
              Mes:
            </label>
            <select
              id="modelo-5073-mes"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {MODELO_5073_MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="modelo-5073-anio"
              className="text-xs font-medium text-slate-600"
            >
              Año:
            </label>
            <select
              id="modelo-5073-anio"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
            <label
              htmlFor="modelo-5073-entrega"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Fecha de entrega:
            </label>
            <input
              id="modelo-5073-entrega"
              type="date"
              disabled={readOnly || isCurrentMonthClosed || savingEntrega}
              value={deliveryDate}
              onChange={(e) => void handleDeliveryDateChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
            />
            {savingEntrega && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B5CAD]" aria-hidden="true" />
            )}
            {!readOnly && !isCurrentMonthClosed && deliveryDate && !savingEntrega && (
              <button
                type="button"
                onClick={() => void handleDeliveryDateChange('')}
                title="Limpiar fecha de entrega"
                aria-label="Limpiar fecha de entrega"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCurrentMonthClosed && !readOnly && (
            <button
              type="button"
              onClick={() => setCierreModalMode('close')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Cerrar mes
            </button>
          )}
          {isCurrentMonthClosed && isAdmin && !readOnly && (
            <button
              type="button"
              onClick={() => setCierreModalMode('reopen')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
            >
              <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Reabrir mes
            </button>
          )}
          {isCurrentMonthClosed && (!isAdmin || readOnly) && (
            <button
              type="button"
              disabled
              title="Este período está cerrado. Solo un administrador puede reabrirlo."
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 opacity-90"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Mes cerrado
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoricoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            Datos históricos
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfigModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B5CAD]/30 bg-[#EAF3FC] px-3.5 py-2 text-xs font-semibold text-[#0B4F8A] transition-colors hover:bg-[#dcebfb]"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              Configurar modelo
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir modelo
          </button>
        </div>
      </div>

      <ClosedPeriodBanner
        lockedPeriod={lockedAccountingPeriod}
        moduleId="control_combustible"
        compact
      />

      {/* Aviso visual de candado cuando el mes está cerrado */}
      {isCurrentMonthClosed && (
        <div className="no-print flex flex-col gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <p>
              <strong>Mes cerrado ({selectedMonthLabel} {selectedYear})</strong>
              {currentEntrega?.cerradoEn ? (
                <> · Cerrado el {formatIsoDateTime(currentEntrega.cerradoEn)}</>
              ) : null}
              {currentEntrega?.cerradoPor ? (
                <> por <span className="font-semibold">{currentEntrega.cerradoPor}</span></>
              ) : null}
              .
            </p>
          </div>
          <span className="text-[11px] font-medium text-emerald-800">
            {isAdmin
              ? 'Como administrador puedes usar «Reabrir mes» si necesitas corregir este período.'
              : 'Solo un administrador puede reabrir este período.'}
          </span>
        </div>
      )}

      {/* Nota de vigencia activa */}
      <div className="no-print flex items-start gap-2.5 rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-4 py-2.5 text-xs text-[#0B4F8A]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>{MODELO_5073_METADATA.codigoModelo}</strong> ({selectedMonthLabel} {selectedYear}) ·{' '}
          {effectiveConfig ? (
            <>
              Vigencia aplicada: desde{' '}
              <span className="font-mono font-semibold">{effectiveConfig.vigenteDesde}</span>. Los
              cambios futuros de directores o clasificación no alteran meses anteriores.
            </>
          ) : (
            <>
              Sin configuración guardada para este período; se muestran los datos base del
              centro y las firmas vacías. Usa <strong>Configurar modelo</strong> para definirlos
              por fecha de vigencia.
            </>
          )}
        </p>
      </div>

      {/* Formato oficial imprimible Modelo 5073-09 */}
      <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-xs print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="workspace-scroll overflow-x-auto">
          <div className="min-w-[1180px] border border-slate-900 bg-white text-slate-900 print:w-full print:min-w-0">
            {/* Encabezado superior ONEI */}
            <div className="grid grid-cols-12 border-b border-slate-900 text-[10px] leading-tight">
              {/* Bloque ONEI */}
              <div className="col-span-2 flex flex-col justify-center border-r border-slate-900 p-2">
                <div className="font-display text-xl font-black tracking-widest text-slate-900">
                  {MODELO_5073_METADATA.entidadEstadistica}
                </div>
                <p className="mt-0.5 text-[7px] font-bold uppercase tracking-tight text-slate-800">
                  {MODELO_5073_METADATA.entidadEstadisticaSub}
                </p>
                <p className="text-[8px] font-semibold text-slate-700">
                  {MODELO_5073_METADATA.pais}
                </p>
              </div>

              {/* Bloque SIEN */}
              <div className="col-span-2 flex flex-col items-center justify-center border-r border-slate-900 p-2 text-center font-bold">
                <p>Sistema de Información</p>
                <p>de Estadística Nacional</p>
                <p className="mt-0.5">(SIEN)</p>
              </div>

              {/* Bloque Título y checkboxes */}
              <div className="col-span-3 flex flex-col justify-between border-r border-slate-900 p-2 text-center">
                <p className="text-[9.5px] font-bold uppercase">
                  {MODELO_5073_METADATA.titulo}
                </p>
                <div className="mt-1.5 flex items-center justify-center gap-3 text-[9px] font-medium">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-7 items-center justify-center border border-slate-900 text-[10px] font-bold">
                      {resolvedTipo === 'consumidor' ? 'X' : ''}
                    </span>
                    <span>Consumidor</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-7 items-center justify-center border border-slate-900 text-[10px] font-bold">
                      {resolvedTipo === 'servicentro' ? 'X' : ''}
                    </span>
                    <span>Servicentro</span>
                  </div>
                </div>
              </div>

              {/* Bloque Informe Mensual */}
              <div className="col-span-2 flex flex-col justify-between border-r border-slate-900 p-2 text-center">
                <div className="text-[9px] font-bold uppercase">
                  <p>INFORME MENSUAL Y</p>
                  <p>ACUMULADO HASTA:</p>
                </div>
                <div className="mt-1.5 flex items-end justify-center gap-3 text-[9px] font-bold">
                  <div className="flex items-end gap-1">
                    <span>MES:</span>
                    <span className="min-w-[60px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {selectedMonthLabel}
                    </span>
                  </div>
                  <div className="flex items-end gap-1">
                    <span>AÑO:</span>
                    <span className="min-w-[36px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {selectedYear}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloque Unidad de medida */}
              <div className="col-span-1 flex flex-col items-center justify-center border-r border-slate-900 p-1.5 text-center text-[9px]">
                <p className="font-bold uppercase">UNIDAD DE MEDIDA:</p>
                <p className="mt-0.5 font-medium">
                  {MODELO_5073_METADATA.unidadMedidaNota}
                </p>
              </div>

              {/* Bloque Código Modelo */}
              <div className="col-span-2 flex flex-col items-center justify-center p-2 text-center font-bold">
                <p className="text-[11px]">{MODELO_5073_METADATA.codigoModelo}</p>
                <p className="mt-0.5 text-[10px]">{MODELO_5073_METADATA.pagina}</p>
                <p className="mt-0.5 text-[10px] uppercase">
                  {MODELO_5073_METADATA.periodicidad}
                </p>
              </div>
            </div>

            {/* Franja Centro informante */}
            <div className="grid grid-cols-12 border-b border-slate-900 bg-slate-50/70 text-[10px] print:bg-white">
              <div className="col-span-8 flex items-center gap-3 border-r border-slate-900 px-2.5 py-1.5">
                <span className="font-bold">Centro informante:</span>
                <span className="font-bold tracking-wide text-slate-900">
                  {resolvedCentro}
                </span>
              </div>
              <div className="col-span-4 flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="font-bold">Codigo centro informante:</span>
                <span className="font-mono font-bold tracking-wide text-slate-900">
                  {resolvedCodigo}
                </span>
              </div>
            </div>

            {/* Tabla principal Modelo 5073-09 */}
            <table className="w-full table-fixed border-collapse text-[9.5px] leading-tight">
              <colgroup>
                <col className="w-[21%]" />
                <col className="w-[3.4%]" />
                <col className="w-[4.6%]" />
                {MODELO_5073_COLUMNS.map((c) => (
                  <col key={c.num} className="w-[4.73%]" />
                ))}
              </colgroup>

              <thead>
                <tr className="bg-slate-50 text-center text-[8.5px] font-bold text-slate-900 print:bg-white">
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-2 py-2 text-center align-middle"
                  >
                    Productos
                  </th>
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle"
                  >
                    FILA
                  </th>
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle"
                  >
                    U. M.
                  </th>
                  <th
                    colSpan={6}
                    className="border-r border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    BALANCE DEL MES FÍSICO
                  </th>
                  <th
                    colSpan={7}
                    className="border-r border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    OPERACIONES DEL MES POR TARJETA MAGNÉTICA
                  </th>
                  <th
                    colSpan={2}
                    className="border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    CONSUMO ACUMULADO
                  </th>
                </tr>

                <tr className="bg-slate-50 text-center text-[8px] font-semibold text-slate-900 print:bg-white">
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Compras a CUPET
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Otras entradas
                  </th>
                  <th
                    colSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1 font-bold"
                  >
                    Consumos
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Otras Salidas
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Inventario Final
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Asignado en el mes
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Recibido del que efectúa carga
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Consumo
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Entregado para Consumo
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Saldo Final
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    De ello: para utilizar el próximo mes
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    De ello: Disponible en FINCIMEX
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle font-bold"
                  >
                    REAL
                  </th>
                  <th
                    rowSpan={2}
                    className="border-b border-slate-900 px-1 py-1.5 align-middle font-bold"
                  >
                    Año Anterior
                  </th>
                </tr>

                <tr className="bg-slate-50 text-center text-[8px] font-semibold text-slate-900 print:bg-white">
                  <th className="border-r border-b border-slate-900 px-1 py-1">
                    Directo
                  </th>
                  <th className="border-r border-b border-slate-900 px-1 py-1">
                    Indirecto
                  </th>
                </tr>

                {/* Fila de índices A, B, C, 1..15 */}
                <tr className="bg-slate-100 text-center font-mono text-[8.5px] font-bold text-slate-800 print:bg-white">
                  <th className="border-r border-b border-slate-900 py-0.5">A</th>
                  <th className="border-r border-b border-slate-900 py-0.5">B</th>
                  <th className="border-r border-b border-slate-900 py-0.5">C</th>
                  {MODELO_5073_COLUMNS.map((c, idx) => (
                    <th
                      key={c.num}
                      className={`border-b border-slate-900 py-0.5 ${
                        idx < MODELO_5073_COLUMNS.length - 1 ? 'border-r' : ''
                      }`}
                    >
                      {c.num}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {MODELO_5073_ROWS.map((row) => {
                  const isSeparator = row.kind === 'separator';
                  const isSection = row.kind === 'section';
                  const isTotal = row.kind === 'total';

                  return (
                    <tr
                      key={row.id}
                      className={`${
                        isSeparator
                          ? 'h-4'
                          : isTotal
                            ? 'h-7 bg-slate-50 font-bold print:bg-white'
                            : 'h-[23px]'
                      } ${!isSeparator && !isSection && !isTotal ? 'hover:bg-[#EAF3FC]/35 print:hover:bg-white' : ''}`}
                    >
                      <td
                        className={`border-r border-b border-slate-900 px-2 py-0.5 text-center align-middle ${
                          isSection
                            ? 'font-bold text-slate-900'
                            : isTotal
                              ? 'font-bold uppercase tracking-tight text-slate-900'
                              : 'text-slate-800'
                        }`}
                      >
                        {row.producto}
                      </td>
                      <td className="border-r border-b border-slate-900 px-1 py-0.5 text-center align-middle font-mono text-[8.5px] font-medium text-slate-800">
                        {row.fila}
                      </td>
                      <td className="border-r border-b border-slate-900 px-1 py-0.5 text-center align-middle text-[8.5px] text-slate-700">
                        {row.um}
                      </td>
                      {MODELO_5073_COLUMNS.map((col, idx) => {
                        const isBlocked = row.blockedColumns.includes(col.num);
                        const cell = isBlocked
                          ? { text: '', title: undefined, isNegative: false }
                          : getCellDisplay(row.fila, col.num);
                        return (
                          <td
                            key={col.num}
                            title={cell.title}
                            aria-label={
                              isBlocked
                                ? `${row.producto || row.id} columna ${col.num} no aplicable`
                                : undefined
                            }
                            className={`border-b border-slate-900 px-1 py-0.5 text-center align-middle font-mono tabular-nums ${
                              idx < MODELO_5073_COLUMNS.length - 1 ? 'border-r' : ''
                            } ${
                              isBlocked
                                ? 'bg-slate-400/75 print:bg-slate-400'
                                : isTotal
                                  ? 'bg-slate-50 font-bold text-slate-900 print:bg-white'
                                  : 'bg-white'
                            } ${
                              cell.isNegative
                                ? 'font-semibold text-red-700 print:text-slate-900'
                                : ''
                            }`}
                          >
                            {cell.text}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Bloque inferior de certificación y firmas */}
            <div className="grid grid-cols-12 text-[8.5px] leading-tight">
              <div className="col-span-3 flex items-center border-r border-slate-900 p-2.5 text-center font-medium text-slate-800">
                <p>{MODELO_5073_METADATA.certificacion}</p>
              </div>

              {MODELO_5073_SIGNATORIES.map((cargo, idx) => (
                <div
                  key={cargo}
                  className="col-span-2 flex flex-col justify-between border-r border-slate-900"
                >
                  <div className="border-b border-slate-900 px-1.5 py-1 text-center font-bold">
                    <p className="uppercase">{cargo}</p>
                    <p className="mt-0.5 text-[8px] font-semibold">
                      Nombre y Apellidos:
                    </p>
                  </div>
                  <div className="flex min-h-[26px] items-center justify-center border-b border-slate-400/70 px-1.5 py-1 text-center text-[8.5px] font-semibold text-slate-900">
                    {resolvedSignatories[idx] || ''}
                  </div>
                  <div className="flex min-h-[28px] items-end px-2 pb-1.5 text-[8px]">
                    <span>Firma:</span>
                    <span className="ml-1 flex-1 border-b border-slate-700" />
                  </div>
                </div>
              ))}

              {/* Bloque Fecha */}
              <div className="col-span-3 flex flex-col">
                <div className="border-b border-slate-900 px-2 py-1.5 text-center text-[9px] font-bold uppercase">
                  FECHA
                </div>
                <div className="grid flex-1 grid-cols-3 text-center">
                  {(
                    [
                      { label: 'DÍA', val: deliveryParts.day },
                      { label: 'MES', val: deliveryParts.month },
                      { label: 'AÑO', val: deliveryParts.year },
                    ] as const
                  ).map((cell, idx) => (
                    <div
                      key={cell.label}
                      className={`flex flex-col ${idx < 2 ? 'border-r border-slate-900' : ''}`}
                    >
                      <div className="border-b border-slate-900 py-1 text-[8.5px] font-bold">
                        {cell.label}
                      </div>
                      <div className="flex min-h-[36px] flex-1 items-center justify-center font-mono text-[10.5px] font-semibold text-slate-900">
                        {cell.val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modelo5073ConfigModal
        open={configModalOpen}
        versions={configVersions}
        activeVersion={effectiveConfig}
        saving={savingConfig}
        deletingId={deletingVersionId}
        onClose={() => setConfigModalOpen(false)}
        onSave={handleSaveConfigVersion}
        onDeleteVersion={handleDeleteConfigVersion}
      />

      <Modelo5073HistoricoModal
        open={historicoModalOpen}
        readOnly={readOnly}
        isAdmin={isAdmin}
        selectedYear={Number(selectedYear)}
        selectedMonth={Number(selectedMonth)}
        allEntregas={entregas}
        acumuladoRecords={acumuladoAnterior}
        resolveAutoStatusForTarget={resolveAutoStatusForTarget}
        savingMesAnterior={savingSaldos}
        savingAnioAnterior={savingAnioAnterior}
        movingAcumulado={movingAcumulado}
        clearingPeriodKey={clearingPeriodKey}
        onClose={() => setHistoricoModalOpen(false)}
        onSaveMesAnterior={handleSaveMesAnterior}
        onClearMesAnterior={handleClearMesAnterior}
        onSaveAnioAnterior={handleSaveAnioAnterior}
        onMoveAcumuladoMonth={handleMoveAcumuladoMonth}
      />

      <Modelo5073CierreModal
        open={cierreModalMode !== null}
        mode={cierreModalMode ?? 'close'}
        isAdmin={isAdmin}
        year={Number(selectedYear)}
        monthLabel={selectedMonthLabel}
        nextYear={nextPeriod.year}
        nextMonthLabel={nextMonthLabel}
        nextMonthClosed={nextEntrega?.cerrado === true}
        col14Values={cierrePreviewData.col14Values}
        existingAcumValues={cierrePreviewData.existingAcumValues}
        saldosCierreValues={cierrePreviewData.saldosCierreValues}
        existingNextSaldos={cierrePreviewData.existingNextSaldos}
        saving={savingCierre}
        onClose={() => {
          if (!savingCierre) setCierreModalMode(null);
        }}
        onConfirmClose={handleConfirmCloseMonth}
        onConfirmReopen={handleConfirmReopenMonth}
      />
    </div>
  );
}
