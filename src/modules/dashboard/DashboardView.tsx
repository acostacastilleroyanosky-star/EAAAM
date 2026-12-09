import { useMemo } from 'react';
import {
  ArrowRight,
  BarChart3,
  CreditCard,
  Droplets,
  Fuel,
  Truck,
  Zap,
} from 'lucide-react';
import { KpiCard } from '../../components/ui/KpiCard';
import { ModuleNotice } from '../../components/ui/ModuleNotice';
import { NAVIGATION_MODULES } from '../../config/navigation';
import { useAppData } from '../../context/AppDataContext';
import type { ModuleId, SubmoduleId } from '../../types/navigation';
import { formatNumber } from '../../utils/numberFormat';

interface DashboardViewProps {
  allowedModuleIds?: ModuleId[];
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

const QUICK_ACCESS: {
  title: string;
  description: string;
  moduleId: ModuleId;
  submoduleId: SubmoduleId | null;
  icon: typeof Fuel;
}[] = [
  {
    title: 'Movimientos de combustible',
    description: 'Registrar cargas, consumos, comprobantes y saldos por tarjeta.',
    moduleId: 'control_combustible',
    submoduleId: 'movimientos',
    icon: Fuel,
  },
  {
    title: 'Submayor de cuentas FINCIMEX',
    description: 'Revisar débitos, enganches POS, devoluciones y balance POST.',
    moduleId: 'control_combustible',
    submoduleId: 'submayor_cuenta',
    icon: CreditCard,
  },
  {
    title: 'Autolecturas eléctricas',
    description: 'Capturar lecturas de pico, día, madrugada y energía reactiva.',
    moduleId: 'electricidad',
    submoduleId: 'autolecturas',
    icon: Zap,
  },
  {
    title: 'Bitácora de viajes',
    description: 'Gestionar salidas, destinos, horarios y kilometraje por vehículo.',
    moduleId: 'transporte',
    submoduleId: 'viajes',
    icon: Truck,
  },
  {
    title: 'Catálogos generales',
    description: 'Administrar tarjetas, vehículos, choferes, servicios y tarifas.',
    moduleId: 'generales',
    submoduleId: 'tarjetas',
    icon: CreditCard,
  },
  {
    title: 'Distribuciones de combustible',
    description: 'Planes de combustible, asignaciones a tarjetas, distribución diaria y control.',
    moduleId: 'distribuciones',
    submoduleId: 'dist_panel',
    icon: BarChart3,
  },
];

const STAGE_TEXT: Record<string, string> = {
  estructura_visual: 'Interfaz base operativa',
  pendiente_bd: 'Estructura lista · Pendiente BD',
  pendiente_definicion: 'Estructura base · Pendiente definición',
};

export function DashboardView({ allowedModuleIds, onNavigate }: DashboardViewProps) {
  const { catalogs, electricidadReadings, generalesLoading } = useAppData();

  const visibleModules = allowedModuleIds
    ? NAVIGATION_MODULES.filter((m) => allowedModuleIds.includes(m.id))
    : NAVIGATION_MODULES.filter((m) => m.id !== 'usuarios');
  const visibleQuickAccess = allowedModuleIds
    ? QUICK_ACCESS.filter((q) => allowedModuleIds.includes(q.moduleId))
    : QUICK_ACCESS;

  const canOpenElectricidad = !allowedModuleIds || allowedModuleIds.includes('electricidad');

  const electricityStats = useMemo(() => {
    const serviceIds = new Set(catalogs.servicios_electricos.map((s) => s.id));
    const withReadings = new Set<string>();
    electricidadReadings.forEach((r) => {
      if (serviceIds.has(r.servicioId)) {
        withReadings.add(r.servicioId);
      }
    });
    return {
      totalServices: catalogs.servicios_electricos.length,
      withReadingsCount: withReadings.size,
      totalReadings: electricidadReadings.length,
    };
  }, [catalogs.servicios_electricos, electricidadReadings]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Dashboard General
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Centro de control administrativo y operativo · Empresa de Acueducto y Alcantarillado Aguas Mariel
          </p>
        </div>
      </div>

      <ModuleNotice
        stage="estructura_visual"
        implementedText="Navegación modular, barra lateral, encabezado y control de acceso por rol."
        pendingText="Resumen consolidado de KPIs en la vista principal."
      />

      {/* Indicadores principales conectados a datos reales */}
      <section aria-label="Indicadores generales">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Tarjetas de combustible"
            value={generalesLoading ? '...' : formatNumber(catalogs.tarjetas.length)}
            meta={generalesLoading ? 'Cargando datos...' : 'Consultar en Generales'}
            icon={CreditCard}
            onClick={() => onNavigate('generales', 'tarjetas')}
          />
          <KpiCard
            title="Parque automotor"
            value={generalesLoading ? '...' : formatNumber(catalogs.vehiculos.length)}
            meta={generalesLoading ? 'Cargando datos...' : 'Consultar en Generales'}
            icon={Truck}
            onClick={() => onNavigate('generales', 'vehiculos')}
          />
          <KpiCard
            title="Servicios eléctricos"
            value={generalesLoading ? '...' : formatNumber(electricityStats.totalServices)}
            meta={
              generalesLoading
                ? 'Cargando datos de Electricidad...'
                : `${formatNumber(electricityStats.withReadingsCount)} con lecturas · ${formatNumber(electricityStats.totalReadings)} autolecturas · Ir a Electricidad`
            }
            icon={Zap}
            onClick={() =>
              onNavigate(
                canOpenElectricidad ? 'electricidad' : 'generales',
                canOpenElectricidad ? 'dashboard_electrico' : 'servicios_electricos'
              )
            }
          />
          <KpiCard
            title="Servicios de agua"
            value="—"
            meta="Pendiente de definición funcional"
            icon={Droplets}
            onClick={() => onNavigate('agua', 'agua_control')}
          />
        </div>
      </section>

      {/* Accesos rápidos */}
      <section aria-label="Accesos rápidos">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Accesos rápidos a módulos
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleQuickAccess.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onNavigate(item.moduleId, item.submoduleId)}
                className="group flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      {item.description}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1E3A5F]"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Mapa de progreso modular */}
      <section aria-label="Mapa de módulos del sistema">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Módulos habilitados para tu rol ({visibleModules.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                  <th className="px-5 py-3">Módulo</th>
                  <th className="px-5 py-3">Alcance previsto</th>
                  <th className="px-5 py-3 text-right">Submódulos</th>
                  <th className="px-5 py-3">Estado actual</th>
                  <th className="px-5 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleModules.map((mod) => (
                  <tr key={mod.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      {mod.label}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{mod.shortDescription}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {mod.submodules.length}
                    </td>
                    <td className="px-5 py-3 text-slate-600 whitespace-nowrap">
                      {STAGE_TEXT[mod.stage]}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(mod.id, mod.submodules[0]?.id ?? null)
                        }
                        className="text-xs font-medium text-[#1E3A5F] hover:underline"
                      >
                        Abrir módulo
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
