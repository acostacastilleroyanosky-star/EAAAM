import { useState, useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import type { ServicioElectricoRecord } from '../../../types/generales';
import type {
  AutolecturaRecord,
  ElectricidadPlanMensualRecord,
  ElectricidadPlanServicioRecord,
} from '../../../types/electricidad';
import { PRESET_PLANES_MENSUALES_ENE_OCT } from '../../../data/electricidadPlanesPreset';
import { computeServiceReadingChain } from '../../../services/electricidadEngine';
import { formatNumber } from '../../../utils/numberFormat';

interface ElectricidadDashboardChartsProps {
  services: ServicioElectricoRecord[];
  readings: AutolecturaRecord[];
  monthlyPlans: ElectricidadPlanMensualRecord[];
  servicePlans: ElectricidadPlanServicioRecord[];
  dashYear: string;
  dashMunicipio: string;
  dashServiceId: string;
}

const MONTHS_LIST = [
  { month: 1, label: 'Enero', val: '01' },
  { month: 2, label: 'Febrero', val: '02' },
  { month: 3, label: 'Marzo', val: '03' },
  { month: 4, label: 'Abril', val: '04' },
  { month: 5, label: 'Mayo', val: '05' },
  { month: 6, label: 'Junio', val: '06' },
  { month: 7, label: 'Julio', val: '07' },
  { month: 8, label: 'Agosto', val: '08' },
  { month: 9, label: 'Septiembre', val: '09' },
  { month: 10, label: 'Octubre', val: '10' },
  { month: 11, label: 'Noviembre', val: '11' },
  { month: 12, label: 'Diciembre', val: '12' },
];

export function ElectricidadDashboardCharts({
  services,
  readings,
  monthlyPlans,
  servicePlans,
  dashYear,
  dashMunicipio,
  dashServiceId,
}: ElectricidadDashboardChartsProps) {
  // Segmentación específica para la segunda gráfica (mes seleccionado)
  const [chart2Month, setChart2Month] = useState<string>('01');
  const [chart2Municipio, setChart2Municipio] = useState<string>('todos');

  const yearNum = dashYear === 'all' ? new Date().getFullYear() : Number(dashYear) || new Date().getFullYear();

  // Filtrado base de servicios según dashMunicipio y dashServiceId
  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      if (dashMunicipio !== 'todos' && s.municipio !== dashMunicipio) return false;
      if (dashServiceId !== 'todos' && s.id !== dashServiceId) return false;
      return true;
    });
  }, [services, dashMunicipio, dashServiceId]);

  // Precalcular cadenas de lectura y consumo real por servicio y mes
  const realConsumptionMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const svc of services) {
      const chain = computeServiceReadingChain(readings, svc.id);
      for (const item of chain) {
        if (item.variation.deltaActivaTotal !== null && item.variation.deltaActivaTotal >= 0) {
          const ym = item.fecha.slice(0, 7); // YYYY-MM
          const key = `${svc.id}_${ym}`;
          const currentSum = map.get(key) ?? 0;
          map.set(key, currentSum + item.variation.deltaActivaTotal);
        }
      }
    }
    return map;
  }, [services, readings]);

  // Precalcular mapa de planes mensuales asignados (columna "Plan Asignado" de Resumen anual)
  const monthlyAssignedPlanMap = useMemo(() => {
    const map = new Map<number, number>();
    if (yearNum === 2026) {
      for (const preset of PRESET_PLANES_MENSUALES_ENE_OCT) {
        map.set(preset.month, preset.planMensualAsignado);
      }
    }
    for (const mp of monthlyPlans) {
      if (mp.year === yearNum) {
        map.set(mp.month, mp.planMensualAsignado);
      }
    }
    return map;
  }, [monthlyPlans, yearNum]);

  // Precalcular mapa de planes por servicio y mes: `${servicioId}_${year}_${month}` -> planTotal
  const servicePlanMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const sp of servicePlans) {
      if (sp.year === yearNum) {
        const monthPadded = String(sp.month).padStart(2, '0');
        const key = `${sp.servicioId}_${yearNum}-${monthPadded}`;
        map.set(key, sp.planTotal);
      }
    }
    return map;
  }, [servicePlans, yearNum]);

  const isGeneralPlanScope = dashMunicipio === 'todos' && dashServiceId === 'todos';

  // ==========================================
  // GRÁFICA 1: Plan y Real general por meses
  // ==========================================
  const chart1Data = useMemo(() => {
    return MONTHS_LIST.map((mInfo) => {
      const ym = `${yearNum}-${mInfo.val}`;
      let totalPlan = 0;
      let totalReal = 0;

      if (isGeneralPlanScope) {
        totalPlan = monthlyAssignedPlanMap.get(mInfo.month) ?? 0;
      }

      filteredServices.forEach((svc) => {
        if (!isGeneralPlanScope) {
          const planKey = `${svc.id}_${ym}`;
          const planVal = servicePlanMap.get(planKey) ?? 0;
          totalPlan += planVal;
        }

        const realKey = `${svc.id}_${ym}`;
        const realVal = realConsumptionMap.get(realKey) ?? 0;
        totalReal += realVal;
      });

      const cumplimientoPct = totalPlan > 0 ? Math.round((totalReal / totalPlan) * 100) : 0;

      return {
        monthLabel: mInfo.label,
        ym,
        plan: totalPlan,
        real: totalReal,
        cumplimientoPct,
      };
    });
  }, [
    filteredServices,
    isGeneralPlanScope,
    monthlyAssignedPlanMap,
    servicePlanMap,
    realConsumptionMap,
    yearNum,
  ]);

  const maxChart1Val = useMemo(() => {
    const vals = chart1Data.flatMap((d) => [d.plan, d.real]);
    return Math.max(1, ...vals);
  }, [chart1Data]);

  // ========================================================
  // GRÁFICA 2: Plan y Real del consumo mensual por servicios
  // ========================================================
  const chart2Services = useMemo(() => {
    const ym = `${yearNum}-${chart2Month}`;
    return services
      .filter((s) => {
        if (dashMunicipio !== 'todos' && s.municipio !== dashMunicipio) return false;
        if (dashServiceId !== 'todos' && s.id !== dashServiceId) return false;
        if (chart2Municipio !== 'todos' && s.municipio !== chart2Municipio) return false;
        return true;
      })
      .map((svc) => {
        const planKey = `${svc.id}_${ym}`;
        const plan = servicePlanMap.get(planKey) ?? 0;
        const realKey = `${svc.id}_${ym}`;
        const real = realConsumptionMap.get(realKey) ?? 0;
        const cumplimientoPct = plan > 0 ? Math.round((real / plan) * 100) : 0;
        return {
          service: svc,
          plan,
          real,
          cumplimientoPct,
        };
      })
      .sort((a, b) => b.real - a.real || b.plan - a.plan);
  }, [services, dashMunicipio, dashServiceId, chart2Municipio, yearNum, chart2Month, servicePlanMap, realConsumptionMap]);

  const maxChart2Val = useMemo(() => {
    const vals = chart2Services.flatMap((item) => [item.plan, item.real]);
    return Math.max(1, ...vals);
  }, [chart2Services]);

  const uniqueMunicipalities = useMemo(() => {
    return Array.from(new Set(services.map((s) => s.municipio))).sort();
  }, [services]);

  const selectedMonthLabel = MONTHS_LIST.find((m) => m.val === chart2Month)?.label ?? chart2Month;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Gráfica 1: Plan y Real general por meses */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1E3A5F]">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Plan vs Real general por meses · {yearNum}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Comparativa acumulada de energía planificada frente al consumo real (kWh)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1E3A5F]" /> Plan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Real
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {chart1Data.map((d) => {
              const planPct = Math.max(4, Math.round((d.plan / maxChart1Val) * 100));
              const realPct = Math.max(4, Math.round((d.real / maxChart1Val) * 100));

              return (
                <div key={d.ym} className="space-y-1 border-b border-slate-100 pb-2.5 last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">{d.monthLabel}</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600">
                      Plan: <strong className="text-slate-900">{formatNumber(d.plan)}</strong> | Real:{' '}
                      <strong className="text-emerald-700">{formatNumber(d.real)}</strong>{' '}
                      <span className={d.cumplimientoPct > 100 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                        ({d.cumplimientoPct}%)
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-10 text-[10px] text-slate-400">Plan</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#1E3A5F] transition-all duration-500"
                          style={{ width: `${planPct}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-10 text-[10px] text-slate-400">Real</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                          style={{ width: `${realPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Filtro activo: {dashMunicipio === 'todos' ? 'Todos los municipios' : dashMunicipio}</span>
          <span className="font-mono">Total anual plan: {formatNumber(chart1Data.reduce((acc, c) => acc + c.plan, 0))} kWh</span>
        </div>
      </div>

      {/* Gráfica 2: Plan y Real del consumo mensual por servicios eléctricos */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Consumo por servicios · {selectedMonthLabel} {yearNum}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Comparativa de plan frente a real detallada por cada servicio eléctrico
                </p>
              </div>
            </div>

            {/* Segmentación específica para gráfica 2 */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Mes de la gráfica 2"
                value={chart2Month}
                onChange={(e) => setChart2Month(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
              >
                {MONTHS_LIST.map((m) => (
                  <option key={m.val} value={m.val}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Municipio de la gráfica 2"
                value={chart2Municipio}
                onChange={(e) => setChart2Municipio(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value="todos">Todos los municipios</option>
                {uniqueMunicipalities.map((mun) => (
                  <option key={mun} value={mun}>
                    {mun}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 max-h-[360px] overflow-y-auto space-y-3 pr-1">
            {chart2Services.length === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                No hay servicios eléctricos con planes o lecturas para los filtros seleccionados.
              </div>
            ) : (
              chart2Services.map(({ service, plan, real, cumplimientoPct }) => {
                const planPct = Math.max(3, Math.round((plan / maxChart2Val) * 100));
                const realPct = Math.max(3, Math.round((real / maxChart2Val) * 100));

                return (
                  <div key={service.id} className="space-y-1 border-b border-slate-100 pb-2.5 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{service.nombreServicio}</span>
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          ({service.municipio} · Folio {service.folio})
                        </span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-600">
                        Plan: <strong className="text-slate-900">{formatNumber(plan)}</strong> | Real:{' '}
                        <strong className="text-emerald-700">{formatNumber(real)}</strong>{' '}
                        <span className={cumplimientoPct > 100 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                          ({cumplimientoPct}%)
                        </span>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="w-10 text-[10px] text-slate-400">Plan</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#1E3A5F] transition-all duration-500"
                            style={{ width: `${planPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="w-10 text-[10px] text-slate-400">Real</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                            style={{ width: `${realPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Servicios mostrados: {chart2Services.length}</span>
          <span className="font-mono">
            Σ Real: {formatNumber(chart2Services.reduce((acc, c) => acc + c.real, 0))} kWh
          </span>
        </div>
      </div>
    </div>
  );
}
