import { useMemo, useState } from 'react';
import { Calendar, Download, Info, Printer } from 'lucide-react';
import { downloadSafeCsv } from '../../../utils/exportSanitize';
import {
  MODELO_5073_COLUMNS,
  MODELO_5073_METADATA,
  MODELO_5073_MONTHS,
  MODELO_5073_ROWS,
  MODELO_5073_SIGNATORIES,
} from './modelo5073Config';

interface Modelo5073ViewProps {
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function Modelo5073View({ onNotify }: Modelo5073ViewProps) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const [selectedYear, setSelectedYear] = useState<string>(String(currentYear));
  const [selectedMonth, setSelectedMonth] = useState<string>(
    String(now.getMonth() + 1).padStart(2, '0')
  );

  const yearOptions = useMemo(() => {
    const years: string[] = [];
    const startYear = Math.min(2024, currentYear - 2);
    const endYear = currentYear + 1;
    for (let y = endYear; y >= startYear; y -= 1) {
      years.push(String(y));
    }
    return years;
  }, [currentYear]);

  const selectedMonthLabel = useMemo(
    () =>
      MODELO_5073_MONTHS.find((m) => m.value === selectedMonth)?.label ?? 'Noviembre',
    [selectedMonth]
  );

  const handleExportCsv = () => {
    const headers = [
      'Productos (A)',
      'FILA (B)',
      'U. M. (C)',
      ...MODELO_5073_COLUMNS.map((c) => `${c.num} - ${c.label}`),
    ];

    const rows = MODELO_5073_ROWS.filter((r) => r.kind !== 'separator').map((row) => [
      row.producto,
      row.fila,
      row.um,
      ...MODELO_5073_COLUMNS.map((col) =>
        row.blockedColumns.includes(col.num) ? 'N/A' : ''
      ),
    ]);

    downloadSafeCsv(
      `eaaam_modelo_5073_${selectedYear}_${selectedMonth}.csv`,
      headers,
      rows
    );
    onNotify(
      'Plantilla CSV exportada',
      `Se descargó la estructura vacía del Modelo 5073-09 correspondiente a ${selectedMonthLabel} ${selectedYear}.`,
      'success'
    );
  };

  return (
    <div className="space-y-4">
      {/* Barra de filtros y acciones */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B4F8A]">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            <span>Período del modelo</span>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="modelo-5073-mes"
              className="text-xs font-medium text-slate-600"
            >
              Mes:
            </label>
            <select
              id="modelo-5073-mes"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {MODELO_5073_MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="modelo-5073-anio"
              className="text-xs font-medium text-slate-600"
            >
              Año:
            </label>
            <select
              id="modelo-5073-anio"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <span className="rounded-md border border-blue-100 bg-[#EAF3FC] px-2.5 py-1 text-[11px] font-medium text-[#0B4F8A]">
            {MODELO_5073_METADATA.codigoModelo} · {selectedMonthLabel} {selectedYear}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir modelo
          </button>
        </div>
      </div>

      {/* Nota informativa */}
      <div className="no-print flex items-start gap-2.5 rounded-xl border border-blue-200 bg-[#EAF3FC]/70 px-4 py-2.5 text-xs text-[#0B4F8A]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Plantilla oficial <strong>{MODELO_5073_METADATA.codigoModelo}</strong> implementada
          vacía para <strong>{selectedMonthLabel} {selectedYear}</strong>. Las celdas
          sombreadas indican casillas no aplicables según el formato ONEI; los valores y
          cálculos se conectarán cuando indiques el origen de cada fila y columna.
        </p>
      </div>

      {/* Formato oficial imprimible Modelo 5073-09 */}
      <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-xs print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="workspace-scroll overflow-x-auto">
          <div className="min-w-[1180px] border border-slate-900 bg-white text-slate-900 print:w-full print:min-w-0">
            {/* Encabezado superior ONEI */}
            <div className="grid grid-cols-12 border-b border-slate-900 text-[10px] leading-tight">
              {/* Bloque ONEI */}
              <div className="col-span-2 flex flex-col justify-center border-r border-slate-900 p-2">
                <div className="font-display text-xl font-black tracking-widest text-slate-900">
                  {MODELO_5073_METADATA.entidadEstadistica}
                </div>
                <p className="mt-0.5 text-[7px] font-bold uppercase tracking-tight text-slate-800">
                  {MODELO_5073_METADATA.entidadEstadisticaSub}
                </p>
                <p className="text-[8px] font-semibold text-slate-700">
                  {MODELO_5073_METADATA.pais}
                </p>
              </div>

              {/* Bloque SIEN */}
              <div className="col-span-2 flex flex-col items-center justify-center border-r border-slate-900 p-2 text-center font-bold">
                <p>Sistema de Información</p>
                <p>de Estadística Nacional</p>
                <p className="mt-0.5">(SIEN)</p>
              </div>

              {/* Bloque Título y checkboxes */}
              <div className="col-span-3 flex flex-col justify-between border-r border-slate-900 p-2 text-center">
                <p className="text-[9.5px] font-bold uppercase">
                  {MODELO_5073_METADATA.titulo}
                </p>
                <div className="mt-1.5 flex items-center justify-center gap-3 text-[9px] font-medium">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-7 items-center justify-center border border-slate-900 text-[10px] font-bold">
                      X
                    </span>
                    <span>Consumidor</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-7 items-center justify-center border border-slate-900 text-[10px] font-bold" />
                    <span>Servicentro</span>
                  </div>
                </div>
              </div>

              {/* Bloque Informe Mensual */}
              <div className="col-span-2 flex flex-col justify-between border-r border-slate-900 p-2 text-center">
                <div className="text-[9px] font-bold uppercase">
                  <p>INFORME MENSUAL Y</p>
                  <p>ACUMULADO HASTA:</p>
                </div>
                <div className="mt-1.5 flex items-end justify-center gap-3 text-[9px] font-bold">
                  <div className="flex items-end gap-1">
                    <span>MES:</span>
                    <span className="min-w-[60px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {selectedMonthLabel}
                    </span>
                  </div>
                  <div className="flex items-end gap-1">
                    <span>AÑO:</span>
                    <span className="min-w-[36px] border-b border-slate-800 px-1 text-center font-mono font-semibold text-[#0B4F8A] print:text-slate-900">
                      {selectedYear}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloque Unidad de medida */}
              <div className="col-span-1 flex flex-col items-center justify-center border-r border-slate-900 p-1.5 text-center text-[9px]">
                <p className="font-bold uppercase">UNIDAD DE MEDIDA:</p>
                <p className="mt-0.5 font-medium">
                  {MODELO_5073_METADATA.unidadMedidaNota}
                </p>
              </div>

              {/* Bloque Código Modelo */}
              <div className="col-span-2 flex flex-col items-center justify-center p-2 text-center font-bold">
                <p className="text-[11px]">{MODELO_5073_METADATA.codigoModelo}</p>
                <p className="mt-0.5 text-[10px]">{MODELO_5073_METADATA.pagina}</p>
                <p className="mt-0.5 text-[10px] uppercase">
                  {MODELO_5073_METADATA.periodicidad}
                </p>
              </div>
            </div>

            {/* Franja Centro informante */}
            <div className="grid grid-cols-12 border-b border-slate-900 bg-slate-50/70 text-[10px] print:bg-white">
              <div className="col-span-8 flex items-center gap-3 border-r border-slate-900 px-2.5 py-1.5">
                <span className="font-bold">Centro informante:</span>
                <span className="font-bold tracking-wide text-slate-900">
                  {MODELO_5073_METADATA.centroInformante}
                </span>
              </div>
              <div className="col-span-4 flex items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="font-bold">Codigo centro informante:</span>
                <span className="font-mono font-bold tracking-wide text-slate-900">
                  {MODELO_5073_METADATA.codigoCentroInformante}
                </span>
              </div>
            </div>

            {/* Tabla principal Modelo 5073-09 */}
            <table className="w-full table-fixed border-collapse text-[9.5px] leading-tight">
              <colgroup>
                <col className="w-[21%]" />
                <col className="w-[3.4%]" />
                <col className="w-[4.6%]" />
                {MODELO_5073_COLUMNS.map((c) => (
                  <col key={c.num} className="w-[4.73%]" />
                ))}
              </colgroup>

              <thead>
                <tr className="bg-slate-50 text-center text-[8.5px] font-bold text-slate-900 print:bg-white">
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-2 py-2 text-center align-middle"
                  >
                    Productos
                  </th>
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle"
                  >
                    FILA
                  </th>
                  <th
                    rowSpan={3}
                    className="border-r border-b border-slate-900 px-1 py-2 text-center align-middle"
                  >
                    U. M.
                  </th>
                  <th
                    colSpan={6}
                    className="border-r border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    BALANCE DEL MES FÍSICO
                  </th>
                  <th
                    colSpan={7}
                    className="border-r border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    OPERACIONES DEL MES POR TARJETA MAGNÉTICA
                  </th>
                  <th
                    colSpan={2}
                    className="border-b border-slate-900 px-1 py-1 uppercase"
                  >
                    CONSUMO ACUMULADO
                  </th>
                </tr>

                <tr className="bg-slate-50 text-center text-[8px] font-semibold text-slate-900 print:bg-white">
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Compras a CUPET
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Otras entradas
                  </th>
                  <th
                    colSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1 font-bold"
                  >
                    Consumos
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Otras Salidas
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Inventario Final
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Asignado en el mes
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Recibido del que efectúa carga
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Consumo
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Entregado para Consumo
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    Saldo Final
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    De ello: para utilizar el próximo mes
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle"
                  >
                    De ello: Disponible en FINCIMEX
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-b border-slate-900 px-1 py-1.5 align-middle font-bold"
                  >
                    REAL
                  </th>
                  <th
                    rowSpan={2}
                    className="border-b border-slate-900 px-1 py-1.5 align-middle font-bold"
                  >
                    Año Anterior
                  </th>
                </tr>

                <tr className="bg-slate-50 text-center text-[8px] font-semibold text-slate-900 print:bg-white">
                  <th className="border-r border-b border-slate-900 px-1 py-1">
                    Directo
                  </th>
                  <th className="border-r border-b border-slate-900 px-1 py-1">
                    Indirecto
                  </th>
                </tr>

                {/* Fila de índices A, B, C, 1..15 */}
                <tr className="bg-slate-100 text-center font-mono text-[8.5px] font-bold text-slate-800 print:bg-white">
                  <th className="border-r border-b border-slate-900 py-0.5">A</th>
                  <th className="border-r border-b border-slate-900 py-0.5">B</th>
                  <th className="border-r border-b border-slate-900 py-0.5">C</th>
                  {MODELO_5073_COLUMNS.map((c, idx) => (
                    <th
                      key={c.num}
                      className={`border-b border-slate-900 py-0.5 ${
                        idx < MODELO_5073_COLUMNS.length - 1
                          ? 'border-r'
                          : ''
                      }`}
                    >
                      {c.num}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {MODELO_5073_ROWS.map((row) => {
                  const isSeparator = row.kind === 'separator';
                  const isSection = row.kind === 'section';
                  const isTotal = row.kind === 'total';

                  return (
                    <tr
                      key={row.id}
                      className={`${
                        isSeparator
                          ? 'h-4'
                          : isTotal
                            ? 'h-7 bg-slate-50 font-bold print:bg-white'
                            : 'h-[23px]'
                      } ${!isSeparator && !isSection && !isTotal ? 'hover:bg-[#EAF3FC]/35 print:hover:bg-white' : ''}`}
                    >
                      <td
                        className={`border-r border-b border-slate-900 px-2 py-0.5 ${
                          isSection
                            ? 'font-bold text-slate-900'
                            : isTotal
                              ? 'font-bold uppercase tracking-tight text-slate-900'
                              : 'text-slate-800'
                        }`}
                      >
                        {row.producto}
                      </td>
                      <td className="border-r border-b border-slate-900 px-1 py-0.5 text-center font-mono text-[8.5px] font-medium text-slate-800">
                        {row.fila}
                      </td>
                      <td className="border-r border-b border-slate-900 px-1 py-0.5 text-center text-[8.5px] text-slate-700">
                        {row.um}
                      </td>
                      {MODELO_5073_COLUMNS.map((col, idx) => {
                        const isBlocked = row.blockedColumns.includes(col.num);
                        return (
                          <td
                            key={col.num}
                            aria-label={
                              isBlocked
                                ? `${row.producto || row.id} columna ${col.num} no aplicable`
                                : undefined
                            }
                            className={`border-b border-slate-900 px-1 py-0.5 text-right font-mono tabular-nums ${
                              idx < MODELO_5073_COLUMNS.length - 1
                                ? 'border-r'
                                : ''
                            } ${
                              isBlocked
                                ? 'bg-slate-400/75 print:bg-slate-400'
                                : 'bg-white'
                            }`}
                          >
                            {/* Celda vacía hasta definir origen de datos */}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Bloque inferior de certificación y firmas */}
            <div className="grid grid-cols-12 text-[8.5px] leading-tight">
              <div className="col-span-3 flex items-center border-r border-slate-900 p-2.5 text-center font-medium text-slate-800">
                <p>{MODELO_5073_METADATA.certificacion}</p>
              </div>

              {MODELO_5073_SIGNATORIES.map((cargo) => (
                <div
                  key={cargo}
                  className="col-span-2 flex flex-col justify-between border-r border-slate-900"
                >
                  <div className="border-b border-slate-900 px-1.5 py-1 text-center font-bold">
                    <p className="uppercase">{cargo}</p>
                    <p className="mt-0.5 text-[8px] font-semibold">
                      Nombre y Apellidos:
                    </p>
                  </div>
                  <div className="min-h-[24px] border-b border-slate-400/70 px-2 py-1" />
                  <div className="flex min-h-[28px] items-end px-2 pb-1.5 text-[8px]">
                    <span>Firma:</span>
                    <span className="ml-1 flex-1 border-b border-slate-700" />
                  </div>
                </div>
              ))}

              {/* Bloque Fecha */}
              <div className="col-span-3 flex flex-col">
                <div className="border-b border-slate-900 px-2 py-1.5 text-center text-[9px] font-bold uppercase">
                  FECHA
                </div>
                <div className="grid flex-1 grid-cols-3 text-center">
                  {(['DÍA', 'MES', 'AÑO'] as const).map((label, idx) => (
                    <div
                      key={label}
                      className={`flex flex-col ${idx < 2 ? 'border-r border-slate-900' : ''}`}
                    >
                      <div className="border-b border-slate-900 py-1 text-[8.5px] font-bold">
                        {label}
                      </div>
                      <div className="flex min-h-[36px] flex-1 items-center justify-center font-mono text-[10px] text-slate-800">
                        {/* Fecha vacía en plantilla */}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
