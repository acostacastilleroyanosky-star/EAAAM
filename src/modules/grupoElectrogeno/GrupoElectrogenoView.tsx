import { useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Check,
  Clock,
  Copy,
  FileSpreadsheet,
  FileText,
  Fuel,
  Gauge,
  History,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { copyTextToClipboard } from '../../utils/clipboard';
import { ClosedPeriodBanner } from '../../components/ui/ClosedPeriodBanner';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
import {
  getLockedPeriodForDate,
  getLockedPeriodForYearMonth,
} from '../../types/periodos';
import {
  computeGeneratorDashboardStats,
  computeGeneratorOperationChain,
  computeMonthlyCumulativeSummary,
  round2,
  SPANISH_MONTHS,
  validateOperationDeletion,
} from '../../services/grupoElectrogenoEngine';
import {
  deleteGeneratorOperationDb,
  ensureGeneratorExistsDb,
  upsertGeneratorOperationsBatchDb,
  upsertGeneratorOperationDb,
  upsertGeneratorDb,
} from '../../services/operativosRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import { recordAuditSafely } from '../../services/auditRepository';
import { formatAuditTooltip, formatCompactAuditLabel } from '../../utils/auditFormat';
import type { TableColumn } from '../../types/domain';
import type {
  ComputedGeneratorOperation,
  GeneratorOperationRecord,
  GeneratorRecord,
} from '../../types/grupoElectrogeno';
import type { SubmoduleId } from '../../types/navigation';
import { formatNumber } from '../../utils/numberFormat';
import { CupetFuelTankWidget } from './components/CupetFuelTankWidget';
import { GeneratorFormModal } from './components/GeneratorFormModal';
import { OperationDetailModal } from './components/OperationDetailModal';
import { OperationFormModal } from './components/OperationFormModal';
import {
  exportAcumulativoExcel,
  exportAcumulativoPdf,
  exportAnexo1Excel,
  exportAnexo1Pdf,
  exportOperacionesExcel,
  exportOperacionesPdf,
} from './utils/exportAnexo1';

type GeeSubId =
  | 'gee_panel'
  | 'gee_datos'
  | 'gee_operaciones'
  | 'gee_acumulativo'
  | 'gee_reporte';

const VALID_GEE_SUBMODULES: GeeSubId[] = [
  'gee_panel',
  'gee_datos',
  'gee_operaciones',
  'gee_acumulativo',
  'gee_reporte',
];

interface OperationTableRow extends TableRowData {
  id: string;
}

interface GrupoElectrogenoViewProps {
  activeSubmodule: SubmoduleId | null;
  readOnly?: boolean;
  currentUserLabel: string;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

const OPERATIONS_COLUMNS: TableColumn[] = [
  { key: 'fecha', label: 'Fecha', align: 'center', sortable: true, sortType: 'date' },
  { key: 'tipoOperacion', label: 'Tipo', align: 'center', sortable: true },
  { key: 'horario', label: 'Horario', align: 'center', mono: true },
  { key: 'horometros', label: 'Horómetro', align: 'center', mono: true },
  {
    key: 'tiempoTrabajado',
    label: 'Tiempo (h)',
    align: 'center',
    mono: true,
    sortable: true,
    sortType: 'number',
  },
  {
    key: 'energiaGenerada',
    label: 'Energía',
    align: 'center',
    mono: true,
    sortable: true,
    sortType: 'number',
  },
  {
    key: 'combustibleAbastecido',
    label: 'Abast. (L)',
    align: 'center',
    mono: true,
    sortable: true,
    sortType: 'number',
  },
  {
    key: 'combustibleConsumido',
    label: 'Cons. (L)',
    align: 'center',
    mono: true,
    sortable: true,
    sortType: 'number',
  },
  {
    key: 'existenciaActual',
    label: 'Exist. (L)',
    align: 'center',
    mono: true,
    sortable: true,
    sortType: 'number',
  },
  {
    key: 'icLabel',
    label: 'IC (L/h)',
    align: 'center',
    mono: true,
  },
  {
    key: 'auditSummary',
    label: 'Auditoría',
    align: 'center',
    sortable: false,
  },
];

export function GrupoElectrogenoView({
  activeSubmodule,
  readOnly = false,
  currentUserLabel,
  onNotify,
}: GrupoElectrogenoViewProps) {
  const {
    catalogs,
    grupoElectrogeno,
    setGrupoElectrogeno,
    geeFilter,
    setGeeFilter,
    periodosCerrados,
  } = useAppData();
  const { generators, operationTypes, operations, uneMonthly } = grupoElectrogeno;

  const currentTab: GeeSubId = VALID_GEE_SUBMODULES.includes(activeSubmodule as GeeSubId)
    ? (activeSubmodule as GeeSubId)
    : 'gee_panel';

  const currentYear = new Date().getFullYear();

  const [selectedGeneratorId, setSelectedGeneratorId] = useState<string>(
    () => generators[0]?.id ?? 'gen-564'
  );
  const { year: selectedYear, month: selectedMonth, dateFrom, dateTo } = geeFilter;
  const isRangeActive = Boolean(dateFrom.trim() || dateTo.trim());

  const lockedPeriod = useMemo(() => {
    if (isRangeActive) {
      return (
        getLockedPeriodForDate(periodosCerrados, 'grupo_electrogeno', dateFrom) ??
        getLockedPeriodForDate(periodosCerrados, 'grupo_electrogeno', dateTo)
      );
    }
    return selectedMonth !== 'all'
      ? getLockedPeriodForYearMonth(
          periodosCerrados,
          'grupo_electrogeno',
          selectedYear,
          selectedMonth
        )
      : null;
  }, [periodosCerrados, isRangeActive, dateFrom, dateTo, selectedYear, selectedMonth]);

  // Modales
  const [opModalOpen, setOpModalOpen] = useState(false);
  const [editingOp, setEditingOp] = useState<GeneratorOperationRecord | null>(null);
  const [detailOp, setDetailOp] = useState<ComputedGeneratorOperation | null>(null);
  const [deleteTargetOp, setDeleteTargetOp] = useState<ComputedGeneratorOperation | null>(null);

  const [genModalOpen, setGenModalOpen] = useState(false);
  const [editingGenerator, setEditingGenerator] = useState<GeneratorRecord | null>(null);
  const [recalcModalOpen, setRecalcModalOpen] = useState(false);

  // Observaciones editables en blanco para el Reporte ANEXO 1
  const [reportObservaciones, setReportObservaciones] = useState<Record<string, string>>({});
  const [copiedKpis, setCopiedKpis] = useState(false);
  const [copiedAcumulativoAll, setCopiedAcumulativoAll] = useState(false);
  const [copiedAcumulativoMonth, setCopiedAcumulativoMonth] = useState<number | null>(null);

  const activeGenerator = useMemo(
    () => generators.find((g) => g.id === selectedGeneratorId) ?? generators[0],
    [generators, selectedGeneratorId]
  );

  // Años disponibles dinámicamente + año actual
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, selectedYear]);
    operations.forEach((op) => {
      const yr = Number(op.fecha.slice(0, 4));
      if (Number.isInteger(yr) && yr > 1990) years.add(yr);
    });
    uneMonthly.forEach((u) => {
      if (Number.isInteger(u.year)) years.add(u.year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, operations, selectedYear, uneMonthly]);

  const activePeriodLabel = useMemo(() => {
    if (isRangeActive) {
      if (dateFrom && dateTo) return `${dateFrom} al ${dateTo}`;
      if (dateFrom) return `Desde ${dateFrom}`;
      return `Hasta ${dateTo}`;
    }
    return selectedMonth === 'all'
      ? `Año ${selectedYear}`
      : `${SPANISH_MONTHS[selectedMonth - 1]} ${selectedYear}`;
  }, [dateFrom, dateTo, isRangeActive, selectedMonth, selectedYear]);

  const fullGeneratorChain = useMemo(() => {
    if (!activeGenerator) return [];
    return computeGeneratorOperationChain(activeGenerator, operations);
  }, [activeGenerator, operations]);

  const dashboardStats = useMemo(() => {
    if (!activeGenerator) return null;
    return computeGeneratorDashboardStats({
      generator: activeGenerator,
      operations,
      year: selectedYear,
      month: selectedMonth,
      dateFrom,
      dateTo,
    });
  }, [activeGenerator, dateFrom, dateTo, operations, selectedMonth, selectedYear]);

  const cumulativeSummary = useMemo(() => {
    if (!activeGenerator) return null;
    return computeMonthlyCumulativeSummary({
      generator: activeGenerator,
      operations,
      uneRecords: uneMonthly,
      year: selectedYear,
    });
  }, [activeGenerator, operations, selectedYear, uneMonthly]);

  // Operaciones filtradas para la tabla operativa (ordenadas de más reciente a más antigua)
  const filteredOperationsChain = useMemo(() => {
    const monthPrefix =
      selectedMonth === 'all'
        ? `${selectedYear}-`
        : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    return fullGeneratorChain
      .filter((op) => {
        if (isRangeActive) {
          if (dateFrom && op.fecha < dateFrom) return false;
          if (dateTo && op.fecha > dateTo) return false;
        } else if (!op.fecha.startsWith(monthPrefix)) {
          return false;
        }
        return true;
      })
      .reverse();
  }, [
    dateFrom,
    dateTo,
    fullGeneratorChain,
    isRangeActive,
    selectedMonth,
    selectedYear,
  ]);

  // Operaciones filtradas para Reporte ANEXO 1 (más reciente primero por defecto)
  const reportOperationsChain = filteredOperationsChain;

  const reportTotals = useMemo(() => {
    const horas = round2(reportOperationsChain.reduce((a, r) => a + r.tiempoTrabajado, 0));
    const energia = round2(reportOperationsChain.reduce((a, r) => a + r.energiaGenerada, 0));
    const abast = round2(reportOperationsChain.reduce((a, r) => a + r.combustibleAbastecido, 0));
    const cons = round2(reportOperationsChain.reduce((a, r) => a + r.combustibleConsumido, 0));
    // Como reportOperationsChain está en orden descendente, el saldo más reciente es el primero [0]
    const lastExistencia =
      reportOperationsChain.length > 0
        ? reportOperationsChain[0].existenciaActual
        : null;
    const ic = horas > 0 ? round2(cons / horas) : null;
    return { horas, energia, abast, cons, lastExistencia, ic };
  }, [reportOperationsChain]);

  const historicalDifferentCoefCount = useMemo(() => {
    if (!activeGenerator) return 0;
    return operations.filter(
      (op) =>
        op.generatorId === activeGenerator.id &&
        op.coeficienteEnergiaAplicado !== activeGenerator.parameters.coeficienteEnergia
    ).length;
  }, [activeGenerator, operations]);

  // Handlers CRUD de Operaciones
  const handleSaveOperation = async (record: GeneratorOperationRecord, isEdit: boolean) => {
    if (readOnly) return;
    try {
      if (activeGenerator) {
        await ensureGeneratorExistsDb(activeGenerator);
      }
      await upsertGeneratorOperationDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la operación.'),
        'error'
      );
      return;
    }

    recordAuditSafely({
      action: isEdit ? 'EDITAR' : 'CREAR',
      module: 'grupo_electrogeno',
      entity: 'Operación Grupo Electrógeno',
      recordId: record.id,
      summary: `IDGEE ${activeGenerator?.idgee ?? record.generatorId} · ${record.fecha} ${record.horaInicial} (${record.tipoOperacion})`,
      actorName: currentUserLabel,
      metadata: {
        generatorId: record.generatorId,
        fecha: record.fecha,
        tipoOperacion: record.tipoOperacion,
        combustibleAbastecido: record.combustibleAbastecido,
        combustibleConsumido: record.combustibleConsumido,
      },
    });

    setGrupoElectrogeno((prev) => ({
      ...prev,
      operations: isEdit
        ? prev.operations.map((op) => (op.id === record.id ? record : op))
        : [...prev.operations, record],
    }));

    setOpModalOpen(false);
    setEditingOp(null);
    onNotify(
      isEdit ? 'Operación actualizada' : 'Operación registrada',
      `Se guardó el registro del ${record.fecha} (${record.tipoOperacion}) para IDGEE ${activeGenerator?.idgee}.`,
      'success'
    );
  };

  const handleConfirmDeleteOperation = async () => {
    if (readOnly || !deleteTargetOp || !activeGenerator) return;
    const check = validateOperationDeletion({
      generator: activeGenerator,
      existingOperations: operations,
      operationIdToDelete: deleteTargetOp.id,
    });

    if (!check.valid) {
      onNotify(
        'Eliminación bloqueada por consistencia',
        check.reason ?? 'La eliminación rompe la secuencia cronológica de combustible.',
        'error'
      );
      setDeleteTargetOp(null);
      return;
    }

    const target = deleteTargetOp;
    try {
      await deleteGeneratorOperationDb(target.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar la operación.'),
        'error'
      );
      return;
    }

    recordAuditSafely({
      action: 'ELIMINAR',
      module: 'grupo_electrogeno',
      entity: 'Operación Grupo Electrógeno',
      recordId: target.id,
      summary: `Eliminada operación IDGEE ${activeGenerator.idgee} · ${target.fecha} ${target.horaInicial} (${target.tipoOperacion})`,
      actorName: currentUserLabel,
      sensitive: true,
      metadata: {
        generatorId: target.generatorId,
        fecha: target.fecha,
        tipoOperacion: target.tipoOperacion,
      },
    });

    setGrupoElectrogeno((prev) => ({
      ...prev,
      operations: prev.operations.filter((op) => op.id !== target.id),
    }));

    onNotify(
      'Operación eliminada',
      `Se eliminó el registro del ${target.fecha} (${target.horaInicial}).`,
      'info'
    );
    setDeleteTargetOp(null);
  };

  // Handlers CRUD de Generador & Parámetros
  const handleSaveGenerator = async (
    updatedGen: GeneratorRecord,
    isEdit: boolean,
    parameterChangeNote?: string
  ) => {
    if (readOnly) return;
    const existing = isEdit ? generators.find((g) => g.id === updatedGen.id) : undefined;
    const paramsChanged =
      existing &&
      (existing.parameters.indiceSinCargaLh !== updatedGen.parameters.indiceSinCargaLh ||
        existing.parameters.indiceConCargaLh !== updatedGen.parameters.indiceConCargaLh ||
        existing.parameters.coeficienteEnergia !== updatedGen.parameters.coeficienteEnergia ||
        existing.parameters.parametroCoberturaReserva1 !==
          updatedGen.parameters.parametroCoberturaReserva1 ||
        existing.parameters.parametroCoberturaReserva2 !==
          updatedGen.parameters.parametroCoberturaReserva2 ||
        existing.parameters.recordatorioOperativo !==
          updatedGen.parameters.recordatorioOperativo);

    const nextHistory =
      existing && paramsChanged
        ? [
            {
              id: `ph-${Date.now()}`,
              changedAt: new Date().toISOString(),
              changedBy: currentUserLabel,
              motivo: parameterChangeNote ?? 'Actualización de parámetros técnicos',
              previous: { ...existing.parameters },
              next: { ...updatedGen.parameters },
            },
            ...existing.parameterHistory,
          ]
        : updatedGen.parameterHistory;

    const finalGen: GeneratorRecord = isEdit
      ? { ...updatedGen, parameterHistory: nextHistory }
      : updatedGen;

    try {
      await upsertGeneratorDb(finalGen);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el grupo electrógeno.'),
        'error'
      );
      return;
    }

    recordAuditSafely({
      action: isEdit ? 'EDITAR' : 'CREAR',
      module: 'grupo_electrogeno',
      entity: 'Ficha Grupo Electrógeno',
      recordId: finalGen.id,
      summary: `IDGEE ${finalGen.idgee} · ${finalGen.marca} (${finalGen.capacidadKva} kVA)${paramsChanged ? ' · Parámetros técnicos modificados' : ''}`,
      actorName: currentUserLabel,
      sensitive: Boolean(paramsChanged),
      metadata: {
        idgee: finalGen.idgee,
        paramsChanged: Boolean(paramsChanged),
        note: parameterChangeNote ?? '',
      },
    });

    setGrupoElectrogeno((prev) => ({
      ...prev,
      generators: isEdit
        ? prev.generators.map((g) => (g.id === finalGen.id ? finalGen : g))
        : [...prev.generators, finalGen],
    }));

    if (!isEdit) {
      setSelectedGeneratorId(finalGen.id);
    }

    setGenModalOpen(false);
    setEditingGenerator(null);
    onNotify(
      isEdit ? 'Ficha técnica actualizada' : 'Grupo electrógeno registrado',
      `Se guardó el equipo IDGEE ${finalGen.idgee} (${finalGen.marca} · ${finalGen.capacidadKva} kVA).`,
      'success'
    );
  };

  const handleRecalculateHistoricalEnergy = async () => {
    if (!activeGenerator) return;
    const nowIso = new Date().toISOString();
    const coef = activeGenerator.parameters.coeficienteEnergia;
    const updatedOps = operations
      .filter((op) => op.generatorId === activeGenerator.id)
      .map((op) => ({
        ...op,
        coeficienteEnergiaAplicado: coef,
        updatedAt: nowIso,
        updatedBy: currentUserLabel,
      }));

    try {
      await upsertGeneratorOperationsBatchDb(updatedOps);
    } catch (err) {
      onNotify(
        'Error al actualizar en Firebase',
        formatReadableFirebaseError(err, 'No se pudieron recalcular las operaciones.'),
        'error'
      );
      return;
    }

    recordAuditSafely({
      action: 'CONFIG',
      module: 'grupo_electrogeno',
      entity: 'Recálculo energía histórica',
      recordId: activeGenerator.id,
      summary: `Coeficiente ${coef} aplicado a ${updatedOps.length} operaciones de IDGEE ${activeGenerator.idgee}`,
      actorName: currentUserLabel,
      sensitive: true,
      metadata: { generatorId: activeGenerator.id, coef, operationsCount: updatedOps.length },
    });

    setGrupoElectrogeno((prev) => ({
      ...prev,
      operations: prev.operations.map((op) =>
        op.generatorId === activeGenerator.id
          ? {
              ...op,
              coeficienteEnergiaAplicado: coef,
              updatedAt: nowIso,
              updatedBy: currentUserLabel,
            }
          : op
      ),
    }));
    setRecalcModalOpen(false);
    onNotify(
      'Energía recalculada',
      `Se aplicó explícitamente el coeficiente vigente (${coef}) a las operaciones del grupo IDGEE ${activeGenerator.idgee}.`,
      'success'
    );
  };

  if (!activeGenerator || !dashboardStats || !cumulativeSummary) {
    return null;
  }

  // Filas formateadas para DataTable de Operaciones
  const operationsTableRows: OperationTableRow[] = filteredOperationsChain.map((op) => ({
    id: op.id,
    fecha: op.fecha,
    tipoOperacion: op.tipoOperacion,
    horario:
      op.horaInicial && op.horaFinal
        ? `${op.horaInicial}-${op.horaFinal}`
        : op.horaInicial || op.horaFinal || '—',
    horometros: `${formatNumber(op.horometroInicial)}-${formatNumber(op.horometroFinal)}`,
    tiempoTrabajado: op.tiempoTrabajado,
    energiaGenerada: op.energiaGenerada,
    combustibleAbastecido: op.combustibleAbastecido,
    combustibleConsumido: op.combustibleConsumido,
    existenciaActual: op.existenciaActual,
    icLabel: op.ic !== null ? formatNumber(op.ic) : 'N/D',
    auditSummary: formatCompactAuditLabel(op),
    auditTooltip: formatAuditTooltip(op),
  }));

  const reservaMinimaLitros = round2(
    activeGenerator.parameters.parametroCoberturaReserva1 +
      activeGenerator.parameters.parametroCoberturaReserva2
  );

  const handleYearChange = (yearValue: number) => {
    setGeeFilter((prev) => ({
      ...prev,
      year: yearValue,
      dateFrom: '',
      dateTo: '',
    }));
  };

  const handleMonthChange = (rawMonth: string) => {
    setGeeFilter((prev) => ({
      ...prev,
      month: rawMonth === 'all' ? 'all' : Number(rawMonth),
      dateFrom: '',
      dateTo: '',
    }));
  };

  const handleDateFromChange = (value: string) => {
    setGeeFilter((prev) => ({
      ...prev,
      dateFrom: value,
    }));
  };

  const handleDateToChange = (value: string) => {
    setGeeFilter((prev) => ({
      ...prev,
      dateTo: value,
    }));
  };

  const handleClearDateRange = () => {
    setGeeFilter((prev) => ({
      ...prev,
      dateFrom: '',
      dateTo: '',
    }));
  };

  const renderSharedPeriodControls = (extraFields?: ReactNode) => (
    <div className="flex w-full flex-nowrap items-end gap-2.5 overflow-x-auto">
      {generators.length > 1 && (
        <div className="min-w-[140px] flex-1">
          <label className="block text-[11px] font-medium text-slate-600 whitespace-nowrap">
            Grupo electrógeno
          </label>
          <select
            aria-label="Seleccionar grupo electrógeno"
            value={activeGenerator.id}
            onChange={(e) => setSelectedGeneratorId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            {generators.map((g) => (
              <option key={g.id} value={g.id}>
                IDGEE {g.idgee} — {g.entidadObjetivo} ({formatNumber(g.capacidadKva)} kVA)
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="min-w-[100px] flex-1">
        <label className="block text-[11px] font-medium text-slate-600 whitespace-nowrap">
          Año
        </label>
        <select
          aria-label="Seleccionar año"
          value={selectedYear}
          onChange={(e) => handleYearChange(Number(e.target.value))}
          className={`mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none ${
            isRangeActive ? 'opacity-60' : ''
          }`}
        >
          {availableYears.map((yr) => (
            <option key={yr} value={yr}>
              Año {yr}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-[120px] flex-1">
        <label className="block text-[11px] font-medium text-slate-600 whitespace-nowrap">
          Meses
        </label>
        <select
          aria-label="Seleccionar mes"
          value={selectedMonth}
          onChange={(e) => handleMonthChange(e.target.value)}
          className={`mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none ${
            isRangeActive ? 'opacity-60' : ''
          }`}
        >
          <option value="all">Todos los meses</option>
          {SPANISH_MONTHS.map((label, idx) => (
            <option key={idx + 1} value={idx + 1}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-[130px] flex-1">
        <label className="block text-[11px] font-medium text-slate-600 whitespace-nowrap">
          Intervalo · Desde
        </label>
        <input
          type="date"
          aria-label="Fecha inicial del intervalo"
          value={dateFrom}
          onChange={(e) => handleDateFromChange(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="min-w-[130px] flex-1">
        <label className="block text-[11px] font-medium text-slate-600 whitespace-nowrap">
          Intervalo · Hasta
        </label>
        <input
          type="date"
          aria-label="Fecha final del intervalo"
          value={dateTo}
          onChange={(e) => handleDateToChange(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
        />
      </div>

      {extraFields}

      {isRangeActive && (
        <button
          type="button"
          onClick={handleClearDateRange}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          title="Volver al filtro por año y mes"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Limpiar
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-3.5">
      {/* ===================================================================== */}
      {/* 1. PANEL DE CONTROL (SOLO FILTROS + INDICADORES COMPACTOS)            */}
      {/* ===================================================================== */}
      {currentTab === 'gee_panel' && (
        <div className="space-y-3">
          {/* Barra exclusiva de filtros distribuidos en un solo renglón */}
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            {renderSharedPeriodControls()}
          </div>

          <ClosedPeriodBanner lockedPeriod={lockedPeriod} moduleId="grupo_electrogeno" compact />

          {/* Tarjetas KPI agrupadas en una tarjeta general (izquierda) + Tanque CUPET (derecha) */}
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
            <div className="relative flex flex-col justify-center rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:col-span-7">
              <button
                type="button"
                onClick={() => {
                  const existenciaValue =
                    dashboardStats.existenciaActualCombustible !== null
                      ? `${formatNumber(dashboardStats.existenciaActualCombustible)} L`
                      : 'Sin registros';
                  const existenciaMeta = dashboardStats.ultimaOperacionPeriodo
                    ? `Saldo al ${dashboardStats.ultimaOperacionPeriodo.fecha}`
                    : 'Sin registros en el período';
                  const icValue =
                    dashboardStats.indiceRealConsumo !== null
                      ? `${formatNumber(dashboardStats.indiceRealConsumo)} L/h`
                      : 'No disponible';
                  const text = [
                    `Grupo electrógeno · IDGEE ${activeGenerator.idgee} (${activeGenerator.entidadObjetivo})`,
                    `Período: ${activePeriodLabel}`,
                    `Total horas trabajadas: ${formatNumber(dashboardStats.totalHorasTrabajadas)} h`,
                    `Total energía generada: ${formatNumber(dashboardStats.totalEnergiaGenerada)}`,
                    `Combustible abastecido: ${formatNumber(dashboardStats.totalCombustibleAbastecido)} L`,
                    `Combustible consumido: ${formatNumber(dashboardStats.totalCombustibleConsumido)} L`,
                    `Existencia combustible: ${existenciaValue} (${existenciaMeta})`,
                    `Índice real consumo (IC): ${icValue}`,
                  ].join('\n');
                  void copyTextToClipboard(text).then((ok) => {
                    if (ok) {
                      setCopiedKpis(true);
                      onNotify(
                        'Indicadores copiados',
                        'Se copiaron las 6 tarjetas KPI al portapapeles.',
                        'success'
                      );
                      window.setTimeout(() => setCopiedKpis(false), 1800);
                    } else {
                      onNotify(
                        'No se pudo copiar',
                        'El navegador bloqueó el acceso al portapapeles.',
                        'error'
                      );
                    }
                  });
                }}
                title={copiedKpis ? 'Copiado' : 'Copiar las 6 tarjetas KPI'}
                aria-label="Copiar los 6 indicadores KPI del grupo electrógeno"
                className={`absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-colors ${
                  copiedKpis
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-[#0B5CAD] hover:text-[#0B5CAD]'
                }`}
              >
                {copiedKpis ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <KpiCard
                  compact
                  title="Total horas trabajadas"
                  value={`${formatNumber(dashboardStats.totalHorasTrabajadas)} h`}
                  meta={activePeriodLabel}
                  icon={Clock}
                />
                <KpiCard
                  compact
                  title="Total energía generada"
                  value={formatNumber(dashboardStats.totalEnergiaGenerada)}
                  meta={`Coef.: ${formatNumber(activeGenerator.parameters.coeficienteEnergia)}`}
                  icon={Zap}
                />
                <KpiCard
                  compact
                  title="Combustible abastecido"
                  value={`${formatNumber(dashboardStats.totalCombustibleAbastecido)} L`}
                  meta="Entradas al tanque"
                  icon={Fuel}
                />
                <KpiCard
                  compact
                  title="Combustible consumido"
                  value={`${formatNumber(dashboardStats.totalCombustibleConsumido)} L`}
                  meta="Consumo real registrado"
                  icon={Activity}
                />
                <KpiCard
                  compact
                  title="Existencia combustible"
                  value={
                    dashboardStats.existenciaActualCombustible !== null
                      ? `${formatNumber(dashboardStats.existenciaActualCombustible)} L`
                      : 'Sin registros'
                  }
                  meta={
                    dashboardStats.ultimaOperacionPeriodo
                      ? `Saldo al ${dashboardStats.ultimaOperacionPeriodo.fecha}`
                      : 'Sin registros en el período'
                  }
                  icon={BatteryCharging}
                />
                <KpiCard
                  compact
                  title="Índice real consumo (IC)"
                  value={
                    dashboardStats.indiceRealConsumo !== null
                      ? `${formatNumber(dashboardStats.indiceRealConsumo)} L/h`
                      : 'No disponible'
                  }
                  meta={
                    dashboardStats.totalHorasTrabajadas > 0
                      ? 'Consumido / Horas trabajadas'
                      : 'Requiere horas > 0.00'
                  }
                  icon={Gauge}
                />
              </div>
            </div>

            <div className="flex lg:col-span-5">
              <CupetFuelTankWidget
                currentLiters={dashboardStats.ultimaOperacion?.existenciaActual ?? null}
                coberturaHoras={dashboardStats.ultimaOperacion?.coberturaHoras ?? null}
                generatorCode={activeGenerator.idgee}
                generatorLocation={activeGenerator.entidadObjetivo}
                minReserveLiters={reservaMinimaLitros}
                maxCapacityLiters={10000}
                periodLabel={activePeriodLabel}
                onNotify={onNotify}
              />
            </div>
          </div>

          {dashboardStats.alertasHorarioCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Hay <strong className="tabular-nums">{dashboardStats.alertasHorarioCount}</strong>{' '}
                operación(es) en el período donde el horómetro difiere del intervalo horario ingresado.
              </span>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. DATOS DEL GENERADOR Y PARÁMETROS                                   */}
      {/* ===================================================================== */}
      {currentTab === 'gee_datos' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Gauge className="h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Ficha técnica del grupo electrógeno · IDGEE {activeGenerator.idgee}
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Datos institucionales y parámetros de operación configurables del modelo
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {generators.length > 1 && (
                <select
                  aria-label="Seleccionar grupo electrógeno"
                  value={activeGenerator.id}
                  onChange={(e) => setSelectedGeneratorId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  {generators.map((g) => (
                    <option key={g.id} value={g.id}>
                      IDGEE {g.idgee} — {g.entidadObjetivo} ({g.capacidadKva} kVA)
                    </option>
                  ))}
                </select>
              )}
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGenerator(null);
                      setGenModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Nuevo grupo electrógeno
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGenerator(activeGenerator);
                      setGenModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Editar ficha y parámetros
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Datos Técnicos */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h4 className="text-xs font-semibold text-slate-900">Identificación institucional</h4>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-500">Provincia</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.provincia}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Municipio</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.municipio}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Organismo</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.organismo}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Empresa</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.empresa}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Entidad u objetivo</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {activeGenerator.entidadObjetivo}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Marca</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.marca}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Capacidad</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNumber(activeGenerator.capacidadKva)} kVA
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">IDGEE</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-[#0B5CAD]">
                    {activeGenerator.idgee}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Estado operativo</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{activeGenerator.estado}</dd>
                </div>
                <div className="col-span-2 border-t border-slate-100 pt-2.5">
                  <dt className="text-[11px] text-slate-500">Tarjeta magnética asociada</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {(() => {
                      if (!activeGenerator.tarjetaId) {
                        return 'Sin tarjeta asociada (Tiro directo)';
                      }
                      const card = catalogs.tarjetas.find(
                        (t) => t.id === activeGenerator.tarjetaId
                      );
                      if (!card) {
                        return 'Tarjeta no encontrada en el catálogo';
                      }
                      const fuelName = catalogs.combustible.find(
                        (c) => c.id === card.combustibleId
                      )?.nombre;
                      return (
                        <span>
                          <span className="font-mono font-semibold text-[#0B5CAD]">
                            {card.numeroTarjeta}
                          </span>
                          {fuelName ? ` · ${fuelName}` : ''}
                          {` · ${card.estado}`}
                        </span>
                      );
                    })()}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Parámetros configurables */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900">
                  Parámetros de cálculo configurables
                </h4>
                {historicalDifferentCoefCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setRecalcModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Recalcular ({historicalDifferentCoefCount}) con coef. vigente
                  </button>
                )}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-500">
                    Índice sin carga (fijo en modelo Excel)
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNumber(activeGenerator.parameters.indiceSinCargaLh)} L/h
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Índice con carga</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNumber(activeGenerator.parameters.indiceConCargaLh)} L/h
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Coeficiente de energía</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNumber(activeGenerator.parameters.coeficienteEnergia)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Reserva mínima (P1 + P2)</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNumber(activeGenerator.parameters.parametroCoberturaReserva1)} +{' '}
                    {formatNumber(activeGenerator.parameters.parametroCoberturaReserva2)} ={' '}
                    {formatNumber(reservaMinimaLitros)} L
                  </dd>
                </div>
                <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-[11px] font-medium text-slate-600">
                    Recordatorio operativo configurado
                  </dt>
                  <dd className="mt-1 text-xs text-slate-800">
                    {activeGenerator.parameters.recordatorioOperativo || 'Sin nota configurada.'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Trazabilidad de cambios en parámetros */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <h4 className="text-xs font-semibold text-slate-900">
                Historial de cambios de parámetros ({activeGenerator.parameterHistory.length})
              </h4>
            </div>
            {activeGenerator.parameterHistory.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No se han realizado modificaciones sobre los parámetros iniciales de referencia.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2">Fecha y usuario</th>
                      <th className="px-3 py-2">Motivo</th>
                      <th className="px-3 py-2">Valores anteriores</th>
                      <th className="px-3 py-2">Valores nuevos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeGenerator.parameterHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                          <p className="font-mono text-[11px]">
                            {new Date(h.changedAt).toLocaleString('es-CU')}
                          </p>
                          <p className="text-[11px] text-slate-500">{h.changedBy}</p>
                        </td>
                        <td className="px-3 py-2 text-slate-800">{h.motivo}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500 tabular-nums">
                          SinC: {formatNumber(h.previous.indiceSinCargaLh)} | ConC: {formatNumber(h.previous.indiceConCargaLh)} | Coef: {formatNumber(h.previous.coeficienteEnergia)} | Res: {formatNumber(h.previous.parametroCoberturaReserva1)}+{formatNumber(h.previous.parametroCoberturaReserva2)}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] font-medium text-slate-900 tabular-nums">
                          SinC: {formatNumber(h.next.indiceSinCargaLh)} | ConC: {formatNumber(h.next.indiceConCargaLh)} | Coef: {formatNumber(h.next.coeficienteEnergia)} | Res: {formatNumber(h.next.parametroCoberturaReserva1)}+{formatNumber(h.next.parametroCoberturaReserva2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. REGISTRO DE OPERACIONES (ANEXO 1)                                  */}
      {/* ===================================================================== */}
      {currentTab === 'gee_operaciones' && (
        <div className="space-y-4">
          {/* Filtros compartidos + botones de exportación y Nueva operación en el mismo renglón */}
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            {renderSharedPeriodControls(
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportOperacionesExcel({
                      generator: activeGenerator,
                      periodLabel: activePeriodLabel,
                      operations: filteredOperationsChain,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportOperacionesPdf({
                      generator: activeGenerator,
                      periodLabel: activePeriodLabel,
                      operations: filteredOperationsChain,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar PDF
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingOp(null);
                      setOpModalOpen(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#0B5CAD]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Nueva operación
                  </button>
                )}
              </div>
            )}
          </div>

          <ClosedPeriodBanner lockedPeriod={lockedPeriod} moduleId="grupo_electrogeno" compact />

          {/* Hoja Registro de operaciones con encabezado institucional */}
          <div className="print-area rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
            {/* Encabezado institucional */}
            <div className="flex flex-col items-center gap-2 border-b-2 border-slate-800 pb-4 sm:grid sm:grid-cols-[80px_1fr_80px] sm:items-center sm:gap-4">
              <div className="flex items-center justify-center sm:justify-start">
                <img
                  src="/assets/aistudio/Logo_f3a2e24c.jpg"
                  alt="Logo Aguas Mariel"
                  className="h-16 w-16 object-contain"
                />
              </div>
              <div className="text-center">
                <h3 className="font-display text-base font-bold tracking-wide text-slate-900 uppercase sm:text-lg">
                  Empresa de Acueducto y Alcantarillado Aguas Mariel
                </h3>
                <p className="mt-1 text-[11px] font-normal text-slate-700">
                  Registro de operaciones · Grupo electrógeno
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  IDGEE {activeGenerator.idgee} · {activeGenerator.entidadObjetivo} &nbsp;|&nbsp; Período: {activePeriodLabel}
                </p>
              </div>
              <div className="hidden sm:block" aria-hidden="true" />
            </div>

            {/* Datos generales del grupo electrógeno */}
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded border border-slate-300 bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Provincia: </span>
                <strong className="text-slate-900">{activeGenerator.provincia}</strong>
              </div>
              <div>
                <span className="text-slate-500">Municipio: </span>
                <strong className="text-slate-900">{activeGenerator.municipio}</strong>
              </div>
              <div>
                <span className="text-slate-500">Organismo: </span>
                <strong className="text-slate-900">{activeGenerator.organismo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Empresa: </span>
                <strong className="text-slate-900">{activeGenerator.empresa}</strong>
              </div>
              <div>
                <span className="text-slate-500">Entidad u objetivo: </span>
                <strong className="text-slate-900">{activeGenerator.entidadObjetivo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Marca: </span>
                <strong className="text-slate-900">{activeGenerator.marca}</strong>
              </div>
              <div>
                <span className="text-slate-500">Capacidad: </span>
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatNumber(activeGenerator.capacidadKva)} kVA
                </strong>
              </div>
              <div>
                <span className="text-slate-500">IDGEE: </span>
                <strong className="font-mono text-slate-900">{activeGenerator.idgee}</strong>
              </div>
            </div>

            <div className="mt-4">
              <DataTable<OperationTableRow>
                compact
                columns={OPERATIONS_COLUMNS}
                rows={operationsTableRows}
                sortable
                pageSize={30}
                showSearch={false}
                emptyTitle="Sin operaciones registradas"
                emptyDescription="No hay operaciones cargadas para este grupo electrógeno y período. Registra la primera operación indicando la existencia inicial física de combustible."
                emptyActionLabel="Registrar primera operación"
                renderCell={(colKey, value, row) => {
                  const full = filteredOperationsChain.find((o) => o.id === row.id);
                  if (colKey === 'tiempoTrabajado' && full) {
                    return (
                      <span className="inline-flex items-center justify-center gap-1">
                        <span>{formatNumber(full.tiempoTrabajado)}</span>
                        {full.hasTimeMismatchWarning && (
                          <span
                            title={full.timeMismatchMessage ?? 'Diferencia horómetro vs horario'}
                            className="text-amber-600"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    );
                  }
                  if (colKey === 'energiaGenerada' && full) {
                    return formatNumber(full.energiaGenerada);
                  }
                  if (colKey === 'combustibleAbastecido' && full) {
                    return full.combustibleAbastecido > 0 ? (
                      <span className="font-semibold text-emerald-700">
                        +{formatNumber(full.combustibleAbastecido)}
                      </span>
                    ) : (
                      '0.00'
                    );
                  }
                  if (colKey === 'combustibleConsumido' && full) {
                    return full.combustibleConsumido > 0 ? (
                      <span className="font-semibold text-amber-700">
                        -{formatNumber(full.combustibleConsumido)}
                      </span>
                    ) : (
                      '0.00'
                    );
                  }
                  if (colKey === 'existenciaActual' && full) {
                    return (
                      <span className="font-semibold text-slate-900">
                        {formatNumber(full.existenciaActual)}
                      </span>
                    );
                  }
                  if (colKey === 'auditSummary') {
                    return (
                      <span
                        className="text-[11px] text-slate-500 whitespace-nowrap"
                        title={String(row.auditTooltip ?? '')}
                      >
                        {value || '—'}
                      </span>
                    );
                  }
                  return value ?? '—';
                }}
                onViewRow={(row) => {
                  const found = filteredOperationsChain.find((o) => o.id === row.id);
                  if (found) setDetailOp(found);
                }}
                onEditRow={
                  readOnly
                    ? undefined
                    : (row) => {
                        const found = operations.find((o) => o.id === row.id);
                        if (found) {
                          setEditingOp(found);
                          setOpModalOpen(true);
                        }
                      }
                }
                onDeleteRow={
                  readOnly
                    ? undefined
                    : (row) => {
                        const found = filteredOperationsChain.find((o) => o.id === row.id);
                        if (found) setDeleteTargetOp(found);
                      }
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. RESUMEN ACUMULATIVO ("Hoja acumulativa")                           */}
      {/* ===================================================================== */}
      {currentTab === 'gee_acumulativo' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Resumen acumulativo anual · Año {selectedYear}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Consolidado de 12 meses basado en operaciones registradas.
              </p>
            </div>
            <div className="flex flex-wrap shrink-0 items-center gap-2">
              {generators.length > 1 && (
                <select
                  aria-label="Seleccionar grupo electrógeno"
                  value={activeGenerator.id}
                  onChange={(e) => setSelectedGeneratorId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  {generators.map((g) => (
                    <option key={g.id} value={g.id}>
                      IDGEE {g.idgee} — {g.entidadObjetivo} ({formatNumber(g.capacidadKva)} kVA)
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Seleccionar año"
                value={selectedYear}
                onChange={(e) => handleYearChange(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Año {yr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  exportAcumulativoExcel({
                    generator: activeGenerator,
                    summary: cumulativeSummary,
                  })
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportAcumulativoPdf({
                    generator: activeGenerator,
                    summary: cumulativeSummary,
                  })
                }
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar PDF
              </button>
            </div>
          </div>

          {/* Hoja Resumen acumulativo con encabezado institucional */}
          <div className="print-area rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
            {/* Encabezado institucional */}
            <div className="flex flex-col items-center gap-2 border-b-2 border-slate-800 pb-4 sm:grid sm:grid-cols-[80px_1fr_80px] sm:items-center sm:gap-4">
              <div className="flex items-center justify-center sm:justify-start">
                <img
                  src="/assets/aistudio/Logo_f3a2e24c.jpg"
                  alt="Logo Aguas Mariel"
                  className="h-16 w-16 object-contain"
                />
              </div>
              <div className="text-center">
                <h3 className="font-display text-base font-bold tracking-wide text-slate-900 uppercase sm:text-lg">
                  Empresa de Acueducto y Alcantarillado Aguas Mariel
                </h3>
                <p className="mt-1 text-[11px] font-normal text-slate-700">
                  Resumen mensual de operaciones del Grupo Electrógeno
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Período: Año {selectedYear}
                </p>
              </div>
              <div className="hidden sm:block" aria-hidden="true" />
            </div>

            {/* Datos generales del grupo electrógeno */}
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded border border-slate-300 bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Provincia: </span>
                <strong className="text-slate-900">{activeGenerator.provincia}</strong>
              </div>
              <div>
                <span className="text-slate-500">Municipio: </span>
                <strong className="text-slate-900">{activeGenerator.municipio}</strong>
              </div>
              <div>
                <span className="text-slate-500">Organismo: </span>
                <strong className="text-slate-900">{activeGenerator.organismo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Empresa: </span>
                <strong className="text-slate-900">{activeGenerator.empresa}</strong>
              </div>
              <div>
                <span className="text-slate-500">Entidad u objetivo: </span>
                <strong className="text-slate-900">{activeGenerator.entidadObjetivo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Marca: </span>
                <strong className="text-slate-900">{activeGenerator.marca}</strong>
              </div>
              <div>
                <span className="text-slate-500">Capacidad: </span>
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatNumber(activeGenerator.capacidadKva)} kVA
                </strong>
              </div>
              <div>
                <span className="text-slate-500">IDGEE: </span>
                <strong className="font-mono text-slate-900">{activeGenerator.idgee}</strong>
              </div>
            </div>

            <div className="relative mt-4 rounded-xl border border-slate-200 bg-white shadow-xs">
            <button
              type="button"
              onClick={() => {
                const headerLine = `Resumen acumulativo anual · Año ${selectedYear} — IDGEE ${activeGenerator.idgee} (${activeGenerator.entidadObjetivo})`;
                const columnsLine = [
                  'Mes',
                  'Horas trabajadas',
                  'Combustible consumido',
                  'Índice de consumo real',
                  'Energía generada',
                  'Combustible abastecido',
                ].join('\t');
                const monthLines = cumulativeSummary.months.map((row) =>
                  [
                    row.monthLabel,
                    formatNumber(row.horasTrabajadas),
                    formatNumber(row.combustibleConsumido),
                    row.indiceConsumoReal !== null
                      ? formatNumber(row.indiceConsumoReal)
                      : 'No disponible',
                    formatNumber(row.energiaGenerada),
                    formatNumber(row.combustibleAbastecido),
                  ].join('\t')
                );
                const totalLine = [
                  `TOTAL ${selectedYear}`,
                  formatNumber(cumulativeSummary.totals.horasTrabajadas),
                  formatNumber(cumulativeSummary.totals.combustibleConsumido),
                  cumulativeSummary.totals.indiceConsumoReal !== null
                    ? formatNumber(cumulativeSummary.totals.indiceConsumoReal)
                    : 'No disponible',
                  formatNumber(cumulativeSummary.totals.energiaGenerada),
                  formatNumber(cumulativeSummary.totals.combustibleAbastecido),
                ].join('\t');

                void copyTextToClipboard(
                  [headerLine, columnsLine, ...monthLines, totalLine].join('\n')
                ).then((ok) => {
                  if (ok) {
                    setCopiedAcumulativoAll(true);
                    onNotify(
                      'Tabla copiada',
                      `Se copió el resumen acumulativo completo del año ${selectedYear}.`,
                      'success'
                    );
                    window.setTimeout(() => setCopiedAcumulativoAll(false), 1800);
                  } else {
                    onNotify(
                      'No se pudo copiar',
                      'El navegador bloqueó el acceso al portapapeles.',
                      'error'
                    );
                  }
                });
              }}
              title={copiedAcumulativoAll ? 'Copiado' : 'Copiar tabla completa'}
              aria-label="Copiar tabla completa de resumen acumulativo"
              className={`absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-colors ${
                copiedAcumulativoAll
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-[#0B5CAD] hover:text-[#0B5CAD]'
              }`}
            >
              {copiedAcumulativoAll ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
            </button>

            <div className="overflow-hidden rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                      <th className="px-4 py-3">Mes</th>
                      <th className="px-4 py-3 text-right">Horas trabajadas</th>
                      <th className="px-4 py-3 text-right">Combustible consumido</th>
                      <th className="px-4 py-3 text-right">Índice de consumo real</th>
                      <th className="px-4 py-3 text-right">Energía generada</th>
                      <th className="px-4 py-3 text-right">Combustible abastecido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cumulativeSummary.months.map((row) => {
                      const isRowCopied = copiedAcumulativoMonth === row.month;
                      return (
                        <tr key={row.month} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{row.monthLabel}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const icText =
                                    row.indiceConsumoReal !== null
                                      ? `${formatNumber(row.indiceConsumoReal)} L/h`
                                      : 'No disponible';
                                  const text = [
                                    `${row.monthLabel} ${selectedYear} — IDGEE ${activeGenerator.idgee}`,
                                    `Horas trabajadas: ${formatNumber(row.horasTrabajadas)} h`,
                                    `Combustible consumido: ${formatNumber(row.combustibleConsumido)} L`,
                                    `Índice de consumo real: ${icText}`,
                                    `Energía generada: ${formatNumber(row.energiaGenerada)}`,
                                    `Combustible abastecido: ${formatNumber(row.combustibleAbastecido)} L`,
                                  ].join('\n');
                                  void copyTextToClipboard(text).then((ok) => {
                                    if (ok) {
                                      setCopiedAcumulativoMonth(row.month);
                                      onNotify(
                                        'Mes copiado',
                                        `Se copiaron los datos de ${row.monthLabel} ${selectedYear}.`,
                                        'success'
                                      );
                                      window.setTimeout(
                                        () =>
                                          setCopiedAcumulativoMonth((prev) =>
                                            prev === row.month ? null : prev
                                          ),
                                        1800
                                      );
                                    } else {
                                      onNotify(
                                        'No se pudo copiar',
                                        'El navegador bloqueó el acceso al portapapeles.',
                                        'error'
                                      );
                                    }
                                  });
                                }}
                                title={
                                  isRowCopied
                                    ? 'Copiado'
                                    : `Copiar datos de ${row.monthLabel}`
                                }
                                aria-label={`Copiar datos de ${row.monthLabel}`}
                                className={`inline-flex h-5 w-5 -translate-y-0.5 items-center justify-center rounded-full border shadow-2xs transition-colors ${
                                  isRowCopied
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-200 bg-white text-slate-400 hover:border-[#0B5CAD] hover:text-[#0B5CAD]'
                                }`}
                              >
                                {isRowCopied ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                                )}
                              </button>
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {formatNumber(row.horasTrabajadas)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {formatNumber(row.combustibleConsumido)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {row.indiceConsumoReal !== null
                              ? formatNumber(row.indiceConsumoReal)
                              : 'No disponible'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {formatNumber(row.energiaGenerada)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {formatNumber(row.combustibleAbastecido)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-[#084685]/5 font-semibold text-slate-900">
                      <td className="px-4 py-3">TOTAL {selectedYear}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(cumulativeSummary.totals.horasTrabajadas)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(cumulativeSummary.totals.combustibleConsumido)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0B5CAD]">
                        {cumulativeSummary.totals.indiceConsumoReal !== null
                          ? formatNumber(cumulativeSummary.totals.indiceConsumoReal)
                          : 'No disponible'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatNumber(cumulativeSummary.totals.energiaGenerada)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-800">
                        {formatNumber(cumulativeSummary.totals.combustibleAbastecido)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. REPORTE (ANEXO 1)                                                  */}
      {/* ===================================================================== */}
      {currentTab === 'gee_reporte' && (
        <div className="space-y-4">
          {/* Controles compartidos de período/intervalo + exportación en un mismo renglón */}
          <div className="no-print rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            {renderSharedPeriodControls(
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportAnexo1Excel({
                      generator: activeGenerator,
                      periodLabel: activePeriodLabel,
                      operations: reportOperationsChain,
                      observacionesById: reportObservaciones,
                      totals: reportTotals,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportAnexo1Pdf({
                      generator: activeGenerator,
                      periodLabel: activePeriodLabel,
                      operations: reportOperationsChain,
                      observacionesById: reportObservaciones,
                      totals: reportTotals,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Exportar PDF
                </button>
              </div>
            )}
          </div>

          <ClosedPeriodBanner lockedPeriod={lockedPeriod} moduleId="grupo_electrogeno" compact />

          {/* Hoja imprimible modelo ANEXO 1 */}
          <div className="print-area rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
            {/* Encabezado institucional */}
            <div className="flex flex-col items-center gap-2 border-b-2 border-slate-800 pb-4 sm:grid sm:grid-cols-[80px_1fr_80px] sm:items-center sm:gap-4">
              <div className="flex items-center justify-center sm:justify-start">
                <img
                  src="/assets/aistudio/Logo_f3a2e24c.jpg"
                  alt="Logo Aguas Mariel"
                  className="h-16 w-16 object-contain"
                />
              </div>
              <div className="text-center">
                <h3 className="font-display text-base font-bold tracking-wide text-slate-900 uppercase sm:text-lg">
                  Empresa de Acueducto y Alcantarillado Aguas Mariel
                </h3>
                <p className="mt-1 text-[11px] font-normal text-slate-700">
                  Anexo 1 · Registro de operaciones de grupo electrógeno
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Período: {activePeriodLabel}
                </p>
              </div>
              <div className="hidden sm:block" aria-hidden="true" />
            </div>

            {/* Datos generales del grupo electrógeno */}
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded border border-slate-300 bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Provincia: </span>
                <strong className="text-slate-900">{activeGenerator.provincia}</strong>
              </div>
              <div>
                <span className="text-slate-500">Municipio: </span>
                <strong className="text-slate-900">{activeGenerator.municipio}</strong>
              </div>
              <div>
                <span className="text-slate-500">Organismo: </span>
                <strong className="text-slate-900">{activeGenerator.organismo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Empresa: </span>
                <strong className="text-slate-900">{activeGenerator.empresa}</strong>
              </div>
              <div>
                <span className="text-slate-500">Entidad u objetivo: </span>
                <strong className="text-slate-900">{activeGenerator.entidadObjetivo}</strong>
              </div>
              <div>
                <span className="text-slate-500">Marca: </span>
                <strong className="text-slate-900">{activeGenerator.marca}</strong>
              </div>
              <div>
                <span className="text-slate-500">Capacidad: </span>
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatNumber(activeGenerator.capacidadKva)} kVA
                </strong>
              </div>
              <div>
                <span className="text-slate-500">IDGEE: </span>
                <strong className="font-mono text-slate-900">{activeGenerator.idgee}</strong>
              </div>
            </div>

            {/* Tabla oficial ANEXO 1 */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse border border-slate-400 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-400 px-2 py-2 text-left">Fecha</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">Tipo</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">Hora ini.</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">Hora fin.</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Horóm. ini.</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Horóm. fin.</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Tiempo (h)</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Energía gen.</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Abast. (L)</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Cons. (L)</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">Exist. (L)</th>
                    <th className="border border-slate-400 px-2 py-2 text-right">IC</th>
                    <th className="border border-slate-400 px-2 py-2 text-left">Observaciones</th>
                    <th className="border border-slate-400 px-2 py-2 text-left">Firma</th>
                  </tr>
                </thead>
                <tbody>
                  {reportOperationsChain.length === 0 ? (
                    <tr>
                      <td
                        colSpan={14}
                        className="border border-slate-400 px-4 py-8 text-center text-xs text-slate-500"
                      >
                        No existen operaciones registradas para los criterios consultados.
                      </td>
                    </tr>
                  ) : (
                    reportOperationsChain.map((op) => (
                      <tr key={op.id}>
                        <td className="border border-slate-300 px-2 py-1.5 font-mono whitespace-nowrap">
                          {op.fecha}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-semibold">
                          {op.tipoOperacion}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                          {op.horaInicial || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                          {op.horaFinal || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.horometroInicial)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.horometroFinal)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.tiempoTrabajado)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.energiaGenerada)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.combustibleAbastecido)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {formatNumber(op.combustibleConsumido)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatNumber(op.existenciaActual)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                          {op.ic !== null ? formatNumber(op.ic) : 'N/D'}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1">
                          <input
                            type="text"
                            aria-label={`Observación del registro ${op.fecha} ${op.horaInicial}`}
                            value={reportObservaciones[op.id] ?? ''}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setReportObservaciones((prev) => ({
                                ...prev,
                                [op.id]: nextVal,
                              }));
                            }}
                            className="w-full min-w-[130px] rounded border border-slate-200 bg-slate-50/40 px-1.5 py-0.5 text-[11px] text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none print:hidden"
                          />
                          <span className="hidden print:inline">
                            {reportObservaciones[op.id] ?? ''}
                          </span>
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                          {op.firmaSupervisor || ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-semibold">
                    <td colSpan={6} className="border border-slate-400 px-2 py-2 text-right">
                      TOTALES DEL PERÍODO ({reportOperationsChain.length} reg.)
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumber(reportTotals.horas)}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumber(reportTotals.energia)}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumber(reportTotals.abast)}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumber(reportTotals.cons)}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {reportTotals.lastExistencia !== null
                        ? formatNumber(reportTotals.lastExistencia)
                        : '—'}
                    </td>
                    <td className="border border-slate-400 px-2 py-2 text-right font-mono tabular-nums">
                      {reportTotals.ic !== null ? formatNumber(reportTotals.ic) : 'N/D'}
                    </td>
                    <td colSpan={2} className="border border-slate-400 px-2 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modales compartidos */}
      <OperationFormModal
        open={opModalOpen}
        generator={activeGenerator}
        operationTypes={operationTypes}
        existingOperations={operations}
        editingOperation={editingOp}
        currentUserLabel={currentUserLabel}
        onClose={() => {
          setOpModalOpen(false);
          setEditingOp(null);
        }}
        onSave={handleSaveOperation}
      />

      <OperationDetailModal
        operation={detailOp}
        generator={activeGenerator}
        onClose={() => setDetailOp(null)}
        onEdit={(op) => {
          if (readOnly) return;
          const original = operations.find((item) => item.id === op.id) ?? null;
          setEditingOp(original);
          setOpModalOpen(true);
        }}
      />

      <GeneratorFormModal
        open={genModalOpen}
        editingGenerator={editingGenerator}
        existingGenerators={generators}
        tarjetas={catalogs.tarjetas}
        combustibles={catalogs.combustible}
        vehiculos={catalogs.vehiculos}
        currentUserLabel={currentUserLabel}
        onClose={() => {
          setGenModalOpen(false);
          setEditingGenerator(null);
        }}
        onSave={handleSaveGenerator}
      />

      {/* Modal confirmar eliminación */}
      <Modal
        open={Boolean(deleteTargetOp)}
        title="Confirmar eliminación de operación"
        subtitle={
          deleteTargetOp
            ? `${deleteTargetOp.fecha} · ${deleteTargetOp.horaInicial} (${deleteTargetOp.tipoOperacion})`
            : undefined
        }
        onClose={() => setDeleteTargetOp(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTargetOp(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteOperation}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar operación
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          ¿Deseas eliminar este registro de operación? El sistema verificará previamente que los saldos cronológicos posteriores de combustible no resulten negativos.
        </p>
      </Modal>

      {/* Modal confirmar recálculo explícito de energía histórica */}
      <Modal
        open={recalcModalOpen}
        title="Recalcular energía de registros históricos"
        subtitle={`GEE IDGEE ${activeGenerator.idgee}`}
        onClose={() => setRecalcModalOpen(false)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRecalcModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleRecalculateHistoricalEnergy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Aplicar coeficiente ({formatNumber(activeGenerator.parameters.coeficienteEnergia)})
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Esta acción actualizará explícitamente el coeficiente aplicado en{' '}
          <strong className="tabular-nums">{historicalDifferentCoefCount}</strong> registro(s) históricos al valor vigente ({formatNumber(activeGenerator.parameters.coeficienteEnergia)}) para recalcular su energía generada.
        </p>
      </Modal>
    </div>
  );
}
