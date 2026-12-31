import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import {
  buildServiceBitacora,
  buildServiceMonthlyPlanByDateMap,
} from '../../../services/electricidadEngine';
import type {
  AutolecturaRecord,
  BitacoraResetMode,
  BitacoraRow,
  ElectricidadPlanServicioRecord,
} from '../../../types/electricidad';
import {
  getServicioEstadoMetro,
  getServicioEstadoMetroLabel,
  isAutoMaintainedEstadoMetro,
  requiresManualAutolectura,
  type ServicioElectricoRecord,
} from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface BitacoraElectricaViewProps {
  services: ServicioElectricoRecord[];
  readings: AutolecturaRecord[];
  servicePlans: ElectricidadPlanServicioRecord[];
  readOnly?: boolean;
  onOpenNewReading: (servicioId: string) => void;
  onGoToPlans: () => void;
  onGoToMasterCatalog: () => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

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

function escapeHtmlCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatNumExcel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return value.toFixed(2);
}

function downloadBitacoraExcelXls(params: {
  service: ServicioElectricoRecord;
  rows: BitacoraRow[];
  periodLabel: string;
  totals: {
    consumoPico: number;
    consumoDia: number;
    consumoMadrugada: number;
    consumoTotal: number;
    consumoReactivo: number;
    totalPlanPico: number | null;
    totalPlanTotal: number | null;
    diffDiarioPico: number | null;
    diffDiarioTotal: number | null;
    lastAcumPlanPico: number | null;
    lastAcumRealPico: number | null;
    lastAcumDiffPico: number | null;
    lastAcumPlanTotal: number | null;
    lastAcumRealTotal: number | null;
    lastAcumDiffTotal: number | null;
  };
}) {
  const { service, rows, periodLabel, totals } = params;
  const safeName = service.nombreServicio
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_|_$/g, '');

  const bodyRowsHtml = rows
    .map(
      (row) => `
      <tr>
        <td style="mso-number-format:'@';text-align:center;">${escapeHtmlCell(row.fecha)}</td>
        <td style="text-align:right;">${formatNumExcel(row.lecturaPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.lecturaDia)}</td>
        <td style="text-align:right;">${formatNumExcel(row.lecturaMadrugada)}</td>
        <td style="text-align:right;">${formatNumExcel(row.lecturaReactivo)}</td>
        <td style="text-align:right;">${formatNumExcel(row.consumoPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.consumoDia)}</td>
        <td style="text-align:right;">${formatNumExcel(row.consumoMadrugada)}</td>
        <td style="text-align:right;font-weight:bold;">${formatNumExcel(row.consumoTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.consumoReactivo)}</td>
        <td></td>
        <td style="text-align:right;">${formatNumExcel(row.diarioPlanPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.diarioRealPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.diarioDiffPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.diarioPlanTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.diarioRealTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.diarioDiffTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumPlanPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumRealPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumDiffPico)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumPlanTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumRealTotal)}</td>
        <td style="text-align:right;">${formatNumExcel(row.acumDiffTotal)}</td>
        <td></td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
  <meta charset="utf-8" />
  <style>
    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 11pt; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 8px; white-space: nowrap; }
    .grp { background: #084685; color: #ffffff; font-weight: bold; text-align: center; }
    .sub { background: #e2e8f0; color: #0f172a; font-weight: bold; text-align: center; }
    .tot { background: #f1f5f9; font-weight: bold; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="24" style="font-size:13pt;font-weight:bold;border:none;">
        EAAAM · Bitácora de Control de Energía Eléctrica — ${escapeHtmlCell(service.nombreServicio)} (Folio ${escapeHtmlCell(service.folio)})
      </td>
    </tr>
    <tr>
      <td colspan="24" style="font-size:10pt;color:#475569;border:none;">
        Municipio: ${escapeHtmlCell(service.municipio)} | Ruta: ${escapeHtmlCell(service.ruta)} | Tarifa: ${escapeHtmlCell(service.tarifa)} | Período: ${escapeHtmlCell(periodLabel)}
      </td>
    </tr>
    <tr>
      <th class="grp" colspan="5">INFORMACIÓN Y LECTURAS DEL CONTADOR</th>
      <th class="grp" colspan="5">CONSUMO DIARIO</th>
      <th class="grp" colspan="1">PÉRDIDAS</th>
      <th class="grp" colspan="3">CONSUMO DIARIO PICO</th>
      <th class="grp" colspan="3">CONSUMO DIARIO TOTAL</th>
      <th class="grp" colspan="3">CONSUMO ACUMULADO PICO</th>
      <th class="grp" colspan="3">CONSUMO ACUMULADO TOTAL</th>
      <th class="grp" colspan="1">INFORMACIÓN COMPLEMENTARIA</th>
    </tr>
    <tr>
      <th class="sub">Fecha</th>
      <th class="sub">PICO</th>
      <th class="sub">DIA</th>
      <th class="sub">MAD</th>
      <th class="sub">REACT</th>
      <th class="sub">PICO</th>
      <th class="sub">DIA</th>
      <th class="sub">MAD</th>
      <th class="sub">TOTAL</th>
      <th class="sub">REACT</th>
      <th class="sub">Pérdidas de Transformación</th>
      <th class="sub">Plan Pico</th>
      <th class="sub">Real Pico</th>
      <th class="sub">Plan - Real</th>
      <th class="sub">Plan</th>
      <th class="sub">Real</th>
      <th class="sub">Plan - Real</th>
      <th class="sub">Plan Pico</th>
      <th class="sub">Real Pico</th>
      <th class="sub">Plan - Real</th>
      <th class="sub">Plan</th>
      <th class="sub">Real</th>
      <th class="sub">Plan - Real</th>
      <th class="sub">FP</th>
    </tr>
    ${bodyRowsHtml}
    <tr class="tot">
      <td style="text-align:left;">TOTAL PERÍODO</td>
      <td></td><td></td><td></td><td></td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoDia)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoMadrugada)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoReactivo)}</td>
      <td></td>
      <td style="text-align:right;">${formatNumExcel(totals.totalPlanPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.diffDiarioPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.totalPlanTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.consumoTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.diffDiarioTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumPlanPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumRealPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumDiffPico)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumPlanTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumRealTotal)}</td>
      <td style="text-align:right;">${formatNumExcel(totals.lastAcumDiffTotal)}</td>
      <td></td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob([`\uFEFF${html}`], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `eaaam_bitacora_${safeName || service.folio || 'servicio'}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function renderValueCell(
  value: number | null,
  options?: { highlight?: boolean; diff?: boolean; pendingLabel?: string }
) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className="text-slate-300" title={options?.pendingLabel}>
        —
      </span>
    );
  }
  const colorClass = options?.diff
    ? value < 0
      ? 'text-red-700 font-semibold'
      : 'text-emerald-700 font-semibold'
    : options?.highlight
      ? 'font-semibold text-slate-900'
      : 'text-slate-700';

  return <span className={colorClass}>{formatNumber(value)}</span>;
}

export function BitacoraElectricaView({
  services,
  readings,
  servicePlans,
  readOnly = false,
  onOpenNewReading,
  onGoToPlans,
  onGoToMasterCatalog,
  onNotify,
}: BitacoraElectricaViewProps) {
  const defaultServiceId = useMemo(() => {
    const withReadings = services.find((s) =>
      readings.some((r) => r.servicioId === s.id)
    );
    return withReadings?.id ?? services[0]?.id ?? '';
  }, [services, readings]);

  const [selectedServiceId, setSelectedServiceId] = useState('');

  const activeServiceId = services.some((s) => s.id === selectedServiceId)
    ? selectedServiceId
    : defaultServiceId;

  const activeService = useMemo(
    () => services.find((s) => s.id === activeServiceId) ?? null,
    [services, activeServiceId]
  );

  const currentYearStr = String(new Date().getFullYear());
  const currentMonthStr = String(new Date().getMonth() + 1).padStart(2, '0');

  const serviceYears = useMemo(() => {
    const years = new Set<string>([currentYearStr]);
    readings
      .filter((r) => r.servicioId === activeServiceId)
      .forEach((r) => {
        if (/^\d{4}/.test(r.fecha)) years.add(r.fecha.slice(0, 4));
      });
    return Array.from(years).sort().reverse();
  }, [currentYearStr, readings, activeServiceId]);

  const [yearFilter, setYearFilter] = useState(() => String(new Date().getFullYear()));
  const [monthFilter, setMonthFilter] = useState(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateSearch, setDateSearch] = useState('');
  const [resetMode, setResetMode] = useState<BitacoraResetMode>('monthly');
  const [integrityOpen, setIntegrityOpen] = useState(false);

  const effectiveYearFilter =
    yearFilter === 'all' || serviceYears.includes(yearFilter) ? yearFilter : 'all';

  const hasPeriodOrSearchFilters =
    effectiveYearFilter !== currentYearStr ||
    monthFilter !== currentMonthStr ||
    dateFrom !== '' ||
    dateTo !== '' ||
    dateSearch.trim() !== '';

  const resetFilters = () => {
    setYearFilter(currentYearStr);
    setMonthFilter(currentMonthStr);
    setDateFrom('');
    setDateTo('');
    setDateSearch('');
  };

  const planByDate = useMemo(
    () =>
      buildServiceMonthlyPlanByDateMap({
        servicioId: activeServiceId,
        servicePlans,
      }),
    [activeServiceId, servicePlans]
  );

  const bitacora = useMemo(
    () =>
      buildServiceBitacora({
        readings,
        servicioId: activeServiceId,
        planByDate,
        resetMode,
        yearFilter: effectiveYearFilter,
        monthFilter: effectiveYearFilter === 'all' ? 'all' : monthFilter,
        dateFrom,
        dateTo,
        dateSearch,
      }),
    [
      readings,
      activeServiceId,
      planByDate,
      resetMode,
      effectiveYearFilter,
      monthFilter,
      dateFrom,
      dateTo,
      dateSearch,
    ]
  );

  const periodLabel = useMemo(() => {
    const parts: string[] = [];
    if (effectiveYearFilter === 'all') {
      parts.push('Todos los años');
    } else if (monthFilter === 'all') {
      parts.push(`Año ${effectiveYearFilter}`);
    } else {
      const monthName = MONTHS_ES.find((m) => m.value === monthFilter)?.label ?? monthFilter;
      parts.push(`${monthName} ${effectiveYearFilter}`);
    }
    if (dateFrom || dateTo) {
      parts.push(`Rango ${dateFrom || '...'} a ${dateTo || '...'}`);
    }
    if (dateSearch.trim()) {
      parts.push(`Fecha "${dateSearch.trim()}"`);
    }
    return parts.join(' · ');
  }, [effectiveYearFilter, monthFilter, dateFrom, dateTo, dateSearch]);

  const anomalyCount =
    bitacora.integrity.duplicateDates.length +
    bitacora.integrity.negativeReadingEvents.length +
    bitacora.integrity.incompleteReadingDates.length +
    bitacora.integrity.missingCalendarGaps.length +
    (bitacora.integrity.accumulationConsistencyOk ? 0 : 1) +
    (bitacora.integrity.consumptionEquationOk ? 0 : 1);

  const handleExportExcel = () => {
    if (!activeService || bitacora.rows.length === 0) {
      onNotify(
        'Sin datos para exportar',
        'El servicio y período seleccionados no contienen registros de bitácora.',
        'warning'
      );
      return;
    }

    downloadBitacoraExcelXls({
      service: activeService,
      rows: bitacora.rows,
      periodLabel,
      totals: {
        consumoPico: bitacora.summary.totalConsumoPico,
        consumoDia: bitacora.summary.totalConsumoDia,
        consumoMadrugada: bitacora.summary.totalConsumoMadrugada,
        consumoTotal: bitacora.summary.totalConsumoActivo,
        consumoReactivo: bitacora.summary.totalConsumoReactivo,
        totalPlanPico: bitacora.summary.totalPlanPico,
        totalPlanTotal: bitacora.summary.totalPlanTotal,
        diffDiarioPico: bitacora.summary.diffDiarioPico,
        diffDiarioTotal: bitacora.summary.diffDiarioTotal,
        lastAcumPlanPico: bitacora.summary.lastAcumPlanPico,
        lastAcumRealPico: bitacora.summary.lastAcumRealPico,
        lastAcumDiffPico: bitacora.summary.lastAcumDiffPico,
        lastAcumPlanTotal: bitacora.summary.lastAcumPlanTotal,
        lastAcumRealTotal: bitacora.summary.lastAcumRealTotal,
        lastAcumDiffTotal: bitacora.summary.lastAcumDiffTotal,
      },
    });

    onNotify(
      'Bitácora exportada',
      `Se descargó la bitácora de ${activeService.nombreServicio} compatible con Excel (8 grupos y 24 columnas).`,
      'success'
    );
  };

  if (services.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <FileSpreadsheet className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
        <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
          No hay servicios eléctricos registrados
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
          Registra al menos un servicio eléctrico en Generales y captura sus autolecturas para
          visualizar su Bitácora diaria y acumulada.
        </p>
        <button
          type="button"
          onClick={onGoToMasterCatalog}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          Ir a Servicios Eléctricos
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra de filtros, búsqueda y acciones */}
      <div className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Servicio eléctrico para Bitácora"
              value={activeServiceId}
              onChange={(e) => setSelectedServiceId(e.target.value)}
              className="min-w-[240px] max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombreServicio} · Folio {s.folio} ({s.municipio})
                </option>
              ))}
            </select>

            <select
              aria-label="Año de Bitácora"
              value={effectiveYearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="all">Todos los años</option>
              {serviceYears.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>

            <select
              aria-label="Mes de Bitácora"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              disabled={effectiveYearFilter === 'all'}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="all">Todos los meses</option>
              {MONTHS_ES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Reinicio de acumulados"
              value={resetMode}
              onChange={(e) => setResetMode(e.target.value as BitacoraResetMode)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              title="Define cuándo se reinician las columnas de consumo acumulado"
            >
              <option value="monthly">Acumulado mensual</option>
              <option value="annual">Acumulado anual</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onGoToPlans}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <CalendarRange className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Planes de energía
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Exportar Excel
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Imprimir
            </button>

            {!readOnly && activeService && requiresManualAutolectura(activeService) && (
              <button
                type="button"
                onClick={() => onOpenNewReading(activeService.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Nueva autolectura
              </button>
            )}
            {activeService && !requiresManualAutolectura(activeService) && (() => {
              const estado = getServicioEstadoMetro(activeService);
              const isAuto = isAutoMaintainedEstadoMetro(estado);
              return (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                  {getServicioEstadoMetroLabel(estado)} ·{' '}
                  {isAuto ? 'Retención diaria automática' : 'Sin lectura diaria obligatoria'}
                </span>
              );
            })()}
          </div>
        </div>

        {/* Filtros por período exacto y búsqueda por fecha */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Buscar por fecha"
              placeholder="Buscar por fecha (ej. 2026-04-15)..."
              value={dateSearch}
              onChange={(e) => setDateSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 font-mono text-xs text-slate-800 placeholder:font-sans placeholder:text-slate-400"
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Desde:</span>
            <input
              type="date"
              aria-label="Fecha desde"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
            />
          </label>

          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Hasta:</span>
            <input
              type="date"
              aria-label="Fecha hasta"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
            />
          </label>

          {hasPeriodOrSearchFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Panel de Validaciones Matemáticas y Control de Integridad */}
      {activeService && bitacora.rows.length > 0 && (
        <div className="no-print overflow-hidden rounded-xl border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setIntegrityOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs hover:bg-slate-50"
          >
            <div className="flex flex-wrap items-center gap-2">
              {anomalyCount > 0 ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              )}
              <span className="font-semibold text-slate-900">
                Control de integridad matemática y lecturas
              </span>
              {anomalyCount > 0 ? (
                <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                  {anomalyCount} observación{anomalyCount === 1 ? '' : 'es'} detectada
                  {anomalyCount === 1 ? '' : 's'}
                </span>
              ) : (
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                  Consistencia verificada ({bitacora.summary.closedDays} días cerrados
                  {bitacora.summary.pendingDays > 0
                    ? `, ${bitacora.summary.pendingDays} pendiente de cierre`
                    : ''}
                  )
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              {integrityOpen ? 'Ocultar detalle' : 'Ver auditoría'}
              {integrityOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </span>
          </button>

          {integrityOpen && (
            <div className="grid grid-cols-1 gap-3 border-t border-slate-200 bg-slate-50/70 p-4 text-xs md:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="font-semibold text-slate-900">1. Ecuaciones y servicio único</p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        bitacora.integrity.singleServiceOnlyOk ? 'text-emerald-600' : 'text-red-600'
                      }`}
                      aria-hidden="true"
                    />
                    Aislamiento de servicio: {bitacora.integrity.singleServiceOnlyOk ? 'Correcto' : 'Error detectado'}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        bitacora.integrity.consumptionEquationOk ? 'text-emerald-600' : 'text-red-600'
                      }`}
                      aria-hidden="true"
                    />
                    Consumo Total = Pico + Día + Mad.:{' '}
                    {bitacora.integrity.consumptionEquationOk ? 'Verificado' : 'Inconsistencia'}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        bitacora.integrity.accumulationConsistencyOk
                          ? 'text-emerald-600'
                          : 'text-red-600'
                      }`}
                      aria-hidden="true"
                    />
                    Acumulados vs suma diaria:{' '}
                    {bitacora.integrity.accumulationConsistencyOk ? 'Exacto' : 'Descuadre'}
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="font-semibold text-slate-900">2. Anomalías de secuencia y lecturas</p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                  <li>
                    Fechas duplicadas:{' '}
                    <strong className="font-mono text-slate-800">
                      {bitacora.integrity.duplicateDates.length > 0
                        ? bitacora.integrity.duplicateDates.join(', ')
                        : 'Ninguna'}
                    </strong>
                  </li>
                  <li>
                    Saltos sin lectura intermedia:{' '}
                    <strong className="font-mono text-slate-800">
                      {bitacora.integrity.missingCalendarGaps.length > 0
                        ? bitacora.integrity.missingCalendarGaps
                            .map((g) => `${g.fromFecha}→${g.toFecha} (${g.missingDays}d)`)
                            .join('; ')
                        : 'Secuencia continua'}
                    </strong>
                  </li>
                  <li>
                    Lecturas decrecientes:{' '}
                    <strong className="font-mono text-slate-800">
                      {bitacora.integrity.negativeReadingEvents.length > 0
                        ? bitacora.integrity.negativeReadingEvents
                            .map((e) => `${e.fecha} (${e.registers.join('/')})`)
                            .join('; ')
                        : 'Ninguna'}
                    </strong>
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="font-semibold text-slate-900">3. Pendientes de cierre y definiciones</p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                  <li>
                    Sin lectura del día siguiente:{' '}
                    <strong className="font-mono text-slate-800">
                      {bitacora.integrity.pendingNextReadingDates.length > 0
                        ? bitacora.integrity.pendingNextReadingDates.join(', ')
                        : 'Ninguna'}
                    </strong>
                  </li>
                  <li>
                    Planes energéticos sin asignar:{' '}
                    <strong className="font-mono text-slate-800">
                      {bitacora.integrity.missingPlanRowsCount} de {bitacora.summary.totalRows} filas
                    </strong>
                  </li>
                  <li>
                    Pérdidas de Transformación y FP:{' '}
                    <strong className="text-slate-700">
                      Vacías y excluidas por definición ({bitacora.integrity.pendingLossesRowsCount}{' '}
                      filas)
                    </strong>
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Área imprimible: Ficha de servicio + Resumen + Matriz 24 columnas */}
      <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white">
        {activeService && (
          <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Bitácora · Control diario y acumulado de energía eléctrica ({periodLabel})
                </p>
                <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                  {activeService.nombreServicio}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {activeService.municipio} · Ruta{' '}
                  <span className="font-mono font-medium text-slate-800">{activeService.ruta}</span>{' '}
                  · Folio{' '}
                  <span className="font-mono font-medium text-slate-800">{activeService.folio}</span>{' '}
                  · Tarifa{' '}
                  <span className="font-mono font-medium text-slate-800">{activeService.tarifa}</span>{' '}
                  · Demanda{' '}
                  <span className="font-mono font-medium text-slate-800">
                    {formatNumber(activeService.demandaContratada)} kW
                  </span>
                  {activeService.numeroMetroActivo ? (
                    <>
                      {' '}
                      · Metro{' '}
                      <span className="font-mono font-medium text-slate-800">
                        {activeService.numeroMetroActivo}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>

              {/* Resumen diario, acumulado y cumplimiento del plan */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] text-slate-500">Resumen consumo diario</p>
                  <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700">
                    Total: {formatNumber(bitacora.summary.totalConsumoActivo)} kWh
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                    P: {formatNumber(bitacora.summary.totalConsumoPico)} · D:{' '}
                    {formatNumber(bitacora.summary.totalConsumoDia)} · M:{' '}
                    {formatNumber(bitacora.summary.totalConsumoMadrugada)}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] text-slate-500">
                    Resumen acumulado ({resetMode === 'monthly' ? 'Mensual' : 'Anual'})
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {bitacora.summary.lastAcumRealTotal !== null
                      ? `${formatNumber(bitacora.summary.lastAcumRealTotal)} kWh`
                      : 'Sin cierre'}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                    Acum. Pico:{' '}
                    {bitacora.summary.lastAcumRealPico !== null
                      ? `${formatNumber(bitacora.summary.lastAcumRealPico)} kWh`
                      : '—'}{' '}
                    · React: {formatNumber(bitacora.summary.totalConsumoReactivo)}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] text-slate-500">Cumplimiento Plan Pico</p>
                  {bitacora.summary.totalPlanPico !== null ? (
                    <>
                      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                        {bitacora.summary.cumplimientoPicoPct !== null
                          ? `${formatNumber(bitacora.summary.cumplimientoPicoPct)}%`
                          : '—'}{' '}
                        <span
                          className={
                            (bitacora.summary.diffDiarioPico ?? 0) < 0
                              ? 'text-red-700'
                              : 'text-emerald-700'
                          }
                        >
                          ({(bitacora.summary.diffDiarioPico ?? 0) >= 0 ? '+' : ''}
                          {formatNumber(bitacora.summary.diffDiarioPico)})
                        </span>
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                        Plan: {formatNumber(bitacora.summary.totalPlanPico)} vs Real:{' '}
                        {formatNumber(bitacora.summary.totalConsumoPico)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-0.5 text-xs font-medium text-slate-400">
                        Plan Pico pendiente
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                        Real Pico: {formatNumber(bitacora.summary.totalConsumoPico)} kWh
                      </p>
                    </>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] text-slate-500">Cumplimiento Plan Total</p>
                  {bitacora.summary.totalPlanTotal !== null ? (
                    <>
                      <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900">
                        {bitacora.summary.cumplimientoTotalPct !== null
                          ? `${formatNumber(bitacora.summary.cumplimientoTotalPct)}%`
                          : '—'}{' '}
                        <span
                          className={
                            (bitacora.summary.diffDiarioTotal ?? 0) < 0
                              ? 'text-red-700'
                              : 'text-emerald-700'
                          }
                        >
                          ({(bitacora.summary.diffDiarioTotal ?? 0) >= 0 ? '+' : ''}
                          {formatNumber(bitacora.summary.diffDiarioTotal)})
                        </span>
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                        Plan: {formatNumber(bitacora.summary.totalPlanTotal)} vs Real:{' '}
                        {formatNumber(bitacora.summary.totalConsumoActivo)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-0.5 text-xs font-medium text-slate-400">
                        Plan Total pendiente
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                        Cierres: {bitacora.summary.closedDays} / {bitacora.summary.totalRows} días
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {bitacora.summary.negativeDays > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  Se detectó {bitacora.summary.negativeDays} registro
                  {bitacora.summary.negativeDays === 1 ? '' : 's'} donde la lectura siguiente es
                  menor que la actual. Revisa y corrige la lectura en Autolecturas para completar el
                  cálculo diario.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Tabla de 8 grupos y 24 columnas */}
        <div className="workspace-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              {/* Nivel 1: 8 grupos jerárquicos */}
              <tr className="text-[10px] font-bold uppercase tracking-wider text-white">
                <th
                  colSpan={5}
                  className="border-b border-r-2 border-white/25 bg-[#084685] px-3 py-2 text-center"
                >
                  1. Información y lecturas del contador
                </th>
                <th
                  colSpan={5}
                  className="border-b border-r-2 border-white/25 bg-[#0B5CAD] px-3 py-2 text-center"
                >
                  2. Consumo diario
                </th>
                <th
                  colSpan={1}
                  className="border-b border-r-2 border-white/25 bg-slate-700 px-3 py-2 text-center"
                >
                  3. Pérdidas
                </th>
                <th
                  colSpan={3}
                  className="border-b border-r-2 border-white/25 bg-[#0B5CAD] px-3 py-2 text-center"
                >
                  4. Consumo diario pico
                </th>
                <th
                  colSpan={3}
                  className="border-b border-r-2 border-white/25 bg-[#084685] px-3 py-2 text-center"
                >
                  5. Consumo diario total
                </th>
                <th
                  colSpan={3}
                  className="border-b border-r-2 border-white/25 bg-[#0B5CAD] px-3 py-2 text-center"
                >
                  6. Consumo acumulado pico
                </th>
                <th
                  colSpan={3}
                  className="border-b border-r-2 border-white/25 bg-[#084685] px-3 py-2 text-center"
                >
                  7. Consumo acumulado total
                </th>
                <th
                  colSpan={1}
                  className="border-b border-slate-600 bg-slate-700 px-3 py-2 text-center"
                >
                  8. Información complementaria
                </th>
              </tr>

              {/* Nivel 2: 24 columnas exactas */}
              <tr className="border-b border-slate-300 bg-slate-100 text-[10px] font-semibold text-slate-700">
                {/* Grupo 1 (1-5) */}
                <th className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-2.5 text-left whitespace-nowrap">
                  Fecha
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  PICO
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  DIA
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  MAD
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  REACT
                </th>

                {/* Grupo 2 (6-10) */}
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  PICO
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  DIA
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  MAD
                </th>
                <th className="border-r border-slate-200 bg-slate-200/60 px-2.5 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                  TOTAL
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  REACT
                </th>

                {/* Grupo 3 (11) */}
                <th className="border-r-2 border-slate-300 bg-slate-50 px-3 py-2.5 text-center whitespace-nowrap">
                  Pérdidas de Transformación
                </th>

                {/* Grupo 4 (12-14) */}
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan Pico
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Real Pico
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan - Real
                </th>

                {/* Grupo 5 (15-17) */}
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Real
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan - Real
                </th>

                {/* Grupo 6 (18-20) */}
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan Pico
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Real Pico
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan - Real
                </th>

                {/* Grupo 7 (21-23) */}
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan
                </th>
                <th className="border-r border-slate-200 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Real
                </th>
                <th className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right whitespace-nowrap">
                  Plan - Real
                </th>

                {/* Grupo 8 (24) */}
                <th className="bg-slate-50 px-3 py-2.5 text-center whitespace-nowrap">
                  FP
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {bitacora.rows.length === 0 ? (
                <tr>
                  <td colSpan={24} className="px-6 py-10 text-center text-xs text-slate-500">
                    No existen autolecturas registradas para este servicio en {periodLabel}.
                  </td>
                </tr>
              ) : (
                bitacora.rows.map((row) => {
                  const hasGap = row.dayGap !== null && row.dayGap > 1;
                  const pendingTooltip =
                    row.nextReadingFecha === null
                      ? 'Pendiente de lectura del día siguiente para cerrar consumo'
                      : row.isMeterReplacementToNext
                        ? `Cierre del medidor previo al cambio de metro del ${row.nextReadingFecha}`
                        : row.hasNegativeConsumption
                          ? 'Lectura siguiente menor que la lectura actual'
                          : undefined;

                  return (
                    <tr
                      key={row.readingId}
                      className={`hover:bg-blue-50/40 ${
                        row.hasNegativeConsumption ? 'bg-amber-50/40' : 'bg-white'
                      }`}
                    >
                      {/* 1. Fecha (sticky) */}
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-inherit px-3 py-2 font-mono font-medium tabular-nums text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{row.fecha}</span>
                          {row.autoGenerada && (
                            <span
                              title="Lectura generada automáticamente manteniendo la última lectura"
                              className="rounded bg-blue-100 px-1 py-0.5 text-[9px] font-semibold text-blue-800"
                            >
                              Auto
                            </span>
                          )}
                          {row.cambioMetro && (
                            <span
                              title="Inicio de serie con metro nuevo"
                              className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-semibold text-emerald-800"
                            >
                              Metro nuevo
                            </span>
                          )}
                          {hasGap && (
                            <span
                              title={`Siguiente lectura registrada el ${row.nextReadingFecha} (${row.dayGap} días después)`}
                              className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800"
                            >
                              +{row.dayGap}d
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 2-5. Lecturas del contador */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                        {formatNumber(row.lecturaPico)}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                        {formatNumber(row.lecturaDia)}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                        {formatNumber(row.lecturaMadrugada)}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums text-slate-800">
                        {formatNumber(row.lecturaReactivo)}
                      </td>

                      {/* 6-10. Consumo diario */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.consumoPico, { pendingLabel: pendingTooltip })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.consumoDia, { pendingLabel: pendingTooltip })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.consumoMadrugada, { pendingLabel: pendingTooltip })}
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/70 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.consumoTotal, {
                          highlight: true,
                          pendingLabel: pendingTooltip,
                        })}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.consumoReactivo, { pendingLabel: pendingTooltip })}
                      </td>

                      {/* 11. Pérdidas de Transformación (SIEMPRE vacía) */}
                      <td className="border-r-2 border-slate-300 bg-slate-50/40 px-2.5 py-2" />

                      {/* 12-14. Consumo diario pico */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioPlanPico, {
                          pendingLabel: 'Pendiente de definición en Planes de energía',
                        })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioRealPico, { pendingLabel: pendingTooltip })}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioDiffPico, { diff: true })}
                      </td>

                      {/* 15-17. Consumo diario total */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioPlanTotal, {
                          pendingLabel: 'Pendiente de definición en Planes de energía',
                        })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioRealTotal, {
                          highlight: true,
                          pendingLabel: pendingTooltip,
                        })}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.diarioDiffTotal, { diff: true })}
                      </td>

                      {/* 18-20. Consumo acumulado pico */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumPlanPico, {
                          pendingLabel: 'Pendiente de definición en Planes de energía',
                        })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumRealPico, { pendingLabel: pendingTooltip })}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumDiffPico, { diff: true })}
                      </td>

                      {/* 21-23. Consumo acumulado total */}
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumPlanTotal, {
                          pendingLabel: 'Pendiente de definición en Planes de energía',
                        })}
                      </td>
                      <td className="border-r border-slate-100 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumRealTotal, {
                          highlight: true,
                          pendingLabel: pendingTooltip,
                        })}
                      </td>
                      <td className="border-r-2 border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                        {renderValueCell(row.acumDiffTotal, { diff: true })}
                      </td>

                      {/* 24. FP (SIEMPRE vacía) */}
                      <td className="bg-slate-50/40 px-2.5 py-2" />
                    </tr>
                  );
                })
              )}
            </tbody>

            {bitacora.rows.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-100 font-mono text-[11px] font-bold tabular-nums text-slate-900">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-2.5 text-left font-sans">
                    TOTAL PERÍODO
                  </td>
                  {/* 2-5 Lecturas no se suman */}
                  <td className="border-r border-slate-200 px-2.5 py-2.5" />
                  <td className="border-r border-slate-200 px-2.5 py-2.5" />
                  <td className="border-r border-slate-200 px-2.5 py-2.5" />
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5" />
                  {/* 6-10 Sumas de consumo diario */}
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoPico)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoDia)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoMadrugada)}
                  </td>
                  <td className="border-r border-slate-200 bg-slate-200/70 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoActivo)}
                  </td>
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoReactivo)}
                  </td>
                  {/* 11 Pérdidas vacía */}
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5" />
                  {/* 12-14 Diario Pico */}
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.totalPlanPico)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoPico)}
                  </td>
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.diffDiarioPico, { diff: true })}
                  </td>
                  {/* 15-17 Diario Total */}
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.totalPlanTotal)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {formatNumber(bitacora.summary.totalConsumoActivo)}
                  </td>
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.diffDiarioTotal, { diff: true })}
                  </td>
                  {/* 18-23 Acumulados */}
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.lastAcumPlanPico)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {bitacora.summary.lastAcumRealPico !== null
                      ? formatNumber(bitacora.summary.lastAcumRealPico)
                      : '—'}
                  </td>
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.lastAcumDiffPico, { diff: true })}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.lastAcumPlanTotal)}
                  </td>
                  <td className="border-r border-slate-200 px-2.5 py-2.5 text-right">
                    {bitacora.summary.lastAcumRealTotal !== null
                      ? formatNumber(bitacora.summary.lastAcumRealTotal)
                      : '—'}
                  </td>
                  <td className="border-r-2 border-slate-300 px-2.5 py-2.5 text-right">
                    {renderValueCell(bitacora.summary.lastAcumDiffTotal, { diff: true })}
                  </td>
                  {/* 24 FP vacía */}
                  <td className="px-2.5 py-2.5" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Nota operativa al pie */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-[11px] text-slate-500">
          Consumo diario calculado directamente desde Autolecturas (lectura del día siguiente −
          lectura del día actual). Las columnas <strong>Pérdidas de Transformación</strong> y{' '}
          <strong>FP</strong> se mantienen vacías y excluidas del cálculo real hasta su definición;
          las columnas de <strong>Plan</strong> se alimentan automáticamente desde{' '}
          <strong>Planes de energía</strong> (plan mensual del servicio prorrateado entre los días
          del mes).
        </div>
      </div>
    </div>
  );
}
