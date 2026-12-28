import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Download, Info, Loader2, Printer, Save, Settings2, X } from 'lucide-react';
import { useAppData } from '../../../context/AppDataContext';
import {
  subscribeBoletasAsignacion,
  type BoletaAsignacionRecord,
} from '../../../services/boletaAsignacionRepository';
import {
  computeCardSubmayorPeriod,
  round2,
} from '../../../services/combustibleEngine';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import {
  buildPeriodKey,
  deleteModelo5073ConfigVersionDb,
  resolveModelo5073ConfigForPeriod,
  saveModelo5073ConfigVersionDb,
  saveModelo5073EntregaDb,
  subscribeModelo5073ConfigVersions,
  subscribeModelo5073Entregas,
  type Modelo5073ConfigVersionRecord,
  type Modelo5073EntregaRecord,
  type Modelo5073TipoCentro,
} from '../../../services/modelo5073Repository';
import { downloadSafeCsv } from '../../../utils/exportSanitize';
import { formatNumber } from '../../../utils/numberFormat';
import { Modelo5073ConfigModal } from './Modelo5073ConfigModal';
import {
  MODELO_5073_COLUMNS,
  MODELO_5073_METADATA,
  MODELO_5073_MONTHS,
  MODELO_5073_ROWS,
  MODELO_5073_SIGNATORIES,
} from './modelo5073Config';

function normalizeFuelLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function isGasolinaRegularFor5073(nombre: string): boolean {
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

function isDieselRegularFor5073(nombre: string): boolean {
  const n = normalizeFuelLabel(nombre);
  if (!n) return false;
  return (n.includes('diesel') || n.includes('gasoil')) && !n.includes('especial');
}

interface PeriodFuelTotals {
  gasolinaLitros: number;
  gasolinaMilesL: number;
  dieselLitros: number;
  dieselMilesL: number;
}

interface Col11Resolution {
  saldoAnterior: number | null;
  saldoSource: 'manual' | 'auto' | 'missing';
  sourcePeriodKey: string | null;
  col7MilesL: number;
  col9MilesL: number;
  col11: number | null;
}

function getPrevPeriod(year: number, month: number): { year: number; month: number } {
  if (month <= 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function computeAsignadoForPeriod(
  boletas: readonly BoletaAsignacionRecord[],
  fuelNameById: Map<string, string>,
  year: number,
  month: number
): PeriodFuelTotals {
  let gasolinaLitros = 0;
  let dieselLitros = 0;

  for (const bol of boletas) {
    if (bol.year !== year || bol.month !== month) continue;
    for (const linea of bol.lineas) {
      const nombreActual = fuelNameById.get(linea.combustibleId) ?? linea.combustibleNombre;
      if (isGasolinaRegularFor5073(nombreActual)) {
        gasolinaLitros += linea.cantidadLitros;
      } else if (isDieselRegularFor5073(nombreActual)) {
        dieselLitros += linea.cantidadLitros;
      }
    }
  }

  return {
    gasolinaLitros,
    gasolinaMilesL: gasolinaLitros > 0 ? gasolinaLitros / 1000 : 0,
    dieselLitros,
    dieselMilesL: dieselLitros > 0 ? dieselLitros / 1000 : 0,
  };
}

function computeConsumoForPeriod(
  combustibles: NonNullable<Parameters<typeof computeCardSubmayorPeriod>[1]>[],
  tarjetas: Parameters<typeof computeCardSubmayorPeriod>[0][],
  fuelMovements: Parameters<typeof computeCardSubmayorPeriod>[2],
  year: number,
  month: number
): PeriodFuelTotals {
  const yearStr = String(year);
  const monthStr = String(month).padStart(2, '0');
  let gasolinaLitros = 0;
  let dieselLitros = 0;

  for (const fuel of combustibles) {
    const isGasReg = isGasolinaRegularFor5073(fuel.nombre);
    const isDiesel = isDieselRegularFor5073(fuel.nombre);
    if (!isGasReg && !isDiesel) continue;

    const cardsOfFuel = tarjetas.filter((t) => t.combustibleId === fuel.id);
    const fuelConsumoLitros = round2(
      cardsOfFuel.reduce((acc, card) => {
        const period = computeCardSubmayorPeriod(card, fuel, fuelMovements, yearStr, monthStr);
        return acc + period.totalConsumosLitros;
      }, 0)
    );

    if (isGasReg) {
      gasolinaLitros = round2(gasolinaLitros + fuelConsumoLitros);
    } else if (isDiesel) {
      dieselLitros = round2(dieselLitros + fuelConsumoLitros);
    }
  }

  return {
    gasolinaLitros,
    gasolinaMilesL: gasolinaLitros > 0 ? gasolinaLitros / 1000 : 0,
    dieselLitros,
    dieselMilesL: dieselLitros > 0 ? dieselLitros / 1000 : 0,
  };
}

function getManualSaldoFromRecord(
  record: Modelo5073EntregaRecord | undefined,
  fuelKey: 'gasolina' | 'diesel'
): number | null {
  if (!record) return null;
  const raw =
    fuelKey === 'gasolina'
      ? record.saldoAnteriorGasolinaMilesL
      : record.saldoAnteriorDieselMilesL;
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? round2(raw) : null;
}

function resolveSaldoAndCol11(
  fuelKey: 'gasolina' | 'diesel',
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
      col7: round2(fuelKey === 'gasolina' ? asig.gasolinaMilesL : asig.dieselMilesL),
      col9: round2(fuelKey === 'gasolina' ? cons.gasolinaMilesL : cons.dieselMilesL),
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

  // Buscar hacia atrás (máx. 36 meses) el primer período con saldo inicial manual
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

  // Propagar cronológicamente desde el ancla manual hasta el mes anterior al objetivo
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

function formatPeriodShort(periodKeyStr: string | null): string {
  if (!periodKeyStr || !/^\d{4}-\d{2}$/.test(periodKeyStr)) return '';
  return `${periodKeyStr.slice(5, 7)}/${periodKeyStr.slice(0, 4)}`;
}

function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 1000000) return Number.NaN;
  return round2(num);
}

interface Modelo5073ViewProps {
  readOnly?: boolean;
  currentUserLabel?: string;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function Modelo5073View({
  readOnly = false,
  currentUserLabel = 'Usuario EAAAM',
  onNotify,
}: Modelo5073ViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>(String(currentYear));
  const [selectedMonth, setSelectedMonth] = useState<string>(
    String(now.getMonth() + 1).padStart(2, '0')
  );

  const { catalogs, fuelMovements } = useAppData();
  const [configVersions, setConfigVersions] = useState<Modelo5073ConfigVersionRecord[]>([]);
  const [entregas, setEntregas] = useState<Modelo5073EntregaRecord[]>([]);
  const [boletas, setBoletas] = useState<BoletaAsignacionRecord[]>([]);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [deletingVersionId, setDeletingVersionId] = useState<string | null>(null);
  const [savingEntrega, setSavingEntrega] = useState(false);
  const [savingSaldos, setSavingSaldos] = useState(false);
  const [draftSaldoGas, setDraftSaldoGas] = useState('');
  const [draftSaldoDiesel, setDraftSaldoDiesel] = useState('');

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
      unsubBoletas();
    };
  }, [onNotify]);

  const yearOptions = useMemo(() => {
    const years: string[] = [];
    const startYear = Math.min(2024, currentYear - 2);
    const endYear = currentYear + 1;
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

  const deliveryDate = currentEntrega?.fechaEntrega ?? '';

  useEffect(() => {
    const gas = currentEntrega?.saldoAnteriorGasolinaMilesL;
    const diesel = currentEntrega?.saldoAnteriorDieselMilesL;
    setDraftSaldoGas(typeof gas === 'number' && Number.isFinite(gas) ? gas.toFixed(2) : '');
    setDraftSaldoDiesel(
      typeof diesel === 'number' && Number.isFinite(diesel) ? diesel.toFixed(2) : ''
    );
  }, [
    periodKey,
    currentEntrega?.saldoAnteriorGasolinaMilesL,
    currentEntrega?.saldoAnteriorDieselMilesL,
  ]);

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

  const formatCol11Tooltip = (label: string, res: Col11Resolution): string => {
    if (res.saldoAnterior === null || res.col11 === null) return '';
    const originText =
      res.saldoSource === 'manual'
        ? 'manual'
        : `heredado de ${formatPeriodShort(res.sourcePeriodKey)}`;
    return `Saldo Final ${label} (${selectedMonthLabel} ${selectedYear}): ${res.saldoAnterior.toFixed(2)} (${originText}) + ${res.col7MilesL.toFixed(2)} (Col. 7) − ${res.col9MilesL.toFixed(2)} (Col. 9) = ${res.col11.toFixed(2)} Miles L`;
  };

  const getCellDisplay = (
    fila: string,
    colNum: number
  ): { text: string; title?: string; isNegative?: boolean } => {
    if (colNum === 7 && fila === '041' && asignadoCol7.gasolinaLitros > 0) {
      const formatted = asignadoCol7.gasolinaMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Asignado ${selectedMonthLabel} ${selectedYear}: ${formatNumber(asignadoCol7.gasolinaLitros)} L ÷ 1 000 = ${formatted} Miles L (Distribuciones / Asignaciones)`,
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
    if (colNum === 9 && fila === '140' && consumoCol9.dieselLitros > 0) {
      const formatted = consumoCol9.dieselMilesL.toFixed(2);
      return {
        text: formatted,
        title: `Consumo ${selectedMonthLabel} ${selectedYear}: ${formatNumber(consumoCol9.dieselLitros)} L ÷ 1 000 = ${formatted} Miles L (Resumen — Diésel)`,
      };
    }
    if (colNum === 11 && fila === '041' && col11Gasolina.col11 !== null) {
      return {
        text: col11Gasolina.col11.toFixed(2),
        title: formatCol11Tooltip('Gasolina Regular', col11Gasolina),
        isNegative: col11Gasolina.col11 < 0,
      };
    }
    if (colNum === 11 && fila === '140' && col11Diesel.col11 !== null) {
      return {
        text: col11Diesel.col11.toFixed(2),
        title: formatCol11Tooltip('Diésel Regular', col11Diesel),
        isNegative: col11Diesel.col11 < 0,
      };
    }
    return { text: '' };
  };

  const handleDeliveryDateChange = async (nextDate: string) => {
    if (readOnly) return;
    setSavingEntrega(true);
    try {
      await saveModelo5073EntregaDb({
        year: Number(selectedYear),
        month: Number(selectedMonth),
        fechaEntrega: nextDate,
        existingRecord: currentEntrega,
        updatedBy: currentUserLabel,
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

  const handleSaveSaldosAnteriores = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    const parsedGas = parseDecimalInput(draftSaldoGas);
    const parsedDiesel = parseDecimalInput(draftSaldoDiesel);

    if (Number.isNaN(parsedGas)) {
      onNotify(
        'Valor inválido en Gasolina Regular (041)',
        'Ingresa un número válido mayor o igual a 0 en Miles de Litros (o déjalo vacío para heredar del mes anterior).',
        'warning'
      );
      return;
    }
    if (Number.isNaN(parsedDiesel)) {
      onNotify(
        'Valor inválido en Diésel Regular (140)',
        'Ingresa un número válido mayor o igual a 0 en Miles de Litros (o déjalo vacío para heredar del mes anterior).',
        'warning'
      );
      return;
    }

    setSavingSaldos(true);
    try {
      await saveModelo5073EntregaDb({
        year: Number(selectedYear),
        month: Number(selectedMonth),
        saldoAnteriorGasolinaMilesL: parsedGas,
        saldoAnteriorDieselMilesL: parsedDiesel,
        existingRecord: currentEntrega,
        updatedBy: currentUserLabel,
      });
      onNotify(
        'Saldos anteriores guardados',
        `Se actualizaron los saldos iniciales de Columna 11 para ${selectedMonthLabel} ${selectedYear}.`,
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
              disabled={readOnly || savingEntrega}
              value={deliveryDate}
              onChange={(e) => void handleDeliveryDateChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
            />
            {savingEntrega && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B5CAD]" aria-hidden="true" />
            )}
            {!readOnly && deliveryDate && !savingEntrega && (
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

      {/* Saldo Final del mes anterior para cálculo de Columna 11 */}
      <form
        onSubmit={handleSaveSaldosAnteriores}
        className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0B4F8A]">
            Saldo Final del mes anterior (Miles L) — Base para Columna 11
          </p>
          <p className="text-[11px] text-slate-500">
            Fórmula: <span className="font-mono font-medium text-slate-700">Col. 11 = Saldo mes ant. + Col. 7 − Col. 9</span>.
            Déjalo vacío para heredar automáticamente el Saldo Final del mes anterior.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {/* Fila 041: Gasolina Regular */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="modelo-5073-saldo-gas"
                className="text-[11px] font-medium text-slate-700"
              >
                Gasolina Regular (041)
              </label>
              <span
                className={`text-[10px] font-semibold ${
                  col11Gasolina.saldoSource === 'manual'
                    ? 'text-[#0B4F8A]'
                    : col11Gasolina.saldoSource === 'auto'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                }`}
              >
                {col11Gasolina.saldoSource === 'manual'
                  ? 'Manual'
                  : col11Gasolina.saldoSource === 'auto'
                    ? `Auto · ${formatPeriodShort(col11Gasolina.sourcePeriodKey)}`
                    : 'Sin definir'}
              </span>
            </div>
            <div className="relative flex items-center">
              <input
                id="modelo-5073-saldo-gas"
                type="number"
                step="0.01"
                min="0"
                disabled={readOnly || savingSaldos}
                value={draftSaldoGas}
                onChange={(e) => setDraftSaldoGas(e.target.value)}
                placeholder={
                  col11Gasolina.saldoSource === 'auto' && col11Gasolina.saldoAnterior !== null
                    ? `Auto: ${col11Gasolina.saldoAnterior.toFixed(2)}`
                    : '0.00'
                }
                className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-7 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
              {!readOnly && draftSaldoGas !== '' && !savingSaldos && (
                <button
                  type="button"
                  onClick={() => setDraftSaldoGas('')}
                  title="Vaciar para heredar del mes anterior"
                  aria-label="Vaciar saldo anterior de Gasolina Regular"
                  className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Fila 140: Diésel Regular */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="modelo-5073-saldo-diesel"
                className="text-[11px] font-medium text-slate-700"
              >
                Diésel Regular (140)
              </label>
              <span
                className={`text-[10px] font-semibold ${
                  col11Diesel.saldoSource === 'manual'
                    ? 'text-[#0B4F8A]'
                    : col11Diesel.saldoSource === 'auto'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                }`}
              >
                {col11Diesel.saldoSource === 'manual'
                  ? 'Manual'
                  : col11Diesel.saldoSource === 'auto'
                    ? `Auto · ${formatPeriodShort(col11Diesel.sourcePeriodKey)}`
                    : 'Sin definir'}
              </span>
            </div>
            <div className="relative flex items-center">
              <input
                id="modelo-5073-saldo-diesel"
                type="number"
                step="0.01"
                min="0"
                disabled={readOnly || savingSaldos}
                value={draftSaldoDiesel}
                onChange={(e) => setDraftSaldoDiesel(e.target.value)}
                placeholder={
                  col11Diesel.saldoSource === 'auto' && col11Diesel.saldoAnterior !== null
                    ? `Auto: ${col11Diesel.saldoAnterior.toFixed(2)}`
                    : '0.00'
                }
                className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 pr-7 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
              />
              {!readOnly && draftSaldoDiesel !== '' && !savingSaldos && (
                <button
                  type="button"
                  onClick={() => setDraftSaldoDiesel('')}
                  title="Vaciar para heredar del mes anterior"
                  aria-label="Vaciar saldo anterior de Diésel Regular"
                  className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {!readOnly && (
            <button
              type="submit"
              disabled={savingSaldos}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#084685] disabled:opacity-60"
            >
              {savingSaldos ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Guardar saldos
            </button>
          )}
        </div>
      </form>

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
    </div>
  );
}
