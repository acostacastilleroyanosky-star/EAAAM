import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { computeCardSubmayorPeriod, round2 } from '../../../services/combustibleEngine';
import type { FuelMovementRecord } from '../../../types/combustible';
import type {
  CombustibleRecord,
  GeneralesCatalogState,
  TarjetaCombustibleRecord,
} from '../../../types/generales';
import { escapeCsvCell } from '../../../utils/exportSanitize';
import { formatNumber } from '../../../utils/numberFormat';
import { EntityDistributionCard } from './CombustibleCharts';

const MONTHS_ES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

interface ResumenTarjetasViewProps {
  catalogs: GeneralesCatalogState;
  fuelMovements: FuelMovementRecord[];
  availableYears: string[];
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

interface ResumenRow {
  card: TarjetaCombustibleRecord;
  matriculaLabel: string;
  inicialCup: number;
  inicialLitros: number;
  cargasCup: number;
  cargasLitros: number;
  consumosCup: number;
  consumosLitros: number;
  finalCup: number;
  finalLitros: number;
  hasMovement: boolean;
}

interface ResumenSection {
  fuel: CombustibleRecord;
  visibleRows: ResumenRow[];
  totals: {
    inicialCup: number;
    inicialLitros: number;
    cargasCup: number;
    cargasLitros: number;
    consumosCup: number;
    consumosLitros: number;
    finalCup: number;
    finalLitros: number;
  };
}

function normalizeFuelName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function getFuelSortRank(name: string): number {
  const n = normalizeFuelName(name);
  if ((n.includes('diesel') || n.includes('gasoil')) && !n.includes('especial')) return 0;
  if (n.includes('diesel') || n.includes('gasoil')) return 1;
  if (n.includes('gasolina') && n.includes('regular')) return 2;
  if (n.includes('gasolina') && n.includes('especial')) return 3;
  return 10;
}

function downloadResumenCsv(filename: string, sections: ResumenSection[], periodLabel: string) {
  const lines: string[][] = [
    ['EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL', periodLabel],
    [],
  ];

  for (const section of sections) {
    lines.push([`MOVIMIENTO DE COMBUSTIBLE POR TARJETAS — ${section.fuel.nombre}`]);
    lines.push([
      'Tarjeta Magnética',
      'Matrícula',
      'Existencia Inicial (Importe)',
      'Existencia Inicial (Litros)',
      'Cargas (Importe)',
      'Cargas (Litros)',
      'Consumos (Importe)',
      'Consumos (Litros)',
      'Existencia Final (Importe)',
      'Existencia Final (Litros)',
    ]);
    for (const row of section.visibleRows) {
      lines.push([
        row.card.numeroTarjeta,
        row.matriculaLabel,
        row.inicialCup.toFixed(2),
        row.inicialLitros.toFixed(2),
        row.cargasCup.toFixed(2),
        row.cargasLitros.toFixed(2),
        row.consumosCup.toFixed(2),
        row.consumosLitros.toFixed(2),
        row.finalCup.toFixed(2),
        row.finalLitros.toFixed(2),
      ]);
    }
    lines.push([
      'TOTAL',
      '',
      section.totals.inicialCup.toFixed(2),
      section.totals.inicialLitros.toFixed(2),
      section.totals.cargasCup.toFixed(2),
      section.totals.cargasLitros.toFixed(2),
      section.totals.consumosCup.toFixed(2),
      section.totals.consumosLitros.toFixed(2),
      section.totals.finalCup.toFixed(2),
      section.totals.finalLitros.toFixed(2),
    ]);
    lines.push([]);
  }

  const csv = `\uFEFF${lines.map((r) => r.map(escapeCsvCell).join(',')).join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ResumenTarjetasView({
  catalogs,
  fuelMovements,
  availableYears,
  onNotify,
}: ResumenTarjetasViewProps) {
  const [selectedYear, setSelectedYear] = useState<string>(() => String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [onlyWithMovement, setOnlyWithMovement] = useState<boolean>(false);

  const vehicleById = useMemo(
    () => new Map(catalogs.vehiculos.map((v) => [v.id, v])),
    [catalogs.vehiculos]
  );

  const cardById = useMemo(
    () => new Map(catalogs.tarjetas.map((t) => [t.id, t])),
    [catalogs.tarjetas]
  );

  const sections = useMemo<ResumenSection[]>(() => {
    const sortedFuels = [...catalogs.combustible].sort((a, b) => {
      const rankDiff = getFuelSortRank(a.nombre) - getFuelSortRank(b.nombre);
      if (rankDiff !== 0) return rankDiff;
      return a.nombre.localeCompare(b.nombre, 'es');
    });

    const result: ResumenSection[] = [];

    for (const fuel of sortedFuels) {
      const cardsOfFuel = catalogs.tarjetas
        .filter((t) => t.combustibleId === fuel.id)
        .sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es', { numeric: true }));

      if (cardsOfFuel.length === 0) continue;

      const allRows: ResumenRow[] = cardsOfFuel.map((card) => {
        const period = computeCardSubmayorPeriod(
          card,
          fuel,
          fuelMovements,
          selectedYear,
          selectedMonth
        );
        const vehicle = card.vehiculoId ? vehicleById.get(card.vehiculoId) : undefined;
        const matriculaLabel = vehicle
          ? vehicle.matricula
          : card.estado === 'Reserva'
            ? 'Reserva'
            : '—';

        return {
          card,
          matriculaLabel,
          inicialCup: period.saldoInicialCup,
          inicialLitros: period.saldoInicialLitros,
          cargasCup: period.totalCargasCup,
          cargasLitros: period.totalCargasLitros,
          consumosCup: period.totalConsumosCup,
          consumosLitros: period.totalConsumosLitros,
          finalCup: period.saldoFinalCup,
          finalLitros: period.saldoFinalLitros,
          hasMovement: period.movimientos.length > 0,
        };
      });

      const visibleRows = onlyWithMovement
        ? allRows.filter((r) => r.hasMovement)
        : allRows;

      // Los totales siempre incluyen todas las tarjetas de ese combustible, incluso las ocultas por el filtro
      const totals = {
        inicialCup: round2(allRows.reduce((acc, r) => acc + r.inicialCup, 0)),
        inicialLitros: round2(allRows.reduce((acc, r) => acc + r.inicialLitros, 0)),
        cargasCup: round2(allRows.reduce((acc, r) => acc + r.cargasCup, 0)),
        cargasLitros: round2(allRows.reduce((acc, r) => acc + r.cargasLitros, 0)),
        consumosCup: round2(allRows.reduce((acc, r) => acc + r.consumosCup, 0)),
        consumosLitros: round2(allRows.reduce((acc, r) => acc + r.consumosLitros, 0)),
        finalCup: round2(allRows.reduce((acc, r) => acc + r.finalCup, 0)),
        finalLitros: round2(allRows.reduce((acc, r) => acc + r.finalLitros, 0)),
      };

      result.push({ fuel, visibleRows, totals });
    }

    return result;
  }, [catalogs.combustible, catalogs.tarjetas, fuelMovements, selectedYear, selectedMonth, onlyWithMovement, vehicleById]);

  const vehicleBreakdown = useMemo(() => {
    const movs = fuelMovements.filter((m) => {
      if (selectedYear !== 'all' && !m.fecha.startsWith(selectedYear)) return false;
      if (selectedYear !== 'all' && selectedMonth !== 'all' && m.fecha.slice(5, 7) !== selectedMonth) {
        return false;
      }
      return true;
    });

    // Agrupar siempre según el vehículo actualmente asignado a cada tarjeta
    // para coincidir exactamente con las tablas "Movimiento de combustible por tarjetas"
    return catalogs.vehiculos
      .map((v) => {
        const assignedCardNumbers = catalogs.tarjetas
          .filter((t) => t.vehiculoId === v.id)
          .sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es', { numeric: true }))
          .map((t) => t.numeroTarjeta);

        const vMovs = movs.filter((m) => {
          const card = cardById.get(m.tarjetaId);
          const effectiveVehiculoId = card ? card.vehiculoId : m.vehiculoId;
          return effectiveVehiculoId === v.id;
        });

        const baseSubtitle = `${v.marca} ${v.modelo} · ${v.area}`;
        const subtitle =
          assignedCardNumbers.length > 0
            ? `Tarj. ${assignedCardNumbers.join(', ')} · ${baseSubtitle}`
            : baseSubtitle;

        return {
          id: v.id,
          title: v.matricula,
          subtitle,
          litrosCargados: round2(
            vMovs.filter((m) => m.tipoOperacion === 'Carga').reduce((a, m) => a + round2(m.litros), 0)
          ),
          litrosConsumidos: round2(
            vMovs.filter((m) => m.tipoOperacion === 'Consumo').reduce((a, m) => a + round2(m.litros), 0)
          ),
          importeCup: round2(vMovs.reduce((a, m) => a + round2(m.importeCup), 0)),
        };
      })
      .filter((v) => v.litrosCargados > 0 || v.litrosConsumidos > 0)
      .sort((a, b) => b.litrosConsumidos - a.litrosConsumidos);
  }, [catalogs.vehiculos, catalogs.tarjetas, cardById, fuelMovements, selectedYear, selectedMonth]);

  const monthLabel =
    selectedYear === 'all'
      ? 'Todos'
      : selectedMonth === 'all'
        ? 'Todos los meses'
        : MONTHS_ES.find((m) => m.value === selectedMonth)?.label ?? selectedMonth;

  const yearDisplay = selectedYear === 'all' ? 'Histórico' : selectedYear;

  return (
    <div className="space-y-4">
      {/* Barra de filtros y acciones */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Año del resumen"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="all">Todos los años</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Año {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Mes del resumen"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            disabled={selectedYear === 'all'}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="all">Todos los meses</option>
            {MONTHS_ES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
            <input
              type="checkbox"
              checked={onlyWithMovement}
              onChange={(e) => setOnlyWithMovement(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD]"
            />
            Solo tarjetas con movimiento
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={sections.length === 0}
            onClick={() => {
              downloadResumenCsv(
                `eaaam_resumen_tarjetas_${selectedYear}_${selectedMonth}.csv`,
                sections,
                `${monthLabel} ${yearDisplay}`
              );
              onNotify(
                'Resumen exportado',
                'Se generó el archivo CSV con las tablas resumen por combustible.',
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Exportar CSV
          </button>
          <button
            type="button"
            disabled={sections.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir / Exportar PDF
          </button>
        </div>
      </div>

      <div className="print-area space-y-6">
        {sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No hay tarjetas de combustible registradas
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Registra primero combustibles y tarjetas en el módulo Generales.
            </p>
          </div>
        ) : (
          <>
            {/* Encabezado institucional del modelo */}
            <div className="resumen-print-header overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B4F8A] px-5 py-3 text-white">
                <div className="text-center sm:text-left">
                  <h2 className="font-display text-sm font-bold tracking-wide uppercase">
                    Empresa de Acueducto y Alcantarillado Aguas Mariel
                  </h2>
                  <p className="text-[11px] text-blue-100">
                    Resumen de movimiento de combustible por tarjetas magnéticas
                  </p>
                </div>
                <div className="font-mono text-sm font-bold tabular-nums">{yearDisplay}</div>
              </div>
            </div>

            {sections.map((section) => (
              <div
                key={section.fuel.id}
                className="resumen-table-card overflow-hidden rounded-xl border border-slate-300 bg-white"
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      {/* Fila título similar al Excel: Mes | MOVIMIENTO DE COMBUSTIBLE POR TARJETAS | Combustible */}
                      <tr className="border-b border-slate-300 bg-[#EAF3FC] text-[#083D6D]">
                        <th
                          colSpan={2}
                          className="border-r border-slate-300 px-3 py-2 text-center align-middle text-[11px] font-semibold"
                        >
                          Mes: <span className="font-bold text-slate-900">{monthLabel}</span>
                        </th>
                        <th
                          colSpan={6}
                          className="border-r border-slate-300 px-3 py-2 text-center text-xs font-bold tracking-wide uppercase"
                        >
                          Movimiento de combustible por tarjetas
                        </th>
                        <th
                          colSpan={2}
                          className="px-3 py-2 text-center text-xs font-bold text-[#0B4F8A]"
                        >
                          {section.fuel.nombre}
                        </th>
                      </tr>

                      {/* Encabezados agrupados */}
                      <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-semibold text-slate-700">
                        <th
                          rowSpan={2}
                          className="border-r border-slate-300 px-2.5 py-2 text-center whitespace-nowrap"
                        >
                          Tarjeta
                          <br />
                          Magnética
                        </th>
                        <th
                          rowSpan={2}
                          className="border-r border-slate-300 px-2.5 py-2 text-center whitespace-nowrap"
                        >
                          Matrícula
                        </th>
                        <th colSpan={2} className="border-r border-slate-300 px-2 py-1.5 text-center">
                          Existencia Inicial
                        </th>
                        <th colSpan={2} className="border-r border-slate-300 px-2 py-1.5 text-center">
                          Cargas
                        </th>
                        <th colSpan={2} className="border-r border-slate-300 px-2 py-1.5 text-center">
                          Consumos
                        </th>
                        <th colSpan={2} className="px-2 py-1.5 text-center">
                          Existencia Final
                        </th>
                      </tr>

                      <tr className="border-b border-slate-300 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="border-r border-slate-200 px-2.5 py-1 text-center">Importe</th>
                        <th className="border-r border-slate-300 px-2.5 py-1 text-center">Litros</th>
                        <th className="border-r border-slate-200 px-2.5 py-1 text-center">Importe</th>
                        <th className="border-r border-slate-300 px-2.5 py-1 text-center">Litros</th>
                        <th className="border-r border-slate-200 px-2.5 py-1 text-center">Importe</th>
                        <th className="border-r border-slate-300 px-2.5 py-1 text-center">Litros</th>
                        <th className="border-r border-slate-200 px-2.5 py-1 text-center">Importe</th>
                        <th className="px-2.5 py-1 text-center">Litros</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200">
                      {section.visibleRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10}
                            className="bg-slate-50/40 px-3 py-4 text-center text-xs text-slate-500"
                          >
                            Sin tarjetas con movimiento en este período (los totales incluyen todas las tarjetas).
                          </td>
                        </tr>
                      ) : (
                        section.visibleRows.map((row) => (
                          <tr
                            key={row.card.id}
                            className={
                              row.hasMovement
                                ? 'bg-white hover:bg-blue-50/40'
                                : 'bg-slate-50/50 text-slate-600 hover:bg-slate-50'
                            }
                          >
                            <td className="border-r border-slate-200 px-2.5 py-1.5 text-center font-mono font-semibold text-slate-900">
                              {row.card.numeroTarjeta}
                            </td>
                            <td className="border-r border-slate-200 px-2.5 py-1.5 text-center font-mono text-[11px] text-slate-700">
                              {row.matriculaLabel}
                            </td>
                            <td className="border-r border-slate-200 px-2.5 py-1.5 text-center font-mono tabular-nums">
                              {formatNumber(row.inicialCup)}
                            </td>
                            <td className="border-r border-slate-300 px-2.5 py-1.5 text-center font-mono tabular-nums text-slate-600">
                              {formatNumber(row.inicialLitros)}
                            </td>
                            <td
                              className={`border-r border-slate-200 px-2.5 py-1.5 text-center font-mono tabular-nums ${
                                row.cargasCup > 0 ? 'font-medium text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {formatNumber(row.cargasCup)}
                            </td>
                            <td
                              className={`border-r border-slate-300 px-2.5 py-1.5 text-center font-mono tabular-nums ${
                                row.cargasLitros > 0 ? 'font-medium text-emerald-700' : 'text-slate-400'
                              }`}
                            >
                              {formatNumber(row.cargasLitros)}
                            </td>
                            <td
                              className={`border-r border-slate-200 px-2.5 py-1.5 text-center font-mono tabular-nums ${
                                row.consumosCup > 0 ? 'font-medium text-amber-700' : 'text-slate-400'
                              }`}
                            >
                              {formatNumber(row.consumosCup)}
                            </td>
                            <td
                              className={`border-r border-slate-300 px-2.5 py-1.5 text-center font-mono tabular-nums ${
                                row.consumosLitros > 0 ? 'font-medium text-amber-700' : 'text-slate-400'
                              }`}
                            >
                              {formatNumber(row.consumosLitros)}
                            </td>
                            <td className="border-r border-slate-200 px-2.5 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(row.finalCup)}
                            </td>
                            <td className="px-2.5 py-1.5 text-center font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumber(row.finalLitros)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>

                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                        <td
                          colSpan={2}
                          className="border-r border-slate-300 px-3 py-2 text-center tracking-wide uppercase"
                        >
                          Total
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono tabular-nums">
                          {formatNumber(section.totals.inicialCup)}
                        </td>
                        <td className="border-r border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                          {formatNumber(section.totals.inicialLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono tabular-nums text-emerald-800">
                          {formatNumber(section.totals.cargasCup)}
                        </td>
                        <td className="border-r border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums text-emerald-800">
                          {formatNumber(section.totals.cargasLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono tabular-nums text-amber-800">
                          {formatNumber(section.totals.consumosCup)}
                        </td>
                        <td className="border-r border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums text-amber-800">
                          {formatNumber(section.totals.consumosLitros)}
                        </td>
                        <td className="border-r border-slate-200 px-2.5 py-2 text-center font-mono tabular-nums text-[#083D6D]">
                          {formatNumber(section.totals.finalCup)}
                        </td>
                        <td className="px-2.5 py-2 text-center font-mono tabular-nums text-[#083D6D]">
                          {formatNumber(section.totals.finalLitros)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ))}
          </>
        )}

        {/* Distribución por vehículos */}
        <div className="resumen-distribution-card">
          <EntityDistributionCard
            title="Distribución por vehículos"
            subtitle="Litros operados e importes según vehículo vinculado en los movimientos"
            items={vehicleBreakdown}
          />
        </div>
      </div>
    </div>
  );
}
