import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Droplets,
  Fuel,
  Gauge,
  Landmark,
  LayoutDashboard,
  Share2,
  Truck,
  Users,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { isCajaChoferId, isChoferDeBaja, requiresManualAutolectura } from '../../types/generales';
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
  { id: 'grupo_electrogeno', label: 'Grupo Electrógeno', icon: Gauge },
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
    const activeMeterServices = catalogs.servicios_electricos.filter((s) =>
      requiresManualAutolectura(s)
    );
    const serviceIds = new Set(activeMeterServices.map((s) => s.id));
    const withReadings = new Set<string>();
    electricidadReadings.forEach((r) => {
      if (serviceIds.has(r.servicioId)) {
        withReadings.add(r.servicioId);
      }
    });
    return {
      totalServices: activeMeterServices.length,
      withReadingsCount: withReadings.size,
    };
  }, [catalogs.servicios_electricos, electricidadReadings]);

  const generalSummary = useMemo(() => {
    const normalizeFuel = (name: string) =>
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    const fuelById = new Map(catalogs.combustible.map((f) => [f.id, f]));
    const buckets: { key: string; label: string; count: number; saldo: number }[] = [
      { key: 'diesel', label: 'Diésel', count: 0, saldo: 0 },
      { key: 'regular', label: 'Gasolina Regular', count: 0, saldo: 0 },
      { key: 'especial', label: 'Gasolina Especial', count: 0, saldo: 0 },
    ];
    const extraBuckets = new Map<string, { key: string; label: string; count: number; saldo: number }>();

    let totalCardSaldo = 0;
    for (const card of catalogs.tarjetas) {
      const fuelName = fuelById.get(card.combustibleId)?.nombre ?? 'Sin definir';
      const norm = normalizeFuel(fuelName);
      let target: { key: string; label: string; count: number; saldo: number };
      if (norm.includes('diesel')) {
        target = buckets[0];
      } else if (norm.includes('regular')) {
        target = buckets[1];
      } else if (norm.includes('especial')) {
        target = buckets[2];
      } else {
        const existing = extraBuckets.get(norm);
        if (existing) {
          target = existing;
        } else {
          target = { key: norm, label: fuelName, count: 0, saldo: 0 };
          extraBuckets.set(norm, target);
        }
      }
      target.count += 1;
      target.saldo += card.saldoInicial;
      totalCardSaldo += card.saldoInicial;
    }

    const activeVehicles = catalogs.vehiculos.filter((v) => v.estado === 'Activo').length;
    const paralizadosVehicles = catalogs.vehiculos.filter((v) => v.estado === 'Paralizado').length;
    const totalFincimexBalance = catalogs.fincimex.reduce(
      (acc, f) => acc + f.saldoCorrespondiente,
      0
    );
    const mayorServices = catalogs.servicios_electricos.filter(
      (s) => s.tipoConsumidor === 'MAYOR'
    ).length;
    const menorServices = catalogs.servicios_electricos.filter(
      (s) => s.tipoConsumidor === 'MENOR'
    ).length;

    const driverById = new Map(catalogs.choferes.map((c) => [c.id, c]));
    const vehiclesDriverBaja = catalogs.vehiculos.filter((v) => {
      if (!v.choferId || isCajaChoferId(v.choferId)) return false;
      const driver = driverById.get(v.choferId);
      return Boolean(driver && isChoferDeBaja(driver));
    }).length;
    const vehiclesUnassigned = catalogs.vehiculos.filter((v) => !v.choferId).length;
    const vehiclesInCaja = catalogs.vehiculos.filter((v) => isCajaChoferId(v.choferId)).length;
    const cardsWithoutVehicle = catalogs.tarjetas.filter((t) => !t.vehiculoId).length;

    return {
      totalCardSaldo,
      fuelBreakdown: [...buckets, ...Array.from(extraBuckets.values())],
      activeVehicles,
      paralizadosVehicles,
      totalFincimexBalance,
      mayorServices,
      menorServices,
      vehiclesDriverBaja,
      vehiclesUnassigned,
      vehiclesInCaja,
      cardsWithoutVehicle,
    };
  }, [
    catalogs.choferes,
    catalogs.combustible,
    catalogs.fincimex,
    catalogs.servicios_electricos,
    catalogs.tarjetas,
    catalogs.vehiculos,
  ]);

  const operationalAlerts = useMemo(() => {
    const list: {
      id: string;
      tone: 'danger' | 'warning' | 'info';
      title: string;
      count: number;
      detail: string;
      moduleId: ModuleId;
      submoduleId: SubmoduleId;
      canOpen: boolean;
    }[] = [];

    if (generalSummary.vehiclesDriverBaja > 0) {
      list.push({
        id: 'vehiculos_baja',
        tone: 'danger',
        title: 'Vehículos con chofer de baja',
        count: generalSummary.vehiclesDriverBaja,
        detail: 'Requieren reasignación de chofer o pase a Caja.',
        moduleId: 'generales',
        submoduleId: 'vehiculos',
        canOpen: canOpenGenerales,
      });
    }

    if (generalSummary.vehiclesUnassigned > 0) {
      list.push({
        id: 'vehiculos_sin_chofer',
        tone: 'warning',
        title: 'Vehículos sin responsable',
        count: generalSummary.vehiclesUnassigned,
        detail: 'Asigna un chofer activo o marca la opción Caja.',
        moduleId: 'generales',
        submoduleId: 'vehiculos',
        canOpen: canOpenGenerales,
      });
    }

    const pendingElec = Math.max(
      0,
      electricityStats.totalServices - electricityStats.withReadingsCount
    );
    if (pendingElec > 0) {
      list.push({
        id: 'electricidad_sin_lectura',
        tone: 'warning',
        title: 'Servicios eléctricos sin lectura',
        count: pendingElec,
        detail: 'Servicios del padrón aún sin autolectura registrada.',
        moduleId: 'electricidad',
        submoduleId: 'autolecturas',
        canOpen: canOpenElectricidad,
      });
    }

    if (generalSummary.cardsWithoutVehicle > 0 || generalSummary.vehiclesInCaja > 0) {
      const totalReview = generalSummary.cardsWithoutVehicle + generalSummary.vehiclesInCaja;
      list.push({
        id: 'resguardo_caja',
        tone: 'info',
        title: 'Tarjetas / vehículos en resguardo',
        count: totalReview,
        detail: `${generalSummary.cardsWithoutVehicle} tarjetas sin vehículo · ${generalSummary.vehiclesInCaja} vehículos en Caja.`,
        moduleId: 'generales',
        submoduleId: generalSummary.cardsWithoutVehicle > 0 ? 'tarjetas' : 'vehiculos',
        canOpen: canOpenGenerales,
      });
    }

    return list;
  }, [
    canOpenElectricidad,
    canOpenGenerales,
    electricityStats.totalServices,
    electricityStats.withReadingsCount,
    generalSummary.cardsWithoutVehicle,
    generalSummary.vehiclesDriverBaja,
    generalSummary.vehiclesInCaja,
    generalSummary.vehiclesUnassigned,
  ]);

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
                    ? 'bg-[#0B5CAD] text-white'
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
            <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              <button
                type="button"
                disabled={!canOpenGenerales}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'tarjetas') : undefined}
                className={`flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors ${
                  canOpenGenerales
                    ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium leading-tight text-slate-500">
                      Total de tarjetas
                    </p>
                    <p className="mt-1 truncate font-mono text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums xl:text-[17px]">
                      {generalesLoading ? '...' : formatNumber(catalogs.tarjetas.length)}
                    </p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
                  {generalSummary.fuelBreakdown.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-2 text-[10px]">
                      <dt className="truncate font-medium text-slate-500" title={item.label}>
                        {item.label}
                      </dt>
                      <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums">
                        {generalesLoading ? '...' : item.count}
                      </dd>
                    </div>
                  ))}
                </dl>
              </button>

              <button
                type="button"
                disabled={!canOpenGenerales}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'tarjetas') : undefined}
                className={`flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors ${
                  canOpenGenerales
                    ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium leading-tight text-slate-500">
                      Saldo inicial acumulado
                    </p>
                    <p
                      className="mt-1 truncate font-mono text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums xl:text-[17px]"
                      title={generalesLoading ? '' : formatMoney(generalSummary.totalCardSaldo)}
                    >
                      {generalesLoading ? '...' : formatMoney(generalSummary.totalCardSaldo)}
                    </p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                    <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
                  {generalSummary.fuelBreakdown.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-2 text-[10px]">
                      <dt className="truncate font-medium text-slate-500" title={item.label}>
                        {item.label}
                      </dt>
                      <dd
                        className="shrink-0 whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums"
                        title={generalesLoading ? '' : formatMoney(item.saldo)}
                      >
                        {generalesLoading ? '...' : formatMoney(item.saldo)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </button>

              <button
                type="button"
                disabled={!canOpenGenerales}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'vehiculos') : undefined}
                className={`flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors ${
                  canOpenGenerales
                    ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium leading-tight text-slate-500">
                      Parque automotor
                    </p>
                    <p className="mt-1 truncate font-mono text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums xl:text-[17px]">
                      {generalesLoading ? '...' : formatNumber(catalogs.vehiculos.length)}
                    </p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                    <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <dt className="truncate font-medium text-slate-500">Activos</dt>
                    <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-emerald-700 tabular-nums">
                      {generalesLoading ? '...' : generalSummary.activeVehicles}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <dt className="truncate font-medium text-slate-500">Paralizados</dt>
                    <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-amber-700 tabular-nums">
                      {generalesLoading ? '...' : generalSummary.paralizadosVehicles}
                    </dd>
                  </div>
                </dl>
              </button>

              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    canOpenElectricidad ? 'electricidad' : 'generales',
                    canOpenElectricidad ? 'dashboard_electrico' : 'servicios_electricos'
                  )
                }
                className="flex h-full min-w-0 cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium leading-tight text-slate-500">
                      Total de servicios eléctricos
                    </p>
                    <p className="mt-1 truncate font-mono text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums xl:text-[17px]">
                      {generalesLoading ? '...' : formatNumber(electricityStats.totalServices)}
                    </p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <dt className="truncate font-medium text-slate-500">Menores</dt>
                    <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums">
                      {generalesLoading ? '...' : generalSummary.menorServices}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <dt className="truncate font-medium text-slate-500">Mayores</dt>
                    <dd className="shrink-0 whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums">
                      {generalesLoading ? '...' : generalSummary.mayorServices}
                    </dd>
                  </div>
                </dl>
              </button>

              <button
                type="button"
                disabled={!canOpenGenerales}
                onClick={canOpenGenerales ? () => onNavigate('generales', 'fincimex') : undefined}
                className={`flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors ${
                  canOpenGenerales
                    ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium leading-tight text-slate-500">
                      Cuentas FINCIMEX
                    </p>
                    <p className="mt-1 truncate font-mono text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums xl:text-[17px]">
                      {generalesLoading ? '...' : formatNumber(catalogs.fincimex.length)}
                    </p>
                  </div>
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <dt className="truncate font-medium text-slate-500">Saldo base</dt>
                    <dd
                      className="shrink-0 whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums"
                      title={generalesLoading ? '' : formatMoney(generalSummary.totalFincimexBalance)}
                    >
                      {generalesLoading ? '...' : formatMoney(generalSummary.totalFincimexBalance)}
                    </dd>
                  </div>
                </dl>
              </button>
            </div>
          </section>

          {!generalesLoading && operationalAlerts.length > 0 && (
            <section aria-label="Alertas operativas">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                <span>Alertas operativas pendientes</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                {operationalAlerts.map((alert) => {
                  const toneClasses =
                    alert.tone === 'danger'
                      ? 'border-red-200 bg-red-50/70 text-red-900'
                      : alert.tone === 'warning'
                        ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                        : 'border-blue-200 bg-[#EAF3FC] text-[#0B4F8A]';
                  const badgeClasses =
                    alert.tone === 'danger'
                      ? 'bg-red-600 text-white'
                      : alert.tone === 'warning'
                        ? 'bg-amber-600 text-white'
                        : 'bg-[#0B5CAD] text-white';
                  return (
                    <button
                      key={alert.id}
                      type="button"
                      disabled={!alert.canOpen}
                      onClick={
                        alert.canOpen
                          ? () => onNavigate(alert.moduleId, alert.submoduleId)
                          : undefined
                      }
                      className={`flex h-full flex-col justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${toneClasses} ${
                        alert.canOpen ? 'cursor-pointer hover:brightness-[0.98]' : 'cursor-default'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold leading-tight">
                          {alert.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${badgeClasses}`}
                        >
                          {alert.count}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-end justify-between gap-2">
                        <span className="text-[10px] leading-snug opacity-85">{alert.detail}</span>
                        {alert.canOpen && (
                          <ArrowRight className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section aria-label="Accesos rápidos por área operativa">
            <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              <button
                type="button"
                onClick={() => setActiveTab('combustible')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Combustible
                  </span>
                  <Fuel className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Cargas, consumos, saldo vigente en tarjetas y portadores energéticos.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('distribuciones')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Distribuciones
                  </span>
                  <Share2 className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Planes mensuales, asignaciones por tarjeta, ejecución diaria y cumplimiento.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('electricidad')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Electricidad
                  </span>
                  <Zap className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Autolecturas, consumo real vs. plan y servicios pendientes del período.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('grupo_electrogeno')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Grupo Electrógeno
                  </span>
                  <Gauge className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Horas trabajadas, energía generada, índice real y nivel del tanque CUPET.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('agua')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Agua
                  </span>
                  <Droplets className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Instalaciones hídricas registradas y alcance estructural de acueducto.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('transporte')}
                className="flex h-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-semibold text-slate-900">
                    Transporte
                  </span>
                  <Truck className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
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

