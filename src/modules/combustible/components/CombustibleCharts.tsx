import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface MonthlyPoint {
  monthKey: string;
  label: string;
  cargasLitros: number;
  consumosLitros: number;
  cargasCup: number;
  consumosCup: number;
}

interface FuelBreakdownItem {
  id: string;
  nombre: string;
  cargasLitros: number;
  consumosLitros: number;
  importeCup: number;
  saldoDisponibleCup: number;
  saldoDisponibleLitros: number;
}

interface RankItem {
  id: string;
  title: string;
  subtitle: string;
  litrosCargados: number;
  litrosConsumidos: number;
  importeCup: number;
  saldoCup?: number;
}

export function MonthlyBehaviorChart({ data }: { data: MonthlyPoint[] }) {
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.cargasLitros, d.consumosLitros])
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Comportamiento mensual (Litros cargados vs. consumidos)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Serie cronológica calculada directamente desde los movimientos filtrados
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            Cargado (L)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0B5CAD]" aria-hidden="true" />
            Consumido (L)
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
          Sin movimientos registrados para el período y filtro seleccionados.
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <div className="flex min-w-[420px] items-end gap-4 border-b border-slate-200 px-2 pt-4 pb-2">
            {data.map((point) => {
              const cargaHeight = Math.round((point.cargasLitros / maxVal) * 140);
              const consumoHeight = Math.round((point.consumosLitros / maxVal) * 140);

              return (
                <div key={point.monthKey} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex h-36 items-end gap-1.5">
                    <div className="group relative flex flex-col items-center">
                      <span className="mb-1 font-mono text-[10px] tabular-nums text-emerald-700">
                        {point.cargasLitros > 0 ? formatNumber(point.cargasLitros) : ''}
                      </span>
                      <div
                        title={`Cargas ${point.label}: ${formatNumber(point.cargasLitros)} L (${formatMoney(point.cargasCup)})`}
                        style={{ height: `${Math.max(point.cargasLitros > 0 ? 6 : 0, cargaHeight)}px` }}
                        className="w-6 rounded-t bg-emerald-600 transition-opacity hover:opacity-85"
                      />
                    </div>
                    <div className="group relative flex flex-col items-center">
                      <span className="mb-1 font-mono text-[10px] tabular-nums text-[#0B5CAD]">
                        {point.consumosLitros > 0 ? formatNumber(point.consumosLitros) : ''}
                      </span>
                      <div
                        title={`Consumos ${point.label}: ${formatNumber(point.consumosLitros)} L (${formatMoney(point.consumosCup)})`}
                        style={{
                          height: `${Math.max(point.consumosLitros > 0 ? 6 : 0, consumoHeight)}px`,
                        }}
                        className="w-6 rounded-t bg-[#0B5CAD] transition-opacity hover:opacity-85"
                      />
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-slate-600">
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function FuelDistributionChart({ items }: { items: FuelBreakdownItem[] }) {
  const maxLiters = Math.max(
    1,
    ...items.map((i) => Math.max(i.cargasLitros, i.consumosLitros))
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-display text-sm font-semibold text-slate-900">
        Distribución por tipo de combustible
      </h3>
      <p className="mt-0.5 text-xs text-slate-500">
        Comparativa de volumen operado y saldo disponible actual por portador
      </p>

      {items.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-xs text-slate-500">
          No hay tipos de combustible registrados en Generales todavía.
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {items.map((item) => {
            const cargaPct = Math.min(100, Math.round((item.cargasLitros / maxLiters) * 100));
            const consumoPct = Math.min(100, Math.round((item.consumosLitros / maxLiters) * 100));

            return (
              <div key={item.id} className="space-y-1.5 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{item.nombre}</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-600">
                    Disp: {formatMoney(item.saldoDisponibleCup)} ({formatNumber(item.saldoDisponibleLitros)} L)
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-slate-500">Cargado</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${cargaPct}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(item.cargasLitros)} L
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-slate-500">Consumido</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#0B5CAD]"
                        style={{ width: `${consumoPct}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(item.consumosLitros)} L
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EntityDistributionCard({
  title,
  subtitle,
  items,
  showBalance = false,
}: {
  title: string;
  subtitle: string;
  items: RankItem[];
  showBalance?: boolean;
}) {
  const maxConsumo = Math.max(1, ...items.map((i) => i.litrosConsumidos + i.litrosCargados));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-display text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>

      {items.length === 0 ? (
        <p className="mt-4 text-xs text-slate-500">Sin operaciones registradas en este desglose.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="px-2 py-2 text-center align-middle">Elemento</th>
                <th className="px-2 py-2 text-center align-middle">Cargado (L)</th>
                <th className="px-2 py-2 text-center align-middle">Consumido (L)</th>
                <th className="px-2 py-2 text-center align-middle">Importe (CUP)</th>
                {showBalance && (
                  <th className="px-2 py-2 text-center align-middle">Saldo actual</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const barWidth = Math.min(
                  100,
                  Math.round(((item.litrosConsumidos + item.litrosCargados) / maxConsumo) * 100)
                );
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-2 py-2.5 text-center align-middle">
                      <p className="font-medium text-slate-900">{item.title}</p>
                      <p className="text-[11px] text-slate-500">{item.subtitle}</p>
                      <div className="mx-auto mt-1 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#2563EB]"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center align-middle font-mono tabular-nums text-emerald-700">
                      {formatNumber(item.litrosCargados)}
                    </td>
                    <td className="px-2 py-2.5 text-center align-middle font-mono tabular-nums text-slate-800">
                      {formatNumber(item.litrosConsumidos)}
                    </td>
                    <td className="px-2 py-2.5 text-center align-middle font-mono tabular-nums text-slate-700">
                      {formatMoney(item.importeCup)}
                    </td>
                    {showBalance && (
                      <td className="px-2 py-2.5 text-center align-middle font-mono font-semibold tabular-nums text-slate-900">
                        {formatMoney(item.saldoCup ?? 0)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
