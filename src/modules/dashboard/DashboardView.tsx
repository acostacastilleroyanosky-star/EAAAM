import { useMemo } from 'react';
import { CreditCard, Truck, Zap } from 'lucide-react';
import { KpiCard } from '../../components/ui/KpiCard';
import { useAppData } from '../../context/AppDataContext';
import type { ModuleId, SubmoduleId } from '../../types/navigation';
import { formatNumber } from '../../utils/numberFormat';

interface DashboardViewProps {
  allowedModuleIds?: ModuleId[];
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardView({ allowedModuleIds, onNavigate }: DashboardViewProps) {
  const { catalogs, electricidadReadings, generalesLoading } = useAppData();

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
    };
  }, [catalogs.servicios_electricos, electricidadReadings]);

  return (
    <div className="space-y-5">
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

      {/* Indicadores principales compactos en una sola fila */}
      <section aria-label="Indicadores generales">
        <div className="grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3">
          <KpiCard
            compact
            title="Tarjetas de combustible"
            value={generalesLoading ? '...' : formatNumber(catalogs.tarjetas.length)}
            meta={generalesLoading ? 'Cargando...' : 'Ver en Generales'}
            icon={CreditCard}
            onClick={() => onNavigate('generales', 'tarjetas')}
          />
          <KpiCard
            compact
            title="Parque automotor"
            value={generalesLoading ? '...' : formatNumber(catalogs.vehiculos.length)}
            meta={generalesLoading ? 'Cargando...' : 'Ver en Generales'}
            icon={Truck}
            onClick={() => onNavigate('generales', 'vehiculos')}
          />
          <KpiCard
            compact
            title="Servicios eléctricos"
            value={generalesLoading ? '...' : formatNumber(electricityStats.totalServices)}
            meta={
              generalesLoading
                ? 'Cargando...'
                : `${formatNumber(electricityStats.withReadingsCount)} con lecturas · Electricidad`
            }
            icon={Zap}
            onClick={() =>
              onNavigate(
                canOpenElectricidad ? 'electricidad' : 'generales',
                canOpenElectricidad ? 'dashboard_electrico' : 'servicios_electricos'
              )
            }
          />
        </div>
      </section>
    </div>
  );
}
