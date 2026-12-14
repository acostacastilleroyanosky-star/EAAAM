import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  Calendar,
  Clock,
  Fuel,
  Gauge,
  Timer,
  Zap,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import {
  computeGeneratorDashboardStats,
  round2,
  SPANISH_MONTHS,
} from '../../../services/grupoElectrogenoEngine';
import type { ModuleId, SubmoduleId } from '../../../types/navigation';
import { formatNumber } from '../../../utils/numberFormat';
import { CupetFuelTankWidget } from '../../grupoElectrogeno/components/CupetFuelTankWidget';

interface DashboardGeePanelProps {
  canOpenModule: boolean;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardGeePanel({
  canOpenModule,
  onNavigate,
}: DashboardGeePanelProps) {
  const { grupoElectrogeno } = useAppData();
  const { generators, operations, uneMonthly } = grupoElectrogeno;

  const currentYear = new Date().getFullYear();
  const [selectedGeneratorId, setSelectedGeneratorId] = useState<string>(
    () => generators[0]?.id ?? ''
  );
  const [selectedYear, setSelectedYear] = useState<number>(() => currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(
    () => new Date().getMonth() + 1
  );

  const activeGenerator = useMemo(
    () => generators.find((g) => g.id === selectedGeneratorId) ?? generators[0],
    [generators, selectedGeneratorId]
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, selectedYear]);
    operations.forEach((op) => {
      const yr = Number(op.fecha.slice(0, 4));
      if (Number.isInteger(yr) && yr > 1990) years.add(yr);
    });
    uneMonthly.forEach((u) => {
      if (Number.isInteger(u.year)) years.add(u.year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, operations, selectedYear, uneMonthly]);

  const activePeriodLabel =
    selectedMonth === 'all'
      ? `Año ${selectedYear}`
      : `${SPANISH_MONTHS[selectedMonth - 1]} ${selectedYear}`;

  const dashboardStats = useMemo(() => {
    if (!activeGenerator) return null;
    return computeGeneratorDashboardStats({
      generator: activeGenerator,
      operations,
      year: selectedYear,
      month: selectedMonth,
    });
  }, [activeGenerator, operations, selectedMonth, selectedYear]);

  if (!activeGenerator || !dashboardStats) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
        No hay grupos electrógenos configurados todavía.
      </div>
    );
  }

  const reservaMinimaLitros = round2(
    activeGenerator.parameters.parametroCoberturaReserva1 +
      activeGenerator.parameters.parametroCoberturaReserva2
  );

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {generators.length > 1 && (
            <select
              aria-label="Seleccionar grupo electrógeno"
              value={activeGenerator.id}
              onChange={(e) => setSelectedGeneratorId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              {generators.map((g) => (
                <option key={g.id} value={g.id}>
                  IDGEE {g.idgee} — {g.entidadObjetivo}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Año del grupo electrógeno"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
          >
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                Año {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Mes del grupo electrógeno"
            value={selectedMonth}
            onChange={(e) =>
              setSelectedMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">Todos los meses</option>
            {SPANISH_MONTHS.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('grupo_electrogeno', 'gee_panel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A5F] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Grupo Electrógeno</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* 4 filas x 2 columnas a la izquierda + Tanque CUPET a la derecha */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
        <div className="grid grid-cols-2 gap-2.5 lg:col-span-7">
          <KpiCard
            compact
            title="Total horas trabajadas"
            value={`${formatNumber(dashboardStats.totalHorasTrabajadas)} h`}
            meta={activePeriodLabel}
            icon={Clock}
          />
          <KpiCard
            compact
            title="Total energía generada"
            value={formatNumber(dashboardStats.totalEnergiaGenerada)}
            meta={`Coef.: ${formatNumber(activeGenerator.parameters.coeficienteEnergia)}`}
            icon={Zap}
          />
          <KpiCard
            compact
            title="Combustible abastecido"
            value={`${formatNumber(dashboardStats.totalCombustibleAbastecido)} L`}
            meta="Entradas al tanque"
            icon={Fuel}
          />
          <KpiCard
            compact
            title="Combustible consumido"
            value={`${formatNumber(dashboardStats.totalCombustibleConsumido)} L`}
            meta="Consumo real registrado"
            icon={Activity}
          />
          <KpiCard
            compact
            title="Existencia combustible"
            value={
              dashboardStats.existenciaActualCombustible !== null
                ? `${formatNumber(dashboardStats.existenciaActualCombustible)} L`
                : 'Sin registros'
            }
            meta={
              dashboardStats.ultimaOperacionPeriodo
                ? `Saldo al ${dashboardStats.ultimaOperacionPeriodo.fecha}`
                : 'Sin registros en el período'
            }
            icon={BatteryCharging}
          />
          <KpiCard
            compact
            title="Índice real consumo (IC)"
            value={
              dashboardStats.indiceRealConsumo !== null
                ? `${formatNumber(dashboardStats.indiceRealConsumo)} L/h`
                : 'No disponible'
            }
            meta={
              dashboardStats.totalHorasTrabajadas > 0
                ? 'Consumido / Horas trabajadas'
                : 'Requiere horas > 0.00'
            }
            icon={Gauge}
          />
          <KpiCard
            compact
            title="Cobertura estimada (h)"
            value={
              dashboardStats.coberturaHoras !== null
                ? dashboardStats.coberturaHoras < 0
                  ? '0.00 h'
                  : `${formatNumber(dashboardStats.coberturaHoras)} h`
                : 'No disponible'
            }
            meta={
              dashboardStats.existenciaActualCombustible === null
                ? `Reserva: ${formatNumber(reservaMinimaLitros)} L`
                : dashboardStats.bajoReservaMinima
                  ? `Bajo reserva (${formatNumber(reservaMinimaLitros)} L)`
                  : `${formatNumber(activeGenerator.parameters.indiceConCargaLh)} L/h · res. ${formatNumber(reservaMinimaLitros)} L`
            }
            icon={Timer}
          />
          <KpiCard
            compact
            title="Cobertura estimada (d)"
            value={
              dashboardStats.coberturaDias !== null
                ? dashboardStats.coberturaDias < 0
                  ? '0.00 d'
                  : `${formatNumber(dashboardStats.coberturaDias)} d`
                : 'No disponible'
            }
            meta="Cobertura en horas / 24"
            icon={Calendar}
          />
        </div>

        <div className="flex lg:col-span-5">
          <CupetFuelTankWidget
            currentLiters={dashboardStats.ultimaOperacion?.existenciaActual ?? null}
            generatorCode={activeGenerator.idgee}
            generatorLocation={activeGenerator.entidadObjetivo}
            minReserveLiters={reservaMinimaLitros}
            maxCapacityLiters={10000}
          />
        </div>
      </div>

      {dashboardStats.alertasHorarioCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Hay <strong className="tabular-nums">{dashboardStats.alertasHorarioCount}</strong>{' '}
            operación(es) en el período donde el horómetro difiere del intervalo horario ingresado.
          </span>
        </div>
      )}
    </div>
  );
}
