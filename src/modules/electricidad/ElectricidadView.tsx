import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  Info,
  Plus,
  Printer,
  Settings,
  Upload,
} from 'lucide-react';
import { ClosedPeriodBanner } from '../../components/ui/ClosedPeriodBanner';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { useAppData } from '../../context/AppDataContext';
import { getLockedPeriodForYearMonth } from '../../types/periodos';
import {
  buildFixedRangeReadings,
  buildMissingAutoMaintainedReadings,
  compareTwoReadings,
  computeAllReadingsWithVariations,
  computeServiceReadingChain,
} from '../../services/electricidadEngine';
import {
  deleteAutolecturaDb,
  deleteElectricidadPlanMensualDb,
  saveElectricidadPlanMensualBatchDb,
  upsertAutolecturaDb,
  upsertAutolecturasBatchDb,
} from '../../services/operativosRepository';
import {
  compareServiciosElectricos,
  updateServiciosElectricosMetroStatusBatchDb,
} from '../../services/generalesRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import { recordAuditSafely } from '../../services/auditRepository';
import { formatAuditTooltip, formatCompactAuditLabel } from '../../utils/auditFormat';
import { escapeCsvCell } from '../../utils/exportSanitize';
import type { TableColumn } from '../../types/domain';
import {
  getServicioEstadoMetro,
  getServicioEstadoMetroLabel,
  requiresManualAutolectura,
} from '../../types/generales';
import type {
  AutolecturaRecord,
  ComputedAutolectura,
  ElectricidadPlanMensualRecord,
  ElectricidadPlanServicioRecord,
} from '../../types/electricidad';
import type { SubmoduleId } from '../../types/navigation';
import { AutolecturaDetailModal } from './components/AutolecturaDetailModal';
import { AutolecturaFormModal, type AutolecturaSaveMeta } from './components/AutolecturaFormModal';
import { AutolecturasImportModal } from './components/AutolecturasImportModal';
import { BitacoraElectricaView } from './components/BitacoraElectricaView';
import { MetroConfigModal, type MetroConfigUpdateItem } from './components/MetroConfigModal';
import { PlanesElectricosView } from './components/PlanesElectricosView';
import { ElectricidadDashboardCharts } from './components/ElectricidadDashboardCharts';
import { formatNumber } from '../../utils/numberFormat';

type ElectricidadSubId =
  | 'dashboard_electrico'
  | 'autolecturas'
  | 'bitacora_electrica'
  | 'planes_electricos'
  | 'historial_lecturas'
  | 'reportes_electricos';

const VALID_SUBMODULES: ElectricidadSubId[] = [
  'dashboard_electrico',
  'autolecturas',
  'bitacora_electrica',
  'planes_electricos',
  'historial_lecturas',
  'reportes_electricos',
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
  currentUserLabel?: string;
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onGoToMasterCatalog: () => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

function downloadExcelCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n')}`;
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
  currentUserLabel = 'Usuario EAAAM',
  onSelectSubmodule,
  onGoToMasterCatalog,
  onNotify,
}: ElectricidadViewProps) {
  const {
    catalogs,
    setCatalogs,
    electricidadReadings,
    setElectricidadReadings,
    electricidadPlanes,
    setElectricidadPlanes,
    periodosCerrados,
  } = useAppData();

  const currentSub: ElectricidadSubId =
    activeSubmodule && VALID_SUBMODULES.includes(activeSubmodule as ElectricidadSubId)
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

  const uniqueRoutes = useMemo(
    () => Array.from(new Set(services.map((s) => s.ruta))).sort(),
    [services]
  );

  const currentYearStr = String(new Date().getFullYear());
  const currentMonthStr = String(new Date().getMonth() + 1).padStart(2, '0');

  const availableYears = useMemo(() => {
    const years = new Set<string>([currentYearStr]);
    electricidadReadings.forEach((r) => {
      if (/^\d{4}/.test(r.fecha)) years.add(r.fecha.slice(0, 4));
    });
    return Array.from(years).sort().reverse();
  }, [currentYearStr, electricidadReadings]);

  const computedById = useMemo(
    () => computeAllReadingsWithVariations(services, electricidadReadings),
    [services, electricidadReadings]
  );

  // ==========================================================
  // FILTROS DASHBOARD ELÉCTRICO
  // ==========================================================
  const [dashServiceId, setDashServiceId] = useState('todos');
  const [dashYear, setDashYear] = useState(() => String(new Date().getFullYear()));
  const [dashMonth, setDashMonth] = useState(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );

  // ==========================================================
  // ESTADO SECCIÓN AUTOLECTURAS
  // ==========================================================
  const [autoServiceId, setAutoServiceId] = useState('todos');
  const [autoRuta, setAutoRuta] = useState('todos');
  const [autoYear, setAutoYear] = useState(() => String(new Date().getFullYear()));
  const [autoMonth, setAutoMonth] = useState(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );

  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    defaultServicioId?: string;
    record: AutolecturaRecord | null;
  }>({ open: false, mode: 'create', record: null });

  const [detailReading, setDetailReading] = useState<ComputedAutolectura | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutolecturaRecord | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [meterConfigOpen, setMeterConfigOpen] = useState(false);

  // ==========================================================
  // ESTADO SECCIÓN HISTORIAL Y COMPARACIÓN
  // ==========================================================
  const [histServiceId, setHistServiceId] = useState<string>(() => services[0]?.id ?? 'todos');
  const [histYear, setHistYear] = useState<string>(() => String(new Date().getFullYear()));
  const [histMonth, setHistMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');

  // ==========================================================
  // ESTADO SECCIÓN CONSULTAS Y REPORTES
  // ==========================================================
  const [reportType, setReportType] = useState<
    'municipio_ruta' | 'historial_servicio' | 'comparativo_periodos' | 'sin_lecturas'
  >('municipio_ruta');
  const [repRuta, setRepRuta] = useState('todos');
  const [repServiceId, setRepServiceId] = useState<string>(() => services[0]?.id ?? '');
  const [repYear, setRepYear] = useState(() => String(new Date().getFullYear()));
  const [repMonth, setRepMonth] = useState(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [repPeriodA, setRepPeriodA] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 7);
  });
  const [repPeriodB, setRepPeriodB] = useState(() => new Date().toISOString().slice(0, 7));

  const selectedRepServiceId = serviceById.has(repServiceId)
    ? repServiceId
    : (services[0]?.id ?? '');

  const lockedActivePeriod = useMemo(() => {
    const check = (yr: string, mo: string) =>
      yr !== 'all' && mo !== 'all'
        ? getLockedPeriodForYearMonth(periodosCerrados, 'electricidad', Number(yr), Number(mo))
        : null;
    if (currentSub === 'dashboard_electrico') return check(dashYear, dashMonth);
    if (currentSub === 'autolecturas') return check(autoYear, autoMonth);
    if (currentSub === 'historial_lecturas') return check(histYear, histMonth);
    if (currentSub === 'reportes_electricos') return check(repYear, repMonth);
    return null;
  }, [
    periodosCerrados,
    currentSub,
    dashYear,
    dashMonth,
    autoYear,
    autoMonth,
    histYear,
    histMonth,
    repYear,
    repMonth,
  ]);

  const autoMaintainedSyncKeyRef = useRef<string>('');
  const autoMaintainedSyncBusyRef = useRef(false);

  // Sincronización automática diaria para servicios 'defectuoso' y 'sin_servicio'
  useEffect(() => {
    if (readOnly || services.length === 0) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const missing = buildMissingAutoMaintainedReadings({
      services,
      existingReadings: electricidadReadings,
      targetEndDate: todayIso,
      actorName: 'Sistema EAAAM (Automático)',
    });
    if (missing.length === 0) return;

    const syncKey = missing.map((m) => m.id).join('|');
    if (autoMaintainedSyncBusyRef.current || autoMaintainedSyncKeyRef.current === syncKey) {
      return;
    }

    autoMaintainedSyncKeyRef.current = syncKey;
    autoMaintainedSyncBusyRef.current = true;

    void upsertAutolecturasBatchDb(missing, 'Sistema EAAAM (Automático)')
      .then(() => {
        setElectricidadReadings((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          missing.forEach((rec) => {
            if (!byId.has(rec.id)) {
              byId.set(rec.id, rec);
            }
          });
          return Array.from(byId.values());
        });
      })
      .catch((err) => {
        console.error('Error generando lecturas automáticas diarias:', err);
        autoMaintainedSyncKeyRef.current = '';
      })
      .finally(() => {
        autoMaintainedSyncBusyRef.current = false;
      });
  }, [readOnly, services, electricidadReadings, setElectricidadReadings]);

  // ==========================================================
  // CÁLCULOS DASHBOARD ELÉCTRICO
  // ==========================================================
  const dashboardStats = useMemo(() => {
    const filteredServices = services.filter((s) => {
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

    const activeMeterServices = filteredServices.filter((s) => requiresManualAutolectura(s));
    const servicesWithReadingsSet = new Set(periodReadings.map((r) => r.servicioId));
    const pendingServices = activeMeterServices.filter((s) => !servicesWithReadingsSet.has(s.id));

    return {
      totalServices: activeMeterServices.length,
      pendingServices,
    };
  }, [services, electricidadReadings, dashServiceId, dashYear, dashMonth]);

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
    { key: 'auditSummary', label: 'Auditoría', sortable: false },
  ];

  const meterStatusSummary = useMemo(() => {
    let defectuoso = 0;
    let sinServicio = 0;
    let noMetrado = 0;
    services.forEach((s) => {
      const estado = getServicioEstadoMetro(s);
      if (estado === 'defectuoso') defectuoso += 1;
      else if (estado === 'sin_servicio') sinServicio += 1;
      else if (estado === 'no_metrado') noMetrado += 1;
    });
    return {
      defectuoso,
      sinServicio,
      noMetrado,
      nonOperative: defectuoso + sinServicio + noMetrado,
    };
  }, [services]);

  const serviceLatestReadingAlerts = useMemo(() => {
    const latestByService = new Map<string, string>();
    electricidadReadings.forEach((r) => {
      const prev = latestByService.get(r.servicioId);
      if (!prev || r.fecha > prev) {
        latestByService.set(r.servicioId, r.fecha);
      }
    });
    return services
      .filter((service) => requiresManualAutolectura(service))
      .map((service) => ({
        service,
        lastFecha: latestByService.get(service.id) ?? null,
      }));
  }, [services, electricidadReadings]);

  const autolecturaRows: ReadingTableRow[] = useMemo(() => {
    return electricidadReadings
      .filter((r) => {
        const s = serviceById.get(r.servicioId);
        if (!s) return false;
        if (autoServiceId !== 'todos' && r.servicioId !== autoServiceId) return false;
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
          autoGenerada: r.autoGenerada ? 'si' : '',
          estadoMetroOrigen: r.estadoMetroOrigen ?? '',
          cambioMetro: r.cambioMetro ? 'si' : '',
          numeroMetro: r.numeroMetro ?? '',
          auditSummary: formatCompactAuditLabel(r),
          auditTooltip: formatAuditTooltip(r),
        };
      });
  }, [
    electricidadReadings,
    serviceById,
    autoServiceId,
    autoRuta,
    autoYear,
    autoMonth,
  ]);

  const hasAutoExternalFilters =
    autoServiceId !== 'todos' ||
    autoRuta !== 'todos' ||
    autoYear !== currentYearStr ||
    autoMonth !== currentMonthStr;

  const resetAutoExternalFilters = () => {
    setAutoServiceId('todos');
    setAutoRuta('todos');
    setAutoYear(currentYearStr);
    setAutoMonth(currentMonthStr);
  };

  const handleSaveReading = async (record: AutolecturaRecord, meta?: AutolecturaSaveMeta) => {
    const isEdit = formState.mode === 'edit';
    const nowIso = new Date().toISOString();
    const actor = currentUserLabel?.trim() || 'Usuario EAAAM';
    const stampedRecord: AutolecturaRecord = {
      ...record,
      createdAt: record.createdAt || nowIso,
      createdBy: record.createdBy || actor,
      updatedAt: nowIso,
      updatedBy: actor,
    };
    try {
      await upsertAutolecturaDb(stampedRecord, actor);
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la autolectura.'),
        'error'
      );
      return;
    }

    const targetSvc = serviceById.get(stampedRecord.servicioId);
    if (targetSvc && (meta?.clearAjustePendiente || meta?.updateNumeroMetro !== undefined)) {
      const estadoActual = getServicioEstadoMetro(targetSvc);
      try {
        await updateServiciosElectricosMetroStatusBatchDb(
          [
            {
              id: targetSvc.id,
              estadoMetro: estadoActual,
              ...(meta?.clearAjustePendiente ? { permitirAjusteManualPendiente: false } : {}),
              ...(meta?.updateNumeroMetro !== undefined
                ? { numeroMetroActivo: meta.updateNumeroMetro }
                : {}),
            },
          ],
          actor
        );
        setCatalogs((prev) => ({
          ...prev,
          servicios_electricos: prev.servicios_electricos.map((s) =>
            s.id === targetSvc.id
              ? {
                  ...s,
                  ...(meta?.clearAjustePendiente ? { permitirAjusteManualPendiente: false } : {}),
                  ...(meta?.updateNumeroMetro !== undefined
                    ? { numeroMetroActivo: meta.updateNumeroMetro }
                    : {}),
                  updatedAt: nowIso,
                  updatedBy: actor,
                }
              : s
          ),
        }));
      } catch (err) {
        console.error('No se pudo actualizar estado/metro del servicio tras la lectura:', err);
      }
    }

    const svcName = targetSvc?.nombreServicio ?? stampedRecord.servicioId;
    recordAuditSafely({
      action: isEdit ? 'EDITAR' : 'CREAR',
      module: 'electricidad',
      entity: 'Autolectura eléctrica',
      recordId: stampedRecord.id,
      summary: `${svcName} · ${stampedRecord.fecha}${stampedRecord.cambioMetro ? ' [Cambio de metro]' : ''} (Pico ${stampedRecord.lecturaPico} / Día ${stampedRecord.lecturaDia})`,
      actorName: actor,
      metadata: {
        fecha: stampedRecord.fecha,
        servicioId: stampedRecord.servicioId,
        pico: stampedRecord.lecturaPico,
        dia: stampedRecord.lecturaDia,
        madrugada: stampedRecord.lecturaMadrugada,
        reactivo: stampedRecord.lecturaReactivo,
        cambioMetro: Boolean(stampedRecord.cambioMetro),
        ...(stampedRecord.numeroMetro ? { numeroMetro: stampedRecord.numeroMetro } : {}),
      },
    });
    setElectricidadReadings((prev) =>
      isEdit ? prev.map((r) => (r.id === stampedRecord.id ? stampedRecord : r)) : [...prev, stampedRecord]
    );
    setFormState({ open: false, mode: 'create', record: null });
    onNotify(
      isEdit ? 'Autolectura actualizada' : 'Autolectura registrada',
      stampedRecord.cambioMetro
        ? `Lectura inicial del nuevo metro (${stampedRecord.fecha}) guardada en Firebase Firestore.`
        : `Lectura del ${stampedRecord.fecha} guardada en Firebase Firestore.`,
      'success'
    );
  };

  const handleConfirmDeleteReading = async () => {
    if (!deleteTarget) return;
    const targetToDelete = deleteTarget;
    try {
      await deleteAutolecturaDb(targetToDelete.id);
    } catch (err) {
      onNotify(
        'No se pudo eliminar en Firebase',
        formatReadableFirebaseError(err, 'Error al eliminar la autolectura.'),
        'error'
      );
      return;
    }
    const svcName = serviceById.get(targetToDelete.servicioId)?.nombreServicio ?? targetToDelete.servicioId;
    recordAuditSafely({
      action: 'ELIMINAR',
      module: 'electricidad',
      entity: 'Autolectura eléctrica',
      recordId: targetToDelete.id,
      summary: `Eliminada lectura ${svcName} del ${targetToDelete.fecha}`,
      actorName: currentUserLabel,
      sensitive: true,
      metadata: {
        fecha: targetToDelete.fecha,
        servicioId: targetToDelete.servicioId,
      },
    });
    setElectricidadReadings((prev) => prev.filter((r) => r.id !== targetToDelete.id));
    setDeleteTarget(null);
    onNotify(
      'Autolectura eliminada',
      'El historial y las variaciones consecutivas se han recalculado.',
      'info'
    );
  };

  const handleImportReadingsBatch = async (
    recordsToSave: AutolecturaRecord[],
    summary: { created: number; updated: number; serviceName: string; servicioId: string }
  ) => {
    const nowIso = new Date().toISOString();
    const actor = currentUserLabel?.trim() || 'Usuario EAAAM';
    const stampedRecords = recordsToSave.map((rec) => ({
      ...rec,
      createdAt: rec.createdAt || nowIso,
      createdBy: rec.createdBy || actor,
      updatedAt: nowIso,
      updatedBy: actor,
    }));
    try {
      await upsertAutolecturasBatchDb(stampedRecords, actor);
    } catch (err) {
      onNotify(
        'Error al importar en Firebase',
        formatReadableFirebaseError(err, 'No se pudieron guardar las autolecturas importadas.'),
        'error'
      );
      return;
    }

    recordAuditSafely({
      action: 'IMPORTAR',
      module: 'electricidad',
      entity: 'Autolecturas eléctricas',
      recordId: summary.servicioId,
      summary: `Importadas ${stampedRecords.length} lecturas de ${summary.serviceName} (${summary.created} nuevas, ${summary.updated} actualizadas)`,
      actorName: actor,
      metadata: {
        servicioId: summary.servicioId,
        count: stampedRecords.length,
        created: summary.created,
        updated: summary.updated,
      },
    });

    setElectricidadReadings((prev) => {
      const byId = new Map(prev.map((r) => [r.id, r]));
      stampedRecords.forEach((rec) => {
        byId.set(rec.id, rec);
      });
      return Array.from(byId.values());
    });
    setImportModalOpen(false);
    setAutoServiceId(summary.servicioId);
    setAutoRuta('todos');
    const currentPrefix = `${currentYearStr}-${currentMonthStr}`;
    const hasCurrentMonthImport = stampedRecords.some((r) => r.fecha.startsWith(currentPrefix));
    if (hasCurrentMonthImport || stampedRecords.length === 0) {
      setAutoYear(currentYearStr);
      setAutoMonth(currentMonthStr);
    } else {
      const latestImportedFecha = stampedRecords
        .map((r) => r.fecha)
        .filter((f) => /^\d{4}-\d{2}/.test(f))
        .sort()
        .pop();
      setAutoYear(latestImportedFecha ? latestImportedFecha.slice(0, 4) : currentYearStr);
      setAutoMonth(latestImportedFecha ? latestImportedFecha.slice(5, 7) : currentMonthStr);
    }
    onSelectSubmodule('autolecturas');
    onNotify(
      'Importación eléctrica completada',
      `${summary.serviceName}: ${summary.created} nuevas y ${summary.updated} actualizadas en Firebase Firestore.`,
      'success'
    );
  };

  const handleSaveMetroConfig = async (
    updates: MetroConfigUpdateItem[]
  ): Promise<boolean> => {
    const actor = currentUserLabel?.trim() || 'Usuario EAAAM';
    try {
      await updateServiciosElectricosMetroStatusBatchDb(
        updates.map((u) => ({
          id: u.id,
          estadoMetro: u.estadoMetro,
          permitirAjusteManualPendiente: u.permitirAjusteManualPendiente,
          ...(u.numeroMetroActivo !== undefined
            ? { numeroMetroActivo: u.numeroMetroActivo }
            : {}),
        })),
        actor
      );
    } catch (err) {
      onNotify(
        'Error al actualizar metros en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar la configuración de metros.'),
        'error'
      );
      return false;
    }

    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const nowIso = new Date().toISOString();
    const updatedServices = services.map((s) => {
      const upd = updateMap.get(s.id);
      if (!upd) return s;
      return {
        ...s,
        estadoMetro: upd.estadoMetro,
        metroRoto: upd.estadoMetro === 'defectuoso',
        permitirAjusteManualPendiente: upd.permitirAjusteManualPendiente,
        ...(upd.numeroMetroActivo !== undefined
          ? { numeroMetroActivo: upd.numeroMetroActivo }
          : {}),
        updatedAt: nowIso,
        updatedBy: actor,
      };
    });

    setCatalogs((prev) => ({
      ...prev,
      servicios_electricos: prev.servicios_electricos.map((s) => {
        const upd = updateMap.get(s.id);
        if (!upd) return s;
        return {
          ...s,
          estadoMetro: upd.estadoMetro,
          metroRoto: upd.estadoMetro === 'defectuoso',
          permitirAjusteManualPendiente: upd.permitirAjusteManualPendiente,
          ...(upd.numeroMetroActivo !== undefined
            ? { numeroMetroActivo: upd.numeroMetroActivo }
            : {}),
          updatedAt: nowIso,
          updatedBy: actor,
        };
      }),
    }));

    // 1. Generar lecturas fijas por rango si el usuario definió alguna para defectuoso o sin_servicio
    const fixedRangeReadings: AutolecturaRecord[] = [];
    updates.forEach((upd) => {
      if (
        upd.fixedRange &&
        (upd.estadoMetro === 'defectuoso' || upd.estadoMetro === 'sin_servicio')
      ) {
        const svc = updatedServices.find((s) => s.id === upd.id);
        fixedRangeReadings.push(
          ...buildFixedRangeReadings({
            servicioId: upd.id,
            estadoMetro: upd.estadoMetro,
            startDate: upd.fixedRange.startDate,
            endDate: upd.fixedRange.endDate,
            lecturaPico: upd.fixedRange.lecturaPico,
            lecturaDia: upd.fixedRange.lecturaDia,
            lecturaMadrugada: upd.fixedRange.lecturaMadrugada,
            lecturaReactivo: upd.fixedRange.lecturaReactivo,
            numeroMetroActivo: svc?.numeroMetroActivo,
            actorName: actor,
          })
        );
      }
    });

    const fixedById = new Map(fixedRangeReadings.map((r) => [r.id, r]));
    const readingsAfterFixed = [
      ...electricidadReadings.filter((r) => !fixedById.has(r.id)),
      ...fixedRangeReadings,
    ];

    // 2. Generar inmediatamente las lecturas diarias faltantes hasta hoy para servicios en defectuoso o sin_servicio
    const todayIso = new Date().toISOString().slice(0, 10);
    const affectedAutoServices = updatedServices.filter((s) => updateMap.has(s.id));
    const generatedAutoReadings = buildMissingAutoMaintainedReadings({
      services: affectedAutoServices,
      existingReadings: readingsAfterFixed,
      targetEndDate: todayIso,
      actorName: 'Sistema EAAAM (Automático)',
    });

    const allBatchReadings = [...fixedRangeReadings, ...generatedAutoReadings];
    if (allBatchReadings.length > 0) {
      try {
        await upsertAutolecturasBatchDb(allBatchReadings, actor);
        setElectricidadReadings((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          fixedRangeReadings.forEach((rec) => {
            byId.set(rec.id, rec);
          });
          generatedAutoReadings.forEach((rec) => {
            if (!byId.has(rec.id)) byId.set(rec.id, rec);
          });
          return Array.from(byId.values());
        });
      } catch (err) {
        onNotify(
          'Error al guardar lecturas automáticas en Firebase',
          formatReadableFirebaseError(err, 'Se guardó el estado del metro, pero no las lecturas del rango.'),
          'error'
        );
        return false;
      }
    }

    const changedNames = updates
      .map((u) => {
        const name = serviceById.get(u.id)?.nombreServicio ?? u.id;
        const label = getServicioEstadoMetroLabel(u.estadoMetro);
        return u.replacedMeter ? `${name}: ${label} (Metro nuevo)` : `${name}: ${label}`;
      })
      .slice(0, 5)
      .join(', ');

    recordAuditSafely({
      action: 'EDITAR',
      module: 'electricidad',
      entity: 'Configuración de metros eléctricos',
      recordId: updates[0]?.id ?? 'metro_config',
      summary: `Actualizado estado de metro en ${updates.length} servicio(s) (${changedNames})`,
      actorName: actor,
      metadata: {
        updatedCount: updates.length,
        fixedRangeReadingsCount: fixedRangeReadings.length,
        generatedAutoReadingsCount: generatedAutoReadings.length,
        updates,
      },
    });

    const totalGenerated = allBatchReadings.length;
    if (fixedRangeReadings.length > 0) {
      const fixedYears = Array.from(
        new Set(fixedRangeReadings.map((r) => r.fecha.slice(0, 4)))
      ).sort();
      if (fixedYears.length === 1) {
        setAutoYear(fixedYears[0]);
      } else {
        setAutoYear('all');
      }
      setAutoMonth('all');
      const fixedServices = Array.from(new Set(fixedRangeReadings.map((r) => r.servicioId)));
      if (fixedServices.length === 1 && autoServiceId !== 'todos' && autoServiceId !== fixedServices[0]) {
        setAutoServiceId(fixedServices[0]);
      }
    }

    const autoSuffix =
      totalGenerated > 0
        ? ` Se registraron automáticamente ${totalGenerated} lectura${totalGenerated === 1 ? '' : 's'} diaria${totalGenerated === 1 ? '' : 's'}.`
        : '';

    onNotify(
      'Configuración de metros guardada',
      `Se actualizó la configuración de ${updates.length} servicio${updates.length === 1 ? '' : 's'} en Firebase Firestore.${autoSuffix}`,
      'success'
    );
    return true;
  };


  const handleSaveElectricidadPlan = async (params: {
    monthlyPlan: ElectricidadPlanMensualRecord;
    serviceAllocations: ElectricidadPlanServicioRecord[];
  }): Promise<boolean> => {
    try {
      const saved = await saveElectricidadPlanMensualBatchDb(params);
      recordAuditSafely({
        action: 'EDITAR',
        module: 'electricidad',
        entity: 'Plan mensual eléctrico',
        recordId: saved.monthlyPlan.id,
        summary: `Plan ${String(saved.monthlyPlan.month).padStart(2, '0')}/${saved.monthlyPlan.year} (${saved.monthlyPlan.planMensualAsignado} kWh)`,
        actorName: currentUserLabel,
        metadata: {
          year: saved.monthlyPlan.year,
          month: saved.monthlyPlan.month,
          planMensualAsignado: saved.monthlyPlan.planMensualAsignado,
          serviciosCount: saved.serviceAllocations.length,
        },
      });
      setElectricidadPlanes((prev) => {
        const monthlyPlans = [
          ...prev.monthlyPlans.filter((p) => p.id !== saved.monthlyPlan.id),
          saved.monthlyPlan,
        ].sort((a, b) => b.year - a.year || b.month - a.month);

        const servicePlans = [
          ...prev.servicePlans.filter((sp) => sp.planMensualId !== saved.monthlyPlan.id),
          ...saved.serviceAllocations,
        ].sort(
          (a, b) =>
            b.year - a.year ||
            b.month - a.month ||
            a.servicioId.localeCompare(b.servicioId)
        );

        return { monthlyPlans, servicePlans };
      });
      return true;
    } catch (err) {
      onNotify(
        'Error al guardar plan en Firebase',
        formatReadableFirebaseError(err, 'No se pudo guardar el plan mensual de electricidad.'),
        'error'
      );
      return false;
    }
  };

  const handleDeleteElectricidadPlan = async (
    planMensualId: string,
    serviceIdsToDelete: string[],
    periodLabel: string
  ): Promise<boolean> => {
    try {
      await deleteElectricidadPlanMensualDb(planMensualId, serviceIdsToDelete);
      recordAuditSafely({
        action: 'ELIMINAR',
        module: 'electricidad',
        entity: 'Plan mensual eléctrico',
        recordId: planMensualId,
        summary: `Eliminado plan eléctrico de ${periodLabel}`,
        actorName: currentUserLabel,
        sensitive: true,
        metadata: { periodLabel, deletedServices: serviceIdsToDelete.length },
      });
      setElectricidadPlanes((prev) => ({
        monthlyPlans: prev.monthlyPlans.filter((p) => p.id !== planMensualId),
        servicePlans: prev.servicePlans.filter((sp) => sp.planMensualId !== planMensualId),
      }));
      onNotify(
        'Plan mensual eliminado',
        `Se eliminó el plan y el desglose por servicio de ${periodLabel}.`,
        'info'
      );
      return true;
    } catch (err) {
      onNotify(
        'Error al eliminar plan en Firebase',
        formatReadableFirebaseError(err, 'No se pudo eliminar el plan mensual.'),
        'error'
      );
      return false;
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
    const expectedReadingServices = filteredServices.filter((s) => requiresManualAutolectura(s));
    const missingInPeriod = expectedReadingServices.filter((s) => !withReadingIds.has(s.id));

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
      expectedReadingServices,
      periodReadings,
      missingInPeriod,
      serviceHistory,
      periodComparison,
    };
  }, [
    services,
    electricidadReadings,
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
          {!readOnly && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B5CAD]/25 bg-blue-50/70 px-3 py-2 text-xs font-medium text-[#0B5CAD] hover:bg-blue-100/70"
            >
              <Upload className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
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

      <ClosedPeriodBanner lockedPeriod={lockedActivePeriod} moduleId="electricidad" compact />

      {/* ==========================================================
          1. DASHBOARD ELÉCTRICO
         ========================================================== */}
      {currentSub === 'dashboard_electrico' && (
        <div className="space-y-4">
          {/* Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filtrar por servicio"
                value={dashServiceId}
                onChange={(e) => setDashServiceId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los servicios</option>
                {services.map((s) => (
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nueva autolectura
            </button>
          </div>

          {/* Gráficas de barra dinámicas con segmentación */}
          <ElectricidadDashboardCharts
            services={services}
            readings={electricidadReadings}
            monthlyPlans={electricidadPlanes.monthlyPlans}
            servicePlans={electricidadPlanes.servicePlans}
            dashYear={dashYear}
            dashServiceId={dashServiceId}
          />

          {/* Servicios pendientes de lectura en el período */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Servicios pendientes de lectura en el período
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Servicios activos de Generales que aún no reportan autolectura en el rango elegido
            </p>

            {dashboardStats.totalServices === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                {services.length === 0
                  ? 'No hay servicios eléctricos registrados en Generales todavía.'
                  : 'No hay servicios con metro operativo pendientes de lectura manual.'}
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
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap"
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
      )}

      {/* ==========================================================
          2. AUTOLECTURAS (CRUD + BÚSQUEDA + FILTROS)
         ========================================================== */}
      {currentSub === 'autolecturas' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Info className="h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                <span>Alertas informativas ({serviceLatestReadingAlerts.length})</span>
                {meterStatusSummary.nonOperative > 0 && (
                  <span className="font-normal text-blue-900/75">
                    ·{' '}
                    {[
                      meterStatusSummary.defectuoso > 0
                        ? `${meterStatusSummary.defectuoso} defectuoso${meterStatusSummary.defectuoso === 1 ? '' : 's'} (auto)`
                        : '',
                      meterStatusSummary.sinServicio > 0
                        ? `${meterStatusSummary.sinServicio} sin servicio (auto)`
                        : '',
                      meterStatusSummary.noMetrado > 0
                        ? `${meterStatusSummary.noMetrado} no metrado${meterStatusSummary.noMetrado === 1 ? '' : 's'}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setMeterConfigOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0B5CAD] hover:bg-blue-50"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  Configurar metros
                  {meterStatusSummary.nonOperative > 0
                    ? ` (${meterStatusSummary.nonOperative})`
                    : ''}
                </button>
              )}
            </div>
            {serviceLatestReadingAlerts.length === 0 ? (
              <p className="mt-1.5 text-[11px] text-blue-900/80">
                {services.length === 0
                  ? 'No hay servicios eléctricos registrados en Generales.'
                  : 'Ningún servicio requiere autolectura diaria manual en este momento.'}
              </p>
            ) : (
              <ul className="mt-1.5 grid grid-cols-1 gap-x-6 gap-y-1 list-disc pl-5 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
                {serviceLatestReadingAlerts.map(({ service, lastFecha }) => (
                  <li key={service.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoServiceId(service.id);
                        setAutoRuta('todos');
                        if (lastFecha) {
                          setAutoYear(lastFecha.slice(0, 4));
                          setAutoMonth(lastFecha.slice(5, 7));
                        } else {
                          setAutoYear('all');
                          setAutoMonth('all');
                        }
                      }}
                      title="Filtrar autolecturas de este servicio"
                      className="font-semibold text-left hover:underline"
                    >
                      {service.nombreServicio}
                    </button>
                    <span className="text-blue-900/75"> · </span>
                    {lastFecha ? (
                      <span>
                        Última lectura:{' '}
                        <span className="font-mono font-medium tabular-nums">
                          {lastFecha}
                        </span>
                      </span>
                    ) : (
                      <span className="font-medium text-amber-800">
                        Sin lecturas registradas
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <DataTable<ReadingTableRow>
            columns={autolecturaColumns}
            rows={autolecturaRows}
          rowKey={(r) => r.id}
          sortable
          pageSize={30}
          searchPlaceholder="Buscar por servicio, folio, metro u observaciones..."
          primaryActionLabel="Nueva autolectura"
          hasExternalFilterActive={hasAutoExternalFilters}
          onResetExternalFilters={resetAutoExternalFilters}
          onPrimaryAction={() =>
            setFormState({ open: true, mode: 'create', record: null })
          }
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
                aria-label="Servicio eléctrico"
                value={autoServiceId}
                onChange={(e) => setAutoServiceId(e.target.value)}
                className="max-w-[230px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
              >
                <option value="todos">Todos los servicios</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombreServicio} (Folio {s.folio})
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
          renderCell={(colKey, value, row) => {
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
              const isAuto = row.autoGenerada === 'si';
              const isCambio = row.cambioMetro === 'si';
              return (
                <div className="flex items-center gap-1.5 max-w-[260px]">
                  {isAuto && (
                    <span
                      title="Generada automáticamente manteniendo la última lectura"
                      className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                    >
                      Auto
                    </span>
                  )}
                  {isCambio && (
                    <span
                      title={
                        row.numeroMetro
                          ? `Reemplazo con metro nuevo: ${String(row.numeroMetro)}`
                          : 'Inicio de serie con metro nuevo'
                      }
                      className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900"
                    >
                      Metro nuevo
                    </span>
                  )}
                  <span className="truncate" title={str}>
                    {str}
                  </span>
                </div>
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
        />
        </div>
      )}

      {/* ==========================================================
          2B. BITÁCORA (24 COLUMNAS DESDE AUTOLECTURAS)
         ========================================================== */}
      {currentSub === 'bitacora_electrica' && (
        <BitacoraElectricaView
          services={services}
          readings={electricidadReadings}
          servicePlans={electricidadPlanes.servicePlans}
          readOnly={readOnly}
          onOpenNewReading={(servicioId) =>
            setFormState({
              open: true,
              mode: 'create',
              defaultServicioId: servicioId,
              record: null,
            })
          }
          onGoToPlans={() => onSelectSubmodule('planes_electricos')}
          onGoToMasterCatalog={onGoToMasterCatalog}
          onNotify={onNotify}
        />
      )}

      {/* ==========================================================
          2C. PLANES DE ENERGÍA (SUBMENÚ INDEPENDIENTE)
         ========================================================== */}
      {currentSub === 'planes_electricos' && (
        <PlanesElectricosView
          services={services}
          monthlyPlans={electricidadPlanes.monthlyPlans}
          servicePlans={electricidadPlanes.servicePlans}
          readOnly={readOnly}
          currentUserLabel={currentUserLabel}
          onSavePlanMonth={handleSaveElectricidadPlan}
          onDeletePlanMonth={handleDeleteElectricidadPlan}
          onGoToBitacora={() => onSelectSubmodule('bitacora_electrica')}
          onGoToAutolecturas={() => onSelectSubmodule('autolecturas')}
          onGoToMasterCatalog={onGoToMasterCatalog}
          onNotify={onNotify}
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
                  <ArrowRightLeft className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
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
                                {row.variation.isMeterReplacement
                                  ? 'Metro nuevo'
                                  : formatDeltaBadge(row.variation.deltaPico)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaDia)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {row.variation.isMeterReplacement
                                  ? 'Metro nuevo'
                                  : formatDeltaBadge(row.variation.deltaDia)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaMadrugada)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {row.variation.isMeterReplacement
                                  ? 'Metro nuevo'
                                  : formatDeltaBadge(row.variation.deltaMadrugada)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <span className="text-slate-900">{formatNumber(row.lecturaReactivo)}</span>
                            {row.variation.hasPrevious && (
                              <span className="block text-[10px] text-slate-500">
                                {row.variation.isMeterReplacement
                                  ? 'Metro nuevo'
                                  : formatDeltaBadge(row.variation.deltaReactivo)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            <div className="flex items-center gap-1.5">
                              {row.autoGenerada && (
                                <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  Auto
                                </span>
                              )}
                              {row.cambioMetro && (
                                <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                                  Metro nuevo
                                </span>
                              )}
                              <span>{row.observaciones || '—'}</span>
                            </div>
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
                    { id: 'municipio_ruta', label: 'Por ruta' },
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Imprimir reporte
                </button>
              </div>
            </div>

            {/* Filtros específicos del reporte */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">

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
                    {reportType === 'municipio_ruta' && 'Reporte de autolecturas por ruta'}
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
                    Ruta: {repRuta === 'todos' ? 'Todas' : repRuta}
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
                            {r.variation.isMeterReplacement
                              ? 'Nuevo metro'
                              : r.variation.deltaActivaTotal !== null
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
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0B5CAD] hover:bg-slate-50"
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
                        {reportData.expectedReadingServices.length}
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
        currentUserLabel={currentUserLabel}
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
          const targetYear =
            detailReading && /^\d{4}-\d{2}/.test(detailReading.fecha)
              ? detailReading.fecha.slice(0, 4)
              : currentYearStr;
          const targetMonth =
            detailReading && /^\d{4}-\d{2}/.test(detailReading.fecha)
              ? detailReading.fecha.slice(5, 7)
              : currentMonthStr;
          setDetailReading(null);
          setHistServiceId(servicioId);
          setHistYear(targetYear);
          setHistMonth(targetMonth);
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
        onViewServiceReadings={(sid) => {
          setImportModalOpen(false);
          setAutoServiceId(sid);
          setAutoRuta('todos');
          const currentPrefix = `${currentYearStr}-${currentMonthStr}`;
          const serviceDates = electricidadReadings
            .filter((r) => r.servicioId === sid && /^\d{4}-\d{2}/.test(r.fecha))
            .map((r) => r.fecha)
            .sort();
          if (serviceDates.some((f) => f.startsWith(currentPrefix)) || serviceDates.length === 0) {
            setAutoYear(currentYearStr);
            setAutoMonth(currentMonthStr);
          } else {
            const latest = serviceDates[serviceDates.length - 1];
            setAutoYear(latest.slice(0, 4));
            setAutoMonth(latest.slice(5, 7));
          }
          onSelectSubmodule('autolecturas');
        }}
        onConfirmImport={handleImportReadingsBatch}
      />

      <MetroConfigModal
        open={meterConfigOpen}
        services={services}
        readings={electricidadReadings}
        onClose={() => setMeterConfigOpen(false)}
        onSave={handleSaveMetroConfig}
      />
    </div>
  );
}
