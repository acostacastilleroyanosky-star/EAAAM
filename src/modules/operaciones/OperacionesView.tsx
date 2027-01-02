import { useMemo, useState } from 'react';
import {
  Activity,
  ClipboardList,
  Clock,
  Download,
  Droplets,
  Info,
  Plus,
  Printer,
  Settings,
} from 'lucide-react';
import { ClosedPeriodBanner } from '../../components/ui/ClosedPeriodBanner';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PrintHeader } from '../../components/ui/PrintHeader';
import { useAppData } from '../../context/AppDataContext';
import { recordAuditSafely } from '../../services/auditRepository';
import { round2 } from '../../services/electricidadEngine';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import {
  buildOperacionesStationAlerts,
  buildOperacionesStationSummaries,
  filterOperacionesBombeoServices,
  filterOperacionesRecords,
  sortOperacionesChronologically,
} from '../../services/operacionesEngine';
import {
  deleteOperacionBombeoDb,
  upsertOperacionBombeoDb,
  upsertOperacionesEstacionesConfigBatchDb,
} from '../../services/operativosRepository';
import type { TableColumn } from '../../types/domain';
import type { SubmoduleId } from '../../types/navigation';
import {
  OPERACIONES_ACTIVIDADES_PERMITIDAS,
  getOperacionActividadLabel,
  type OperacionBombeoRecord,
  type OperacionEstacionConfigRecord,
} from '../../types/operaciones';
import { getLockedPeriodForYearMonth } from '../../types/periodos';
import { formatAuditTooltip, formatCompactAuditLabel } from '../../utils/auditFormat';
import { downloadSafeCsv } from '../../utils/exportSanitize';
import { formatNumber } from '../../utils/numberFormat';
import { BombasConfigModal } from './components/BombasConfigModal';
import { OperacionBombeoDetailModal } from './components/OperacionBombeoDetailModal';
import { OperacionBombeoFormModal } from './components/OperacionBombeoFormModal';

type OperacionesSubId = 'operaciones_registro' | 'operaciones_resumen';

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

interface OperacionTableRow extends TableRowData {
  id: string;
}

interface OperacionesViewProps {
  activeSubmodule?: SubmoduleId | null;
  readOnly?: boolean;
  currentUserLabel?: string;
  onSelectSubmodule?: (subId: SubmoduleId) => void;
  onGoToMasterCatalog: () => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function OperacionesView({
  activeSubmodule,
  readOnly = false,
  currentUserLabel = 'Usuario EAAAM',
  onGoToMasterCatalog,
  onNotify,
}: OperacionesViewProps) {
  const {
    catalogs,
    operacionesBombeo,
    setOperacionesBombeo,
    operacionesEstacionesConfig,
    setOperacionesEstacionesConfig,
    periodosCerrados,
  } = useAppData();

  const stationConfigById = useMemo(
    () => new Map(operacionesEstacionesConfig.map((c) => [c.servicioId || c.id, c])),
    [operacionesEstacionesConfig]
  );

  const [currentSub, setCurrentSub] = useState<OperacionesSubId>(
    activeSubmodule === 'operaciones_resumen'
      ? 'operaciones_resumen'
      : 'operaciones_registro'
  );

  const pumpingServices = useMemo(
    () => filterOperacionesBombeoServices(catalogs.servicios_electricos),
    [catalogs.servicios_electricos]
  );

  const serviceById = useMemo(
    () => new Map(pumpingServices.map((s) => [s.id, s])),
    [pumpingServices]
  );

  const currentYearStr = String(new Date().getFullYear());
  const currentMonthStr = String(new Date().getMonth() + 1).padStart(2, '0');

  const availableYears = useMemo(() => {
    const years = new Set<string>([currentYearStr]);
    operacionesBombeo.forEach((r) => {
      if (/^\d{4}/.test(r.fecha)) years.add(r.fecha.slice(0, 4));
    });
    return Array.from(years).sort().reverse();
  }, [currentYearStr, operacionesBombeo]);

  // Filtros compartidos
  const [servicioFilter, setServicioFilter] = useState('todos');
  const [actividadFilter, setActividadFilter] = useState('todas');
  const [yearFilter, setYearFilter] = useState(currentYearStr);
  const [monthFilter, setMonthFilter] = useState(currentMonthStr);

  // Modales
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    defaultServicioId?: string;
    record: OperacionBombeoRecord | null;
  }>({ open: false, mode: 'create', record: null });
  const [detailRecord, setDetailRecord] = useState<OperacionBombeoRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OperacionBombeoRecord | null>(null);
  const [pumpConfigOpen, setPumpConfigOpen] = useState(false);

  const pendingConfigCount = useMemo(
    () => pumpingServices.filter((s) => !stationConfigById.has(s.id)).length,
    [pumpingServices, stationConfigById]
  );

  const lockedActivePeriod = useMemo(
    () =>
      yearFilter !== 'all' && monthFilter !== 'all'
        ? getLockedPeriodForYearMonth(
            periodosCerrados,
            'operaciones',
            Number(yearFilter),
            Number(monthFilter)
          )
        : null,
    [periodosCerrados, yearFilter, monthFilter]
  );

  const canMutateInCurrentPeriod = !readOnly && !lockedActivePeriod;

  const periodRecords = useMemo(
    () =>
      sortOperacionesChronologically(
        filterOperacionesRecords({
          records: operacionesBombeo,
          services: pumpingServices,
          servicioId: currentSub === 'operaciones_registro' ? servicioFilter : 'todos',
          actividadFilter,
          yearFilter,
          monthFilter,
        })
      ).reverse(),
    [
      operacionesBombeo,
      pumpingServices,
      currentSub,
      servicioFilter,
      actividadFilter,
      yearFilter,
      monthFilter,
    ]
  );

  const stationAlerts = useMemo(
    () =>
      buildOperacionesStationAlerts(
        pumpingServices.filter(
          (s) =>
            actividadFilter === 'todas' ||
            getOperacionActividadLabel(s.actividad) === actividadFilter
        ),
        operacionesBombeo
      ),
    [pumpingServices, operacionesBombeo, actividadFilter]
  );

  const { summaries, totals } = useMemo(
    () =>
      buildOperacionesStationSummaries({
        services: pumpingServices,
        records: operacionesBombeo,
        actividadFilter,
        yearFilter,
        monthFilter,
      }),
    [pumpingServices, operacionesBombeo, actividadFilter, yearFilter, monthFilter]
  );

  const kpis = useMemo(() => {
    const totalRegistros = periodRecords.length;
    const totalHoras = round2(
      periodRecords.reduce((acc, r) => acc + (Number(r.horasBombeo) || 0), 0)
    );
    const promedio = totalRegistros > 0 ? round2(totalHoras / totalRegistros) : 0;
    return {
      estacionesCount:
        actividadFilter === 'todas'
          ? pumpingServices.length
          : pumpingServices.filter(
              (s) => getOperacionActividadLabel(s.actividad) === actividadFilter
            ).length,
      totalRegistros,
      totalHoras,
      promedio,
    };
  }, [periodRecords, pumpingServices, actividadFilter]);

  const periodLabel = useMemo(() => {
    if (yearFilter === 'all') return 'Todos los años';
    if (monthFilter === 'all') return `Año ${yearFilter}`;
    const mLabel = MONTHS_ES.find((m) => m.value === monthFilter)?.label ?? monthFilter;
    return `${mLabel} ${yearFilter}`;
  }, [yearFilter, monthFilter]);

  const hasExternalFilterActive =
    servicioFilter !== 'todos' ||
    actividadFilter !== 'todas' ||
    yearFilter !== currentYearStr ||
    monthFilter !== currentMonthStr;

  const resetFilters = () => {
    setServicioFilter('todos');
    setActividadFilter('todas');
    setYearFilter(currentYearStr);
    setMonthFilter(currentMonthStr);
  };

  const handleSaveRecord = async (record: OperacionBombeoRecord) => {
    const isEdit = formState.mode === 'edit';
    const prev = operacionesBombeo;
    const svc = serviceById.get(record.servicioId);

    try {
      await upsertOperacionBombeoDb(record);
      setOperacionesBombeo((curr) => {
        const exists = curr.some((item) => item.id === record.id);
        if (exists) {
          return curr.map((item) => (item.id === record.id ? record : item));
        }
        return [...curr, record];
      });
      setFormState({ open: false, mode: 'create', record: null });
      onNotify(
        isEdit ? 'Registro actualizado' : 'Horas registradas',
        `${svc?.nombreServicio ?? 'Estación'} · ${record.fecha}: ${formatNumber(record.horasBombeo)} h.`,
        'success'
      );
      void recordAuditSafely({
        action: isEdit ? 'EDITAR' : 'CREAR',
        module: 'operaciones',
        entity: 'operaciones_bombeo_diario',
        recordId: record.id,
        actorName: currentUserLabel,
        summary: `${isEdit ? 'Actualizó' : 'Registró'} ${formatNumber(record.horasBombeo)} h de bombeo en ${svc?.nombreServicio ?? record.servicioId} (${record.fecha}).`,
      });
    } catch (err) {
      setOperacionesBombeo(prev);
      onNotify(
        'Error al guardar',
        formatReadableFirebaseError(err, 'No se pudo guardar el registro de bombeo diario.'),
        'error'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const svc = serviceById.get(target.servicioId);
    setDeleteTarget(null);

    try {
      await deleteOperacionBombeoDb(target.id);
      setOperacionesBombeo((curr) => curr.filter((r) => r.id !== target.id));
      onNotify(
        'Registro eliminado',
        `Se eliminó el parte de ${svc?.nombreServicio ?? 'la estación'} del ${target.fecha}.`,
        'info'
      );
      void recordAuditSafely({
        action: 'ELIMINAR',
        module: 'operaciones',
        entity: 'operaciones_bombeo_diario',
        recordId: target.id,
        actorName: currentUserLabel,
        summary: `Eliminó el registro de bombeo de ${svc?.nombreServicio ?? target.servicioId} (${target.fecha}, ${formatNumber(target.horasBombeo)} h).`,
      });
    } catch (err) {
      onNotify(
        'Error al eliminar',
        formatReadableFirebaseError(err, 'No se pudo eliminar el registro de bombeo diario.'),
        'error'
      );
    }
  };

  const handleSavePumpConfigs = async (
    updatedRecords: OperacionEstacionConfigRecord[],
    meta: { totalChanged: number; historyEntriesAdded: number }
  ): Promise<boolean> => {
    const prev = operacionesEstacionesConfig;
    try {
      await upsertOperacionesEstacionesConfigBatchDb(updatedRecords, currentUserLabel);
      setOperacionesEstacionesConfig((curr) => {
        const nextMap = new Map(curr.map((item) => [item.servicioId || item.id, item]));
        updatedRecords.forEach((rec) => {
          nextMap.set(rec.servicioId || rec.id, rec);
        });
        return Array.from(nextMap.values());
      });
      onNotify(
        'Configuración guardada',
        `Se actualizaron ${meta.totalChanged} estación${meta.totalChanged === 1 ? '' : 'es'}${meta.historyEntriesAdded > 0 ? ` (${meta.historyEntriesAdded} registro${meta.historyEntriesAdded === 1 ? '' : 's'} en histórico)` : ''}.`,
        'success'
      );
      void recordAuditSafely({
        action: 'CONFIG',
        module: 'operaciones',
        entity: 'operaciones_estaciones_config',
        recordId: updatedRecords.map((r) => r.servicioId).join(',').slice(0, 150),
        actorName: currentUserLabel,
        summary: `Actualizó potencia/eficiencia en ${meta.totalChanged} estación(es) de bombeo.`,
      });
      return true;
    } catch (err) {
      setOperacionesEstacionesConfig(prev);
      onNotify(
        'Error al guardar configuración',
        formatReadableFirebaseError(
          err,
          'No se pudo guardar la potencia y eficiencia de las bombas.'
        ),
        'error'
      );
      return false;
    }
  };

  const handleExportCsv = () => {
    if (currentSub === 'operaciones_resumen') {
      downloadSafeCsv(
        `eaaam_operaciones_resumen_${yearFilter}_${monthFilter}.csv`,
        [
          'Estación',
          'Actividad',
          'Municipio',
          'Folio',
          'Días registrados',
          'Días con bombeo (>0 h)',
          'Días en cero',
          'Horas totales',
          'Promedio h/día',
          'Mínimo h',
          'Máximo h',
          '% Disponibilidad (24 h)',
          'Última fecha',
          'Últimas horas',
        ],
        summaries.map((s) => [
          s.service.nombreServicio,
          s.actividadLabel,
          s.service.municipio,
          s.service.folio,
          s.totalRegistros,
          s.diasConBombeo,
          s.diasEnCero,
          s.totalHoras,
          s.promedioHorasDia,
          s.totalRegistros > 0 ? s.minHorasDia : '',
          s.totalRegistros > 0 ? s.maxHorasDia : '',
          s.porcentajeDisponibilidad24h,
          s.ultimaFecha ?? '',
          s.ultimasHoras ?? '',
        ])
      );
      onNotify(
        'Resumen exportado',
        `Se exportaron ${summaries.length} estaciones en formato CSV.`,
        'success'
      );
      return;
    }

    downloadSafeCsv(
      `eaaam_operaciones_bombeo_${yearFilter}_${monthFilter}.csv`,
      [
        'Fecha',
        'Estación',
        'Actividad',
        'Municipio',
        'Ruta',
        'Folio',
        'Horas bombeadas',
        '% del día (24 h)',
        'Observaciones',
        'Registrado por',
      ],
      periodRecords.map((r) => {
        const svc = serviceById.get(r.servicioId);
        return [
          r.fecha,
          svc?.nombreServicio ?? r.servicioId,
          svc ? getOperacionActividadLabel(svc.actividad) : '—',
          svc?.municipio ?? '—',
          svc?.ruta ?? '—',
          svc?.folio ?? '—',
          round2(r.horasBombeo),
          round2((r.horasBombeo / 24) * 100),
          r.observaciones,
          r.updatedBy || r.createdBy || '',
        ];
      })
    );
    onNotify(
      'CSV exportado',
      `Se exportaron ${periodRecords.length} registros de bombeo diario.`,
      'success'
    );
  };

  const columns: TableColumn[] = useMemo(
    () => [
      { key: 'fecha', label: 'Fecha', align: 'left' },
      { key: 'estacion', label: 'Estación', align: 'left' },
      { key: 'actividad', label: 'Actividad', align: 'left' },
      { key: 'municipio', label: 'Municipio', align: 'left' },
      { key: 'folio', label: 'Folio', align: 'left' },
      { key: 'horas', label: 'Horas bombeadas', align: 'right' },
      { key: 'pctDia', label: '% 24 h', align: 'right' },
      { key: 'observaciones', label: 'Observaciones', align: 'left' },
      { key: 'auditoria', label: 'Registro', align: 'left' },
    ],
    []
  );

  const tableRows: OperacionTableRow[] = useMemo(
    () =>
      periodRecords.map((r) => {
        const svc = serviceById.get(r.servicioId);
        const pct = round2((r.horasBombeo / 24) * 100);
        return {
          id: r.id,
          fecha: r.fecha,
          estacion: svc?.nombreServicio ?? 'Servicio no encontrado',
          actividad: svc ? getOperacionActividadLabel(svc.actividad) : '—',
          municipio: svc?.municipio ?? '—',
          folio: svc?.folio ?? '—',
          horas: round2(r.horasBombeo),
          pctDia: pct,
          observaciones: r.observaciones || '—',
          auditoria: formatCompactAuditLabel(r),
        };
      }),
    [periodRecords, serviceById]
  );

  const recordById = useMemo(
    () => new Map(periodRecords.map((r) => [r.id, r])),
    [periodRecords]
  );

  const stationsWithoutRecords = useMemo(
    () => summaries.filter((s) => s.totalRegistros === 0),
    [summaries]
  );

  return (
    <div className="space-y-5">
      <PrintHeader
        title="EAAAM · Agua / Operaciones · Bombeo de agua"
        subtitle={`${currentSub === 'operaciones_resumen' ? 'Resumen por estación' : 'Registro diario de horas de bombeo'} · ${periodLabel}`}
      />

      {/* Encabezado y navegación interna */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Agua / Operaciones · Bombeo y rebombeo
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Registro diario del total de horas bombeadas por estación (solo servicios clasificados como{' '}
            <span className="font-medium text-slate-700">Estaciones de Bombeo</span> o{' '}
            <span className="font-medium text-slate-700">Estaciones de Rebombeo</span>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
            <button
              type="button"
              onClick={() => setCurrentSub('operaciones_registro')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                currentSub === 'operaciones_registro'
                  ? 'bg-white text-[#084685] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Registro diario
            </button>
            <button
              type="button"
              onClick={() => setCurrentSub('operaciones_resumen')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                currentSub === 'operaciones_resumen'
                  ? 'bg-white text-[#084685] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resumen por estación
            </button>
          </div>

          <button
            type="button"
            onClick={onGoToMasterCatalog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            Servicios en Generales
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar CSV
          </button>
        </div>
      </div>

      <ClosedPeriodBanner
        lockedPeriod={lockedActivePeriod}
        moduleId="operaciones"
        compact
      />

      {/* Franja KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              Estaciones activas
            </span>
            <Droplets className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
            {kpis.estacionesCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Bombeo y rebombeo de agua
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              Registros del período
            </span>
            <ClipboardList className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
            {kpis.totalRegistros}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">{periodLabel}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              Total horas bombeadas
            </span>
            <Clock className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#084685]">
            {formatNumber(kpis.totalHoras)} h
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Acumulado del filtro actual</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">
              Promedio por registro
            </span>
            <Activity className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
            {formatNumber(kpis.promedio)} h
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {kpis.totalRegistros > 0
              ? `${formatNumber(round2((kpis.promedio / 24) * 100))}% de 24 h`
              : 'Sin registros aún'}
          </p>
        </div>
      </div>

      {/* Estado vacío si no existen servicios de bombeo/rebombeo */}
      {pumpingServices.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center">
          <Droplets className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
          <h3 className="mt-2 text-sm font-semibold text-amber-950">
            No hay estaciones de bombeo o rebombeo de agua configuradas
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-amber-900/90">
            En <span className="font-semibold">Generales → Servicios eléctricos</span> no existen servicios clasificados como{' '}
            <span className="font-semibold">Estaciones de Bombeo</span> o{' '}
            <span className="font-semibold">Estaciones de Rebombeo</span>. Los servicios de residuales u otras actividades no se muestran en este módulo.
          </p>
          <button
            type="button"
            onClick={onGoToMasterCatalog}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            Ir a Servicios eléctricos
          </button>
        </div>
      ) : (
        <>
          {/* Alertas informativas por estación */}
          <div className="no-print rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Info className="h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                <span>Alertas informativas ({stationAlerts.length})</span>
                {pendingConfigCount > 0 && (
                  <span className="font-normal text-blue-900/75">
                    · {pendingConfigCount} estación{pendingConfigCount === 1 ? '' : 'es'} sin potencia/eficiencia
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {servicioFilter !== 'todos' && currentSub === 'operaciones_registro' && (
                  <button
                    type="button"
                    onClick={() => setServicioFilter('todos')}
                    className="text-[11px] font-medium text-[#0B5CAD] hover:underline"
                  >
                    Mostrar todas las estaciones
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPumpConfigOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0B5CAD] hover:bg-blue-50"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  {readOnly ? 'Ver config. bombas' : 'Configurar bombas'}
                  {pendingConfigCount > 0 ? ` (${pendingConfigCount})` : ''}
                </button>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {stationAlerts.map((alert) => {
                const isActive =
                  currentSub === 'operaciones_registro' &&
                  servicioFilter === alert.service.id;
                const hasRecord = alert.lastFecha !== null;
                const cfg = stationConfigById.get(alert.service.id);
                return (
                  <button
                    key={alert.service.id}
                    type="button"
                    onClick={() => {
                      if (currentSub !== 'operaciones_registro') {
                        setCurrentSub('operaciones_registro');
                      }
                      setServicioFilter(isActive ? 'todos' : alert.service.id);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                      isActive
                        ? 'border-[#0B5CAD] bg-white text-[#084685] ring-1 ring-[#0B5CAD]/30'
                        : hasRecord
                          ? 'border-blue-200 bg-white/90 text-slate-700 hover:border-blue-300'
                          : 'border-amber-200 bg-amber-50/90 text-amber-900 hover:border-amber-300'
                    }`}
                  >
                    <span className="font-semibold">{alert.service.nombreServicio}</span>
                    <span className="ml-1.5 font-mono tabular-nums text-slate-500">
                      {hasRecord
                        ? `${alert.lastFecha} · ${formatNumber(alert.lastHoras ?? 0)} h`
                        : 'Sin registros'}
                    </span>
                    {cfg && (
                      <span className="ml-1.5 font-mono text-[10px] font-medium text-[#0B5CAD]">
                        · {formatNumber(cfg.potenciaKw)} kW · {formatNumber(cfg.eficienciaMotorPct)}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {currentSub === 'operaciones_registro' ? (
            <DataTable<OperacionTableRow>
              columns={columns}
              rows={tableRows}
              rowKey={(row) => row.id}
              sortable
              pageSize={15}
              searchPlaceholder="Buscar por estación, municipio, folio u observaciones..."
              primaryActionLabel={canMutateInCurrentPeriod ? 'Registrar horas' : undefined}
              onPrimaryAction={
                canMutateInCurrentPeriod
                  ? () =>
                      setFormState({
                        open: true,
                        mode: 'create',
                        defaultServicioId:
                          servicioFilter !== 'todos' ? servicioFilter : undefined,
                        record: null,
                      })
                  : undefined
              }
              hasExternalFilterActive={hasExternalFilterActive}
              onResetExternalFilters={resetFilters}
              onViewRow={(row) => {
                const rec = recordById.get(row.id);
                if (rec) setDetailRecord(rec);
              }}
              onEditRow={
                canMutateInCurrentPeriod
                  ? (row) => {
                      const rec = recordById.get(row.id);
                      if (rec) {
                        setFormState({
                          open: true,
                          mode: 'edit',
                          record: rec,
                        });
                      }
                    }
                  : undefined
              }
              onDeleteRow={
                canMutateInCurrentPeriod
                  ? (row) => {
                      const rec = recordById.get(row.id);
                      if (rec) setDeleteTarget(rec);
                    }
                  : undefined
              }
              emptyTitle="Sin registros de bombeo en el período"
              emptyDescription="Registra el total de horas diarias bombeadas para cada estación o ajusta los filtros de fecha."
              renderCell={(columnKey, value, row) => {
                const rec = recordById.get(row.id);
                if (columnKey === 'fecha') {
                  return (
                    <span className="font-mono text-xs font-medium text-slate-900">
                      {String(value ?? '')}
                    </span>
                  );
                }
                if (columnKey === 'estacion') {
                  return (
                    <span className="font-medium text-slate-900">
                      {String(value ?? '')}
                    </span>
                  );
                }
                if (columnKey === 'actividad') {
                  const isRebombeo = value === 'Estaciones de Rebombeo';
                  return (
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-medium ${
                        isRebombeo
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                          : 'border-sky-200 bg-sky-50 text-sky-800'
                      }`}
                    >
                      {String(value ?? '')}
                    </span>
                  );
                }
                if (columnKey === 'folio') {
                  return (
                    <span className="font-mono text-xs text-slate-600">
                      {String(value ?? '—')}
                    </span>
                  );
                }
                if (columnKey === 'horas') {
                  const num = Number(value ?? 0);
                  return (
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        num === 0 ? 'text-amber-700' : 'text-[#084685]'
                      }`}
                    >
                      {formatNumber(num)} h
                    </span>
                  );
                }
                if (columnKey === 'pctDia') {
                  return (
                    <span className="font-mono text-xs tabular-nums text-slate-600">
                      {formatNumber(Number(value ?? 0))}%
                    </span>
                  );
                }
                if (columnKey === 'observaciones') {
                  const txt = String(value ?? '—');
                  return (
                    <span
                      title={txt !== '—' ? txt : undefined}
                      className="block max-w-[200px] truncate text-xs text-slate-600"
                    >
                      {txt}
                    </span>
                  );
                }
                if (columnKey === 'auditoria') {
                  return (
                    <span
                      title={formatAuditTooltip(rec)}
                      className="whitespace-nowrap text-[11px] text-slate-500"
                    >
                      {String(value ?? '—')}
                    </span>
                  );
                }
                return String(value ?? '—');
              }}
              secondaryFilterSlot={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrar por estación"
                    value={servicioFilter}
                    onChange={(e) => setServicioFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="todos">Todas las estaciones</option>
                    {pumpingServices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombreServicio}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por actividad"
                    value={actividadFilter}
                    onChange={(e) => setActividadFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="todas">Todas las actividades</option>
                    {OPERACIONES_ACTIVIDADES_PERMITIDAS.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por año"
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="all">Todos los años</option>
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por mes"
                    value={monthFilter}
                    disabled={yearFilter === 'all'}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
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
            />
          ) : (
            <div className="space-y-4">
              {/* Filtros y acciones del resumen */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtrar resumen por actividad"
                    value={actividadFilter}
                    onChange={(e) => setActividadFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="todas">Todas las actividades</option>
                    {OPERACIONES_ACTIVIDADES_PERMITIDAS.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar resumen por año"
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="all">Todos los años</option>
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar resumen por mes"
                    value={monthFilter}
                    disabled={yearFilter === 'all'}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="all">Todos los meses</option>
                    {MONTHS_ES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Imprimir
                  </button>
                  {canMutateInCurrentPeriod && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({ open: true, mode: 'create', record: null })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#084685]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Registrar horas
                    </button>
                  )}
                </div>
              </div>

              {/* Tabla de resumen por estación */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="px-3.5 py-2.5 text-left">Estación</th>
                        <th className="px-3 py-2.5 text-left">Actividad</th>
                        <th className="px-3 py-2.5 text-left">Municipio</th>
                        <th className="px-3 py-2.5 text-left">Folio</th>
                        <th className="px-3 py-2.5 text-right">Días reg.</th>
                        <th className="px-3 py-2.5 text-right">Días &gt;0 h</th>
                        <th className="px-3 py-2.5 text-right">Horas totales</th>
                        <th className="px-3 py-2.5 text-right">Prom. h/día</th>
                        <th className="px-3 py-2.5 text-right">Mín / Máx h</th>
                        <th className="px-3 py-2.5 text-right">% disp. 24 h</th>
                        <th className="px-3.5 py-2.5 text-left">Último registro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summaries.map((s) => (
                        <tr key={s.service.id} className="hover:bg-slate-50/70">
                          <td className="px-3.5 py-2.5 font-medium text-slate-900">
                            <button
                              type="button"
                              onClick={() => {
                                setServicioFilter(s.service.id);
                                setCurrentSub('operaciones_registro');
                              }}
                              className="text-left hover:text-[#0B5CAD] hover:underline"
                            >
                              {s.service.nombreServicio}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{s.actividadLabel}</td>
                          <td className="px-3 py-2.5 text-slate-600">{s.service.municipio}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-600">
                            {s.service.folio}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {s.totalRegistros}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {s.diasConBombeo}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#084685]">
                            {formatNumber(s.totalHoras)} h
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                            {s.totalRegistros > 0 ? `${formatNumber(s.promedioHorasDia)} h` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            {s.totalRegistros > 0
                              ? `${formatNumber(s.minHorasDia)} / ${formatNumber(s.maxHorasDia)}`
                              : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {s.totalRegistros > 0
                              ? `${formatNumber(s.porcentajeDisponibilidad24h)}%`
                              : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">
                            {s.ultimaFecha
                              ? `${s.ultimaFecha} (${formatNumber(s.ultimasHoras ?? 0)} h)`
                              : 'Sin registros'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                        <td colSpan={4} className="px-3.5 py-2.5 text-left">
                          Total consolidado ({totals.estacionesConRegistros}/{totals.estacionesTotal} estaciones con parte)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {totals.totalRegistros}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">—</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#084685]">
                          {formatNumber(totals.totalHoras)} h
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {totals.totalRegistros > 0
                            ? `${formatNumber(totals.promedioHorasRegistro)} h`
                            : '—'}
                        </td>
                        <td colSpan={3} className="px-3.5 py-2.5" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {stationsWithoutRecords.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950">
                  <span className="font-semibold">
                    Estaciones sin registros en {periodLabel} ({stationsWithoutRecords.length}):
                  </span>{' '}
                  {stationsWithoutRecords.map((s) => s.service.nombreServicio).join(', ')}.
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Modales */}
      <OperacionBombeoFormModal
        open={formState.open}
        mode={formState.mode}
        defaultServicioId={formState.defaultServicioId}
        initialRecord={formState.record}
        services={pumpingServices}
        existingRecords={operacionesBombeo}
        currentUserLabel={currentUserLabel}
        onClose={() => setFormState({ open: false, mode: 'create', record: null })}
        onSave={handleSaveRecord}
      />

      <OperacionBombeoDetailModal
        open={Boolean(detailRecord)}
        record={detailRecord}
        service={detailRecord ? serviceById.get(detailRecord.servicioId) : undefined}
        readOnly={!canMutateInCurrentPeriod}
        onClose={() => setDetailRecord(null)}
        onEdit={(rec) => {
          setDetailRecord(null);
          setFormState({ open: true, mode: 'edit', record: rec });
        }}
        onFilterStation={(svcId) => {
          setDetailRecord(null);
          setServicioFilter(svcId);
          setCurrentSub('operaciones_registro');
        }}
      />

      <Modal
        open={Boolean(deleteTarget)}
        title="Eliminar registro de bombeo diario"
        subtitle="Esta acción quitará permanentemente el parte seleccionado"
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
              onClick={handleConfirmDelete}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              Eliminar registro
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600">
          ¿Confirmas eliminar el registro del{' '}
          <span className="font-mono font-semibold text-slate-900">
            {deleteTarget?.fecha}
          </span>{' '}
          para{' '}
          <span className="font-semibold text-slate-900">
            {deleteTarget
              ? serviceById.get(deleteTarget.servicioId)?.nombreServicio ?? 'la estación'
              : ''}
          </span>{' '}
          ({formatNumber(deleteTarget?.horasBombeo ?? 0)} h)?
        </p>
      </Modal>

      <BombasConfigModal
        open={pumpConfigOpen}
        services={pumpingServices}
        configs={operacionesEstacionesConfig}
        currentUserLabel={currentUserLabel}
        readOnly={readOnly}
        onClose={() => setPumpConfigOpen(false)}
        onSave={handleSavePumpConfigs}
      />
    </div>
  );
}
