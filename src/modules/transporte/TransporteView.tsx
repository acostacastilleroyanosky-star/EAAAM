import { useState } from 'react';
import { DataTable } from '../../components/ui/DataTable';
import { ModuleNotice } from '../../components/ui/ModuleNotice';
import { SchemaPreviewModal } from '../../components/ui/SchemaPreviewModal';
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
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

export function TransporteView({
  activeSubmodule,
  onSelectSubmodule,
  onNotify,
}: TransporteViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [periodMode, setPeriodMode] = useState<'dia' | 'semana' | 'mes'>('dia');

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
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Transporte
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Control de viajes, asignación de vehículos y choferes, recorridos, distancias y destinos
        </p>
      </div>

      <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 w-fit">
        <button
          type="button"
          onClick={() => onSelectSubmodule('viajes')}
          className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            currentSub === 'viajes'
              ? 'bg-[#1E3A5F] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Registro de viajes
        </button>
        <button
          type="button"
          onClick={() => onSelectSubmodule('recorridos_resumen')}
          className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            currentSub === 'recorridos_resumen'
              ? 'bg-[#1E3A5F] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Indicadores de recorridos
        </button>
      </div>

      <ModuleNotice
        stage="pendiente_bd"
        implementedText="Tabla operativa de viajes, selector de período y formulario estructural de viaje."
        pendingText="Persistencia en Firebase Firestore, validación horaria (mismo día o cruce de medianoche) y promedio histórico."
      />

      {currentSub === 'viajes' ? (
        <>
          <DataTable
            columns={VIAJES_COLUMNS}
            rows={[]}
            searchPlaceholder="Buscar por matrícula, chofer, actividad o destino..."
            primaryActionLabel="Nuevo viaje"
            onPrimaryAction={() => setModalOpen(true)}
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
                type={periodMode === 'mes' ? 'month' : 'date'}
                aria-label="Seleccionar período"
                defaultValue={periodMode === 'mes' ? '2026-11' : '2026-11-16'}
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
