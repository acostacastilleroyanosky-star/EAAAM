import { useMemo, useState } from 'react';
import {
  CreditCard,
  Droplets,
  Fuel,
  Gauge,
  LayoutDashboard,
  Share2,
  Truck,
  Users,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { KpiCard } from '../../components/ui/KpiCard';
import { useAppData } from '../../context/AppDataContext';
import type { ModuleId, SubmoduleId } from '../../types/navigation';
import { formatMoney, formatNumber } from '../../utils/numberFormat';
import { DashboardCombustiblePanel } from './components/DashboardCombustiblePanel';
import { DashboardDistribucionesPanel } from './components/DashboardDistribucionesPanel';
import { DashboardElectricidadPanel } from './components/DashboardElectricidadPanel';
import { DashboardGeePanel } from './components/DashboardGeePanel';
import {
  DashboardAguaPanel,
  DashboardTransportePanel,
  DashboardUsuariosPanel,
} from './components/DashboardSimpleModulePanels';

type DashboardTabId =
  | 'general'
  | 'combustible'
  | 'distribuciones'
  | 'electricidad'
  | 'grupo_electrogeno'
  | 'agua'
  | 'transporte'
  | 'usuarios';

interface DashboardTabItem {
  id: DashboardTabId;
  label: string;
  icon: LucideIcon;
}

const DASHBOARD_TABS: DashboardTabItem[] = [
  { id: 'general', label: 'General', icon: LayoutDashboard },
  { id: 'combustible', label: 'Combustible', icon: Fuel },
  { id: 'distribuciones', label: 'Distribuciones', icon: Share2 },
  { id: 'electricidad', label: 'Electricidad', icon: Zap },
  { id: 'grupo_electrogeno', label: 'Grupo Eléctrógeno', icon: Gauge },
  { id: 'agua', label: 'Agua', icon: Droplets },
  { id: 'transporte', label: 'Transporte', icon: Truck },
  { id: 'usuarios', label: 'Usuarios', icon: Users },
];

interface DashboardViewProps {
  allowedModuleIds?: ModuleId[];
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardView({ allowedModuleIds, onNavigate }: DashboardViewProps) {
  const { catalogs, electricidadReadings, generalesLoading } = useAppData();
  const [activeTab, setActiveTab] = useState<DashboardTabId>('general');

  const hasModuleAccess = (modId: ModuleId) =>
    !allowedModuleIds || allowedModuleIds.includes(modId);

  const canOpenGenerales = hasModuleAccess('generales');
  const canOpenElectricidad = hasModuleAccess('electricidad');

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
    };
  }, [catalogs.servicios_electricos, electricidadReadings]);

  const generalSummary = useMemo(() => {
    const activeCards = catalogs.tarjetas.filter((t) => t.estado === 'Activa').length;
    const activeVehicles = catalogs.vehiculos.filter((v) => v.estado === 'Activo').length;
    const totalFincimexBalance = catalogs.fincimex.reduce(
      (acc, f) => acc + f.saldoCorrespondiente,
      0
    );
    const mayorServices = catalogs.servicios_electricos.filter(
      (s) => s.tipoConsumidor === 'MAYOR'
    ).length;

    return {
      activeCards,
      activeVehicles,
      totalFincimexBalance,
      mayorServices,
    };
  }, [catalogs.fincimex, catalogs.servicios_electricos, catalogs.tarjetas, catalogs.vehiculos]);

  return (
    <div className="space-y-4">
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

      {/* Pestañas de dashboards por menú encima de las tarjetas KPI */}
      <nav
        aria-label="Dashboards por menú"
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5"
      >
        <div className="flex min-w-max items-center gap-1" role="tablist">
          {DASHBOARD_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  active
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Contenido de cada pestaña */}
      {activeTab === 'general' && (
        <div className="space-y-4">
          <section aria-label="Indicadores generales">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                compact
                title="Tarjetas de combustible"
                value={generalesLoading ? '...' : formatNumber(catalogs.tarjetas.length)}
                meta={
                  generalesLoading
                    ? 'Cargando...'
                    : `${formatNumber(generalSummary.activeCards)} activas · Ver en Generales`
                }
                icon={CreditCard}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'tarjetas') : undefined}
              />
              <KpiCard
                compact
                title="Parque automotor"
                value={generalesLoading ? '...' : formatNumber(catalogs.vehiculos.length)}
                meta={
                  generalesLoading
                    ? 'Cargando...'
                    : `${formatNumber(generalSummary.activeVehicles)} activos · ${formatNumber(catalogs.choferes.length)} choferes`
                }
                icon={Truck}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'vehiculos') : undefined}
              />
              <KpiCard
                compact
                title="Servicios eléctricos"
                value={generalesLoading ? '...' : formatNumber(electricityStats.totalServices)}
                meta={
                  generalesLoading
                    ? 'Cargando...'
                    : `${formatNumber(electricityStats.withReadingsCount)} con lecturas · ${formatNumber(generalSummary.mayorServices)} MAYOR`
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
                compact
                title="Cuentas FINCIMEX"
                value={generalesLoading ? '...' : formatNumber(catalogs.fincimex.length)}
                meta={
                  generalesLoading
                    ? 'Cargando...'
                    : `Base: ${formatMoney(generalSummary.totalFincimexBalance)}`
                }
                icon={Wallet}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'fincimex') : undefined}
              />
            </div>
          </section>

          <section aria-label="Accesos rápidos por área operativa">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <button
                type="button"
                onClick={() => setActiveTab('combustible')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Combustible
                  </span>
                  <Fuel className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Cargas, consumos, saldo vigente en tarjetas y portadores energéticos.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('distribuciones')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Distribuciones
                  </span>
                  <Share2 className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Planes mensuales, asignaciones por tarjeta, ejecución diaria y cumplimiento.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('electricidad')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Electricidad
                  </span>
                  <Zap className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Autolecturas, consumo real vs. plan y servicios pendientes del período.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('grupo_electrogeno')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Grupo Eléctrógeno
                  </span>
                  <Gauge className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Horas trabajadas, energía generada, índice real y nivel del tanque CUPET.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('agua')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Agua
                  </span>
                  <Droplets className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Instalaciones hídricas registradas y alcance estructural de acueducto.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('transporte')}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    Transporte
                  </span>
                  <Truck className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Estado de flota por área, choferes registrados y bitácora de recorridos.
                </p>
              </button>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'combustible' && (
        <DashboardCombustiblePanel
          canOpenModule={hasModuleAccess('control_combustible')}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'distribuciones' && (
        <DashboardDistribucionesPanel
          canOpenModule={hasModuleAccess('distribuciones')}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'electricidad' && (
        <DashboardElectricidadPanel
          canOpenModule={canOpenElectricidad}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'grupo_electrogeno' && (
        <DashboardGeePanel
          canOpenModule={hasModuleAccess('grupo_electrogeno')}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'agua' && (
        <DashboardAguaPanel
          canOpenModule={hasModuleAccess('agua')}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'transporte' && (
        <DashboardTransportePanel
          canOpenModule={hasModuleAccess('transporte')}
          onNavigate={onNavigate}
        />
      )}

      {activeTab === 'usuarios' && (
        <DashboardUsuariosPanel
          canOpenModule={Boolean(allowedModuleIds?.includes('usuarios'))}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}

