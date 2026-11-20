import type { DistribucionesDashboardStats } from '../../../types/distribuciones';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface DistribucionesChartsProps {
  stats: DistribucionesDashboardStats;
  year: number;
  periodLabel: string;
}

export function DistribucionesCharts({
  stats,
  year,
  periodLabel,
}: DistribucionesChartsProps) {
  const maxFuelVal = Math.max(
    1,
    ...stats.litrosPorCombustible.flatMap((f) => [
      f.planificadoLitros,
      f.asignadoLitros,
      f.distribuidoLitros,
    ])
  );

  const maxMonthlyVal = Math.max(
    1,
    ...stats.monthlyEvolution.flatMap((m) => [
      m.planificadoLitros,
      m.distribuidoLitros,
    ])
  );

  const hasMonthlyActivity = stats.monthlyEvolution.some(
    (m) => m.planificadoLitros > 0 || m.asignadoLitros > 0 || m.distribuidoLitros > 0
  );

  const totalDistL = stats.litrosPorCombustible.reduce(
    (acc, f) => acc + f.distribuidoLitros,
    0
  );

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* 1. Planificado frente a distribuido */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Planificado frente a distribuido ({periodLabel})
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Comparativa en litros (L) por tipo de combustible
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-slate-400" aria-hidden="true" />
              Planificado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-[#1E3A5F]" aria-hidden="true" />
              Distribuido
            </span>
          </div>
        </div>

        {stats.litrosPorCombustible.length === 0 ? (
          <div className="mt-3 flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            Sin planes ni distribuciones registradas en {periodLabel}.
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            {stats.litrosPorCombustible.map((item) => {
              const planPct = Math.min(
                100,
                Math.round((item.planificadoLitros / maxFuelVal) * 100)
              );
              const distPct = Math.min(
                100,
                Math.round((item.distribuidoLitros / maxFuelVal) * 100)
              );
              return (
                <div key={item.combustibleId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{item.nombre}</span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600">
                      {formatNumber(item.distribuidoLitros)} / {formatNumber(item.planificadoLitros)} L
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 text-slate-500">Planificado</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-sm bg-slate-100">
                        <div
                          className="h-full rounded-sm bg-slate-400"
                          style={{ width: `${planPct}%` }}
                        />
                      </div>
                      <span className="w-24 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(item.planificadoLitros)} L
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 text-slate-500">Distribuido</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-sm bg-slate-100">
                        <div
                          className="h-full rounded-sm bg-[#1E3A5F]"
                          style={{ width: `${distPct}%` }}
                        />
                      </div>
                      <span className="w-24 text-right font-mono tabular-nums text-slate-900">
                        {formatNumber(item.distribuidoLitros)} L
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Distribuciones por tipo de combustible */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h3 className="font-display text-xs font-semibold text-slate-900">
            Distribuciones por tipo de combustible ({periodLabel})
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Participación en litros (L) e importe monetario (CUP)
          </p>
        </div>

        {stats.litrosPorCombustible.length === 0 || totalDistL <= 0 ? (
          <div className="mt-3 flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            No se registran litros distribuidos en {periodLabel}.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {stats.litrosPorCombustible.map((item) => {
              const sharePct =
                totalDistL > 0 ? Math.round((item.distribuidoLitros / totalDistL) * 100) : 0;
              return (
                <div
                  key={item.combustibleId}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {item.nombre}
                      {item.slot ? ` (${item.slot})` : ''}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600">
                      {sharePct}% del volumen · {formatMoney(item.distribuidoCup)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-slate-200">
                      <div
                        className="h-full rounded-sm bg-[#0D9488]"
                        style={{ width: `${sharePct}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {formatNumber(item.distribuidoLitros)} L
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Evolución de las distribuciones por mes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Evolución mensual de distribuciones · Año {year}
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Comparativa de litros planificados y distribuidos por mes
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-slate-400" aria-hidden="true" />
              Plan (L)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-xs bg-[#2563EB]" aria-hidden="true" />
              Distribuido (L)
            </span>
          </div>
        </div>

        {!hasMonthlyActivity ? (
          <div className="mt-3 flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            Sin series mensuales registradas para el año {year}.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <div className="flex min-w-[380px] items-end gap-2 border-b border-slate-200 px-1 pt-3 pb-1.5">
              {stats.monthlyEvolution.map((point) => {
                const planPx = Math.round((point.planificadoLitros / maxMonthlyVal) * 96);
                const distPx = Math.round((point.distribuidoLitros / maxMonthlyVal) * 96);

                return (
                  <div key={point.month} className="flex flex-1 flex-col items-center gap-1.5">
                    <div className="flex h-28 items-end gap-1">
                      <div
                        title={`${point.label} · Planificado: ${formatNumber(point.planificadoLitros)} L`}
                        style={{
                          height: `${Math.max(point.planificadoLitros > 0 ? 4 : 0, planPx)}px`,
                        }}
                        className="w-2.5 rounded-t bg-slate-400"
                      />
                      <div
                        title={`${point.label} · Distribuido: ${formatNumber(point.distribuidoLitros)} L (${formatMoney(point.distribuidoCup)})`}
                        style={{
                          height: `${Math.max(point.distribuidoLitros > 0 ? 4 : 0, distPx)}px`,
                        }}
                        className="w-2.5 rounded-t bg-[#2563EB]"
                      />
                    </div>
                    <span className="font-mono text-[10px] font-medium text-slate-600 whitespace-nowrap">
                      {point.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 4. Cumplimiento de los planes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h3 className="font-display text-xs font-semibold text-slate-900">
            Cumplimiento de los planes ({periodLabel})
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Comparación real entre volumen distribuido y volumen planificado
          </p>
        </div>

        {stats.planComplianceList.length === 0 ? (
          <div className="mt-3 flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            No existen planes activos en {periodLabel}.
          </div>
        ) : (
          <div className="mt-3 space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {stats.planComplianceList.map((pm) => {
              const barPct = Math.min(100, Math.max(0, pm.porcentajeCumplimiento));
              const barColor =
                pm.executionStatus === 'Cumplido'
                  ? 'bg-emerald-600'
                  : pm.executionStatus === 'Excedido'
                    ? 'bg-red-600'
                    : pm.executionStatus === 'Parcial'
                      ? 'bg-[#2563EB]'
                      : 'bg-slate-400';

              return (
                <div
                  key={pm.plan.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900">
                      <span className="font-mono text-[#1E3A5F]">{pm.plan.codigo}</span> ·{' '}
                      {pm.combustibleNombre}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700">
                      {formatNumber(pm.porcentajeCumplimiento)}% ({pm.executionStatus})
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-sm bg-slate-200">
                      <div
                        className={`h-full rounded-sm ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-slate-600">
                      {formatNumber(pm.distribuidoLitros)} / {formatNumber(pm.planificadoLitros)} L
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
