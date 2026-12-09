import { ArrowRight, Download, FileSpreadsheet } from 'lucide-react';
import { ModuleNotice } from '../../components/ui/ModuleNotice';
import type { ModuleId, SubmoduleId } from '../../types/navigation';

const AVAILABLE_REPORTS: {
  title: string;
  module: string;
  formats: string;
  status: string;
  targetModule?: ModuleId;
  targetSubmodule?: SubmoduleId;
}[] = [
  {
    title: 'Distribución diaria de combustible',
    module: 'Distribuciones',
    formats: 'PDF · Impresión · CSV',
    status: 'Centralizado en el módulo Distribuciones',
    targetModule: 'distribuciones',
    targetSubmodule: 'dist_diaria',
  },
  {
    title: 'Submayor cronológico por tarjeta',
    module: 'Control de Combustible',
    formats: 'CSV · Impresión',
    status: 'Disponible en Control de Combustible',
    targetModule: 'control_combustible',
    targetSubmodule: 'submayor_tarjeta',
  },
  {
    title: 'Conciliación de cuentas FINCIMEX',
    module: 'Control de Combustible',
    formats: 'CSV · Impresión',
    status: 'Disponible en Control de Combustible',
    targetModule: 'control_combustible',
    targetSubmodule: 'submayor_cuenta',
  },
  {
    title: 'Histórico de autolecturas eléctricas',
    module: 'Electricidad',
    formats: 'Excel (.csv) · Impresión',
    status: 'Disponible en Electricidad',
    targetModule: 'electricidad',
    targetSubmodule: 'reportes_electricos',
  },
  {
    title: 'Registro ANEXO 1 de Grupo Electrógeno',
    module: 'Grupo Electrógeno',
    formats: 'PDF · Impresión',
    status: 'Disponible en Grupo Electrógeno',
    targetModule: 'grupo_electrogeno',
    targetSubmodule: 'gee_reporte',
  },
  {
    title: 'Bitácora de viajes y recorridos',
    module: 'Transporte',
    formats: 'Excel (.xlsx) · PDF',
    status: 'Pendiente de conexión BD',
  },
];

interface ReportesViewProps {
  onNavigateModule?: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function ReportesView({ onNavigateModule, onNotify }: ReportesViewProps) {
  const notifyPending = () =>
    onNotify(
      'Generación de reporte pendiente',
      'La exportación global unificada de este módulo se habilitará al completar su definición funcional en Firebase Firestore.',
      'info'
    );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Reportes generales
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Centro general de consultas y acceso directo a los reportes especializados por módulo. La gestión operativa de distribuciones reside en el módulo Distribuciones.
        </p>
      </div>

      <ModuleNotice
        stage="pendiente_bd"
        implementedText="Catálogo general de reportes del sistema y enlace directo a los módulos operativos especializados."
        pendingText="Exportación masiva consolidada en Firebase Firestore."
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {AVAILABLE_REPORTS.map((rep) => (
          <div
            key={rep.title}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="text-[11px] font-medium text-slate-500">{rep.formats}</span>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{rep.title}</h3>
              <p className="mt-1 text-xs text-slate-500">
                Módulo origen: {rep.module} · {rep.status}
              </p>
            </div>
            <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
              {rep.targetModule && onNavigateModule ? (
                <button
                  type="button"
                  onClick={() =>
                    onNavigateModule(rep.targetModule!, rep.targetSubmodule ?? null)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162B49]"
                >
                  Ir a {rep.module}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={notifyPending}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Preparar exportación
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
