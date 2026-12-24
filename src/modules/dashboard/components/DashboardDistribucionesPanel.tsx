import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  Fuel,
  Layers,
  Truck,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import {
  computeDistribucionesDashboardStats,
  SPANISH_MONTHS,
} from '../../../services/distribucionesEngine';
import type { ModuleId, SubmoduleId } from '../../../types/navigation';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';
import { DistribucionesCharts } from '../../distribuciones/components/DistribucionesCharts';

interface DashboardDistribucionesPanelProps {
  canOpenModule: boolean;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardDistribucionesPanel({
  canOpenModule,
  onNavigate,
}: DashboardDistribucionesPanelProps) {
  const { catalogs, fuelMovements, distribuciones } = useAppData();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(() => currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(
    () => new Date().getMonth() + 1
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    distribuciones.plans.forEach((p) => {
      if (Number.isInteger(p.year)) years.add(p.year);
    });
    distribuciones.distributions.forEach((d) => {
      if (Number.isInteger(d.year)) years.add(d.year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, distribuciones.distributions, distribuciones.plans]);

  const activePeriodLabel =
    selectedMonth === 'all'
      ? `Año ${selectedYear}`
      : `${SPANISH_MONTHS[selectedMonth - 1]} ${selectedYear}`;

  const dashboardStats = useMemo(
    () =>
      computeDistribucionesDashboardStats({
        year: selectedYear,
        month: selectedMonth,
        plans: distribuciones.plans,
        assignments: distribuciones.assignments,
        distributions: distribuciones.distributions,
        details: distribuciones.details,
        fuelMovements,
        catalogs,
        auxiliary: distribuciones.auxiliary,
      }),
    [
      catalogs,
      distribuciones.assignments,
      distribuciones.auxiliary,
      distribuciones.details,
      distribuciones.distributions,
      distribuciones.plans,
      fuelMovements,
      selectedMonth,
      selectedYear,
    ]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Año de distribuciones"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                Año {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Mes de distribuciones"
            value={selectedMonth}
            onChange={(e) =>
              setSelectedMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">Todos los meses</option>
            {SPANISH_MONTHS.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('distribuciones', 'dist_panel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Distribuciones</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* 8 KPIs compactos */}
      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        <KpiCard
          compact
          title="Total planificado"
          value={`${formatNumber(dashboardStats.totalPlanificadoLitros)} L`}
          meta={`Importe ref.: ${formatMoney(dashboardStats.totalPlanificadoCup)}`}
          icon={FileSpreadsheet}
        />
        <KpiCard
          compact
          title="Total asignado"
          value={`${formatNumber(dashboardStats.totalAsignadoLitros)} L`}
          meta={`Importe ref.: ${formatMoney(dashboardStats.totalAsignadoCup)}`}
          icon={Layers}
        />
        <KpiCard
          compact
          title="Total distribuido"
          value={`${formatNumber(dashboardStats.totalDistribuidoLitros)} L`}
          meta={`Importe real: ${formatMoney(dashboardStats.totalDistribuidoCup)}`}
          icon={Fuel}
        />
        <KpiCard
          compact
          title="Total pendiente"
          value={`${formatNumber(dashboardStats.totalPendienteLitros)} L`}
          meta={`Saldo CUP: ${formatMoney(dashboardStats.totalPendienteCup)}`}
          icon={ClipboardCheck}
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
                  Plan: {formatNumber(f.planificadoLitros)} L · Importe:{' '}
                  {formatMoney(f.distribuidoCup)}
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
            Alertas de integridad ({dashboardStats.integrityWarnings.length})
          </div>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px]">
            {dashboardStats.integrityWarnings.slice(0, 4).map((w) => (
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
  );
}
