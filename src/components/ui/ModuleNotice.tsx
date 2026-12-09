import { Database, Layers } from 'lucide-react';
import type { FeatureStage } from '../../types/navigation';

interface ModuleNoticeProps {
  stage: FeatureStage;
  implementedText: string;
  pendingText: string;
}

const STAGE_LABEL: Record<FeatureStage, string> = {
  estructura_visual: 'Interfaz estructural activa',
  pendiente_bd: 'Estructura visual · Conexión a Firebase Firestore pendiente',
  pendiente_definicion: 'Estructura base · Definición funcional pendiente',
};

export function ModuleNotice({ stage, implementedText, pendingText }: ModuleNoticeProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 font-medium text-slate-800">
          <Layers className="h-4 w-4 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
          <span>{STAGE_LABEL[stage]}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500">
          <span>
            <strong className="font-medium text-slate-700">Disponible ahora:</strong> {implementedText}
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>
              <strong className="font-medium text-slate-700">Pendiente:</strong> {pendingText}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
