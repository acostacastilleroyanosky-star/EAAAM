import { CalendarRange, ClipboardList, FileSpreadsheet } from 'lucide-react';
import type { ServicioElectricoRecord } from '../../../types/generales';
import { formatNumber } from '../../../utils/numberFormat';

interface PlanesElectricosViewProps {
  services: ServicioElectricoRecord[];
  onGoToBitacora: () => void;
  onGoToAutolecturas: () => void;
}

export function PlanesElectricosView({
  services,
  onGoToBitacora,
  onGoToAutolecturas,
}: PlanesElectricosViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A5F]">
            <CalendarRange className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Planes mensuales de energía eléctrica
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Submenú independiente para configurar el Plan Pico y el Plan Total por servicio y
              período. Una vez definidos sus criterios, alimentarán automáticamente las columnas de
              Plan y Plan − Real en Bitácora.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGoToAutolecturas}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ClipboardList className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Ir a Autolecturas
          </button>
          <button
            type="button"
            onClick={onGoToBitacora}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162B49]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir Bitácora
          </button>
        </div>
      </div>

      {/* Padrón de servicios eléctricos habilitados para planificación */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
          <h3 className="font-display text-xs font-semibold text-slate-900">
            Servicios eléctricos del padrón maestro ({services.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-3">Servicio eléctrico</th>
                <th className="px-4 py-3">Municipio</th>
                <th className="px-4 py-3">Ruta</th>
                <th className="px-4 py-3">Folio</th>
                <th className="px-4 py-3">Tarifa</th>
                <th className="px-4 py-3 text-right">Demanda contratada (kW)</th>
                <th className="px-4 py-3 text-right">Plan Pico (kWh)</th>
                <th className="px-4 py-3 text-right">Plan Total (kWh)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {services.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                    No existen servicios eléctricos registrados en Generales todavía.
                  </td>
                </tr>
              ) : (
                services.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{s.nombreServicio}</td>
                    <td className="px-4 py-2.5 text-slate-700">{s.municipio}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{s.ruta}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{s.folio}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{s.tarifa}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {formatNumber(s.demandaContratada)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-400">—</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-400">—</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
