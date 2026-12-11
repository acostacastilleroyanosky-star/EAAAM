import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  Plus,
  Printer,
  Settings,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
import {
  compareTwoReadings,
  computeAllReadingsWithVariations,
  computeServiceReadingChain,
  round2,
} from '../../services/electricidadEngine';
import {
  deleteAllAutolecturasDb,
  deleteAutolecturaDb,
  deleteAutolecturasBatchDb,
  upsertAutolecturaDb,
  upsertAutolecturasBatchDb,
} from '../../services/operativosRepository';
import { compareServiciosElectricos } from '../../services/generalesRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import type { TableColumn } from '../../types/domain';
import type { AutolecturaRecord, ComputedAutolectura } from '../../types/electricidad';
import type { SubmoduleId } from '../../types/navigation';
import { AutolecturaDetailModal } from './components/AutolecturaDetailModal';
import { AutolecturaFormModal } from './components/AutolecturaFormModal';
import { AutolecturasImportModal } from './components/AutolecturasImportModal';
import {
  MunicipalityDistributionCard,
  ReadingsEvolutionChart,
} from './components/ElectricidadCharts';
import { formatNumber } from '../../utils/numberFormat';

type ElectricidadSubId =
  | 'dashboard_electrico'
  | 'autolecturas'
  | 'historial_lecturas'
  | 'reportes_electricos';

const SUBTABS: { id: ElectricidadSubId; label: string }[] = [
  { id: 'dashboard_electrico', label: 'Dashboard eléctrico' },
  { id: 'autolecturas', label: 'Autolecturas' },
  { id: 'historial_lecturas', label: 'Historial de lecturas' },
  { id: 'reportes_electricos', label: 'Consultas y reportes' },
];

const MONTHS_ES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

interface ReadingTableRow extends TableRowData {
  id: string;
}

interface ElectricidadViewProps {
  activeSubmodule: SubmoduleId | null;
  readOnly?: boolean;
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onGoToMasterCatalog: () => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

function downloadExcelCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (cell: string | number) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  const csv = `\uFEFF${[headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n')}`;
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

function formatDeltaBadge(val: number | null) {
  if (val === null) return null;
  const sign = val >= 0 ? '+' : '';
  return `${sign}${formatNumber(val)}`;
}

export function ElectricidadView({
  activeSubmodule,
  readOnly = false,
  onSelectSubmodule,
  onGoToMasterCatalog,
  onNotify,
}: ElectricidadViewProps) {
  const {
    catalogs,
    electricidadReadings,
    setElectricidadReadings,
  } = useAppData();

  const currentSub: ElectricidadSubId =
    activeSubmodule && SUBTABS.some((t) => t.id === activeSubmodule)
      ? (activeSubmodule as ElectricidadSubId)
      : 'dashboard_electrico';

  const services = useMemo(
    () => [...catalogs.servicios_electricos].sort(compareServiciosElectricos),
    [catalogs.servicios_electricos]
  );
  const serviceById = useMemo(
    () => new Map(services.map((s) => [s.id, s])),
    [services]
  );

  const uniqueMunicipalities = useMemo(
    () => Array.from(new Set(services.map((s) => s.municipio))).sort(),
    [services]
  );

  const uniqueRoutes = useMemo(
    () => Array.from(new Set(services.map((s) => s.ruta))).sort(),
    [services]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    electricidadReadings.forEach((r) => years.add(r.fecha.slice(0, 4)));
    return Array.from(years).sort().reverse();
  }, [electricidadReadings]);

  const computedById = useMemo(
    () => computeAllReadingsWithVariations(services, electricidadReadings),
    [services, electricidadReadings]
  );

  // ==========================================================
  // FILTROS DASHBOARD ELÉCTRICO
  // ==========================================================
  const [dashMunicipio, setDashMunicipio] = useState('todos');
  const [dashServiceId, setDashServiceId] = useState('todos');
  const [dashYear, setDashYear] = useState(() => String(new Date().getFullYear()));
  const [dashMonth, setDashMonth] = useState('all');

  // ==========================================================
  // ESTADO SECCIÓN AUTOLECTURAS
  // ==========================================================
  const [autoMunicipio, setAutoMunicipio] = useState('todos');
  const [autoRuta, setAutoRuta] = useState('todos');
  const [autoYear, setAutoYear] = useState('all');
  const [autoMonth, setAutoMonth] = useState('all');

  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    defaultServicioId?: string;
    record: AutolecturaRecord | null;
  }>({ open: false, mode: 'create', record: null });

  const [detailReading, setDetailReading] = useState<ComputedAutolectura | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutolecturaRecord | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteScope, setBulkDeleteScope] = useState<'all' | 'filtered' | 'service'>('all');
  const [bulkDeleteServiceId, setBulkDeleteServiceId] = useState('');
  const [bulkDeleteConfirmed, setBulkDeleteConfirmed] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // ==========================================================
  // ESTADO SECCIÓN HISTORIAL Y COMPARACIÓN
  // ==========================================================
  const [histServiceId, setHistServiceId] = useState<string>(() => services[0]?.id ?? 'todos');
  const [histYear, setHistYear] = useState<string>(() => String(new Date().getFullYear()));
  const [histMonth, setHistMonth] = useState<string>('all');
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');

  // ==========================================================
  // ESTADO SECCIÓN CONSULTAS Y REPORTES
  // ==========================================================
  const [reportType, setReportType] = useState<
    'municipio_ruta' | 'historial_servicio' | 'comparativo_periodos' | 'sin_lecturas'
  >('municipio_ruta');
  const [repMunicipio, setRepMunicipio] = useState('todos');
  const [repRuta, setRepRuta] = useState('todos');
  const [repServiceId, setRepServiceId] = useState<string>(() => services[0]?.id ?? '');
  const [repYear, setRepYear] = useState(() => String(new Date().getFullYear()));
  const [repMonth, setRepMonth] = useState('all');
  const [repPeriodA, setRepPeriodA] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 7);
  });
  const [repPeriodB, setRepPeriodB] = useState(() => new Date().toISOString().slice(0, 7));

  const selectedRepServiceId = serviceById.has(repServiceId)
    ? repServiceId
    : (services[0]?.id ?? '');

  // ==========================================================
  // CÁLCULOS DASHBOARD ELÉCTRICO
  // ==========================================================
  const dashboardStats = useMemo(() => {
    const filteredServices = services.filter((s) => {
      if (dashMunicipio !== 'todos' && s.municipio !== dashMunicipio) return false;
      if (dashServiceId !== 'todos' && s.id !== dashServiceId) return false;
      return true;
    });
    const filteredServiceIds = new Set(filteredServices.map((s) => s.id));

    const periodReadings = electricidadReadings.filter((r) => {
      if (!filteredServiceIds.has(r.servicioId)) return false;
      if (dashYear !== 'all' && !r.fecha.startsWith(dashYear)) return false;
      if (dashYear !== 'all' && dashMonth !== 'all' && r.fecha.slice(5, 7) !== dashMonth) {
        return false;
      }
      return true;
    });

    const servicesWithReadingsSet = new Set(periodReadings.map((r) => r.servicioId));
    const pendingServices = filteredServices.filter((s) => !servicesWithReadingsSet.has(s.id));

    // Evolución mensual (respeta municipio/servicio/año)
    const evolutionReadings = electricidadReadings.filter((r) => {
      if (!filteredServiceIds.has(r.servicioId)) return false;
      if (dashYear !== 'all' && !r.fecha.startsWith(dashYear)) return false;
      return true;
    });

    const monthBucket = new Map<
      string,
      { key: string; label: string; count: number; deltaSum: number; hasValidDelta: boolean }
    >();
    for (const r of evolutionReadings) {
      const mKey = r.fecha.slice(0, 7);
      const mLabel =
        (MONTHS_ES.find((m) => m.value === r.fecha.slice(5, 7))?.label.slice(0, 3) ??
          r.fecha.slice(5, 7)) +
        ' ' +
        r.fecha.slice(2, 4);
      const existing = monthBucket.get(mKey) ?? {
        key: mKey,
        label: mLabel,
        count: 0,
        deltaSum: 0,
        hasValidDelta: false,
      };
      existing.count += 1;
      const comp = computedById.get(r.id);
      if (comp?.variation.hasPrevious && comp.variation.deltaActivaTotal !== null) {
        existing.deltaSum = round2(existing.deltaSum + comp.variation.deltaActivaTotal);
        existing.hasValidDelta = true;
      }
      monthBucket.set(mKey, existing);
    }

    const evolutionPoints = Array.from(monthBucket.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((item) => ({
        key: item.key,
        label: item.label,
        count: item.count,
        deltaActiva: item.hasValidDelta ? item.deltaSum : null,
      }));

    // Distribución por municipio
    const munMap = new Map<
      string,
      {
        municipio: string;
        serviciosCount: number;
        mayores: number;
        menores: number;
        demandaTotalKw: number;
        conLectura: number;
      }
    >();
    for (const s of filteredServices) {
      const cur = munMap.get(s.municipio) ?? {
        municipio: s.municipio,
        serviciosCount: 0,
        mayores: 0,
        menores: 0,
        demandaTotalKw: 0,
        conLectura: 0,
      };
      cur.serviciosCount += 1;
      if (s.tipoConsumidor === 'MAYOR') cur.mayores += 1;
      else cur.menores += 1;
      cur.demandaTotalKw = round2(cur.demandaTotalKw + s.demandaContratada);
      if (servicesWithReadingsSet.has(s.id)) cur.conLectura += 1;
      munMap.set(s.municipio, cur);
    }

    // Variaciones acumuladas calculables en el período (solo si existen lecturas previas válidas)
    const serviceVariations = filteredServices
      .map((s) => {
        const periodComp = periodReadings
          .filter((r) => r.servicioId === s.id)
          .map((r) => computedById.get(r.id))
          .filter((c): c is ComputedAutolectura => Boolean(c));

        const validDeltas = periodComp.filter(
          (c) => c.variation.hasPrevious && c.variation.deltaActivaTotal !== null
        );
        if (validDeltas.length === 0) return null;

        return {
          service: s,
          readingsCount: periodComp.length,
          deltaPico: round2(
            validDeltas.reduce((acc, c) => acc + (c.variation.deltaPico ?? 0), 0)
          ),
          deltaDia: round2(
            validDeltas.reduce((acc, c) => acc + (c.variation.deltaDia ?? 0), 0)
          ),
          deltaMadrugada: round2(
            validDeltas.reduce((acc, c) => acc + (c.variation.deltaMadrugada ?? 0), 0)
          ),
          deltaReactivo: round2(
            validDeltas.reduce((acc, c) => acc + (c.variation.deltaReactivo ?? 0), 0)
          ),
          deltaActivaTotal: round2(
            validDeltas.reduce((acc, c) => acc + (c.variation.deltaActivaTotal ?? 0), 0)
          ),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      totalServices: filteredServices.length,
      withReadingsCount: servicesWithReadingsSet.size,
      pendingServices,
      periodReadingsCount: periodReadings.length,
      evolutionPoints,
      municipalitySummary: Array.from(munMap.values()).sort((a, b) =>
        a.municipio.localeCompare(b.municipio, 'es', { sensitivity: 'base', numeric: true })
      ),
      serviceVariations,
    };
  }, [
    services,
    electricidadReadings,
    dashMunicipio,
    dashServiceId,
    dashYear,
    dashMonth,
    computedById,
  ]);

  // ==========================================================
  // FILAS TABLA AUTOLECTURAS
  // ==========================================================
  const autolecturaColumns: TableColumn[] = [
    { key: 'fecha', label: 'Fecha', mono: true, sortable: true, sortType: 'date' },
    { key: 'servicioNombre', label: 'Servicio eléctrico', sortable: true },
    { key: 'municipio', label: 'Municipio', sortable: true },
    { key: 'ruta', label: 'Ruta', mono: true, sortable: true },
    { key: 'folio', label: 'Folio', mono: true, sortable: true },
    {
      key: 'lecturaPico',
      label: 'Pico',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'lecturaDia',
      label: 'Día',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'lecturaMadrugada',
      label: 'Madrugada',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    {
      key: 'lecturaReactivo',
      label: 'Reactivo',
      align: 'right',
      mono: true,
      sortable: true,
      sortType: 'number',
    },
    { key: 'observaciones', label: 'Observaciones' },
  ];

  const autolecturaRows: ReadingTableRow[] = useMemo(() => {
    return electricidadReadings
      .filter((r) => {
        const s = serviceById.get(r.servicioId);
        if (!s) return false;
        if (autoMunicipio !== 'todos' && s.municipio !== autoMunicipio) return false;
        if (autoRuta !== 'todos' && s.ruta !== autoRuta) return false;
        if (autoYear !== 'all' && !r.fecha.startsWith(autoYear)) return false;
        if (autoYear !== 'all' && autoMonth !== 'all' && r.fecha.slice(5, 7) !== autoMonth) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((r) => {
        const s = serviceById.get(r.servicioId);
        return {
          id: r.id,
          fecha: r.fecha,
          servicioNombre: s?.nombreServicio ?? 'Servicio no encontrado',
          municipio: s?.municipio ?? '—',
          ruta: s?.ruta ?? '—',
          folio: s?.folio ?? '—',
          lecturaPico: r.lecturaPico,
          lecturaDia: r.lecturaDia,
          lecturaMadrugada: r.lecturaMadrugada,
          lecturaReactivo: r.lecturaReactivo,
          observaciones: r.observaciones || '—',
        };
      });
  }, [
    electricidadReadings,
    serviceById,
    autoMunicipio,
    autoRuta,
    autoYear,
    autoMonth,
  ]);

  const hasAutoExternalFilters =
    autoMunicipio !== 'todos' ||
    autoRuta !== 'todos' ||
    autoYear !== 'all' ||
    autoMonth !== 'all';

  const resetAutoExternalFilters = () => {
    setAutoMunicipio('todos');
    setAutoRuta('todos');
    setAutoYear('all');
    setAutoMonth('all');
  };

  const handleSaveReading = async (record: AutolecturaRecord) => {
    const isEdit = formState.mode === 'edit';
    try {
      await upsertAutolecturaDb(record);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la autolectura.'),
        'error'
      );
      return;
    }
    setElectricidadReadings((prev) =>
      isEdit ? prev.map((r) => (r.id === record.id ? record : r)) : [...prev, record]
    );
    setFormState({ open: false, mode: 'create', record: null });
    onNotify(
      isEdit ? 'Autolectura actualizada' : 'Autolectura registrada',
      `Lectura del ${record.fecha} guardada en Firebase Firestore.`,
      'success'
    );
  };

  const handleConfirmDeleteReading = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAutolecturaDb(deleteTarget.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar la autolectura.'),
        'error'
      );
      return;
    }
    setElectricidadReadings((prev) => prev.filter((r) => r.id !== deleteTarget.id));
    setDeleteTarget(null);
    onNotify(
      'Autolectura eliminada',
      'El historial y las variaciones consecutivas se han recalculado.',
      'info'
    );
  };

  const handleImportReadingsBatch = async (
    recordsToSave: AutolecturaRecord[],
    summary: { created: number; updated: number; serviceName: string }
  ) => {
    try {
      await upsertAutolecturasBatchDb(recordsToSave);
    } catch (err) {
      onNotify(
        'Error al importar en Firebase',
        formatReadableFirebaseError(err, 'No se pudieron guardar las autolecturas importadas.'),
        'error'
      );
      return;
    }

    setElectricidadReadings((prev) => {
      const byId = new Map(prev.map((r) => [r.id, r]));
      recordsToSave.forEach((rec) => {
        byId.set(rec.id, rec);
      });
      return Array.from(byId.values());
    });
    setImportModalOpen(false);
    onNotify(
      'Importación eléctrica completada',
      `${summary.serviceName}: ${summary.created} nuevas y ${summary.updated} actualizadas en Firebase Firestore.`,
      'success'
    );
  };

  const servicesWithReadingCounts = useMemo(() => {
    const counts = new Map<string, number>();
    electricidadReadings.forEach((r) => {
      counts.set(r.servicioId, (counts.get(r.servicioId) ?? 0) + 1);
    });
    return services
      .filter((s) => (counts.get(s.id) ?? 0) > 0)
      .map((s) => ({ service: s, count: counts.get(s.id) ?? 0 }));
  }, [services, electricidadReadings]);

  const openBulkDeleteModal = () => {
    setBulkDeleteScope('all');
    setBulkDeleteServiceId(servicesWithReadingCounts[0]?.service.id ?? '');
    setBulkDeleteConfirmed(false);
    setBulkDeleting(false);
    setBulkDeleteOpen(true);
  };

  const bulkDeleteTargetIds = useMemo(() => {
    if (bulkDeleteScope === 'all') {
      return electricidadReadings.map((r) => r.id);
    }
    if (bulkDeleteScope === 'filtered') {
      return autolecturaRows.map((r) => r.id);
    }
    if (bulkDeleteScope === 'service' && bulkDeleteServiceId) {
      return electricidadReadings
        .filter((r) => r.servicioId === bulkDeleteServiceId)
        .map((r) => r.id);
    }
    return [];
  }, [bulkDeleteScope, bulkDeleteServiceId, electricidadReadings, autolecturaRows]);

  const handleConfirmBulkDelete = async () => {
    if (readOnly || bulkDeleting || !bulkDeleteConfirmed) return;
    if (bulkDeleteScope !== 'all' && bulkDeleteTargetIds.length === 0) return;

    setBulkDeleting(true);
    try {
      let deletedCount = 0;
      if (bulkDeleteScope === 'all') {
        deletedCount = await deleteAllAutolecturasDb();
        setElectricidadReadings([]);
      } else {
        const idsToDelete = bulkDeleteTargetIds;
        await deleteAutolecturasBatchDb(idsToDelete);
        const deleteSet = new Set(idsToDelete);
        deletedCount = idsToDelete.length;
        setElectricidadReadings((prev) => prev.filter((r) => !deleteSet.has(r.id)));
      }
      setBulkDeleteOpen(false);
      setBulkDeleteConfirmed(false);
      onNotify(
        'Registros de electricidad eliminados',
        `Se eliminaron ${deletedCount} autolectura${deletedCount === 1 ? '' : 's'} de Firebase Firestore.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al eliminar en Firebase',
        formatReadableFirebaseError(err, 'No se pudieron eliminar los registros seleccionados.'),
        'error'
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  // ==========================================================
  // HISTORIAL Y COMPARACIÓN
  // ==========================================================
  const selectedHistServiceId =
    histServiceId !== 'todos' && serviceById.has(histServiceId)
      ? histServiceId
      : histServiceId === 'todos'
        ? 'todos'
        : services[0]?.id ?? 'todos';

  const serviceReadingsForCompare = useMemo(() => {
    if (selectedHistServiceId === 'todos') return [];
    return computeServiceReadingChain(electricidadReadings, selectedHistServiceId);
  }, [electricidadReadings, selectedHistServiceId]);

  const historyRows = useMemo(() => {
    const baseList: ComputedAutolectura[] =
      selectedHistServiceId === 'todos'
        ? Array.from(computedById.values()).sort((a, b) => b.fecha.localeCompare(a.fecha))
        : [...serviceReadingsForCompare].reverse();

    return baseList.filter((r) => {
      if (histYear !== 'all' && !r.fecha.startsWith(histYear)) return false;
      if (histYear !== 'all' && histMonth !== 'all' && r.fecha.slice(5, 7) !== histMonth) {
        return false;
      }
      return true;
    });
  }, [selectedHistServiceId, computedById, serviceReadingsForCompare, histYear, histMonth]);

  const comparisonResult = useMemo(() => {
    if (serviceReadingsForCompare.length < 2) return null;
    const base =
      serviceReadingsForCompare.find((r) => r.id === compareBaseId) ??
      serviceReadingsForCompare[0];
    const target =
      serviceReadingsForCompare.find((r) => r.id === compareTargetId) ??
      serviceReadingsForCompare[serviceReadingsForCompare.length - 1];
    if (!base || !target) return null;
    return {
      base,
      target,
      diff: compareTwoReadings(base, target),
    };
  }, [serviceReadingsForCompare, compareBaseId, compareTargetId]);

  // ==========================================================
  // CONSULTAS Y REPORTES
  // ==========================================================
  const reportData = useMemo(() => {
    const filteredServices = services.filter((s) => {
      if (repMunicipio !== 'todos' && s.municipio !== repMunicipio) return false;
      if (repRuta !== 'todos' && s.ruta !== repRuta) return false;
      return true;
    });
    const allowedServiceIds = new Set(filteredServices.map((s) => s.id));

    const periodReadings = electricidadReadings
      .filter((r) => {
        if (!allowedServiceIds.has(r.servicioId)) return false;
        if (repYear !== 'all' && !r.fecha.startsWith(repYear)) return false;
        if (repYear !== 'all' && repMonth !== 'all' && r.fecha.slice(5, 7) !== repMonth) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.fecha.localeCompare(b.fecha));

    const withReadingIds = new Set(periodReadings.map((r) => r.servicioId));
    const missingInPeriod = filteredServices.filter((s) => !withReadingIds.has(s.id));

    const serviceHistory = selectedRepServiceId
      ? computeServiceReadingChain(electricidadReadings, selectedRepServiceId)
      : [];

    // Comparativo entre períodos repPeriodA y repPeriodB (YYYY-MM)
    const periodComparison = filteredServices.map((s) => {
      const listA = electricidadReadings
        .filter((r) => r.servicioId === s.id && r.fecha.startsWith(repPeriodA))
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
      const listB = electricidadReadings
        .filter((r) => r.servicioId === s.id && r.fecha.startsWith(repPeriodB))
        .sort((a, b) => a.fecha.localeCompare(b.fecha));

      const lastA = listA[listA.length - 1] ?? null;
      const lastB = listB[listB.length - 1] ?? null;
      const diff = lastA && lastB ? compareTwoReadings(lastA, lastB) : null;

      return {
        service: s,
        lastA,
        lastB,
        diff,
      };
    });

    return {
      filteredServices,
      periodReadings,
      missingInPeriod,
      serviceHistory,
      periodComparison,
    };
  }, [
    services,
    electricidadReadings,
    repMunicipio,
    repRuta,
    repYear,
    repMonth,
    selectedRepServiceId,
    repPeriodA,
    repPeriodB,
  ]);

  const handleExportActiveReport = () => {
    if (reportType === 'municipio_ruta') {
      downloadExcelCsv(
        'eaaam_reporte_autolecturas_municipio_ruta.csv',
        [
          'Fecha',
          'Municipio',
          'Ruta',
          'Folio',
          'Servicio',
          'Pico',
          'Día',
          'Madrugada',
          'Reactivo',
          'Observaciones',
        ],
        reportData.periodReadings.map((r) => {
          const s = serviceById.get(r.servicioId);
          return [
            r.fecha,
            s?.municipio ?? '',
            s?.ruta ?? '',
            s?.folio ?? '',
            s?.nombreServicio ?? '',
            r.lecturaPico.toFixed(2),
            r.lecturaDia.toFixed(2),
            r.lecturaMadrugada.toFixed(2),
            r.lecturaReactivo.toFixed(2),
            r.observaciones,
          ];
        })
      );
    } else if (reportType === 'historial_servicio') {
      const s = serviceById.get(selectedRepServiceId);
      downloadExcelCsv(
        `eaaam_historial_${s?.folio ?? 'servicio'}.csv`,
        [
          'Fecha',
          'Servicio',
          'Municipio',
          'Ruta',
          'Folio',
          'Pico',
          'Día',
          'Madrugada',
          'Reactivo',
          'Var. Pico',
          'Var. Día',
          'Var. Madrugada',
          'Var. Reactivo',
          'Observaciones',
        ],
        reportData.serviceHistory.map((r) => [
          r.fecha,
          s?.nombreServicio ?? '',
          s?.municipio ?? '',
          s?.ruta ?? '',
          s?.folio ?? '',
          r.lecturaPico.toFixed(2),
          r.lecturaDia.toFixed(2),
          r.lecturaMadrugada.toFixed(2),
          r.lecturaReactivo.toFixed(2),
          r.variation.deltaPico ?? '',
          r.variation.deltaDia ?? '',
          r.variation.deltaMadrugada ?? '',
          r.variation.deltaReactivo ?? '',
          r.observaciones,
        ])
      );
    } else if (reportType === 'comparativo_periodos') {
      downloadExcelCsv(
        `eaaam_comparativo_${repPeriodA}_vs_${repPeriodB}.csv`,
        [
          'Servicio',
          'Municipio',
          'Folio',
          `Última ${repPeriodA} (Pico/Día/Mad)`,
          `Última ${repPeriodB} (Pico/Día/Mad)`,
          'Var. Activa Total',
          'Var. Reactivo',
        ],
        reportData.periodComparison.map((row) => [
          row.service.nombreServicio,
          row.service.municipio,
          row.service.folio,
          row.lastA
            ? `${row.lastA.lecturaPico} / ${row.lastA.lecturaDia} / ${row.lastA.lecturaMadrugada}`
            : 'Sin lectura',
          row.lastB
            ? `${row.lastB.lecturaPico} / ${row.lastB.lecturaDia} / ${row.lastB.lecturaMadrugada}`
            : 'Sin lectura',
          row.diff?.diffActivaTotal ?? 'No calculable',
          row.diff?.diffReactivo ?? 'No calculable',
        ])
      );
    } else {
      downloadExcelCsv(
        'eaaam_servicios_sin_lecturas.csv',
        [
          'Municipio',
          'Ruta',
          'Folio',
          'Servicio eléctrico',
          'Consumidor',
          'Tarifa',
          'Demanda (kW)',
          'No. Metro Activo',
        ],
        reportData.missingInPeriod.map((s) => [
          s.municipio,
          s.ruta,
          s.folio,
          s.nombreServicio,
          s.tipoConsumidor,
          s.tarifa,
          s.demandaContratada.toFixed(2),
          s.numeroMetroActivo,
        ])
      );
    }

    onNotify(
      'Exportación Excel generada',
      'Se descargó el archivo compatible con Microsoft Excel con los filtros actuales.',
      'success'
    );
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Electricidad
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Control de autolecturas horarias (pico, día, madrugada, reactivo) conectado al catálogo de Servicios Eléctricos en Generales
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {!readOnly && electricidadReadings.length > 0 && (
            <button
              type="button"
              onClick={openBulkDeleteModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
              Eliminar registros ({electricidadReadings.length})
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F]/25 bg-blue-50/70 px-3 py-2 text-xs font-medium text-[#1E3A5F] hover:bg-blue-100/70"
            >
              <Upload className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
              Importar CSV / Excel
            </button>
          )}
          <button
            type="button"
            onClick={onGoToMasterCatalog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Servicios en Generales
          </button>
        </div>
      </div>

      {/* Pestañas del módulo */}
      <div className="no-print workspace-scroll flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {SUBTABS.map((tab) => {
          const active = tab.id === currentSub;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSubmodule(tab.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ==========================================================
          1. DASHBOARD ELÉCTRICO
         ========================================================== */}
      {currentSub === 'dashboard_electrico' && (
        <div className="space-y-4">
          {/* Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filtrar por municipio"
                value={dashMunicipio}
                onChange={(e) => setDashMunicipio(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los municipios</option>
                {uniqueMunicipalities.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por servicio"
                value={dashServiceId}
                onChange={(e) => setDashServiceId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los servicios</option>
                {services
                  .filter((s) => dashMunicipio === 'todos' || s.municipio === dashMunicipio)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombreServicio} (Folio {s.folio})
                    </option>
                  ))}
              </select>

              <select
                aria-label="Año eléctrico"
                value={dashYear}
                onChange={(e) => setDashYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Mes eléctrico"
                value={dashMonth}
                onChange={(e) => setDashMonth(e.target.value)}
                disabled={dashYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                setFormState({ open: true, mode: 'create', record: null })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nueva autolectura
            </button>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Servicios eléctricos"
              value={String(dashboardStats.totalServices)}
              meta="Registrados en Generales"
              icon={Zap}
            />
            <KpiCard
              title="Servicios con lecturas"
              value={String(dashboardStats.withReadingsCount)}
              meta="Con registro en el período"
              icon={CheckCircle2}
            />
            <KpiCard
              title="Servicios pendientes"
              value={String(dashboardStats.pendingServices.length)}
              meta="Sin autolecturas en el período"
              icon={AlertTriangle}
            />
            <KpiCard
              title="Registros del período"
              value={String(dashboardStats.periodReadingsCount)}
              meta="Autolecturas contabilizadas"
              icon={CalendarCheck}
            />
          </div>

          {/* Gráficos / Distribución */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReadingsEvolutionChart points={dashboardStats.evolutionPoints} />
            <MunicipalityDistributionCard items={dashboardStats.municipalitySummary} />
          </div>

          {/* Variación de lecturas acumuladas (solo si existen lecturas previas) + Servicios pendientes */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Variación acumulada entre lecturas del período
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Calculada únicamente cuando existen lecturas consecutivas previas (diferencia de
                contadores, sin facturación eléctrica)
              </p>

              {dashboardStats.serviceVariations.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                  No hay suficientes lecturas consecutivas en el período seleccionado para calcular
                  variaciones entre contadores.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        <th className="py-2 pr-2">Servicio</th>
                        <th className="px-2 py-2 text-right">Δ Pico</th>
                        <th className="px-2 py-2 text-right">Δ Día</th>
                        <th className="px-2 py-2 text-right">Δ Madrug.</th>
                        <th className="py-2 pl-2 text-right">Δ Activa total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboardStats.serviceVariations.map((item) => (
                        <tr key={item.service.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-2">
                            <p className="font-medium text-slate-900">
                              {item.service.nombreServicio}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              Folio {item.service.folio}
                            </p>
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            +{formatNumber(item.deltaPico)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            +{formatNumber(item.deltaDia)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            +{formatNumber(item.deltaMadrugada)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            +{formatNumber(item.deltaActivaTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Servicios pendientes de lectura en el período
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Servicios activos de Generales que aún no reportan autolectura en el rango elegido
              </p>

              {dashboardStats.totalServices === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                  No hay servicios eléctricos registrados en Generales todavía.
                </p>
              ) : dashboardStats.pendingServices.length === 0 ? (
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Todos los servicios filtrados cuentan con al menos una lectura en este período.
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {dashboardStats.pendingServices.map((s) => (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{s.nombreServicio}</p>
                        <p className="text-[11px] text-slate-500">
                          {s.municipio} · Ruta <span className="font-mono">{s.ruta}</span> · Folio{' '}
                          <span className="font-mono">{s.folio}</span>
                          {s.numeroMetroActivo ? (
                            <>
                              {' '}· Metro <span className="font-mono">{s.numeroMetroActivo}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState({
                            open: true,
                            mode: 'create',
                            defaultServicioId: s.id,
                            record: null,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A5F] hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Registrar lectura
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==========================================================
          2. AUTOLECTURAS (CRUD + BÚSQUEDA + FILTROS)
         ========================================================== */}
      {currentSub === 'autolecturas' && (
        <DataTable<ReadingTableRow>
          columns={autolecturaColumns}
          rows={autolecturaRows}
          rowKey={(r) => r.id}
          sortable
          pageSize={10}
          searchPlaceholder="Buscar por servicio, folio, metro u observaciones..."
          primaryActionLabel="Nueva autolectura"
          hasExternalFilterActive={hasAutoExternalFilters}
          onResetExternalFilters={resetAutoExternalFilters}
          onPrimaryAction={() =>
            setFormState({ open: true, mode: 'create', record: null })
          }
          onExportAction={() => {
            downloadExcelCsv(
              'eaaam_autolecturas.csv',
              autolecturaColumns.map((c) => c.label),
              autolecturaRows.map((r) => autolecturaColumns.map((c) => String(r[c.key] ?? '')))
            );
            onNotify(
              'Autolecturas exportadas',
              `Se descargaron ${autolecturaRows.length} registros en formato compatible con Excel.`,
              'success'
            );
          }}
          onViewRow={(row) => {
            const comp = computedById.get(row.id);
            if (comp) setDetailReading(comp);
          }}
          onEditRow={(row) => {
            const found = electricidadReadings.find((r) => r.id === row.id);
            if (found) setFormState({ open: true, mode: 'edit', record: found });
          }}
          onDeleteRow={(row) => {
            const found = electricidadReadings.find((r) => r.id === row.id);
            if (found) setDeleteTarget(found);
          }}
          secondaryFilterSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Municipio"
                value={autoMunicipio}
                onChange={(e) => setAutoMunicipio(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los municipios</option>
                {uniqueMunicipalities.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Ruta"
                value={autoRuta}
                onChange={(e) => setAutoRuta(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todas las rutas</option>
                {uniqueRoutes.map((r) => (
                  <option key={r} value={r}>
                    Ruta {r}
                  </option>
                ))}
              </select>

              <select
                aria-label="Año"
                value={autoYear}
                onChange={(e) => setAutoYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Mes"
                value={autoMonth}
                onChange={(e) => setAutoMonth(e.target.value)}
                disabled={autoYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          }
          renderCell={(colKey, value) => {
            if (
              colKey === 'lecturaPico' ||
              colKey === 'lecturaDia' ||
              colKey === 'lecturaMadrugada' ||
              colKey === 'lecturaReactivo'
            ) {
              return formatNumber(Number(value ?? 0));
            }
            if (colKey === 'observaciones') {
              const str = String(value ?? '—');
              return (
                <span className="block max-w-[220px] truncate" title={str}>
                  {str}
                </span>
              );
            }
            return value ?? '—';
          }}
        />
      )}

      {/* ==========================================================
          3. HISTORIAL DE LECTURAS Y COMPARACIÓN
         ========================================================== */}
      {currentSub === 'historial_lecturas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Servicio para historial"
                value={selectedHistServiceId}
                onChange={(e) => {
                  setHistServiceId(e.target.value);
                  setCompareBaseId('');
                  setCompareTargetId('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los servicios</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombreServicio} · Folio {s.folio}
                  </option>
                ))}
              </select>

              <select
                aria-label="Año historial"
                value={histYear}
                onChange={(e) => setHistYear(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Mes historial"
                value={histMonth}
                onChange={(e) => setHistMonth(e.target.value)}
                disabled={histYear === 'all'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Todos los meses</option>
                {MONTHS_ES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <span className="font-mono text-xs tabular-nums text-slate-500">
              {historyRows.length} registros históricos
            </span>
          </div>

          {/* Comparador directo entre dos lecturas del mismo servicio */}
          {selectedHistServiceId !== 'todos' && comparisonResult && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                  <ArrowRightLeft className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                  Comparación directa entre dos lecturas del servicio
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    aria-label="Lectura base"
                    value={comparisonResult.base.id}
                    onChange={(e) => setCompareBaseId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  >
                    {serviceReadingsForCompare.map((r) => (
                      <option key={r.id} value={r.id}>
                        Base: {r.fecha}
                      </option>
                    ))}
                  </select>
                  <span className="text-slate-400">vs.</span>
                  <select
                    aria-label="Lectura comparada"
                    value={comparisonResult.target.id}
                    onChange={(e) => setCompareTargetId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  >
                    {serviceReadingsForCompare.map((r) => (
                      <option key={r.id} value={r.id}>
                        Comparar: {r.fecha}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Variación Pico</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatDeltaBadge(comparisonResult.diff.diffPico)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Variación Día</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatDeltaBadge(comparisonResult.diff.diffDia)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Variación Madrugada</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatDeltaBadge(comparisonResult.diff.diffMadrugada)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Variación Reactivo</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {formatDeltaBadge(comparisonResult.diff.diffReactivo)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] text-slate-500">Diferencia activa total</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700">
                    {comparisonResult.diff.diffActivaTotal !== null
                      ? formatDeltaBadge(comparisonResult.diff.diffActivaTotal)
                      : 'No lineal'}
                  </p>
                </div>
              </div>

              <p className="mt-2.5 text-[11px] text-slate-500">
                Nota: Los valores expresan la diferencia matemática entre lecturas acumuladas del
                medidor, sin aplicar multiplicadores ni fórmulas de facturación.
              </p>
            </div>
          )}

          {/* Tabla cronológica de historial */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Servicio</th>
                    <th className="px-4 py-3">Municipio</th>
                    <th className="px-4 py-3">Ruta</th>
                    <th className="px-4 py-3">Folio</th>
                    <th className="px-4 py-3 text-right">Lectura Pico</th>
                    <th className="px-4 py-3 text-right">Lectura Día</th>
                    <th className="px-4 py-3 text-right">Lectura Madrugada</th>
                    <th className="px-4 py-3 text-right">Lectura Reactivo</th>
                    <th className="px-4 py-3">Observaciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                        No hay lecturas históricas registradas para la selección actual.
                      </td>
                    </tr>
                  ) : (
                    historyRows.map((row) => {
                      const s = serviceById.get(row.servicioId);
                      return (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.fecha}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {s?.nombreServicio ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{s?.municipio ?? '—'}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">{s?.ruta ?? '—'}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">{s?.folio ?? '—'}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaPico)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {formatDeltaBadge(row.variation.deltaPico)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaDia)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {formatDeltaBadge(row.variation.deltaDia)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaMadrugada)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {formatDeltaBadge(row.variation.deltaMadrugada)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaReactivo)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {formatDeltaBadge(row.variation.deltaReactivo)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {row.observaciones || '—'}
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

      {/* ==========================================================
          4. CONSULTAS Y REPORTES
         ========================================================== */}
      {currentSub === 'reportes_electricos' && (
        <div className="space-y-4">
          {/* Selector de tipo de reporte + controles */}
          <div className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'municipio_ruta', label: 'Por municipio y ruta' },
                    { id: 'historial_servicio', label: 'Historial de servicio' },
                    { id: 'comparativo_periodos', label: 'Comparar períodos' },
                    { id: 'sin_lecturas', label: 'Servicios sin lecturas' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setReportType(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      reportType === item.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportActiveReport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  Exportar a Excel
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Imprimir reporte
                </button>
              </div>
            </div>

            {/* Filtros específicos del reporte */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
              <select
                aria-label="Municipio reporte"
                value={repMunicipio}
                onChange={(e) => setRepMunicipio(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los municipios</option>
                {uniqueMunicipalities.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Ruta reporte"
                value={repRuta}
                onChange={(e) => setRepRuta(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todas las rutas</option>
                {uniqueRoutes.map((r) => (
                  <option key={r} value={r}>
                    Ruta {r}
                  </option>
                ))}
              </select>

              {(reportType === 'municipio_ruta' || reportType === 'sin_lecturas') && (
                <>
                  <select
                    aria-label="Año reporte"
                    value={repYear}
                    onChange={(e) => setRepYear(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                  >
                    <option value="all">Todos los años</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        Año {y}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Mes reporte"
                    value={repMonth}
                    onChange={(e) => setRepMonth(e.target.value)}
                    disabled={repYear === 'all'}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50"
                  >
                    <option value="all">Todos los meses</option>
                    {MONTHS_ES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {reportType === 'historial_servicio' && (
                <select
                  aria-label="Servicio para reporte"
                  value={selectedRepServiceId}
                  onChange={(e) => setRepServiceId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  {services.length === 0 ? (
                    <option value="">Sin servicios registrados</option>
                  ) : (
                    services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombreServicio} · Folio {s.folio}
                      </option>
                    ))
                  )}
                </select>
              )}

              {reportType === 'comparativo_periodos' && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="text-slate-600">Período A:</label>
                  <input
                    type="month"
                    value={repPeriodA}
                    onChange={(e) => setRepPeriodA(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                  <label className="text-slate-600">Período B:</label>
                  <input
                    type="month"
                    value={repPeriodB}
                    onChange={(e) => setRepPeriodB(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Área imprimible del reporte */}
          <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM) · Electricidad
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                    {reportType === 'municipio_ruta' && 'Reporte de autolecturas por municipio y ruta'}
                    {reportType === 'historial_servicio' &&
                      `Historial de lecturas · ${serviceById.get(selectedRepServiceId)?.nombreServicio ?? 'Sin servicio seleccionado'}`}
                    {reportType === 'comparativo_periodos' &&
                      `Comparativo de lecturas entre ${repPeriodA} y ${repPeriodB}`}
                    {reportType === 'sin_lecturas' &&
                      'Servicios eléctricos sin autolecturas registradas'}
                  </h2>
                </div>
                <div className="text-right font-mono text-xs text-slate-600">
                  <p>Fecha emisión: {new Date().toISOString().slice(0, 10)}</p>
                  <p className="text-[11px]">
                    Municipio: {repMunicipio === 'todos' ? 'Todos' : repMunicipio} · Ruta:{' '}
                    {repRuta === 'todos' ? 'Todas' : repRuta}
                  </p>
                </div>
              </div>
            </div>

            {reportType === 'municipio_ruta' && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3">Municipio</th>
                      <th className="px-4 py-3">Ruta</th>
                      <th className="px-4 py-3">Folio</th>
                      <th className="px-4 py-3">Servicio</th>
                      <th className="px-4 py-3 text-right">Pico</th>
                      <th className="px-4 py-3 text-right">Día</th>
                      <th className="px-4 py-3 text-right">Madrugada</th>
                      <th className="px-4 py-3 text-right">Reactivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.periodReadings.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                          No existen autolecturas que coincidan con los filtros seleccionados.
                        </td>
                      </tr>
                    ) : (
                      reportData.periodReadings.map((r) => {
                        const s = serviceById.get(r.servicioId);
                        return (
                          <tr key={r.id}>
                            <td className="px-4 py-2.5 font-mono tabular-nums">{r.fecha}</td>
                            <td className="px-4 py-2.5">{s?.municipio ?? '—'}</td>
                            <td className="px-4 py-2.5 font-mono">{s?.ruta ?? '—'}</td>
                            <td className="px-4 py-2.5 font-mono">{s?.folio ?? '—'}</td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {s?.nombreServicio ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.lecturaPico)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.lecturaDia)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.lecturaMadrugada)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumber(r.lecturaReactivo)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td colSpan={9} className="px-4 py-2.5 text-right font-mono tabular-nums">
                        Total de autolecturas en el reporte: {reportData.periodReadings.length}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {reportType === 'historial_servicio' && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3 text-right">Pico</th>
                      <th className="px-4 py-3 text-right">Día</th>
                      <th className="px-4 py-3 text-right">Madrugada</th>
                      <th className="px-4 py-3 text-right">Reactivo</th>
                      <th className="px-4 py-3 text-right">Δ Activa acum.</th>
                      <th className="px-4 py-3">Observaciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.serviceHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                          Este servicio aún no tiene autolecturas registradas.
                        </td>
                      </tr>
                    ) : (
                      reportData.serviceHistory.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-mono tabular-nums">{r.fecha}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(r.lecturaPico)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(r.lecturaDia)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(r.lecturaMadrugada)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(r.lecturaReactivo)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            {r.variation.deltaActivaTotal !== null
                              ? `+${formatNumber(r.variation.deltaActivaTotal)}`
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{r.observaciones || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === 'comparativo_periodos' && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="px-4 py-3">Servicio eléctrico</th>
                      <th className="px-4 py-3">Folio</th>
                      <th className="px-4 py-3">Última {repPeriodA}</th>
                      <th className="px-4 py-3">Última {repPeriodB}</th>
                      <th className="px-4 py-3 text-right">Δ Activa (B − A)</th>
                      <th className="px-4 py-3 text-right">Δ Reactivo (B − A)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.periodComparison.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                          No existen servicios eléctricos registrados para comparar períodos.
                        </td>
                      </tr>
                    ) : (
                      reportData.periodComparison.map((row) => (
                        <tr key={row.service.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {row.service.nombreServicio}
                          </td>
                          <td className="px-4 py-2.5 font-mono">{row.service.folio}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">
                            {row.lastA
                              ? `${row.lastA.fecha} · P:${formatNumber(row.lastA.lecturaPico)} / D:${formatNumber(row.lastA.lecturaDia)} / M:${formatNumber(row.lastA.lecturaMadrugada)}`
                              : 'Sin lectura'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">
                            {row.lastB
                              ? `${row.lastB.fecha} · P:${formatNumber(row.lastB.lecturaPico)} / D:${formatNumber(row.lastB.lecturaDia)} / M:${formatNumber(row.lastB.lecturaMadrugada)}`
                              : 'Sin lectura'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            {row.diff?.diffActivaTotal !== null && row.diff
                              ? formatDeltaBadge(row.diff.diffActivaTotal)
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {row.diff ? formatDeltaBadge(row.diff.diffReactivo) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === 'sin_lecturas' && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="px-4 py-3">Municipio</th>
                      <th className="px-4 py-3">Ruta</th>
                      <th className="px-4 py-3">Folio</th>
                      <th className="px-4 py-3">Servicio eléctrico</th>
                      <th className="px-4 py-3">Consumidor</th>
                      <th className="px-4 py-3">Tarifa</th>
                      <th className="px-4 py-3 text-right">Demanda (kW)</th>
                      <th className="px-4 py-3">Metro activo</th>
                      <th className="no-print px-4 py-3 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.filteredServices.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-10 text-center text-slate-500">
                          No existen servicios eléctricos registrados para los filtros seleccionados.
                        </td>
                      </tr>
                    ) : reportData.missingInPeriod.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-10 text-center text-emerald-700 font-medium">
                          Todos los servicios filtrados poseen lecturas registradas en el período.
                        </td>
                      </tr>
                    ) : (
                      reportData.missingInPeriod.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-2.5">{s.municipio}</td>
                          <td className="px-4 py-2.5 font-mono">{s.ruta}</td>
                          <td className="px-4 py-2.5 font-mono">{s.folio}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {s.nombreServicio}
                          </td>
                          <td className="px-4 py-2.5">{s.tipoConsumidor}</td>
                          <td className="px-4 py-2.5 font-mono">{s.tarifa}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatNumber(s.demandaContratada)}
                          </td>
                          <td className="px-4 py-2.5 font-mono">{s.numeroMetroActivo || '—'}</td>
                          <td className="no-print px-4 py-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setFormState({
                                  open: true,
                                  mode: 'create',
                                  defaultServicioId: s.id,
                                  record: null,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E3A5F] hover:bg-slate-50"
                            >
                              <ClipboardList className="h-3 w-3" aria-hidden="true" />
                              Capturar
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td colSpan={9} className="px-4 py-2.5 text-right font-mono tabular-nums">
                        Servicios sin lectura detectados: {reportData.missingInPeriod.length} de{' '}
                        {reportData.filteredServices.length}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modales */}
      <AutolecturaFormModal
        open={formState.open}
        mode={formState.mode}
        defaultServicioId={formState.defaultServicioId}
        initialRecord={formState.record}
        services={services}
        existingReadings={electricidadReadings}
        onClose={() => setFormState({ open: false, mode: 'create', record: null })}
        onSave={handleSaveReading}
      />

      <AutolecturaDetailModal
        open={detailReading !== null}
        reading={detailReading}
        service={detailReading ? serviceById.get(detailReading.servicioId) : undefined}
        onClose={() => setDetailReading(null)}
        onEdit={(reading) => {
          setDetailReading(null);
          const raw = electricidadReadings.find((r) => r.id === reading.id) ?? reading;
          setFormState({ open: true, mode: 'edit', record: raw });
        }}
        onGoToHistory={(servicioId) => {
          setDetailReading(null);
          setHistServiceId(servicioId);
          setHistYear('all');
          setHistMonth('all');
          onSelectSubmodule('historial_lecturas');
        }}
      />

      <Modal
        open={deleteTarget !== null}
        title="Confirmar eliminación de autolectura"
        subtitle="Esta acción elimina el registro en Firebase Firestore"
        onClose={() => setDeleteTarget(null)}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteReading}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar autolectura
            </button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-2 text-xs text-slate-600">
            <p className="leading-relaxed text-slate-700">
              ¿Deseas eliminar la autolectura del{' '}
              <strong className="font-mono text-slate-900">{deleteTarget.fecha}</strong>{' '}
              correspondiente a{' '}
              <strong className="text-slate-900">
                {serviceById.get(deleteTarget.servicioId)?.nombreServicio ?? 'Servicio eléctrico'}
              </strong>
              ?
            </p>
            <p className="text-[11px] text-slate-500">
              Las lecturas restantes se mantendrán intactas y sus variaciones consecutivas se
              recalcularán automáticamente.
            </p>
          </div>
        )}
      </Modal>

      <AutolecturasImportModal
        open={importModalOpen}
        services={services}
        existingReadings={electricidadReadings}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={handleImportReadingsBatch}
      />

      <Modal
        open={bulkDeleteOpen}
        title="Eliminación masiva de autolecturas"
        subtitle="Borra múltiples registros de electricidad en Firebase Firestore de una sola vez"
        onClose={() => {
          if (!bulkDeleting) setBulkDeleteOpen(false);
        }}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={
                bulkDeleting ||
                !bulkDeleteConfirmed ||
                (bulkDeleteScope !== 'all' && bulkDeleteTargetIds.length === 0)
              }
              onClick={() => void handleConfirmBulkDelete()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {bulkDeleting
                ? 'Eliminando de Firestore...'
                : `Eliminar ${bulkDeleteTargetIds.length} registros`}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs text-slate-700">
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-red-900">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              Acción permanente en Firebase Firestore
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-red-800">
              Esta operación elimina únicamente las autolecturas del módulo Electricidad. El
              catálogo de Servicios Eléctricos en Generales no se modifica.
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-slate-900">Selecciona qué registros deseas borrar:</p>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 hover:bg-slate-50">
              <input
                type="radio"
                name="bulk-delete-scope"
                checked={bulkDeleteScope === 'all'}
                disabled={bulkDeleting}
                onChange={() => setBulkDeleteScope('all')}
                className="mt-0.5 text-red-600 focus:ring-red-600"
              />
              <div>
                <p className="font-semibold text-slate-900">
                  Todas las autolecturas efectuadas ({electricidadReadings.length} registros)
                </p>
                <p className="text-[11px] text-slate-500">
                  Vacía por completo la colección de lecturas eléctricas para comenzar de cero.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 ${
                servicesWithReadingCounts.length === 0
                  ? 'cursor-not-allowed opacity-50'
                  : 'cursor-pointer hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="bulk-delete-scope"
                checked={bulkDeleteScope === 'service'}
                disabled={bulkDeleting || servicesWithReadingCounts.length === 0}
                onChange={() => setBulkDeleteScope('service')}
                className="mt-0.5 text-red-600 focus:ring-red-600"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    Solo las lecturas de un servicio eléctrico específico
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Útil si la importación o carga errónea ocurrió en un único servicio.
                  </p>
                </div>
                {bulkDeleteScope === 'service' && servicesWithReadingCounts.length > 0 && (
                  <select
                    aria-label="Servicio eléctrico a vaciar"
                    value={bulkDeleteServiceId}
                    disabled={bulkDeleting}
                    onChange={(e) => setBulkDeleteServiceId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    {servicesWithReadingCounts.map(({ service, count }) => (
                      <option key={service.id} value={service.id}>
                        {service.nombreServicio} · Folio {service.folio} ({count} lecturas)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </label>

            {hasAutoExternalFilters && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 hover:bg-slate-50">
                <input
                  type="radio"
                  name="bulk-delete-scope"
                  checked={bulkDeleteScope === 'filtered'}
                  disabled={bulkDeleting}
                  onChange={() => setBulkDeleteScope('filtered')}
                  className="mt-0.5 text-red-600 focus:ring-red-600"
                />
                <div>
                  <p className="font-semibold text-slate-900">
                    Solo los registros filtrados en Autolecturas ({autolecturaRows.length} registros)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Respeta el municipio, ruta, año y mes activos en la pestaña Autolecturas.
                  </p>
                </div>
              </label>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-800">
            <input
              type="checkbox"
              checked={bulkDeleteConfirmed}
              disabled={bulkDeleting}
              onChange={(e) => setBulkDeleteConfirmed(e.target.checked)}
              className="rounded border-slate-300 text-red-600 focus:ring-red-600"
            />
            <span>
              Confirmo que deseo eliminar permanentemente{' '}
              <strong className="font-mono text-red-700">{bulkDeleteTargetIds.length}</strong>{' '}
              registro{bulkDeleteTargetIds.length === 1 ? '' : 's'} de Firebase Firestore.
            </span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
