import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  FileSpreadsheet,
  Fuel,
  History,
  Layers,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings2,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { ClosedPeriodBanner } from '../../components/ui/ClosedPeriodBanner';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
import {
  getLockedPeriodForDate,
  getLockedPeriodForYearMonth,
} from '../../types/periodos';
import { escapeCsvCell } from '../../utils/exportSanitize';
import { round2 } from '../../services/combustibleEngine';
import {
  buildDailyDistributionDocument,
  computeAllAssignmentMetrics,
  computeAllPlanMetrics,
  computeConsolidatedLoadsAndSupplies,
  computeControlDistributionRows,
  computeDistribucionesDashboardStats,
  SPANISH_MONTHS,
} from '../../services/distribucionesEngine';
import type { DistribucionesImportPreview } from '../../services/distribucionesImport';
import {
  deleteAssignmentDb,
  deleteDistributionDetailDb,
  deleteOtherSupplyDb,
  deletePlanDb,
  importDistribucionesBatchDb,
  saveDistribucionesAuxDb,
  upsertAssignmentDb,
  upsertDailyDistributionWithDetailsDb,
  upsertOtherSupplyDb,
  upsertPlanDb,
} from '../../services/operativosRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import type {
  DailyDistributionDetailRecord,
  DailyDistributionRecord,
  FuelAssignmentRecord,
  FuelPlanRecord,
  FuelSlotKey,
  OtherFuelSupplyRecord,
  PlanExecutionStatus,
} from '../../types/distribuciones';
import type { SubmoduleId } from '../../types/navigation';
import { formatMoney, formatNumber } from '../../utils/numberFormat';
import {
  deleteBoletaAsignacionDb,
  subscribeBoletasAsignacion,
  upsertBoletaAsignacionDb,
  type BoletaAsignacionRecord,
} from '../../services/boletaAsignacionRepository';
import { AssignmentFormModal } from './components/AssignmentFormModal';
import { BoletaAssignmentModal } from './components/BoletaAssignmentModal';
import { DailyDetailFormModal } from './components/DailyDetailFormModal';
import { DistribucionesCharts } from './components/DistribucionesCharts';
import { DistribucionesJsonImportModal } from './components/DistribucionesJsonImportModal';
import { OtherSupplyModal } from './components/OtherSupplyModal';
import { recordAuditSafely } from '../../services/auditRepository';
import { formatAuditTooltip, formatCompactAuditLabel } from '../../utils/auditFormat';
import { PlanFormModal } from './components/PlanFormModal';

type DistSubId =
  | 'dist_panel'
  | 'dist_planes'
  | 'dist_asignaciones'
  | 'dist_diaria'
  | 'dist_control'
  | 'dist_resumen'
  | 'dist_reportes';

type ReportTypeId =
  | 'diaria'
  | 'planes'
  | 'asignaciones'
  | 'control'
  | 'cargas_abast';

const VALID_DIST_SUBMODULES: DistSubId[] = [
  'dist_panel',
  'dist_planes',
  'dist_asignaciones',
  'dist_diaria',
  'dist_control',
  'dist_resumen',
  'dist_reportes',
];

interface DistribucionesViewProps {
  activeSubmodule: SubmoduleId | null;
  readOnly?: boolean;
  currentUserLabel: string;
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

function downloadExcelCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const csv = `\uFEFF${[
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function renderStatusBadge(status: PlanExecutionStatus) {
  const styles: Record<PlanExecutionStatus, string> = {
    Pendiente: 'border-slate-300 bg-slate-100 text-slate-700',
    Parcial: 'border-blue-300 bg-blue-50 text-blue-800',
    Cumplido: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    Excedido: 'border-red-300 bg-red-50 text-red-800',
  };
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function DistribucionesView({
  activeSubmodule,
  readOnly = false,
  currentUserLabel,
  onSelectSubmodule,
  onNotify,
}: DistribucionesViewProps) {
  const {
    catalogs,
    fuelMovements,
    grupoElectrogeno,
    distribuciones,
    setDistribuciones,
    distribucionesFilter,
    setDistribucionesFilter,
    periodosCerrados,
  } = useAppData();

  const currentTab: DistSubId = VALID_DIST_SUBMODULES.includes(activeSubmodule as DistSubId)
    ? (activeSubmodule as DistSubId)
    : 'dist_panel';

  const { plans, assignments, distributions, details, otherSupplies, auxiliary } =
    distribuciones;
  const { year: selectedYear, month: selectedMonth, fecha: selectedDate } =
    distribucionesFilter;

  const lockedPeriod = useMemo(
    () =>
      selectedMonth !== 'all'
        ? getLockedPeriodForYearMonth(periodosCerrados, 'distribuciones', selectedYear, selectedMonth)
        : currentTab === 'dist_diaria'
          ? getLockedPeriodForDate(periodosCerrados, 'distribuciones', selectedDate)
          : null,
    [periodosCerrados, selectedYear, selectedMonth, currentTab, selectedDate]
  );

  // Sub-tabs internos & filtros específicos por sección
  const [planesSubView, setPlanesSubView] = useState<'listado' | 'resumen'>('listado');
  const [planesFuelFilter, setPlanesFuelFilter] = useState('todos');

  const [asgPlanFilter, setAsgPlanFilter] = useState('todos');
  const [asgFuelFilter, setAsgFuelFilter] = useState('todos');
  const [asgAreaFilter, setAsgAreaFilter] = useState('todos');
  const [asgSearch, setAsgSearch] = useState('');

  const [showExcludedCards, setShowExcludedCards] = useState(false);

  const [ctrlFecha, setCtrlFecha] = useState('');
  const [ctrlPlanId, setCtrlPlanId] = useState('todos');
  const [ctrlFuelId, setCtrlFuelId] = useState('todos');
  const [ctrlTarjetaId, setCtrlTarjetaId] = useState('todos');
  const [ctrlMatricula, setCtrlMatricula] = useState('todos');
  const [ctrlResponsable, setCtrlResponsable] = useState('todos');
  const [ctrlArea, setCtrlArea] = useState('todos');

  const [resDesde, setResDesde] = useState('');
  const [resHasta, setResHasta] = useState('');
  const [resFuelId, setResFuelId] = useState('todos');
  const [resTarjeta, setResTarjeta] = useState('todos');
  const [resProcFilter, setResProcFilter] = useState<
    'todos' | 'Carga mediante tarjeta' | 'Abastecimiento por otro procedimiento'
  >('todos');

  const [selectedReportType, setSelectedReportType] = useState<ReportTypeId>('diaria');

  // Campos editables de cabecera del documento diario
  const [draftObsByDate, setDraftObsByDate] = useState<Record<string, string>>({});
  const [draftAprobadoByDate, setDraftAprobadoByDate] = useState<Record<string, string>>({});

  // Modales
  const [planModal, setPlanModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: FuelPlanRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [planHistoryTarget, setPlanHistoryTarget] = useState<FuelPlanRecord | null>(null);
  const [deletePlanTarget, setDeletePlanTarget] = useState<FuelPlanRecord | null>(null);

  const [boletas, setBoletas] = useState<BoletaAsignacionRecord[]>([]);
  const [boletasLoading, setBoletasLoading] = useState(true);
  const [boletasError, setBoletasError] = useState<string | null>(null);
  const [boletaSearch, setBoletaSearch] = useState('');
  const [boletaFuelFilter, setBoletaFuelFilter] = useState('todos');
  const [boletaDesde, setBoletaDesde] = useState('');
  const [boletaHasta, setBoletaHasta] = useState('');
  const [boletaModal, setBoletaModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: BoletaAsignacionRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [deleteBoletaTarget, setDeleteBoletaTarget] =
    useState<BoletaAsignacionRecord | null>(null);
  const [showLegacyAssignments, setShowLegacyAssignments] = useState(false);

  const [asgModal, setAsgModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: FuelAssignmentRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [deleteAsgTarget, setDeleteAsgTarget] = useState<FuelAssignmentRecord | null>(null);

  const [detailModal, setDetailModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: DailyDistributionDetailRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [deleteDetailTarget, setDeleteDetailTarget] =
    useState<DailyDistributionDetailRecord | null>(null);

  const [otherSupplyOpen, setOtherSupplyOpen] = useState(false);
  const [deleteOtherSupplyTarget, setDeleteOtherSupplyTarget] =
    useState<OtherFuelSupplyRecord | null>(null);

  const [jsonImportOpen, setJsonImportOpen] = useState(false);
  const [auxCatalogModalOpen, setAuxCatalogModalOpen] = useState(false);

  const currentYear = new Date().getFullYear();

  useEffect(() => {
    setBoletasLoading(true);
    setBoletasError(null);
    const unsubscribe = subscribeBoletasAsignacion(
      (list) => {
        setBoletas(list);
        setBoletasLoading(false);
      },
      (err) => {
        setBoletasError(
          formatReadableFirebaseError(err, 'No se pudieron cargar las asignaciones por boleta.')
        );
        setBoletasLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, selectedYear]);
    plans.forEach((p) => years.add(p.year));
    distributions.forEach((d) => years.add(d.year));
    boletas.forEach((b) => {
      if (b.year > 1990) years.add(b.year);
    });
    fuelMovements.forEach((m) => {
      const y = Number(m.fecha.slice(0, 4));
      if (y > 1990) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, selectedYear, plans, distributions, boletas, fuelMovements]);

  const activePeriodLabel =
    selectedMonth === 'all'
      ? `Año ${selectedYear}`
      : `${SPANISH_MONTHS[selectedMonth - 1]} ${selectedYear}`;

  // Cálculos principales
  const dashboardStats = useMemo(
    () =>
      computeDistribucionesDashboardStats({
        year: selectedYear,
        month: selectedMonth,
        plans,
        assignments,
        distributions,
        details,
        fuelMovements,
        catalogs,
        auxiliary,
      }),
    [
      selectedYear,
      selectedMonth,
      plans,
      assignments,
      distributions,
      details,
      fuelMovements,
      catalogs,
      auxiliary,
    ]
  );

  const allPlanMetrics = useMemo(
    () =>
      computeAllPlanMetrics({
        plans,
        assignments,
        details,
        fuelMovements,
        catalogs,
        auxiliary,
      }),
    [plans, assignments, details, fuelMovements, catalogs, auxiliary]
  );

  const filteredPlanMetrics = useMemo(
    () =>
      allPlanMetrics
        .filter((pm) => {
          if (pm.plan.year !== selectedYear) return false;
          if (selectedMonth !== 'all' && pm.plan.month !== selectedMonth) return false;
          if (planesFuelFilter !== 'todos' && pm.plan.combustibleId !== planesFuelFilter) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.plan.month - a.plan.month || a.plan.codigo.localeCompare(b.plan.codigo)),
    [allPlanMetrics, selectedYear, selectedMonth, planesFuelFilter]
  );

  const allAssignmentMetrics = useMemo(
    () =>
      computeAllAssignmentMetrics({
        assignments,
        plans,
        details,
        fuelMovements,
        catalogs,
        auxiliary,
      }),
    [assignments, plans, details, fuelMovements, catalogs, auxiliary]
  );

  const assignmentAreas = useMemo(
    () =>
      Array.from(new Set(allAssignmentMetrics.map((a) => a.area).filter(Boolean))).sort(),
    [allAssignmentMetrics]
  );

  const filteredAssignmentMetrics = useMemo(() => {
    const q = asgSearch.trim().toLowerCase();
    return allAssignmentMetrics.filter((am) => {
      if (am.assignment.year !== selectedYear) return false;
      if (selectedMonth !== 'all' && am.assignment.month !== selectedMonth) return false;
      if (asgPlanFilter !== 'todos' && am.assignment.planId !== asgPlanFilter) return false;
      if (asgFuelFilter !== 'todos' && am.assignment.combustibleId !== asgFuelFilter) {
        return false;
      }
      if (asgAreaFilter !== 'todos' && am.area !== asgAreaFilter) return false;
      if (q) {
        const hay = `${am.numeroTarjeta} ${am.matricula} ${am.responsable} ${am.equipo} ${am.planCodigo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allAssignmentMetrics,
    selectedYear,
    selectedMonth,
    asgPlanFilter,
    asgFuelFilter,
    asgAreaFilter,
    asgSearch,
  ]);

  const boletaFuelColumns = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string }>();
    for (const c of catalogs.combustible) {
      map.set(c.id, { id: c.id, nombre: c.nombre });
    }
    for (const b of boletas) {
      for (const l of b.lineas) {
        if (!map.has(l.combustibleId)) {
          map.set(l.combustibleId, {
            id: l.combustibleId,
            nombre: l.combustibleNombre,
          });
        }
      }
    }

    const rankFuel = (nombre: string): number => {
      const n = nombre
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (n.includes('diesel') || n.includes('gasoil')) return 0;
      if (n.includes('regular') || n.includes('b-90') || n.includes('b90')) return 1;
      if (n.includes('especial') || n.includes('b-94') || n.includes('b94')) return 2;
      if (n.includes('motor') || n.includes('b-83') || n.includes('b83')) return 3;
      return 10;
    };

    const all = Array.from(map.values()).sort((a, b) => {
      const rDiff = rankFuel(a.nombre) - rankFuel(b.nombre);
      return rDiff !== 0 ? rDiff : a.nombre.localeCompare(b.nombre, 'es');
    });

    if (boletaFuelFilter !== 'todos') {
      return all.filter((f) => f.id === boletaFuelFilter);
    }
    return all;
  }, [catalogs.combustible, boletas, boletaFuelFilter]);

  const filteredBoletas = useMemo(() => {
    const q = boletaSearch.trim().toLowerCase();
    const seen = new Set<string>();
    const hasRange = Boolean(boletaDesde || boletaHasta);
    return boletas.filter((b) => {
      if (seen.has(b.id)) return false;
      seen.add(b.id);
      if (!hasRange) {
        if (b.year !== selectedYear) return false;
        if (selectedMonth !== 'all' && b.month !== selectedMonth) return false;
      }
      if (boletaDesde && b.fecha < boletaDesde) return false;
      if (boletaHasta && b.fecha > boletaHasta) return false;
      if (
        boletaFuelFilter !== 'todos' &&
        !b.lineas.some((l) => l.combustibleId === boletaFuelFilter)
      ) {
        return false;
      }
      if (q) {
        const mesName = SPANISH_MONTHS[b.month - 1] ?? '';
        const fuelsText = b.lineas.map((l) => l.combustibleNombre).join(' ');
        const hay = `${b.numeroBoleta} ${b.fecha} ${mesName} ${fuelsText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    boletas,
    selectedYear,
    selectedMonth,
    boletaDesde,
    boletaHasta,
    boletaFuelFilter,
    boletaSearch,
  ]);

  const boletaSummaryByFuel = useMemo(() => {
    const totals = new Map<string, { id: string; nombre: string; litros: number; cup: number }>();
    for (const col of boletaFuelColumns) {
      totals.set(col.id, { id: col.id, nombre: col.nombre, litros: 0, cup: 0 });
    }
    for (const b of filteredBoletas) {
      for (const l of b.lineas) {
        const bucket = totals.get(l.combustibleId);
        if (!bucket) continue;
        bucket.litros = round2(bucket.litros + l.cantidadLitros);
        bucket.cup = round2(bucket.cup + l.importeCup);
      }
    }
    return Array.from(totals.values());
  }, [boletaFuelColumns, filteredBoletas]);

  const activeBoletaPeriodLabel = useMemo(() => {
    if (boletaDesde && boletaHasta) return `del ${boletaDesde} al ${boletaHasta}`;
    if (boletaDesde) return `desde ${boletaDesde}`;
    if (boletaHasta) return `hasta ${boletaHasta}`;
    return activePeriodLabel;
  }, [boletaDesde, boletaHasta, activePeriodLabel]);

  const dailyDocument = useMemo(
    () =>
      buildDailyDistributionDocument({
        fecha: selectedDate,
        catalogs,
        fuelMovements,
        plans,
        assignments,
        distributions,
        details,
        auxiliary,
      }),
    [
      selectedDate,
      catalogs,
      fuelMovements,
      plans,
      assignments,
      distributions,
      details,
      auxiliary,
    ]
  );

  const currentDocObservaciones =
    draftObsByDate[selectedDate] ?? dailyDocument.observaciones;
  const currentDocAprobadoPor =
    draftAprobadoByDate[selectedDate] ?? dailyDocument.aprobadoPor;

  // Control de distribuciones (Sección 8)
  const allControlRows = useMemo(
    () =>
      computeControlDistributionRows({
        plans,
        assignments,
        details,
        fuelMovements,
        catalogs,
        auxiliary,
        fechaFilter: ctrlFecha || undefined,
      }),
    [plans, assignments, details, fuelMovements, catalogs, auxiliary, ctrlFecha]
  );

  const controlFilterOptions = useMemo(
    () => ({
      matriculas: Array.from(
        new Set(allControlRows.map((r) => r.matricula).filter((m) => m && m !== '—'))
      ).sort(),
      responsables: Array.from(
        new Set(allControlRows.map((r) => r.responsable).filter(Boolean))
      ).sort(),
      areas: Array.from(new Set(allControlRows.map((r) => r.area).filter(Boolean))).sort(),
    }),
    [allControlRows]
  );

  const filteredControlRows = useMemo(
    () =>
      allControlRows.filter((row) => {
        if (row.year !== selectedYear) return false;
        if (selectedMonth !== 'all' && row.month !== selectedMonth) return false;
        if (ctrlPlanId !== 'todos' && row.planId !== ctrlPlanId) return false;
        if (ctrlFuelId !== 'todos' && row.combustibleId !== ctrlFuelId) return false;
        if (ctrlTarjetaId !== 'todos' && row.tarjetaId !== ctrlTarjetaId) return false;
        if (ctrlMatricula !== 'todos' && row.matricula !== ctrlMatricula) return false;
        if (ctrlResponsable !== 'todos' && row.responsable !== ctrlResponsable) return false;
        if (ctrlArea !== 'todos' && row.area !== ctrlArea) return false;
        return true;
      }),
    [
      allControlRows,
      selectedYear,
      selectedMonth,
      ctrlPlanId,
      ctrlFuelId,
      ctrlTarjetaId,
      ctrlMatricula,
      ctrlResponsable,
      ctrlArea,
    ]
  );

  const controlTotals = useMemo(() => {
    const seenPlanIds = new Set<string>();
    let planLitros = 0;
    for (const r of filteredControlRows) {
      if (!seenPlanIds.has(r.planId)) {
        seenPlanIds.add(r.planId);
        planLitros = round2(planLitros + r.cantidadPlanificadaLitros);
      }
    }
    const asignadoLitros = round2(
      filteredControlRows.reduce(
        (acc, r) => acc + (r.scope === 'asignacion_tarjeta' ? r.cantidadAsignadaLitros : 0),
        0
      )
    );
    const distribuidoLitros = round2(
      filteredControlRows.reduce((acc, r) => acc + r.cantidadDistribuidaLitros, 0)
    );
    const diferenciaLitros = round2(planLitros - distribuidoLitros);
    const pct = planLitros > 0 ? round2((distribuidoLitros / planLitros) * 100) : 0;
    return { planLitros, asignadoLitros, distribuidoLitros, diferenciaLitros, pct };
  }, [filteredControlRows]);

  // Resumen de cargas y abastecimientos (Sección 9)
  const consolidatedLoads = useMemo(
    () =>
      computeConsolidatedLoadsAndSupplies({
        fuelMovements,
        otherSupplies,
        geeGenerators: grupoElectrogeno.generators,
        geeOperations: grupoElectrogeno.operations,
        catalogs,
      }),
    [
      fuelMovements,
      otherSupplies,
      grupoElectrogeno.generators,
      grupoElectrogeno.operations,
      catalogs,
    ]
  );

  const filteredLoads = useMemo(
    () =>
      consolidatedLoads.filter((item) => {
        const y = Number(item.fecha.slice(0, 4));
        const m = Number(item.fecha.slice(5, 7));
        if (!resDesde && !resHasta) {
          if (y !== selectedYear) return false;
          if (selectedMonth !== 'all' && m !== selectedMonth) return false;
        }
        if (resDesde && item.fecha < resDesde) return false;
        if (resHasta && item.fecha > resHasta) return false;
        if (resFuelId !== 'todos' && item.combustibleId !== resFuelId) return false;
        if (resTarjeta !== 'todos' && item.numeroTarjeta !== resTarjeta) return false;
        if (resProcFilter !== 'todos' && item.origenCategoria !== resProcFilter) return false;
        return true;
      }),
    [
      consolidatedLoads,
      selectedYear,
      selectedMonth,
      resDesde,
      resHasta,
      resFuelId,
      resTarjeta,
      resProcFilter,
    ]
  );

  const loadsTotals = useMemo(() => {
    const byCards = filteredLoads.filter(
      (i) => i.origenCategoria === 'Carga mediante tarjeta'
    );
    const byOthers = filteredLoads.filter(
      (i) => i.origenCategoria === 'Abastecimiento por otro procedimiento'
    );
    return {
      cardLitros: round2(byCards.reduce((a, i) => a + i.litros, 0)),
      cardCup: round2(byCards.reduce((a, i) => a + i.importeCup, 0)),
      otherLitros: round2(byOthers.reduce((a, i) => a + i.litros, 0)),
      otherCup: round2(byOthers.reduce((a, i) => a + i.importeCup, 0)),
      totalLitros: round2(filteredLoads.reduce((a, i) => a + i.litros, 0)),
      totalCup: round2(filteredLoads.reduce((a, i) => a + i.importeCup, 0)),
    };
  }, [filteredLoads]);

  // Handlers CRUD Planes
  const handleSavePlan = async (record: FuelPlanRecord) => {
    if (readOnly) return;
    const isEdit = plans.some((p) => p.id === record.id);
    try {
      await upsertPlanDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el plan.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      plans: isEdit
        ? prev.plans.map((p) => (p.id === record.id ? record : p))
        : [...prev.plans, record],
    }));
    setPlanModal({ open: false, mode: 'create', record: null });
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Plan de combustible',
      recordId: record.id,
      action: isEdit ? 'EDITAR' : 'CREAR',
      summary: `${isEdit ? 'Actualizado' : 'Registrado'} plan ${record.codigo} (${record.nombre}) · ${formatNumber(record.cantidadPlanificadaLitros)} L`,
      actorName: currentUserLabel,
      metadata: {
        year: record.year,
        month: record.month,
        combustibleId: record.combustibleId,
        estado: record.estado,
      },
    });
    onNotify(
      isEdit ? 'Plan actualizado' : 'Plan registrado',
      `El plan ${record.codigo} (${formatNumber(record.cantidadPlanificadaLitros)} L) se guardó correctamente.`,
      'success'
    );
  };

  const handleConfirmDeletePlan = async () => {
    if (readOnly || !deletePlanTarget) return;
    const hasAsg = assignments.some((a) => a.planId === deletePlanTarget.id);
    const hasDet = details.some((d) => d.planId === deletePlanTarget.id);
    if (hasAsg || hasDet) {
      onNotify(
        'Eliminación bloqueada',
        `El plan ${deletePlanTarget.codigo} tiene asignaciones o distribuciones vinculadas. Puedes anularlo o cerrarlo sin perder trazabilidad histórica.`,
        'error'
      );
      setDeletePlanTarget(null);
      return;
    }
    try {
      await deletePlanDb(deletePlanTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el plan.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      plans: prev.plans.filter((p) => p.id !== deletePlanTarget.id),
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Plan de combustible',
      recordId: deletePlanTarget.id,
      action: 'ELIMINAR',
      sensitive: true,
      summary: `Eliminado plan ${deletePlanTarget.codigo} (${deletePlanTarget.nombre}) · ${formatNumber(deletePlanTarget.cantidadPlanificadaLitros)} L`,
      actorName: currentUserLabel,
    });
    onNotify(
      'Plan eliminado',
      `Se eliminó el plan ${deletePlanTarget.codigo}.`,
      'info'
    );
    setDeletePlanTarget(null);
  };

  // Handlers CRUD Asignaciones
  const handleSaveAssignment = async (record: FuelAssignmentRecord) => {
    if (readOnly) return;
    const isEdit = assignments.some((a) => a.id === record.id);
    try {
      await upsertAssignmentDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la asignación.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      assignments: isEdit
        ? prev.assignments.map((a) => (a.id === record.id ? record : a))
        : [...prev.assignments, record],
    }));
    setAsgModal({ open: false, mode: 'create', record: null });
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Asignación por tarjeta',
      recordId: record.id,
      action: isEdit ? 'EDITAR' : 'CREAR',
      summary: `${isEdit ? 'Actualizada' : 'Registrada'} asignación tarjeta ${record.numeroTarjetaSnapshot} · ${formatNumber(record.cantidadAsignadaLitros)} L`,
      actorName: currentUserLabel,
      metadata: {
        planId: record.planId,
        year: record.year,
        month: record.month,
      },
    });
    onNotify(
      isEdit ? 'Asignación actualizada' : 'Asignación registrada',
      `Tarjeta ${record.numeroTarjetaSnapshot}: ${formatNumber(record.cantidadAsignadaLitros)} L.`,
      'success'
    );
  };

  const handleConfirmDeleteAssignment = async () => {
    if (readOnly || !deleteAsgTarget) return;
    const hasDet = details.some((d) => d.assignmentId === deleteAsgTarget.id);
    if (hasDet) {
      onNotify(
        'Eliminación bloqueada',
        `La asignación de la tarjeta ${deleteAsgTarget.numeroTarjetaSnapshot} tiene detalles de distribución vinculados.`,
        'error'
      );
      setDeleteAsgTarget(null);
      return;
    }
    try {
      await deleteAssignmentDb(deleteAsgTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar la asignación.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      assignments: prev.assignments.filter((a) => a.id !== deleteAsgTarget.id),
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Asignación por tarjeta',
      recordId: deleteAsgTarget.id,
      action: 'ELIMINAR',
      sensitive: true,
      summary: `Eliminada asignación tarjeta ${deleteAsgTarget.numeroTarjetaSnapshot} · ${formatNumber(deleteAsgTarget.cantidadAsignadaLitros)} L`,
      actorName: currentUserLabel,
    });
    onNotify(
      'Asignación eliminada',
      `Se eliminó la asignación de la tarjeta ${deleteAsgTarget.numeroTarjetaSnapshot}.`,
      'info'
    );
    setDeleteAsgTarget(null);
  };

  // Handlers CRUD Asignaciones por Boleta
  const handleSaveBoleta = async (record: BoletaAsignacionRecord) => {
    if (readOnly) return;
    const isEdit = boletas.some((b) => b.id === record.id);
    try {
      const saved = await upsertBoletaAsignacionDb(record);
      setBoletas((prev) => {
        const existsInPrev = prev.some((b) => b.id === saved.id);
        const next = existsInPrev
          ? prev.map((b) => (b.id === saved.id ? saved : b))
          : [saved, ...prev];
        return [...next].sort((a, b) => {
          const byDate = b.fecha.localeCompare(a.fecha);
          return byDate !== 0 ? byDate : b.createdAt.localeCompare(a.createdAt);
        });
      });
      setBoletaModal({ open: false, mode: 'create', record: null });
      recordAuditSafely({
        module: 'distribuciones',
        entity: 'Boleta de asignación',
        recordId: saved.id,
        action: isEdit ? 'EDITAR' : 'CREAR',
        summary: `${isEdit ? 'Actualizada' : 'Registrada'} boleta ${saved.numeroBoleta} (${saved.fecha}) · ${formatNumber(saved.totalLitros)} L`,
        actorName: currentUserLabel,
        metadata: { fecha: saved.fecha, lineas: saved.lineas.length },
      });
      onNotify(
        isEdit ? 'Asignación actualizada' : 'Asignación registrada',
        `Boleta ${saved.numeroBoleta}: ${formatNumber(saved.totalLitros)} L (${formatMoney(saved.totalImporteCup)}).`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la asignación por boleta.'),
        'error'
      );
    }
  };

  const handleConfirmDeleteBoleta = async () => {
    if (readOnly || !deleteBoletaTarget) return;
    try {
      await deleteBoletaAsignacionDb(deleteBoletaTarget.id);
      setBoletas((prev) => prev.filter((b) => b.id !== deleteBoletaTarget.id));
      recordAuditSafely({
        module: 'distribuciones',
        entity: 'Boleta de asignación',
        recordId: deleteBoletaTarget.id,
        action: 'ELIMINAR',
        sensitive: true,
        summary: `Eliminada boleta ${deleteBoletaTarget.numeroBoleta} (${deleteBoletaTarget.fecha}) · ${formatNumber(deleteBoletaTarget.totalLitros)} L`,
        actorName: currentUserLabel,
      });
      onNotify(
        'Asignación eliminada',
        `Se eliminó la boleta ${deleteBoletaTarget.numeroBoleta}.`,
        'info'
      );
      setDeleteBoletaTarget(null);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar la asignación por boleta.'),
        'error'
      );
    }
  };

  const handleExportBoletasCsv = () => {
    const headers: string[] = ['Fecha', 'Mes', 'No. Boleta'];
    for (const col of boletaFuelColumns) {
      headers.push(`${col.nombre} (L)`);
      headers.push(`${col.nombre} (CUP)`);
    }

    const rows: (string | number)[][] = filteredBoletas.map((b) => {
      const mesName = SPANISH_MONTHS[b.month - 1] ?? '';
      const lineMap = new Map(b.lineas.map((l) => [l.combustibleId, l]));
      const row: (string | number)[] = [b.fecha, mesName, b.numeroBoleta];
      for (const col of boletaFuelColumns) {
        const line = lineMap.get(col.id);
        row.push(line ? line.cantidadLitros : '');
        row.push(line ? line.importeCup : '');
      }
      return row;
    });

    downloadExcelCsv(`EAAAM_Asignaciones_Boletas_${selectedYear}.csv`, headers, rows);
  };

  // Asegurar o crear cabecera de distribución del día
  const ensureDistributionForDate = (
    currentDistributions: DailyDistributionRecord[],
    fecha: string
  ): { list: DailyDistributionRecord[]; target: DailyDistributionRecord } => {
    const existing = currentDistributions.find((d) => d.fecha === fecha);
    if (existing) {
      return { list: currentDistributions, target: existing };
    }
    const nowIso = new Date().toISOString();
    const created: DailyDistributionRecord = {
      id: `dist-${fecha}`,
      codigo: `DIST-${fecha}`,
      fecha,
      year: Number(fecha.slice(0, 4)) || currentYear,
      month: Number(fecha.slice(5, 7)) || 1,
      codigoEntidad: auxiliary.codigoEntidad,
      nombreEntidad: auxiliary.nombreEntidad,
      aprobadoPor: currentDocAprobadoPor || auxiliary.aprobadoPorDefault,
      observaciones: currentDocObservaciones || '',
      estado: 'Confirmada',
      createdAt: nowIso,
      createdBy: currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };
    return { list: [...currentDistributions, created], target: created };
  };

  // Sincronizar movimientos de carga del día desde Control de Combustible sin duplicar
  const handleSyncDayMovements = async () => {
    if (readOnly) return;
    const unsynced = dailyDocument.operationTraceItems.filter(
      (i) => i.sourceType === 'movimiento_sin_sincronizar'
    );
    if (unsynced.length === 0) {
      onNotify(
        'Sin movimientos nuevos',
        `Todos los movimientos de carga del ${selectedDate} ya están guardados en la distribución.`,
        'info'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const { list: nextDistributions, target } = ensureDistributionForDate(
      distributions,
      selectedDate
    );
    const existingMovIds = new Set(
      details.map((d) => d.sourceMovementId).filter((id): id is string => Boolean(id))
    );

    const newDetails: DailyDistributionDetailRecord[] = [];
    for (const item of unsynced) {
      if (item.sourceMovementId && existingMovIds.has(item.sourceMovementId)) {
        continue;
      }
      const card = catalogs.tarjetas.find((t) => t.id === item.tarjetaId);
      const veh = card?.vehiculoId
        ? catalogs.vehiculos.find((v) => v.id === card.vehiculoId)
        : undefined;

      newDetails.push({
        id: `det-sync-${item.sourceMovementId ?? Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        distributionId: target.id,
        fecha: selectedDate,
        tarjetaId: item.tarjetaId,
        numeroTarjetaSnapshot: String(item.numeroTarjeta),
        vehiculoId: veh?.id ?? null,
        choferId: veh?.choferId ?? null,
        combustibleId: item.combustibleId,
        planId: item.planId,
        assignmentId: item.assignmentId,
        sourceMovementId: item.sourceMovementId,
        numeroComprobante: item.numeroComprobante,
        origen: 'movimientos_combustible',
        planLitros: item.planLitros,
        litros: item.litros,
        precioAplicado: item.precioAplicado,
        importeCup: item.importeCup,
        observaciones: item.observaciones,
        createdAt: nowIso,
        createdBy: currentUserLabel,
        updatedAt: nowIso,
        updatedBy: currentUserLabel,
      });
    }

    try {
      await upsertDailyDistributionWithDetailsDb(target, newDetails);
    } catch (err) {
      onNotify(
        'Error al sincronizar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la distribución diaria.'),
        'error'
      );
      return;
    }

    setDistribuciones((prev) => ({
      ...prev,
      distributions: nextDistributions,
      details: [...prev.details, ...newDetails],
    }));

    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Distribución diaria',
      recordId: target.id,
      action: 'IMPORTAR',
      summary: `Sincronizadas ${newDetails.length} operación(es) de carga para ${selectedDate}`,
      actorName: currentUserLabel,
      metadata: { fecha: selectedDate, count: newDetails.length },
    });

    onNotify(
      'Movimientos sincronizados',
      `Se guardaron ${unsynced.length} operación(es) del ${selectedDate} en la distribución diaria sin duplicaciones.`,
      'success'
    );
  };

  const handleSaveDailyHeader = async () => {
    if (readOnly) return;
    const nowIso = new Date().toISOString();
    const { list, target } = ensureDistributionForDate(distributions, selectedDate);
    const updatedTarget: DailyDistributionRecord = {
      ...target,
      observaciones: currentDocObservaciones,
      aprobadoPor: currentDocAprobadoPor || auxiliary.aprobadoPorDefault,
      estado: 'Confirmada',
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };

    try {
      await upsertDailyDistributionWithDetailsDb(updatedTarget, []);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el documento diario.'),
        'error'
      );
      return;
    }

    setDistribuciones((prev) => ({
      ...prev,
      distributions: list.map((d) => (d.id === target.id ? updatedTarget : d)),
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Documento diario',
      recordId: updatedTarget.id,
      action: 'EDITAR',
      summary: `Confirmada cabecera de distribución diaria ${selectedDate}`,
      actorName: currentUserLabel,
      metadata: { fecha: selectedDate, aprobadoPor: updatedTarget.aprobadoPor },
    });
    onNotify(
      'Documento guardado',
      `Se guardaron las observaciones y el estado del documento para el ${selectedDate}.`,
      'success'
    );
  };

  const handleSaveDailyDetail = async (record: DailyDistributionDetailRecord) => {
    if (readOnly) return;
    const { list: nextDistributions, target } = ensureDistributionForDate(
      distributions,
      selectedDate
    );
    const exists = details.some((d) => d.id === record.id);
    const finalRecord: DailyDistributionDetailRecord = {
      ...record,
      distributionId: target.id,
    };

    try {
      await upsertDailyDistributionWithDetailsDb(target, [finalRecord]);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el detalle.'),
        'error'
      );
      return;
    }

    setDistribuciones((prev) => ({
      ...prev,
      distributions: nextDistributions,
      details: exists
        ? prev.details.map((d) => (d.id === finalRecord.id ? finalRecord : d))
        : [...prev.details, finalRecord],
    }));
    setDetailModal({ open: false, mode: 'create', record: null });
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Detalle de distribución',
      recordId: finalRecord.id,
      action: exists ? 'EDITAR' : 'CREAR',
      summary: `${exists ? 'Actualizado' : 'Registrado'} detalle ${selectedDate} · Tarjeta ${record.numeroTarjetaSnapshot} · ${formatNumber(record.litros)} L`,
      actorName: currentUserLabel,
      metadata: { fecha: selectedDate, distributionId: target.id },
    });
    onNotify(
      'Operación guardada',
      `Se registró la operación de la tarjeta ${record.numeroTarjetaSnapshot} (${formatNumber(record.litros)} L).`,
      'success'
    );
  };

  const handleConfirmDeleteDetail = async () => {
    if (readOnly || !deleteDetailTarget) return;
    try {
      await deleteDistributionDetailDb(deleteDetailTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el detalle.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      details: prev.details.filter((d) => d.id !== deleteDetailTarget.id),
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Detalle de distribución',
      recordId: deleteDetailTarget.id,
      action: 'ELIMINAR',
      sensitive: true,
      summary: `Eliminado detalle ${deleteDetailTarget.fecha} · Tarjeta ${deleteDetailTarget.numeroTarjetaSnapshot} · ${formatNumber(deleteDetailTarget.litros)} L`,
      actorName: currentUserLabel,
    });
    onNotify(
      'Detalle eliminado',
      `Se eliminó el registro de distribución de la tarjeta ${deleteDetailTarget.numeroTarjetaSnapshot}.`,
      'info'
    );
    setDeleteDetailTarget(null);
  };

  const handleSaveOtherSupply = async (record: OtherFuelSupplyRecord) => {
    if (readOnly) return;
    try {
      await upsertOtherSupplyDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el abastecimiento.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      otherSupplies: [record, ...prev.otherSupplies],
    }));
    setOtherSupplyOpen(false);
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Otro abastecimiento',
      recordId: record.id,
      action: 'CREAR',
      summary: `Registrado abastecimiento ${record.procedimiento} (${record.fecha}) · ${formatNumber(record.litros)} L`,
      actorName: currentUserLabel,
      metadata: { fecha: record.fecha, procedimiento: record.procedimiento },
    });
    onNotify(
      'Abastecimiento registrado',
      `${record.procedimiento}: ${formatNumber(record.litros)} L.`,
      'success'
    );
  };

  const handleConfirmDeleteOtherSupply = async () => {
    if (readOnly || !deleteOtherSupplyTarget) return;
    try {
      await deleteOtherSupplyDb(deleteOtherSupplyTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar el abastecimiento.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      otherSupplies: prev.otherSupplies.filter(
        (s) => s.id !== deleteOtherSupplyTarget.id
      ),
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Otro abastecimiento',
      recordId: deleteOtherSupplyTarget.id,
      action: 'ELIMINAR',
      sensitive: true,
      summary: `Eliminado abastecimiento ${deleteOtherSupplyTarget.procedimiento} (${deleteOtherSupplyTarget.fecha}) · ${formatNumber(deleteOtherSupplyTarget.litros)} L`,
      actorName: currentUserLabel,
    });
    setDeleteOtherSupplyTarget(null);
    onNotify('Abastecimiento eliminado', 'El registro fue eliminado.', 'info');
  };

  const handleConfirmJsonImport = async (preview: DistribucionesImportPreview) => {
    try {
      await importDistribucionesBatchDb({
        plans: preview.newPlans,
        assignments: preview.newAssignments,
        distributions: preview.newDistributions,
        details: preview.newDetails,
      });
    } catch (err) {
      onNotify(
        'Error al importar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo importar el lote JSON.'),
        'error'
      );
      return;
    }
    setDistribuciones((prev) => ({
      ...prev,
      plans: [...prev.plans, ...preview.newPlans],
      assignments: [...prev.assignments, ...preview.newAssignments],
      distributions: [...prev.distributions, ...preview.newDistributions],
      details: [...prev.details, ...preview.newDetails],
    }));
    recordAuditSafely({
      module: 'distribuciones',
      entity: 'Importación JSON',
      recordId: `json-${Date.now()}`,
      action: 'IMPORTAR',
      sensitive: true,
      summary: `Importado lote JSON: ${preview.newPlans.length} planes, ${preview.newAssignments.length} asignaciones, ${preview.newDistributions.length} distribuciones y ${preview.newDetails.length} detalles`,
      actorName: currentUserLabel,
    });
    onNotify(
      'Importación JSON completada',
      `Importados: ${preview.newPlans.length} planes, ${preview.newAssignments.length} asignaciones, ${preview.newDistributions.length} distribuciones y ${preview.newDetails.length} detalles.`,
      'success'
    );
  };

  // Exportar CSV de Reportes
  const handleExportActiveReportCsv = () => {
    if (selectedReportType === 'diaria') {
      downloadExcelCsv(
        `EAAAM_Distribucion_Diaria_${selectedDate}.csv`,
        [
          'No.',
          'Responsable',
          'Área',
          'Equipo',
          'Chapa',
          'Tarjeta',
          'B-90 Plan (L)',
          'B-90 Litros (L)',
          'B-90 Importe (CUP)',
          'B-94 Plan (L)',
          'B-94 Litros (L)',
          'B-94 Importe (CUP)',
          'Diésel Plan (L)',
          'Diésel Litros (L)',
          'Diésel Importe (CUP)',
        ],
        dailyDocument.ordinaryRows.map((r) => [
          r.numero,
          r.responsable,
          r.area,
          r.equipo,
          r.chapa,
          r.numeroTarjeta,
          r.b90.planLitros,
          r.b90.litros,
          r.b90.importeCup,
          r.b94.planLitros,
          r.b94.litros,
          r.b94.importeCup,
          r.diesel.planLitros,
          r.diesel.litros,
          r.diesel.importeCup,
        ])
      );
      return;
    }

    if (selectedReportType === 'planes') {
      downloadExcelCsv(
        `EAAAM_Resumen_Planes_${selectedYear}.csv`,
        [
          'Código',
          'Plan',
          'Mes',
          'Año',
          'Combustible',
          'Planificado (L)',
          'Planificado (CUP)',
          'Asignado (L)',
          'Distribuido (L)',
          'Saldo Pendiente (L)',
          'Cumplimiento (%)',
          'Estado',
        ],
        filteredPlanMetrics.map((pm) => [
          pm.plan.codigo,
          pm.plan.nombre,
          SPANISH_MONTHS[pm.plan.month - 1],
          pm.plan.year,
          pm.combustibleNombre,
          pm.planificadoLitros,
          pm.planificadoCup,
          pm.asignadoLitros,
          pm.distribuidoLitros,
          pm.saldoPendienteDistribuirLitros,
          pm.porcentajeCumplimiento,
          pm.executionStatus,
        ])
      );
      return;
    }

    if (selectedReportType === 'asignaciones') {
      downloadExcelCsv(
        `EAAAM_Control_Asignaciones_${selectedYear}.csv`,
        [
          'Plan',
          'Tarjeta',
          'Matrícula',
          'Responsable',
          'Área',
          'Combustible',
          'Asignado (L)',
          'Distribuido (L)',
          'Diferencia (L)',
          'Cumplimiento (%)',
          'Estado',
        ],
        filteredAssignmentMetrics.map((am) => [
          am.planCodigo,
          am.numeroTarjeta,
          am.matricula,
          am.responsable,
          am.area,
          am.combustibleNombre,
          am.asignadoLitros,
          am.distribuidoLitros,
          am.diferenciaLitros,
          am.porcentajeCumplimiento,
          am.executionStatus,
        ])
      );
      return;
    }

    if (selectedReportType === 'control') {
      downloadExcelCsv(
        `EAAAM_Control_Distribuciones_${selectedYear}.csv`,
        [
          'Plan',
          'Tarjeta',
          'Matrícula',
          'Responsable',
          'Área',
          'Combustible',
          'Planificado (L)',
          'Asignado (L)',
          'Distribuido (L)',
          'Diferencia Plan (L)',
          'Cumplimiento (%)',
          'Estado',
        ],
        filteredControlRows.map((r) => [
          r.planCodigo,
          r.numeroTarjeta,
          r.matricula,
          r.responsable,
          r.area,
          r.combustibleNombre,
          r.cantidadPlanificadaLitros,
          r.cantidadAsignadaLitros,
          r.cantidadDistribuidaLitros,
          r.diferenciaPlanLitros,
          r.porcentajeCumplimiento,
          r.executionStatus,
        ])
      );
      return;
    }

    downloadExcelCsv(
      `EAAAM_Resumen_Cargas_Abast_${selectedYear}.csv`,
      [
        'Fecha',
        'Categoría',
        'Procedimiento',
        'Documento',
        'Tarjeta',
        'Matrícula',
        'Responsable',
        'Combustible',
        'Litros (L)',
        'Precio ($/L)',
        'Importe (CUP)',
      ],
      filteredLoads.map((i) => [
        i.fecha,
        i.origenCategoria,
        i.procedimiento,
        i.documento,
        i.numeroTarjeta,
        i.matricula,
        i.responsable,
        i.combustibleNombre,
        i.litros,
        i.precioAplicado,
        i.importeCup,
      ])
    );
  };

  const renderSharedPeriodBar = (extraRight?: React.ReactNode) => (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="dist-year" className="text-xs font-medium text-slate-600">
              Año:
            </label>
            <select
              id="dist-year"
              value={selectedYear}
              onChange={(e) =>
                setDistribucionesFilter((prev) => ({
                  ...prev,
                  year: Number(e.target.value),
                }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="dist-month" className="text-xs font-medium text-slate-600">
              Mes:
            </label>
            <select
              id="dist-month"
              value={selectedMonth}
              onChange={(e) =>
                setDistribucionesFilter((prev) => ({
                  ...prev,
                  month: e.target.value === 'all' ? 'all' : Number(e.target.value),
                }))
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              <option value="all">Todos los meses</option>
              {SPANISH_MONTHS.map((m, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {extraRight && <div className="flex flex-wrap items-center gap-2">{extraRight}</div>}
      </div>

      <ClosedPeriodBanner lockedPeriod={lockedPeriod} moduleId="distribuciones" compact />
    </div>
  );

  const renderDailyDistributionMatrixTable = (compactForPrint = false) => (
    <div className="overflow-x-auto">
      <table
        className={`w-full border-collapse border border-slate-300 text-slate-800 ${
          compactForPrint ? 'text-[10px]' : 'text-[11px]'
        }`}
      >
        <thead>
          <tr className="bg-slate-100">
            <th rowSpan={2} className="border border-slate-300 px-1.5 py-1.5 text-center">
              No.
            </th>
            <th rowSpan={2} className="border border-slate-300 px-2 py-1.5 text-left">
              Responsable
            </th>
            <th rowSpan={2} className="border border-slate-300 px-2 py-1.5 text-left">
              Área
            </th>
            <th rowSpan={2} className="border border-slate-300 px-2 py-1.5 text-left">
              Equipo
            </th>
            <th rowSpan={2} className="border border-slate-300 px-2 py-1.5 text-center">
              Chapa
            </th>
            <th rowSpan={2} className="border border-slate-300 px-2 py-1.5 text-center">
              Tarjeta
            </th>
            <th colSpan={3} className="border border-slate-300 px-2 py-1 text-center font-bold">
              B-90 (Gasolina Regular)
            </th>
            <th colSpan={3} className="border border-slate-300 px-2 py-1 text-center font-bold">
              B-94 (Gasolina Especial)
            </th>
            <th colSpan={3} className="border border-slate-300 px-2 py-1 text-center font-bold">
              DIÉSEL
            </th>
          </tr>
          <tr className="bg-slate-50 text-[10px] font-semibold text-slate-600">
            <th className="border border-slate-300 px-1.5 py-1 text-right">Plan (L)</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Litros</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Importe</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Plan (L)</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Litros</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Importe</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Plan (L)</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Litros</th>
            <th className="border border-slate-300 px-1.5 py-1 text-right">Importe</th>
          </tr>
        </thead>
        <tbody>
          {dailyDocument.ordinaryRows.length === 0 ? (
            <tr>
              <td colSpan={15} className="px-6 py-8 text-center text-xs text-slate-500">
                No existen tarjetas operativas con asignaciones o movimientos para la fecha {selectedDate}. Registra tarjetas/vehículos en Generales, asignaciones o movimientos de carga en Control de Combustible.
              </td>
            </tr>
          ) : (
            dailyDocument.ordinaryRows.map((row) => (
              <tr key={row.rowKey} className="hover:bg-slate-50">
                <td className="border border-slate-300 px-1.5 py-1 text-center font-mono tabular-nums">
                  {row.numero}
                </td>
                <td className="border border-slate-300 px-2 py-1">
                  <span className={row.hasRelationWarning ? 'text-amber-700 font-medium' : ''}>
                    {row.responsable}
                  </span>
                </td>
                <td className="border border-slate-300 px-2 py-1">{row.area}</td>
                <td className="border border-slate-300 px-2 py-1">{row.equipo}</td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                  {row.chapa}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono font-semibold text-[#0B5CAD]">
                  {row.numeroTarjeta}
                </td>

                {/* B-90 */}
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums text-slate-600">
                  {row.b90.planLitros > 0 ? formatNumber(row.b90.planLitros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.b90.litros > 0 ? formatNumber(row.b90.litros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.b90.importeCup > 0 ? formatMoney(row.b90.importeCup) : '—'}
                </td>

                {/* B-94 */}
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums text-slate-600">
                  {row.b94.planLitros > 0 ? formatNumber(row.b94.planLitros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.b94.litros > 0 ? formatNumber(row.b94.litros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.b94.importeCup > 0 ? formatMoney(row.b94.importeCup) : '—'}
                </td>

                {/* DIÉSEL */}
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums text-slate-600">
                  {row.diesel.planLitros > 0 ? formatNumber(row.diesel.planLitros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.diesel.litros > 0 ? formatNumber(row.diesel.litros) : '—'}
                </td>
                <td className="border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums">
                  {row.diesel.importeCup > 0 ? formatMoney(row.diesel.importeCup) : '—'}
                </td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-semibold text-slate-900">
            <td colSpan={6} className="border border-slate-300 px-2 py-1.5 text-right">
              TOTALES DEL DÍA ({dailyDocument.ordinaryRows.length} tarjetas operativas)
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.b90.planLitros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.b90.litros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatMoney(dailyDocument.totals.b90.importeCup)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.b94.planLitros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.b94.litros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatMoney(dailyDocument.totals.b94.importeCup)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.diesel.planLitros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatNumber(dailyDocument.totals.diesel.litros)}
            </td>
            <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatMoney(dailyDocument.totals.diesel.importeCup)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* ===================================================================== */}
      {/* 1. PANEL DE CONTROL                                                   */}
      {/* ===================================================================== */}
      {currentTab === 'dist_panel' && (
        <div className="space-y-4">
          {renderSharedPeriodBar(
            <>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => setAuxCatalogModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Catálogos auxiliares (Lista)
                  </button>
                  <button
                    type="button"
                    onClick={() => setJsonImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Importar respaldo JSON
                  </button>
                </>
              )}
            </>
          )}

          {/* 8 KPIs compactos */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              compact
              title="Total planificado"
              value={`${formatNumber(dashboardStats.totalPlanificadoLitros)} L`}
              meta={`Importe ref.: ${formatMoney(dashboardStats.totalPlanificadoCup)}`}
              icon={FileSpreadsheet}
              onClick={() => onSelectSubmodule('dist_planes')}
            />
            <KpiCard
              compact
              title="Total asignado"
              value={`${formatNumber(dashboardStats.totalAsignadoLitros)} L`}
              meta={`Importe ref.: ${formatMoney(dashboardStats.totalAsignadoCup)}`}
              icon={Layers}
              onClick={() => onSelectSubmodule('dist_asignaciones')}
            />
            <KpiCard
              compact
              title="Total distribuido"
              value={`${formatNumber(dashboardStats.totalDistribuidoLitros)} L`}
              meta={`Importe real: ${formatMoney(dashboardStats.totalDistribuidoCup)}`}
              icon={Fuel}
              onClick={() => onSelectSubmodule('dist_diaria')}
            />
            <KpiCard
              compact
              title="Total pendiente"
              value={`${formatNumber(dashboardStats.totalPendienteLitros)} L`}
              meta={`Saldo CUP: ${formatMoney(dashboardStats.totalPendienteCup)}`}
              icon={ClipboardCheck}
              onClick={() => onSelectSubmodule('dist_control')}
            />
            <KpiCard
              compact
              title="Porcentaje de cumplimiento"
              value={`${formatNumber(dashboardStats.porcentajeCumplimiento)}%`}
              meta={`Ejecución real vs. plan (${activePeriodLabel})`}
              icon={BarChart3}
            />
            <KpiCard
              compact
              title="Tarjetas involucradas"
              value={String(dashboardStats.tarjetasInvolucradas)}
              meta="Con asignación o distribución"
              icon={CreditCard}
            />
            <KpiCard
              compact
              title="Vehículos involucrados"
              value={String(dashboardStats.vehiculosInvolucrados)}
              meta="Flota operativa vinculada"
              icon={Truck}
            />
            <KpiCard
              compact
              title="Distribuciones realizadas"
              value={String(dashboardStats.distribucionesRealizadas)}
              meta={`Documentos en ${activePeriodLabel}`}
              icon={Calendar}
            />
          </div>

          {/* Desglose por tipo de combustible */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Litros distribuidos por tipo de combustible ({activePeriodLabel})
            </h3>
            {dashboardStats.litrosPorCombustible.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Sin planes, asignaciones ni distribuciones registradas en {activePeriodLabel}.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {dashboardStats.litrosPorCombustible.map((f) => (
                  <div
                    key={f.combustibleId}
                    className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      {f.nombre} {f.slot ? `(${f.slot})` : ''}
                    </p>
                    <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#0B5CAD]">
                      {formatNumber(f.distribuidoLitros)} L
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                      Plan: {formatNumber(f.planificadoLitros)} L · Importe: {formatMoney(f.distribuidoCup)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {dashboardStats.integrityWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                Alertas de integridad y relaciones ({dashboardStats.integrityWarnings.length})
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px]">
                {dashboardStats.integrityWarnings.slice(0, 6).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <DistribucionesCharts
            stats={dashboardStats}
            year={selectedYear}
            periodLabel={activePeriodLabel}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. PLANES DE COMBUSTIBLE (`Planes` + `RESUMEN`)                       */}
      {/* ===================================================================== */}
      {currentTab === 'dist_planes' && (
        <div className="space-y-4">
          {renderSharedPeriodBar(
            <>
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setPlanesSubView('listado')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    planesSubView === 'listado'
                      ? 'bg-[#0B5CAD] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Planes
                </button>
                <button
                  type="button"
                  onClick={() => setPlanesSubView('resumen')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    planesSubView === 'resumen'
                      ? 'bg-[#0B5CAD] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Resumen consolidado (RESUMEN)
                </button>
              </div>
              <select
                aria-label="Filtrar planes por combustible"
                value={planesFuelFilter}
                onChange={(e) => setPlanesFuelFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="todos">Todos los combustibles</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => setJsonImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Importar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanModal({ open: true, mode: 'create', record: null })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Nuevo plan
                  </button>
                </>
              )}
            </>
          )}

          {planesSubView === 'listado' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2.5">Código</th>
                      <th className="px-3 py-2.5">Plan</th>
                      <th className="px-3 py-2.5">Período</th>
                      <th className="px-3 py-2.5">Combustible</th>
                      <th className="px-3 py-2.5 text-right">Planificado (L)</th>
                      <th className="px-3 py-2.5 text-right">Asignado (L)</th>
                      <th className="px-3 py-2.5 text-right">Distribuido (L)</th>
                      <th className="px-3 py-2.5 text-right">Saldo pend. (L)</th>
                      <th className="px-3 py-2.5 text-right">Cumpl.</th>
                      <th className="px-3 py-2.5 text-center">Ejecución</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Auditoría</th>
                      <th className="px-3 py-2.5 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPlanMetrics.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="px-6 py-10 text-center text-xs text-slate-500">
                          No hay planes de combustible registrados en {activePeriodLabel}. Crea el primer plan para administrar asignaciones y distribuciones.
                        </td>
                      </tr>
                    ) : (
                      filteredPlanMetrics.map((pm) => (
                        <tr key={pm.plan.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-mono font-semibold text-[#0B5CAD] whitespace-nowrap">
                            {pm.plan.codigo}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-slate-900">{pm.plan.nombre}</p>
                            <p className="text-[10px] text-slate-500">
                              Estado: {pm.plan.estado} · {pm.tarjetasInvolucradas} tarjetas
                            </p>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {SPANISH_MONTHS[pm.plan.month - 1]} {pm.plan.year}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{pm.combustibleNombre}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(pm.planificadoLitros)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {formatNumber(pm.asignadoLitros)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0B5CAD]">
                            {formatNumber(pm.distribuidoLitros)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(pm.saldoPendienteDistribuirLitros)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(pm.porcentajeCumplimiento)}%
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {renderStatusBadge(pm.executionStatus)}
                          </td>
                          <td
                            className="px-3 py-2.5 text-[11px] text-slate-600 whitespace-nowrap"
                            title={formatAuditTooltip(pm.plan)}
                          >
                            {formatCompactAuditLabel(pm.plan)}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPlanHistoryTarget(pm.plan)}
                                title="Historial y trazabilidad"
                                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-[#0B5CAD]"
                              >
                                <History className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              {!readOnly && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPlanModal({ open: true, mode: 'edit', record: pm.plan })
                                    }
                                    title="Modificar plan"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletePlanTarget(pm.plan)}
                                    title="Eliminar plan"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Resumen consolidado de planificación ({activePeriodLabel})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Comparativa agregada de valores planificados, asignados, distribuidos y saldos por combustible
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="px-4 py-2.5">Combustible</th>
                      <th className="px-4 py-2.5 text-right">Planificado (L)</th>
                      <th className="px-4 py-2.5 text-right">Planificado (CUP)</th>
                      <th className="px-4 py-2.5 text-right">Asignado (L)</th>
                      <th className="px-4 py-2.5 text-right">Saldo por asignar (L)</th>
                      <th className="px-4 py-2.5 text-right">Distribuido (L)</th>
                      <th className="px-4 py-2.5 text-right">Distribuido (CUP)</th>
                      <th className="px-4 py-2.5 text-right">Saldo por distribuir (L)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dashboardStats.litrosPorCombustible.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-6 py-8 text-center text-xs text-slate-500">
                          Sin datos consolidados para {activePeriodLabel}.
                        </td>
                      </tr>
                    ) : (
                      dashboardStats.litrosPorCombustible.map((f) => {
                        const planCup = filteredPlanMetrics
                          .filter((pm) => pm.plan.combustibleId === f.combustibleId)
                          .reduce((acc, pm) => acc + pm.planificadoCup, 0);
                        return (
                          <tr key={f.combustibleId} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-semibold text-slate-900">
                              {f.nombre}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(f.planificadoLitros)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatMoney(planCup)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(f.asignadoLitros)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(round2(f.planificadoLitros - f.asignadoLitros))}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0B5CAD]">
                              {formatNumber(f.distribuidoLitros)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatMoney(f.distribuidoCup)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(round2(f.planificadoLitros - f.distribuidoLitros))}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. ASIGNACIONES (Por No. Boleta y múltiples combustibles)             */}
      {/* ===================================================================== */}
      {currentTab === 'dist_asignaciones' && (
        <div className="space-y-4">
          {renderSharedPeriodBar(
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportBoletasCsv}
                disabled={filteredBoletas.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar CSV
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setBoletaModal({ open: true, mode: 'create', record: null })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nueva asignación
                </button>
              )}
            </div>
          )}

          {/* Filtros: búsqueda, combustible e intervalo Desde / Hasta */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <label
                  htmlFor="bol-filter-search"
                  className="mb-1 block text-[11px] font-medium text-slate-600"
                >
                  Buscar
                </label>
                <input
                  id="bol-filter-search"
                  type="search"
                  value={boletaSearch}
                  onChange={(e) => setBoletaSearch(e.target.value)}
                  placeholder="No. Boleta, fecha, mes o combustible..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                />
              </div>
              <div className="lg:col-span-3">
                <label
                  htmlFor="bol-filter-fuel"
                  className="mb-1 block text-[11px] font-medium text-slate-600"
                >
                  Tipo de combustible
                </label>
                <select
                  id="bol-filter-fuel"
                  value={boletaFuelFilter}
                  onChange={(e) => setBoletaFuelFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                >
                  <option value="todos">Todos los combustibles</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-2">
                <label
                  htmlFor="bol-filter-desde"
                  className="mb-1 block text-[11px] font-medium text-slate-600"
                >
                  Desde
                </label>
                <input
                  id="bol-filter-desde"
                  type="date"
                  value={boletaDesde}
                  onChange={(e) => setBoletaDesde(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                />
              </div>
              <div className="lg:col-span-2">
                <label
                  htmlFor="bol-filter-hasta"
                  className="mb-1 block text-[11px] font-medium text-slate-600"
                >
                  Hasta
                </label>
                <input
                  id="bol-filter-hasta"
                  type="date"
                  value={boletaHasta}
                  onChange={(e) => setBoletaHasta(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:outline-none focus:ring-2 focus:ring-[#EAF3FC]"
                />
              </div>
              <div className="flex items-end lg:col-span-1">
                <button
                  type="button"
                  disabled={!boletaDesde && !boletaHasta && !boletaSearch && boletaFuelFilter === 'todos'}
                  onClick={() => {
                    setBoletaDesde('');
                    setBoletaHasta('');
                    setBoletaSearch('');
                    setBoletaFuelFilter('todos');
                  }}
                  className="inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Limpiar
                </button>
              </div>
            </div>
            {(boletaDesde || boletaHasta) && (
              <p className="mt-2 text-[11px] text-[#0B5CAD]">
                Mostrando intervalo personalizado: <strong className="font-mono">{activeBoletaPeriodLabel}</strong> (anula temporalmente el filtro de mes/año).
              </p>
            )}
          </div>

          {boletasError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{boletasError}</span>
            </div>
          )}

          {/* Resumen superior: total de boletas y totales por tipo de combustible */}
          <div className="rounded-xl border border-[#CFE0F5] bg-[#EAF3FC]/50 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0B4F8A]">
                Resumen del período ({activeBoletaPeriodLabel})
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              <div className="rounded-lg border border-[#CFE0F5] bg-white px-3 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Total de boletas</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0B5CAD]">
                  {filteredBoletas.length}
                </p>
              </div>
              {boletaSummaryByFuel.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2.5"
                >
                  <p className="truncate text-[11px] font-medium text-slate-600" title={item.nombre}>
                    {item.nombre}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900">
                    {formatNumber(item.litros)} L
                  </p>
                  <p className="font-mono text-[11px] font-semibold tabular-nums text-[#0B5CAD]">
                    {formatMoney(item.cup)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Tabla: una sola fila por boleta con columnas agrupadas por tipo de combustible */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                    <th
                      rowSpan={2}
                      className="border-r border-slate-200 px-3 py-2 whitespace-nowrap align-middle"
                    >
                      Fecha
                    </th>
                    <th
                      rowSpan={2}
                      className="border-r border-slate-200 px-3 py-2 whitespace-nowrap align-middle"
                    >
                      Mes
                    </th>
                    <th
                      rowSpan={2}
                      className="border-r border-slate-200 px-3 py-2 whitespace-nowrap align-middle"
                    >
                      No. Boleta
                    </th>
                    {boletaFuelColumns.map((col) => (
                      <th
                        key={col.id}
                        colSpan={2}
                        className="border-r border-slate-200 px-3 py-1.5 text-center font-bold text-[#0B4F8A] whitespace-nowrap"
                      >
                        {col.nombre}
                      </th>
                    ))}
                    <th
                      rowSpan={2}
                      className="border-r border-slate-200 px-3 py-2 whitespace-nowrap align-middle"
                    >
                      Auditoría
                    </th>
                    <th
                      rowSpan={2}
                      className="px-3 py-2 text-center whitespace-nowrap align-middle"
                    >
                      Acciones
                    </th>
                  </tr>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] font-semibold text-slate-500">
                    {boletaFuelColumns.map((col) => (
                      <th
                        key={`${col.id}-litros`}
                        className="border-r border-slate-100 px-2.5 py-1 text-right whitespace-nowrap"
                      >
                        Litros
                      </th>
                    )).flatMap((litrosTh, idx) => {
                      const col = boletaFuelColumns[idx];
                      return [
                        litrosTh,
                        <th
                          key={`${col.id}-importe`}
                          className="border-r border-slate-200 px-2.5 py-1 text-right whitespace-nowrap"
                        >
                          Importe
                        </th>,
                      ];
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {boletasLoading ? (
                    <tr>
                      <td
                        colSpan={5 + boletaFuelColumns.length * 2}
                        className="px-6 py-10 text-center text-xs text-slate-500"
                      >
                        Cargando asignaciones...
                      </td>
                    </tr>
                  ) : filteredBoletas.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5 + boletaFuelColumns.length * 2}
                        className="px-6 py-10 text-center text-xs text-slate-500"
                      >
                        Sin asignaciones registradas para {activeBoletaPeriodLabel}. Pulsa{' '}
                        <strong>Nueva asignación</strong> para registrar una boleta.
                      </td>
                    </tr>
                  ) : (
                    filteredBoletas.map((bol) => {
                      const lineMap = new Map(bol.lineas.map((l) => [l.combustibleId, l]));
                      return (
                        <tr key={bol.id} className="hover:bg-slate-50">
                          <td className="border-r border-slate-100 px-3 py-2 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {bol.fecha}
                          </td>
                          <td className="border-r border-slate-100 px-3 py-2 text-slate-700 whitespace-nowrap">
                            {SPANISH_MONTHS[bol.month - 1] ?? '—'}
                          </td>
                          <td className="border-r border-slate-100 px-3 py-2 font-mono font-semibold text-[#0B5CAD] whitespace-nowrap">
                            {bol.numeroBoleta}
                          </td>
                          {boletaFuelColumns.flatMap((col) => {
                            const line = lineMap.get(col.id);
                            return [
                              <td
                                key={`${bol.id}-${col.id}-l`}
                                className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap"
                              >
                                {line ? formatNumber(line.cantidadLitros) : '—'}
                              </td>,
                              <td
                                key={`${bol.id}-${col.id}-i`}
                                className="border-r border-slate-200 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap"
                              >
                                {line ? formatMoney(line.importeCup) : '—'}
                              </td>,
                            ];
                          })}
                          <td
                            className="border-r border-slate-100 px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap"
                            title={formatAuditTooltip(bol)}
                          >
                            {formatCompactAuditLabel(bol)}
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            {readOnly ? (
                              <span className="text-[11px] text-slate-400">Lectura</span>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBoletaModal({
                                      open: true,
                                      mode: 'edit',
                                      record: bol,
                                    })
                                  }
                                  title="Editar asignación"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteBoletaTarget(bol)}
                                  title="Eliminar asignación"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {filteredAssignmentMetrics.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setShowLegacyAssignments((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <span>
                  Asignaciones anteriores por tarjeta ({filteredAssignmentMetrics.length} registro(s) de referencia)
                </span>
                <span className="text-[11px] text-[#0B5CAD]">
                  {showLegacyAssignments ? 'Ocultar' : 'Mostrar'}
                </span>
              </button>
              {showLegacyAssignments && (
                <div className="border-t border-slate-200 p-3 space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <input
                      type="search"
                      value={asgSearch}
                      onChange={(e) => setAsgSearch(e.target.value)}
                      placeholder="Buscar por tarjeta, chapa o chofer..."
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                    />
                    <select
                      aria-label="Filtrar por plan"
                      value={asgPlanFilter}
                      onChange={(e) => setAsgPlanFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="todos">Todos los planes</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.codigo} · {SPANISH_MONTHS[p.month - 1]} {p.year}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filtrar por combustible anterior"
                      value={asgFuelFilter}
                      onChange={(e) => setAsgFuelFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="todos">Todos los combustibles</option>
                      {catalogs.combustible.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filtrar por área"
                      value={asgAreaFilter}
                      onChange={(e) => setAsgAreaFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="todos">Todas las áreas</option>
                      {assignmentAreas.map((area) => (
                        <option key={area} value={area}>
                          {area}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <th className="px-3 py-2">Plan</th>
                          <th className="px-3 py-2">Tarjeta</th>
                          <th className="px-3 py-2">Matrícula</th>
                          <th className="px-3 py-2">Responsable</th>
                          <th className="px-3 py-2">Área</th>
                          <th className="px-3 py-2">Combustible</th>
                          <th className="px-3 py-2 text-right">Asignado (L)</th>
                          <th className="px-3 py-2 text-right">Distribuido (L)</th>
                          <th className="px-3 py-2 text-center">Estado</th>
                          <th className="px-3 py-2 whitespace-nowrap">Auditoría</th>
                          {!readOnly && <th className="px-3 py-2 text-center">Acciones</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAssignmentMetrics.map((am) => (
                          <tr key={am.assignment.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono text-[11px]">{am.planCodigo}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-[#0B5CAD]">
                              {am.numeroTarjeta}
                            </td>
                            <td className="px-3 py-2 font-mono">{am.matricula}</td>
                            <td className="px-3 py-2">{am.responsable}</td>
                            <td className="px-3 py-2">{am.area}</td>
                            <td className="px-3 py-2">{am.combustibleNombre}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {formatNumber(am.asignadoLitros)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-[#0B5CAD]">
                              {formatNumber(am.distribuidoLitros)}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {renderStatusBadge(am.executionStatus)}
                            </td>
                            <td
                              className="px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap"
                              title={formatAuditTooltip(am.assignment)}
                            >
                              {formatCompactAuditLabel(am.assignment)}
                            </td>
                            {!readOnly && (
                              <td className="px-3 py-2 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAsgModal({
                                        open: true,
                                        mode: 'edit',
                                        record: am.assignment,
                                      })
                                    }
                                    title="Editar asignación por tarjeta"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteAsgTarget(am.assignment)}
                                    title="Eliminar asignación por tarjeta"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. DISTRIBUCIÓN DIARIA (`Distribuciones`)                             */}
      {/* ===================================================================== */}
      {currentTab === 'dist_diaria' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="dist-diaria-fecha" className="text-xs font-medium text-slate-600">
                Fecha de distribución:
              </label>
              <input
                id="dist-diaria-fecha"
                type="date"
                value={selectedDate}
                onChange={(e) =>
                  setDistribucionesFilter((prev) => ({
                    ...prev,
                    fecha: e.target.value,
                    year: Number(e.target.value.slice(0, 4)) || prev.year,
                    month: Number(e.target.value.slice(5, 7)) || prev.month,
                  }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
              />
              <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700">
                {dailyDocument.estadoDocumento}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={handleSyncDayMovements}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Sincronizar cargas ({dailyDocument.unsyncedMovementsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailModal({ open: true, mode: 'create', record: null })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Agregar operación
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDailyHeader}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Guardar documento
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedReportType('diaria');
                  onSelectSubmodule('dist_reportes');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Vista impresión / PDF
              </button>
            </div>
          </div>

          {dailyDocument.warnings.length > 0 && (
            <div className="no-print rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                Advertencias de precio histórico o relaciones ({dailyDocument.warnings.length})
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px]">
                {dailyDocument.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Totales por combustible del día */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              compact
              title="B-90 (Gasolina Regular)"
              value={`${formatNumber(dailyDocument.totals.b90.litros)} L`}
              meta={`Importe: ${formatMoney(dailyDocument.totals.b90.importeCup)}`}
              icon={Fuel}
            />
            <KpiCard
              compact
              title="B-94 (Gasolina Especial)"
              value={`${formatNumber(dailyDocument.totals.b94.litros)} L`}
              meta={`Importe: ${formatMoney(dailyDocument.totals.b94.importeCup)}`}
              icon={Fuel}
            />
            <KpiCard
              compact
              title="DIÉSEL"
              value={`${formatNumber(dailyDocument.totals.diesel.litros)} L`}
              meta={`Importe: ${formatMoney(dailyDocument.totals.diesel.importeCup)}`}
              icon={Fuel}
            />
            <KpiCard
              compact
              title="Total general del día"
              value={`${formatNumber(dailyDocument.totals.totalLitros)} L`}
              meta={`Importe total: ${formatMoney(dailyDocument.totals.totalImporteCup)}`}
              icon={ClipboardCheck}
            />
          </div>

          {/* Documento oficial de Distribución Diaria */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Distribución de Combustible · {selectedDate}
                </h2>
                <p className="text-xs text-slate-500">
                  {dailyDocument.nombreEntidad} · Cód: {dailyDocument.codigoEntidad}
                </p>
              </div>
              {dailyDocument.excludedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowExcludedCards((prev) => !prev)}
                  className="text-xs font-medium text-[#0B5CAD] hover:underline"
                >
                  {showExcludedCards
                    ? 'Ocultar tarjetas excluidas'
                    : `Ver tarjetas en reserva / sin vehículo operativo (${dailyDocument.excludedRows.length})`}
                </button>
              )}
            </div>

            <div className="p-3">{renderDailyDistributionMatrixTable(false)}</div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 bg-slate-50/70 px-4 py-3.5 md:grid-cols-2">
              <div>
                <label
                  htmlFor="dist-doc-obs"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Observaciones de la distribución
                </label>
                <textarea
                  id="dist-doc-obs"
                  rows={2}
                  value={currentDocObservaciones}
                  onChange={(e) =>
                    setDraftObsByDate((prev) => ({
                      ...prev,
                      [selectedDate]: e.target.value,
                    }))
                  }
                  placeholder="Observaciones operativas para el documento del día..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
                />
              </div>
              <div>
                <label
                  htmlFor="dist-doc-aprobado"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Aprobado por
                </label>
                <input
                  id="dist-doc-aprobado"
                  type="text"
                  value={currentDocAprobadoPor}
                  onChange={(e) =>
                    setDraftAprobadoByDate((prev) => ({
                      ...prev,
                      [selectedDate]: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Trazabilidad individual de operaciones del día */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="font-display text-xs font-semibold text-slate-900">
                Detalle individual de operaciones del {selectedDate} ({dailyDocument.operationTraceItems.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Cada movimiento conserva su registro individual sin agrupar operaciones de origen
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2">Origen</th>
                    <th className="px-3 py-2">Comprobante</th>
                    <th className="px-3 py-2">Tarjeta</th>
                    <th className="px-3 py-2">Matrícula</th>
                    <th className="px-3 py-2">Combustible</th>
                    <th className="px-3 py-2 text-right">Litros (L)</th>
                    <th className="px-3 py-2 text-right">Precio ($/L)</th>
                    <th className="px-3 py-2 text-right">Importe (CUP)</th>
                    <th className="px-3 py-2 whitespace-nowrap">Auditoría</th>
                    <th className="px-3 py-2 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyDocument.operationTraceItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-6 py-6 text-center text-xs text-slate-500">
                        Sin operaciones individuales registradas para el {selectedDate}.
                      </td>
                    </tr>
                  ) : (
                    dailyDocument.operationTraceItems.map((item) => {
                      const savedDet =
                        item.sourceType === 'detalle_guardado'
                          ? details.find((d) => d.id === item.id) ?? null
                          : null;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-[11px]">
                            {item.sourceType === 'detalle_guardado' ? (
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-800">
                                Guardado
                              </span>
                            ) : (
                              <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-800">
                                Vista previa (sin sincronizar)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono">{item.numeroComprobante}</td>
                          <td className="px-3 py-2 font-mono font-semibold text-[#0B5CAD]">
                            {item.numeroTarjeta}
                          </td>
                          <td className="px-3 py-2 font-mono">{item.matricula}</td>
                          <td className="px-3 py-2">{item.combustibleNombre}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNumber(item.litros)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatMoney(item.precioAplicado)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                            {formatMoney(item.importeCup)}
                          </td>
                          <td
                            className="px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap"
                            title={
                              savedDet
                                ? formatAuditTooltip(savedDet)
                                : 'Movimiento aún no sincronizado en distribución'
                            }
                          >
                            {savedDet ? formatCompactAuditLabel(savedDet) : '—'}
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap">
                            {savedDet ? (
                              <div className="inline-flex items-center gap-1">
                              {!readOnly && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDetailModal({
                                        open: true,
                                        mode: 'edit',
                                        record: savedDet,
                                      })
                                    }
                                    title="Editar operación"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteDetailTarget(savedDet)}
                                    title="Eliminar operación"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Control Comb.</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas excluidas del documento ordinario (solo consulta, nunca eliminadas) */}
          {showExcludedCards && dailyDocument.excludedRows.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <h3 className="text-xs font-semibold text-slate-800">
                  Tarjetas de reserva o sin vehículo operativo (excluidas del documento ordinario)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2">Tarjeta</th>
                      <th className="px-3 py-2">Combustible</th>
                      <th className="px-3 py-2">Equipo / Chapa</th>
                      <th className="px-3 py-2">Motivo de exclusión</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyDocument.excludedRows.map((row) => (
                      <tr key={row.rowKey}>
                        <td className="px-3 py-2 font-mono font-semibold">{row.numeroTarjeta}</td>
                        <td className="px-3 py-2">{row.combustibleNombre}</td>
                        <td className="px-3 py-2">
                          {row.equipo} ({row.chapa})
                        </td>
                        <td className="px-3 py-2 text-amber-800">{row.exclusionReason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. CONTROL DE DISTRIBUCIONES (`Control`)                              */}
      {/* ===================================================================== */}
      {currentTab === 'dist_control' && (
        <div className="space-y-4">
          {renderSharedPeriodBar(
            <button
              type="button"
              onClick={() => {
                setCtrlFecha('');
                setCtrlPlanId('todos');
                setCtrlFuelId('todos');
                setCtrlTarjetaId('todos');
                setCtrlMatricula('todos');
                setCtrlResponsable('todos');
                setCtrlArea('todos');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}

          {/* Filtros completos de Control (Fecha, Plan, Combustible, Tarjeta, Matrícula, Responsable, Área) */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-4 lg:grid-cols-7">
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Fecha</label>
              <input
                type="date"
                value={ctrlFecha}
                onChange={(e) => setCtrlFecha(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Plan</label>
              <select
                value={ctrlPlanId}
                onChange={(e) => setCtrlPlanId(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="todos">Todos</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Combustible</label>
              <select
                value={ctrlFuelId}
                onChange={(e) => setCtrlFuelId(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="todos">Todos</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Tarjeta</label>
              <select
                value={ctrlTarjetaId}
                onChange={(e) => setCtrlTarjetaId(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs"
              >
                <option value="todos">Todas</option>
                {catalogs.tarjetas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.numeroTarjeta}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Matrícula</label>
              <select
                value={ctrlMatricula}
                onChange={(e) => setCtrlMatricula(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs"
              >
                <option value="todos">Todas</option>
                {controlFilterOptions.matriculas.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Responsable</label>
              <select
                value={ctrlResponsable}
                onChange={(e) => setCtrlResponsable(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="todos">Todos</option>
                {controlFilterOptions.responsables.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Área</label>
              <select
                value={ctrlArea}
                onChange={(e) => setCtrlArea(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="todos">Todas</option>
                {controlFilterOptions.areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              compact
              title="Planificado (filtro)"
              value={`${formatNumber(controlTotals.planLitros)} L`}
              meta="Planes únicos filtrados"
              icon={FileSpreadsheet}
            />
            <KpiCard
              compact
              title="Asignado (filtro)"
              value={`${formatNumber(controlTotals.asignadoLitros)} L`}
              meta="Asignado a tarjetas"
              icon={Layers}
            />
            <KpiCard
              compact
              title="Distribuido (filtro)"
              value={`${formatNumber(controlTotals.distribuidoLitros)} L`}
              meta={`Cumplimiento: ${formatNumber(controlTotals.pct)}%`}
              icon={Fuel}
            />
            <KpiCard
              compact
              title="Diferencia pendiente"
              value={`${formatNumber(controlTotals.diferenciaLitros)} L`}
              meta={ctrlFecha ? `Corte fecha ${ctrlFecha}` : activePeriodLabel}
              icon={ClipboardCheck}
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5">Plan</th>
                    <th className="px-3 py-2.5">Tarjeta</th>
                    <th className="px-3 py-2.5">Matrícula</th>
                    <th className="px-3 py-2.5">Responsable</th>
                    <th className="px-3 py-2.5">Área</th>
                    <th className="px-3 py-2.5">Combustible</th>
                    <th className="px-3 py-2.5 text-right">Plan (L)</th>
                    <th className="px-3 py-2.5 text-right">Asignado (L)</th>
                    <th className="px-3 py-2.5 text-right">Distribuido (L)</th>
                    <th className="px-3 py-2.5 text-right">Pendiente asig. (L)</th>
                    <th className="px-3 py-2.5 text-right">Cumpl.</th>
                    <th className="px-3 py-2.5 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredControlRows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-6 py-10 text-center text-xs text-slate-500">
                        No hay registros de control que coincidan con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    filteredControlRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                          {row.planCodigo}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-[#0B5CAD] whitespace-nowrap">
                          {row.numeroTarjeta}
                        </td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{row.matricula}</td>
                        <td className="px-3 py-2">{row.responsable}</td>
                        <td className="px-3 py-2">{row.area}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{row.combustibleNombre}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumber(row.cantidadPlanificadaLitros)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumber(row.cantidadAsignadaLitros)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#0B5CAD]">
                          {formatNumber(row.cantidadDistribuidaLitros)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums ${
                            row.diferenciaAsignacionLitros < 0
                              ? 'font-semibold text-red-700'
                              : row.diferenciaAsignacionLitros > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {formatNumber(row.diferenciaAsignacionLitros)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumber(row.porcentajeCumplimiento)}%
                        </td>
                        <td className="px-3 py-2 text-center">
                          {renderStatusBadge(row.executionStatus)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. RESUMEN DE CARGAS Y ABASTECIMIENTOS (`RESUMEN DE CARGAS Y ABAST`)  */}
      {/* ===================================================================== */}
      {currentTab === 'dist_resumen' && (
        <div className="space-y-4">
          {renderSharedPeriodBar(
            !readOnly ? (
              <button
                type="button"
                onClick={() => setOtherSupplyOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Registrar otro abastecimiento
              </button>
            ) : undefined
          )}

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Desde</label>
              <input
                type="date"
                value={resDesde}
                onChange={(e) => setResDesde(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Hasta</label>
              <input
                type="date"
                value={resHasta}
                onChange={(e) => setResHasta(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Combustible</label>
              <select
                value={resFuelId}
                onChange={(e) => setResFuelId(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="todos">Todos</option>
                {catalogs.combustible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Tarjeta</label>
              <select
                value={resTarjeta}
                onChange={(e) => setResTarjeta(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              >
                <option value="todos">Todas</option>
                {catalogs.tarjetas.map((t) => (
                  <option key={t.id} value={t.numeroTarjeta}>
                    {t.numeroTarjeta}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-slate-500">Procedimiento</label>
              <select
                value={resProcFilter}
                onChange={(e) =>
                  setResProcFilter(e.target.value as typeof resProcFilter)
                }
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="todos">Todos</option>
                <option value="Carga mediante tarjeta">Cargas mediante tarjetas</option>
                <option value="Abastecimiento por otro procedimiento">
                  Otros abastecimientos
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <KpiCard
              compact
              title="Cargas mediante tarjetas"
              value={`${formatNumber(loadsTotals.cardLitros)} L`}
              meta={`Importe original: ${formatMoney(loadsTotals.cardCup)}`}
              icon={CreditCard}
            />
            <KpiCard
              compact
              title="Abastecimientos por otros medios"
              value={`${formatNumber(loadsTotals.otherLitros)} L`}
              meta={`Importe ref.: ${formatMoney(loadsTotals.otherCup)}`}
              icon={Truck}
            />
            <KpiCard
              compact
              title="Total consolidado sin duplicación"
              value={`${formatNumber(loadsTotals.totalLitros)} L`}
              meta={`Importe total: ${formatMoney(loadsTotals.totalCup)}`}
              icon={Fuel}
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5">Categoría</th>
                    <th className="px-3 py-2.5">Procedimiento</th>
                    <th className="px-3 py-2.5">Documento</th>
                    <th className="px-3 py-2.5">Tarjeta / Medio</th>
                    <th className="px-3 py-2.5">Matrícula / Destino</th>
                    <th className="px-3 py-2.5">Combustible</th>
                    <th className="px-3 py-2.5 text-right">Litros (L)</th>
                    <th className="px-3 py-2.5 text-right">Precio ($/L)</th>
                    <th className="px-3 py-2.5 text-right">Importe (CUP)</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Auditoría</th>
                    <th className="px-3 py-2.5 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLoads.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-6 py-10 text-center text-xs text-slate-500">
                        Sin cargas ni abastecimientos registrados en los movimientos de origen para este período.
                      </td>
                    </tr>
                  ) : (
                    filteredLoads.map((item) => {
                      const rawOther =
                        item.sourceModule === 'distribuciones_otros'
                          ? otherSupplies.find(
                              (s) => `src-other-${s.id}` === item.id
                            ) ?? null
                          : null;
                      const sourceAuditRecord =
                        rawOther ??
                        (item.sourceModule === 'control_combustible'
                          ? fuelMovements.find((m) => `src-mov-${m.id}` === item.id) ?? null
                          : item.sourceModule === 'grupo_electrogeno'
                            ? grupoElectrogeno.operations.find(
                                (o) => `src-gee-${o.id}` === item.id
                              ) ?? null
                            : null);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{item.fecha}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                item.origenCategoria === 'Carga mediante tarjeta'
                                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              }`}
                            >
                              {item.origenCategoria}
                            </span>
                          </td>
                          <td className="px-3 py-2">{item.procedimiento}</td>
                          <td className="px-3 py-2 font-mono">{item.documento}</td>
                          <td className="px-3 py-2 font-mono font-semibold text-[#0B5CAD]">
                            {item.numeroTarjeta}
                          </td>
                          <td className="px-3 py-2 font-mono">{item.matricula}</td>
                          <td className="px-3 py-2">{item.combustibleNombre}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatNumber(item.litros)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">
                            {formatMoney(item.precioAplicado)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                            {formatMoney(item.importeCup)}
                          </td>
                          <td
                            className="px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap"
                            title={formatAuditTooltip(sourceAuditRecord)}
                          >
                            {formatCompactAuditLabel(sourceAuditRecord)}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {rawOther ? (
                              readOnly ? (
                                <span className="text-[10px] text-slate-400">Lectura</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeleteOtherSupplyTarget(rawOther)}
                                  title="Eliminar abastecimiento"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-50 hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )
                            ) : (
                              <span className="text-[10px] text-slate-400">Origen</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 7. REPORTES E IMPRESIÓN                                               */}
      {/* ===================================================================== */}
      {currentTab === 'dist_reportes' && (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="dist-rep-type" className="text-xs font-medium text-slate-600">
                Documento:
              </label>
              <select
                id="dist-rep-type"
                value={selectedReportType}
                onChange={(e) => setSelectedReportType(e.target.value as ReportTypeId)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="diaria">1. Documento de distribución diaria</option>
                <option value="planes">2. Resumen de planes</option>
                <option value="asignaciones">3. Control de asignaciones</option>
                <option value="control">4. Control de distribuciones</option>
                <option value="cargas_abast">5. Resumen de cargas y abastecimientos</option>
              </select>

              {selectedReportType === 'diaria' ? (
                <input
                  type="date"
                  aria-label="Fecha del reporte diario"
                  value={selectedDate}
                  onChange={(e) =>
                    setDistribucionesFilter((prev) => ({
                      ...prev,
                      fecha: e.target.value,
                    }))
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
                />
              ) : (
                <>
                  <select
                    aria-label="Año del reporte"
                    value={selectedYear}
                    onChange={(e) =>
                      setDistribucionesFilter((prev) => ({
                        ...prev,
                        year: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        Año {y}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Mes del reporte"
                    value={selectedMonth}
                    onChange={(e) =>
                      setDistribucionesFilter((prev) => ({
                        ...prev,
                        month: e.target.value === 'all' ? 'all' : Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">Todos los meses</option>
                    {SPANISH_MONTHS.map((m, i) => (
                      <option key={i + 1} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportActiveReportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir / Exportar PDF
              </button>
            </div>
          </div>

          {selectedReportType === 'diaria' && (
            <div className="no-print rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <label
                htmlFor="rep-obs-before-print"
                className="block text-xs font-semibold text-slate-700"
              >
                Observaciones previas a la generación / impresión del documento diario
              </label>
              <textarea
                id="rep-obs-before-print"
                rows={2}
                value={currentDocObservaciones}
                onChange={(e) =>
                  setDraftObsByDate((prev) => ({
                    ...prev,
                    [selectedDate]: e.target.value,
                  }))
                }
                placeholder="Escribe observaciones antes de imprimir o exportar a PDF..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
              />
            </div>
          )}

          {/* Hoja Imprimible */}
          <div className="print-area rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
                  {dailyDocument.nombreEntidad} · Cód: {dailyDocument.codigoEntidad}
                </p>
                <h2 className="mt-1 font-display text-base font-bold text-slate-900">
                  {selectedReportType === 'diaria' && 'DISTRIBUCIÓN DIARIA DE COMBUSTIBLE'}
                  {selectedReportType === 'planes' && 'RESUMEN DE PLANES DE COMBUSTIBLE'}
                  {selectedReportType === 'asignaciones' && 'CONTROL DE ASIGNACIONES'}
                  {selectedReportType === 'control' && 'CONTROL DE DISTRIBUCIONES'}
                  {selectedReportType === 'cargas_abast' &&
                    'RESUMEN DE CARGAS Y ABASTECIMIENTOS'}
                </h2>
              </div>
              <div className="text-right font-mono text-xs text-slate-700">
                <p>
                  {selectedReportType === 'diaria'
                    ? `Fecha: ${selectedDate}`
                    : `Período: ${activePeriodLabel}`}
                </p>
                <p className="text-[11px] text-slate-500">
                  Generado: {new Date().toISOString().slice(0, 10)}
                </p>
              </div>
            </div>

            <div className="mt-4">
              {selectedReportType === 'diaria' && (
                <>
                  {renderDailyDistributionMatrixTable(true)}
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-300 pt-3 md:grid-cols-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-800">Observaciones:</p>
                      <p className="mt-1 min-h-10 rounded border border-slate-300 p-2 text-slate-700">
                        {currentDocObservaciones || 'Sin observaciones registradas.'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end justify-end">
                      <p className="font-semibold text-slate-800">
                        Aprobado por: {currentDocAprobadoPor}
                      </p>
                      <div className="mt-8 w-52 border-b border-slate-500" />
                      <p className="mt-1 text-[11px] text-slate-500">Firma autorizada</p>
                    </div>
                  </div>
                </>
              )}

              {selectedReportType === 'planes' && (
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Código</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Período</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Combustible</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Plan (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Asignado (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Distribuido (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Pendiente (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Cumpl. %</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPlanMetrics.map((pm) => (
                      <tr key={pm.plan.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{pm.plan.codigo}</td>
                        <td className="border border-slate-300 px-2 py-1">
                          {SPANISH_MONTHS[pm.plan.month - 1]} {pm.plan.year}
                        </td>
                        <td className="border border-slate-300 px-2 py-1">{pm.combustibleNombre}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(pm.planificadoLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(pm.asignadoLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(pm.distribuidoLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(pm.saldoPendienteDistribuirLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(pm.porcentajeCumplimiento)}%
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center">
                          {pm.executionStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {selectedReportType === 'asignaciones' && (
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Plan</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Tarjeta</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Matrícula</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Responsable</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Área</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Combustible</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Asignado (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Distribuido (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Diferencia (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAssignmentMetrics.map((am) => (
                      <tr key={am.assignment.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{am.planCodigo}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {am.numeroTarjeta}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {am.matricula}
                        </td>
                        <td className="border border-slate-300 px-2 py-1">{am.responsable}</td>
                        <td className="border border-slate-300 px-2 py-1">{am.area}</td>
                        <td className="border border-slate-300 px-2 py-1">{am.combustibleNombre}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(am.asignadoLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(am.distribuidoLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(am.diferenciaLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center">
                          {am.executionStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {selectedReportType === 'control' && (
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Plan</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Tarjeta</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Responsable</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Combustible</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Plan (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Asignado (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Distribuido (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Pendiente (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Cumpl. %</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredControlRows.map((row) => (
                      <tr key={row.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{row.planCodigo}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {row.numeroTarjeta}
                        </td>
                        <td className="border border-slate-300 px-2 py-1">{row.responsable}</td>
                        <td className="border border-slate-300 px-2 py-1">{row.combustibleNombre}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(row.cantidadPlanificadaLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(row.cantidadAsignadaLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(row.cantidadDistribuidaLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(row.diferenciaAsignacionLitros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(row.porcentajeCumplimiento)}%
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center">
                          {row.executionStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {selectedReportType === 'cargas_abast' && (
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Fecha</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Categoría</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Procedimiento</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Documento</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-center">Tarjeta</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">Combustible</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Litros (L)</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Importe (CUP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLoads.map((item) => (
                      <tr key={item.id}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{item.fecha}</td>
                        <td className="border border-slate-300 px-2 py-1">{item.origenCategoria}</td>
                        <td className="border border-slate-300 px-2 py-1">{item.procedimiento}</td>
                        <td className="border border-slate-300 px-2 py-1 font-mono">{item.documento}</td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {item.numeroTarjeta}
                        </td>
                        <td className="border border-slate-300 px-2 py-1">{item.combustibleNombre}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatNumber(item.litros)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono tabular-nums">
                          {formatMoney(item.importeCup)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-semibold">
                      <td colSpan={6} className="border border-slate-300 px-2 py-1.5 text-right">
                        TOTAL CONSOLIDADO
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                        {formatNumber(loadsTotals.totalLitros)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums">
                        {formatMoney(loadsTotals.totalCup)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALES                                                               */}
      {/* ===================================================================== */}
      <PlanFormModal
        open={planModal.open}
        mode={planModal.mode}
        initialRecord={planModal.record}
        defaultYear={selectedYear}
        defaultMonth={selectedMonth === 'all' ? new Date().getMonth() + 1 : selectedMonth}
        catalogs={catalogs}
        existingPlans={plans}
        hasDependentRecords={
          planModal.record
            ? assignments.some((a) => a.planId === planModal.record!.id) ||
              details.some((d) => d.planId === planModal.record!.id)
            : false
        }
        currentUserLabel={currentUserLabel}
        onClose={() => setPlanModal({ open: false, mode: 'create', record: null })}
        onSave={handleSavePlan}
      />

      <BoletaAssignmentModal
        open={boletaModal.open}
        mode={boletaModal.mode}
        initialRecord={boletaModal.record}
        existingRecords={boletas}
        combustibles={catalogs.combustible}
        currentUserLabel={currentUserLabel}
        onClose={() => setBoletaModal({ open: false, mode: 'create', record: null })}
        onSave={handleSaveBoleta}
      />

      <AssignmentFormModal
        open={asgModal.open}
        mode={asgModal.mode}
        initialRecord={asgModal.record}
        plans={plans}
        existingAssignments={assignments}
        catalogs={catalogs}
        auxiliary={auxiliary}
        currentUserLabel={currentUserLabel}
        onClose={() => setAsgModal({ open: false, mode: 'create', record: null })}
        onSave={handleSaveAssignment}
      />

      <DailyDetailFormModal
        open={detailModal.open}
        mode={detailModal.mode}
        fecha={selectedDate}
        initialRecord={detailModal.record}
        distributionId={dailyDocument.savedDistribution?.id ?? `dist-${selectedDate}`}
        catalogs={catalogs}
        auxiliary={auxiliary}
        plans={plans}
        assignments={assignments}
        currentUserLabel={currentUserLabel}
        onClose={() => setDetailModal({ open: false, mode: 'create', record: null })}
        onSave={handleSaveDailyDetail}
      />

      <OtherSupplyModal
        open={otherSupplyOpen}
        catalogs={catalogs}
        procedimientos={auxiliary.procedimientosAbastecimiento}
        currentUserLabel={currentUserLabel}
        onClose={() => setOtherSupplyOpen(false)}
        onSave={handleSaveOtherSupply}
      />

      <DistribucionesJsonImportModal
        open={jsonImportOpen}
        currentState={distribuciones}
        catalogs={catalogs}
        currentUserLabel={currentUserLabel}
        onClose={() => setJsonImportOpen(false)}
        onConfirmImport={handleConfirmJsonImport}
      />

      {/* Modal Trazabilidad del Plan */}
      <Modal
        open={Boolean(planHistoryTarget)}
        title={`Trazabilidad del plan · ${planHistoryTarget?.codigo ?? ''}`}
        subtitle={planHistoryTarget?.nombre}
        onClose={() => setPlanHistoryTarget(null)}
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => setPlanHistoryTarget(null)}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white"
          >
            Cerrar
          </button>
        }
      >
        {planHistoryTarget && (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p>
                Creado: <strong className="font-mono">{planHistoryTarget.createdAt}</strong> por{' '}
                <strong>{planHistoryTarget.createdBy}</strong>
              </p>
              <p className="mt-1">
                Última actualización:{' '}
                <strong className="font-mono">{planHistoryTarget.updatedAt}</strong> por{' '}
                <strong>{planHistoryTarget.updatedBy}</strong>
              </p>
            </div>
            {planHistoryTarget.modificationHistory.length === 0 ? (
              <p className="text-slate-500">
                No se han registrado modificaciones posteriores a la creación del plan.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {planHistoryTarget.modificationHistory.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-200 bg-white p-2.5"
                  >
                    <p className="font-semibold text-slate-900">{log.motivo}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {new Date(log.changedAt).toLocaleString('es-CU')} · {log.changedBy}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-700">
                      Litros: {formatNumber(log.previousLitros)} → {formatNumber(log.nextLitros)} L |
                      Estado: {log.previousEstado} → {log.nextEstado}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Catálogos auxiliares (`Lista`) */}
      <Modal
        open={auxCatalogModalOpen}
        title="Catálogos y reglas auxiliares (Hoja Lista)"
        subtitle="Configuración de documento y correspondencia de combustibles de Generales sin duplicar maestros"
        onClose={() => setAuxCatalogModalOpen(false)}
        maxWidthClass="max-w-xl"
        footer={
          <button
            type="button"
            onClick={() => {
              void saveDistribucionesAuxDb(auxiliary)
                .then(() => {
                  recordAuditSafely({
                    module: 'distribuciones',
                    entity: 'Catálogo auxiliar',
                    recordId: 'distribuciones_aux',
                    action: 'CONFIG',
                    sensitive: true,
                    summary: `Actualizada configuración auxiliar de Distribuciones (${auxiliary.codigoEntidad})`,
                    actorName: currentUserLabel,
                  });
                })
                .catch((err) =>
                  onNotify(
                    'Error al guardar configuración',
                    formatReadableFirebaseError(err, 'No se pudo guardar en Firebase Firestore.'),
                    'error'
                  )
                );
              setAuxCatalogModalOpen(false);
            }}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white"
          >
            Listo
          </button>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Código institucional
              </label>
              <input
                type="text"
                value={auxiliary.codigoEntidad}
                onChange={(e) =>
                  setDistribuciones((prev) => ({
                    ...prev,
                    auxiliary: { ...prev.auxiliary, codigoEntidad: e.target.value },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Aprobado por (predeterminado)
              </label>
              <input
                type="text"
                value={auxiliary.aprobadoPorDefault}
                onChange={(e) =>
                  setDistribuciones((prev) => ({
                    ...prev,
                    auxiliary: { ...prev.auxiliary, aprobadoPorDefault: e.target.value },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="flex items-center gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={auxiliary.excluirTarjetasReservaEnDiaria}
                onChange={(e) =>
                  setDistribuciones((prev) => ({
                    ...prev,
                    auxiliary: {
                      ...prev.auxiliary,
                      excluirTarjetasReservaEnDiaria: e.target.checked,
                    },
                  }))
                }
              />
              Excluir tarjetas en estado Reserva del documento ordinario diario
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={auxiliary.excluirSinVehiculoOperativoEnDiaria}
                onChange={(e) =>
                  setDistribuciones((prev) => ({
                    ...prev,
                    auxiliary: {
                      ...prev.auxiliary,
                      excluirSinVehiculoOperativoEnDiaria: e.target.checked,
                    },
                  }))
                }
              />
              Excluir tarjetas sin vehículo operativo (Activo) del documento ordinario diario
            </label>
          </div>

          <div>
            <p className="font-semibold text-slate-800">
              Mapeo de combustibles de Generales a columnas del modelo diario
            </p>
            {catalogs.combustible.length === 0 ? (
              <p className="mt-1 text-[11px] text-slate-500">
                No hay combustibles creados en Generales todavía.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {catalogs.combustible.map((fuel) => (
                  <div
                    key={fuel.id}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 px-3 py-1.5"
                  >
                    <span className="font-medium text-slate-800">{fuel.nombre}</span>
                    <select
                      value={auxiliary.fuelSlotMappings[fuel.id] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value as FuelSlotKey | '';
                        setDistribuciones((prev) => {
                          const next = { ...prev.auxiliary.fuelSlotMappings };
                          if (val) next[fuel.id] = val;
                          else delete next[fuel.id];
                          return {
                            ...prev,
                            auxiliary: { ...prev.auxiliary, fuelSlotMappings: next },
                          };
                        });
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="">Detección automática</option>
                      <option value="B-90">B-90 (Gasolina Regular)</option>
                      <option value="B-94">B-94 (Gasolina Especial)</option>
                      <option value="DIESEL">DIÉSEL</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Modales de confirmación de eliminación */}
      <Modal
        open={Boolean(deletePlanTarget)}
        title="Confirmar eliminación de plan"
        subtitle={deletePlanTarget?.codigo}
        onClose={() => setDeletePlanTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeletePlanTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeletePlan}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar plan
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          ¿Deseas eliminar el plan <strong>{deletePlanTarget?.codigo}</strong>? Si tiene asignaciones o distribuciones asociadas, se bloqueará para proteger la trazabilidad.
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteBoletaTarget)}
        title="Confirmar eliminación de asignación"
        subtitle={
          deleteBoletaTarget
            ? `No. Boleta ${deleteBoletaTarget.numeroBoleta} · ${deleteBoletaTarget.fecha}`
            : undefined
        }
        onClose={() => setDeleteBoletaTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteBoletaTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteBoleta}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar boleta
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          ¿Confirmas eliminar la asignación con No. Boleta{' '}
          <strong className="font-mono">{deleteBoletaTarget?.numeroBoleta}</strong> (
          {formatNumber(deleteBoletaTarget?.totalLitros)} L /{' '}
          {formatMoney(deleteBoletaTarget?.totalImporteCup)})?
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteAsgTarget)}
        title="Confirmar eliminación de asignación"
        subtitle={deleteAsgTarget ? `Tarjeta ${deleteAsgTarget.numeroTarjetaSnapshot}` : undefined}
        onClose={() => setDeleteAsgTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteAsgTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteAssignment}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar asignación
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          ¿Confirmas eliminar la asignación de la tarjeta{' '}
          <strong className="font-mono">{deleteAsgTarget?.numeroTarjetaSnapshot}</strong>?
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteDetailTarget)}
        title="Confirmar eliminación de detalle"
        subtitle={
          deleteDetailTarget
            ? `${deleteDetailTarget.fecha} · Tarjeta ${deleteDetailTarget.numeroTarjetaSnapshot}`
            : undefined
        }
        onClose={() => setDeleteDetailTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteDetailTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteDetail}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar operación
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          ¿Deseas eliminar este detalle de distribución ({formatNumber(deleteDetailTarget?.litros)} L)?
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteOtherSupplyTarget)}
        title="Confirmar eliminación de abastecimiento"
        subtitle={deleteOtherSupplyTarget?.documento}
        onClose={() => setDeleteOtherSupplyTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteOtherSupplyTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteOtherSupply}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar registro
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600">
          ¿Confirmas eliminar este abastecimiento de {formatNumber(deleteOtherSupplyTarget?.litros)} L?
        </p>
      </Modal>
    </div>
  );
}
