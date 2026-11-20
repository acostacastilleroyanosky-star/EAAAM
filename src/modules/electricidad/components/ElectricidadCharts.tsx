import { formatNumber } from '../../../utils/numberFormat';

interface EvolutionPoint {
  label: string;
  key: string;
  count: number;
  deltaActiva: number | null;
}

interface MunicipalitySummary {
  municipio: string;
  serviciosCount: number;
  mayores: number;
  menores: number;
  demandaTotalKw: number;
  conLectura: number;
}

export function ReadingsEvolutionChart({ points }: { points: EvolutionPoint[] }) {
  const maxCount = Math.max(1, ...points.map((p) => p.count));
  const maxDelta = Math.max(
    1,
    ...points.map((p) => (p.deltaActiva !== null && p.deltaActiva > 0 ? p.deltaActiva : 0))
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Evolución de autolecturas y variaciones registradas
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Cantidad de lecturas por mes y suma de diferencias activas (Pico + Día + Madrugada) cuando existen lecturas previas
          </p>
        </div>
      </div>

      {points.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
          No hay autolecturas registradas para los filtros seleccionados.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {points.map((pt) => {
            const countPct = Math.max(8, Math.round((pt.count / maxCount) * 100));
            const deltaPct =
              pt.deltaActiva !== null && pt.deltaActiva > 0
                ? Math.max(6, Math.round((pt.deltaActiva / maxDelta) * 100))
                : 0;

            return (
              <div key={pt.key} className="space-y-1 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800">{pt.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-600">
                    {pt.count} {pt.count === 1 ? 'lectura' : 'lecturas'}
                    {pt.deltaActiva !== null
                      ? ` · Variación acumulada: +${formatNumber(pt.deltaActiva)}`
                      : ' · Sin lectura base previa'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-slate-500">Registros</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#1E3A5F]"
                        style={{ width: `${countPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-16 text-slate-500">Variación</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${deltaPct}%` }}
                      />
                    </div>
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

export function MunicipalityDistributionCard({ items }: { items: MunicipalitySummary[] }) {
  const maxServices = Math.max(1, ...items.map((i) => i.serviciosCount));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-display text-sm font-semibold text-slate-900">
        Distribución de servicios por municipio
      </h3>
      <p className="mt-0.5 text-xs text-slate-500">
        Cobertura de lecturas y demanda contratada según el catálogo de Generales
      </p>

      {items.length === 0 ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
          No existen servicios eléctricos registrados para los filtros aplicados.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2 pr-3">Municipio</th>
                <th className="px-2 py-2 text-right">Servicios</th>
                <th className="px-2 py-2 text-right">MAYOR / MENOR</th>
                <th className="px-2 py-2 text-right">Con lectura</th>
                <th className="py-2 pl-2 text-right">Demanda (kW)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const widthPct = Math.round((item.serviciosCount / maxServices) * 100);
                return (
                  <tr key={item.municipio} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{item.municipio}</p>
                      <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#2563EB]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {item.serviciosCount}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {item.mayores} / {item.menores}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {item.conLectura} de {item.serviciosCount}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-800">
                      {formatNumber(item.demandaTotalKw)}
                    </td>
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
