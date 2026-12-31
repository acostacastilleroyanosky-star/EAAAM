import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Gauge,
  Zap,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import { SPANISH_MONTHS } from '../../../services/distribucionesEngine';
import { computeServiceReadingChain } from '../../../services/electricidadEngine';
import { requiresManualAutolectura } from '../../../types/generales';
import type { ModuleId, SubmoduleId } from '../../../types/navigation';
import { formatNumber } from '../../../utils/numberFormat';
import { ElectricidadDashboardCharts } from '../../electricidad/components/ElectricidadDashboardCharts';

interface DashboardElectricidadPanelProps {
  canOpenModule: boolean;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardElectricidadPanel({
  canOpenModule,
  onNavigate,
}: DashboardElectricidadPanelProps) {
  const { catalogs, electricidadReadings, electricidadPlanes } = useAppData();
  const services = catalogs.servicios_electricos;

  const currentYear = new Date().getFullYear();
  const [dashMunicipio, setDashMunicipio] = useState('todos');
  const [dashServiceId, setDashServiceId] = useState('todos');
  const [dashYear, setDashYear] = useState(() => String(currentYear));
  const [dashMonth, setDashMonth] = useState(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );

  const municipios = useMemo(
    () =>
      Array.from(new Set(services.map((s) => s.municipio).filter(Boolean))).sort(),
    [services]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([currentYear]);
    electricidadReadings.forEach((r) => {
      const y = Number(r.fecha.slice(0, 4));
      if (Number.isInteger(y) && y > 1990) yrs.add(y);
    });
    electricidadPlanes.monthlyPlans.forEach((p) => {
      if (Number.isInteger(p.year)) yrs.add(p.year);
    });
    return Array.from(yrs).sort((a, b) => b - a);
  }, [currentYear, electricidadPlanes.monthlyPlans, electricidadReadings]);

  const stats = useMemo(() => {
    const filteredServices = services.filter((s) => {
      if (dashMunicipio !== 'todos' && s.municipio !== dashMunicipio) return false;
      if (dashServiceId !== 'todos' && s.id !== dashServiceId) return false;
      return true;
    });
    const filteredServiceIds = new Set(filteredServices.map((s) => s.id));

    const periodReadings = electricidadReadings.filter((r) => {
      if (!filteredServiceIds.has(r.servicioId)) return false;
      if (dashYear !== 'all' && !r.fecha.startsWith(dashYear)) return false;
      if (
        dashYear !== 'all' &&
        dashMonth !== 'all' &&
        r.fecha.slice(5, 7) !== dashMonth
      ) {
        return false;
      }
      return true;
    });

    const servicesWithReadingsSet = new Set(periodReadings.map((r) => r.servicioId));
    const pendingServices = filteredServices.filter(
      (s) => requiresManualAutolectura(s) && !servicesWithReadingsSet.has(s.id)
    );

    // Consumo real del período filtrado desde las cadenas por servicio
    let totalConsumoKwh = 0;
    filteredServices.forEach((svc) => {
      const chain = computeServiceReadingChain(electricidadReadings, svc.id);
      chain.forEach((item) => {
        if (dashYear !== 'all' && !item.fecha.startsWith(dashYear)) return;
        if (
          dashYear !== 'all' &&
          dashMonth !== 'all' &&
          item.fecha.slice(5, 7) !== dashMonth
        ) {
          return;
        }
        if (
          item.variation.deltaActivaTotal !== null &&
          item.variation.deltaActivaTotal >= 0
        ) {
          totalConsumoKwh += item.variation.deltaActivaTotal;
        }
      });
    });

    // Plan asignado si existe para el período
    let planPeriodoKwh = 0;
    if (dashYear !== 'all') {
      const yNum = Number(dashYear);
      if (dashMunicipio === 'todos' && dashServiceId === 'todos') {
        planPeriodoKwh = electricidadPlanes.monthlyPlans
          .filter(
            (mp) =>
              mp.year === yNum &&
              (dashMonth === 'all' || mp.month === Number(dashMonth))
          )
          .reduce((acc, mp) => acc + mp.planMensualAsignado, 0);
      } else {
        planPeriodoKwh = electricidadPlanes.servicePlans
          .filter(
            (sp) =>
              sp.year === yNum &&
              filteredServiceIds.has(sp.servicioId) &&
              (dashMonth === 'all' || sp.month === Number(dashMonth))
          )
          .reduce((acc, sp) => acc + sp.planTotal, 0);
      }
    }

    return {
      totalServices: filteredServices.length,
      coveredServices: servicesWithReadingsSet.size,
      pendingServices,
      readingsCount: periodReadings.length,
      totalConsumoKwh: Math.round(totalConsumoKwh * 100) / 100,
      planPeriodoKwh: Math.round(planPeriodoKwh * 100) / 100,
    };
  }, [
    dashMonth,
    dashMunicipio,
    dashServiceId,
    dashYear,
    electricidadPlanes.monthlyPlans,
    electricidadPlanes.servicePlans,
    electricidadReadings,
    services,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por municipio eléctrico"
            value={dashMunicipio}
            onChange={(e) => {
              setDashMunicipio(e.target.value);
              setDashServiceId('todos');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="todos">Todos los municipios</option>
            {municipios.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por servicio eléctrico"
            value={dashServiceId}
            onChange={(e) => setDashServiceId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
          >
            <option value="all">Todos los años</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                Año {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Mes eléctrico"
            value={dashMonth}
            onChange={(e) => setDashMonth(e.target.value)}
            disabled={dashYear === 'all'}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="all">Todos los meses</option>
            {SPANISH_MONTHS.map((label, idx) => {
              const val = String(idx + 1).padStart(2, '0');
              return (
                <option key={val} value={val}>
                  {label}
                </option>
              );
            })}
          </select>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('electricidad', 'dashboard_electrico')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Electricidad</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* KPIs eléctricos */}
      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          compact
          title="Servicios eléctricos"
          value={formatNumber(stats.totalServices)}
          meta={`${formatNumber(stats.coveredServices)} con lectura en período`}
          icon={Zap}
        />
        <KpiCard
          compact
          title="Pendientes de lectura"
          value={formatNumber(stats.pendingServices.length)}
          meta={
            stats.pendingServices.length === 0
              ? 'Cobertura completa'
              : 'Sin autolectura en el rango'
          }
          icon={Clock}
        />
        <KpiCard
          compact
          title="Autolecturas registradas"
          value={formatNumber(stats.readingsCount)}
          meta="Registros en el período"
          icon={Gauge}
        />
        <KpiCard
          compact
          title="Consumo acumulado (kWh)"
          value={formatNumber(stats.totalConsumoKwh)}
          meta={
            stats.planPeriodoKwh > 0
              ? `Plan período: ${formatNumber(stats.planPeriodoKwh)} kWh`
              : 'Variación activa total'
          }
          icon={Activity}
        />
      </div>

      <ElectricidadDashboardCharts
        services={services}
        readings={electricidadReadings}
        monthlyPlans={electricidadPlanes.monthlyPlans}
        servicePlans={electricidadPlanes.servicePlans}
        dashYear={dashYear}
        dashMunicipio={dashMunicipio}
        dashServiceId={dashServiceId}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="font-display text-sm font-semibold text-slate-900">
          Servicios pendientes de lectura en el período
        </h3>
        {stats.totalServices === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No hay servicios eléctricos registrados en Generales todavía.
          </p>
        ) : stats.pendingServices.length === 0 ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Todos los servicios filtrados cuentan con al menos una lectura en este período.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {stats.pendingServices.slice(0, 8).map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="font-medium text-slate-900">{s.nombreServicio}</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {s.municipio} · Ruta {s.ruta} · Folio {s.folio}
                </span>
              </li>
            ))}
            {stats.pendingServices.length > 8 && (
              <li className="pt-2 text-[11px] text-slate-500">
                Y {stats.pendingServices.length - 8} servicio(s) adicional(es) en el módulo completo.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
