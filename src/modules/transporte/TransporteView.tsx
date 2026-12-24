import { useMemo, useState } from 'react';
import { Car, Users } from 'lucide-react';
import { DataTable } from '../../components/ui/DataTable';
import { SchemaPreviewModal } from '../../components/ui/SchemaPreviewModal';
import { useAppData } from '../../context/AppDataContext';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import { isChoferDeBaja } from '../../types/generales';
import type { FormFieldSchema, TableColumn } from '../../types/domain';
import type { SubmoduleId } from '../../types/navigation';

type TransporteSubId = 'viajes' | 'recorridos_resumen';

const VIAJES_COLUMNS: TableColumn[] = [
  { key: 'fecha', label: 'Fecha', mono: true },
  { key: 'matricula', label: 'Matrícula', mono: true },
  { key: 'chofer', label: 'Chofer' },
  { key: 'actividad', label: 'Actividad' },
  { key: 'origen_destino', label: 'Origen → Destino' },
  { key: 'horario', label: 'Horario', mono: true },
  { key: 'distancia', label: 'Distancia (km)', align: 'right', mono: true },
];

const VIAJE_FIELDS: FormFieldSchema[] = [
  { key: 'matricula', label: 'Matrícula del vehículo', type: 'select', required: true, options: ['Pendiente de catálogo'] },
  { key: 'chofer', label: 'Chofer asignado', type: 'text', readOnly: true },
  { key: 'actividad', label: 'Actividad', type: 'select', required: true, options: ['Pendiente de catálogo'] },
  { key: 'fecha', label: 'Fecha del viaje', type: 'date', required: true },
  { key: 'origen', label: 'Lugar de origen', type: 'text', required: true, placeholder: 'Punto de salida' },
  { key: 'hora_origen', label: 'Hora de origen', type: 'time', required: true },
  { key: 'destino', label: 'Lugar de destino', type: 'text', required: true, placeholder: 'Punto de llegada' },
  { key: 'hora_destino', label: 'Hora de destino', type: 'time', required: true },
  { key: 'distancia', label: 'Distancia recorrida (km)', type: 'number', required: true, placeholder: '0.0', fullWidth: true },
];

interface TransporteViewProps {
  activeSubmodule: SubmoduleId | null;
  readOnly?: boolean;
  activeWriters?: UserPresenceRecord[];
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

export function TransporteView({
  activeSubmodule,
  readOnly = false,
  activeWriters = [],
  onSelectSubmodule,
  onNotify,
}: TransporteViewProps) {
  const { catalogs } = useAppData();
  const [modalOpen, setModalOpen] = useState(false);
  const [periodMode, setPeriodMode] = useState<'dia' | 'semana' | 'mes'>('dia');

  const fleetSummary = useMemo(() => {
    const activeVehicles = catalogs.vehiculos.filter((v) => v.estado === 'Activo').length;
    const activeDrivers = catalogs.choferes.filter((c) => !isChoferDeBaja(c)).length;
    return { activeVehicles, totalVehicles: catalogs.vehiculos.length, activeDrivers };
  }, [catalogs.vehiculos, catalogs.choferes]);

  const currentSub: TransporteSubId =
    activeSubmodule === 'recorridos_resumen' ? 'recorridos_resumen' : 'viajes';

  const notifyPending = () =>
    onNotify(
      'Persistencia pendiente',
      'El registro de viajes, validación horaria y alerta de distancia histórica se activarán en Firebase Firestore al completar su definición.',
      'info'
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Transporte
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Control de viajes, asignación de vehículos y choferes, recorridos, distancias y destinos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-blue-100 bg-[#EAF3FC] px-3 py-1.5 font-medium text-[#0B4F8A]">
            <Car className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              {fleetSummary.activeVehicles} / {fleetSummary.totalVehicles} vehículos activos
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700">
            <Users className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            <span className="tabular-nums">{fleetSummary.activeDrivers} choferes activos</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 w-fit">
        {([
          { id: 'viajes', label: 'Registro de viajes' },
          { id: 'recorridos_resumen', label: 'Indicadores de recorridos' },
        ] as const).map((tab) => {
          const active = currentSub === tab.id;
          const tabWriters = activeWriters.filter(
            (w) => w.moduleId === 'transporte' && w.submoduleId === tab.id
          );
          const firstWriterName =
            tabWriters.length > 0
              ? tabWriters[0].displayName.trim().split(/\s+/)[0] || tabWriters[0].displayName
              : '';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSubmodule(tab.id)}
              title={
                tabWriters.length > 0
                  ? `Editando aquí: ${tabWriters.map((w) => w.displayName).join(', ')}`
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0B5CAD] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {tabWriters.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    active
                      ? 'bg-emerald-400/20 text-emerald-200'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>
                    {tabWriters.length > 1 ? `${firstWriterName} +${tabWriters.length - 1}` : firstWriterName}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {currentSub === 'viajes' ? (
        <>
          <DataTable
            columns={VIAJES_COLUMNS}
            rows={[]}
            searchPlaceholder="Buscar por matrícula, chofer, actividad o destino..."
            primaryActionLabel="Nuevo viaje"
            onPrimaryAction={readOnly ? undefined : () => setModalOpen(true)}
            onExportAction={notifyPending}
            extraToolbarSlot={
              <input
                type="date"
                aria-label="Filtrar viajes por fecha"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700"
              />
            }
          />
          <SchemaPreviewModal
            open={modalOpen}
            title="Formulario estructural · Registro de viaje"
            subtitle="Vinculado al catálogo maestro de vehículos, choferes y actividades"
            fields={VIAJE_FIELDS}
            onClose={() => setModalOpen(false)}
            onNotifyPending={notifyPending}
          />
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Análisis de recorridos por período
            </h2>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['dia', 'semana', 'mes'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPeriodMode(mode)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                      periodMode === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'dia' ? 'Día' : mode === 'semana' ? 'Semana' : 'Mes'}
                  </button>
                ))}
              </div>
              <input
                key={periodMode}
                type={periodMode === 'mes' ? 'month' : 'date'}
                aria-label="Seleccionar período"
                defaultValue={
                  periodMode === 'mes'
                    ? new Date().toISOString().slice(0, 7)
                    : new Date().toISOString().slice(0, 10)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h3 className="text-xs font-semibold text-slate-800">Viajes por chofer</h3>
                <span className="font-mono text-xs text-slate-500 tabular-nums">0 viajes</span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-2.5 text-left">Chofer</th>
                    <th className="px-4 py-2.5 text-right">Viajes</th>
                    <th className="px-4 py-2.5 text-right">Distancia (km)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-xs text-slate-400">
                      Sin viajes registrados en el período seleccionado
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h3 className="text-xs font-semibold text-slate-800">Principales destinos</h3>
                <span className="text-xs text-slate-500">Top 10</span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-2.5 text-left">Destino / Cliente</th>
                    <th className="px-4 py-2.5 text-right">Viajes</th>
                    <th className="px-4 py-2.5 text-right">Distancia prom. (km)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-xs text-slate-400">
                      Sin destinos registrados en el período seleccionado
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
