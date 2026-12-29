import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_LUBRICANTE_FIRMANTES,
  LUBRICANTE_CATEGORIAS,
  LUBRICANTE_MONTHS,
  type LubricanteCategoria,
  type LubricanteConciliacionRecord,
  type LubricanteFirmante,
  type LubricanteMovimientoRecord,
  type LubricanteSaldoFinalRow,
  type LubricanteSaldoInicialRecord,
} from '../../../types/lubricantes';
import { buildLubricanteLineKey } from '../../../services/lubricantesRepository';
import { escapeCsvCell } from '../../../utils/exportSanitize';
import { formatNumber } from '../../../utils/numberFormat';

export function round2Lub(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function round4Lub(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

export function getPreviousPeriod(year: number, month: number): { year: number; month: number } {
  if (month <= 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

export interface LubricanteCategoryGroup {
  categoria: LubricanteCategoria;
  movimientos: LubricanteMovimientoRecord[];
  totalCantidad: number;
  totalImporte: number;
}

export interface LubricanteCategorySummaryRow {
  codigo: string;
  categoria: LubricanteCategoria | 'TOTAL';
  saldoInicial: number;
  entradas: number;
  disponible: number;
  consumo: number;
  saldoFinal: number;
}

export interface LubricantePeriodComputation {
  saldosIniciales: LubricanteSaldoInicialRecord[];
  entradas: LubricanteMovimientoRecord[];
  salidas: LubricanteMovimientoRecord[];
  salidasPorCategoria: LubricanteCategoryGroup[];
  resumenMensualCategorias: LubricanteCategorySummaryRow[];
  saldosFinales: LubricanteSaldoFinalRow[];
  totales: {
    inicialCantidad: number;
    inicialImporte: number;
    entradasCantidad: number;
    entradasImporte: number;
    salidasCantidad: number;
    salidasImporte: number;
    finalCantidad: number;
    finalImporte: number;
  };
  /** Cantidad total de salidas en la categoría ACEITE MOTOR (lista para enlazar con 5073 fila 220 si se define). */
  aceiteMotorSalidasCantidad: number;
  productosDisponibles: LubricanteSaldoFinalRow[];
  negativeCount: number;
}

export function computeLubricantesPeriod(
  allSaldos: readonly LubricanteSaldoInicialRecord[],
  allMovimientos: readonly LubricanteMovimientoRecord[],
  year: number,
  month: number
): LubricantePeriodComputation {
  const saldosIniciales = allSaldos
    .filter((s) => s.year === year && s.month === month)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));

  const monthMovs = allMovimientos.filter((m) => m.year === year && m.month === month);
  const entradas = monthMovs
    .filter((m) => m.tipo === 'Entrada')
    .sort((a, b) => {
      const d = a.fecha.localeCompare(b.fecha);
      return d !== 0 ? d : a.codigo.localeCompare(b.codigo, 'es', { numeric: true });
    });
  const salidas = monthMovs
    .filter((m) => m.tipo === 'Salida')
    .sort((a, b) => {
      const d = a.fecha.localeCompare(b.fecha);
      return d !== 0 ? d : a.codigo.localeCompare(b.codigo, 'es', { numeric: true });
    });

  const salidasPorCategoria: LubricanteCategoryGroup[] = LUBRICANTE_CATEGORIAS.map((categoria) => {
    const list = salidas.filter((s) => s.categoria === categoria);
    const totalCantidad = round2Lub(list.reduce((acc, s) => acc + s.cantidad, 0));
    const totalImporte = round2Lub(list.reduce((acc, s) => acc + s.importe, 0));
    return {
      categoria,
      movimientos: list,
      totalCantidad,
      totalImporte,
    };
  });

  // Consolidar Saldo Final por (codigo + ubicacion)
  interface Bucket {
    key: string;
    codigo: string;
    descripcion: string;
    categoria: LubricanteCategoria;
    um: string;
    ubicacion: string;
    cuentaContable: string;
    inicialCantidad: number;
    inicialImporte: number;
    entradasCantidad: number;
    entradasImporte: number;
    salidasCantidad: number;
    salidasImporte: number;
    lastPrecio: number;
  }

  const buckets = new Map<string, Bucket>();

  const ensureBucket = (item: {
    codigo: string;
    descripcion: string;
    categoria: LubricanteCategoria;
    um: string;
    ubicacion: string;
    cuentaContable: string;
    precio: number;
  }): Bucket => {
    const key = buildLubricanteLineKey(item.codigo, item.ubicacion);
    const existing = buckets.get(key);
    if (existing) {
      if (!existing.descripcion && item.descripcion) existing.descripcion = item.descripcion;
      if (!existing.cuentaContable && item.cuentaContable) existing.cuentaContable = item.cuentaContable;
      if (item.precio > 0 && existing.lastPrecio <= 0) existing.lastPrecio = item.precio;
      return existing;
    }
    const created: Bucket = {
      key,
      codigo: item.codigo.trim(),
      descripcion: item.descripcion.trim(),
      categoria: item.categoria,
      um: item.um.trim() || 'L',
      ubicacion: item.ubicacion.trim(),
      cuentaContable: item.cuentaContable.trim(),
      inicialCantidad: 0,
      inicialImporte: 0,
      entradasCantidad: 0,
      entradasImporte: 0,
      salidasCantidad: 0,
      salidasImporte: 0,
      lastPrecio: item.precio,
    };
    buckets.set(key, created);
    return created;
  };

  // Opción B: incluir todo producto que haya aparecido en el mes seleccionado o en un mes anterior
  // (misma o menor fecha Año-Mes), aunque su existencia o movimiento en el mes actual sea 0.00.
  const isPeriodOnOrBeforeSelected = (y: number, m: number): boolean =>
    y < year || (y === year && m <= month);

  const priorSaldos = allSaldos
    .filter((s) => isPeriodOnOrBeforeSelected(s.year, s.month))
    .sort((a, b) => a.year - b.year || a.month - b.month || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));

  const priorMovs = allMovimientos
    .filter((m) => isPeriodOnOrBeforeSelected(m.year, m.month))
    .sort(
      (a, b) =>
        a.year - b.year ||
        a.month - b.month ||
        a.fecha.localeCompare(b.fecha) ||
        a.codigo.localeCompare(b.codigo, 'es', { numeric: true })
    );

  for (const s of priorSaldos) {
    ensureBucket(s);
  }
  for (const m of priorMovs) {
    ensureBucket(m);
  }

  for (const s of saldosIniciales) {
    const b = ensureBucket(s);
    b.inicialCantidad = round2Lub(b.inicialCantidad + s.cantidad);
    b.inicialImporte = round2Lub(b.inicialImporte + s.importe);
    if (s.precio > 0) b.lastPrecio = s.precio;
  }

  for (const e of entradas) {
    const b = ensureBucket(e);
    b.entradasCantidad = round2Lub(b.entradasCantidad + e.cantidad);
    b.entradasImporte = round2Lub(b.entradasImporte + e.importe);
    if (e.precio > 0) b.lastPrecio = e.precio;
  }

  for (const out of salidas) {
    const b = ensureBucket(out);
    b.salidasCantidad = round2Lub(b.salidasCantidad + out.cantidad);
    b.salidasImporte = round2Lub(b.salidasImporte + out.importe);
  }

  const saldosFinales: LubricanteSaldoFinalRow[] = Array.from(buckets.values())
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))
    .map((b) => {
      const finalCantidad = round2Lub(b.inicialCantidad + b.entradasCantidad - b.salidasCantidad);
      const rawFinalImporte = round2Lub(b.inicialImporte + b.entradasImporte - b.salidasImporte);
      const finalImporte =
        Math.abs(finalCantidad) < 0.0001 && Math.abs(rawFinalImporte) < 0.05 ? 0 : rawFinalImporte;
      const disponibleCantidad = b.inicialCantidad + b.entradasCantidad;
      const disponibleImporte = b.inicialImporte + b.entradasImporte;
      const finalPrecio =
        finalCantidad > 0
          ? round4Lub(Math.max(0, finalImporte) / finalCantidad)
          : disponibleCantidad > 0
            ? round4Lub(Math.max(0, disponibleImporte) / disponibleCantidad)
            : round4Lub(b.lastPrecio);

      return {
        key: b.key,
        codigo: b.codigo,
        descripcion: b.descripcion,
        categoria: b.categoria,
        um: b.um,
        ubicacion: b.ubicacion,
        cuentaContable: b.cuentaContable,
        inicialCantidad: b.inicialCantidad,
        inicialImporte: b.inicialImporte,
        entradasCantidad: b.entradasCantidad,
        entradasImporte: b.entradasImporte,
        salidasCantidad: b.salidasCantidad,
        salidasImporte: b.salidasImporte,
        finalCantidad,
        finalPrecio,
        finalImporte,
        hasNegativeBalance: finalCantidad < -0.0001 || finalImporte < -0.01,
      };
    });

  const inicialCantidad = round2Lub(saldosIniciales.reduce((acc, s) => acc + s.cantidad, 0));
  const inicialImporte = round2Lub(saldosIniciales.reduce((acc, s) => acc + s.importe, 0));
  const entradasCantidad = round2Lub(entradas.reduce((acc, e) => acc + e.cantidad, 0));
  const entradasImporte = round2Lub(entradas.reduce((acc, e) => acc + e.importe, 0));
  const salidasCantidad = round2Lub(salidas.reduce((acc, s) => acc + s.cantidad, 0));
  const salidasImporte = round2Lub(salidas.reduce((acc, s) => acc + s.importe, 0));
  const finalCantidad = round2Lub(inicialCantidad + entradasCantidad - salidasCantidad);
  const finalImporte = round2Lub(inicialImporte + entradasImporte - salidasImporte);

  const aceiteMotorSalidasCantidad =
    salidasPorCategoria.find((g) => g.categoria === 'ACEITE MOTOR')?.totalCantidad ?? 0;

  const CATEGORY_CODES: Record<LubricanteCategoria, string> = {
    GRASAS: '200',
    'ACEITE MOTOR': '220',
    'ACEITE CAJA': '235',
  };

  const resumenMensualCategorias: LubricanteCategorySummaryRow[] = LUBRICANTE_CATEGORIAS.map(
    (categoria) => {
      const catIni = round2Lub(
        saldosIniciales
          .filter((s) => s.categoria === categoria)
          .reduce((acc, s) => acc + s.cantidad, 0)
      );
      const catEnt = round2Lub(
        entradas
          .filter((e) => e.categoria === categoria)
          .reduce((acc, e) => acc + e.cantidad, 0)
      );
      const catSal = round2Lub(
        salidas
          .filter((out) => out.categoria === categoria)
          .reduce((acc, out) => acc + out.cantidad, 0)
      );
      return {
        codigo: CATEGORY_CODES[categoria],
        categoria,
        saldoInicial: catIni,
        entradas: catEnt,
        disponible: round2Lub(catIni + catEnt),
        consumo: catSal,
        saldoFinal: round2Lub(catIni + catEnt - catSal),
      };
    }
  );
  resumenMensualCategorias.push({
    codigo: 'TOTAL',
    categoria: 'TOTAL',
    saldoInicial: inicialCantidad,
    entradas: entradasCantidad,
    disponible: round2Lub(inicialCantidad + entradasCantidad),
    consumo: salidasCantidad,
    saldoFinal: finalCantidad,
  });

  return {
    saldosIniciales,
    entradas,
    salidas,
    salidasPorCategoria,
    resumenMensualCategorias,
    saldosFinales,
    totales: {
      inicialCantidad,
      inicialImporte,
      entradasCantidad,
      entradasImporte,
      salidasCantidad,
      salidasImporte,
      finalCantidad,
      finalImporte,
    },
    aceiteMotorSalidasCantidad,
    productosDisponibles: saldosFinales,
    negativeCount: saldosFinales.filter((r) => r.hasNegativeBalance).length,
  };
}

export function getMonthLabelEs(month: number): string {
  return LUBRICANTE_MONTHS.find((m) => m.num === month)?.label ?? `Mes ${month}`;
}

export function exportLubricantesCsv(params: {
  year: number;
  month: number;
  computed: LubricantePeriodComputation;
  conciliacion: LubricanteConciliacionRecord | null;
}): void {
  const { year, month, computed, conciliacion } = params;
  const monthLabel = getMonthLabelEs(month);
  const firmantes: readonly LubricanteFirmante[] =
    conciliacion && conciliacion.firmantes.length > 0
      ? conciliacion.firmantes
      : DEFAULT_LUBRICANTE_FIRMANTES;

  const lines: (string | number)[][] = [
    ['EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL (EAAAM)'],
    ['GESTIÓN Y CONCILIACIÓN DE LUBRICANTES', `${monthLabel} ${year}`],
    [],
    ['1. SALDO INICIAL'],
    ['Código', 'Descripción', 'Categoría', 'UM', 'Ubicación', 'Cantidad', 'Precio', 'Importe', 'Cuenta Contable'],
    ...computed.saldosIniciales.map((s) => [
      s.codigo,
      s.descripcion,
      s.categoria,
      s.um,
      s.ubicacion,
      s.cantidad.toFixed(2),
      s.precio.toFixed(2),
      s.importe.toFixed(2),
      s.cuentaContable,
    ]),
    [
      'TOTAL SALDO INICIAL',
      '',
      '',
      '',
      '',
      computed.totales.inicialCantidad.toFixed(2),
      '',
      computed.totales.inicialImporte.toFixed(2),
      '',
    ],
    [],
    ['2. ENTRADAS (COMPRAS)'],
    ['Fecha', 'Documento', 'Código', 'Descripción', 'Categoría', 'UM', 'Ubicación', 'Cantidad', 'Precio', 'Importe', 'Cuenta Contable', 'Proveedor'],
    ...computed.entradas.map((e) => [
      e.fecha,
      e.documento,
      e.codigo,
      e.descripcion,
      e.categoria,
      e.um,
      e.ubicacion,
      e.cantidad.toFixed(2),
      e.precio.toFixed(2),
      e.importe.toFixed(2),
      e.cuentaContable,
      e.contraparte,
    ]),
    [
      'TOTAL ENTRADAS',
      '',
      '',
      '',
      '',
      '',
      '',
      computed.totales.entradasCantidad.toFixed(2),
      '',
      computed.totales.entradasImporte.toFixed(2),
      '',
      '',
    ],
    [],
    ['3. SALIDAS (CONSUMO) POR CATEGORÍA'],
  ];

  for (const group of computed.salidasPorCategoria) {
    lines.push([`CATEGORÍA: ${group.categoria}`]);
    lines.push(['Fecha', 'Vale/Doc.', 'Código', 'Descripción', 'UM', 'Ubicación', 'Cantidad', 'Precio', 'Importe', 'Cuenta Contable', 'Destino / Equipo']);
    for (const out of group.movimientos) {
      lines.push([
        out.fecha,
        out.documento,
        out.codigo,
        out.descripcion,
        out.um,
        out.ubicacion,
        out.cantidad.toFixed(2),
        out.precio.toFixed(2),
        out.importe.toFixed(2),
        out.cuentaContable,
        out.contraparte,
      ]);
    }
    lines.push([
      `SUBTOTAL ${group.categoria}`,
      '',
      '',
      '',
      '',
      '',
      group.totalCantidad.toFixed(2),
      '',
      group.totalImporte.toFixed(2),
      '',
      '',
    ]);
    lines.push([]);
  }

  lines.push([
    'TOTAL GENERAL SALIDAS',
    '',
    '',
    '',
    '',
    '',
    computed.totales.salidasCantidad.toFixed(2),
    '',
    computed.totales.salidasImporte.toFixed(2),
    '',
    '',
  ]);
  lines.push([]);
  lines.push(['4. SALDO FINAL (Saldo Inicial + Entradas - Salidas)']);
  lines.push(['Código', 'Descripción', 'Categoría', 'UM', 'Ubicación', 'Cantidad', 'Precio', 'Importe', 'Cuenta Contable']);
  for (const f of computed.saldosFinales) {
    lines.push([
      f.codigo,
      f.descripcion,
      f.categoria,
      f.um,
      f.ubicacion,
      f.finalCantidad.toFixed(2),
      f.finalPrecio.toFixed(2),
      f.finalImporte.toFixed(2),
      f.cuentaContable,
    ]);
  }
  lines.push([
    'TOTAL SALDO FINAL',
    '',
    '',
    '',
    '',
    computed.totales.finalCantidad.toFixed(2),
    '',
    computed.totales.finalImporte.toFixed(2),
    '',
  ]);
  lines.push([]);
  lines.push(['5. CONCILIACIÓN Y APROBACIONES']);
  if (conciliacion?.observaciones) {
    lines.push(['Observaciones', conciliacion.observaciones]);
  }
  lines.push(['Cargo', 'Nombre y Apellidos']);
  for (const f of firmantes) {
    lines.push([f.cargo, f.nombre || '']);
  }

  const csv = `\uFEFF${lines.map((row) => row.map(escapeCsvCell).join(',')).join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `eaaam_lubricantes_${year}_${String(month).padStart(2, '0')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLubricantesPdf(params: {
  year: number;
  month: number;
  computed: LubricantePeriodComputation;
  conciliacion: LubricanteConciliacionRecord | null;
}): void {
  const { year, month, computed, conciliacion } = params;
  const monthLabel = getMonthLabelEs(month);
  const firmantes: readonly LubricanteFirmante[] =
    conciliacion && conciliacion.firmantes.length > 0
      ? conciliacion.firmantes
      : DEFAULT_LUBRICANTE_FIRMANTES;

  const docPdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageWidth = docPdf.internal.pageSize.getWidth();

  docPdf.setFontSize(9);
  docPdf.setTextColor(71, 85, 105);
  docPdf.text('Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)', 14, 13);
  docPdf.setFontSize(13);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text(`Gestión y Conciliación de Lubricantes — ${monthLabel} ${year}`, 14, 20);

  let cursorY = 26;

  // Resumen ejecutivo
  autoTable(docPdf, {
    startY: cursorY,
    head: [['Saldo Inicial (Cant.)', 'Saldo Inicial ($)', 'Entradas (Cant.)', 'Entradas ($)', 'Salidas (Cant.)', 'Salidas ($)', 'Saldo Final (Cant.)', 'Saldo Final ($)']],
    body: [[
      formatNumber(computed.totales.inicialCantidad),
      `$${formatNumber(computed.totales.inicialImporte)}`,
      formatNumber(computed.totales.entradasCantidad),
      `$${formatNumber(computed.totales.entradasImporte)}`,
      formatNumber(computed.totales.salidasCantidad),
      `$${formatNumber(computed.totales.salidasImporte)}`,
      formatNumber(computed.totales.finalCantidad),
      `$${formatNumber(computed.totales.finalImporte)}`,
    ]],
    theme: 'grid',
    styles: { fontSize: 8, halign: 'center', valign: 'middle' },
    headStyles: { fillColor: [11, 79, 138], textColor: 255, fontSize: 7.5 },
  });

  cursorY = (docPdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 1. Saldo Inicial
  docPdf.setFontSize(10);
  docPdf.setTextColor(11, 79, 138);
  docPdf.text('1. Saldo Inicial', 14, cursorY);
  autoTable(docPdf, {
    startY: cursorY + 2,
    head: [['Código', 'Descripción', 'UM', 'Ubicación', 'Cantidad', 'Precio ($)', 'Importe ($)', 'Cuenta Contable']],
    body: [
      ...computed.saldosIniciales.map((s) => [
        s.codigo,
        s.descripcion,
        s.um,
        s.ubicacion || '—',
        formatNumber(s.cantidad),
        formatNumber(s.precio),
        formatNumber(s.importe),
        s.cuentaContable || '—',
      ]),
      ['TOTAL', '', '', '', formatNumber(computed.totales.inicialCantidad), '', formatNumber(computed.totales.inicialImporte), ''],
    ],
    theme: 'grid',
    styles: { fontSize: 7.5, halign: 'center', valign: 'middle' },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
  });

  cursorY = (docPdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 2. Entradas
  docPdf.setFontSize(10);
  docPdf.setTextColor(6, 95, 70);
  docPdf.text('2. Entradas (Compras)', 14, cursorY);
  autoTable(docPdf, {
    startY: cursorY + 2,
    head: [['Fecha', 'Doc.', 'Código', 'Descripción', 'UM', 'Ubicación', 'Cantidad', 'Precio ($)', 'Importe ($)', 'Cuenta', 'Proveedor']],
    body: [
      ...(computed.entradas.length > 0
        ? computed.entradas.map((e) => [
            e.fecha,
            e.documento || '—',
            e.codigo,
            e.descripcion,
            e.um,
            e.ubicacion || '—',
            formatNumber(e.cantidad),
            formatNumber(e.precio),
            formatNumber(e.importe),
            e.cuentaContable || '—',
            e.contraparte || '—',
          ])
        : [['—', '—', '—', 'Sin entradas registradas', '—', '—', '0.00', '0.00', '0.00', '—', '—']]),
      ['TOTAL', '', '', '', '', '', formatNumber(computed.totales.entradasCantidad), '', formatNumber(computed.totales.entradasImporte), '', ''],
    ],
    theme: 'grid',
    styles: { fontSize: 7, halign: 'center', valign: 'middle' },
    headStyles: { fillColor: [6, 95, 70], textColor: 255 },
  });

  cursorY = (docPdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 3. Salidas por categoría
  docPdf.setFontSize(10);
  docPdf.setTextColor(180, 83, 9);
  docPdf.text('3. Salidas (Consumo) por Categoría', 14, cursorY);
  const salidasBody: string[][] = [];
  for (const grp of computed.salidasPorCategoria) {
    if (grp.movimientos.length === 0) continue;
    for (const out of grp.movimientos) {
      salidasBody.push([
        grp.categoria,
        out.fecha,
        out.documento || '—',
        out.codigo,
        out.descripcion,
        out.um,
        formatNumber(out.cantidad),
        formatNumber(out.precio),
        formatNumber(out.importe),
        out.contraparte || '—',
      ]);
    }
    salidasBody.push([
      `SUBTOTAL ${grp.categoria}`,
      '',
      '',
      '',
      '',
      '',
      formatNumber(grp.totalCantidad),
      '',
      formatNumber(grp.totalImporte),
      '',
    ]);
  }
  if (salidasBody.length === 0) {
    salidasBody.push(['—', '—', '—', '—', 'Sin salidas registradas', '—', '0.00', '0.00', '0.00', '—']);
  }
  salidasBody.push([
    'TOTAL SALIDAS',
    '',
    '',
    '',
    '',
    '',
    formatNumber(computed.totales.salidasCantidad),
    '',
    formatNumber(computed.totales.salidasImporte),
    '',
  ]);

  autoTable(docPdf, {
    startY: cursorY + 2,
    head: [['Categoría', 'Fecha', 'Vale', 'Código', 'Descripción', 'UM', 'Cantidad', 'Precio ($)', 'Importe ($)', 'Destino / Equipo']],
    body: salidasBody,
    theme: 'grid',
    styles: { fontSize: 7, halign: 'center', valign: 'middle' },
    headStyles: { fillColor: [180, 83, 9], textColor: 255 },
  });

  cursorY = (docPdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 4. Saldo Final
  docPdf.setFontSize(10);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text('4. Saldo Final (Saldo Inicial + Entradas - Salidas)', 14, cursorY);
  autoTable(docPdf, {
    startY: cursorY + 2,
    head: [['Código', 'Descripción', 'UM', 'Ubicación', 'Cantidad', 'Precio ($)', 'Importe ($)', 'Cuenta Contable']],
    body: [
      ...computed.saldosFinales.map((f) => [
        f.codigo,
        f.descripcion,
        f.um,
        f.ubicacion || '—',
        formatNumber(f.finalCantidad),
        formatNumber(f.finalPrecio),
        formatNumber(f.finalImporte),
        f.cuentaContable || '—',
      ]),
      ['TOTAL', '', '', '', formatNumber(computed.totales.finalCantidad), '', formatNumber(computed.totales.finalImporte), ''],
    ],
    theme: 'grid',
    styles: { fontSize: 7.5, halign: 'center', valign: 'middle' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  cursorY = (docPdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (cursorY > docPdf.internal.pageSize.getHeight() - 35) {
    docPdf.addPage();
    cursorY = 18;
  }

  // 5. Firmas de conciliación
  docPdf.setFontSize(9.5);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text('5. Conciliación y Aprobaciones', 14, cursorY);
  if (conciliacion?.observaciones) {
    docPdf.setFontSize(7.5);
    docPdf.setTextColor(71, 85, 105);
    docPdf.text(`Observaciones: ${conciliacion.observaciones}`, 14, cursorY + 5);
    cursorY += 6;
  }

  const colCount = Math.max(1, firmantes.length);
  const slotWidth = (pageWidth - 28) / colCount;
  const lineY = cursorY + 18;
  firmantes.forEach((f, idx) => {
    const xStart = 14 + idx * slotWidth + 6;
    const xEnd = 14 + (idx + 1) * slotWidth - 6;
    const xMid = (xStart + xEnd) / 2;
    docPdf.setDrawColor(148, 163, 184);
    docPdf.line(xStart, lineY, xEnd, lineY);
    docPdf.setFontSize(8);
    docPdf.setTextColor(15, 23, 42);
    docPdf.text(f.nombre || '_________________________', xMid, lineY + 4, { align: 'center' });
    docPdf.setFontSize(7);
    docPdf.setTextColor(71, 85, 105);
    docPdf.text(f.cargo || 'Cargo', xMid, lineY + 8, { align: 'center' });
  });

  docPdf.save(`eaaam_lubricantes_${year}_${String(month).padStart(2, '0')}.pdf`);
}
