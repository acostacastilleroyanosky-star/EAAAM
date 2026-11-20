import { Droplets, FileText, Gauge, Wrench } from 'lucide-react';
import { ModuleNotice } from '../../components/ui/ModuleNotice';

interface AguaViewProps {
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

const PLANNED_AREAS = [
  {
    title: 'Control de abasto y bombeo',
    description: 'Espacio previsto para registrar entregas de agua, estaciones de bombeo y volúmenes operados.',
    icon: Droplets,
  },
  {
    title: 'Lecturas hidráulicas y macromedición',
    description: 'Espacio previsto para mediciones periódicas, presiones de red y seguimiento por zona.',
    icon: Gauge,
  },
  {
    title: 'Incidencias de acueducto y alcantarillado',
    description: 'Espacio previsto para reportar averías, mantenimientos y tiempos de atención operativa.',
    icon: Wrench,
  },
];

export function AguaView({ onNotify }: AguaViewProps) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Agua
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Módulo destinado al control de información operativa de los servicios de acueducto y alcantarillado
        </p>
      </div>

      <ModuleNotice
        stage="pendiente_definicion"
        implementedText="Contenedor modular integrado en la navegación principal."
        pendingText="Definición funcional de campos, lecturas, tarifas o indicadores antes de diseñar formularios y tablas."
      />

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Alcance previsto del módulo Agua
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
              Siguiendo las reglas del proyecto, no se inventan formularios ni fórmulas hasta contar
              con los requerimientos operativos confirmados de la empresa.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onNotify(
                'Definición requerida',
                'Para activar este módulo en próximas etapas, define qué entidades, lecturas y reportes hidráulicos requiere Aguas Mariel.',
                'info'
              )
            }
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
            Ver requisitos pendientes
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PLANNED_AREAS.map((area) => {
            const Icon = area.icon;
            return (
              <div
                key={area.title}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#1E3A5F]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">{area.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{area.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
