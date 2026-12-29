import { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  Fuel,
  Wallet,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import { computeCurrentBalancesMap, round2 } from '../../../services/combustibleEngine';
import { SPANISH_MONTHS } from '../../../services/distribucionesEngine';
import type { ModuleId, SubmoduleId } from '../../../types/navigation';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';
import {
  FuelDistributionChart,
  MonthlyBehaviorChart,
} from '../../combustible/components/CombustibleCharts';

interface DashboardCombustiblePanelProps {
  canOpenModule: boolean;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

export function DashboardCombustiblePanel({
  canOpenModule,
  onNavigate,
}: DashboardCombustiblePanelProps) {
  const { catalogs, fuelMovements } = useAppData();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>(() => String(currentYear));
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [selectedFuelId, setSelectedFuelId] = useState<string>('todos');

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    fuelMovements.forEach((m) => {
      const y = Number(m.fecha.slice(0, 4));
      if (Number.isInteger(y) && y > 1990) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, fuelMovements]);

  const currentBalancesMap = useMemo(
    () =>
      computeCurrentBalancesMap(
        catalogs.tarjetas,
        catalogs.combustible,
        fuelMovements
      ),
    [catalogs.tarjetas, catalogs.combustible, fuelMovements]
  );

  const resumenData = useMemo(() => {
    const movs = fuelMovements.filter((m) => {
      if (selectedFuelId !== 'todos' && m.combustibleId !== selectedFuelId) return false;
      if (selectedYear !== 'all' && !m.fecha.startsWith(selectedYear)) return false;
      if (
        selectedYear !== 'all' &&
        selectedMonth !== 'all' &&
        m.fecha.slice(5, 7) !== selectedMonth
      ) {
        return false;
      }
      return true;
    });

    const filteredCards = catalogs.tarjetas.filter(
      (t) => selectedFuelId === 'todos' || t.combustibleId === selectedFuelId
    );

    const totalLitrosCargados = round2(
      movs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
    );
    const totalLitrosConsumidos = round2(
      movs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.litros, 0)
    );
    const totalCargasCup = round2(
      movs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.importeCup, 0)
    );
    const totalConsumosCup = round2(
      movs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + m.importeCup, 0)
    );
    const saldoDisponibleCup = round2(
      filteredCards.reduce(
        (acc, t) => acc + (currentBalancesMap.get(t.id)?.saldoCup ?? t.saldoInicial),
        0
      )
    );
    const saldoDisponibleLitros = round2(
      filteredCards.reduce(
        (acc, t) => acc + (currentBalancesMap.get(t.id)?.saldoLitros ?? 0),
        0
      )
    );

    const monthMap = new Map<
      string,
      {
        monthKey: string;
        label: string;
        cargasLitros: number;
        consumosLitros: number;
        cargasCup: number;
        consumosCup: number;
      }
    >();

    for (const m of movs) {
      const monthKey = m.fecha.slice(0, 7);
      const monthIdx = Number(m.fecha.slice(5, 7)) - 1;
      const monthShort = SPANISH_MONTHS[monthIdx]?.slice(0, 3) ?? m.fecha.slice(5, 7);
      const existing = monthMap.get(monthKey) ?? {
        monthKey,
        label: `${monthShort} ${m.fecha.slice(2, 4)}`,
        cargasLitros: 0,
        consumosLitros: 0,
        cargasCup: 0,
        consumosCup: 0,
      };
      if (m.tipoOperacion === 'Carga') {
        existing.cargasLitros = round2(existing.cargasLitros + m.litros);
        existing.cargasCup = round2(existing.cargasCup + m.importeCup);
      } else {
        existing.consumosLitros = round2(existing.consumosLitros + m.litros);
        existing.consumosCup = round2(existing.consumosCup + m.importeCup);
      }
      monthMap.set(monthKey, existing);
    }

    const monthlySeries = Array.from(monthMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );

    const fuelBreakdown = catalogs.combustible
      .filter((c) => selectedFuelId === 'todos' || c.id === selectedFuelId)
      .map((c) => {
        const fMovs = movs.filter((m) => m.combustibleId === c.id);
        const fCards = catalogs.tarjetas.filter((t) => t.combustibleId === c.id);
        const dispCup = round2(
          fCards.reduce(
            (a, t) => a + (currentBalancesMap.get(t.id)?.saldoCup ?? t.saldoInicial),
            0
          )
        );
        const dispLitros = round2(
          fCards.reduce(
            (a, t) => a + (currentBalancesMap.get(t.id)?.saldoLitros ?? 0),
            0
          )
        );
        return {
          id: c.id,
          nombre: c.nombre,
          cargasLitros: round2(
            fMovs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + m.litros, 0)
          ),
          consumosLitros: round2(
            fMovs
              .filter((m) => m.tipoOperacion === 'Consumo')
              .reduce((a, m) => a + m.litros, 0)
          ),
          importeCup: round2(fMovs.reduce((a, m) => a + m.importeCup, 0)),
          saldoDisponibleCup: dispCup,
          saldoDisponibleLitros: dispLitros,
        };
      });

    return {
      totalLitrosCargados,
      totalLitrosConsumidos,
      totalCargasCup,
      totalConsumosCup,
      saldoDisponibleCup,
      saldoDisponibleLitros,
      monthlySeries,
      fuelBreakdown,
      movementsCount: movs.length,
    };
  }, [
    catalogs.combustible,
    catalogs.tarjetas,
    currentBalancesMap,
    fuelMovements,
    selectedFuelId,
    selectedMonth,
    selectedYear,
  ]);

  return (
    <div className="space-y-4">
      {/* Barra compacta de filtros y acceso directo */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Año de combustible"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
          >
            <option value="all">Todos los años</option>
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                Año {yr}
              </option>
            ))}
          </select>

          <select
            aria-label="Mes de combustible"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            disabled={selectedYear === 'all'}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="all">Todos los meses</option>
            {SPANISH_MONTHS.map((label, idx) => {
              const val = String(idx + 1).padStart(2, '0');
              return (
                <option key={val} value={val}>
                  {label}
                </option>
              );
            })}
          </select>

          <select
            aria-label="Filtrar por portador de combustible"
            value={selectedFuelId}
            onChange={(e) => setSelectedFuelId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="todos">Todos los combustibles</option>
            {catalogs.combustible.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>

          <span className="px-1 font-mono text-xs tabular-nums text-slate-500">
            {resumenData.movementsCount} movimientos
          </span>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('control_combustible', 'resumen_tarjetas')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Combustible y Lubricantes</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          compact
          title="Total litros cargados"
          value={`${formatNumber(resumenData.totalLitrosCargados)} L`}
          meta={`Importe: ${formatMoney(resumenData.totalCargasCup)}`}
          icon={ArrowUpCircle}
        />
        <KpiCard
          compact
          title="Total litros consumidos"
          value={`${formatNumber(resumenData.totalLitrosConsumidos)} L`}
          meta={`Importe: ${formatMoney(resumenData.totalConsumosCup)}`}
          icon={ArrowDownCircle}
        />
        <KpiCard
          compact
          title="Saldo disponible en tarjetas"
          value={formatMoney(resumenData.saldoDisponibleCup)}
          meta={`${formatNumber(resumenData.saldoDisponibleLitros)} L disponibles`}
          icon={Wallet}
        />
        <KpiCard
          compact
          title="Total importes en CUP"
          value={formatMoney(
            round2(resumenData.totalCargasCup + resumenData.totalConsumosCup)
          )}
          meta="Cargas + consumos del período"
          icon={Fuel}
        />
      </div>

      {/* Gráficas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MonthlyBehaviorChart data={resumenData.monthlySeries} />
        <FuelDistributionChart items={resumenData.fuelBreakdown} />
      </div>
    </div>
  );
}
