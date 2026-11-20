import type { GeneratorDashboardStats } from '../../../types/grupoElectrogeno';
import { formatNumber } from '../../../utils/numberFormat';

interface GeneratorChartsProps {
  stats: GeneratorDashboardStats;
  periodLabel: string;
}

export function GeneratorCharts({ stats, periodLabel }: GeneratorChartsProps) {
  const hasAnyMonthlyActivity = stats.monthlySeries.some(
    (m) =>
      m.horasTrabajadas > 0 ||
      m.combustibleConsumido > 0 ||
      m.combustibleAbastecido > 0 ||
      m.energiaGenerada > 0
  );

  const maxHours = Math.max(1, ...stats.monthlySeries.map((m) => m.horasTrabajadas));
  const maxFuel = Math.max(
    1,
    ...stats.monthlySeries.flatMap((m) => [m.combustibleAbastecido, m.combustibleConsumido])
  );
  const maxEnergy = Math.max(1, ...stats.monthlySeries.map((m) => m.energiaGenerada));

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {/* Gráfico 1: Horas trabajadas y Energía generada mensual */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Evolución mensual de horas trabajadas y energía ({periodLabel})
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Calculado a partir de las operaciones registradas
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-[#1E3A5F]" aria-hidden="true" />
              Horas (h)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-[#0D9488]" aria-hidden="true" />
              Energía
            </span>
          </div>
        </div>

        {!hasAnyMonthlyActivity ? (
          <div className="mt-3 flex h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            Sin operaciones registradas en {periodLabel}.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <div className="flex min-w-[320px] items-end gap-2 border-b border-slate-200 px-1 pt-3 pb-1.5">
              {stats.monthlySeries.map((point) => {
                const hPx = Math.round((point.horasTrabajadas / maxHours) * 96);
                const ePx = Math.round((point.energiaGenerada / maxEnergy) * 96);

                return (
                  <div key={point.key} className="flex flex-1 flex-col items-center gap-1.5">
                    <div className="flex h-28 items-end gap-1">
                      <div className="flex flex-col items-center">
                        <span className="mb-0.5 font-mono text-[9px] tabular-nums text-[#1E3A5F]">
                          {point.horasTrabajadas > 0
                            ? formatNumber(point.horasTrabajadas)
                            : ''}
                        </span>
                        <div
                          title={`${point.label} · Horas: ${formatNumber(point.horasTrabajadas)} h`}
                          style={{
                            height: `${Math.max(point.horasTrabajadas > 0 ? 5 : 0, hPx)}px`,
                          }}
                          className="w-3 rounded-t bg-[#1E3A5F] transition-opacity hover:opacity-85"
                        />
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="mb-0.5 font-mono text-[9px] tabular-nums text-teal-700">
                          {point.energiaGenerada > 0
                            ? formatNumber(point.energiaGenerada)
                            : ''}
                        </span>
                        <div
                          title={`${point.label} · Energía generada: ${formatNumber(point.energiaGenerada)}`}
                          style={{
                            height: `${Math.max(point.energiaGenerada > 0 ? 5 : 0, ePx)}px`,
                          }}
                          className="w-3 rounded-t bg-[#0D9488] transition-opacity hover:opacity-85"
                        />
                      </div>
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

      {/* Gráfico 2: Combustible abastecido vs consumido mensual */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-semibold text-slate-900">
              Balance mensual de combustible (Abastecido vs. Consumido)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Volumen total en litros operado por mes ({periodLabel})
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-emerald-600" aria-hidden="true" />
              Abastecido (L)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-amber-600" aria-hidden="true" />
              Consumido (L)
            </span>
          </div>
        </div>

        {!hasAnyMonthlyActivity ? (
          <div className="mt-3 flex h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
            No existen registros de abastecimiento o consumo en {periodLabel}.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <div className="flex min-w-[320px] items-end gap-2 border-b border-slate-200 px-1 pt-3 pb-1.5">
              {stats.monthlySeries.map((point) => {
                const aPx = Math.round((point.combustibleAbastecido / maxFuel) * 96);
                const cPx = Math.round((point.combustibleConsumido / maxFuel) * 96);

                return (
                  <div key={point.key} className="flex flex-1 flex-col items-center gap-1.5">
                    <div className="flex h-28 items-end gap-1">
                      <div className="flex flex-col items-center">
                        <span className="mb-0.5 font-mono text-[9px] tabular-nums text-emerald-700">
                          {point.combustibleAbastecido > 0
                            ? formatNumber(point.combustibleAbastecido)
                            : ''}
                        </span>
                        <div
                          title={`${point.label} · Abastecido: ${formatNumber(point.combustibleAbastecido)} L`}
                          style={{
                            height: `${Math.max(point.combustibleAbastecido > 0 ? 5 : 0, aPx)}px`,
                          }}
                          className="w-3 rounded-t bg-emerald-600 transition-opacity hover:opacity-85"
                        />
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="mb-0.5 font-mono text-[9px] tabular-nums text-amber-700">
                          {point.combustibleConsumido > 0
                            ? formatNumber(point.combustibleConsumido)
                            : ''}
                        </span>
                        <div
                          title={`${point.label} · Consumido: ${formatNumber(point.combustibleConsumido)} L`}
                          style={{
                            height: `${Math.max(point.combustibleConsumido > 0 ? 5 : 0, cPx)}px`,
                          }}
                          className="w-3 rounded-t bg-amber-600 transition-opacity hover:opacity-85"
                        />
                      </div>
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
    </div>
  );
}
