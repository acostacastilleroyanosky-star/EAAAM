import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ComputedGeneratorOperation,
  CumulativeSummaryResult,
  GeneratorRecord,
} from '../../../types/grupoElectrogeno';
import { formatNumber } from '../../../utils/numberFormat';
import { escapeHtmlExcelCell as escapeHtmlCell } from '../../../utils/exportSanitize';

export interface Anexo1ExportParams {
  generator: GeneratorRecord;
  periodLabel: string;
  operations: ComputedGeneratorOperation[];
  observacionesById: Record<string, string>;
  totals: {
    horas: number;
    energia: number;
    abast: number;
    cons: number;
    lastExistencia: number | null;
    ic: number | null;
  };
}

export interface OperacionesExportParams {
  generator: GeneratorRecord;
  periodLabel: string;
  operations: ComputedGeneratorOperation[];
}

export interface AcumulativoExportParams {
  generator: GeneratorRecord;
  summary: CumulativeSummaryResult;
}


const COMPANY_LOGO_URL = '/assets/aistudio/Logo_f3a2e24c.jpg';
let cachedLogoDataUrl: string | null | undefined;

async function loadCompanyLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl !== undefined) {
    return cachedLogoDataUrl;
  }
  try {
    const res = await fetch(COMPANY_LOGO_URL);
    if (!res.ok) {
      cachedLogoDataUrl = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    cachedLogoDataUrl = null;
    return null;
  }
}

function formatNumCell(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return formatNumber(value);
}

function buildSafeFileSlug(prefix: string, idgee: string): string {
  const safeId = idgee.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const stamp = new Date().toISOString().slice(0, 10);
  return `${prefix}_${safeId || 'equipo'}_${stamp}`;
}

function downloadExcelHtml(html: string, filename: string): void {
  const blob = new Blob([`\uFEFF${html}`], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportAnexo1Excel(params: Anexo1ExportParams): Promise<void> {
  const { generator, periodLabel, operations, observacionesById, totals } = params;
  const logoDataUrl = await loadCompanyLogoDataUrl();

  const bodyRowsHtml =
    operations.length === 0
      ? `<tr>
          <td colspan="14" style="text-align:center;padding:14px;color:#64748b;">
            No existen operaciones registradas para los criterios consultados.
          </td>
        </tr>`
      : operations
          .map((op) => {
            const obs = observacionesById[op.id] ?? '';
            return `<tr>
              <td style="text-align:left;mso-number-format:'\\@';">${escapeHtmlCell(op.fecha)}</td>
              <td style="text-align:center;font-weight:bold;">${escapeHtmlCell(op.tipoOperacion)}</td>
              <td style="text-align:center;mso-number-format:'\\@';">${escapeHtmlCell(op.horaInicial || '—')}</td>
              <td style="text-align:center;mso-number-format:'\\@';">${escapeHtmlCell(op.horaFinal || '—')}</td>
              <td style="text-align:right;">${formatNumCell(op.horometroInicial)}</td>
              <td style="text-align:right;">${formatNumCell(op.horometroFinal)}</td>
              <td style="text-align:right;">${formatNumCell(op.tiempoTrabajado)}</td>
              <td style="text-align:right;">${formatNumCell(op.energiaGenerada)}</td>
              <td style="text-align:right;">${formatNumCell(op.combustibleAbastecido)}</td>
              <td style="text-align:right;">${formatNumCell(op.combustibleConsumido)}</td>
              <td style="text-align:right;font-weight:bold;">${formatNumCell(op.existenciaActual)}</td>
              <td style="text-align:right;">${op.ic !== null ? formatNumCell(op.ic) : 'N/D'}</td>
              <td style="text-align:left;white-space:normal;">${escapeHtmlCell(obs)}</td>
              <td style="text-align:left;">${escapeHtmlCell(op.firmaSupervisor || '')}</td>
            </tr>`;
          })
          .join('');

  const logoCellHtml = logoDataUrl
    ? `<img src="${logoDataUrl}" width="58" height="58" alt="Logo Aguas Mariel" />`
    : '';

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
  <meta charset="utf-8" />
  <!--[if gte mso 9]>
  <xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>ANEXO 1</x:Name>
          <x:WorksheetOptions>
            <x:PageSetup>
              <x:Layout x:Orientation="Landscape" />
              <x:PageMargins x:Bottom="0.35" x:Left="0.35" x:Right="0.35" x:Top="0.35" />
            </x:PageSetup>
            <x:FitToPage />
            <x:Print>
              <x:ValidPrinterInfo />
              <x:Scale>85</x:Scale>
              <x:HorizontalResolution>600</x:HorizontalResolution>
              <x:VerticalResolution>600</x:VerticalResolution>
            </x:Print>
          </x:WorksheetOptions>
        </x:ExcelWorksheet>
      </x:ExcelWorksheets>
    </x:ExcelWorkbook>
  </xml>
  <![endif]-->
  <style>
    @page { size: landscape; mso-page-orientation: landscape; margin: 0.35in; }
    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; width: 100%; }
    th, td { border: 1px solid #94a3b8; padding: 4px 6px; white-space: nowrap; }
    .hdr-logo { border: none; text-align: left; vertical-align: middle; }
    .hdr-spacer { border: none; }
    .hdr-org { font-size: 13pt; font-weight: bold; color: #0f172a; border: none; text-transform: uppercase; text-align: center; vertical-align: middle; }
    .hdr-title { font-size: 9.5pt; font-weight: normal; color: #334155; border: none; text-align: center; vertical-align: middle; }
    .hdr-period { font-size: 9.5pt; font-weight: normal; color: #475569; border: none; text-align: center; vertical-align: middle; }
    .hdr-divider td { border: none; border-bottom: 2px solid #1e293b; padding: 0; height: 6px; }
    .meta-cell { background: #f8fafc; color: #0f172a; font-size: 9.5pt; border: 1px solid #cbd5e1; }
    .th-head { background: #e2e8f0; color: #0f172a; font-weight: bold; }
    .tot-row { background: #f1f5f9; font-weight: bold; color: #0f172a; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td rowspan="3" class="hdr-logo">${logoCellHtml}</td>
      <td colspan="12" class="hdr-org">
        EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL
      </td>
      <td rowspan="3" class="hdr-spacer"></td>
    </tr>
    <tr>
      <td colspan="12" class="hdr-title">
        Anexo 1 · Registro de operaciones de grupo electrógeno
      </td>
    </tr>
    <tr>
      <td colspan="12" class="hdr-period">
        Período: ${escapeHtmlCell(periodLabel)}
      </td>
    </tr>
    <tr class="hdr-divider"><td colspan="14"></td></tr>
    <tr>
      <td colspan="3" class="meta-cell">Provincia: <strong>${escapeHtmlCell(generator.provincia)}</strong></td>
      <td colspan="3" class="meta-cell">Municipio: <strong>${escapeHtmlCell(generator.municipio)}</strong></td>
      <td colspan="4" class="meta-cell">Organismo: <strong>${escapeHtmlCell(generator.organismo)}</strong></td>
      <td colspan="4" class="meta-cell">Empresa: <strong>${escapeHtmlCell(generator.empresa)}</strong></td>
    </tr>
    <tr>
      <td colspan="5" class="meta-cell">Entidad u objetivo: <strong>${escapeHtmlCell(generator.entidadObjetivo)}</strong></td>
      <td colspan="3" class="meta-cell">Marca: <strong>${escapeHtmlCell(generator.marca)}</strong></td>
      <td colspan="3" class="meta-cell">Capacidad: <strong>${formatNumCell(generator.capacidadKva)} kVA</strong></td>
      <td colspan="3" class="meta-cell">IDGEE: <strong>${escapeHtmlCell(generator.idgee)}</strong></td>
    </tr>
    <tr>
      <th class="th-head" style="text-align:left;">Fecha</th>
      <th class="th-head" style="text-align:center;">Tipo</th>
      <th class="th-head" style="text-align:center;">Hora ini.</th>
      <th class="th-head" style="text-align:center;">Hora fin.</th>
      <th class="th-head" style="text-align:right;">Horóm. ini.</th>
      <th class="th-head" style="text-align:right;">Horóm. fin.</th>
      <th class="th-head" style="text-align:right;">Tiempo (h)</th>
      <th class="th-head" style="text-align:right;">Energía gen.</th>
      <th class="th-head" style="text-align:right;">Abast. (L)</th>
      <th class="th-head" style="text-align:right;">Cons. (L)</th>
      <th class="th-head" style="text-align:right;">Exist. (L)</th>
      <th class="th-head" style="text-align:right;">IC</th>
      <th class="th-head" style="text-align:left;">Observaciones</th>
      <th class="th-head" style="text-align:left;">Firma</th>
    </tr>
    ${bodyRowsHtml}
    <tr class="tot-row">
      <td colspan="6" style="text-align:right;">TOTALES DEL PERÍODO (${operations.length} reg.)</td>
      <td style="text-align:right;">${formatNumCell(totals.horas)}</td>
      <td style="text-align:right;">${formatNumCell(totals.energia)}</td>
      <td style="text-align:right;">${formatNumCell(totals.abast)}</td>
      <td style="text-align:right;">${formatNumCell(totals.cons)}</td>
      <td style="text-align:right;">${totals.lastExistencia !== null ? formatNumCell(totals.lastExistencia) : '—'}</td>
      <td style="text-align:right;">${totals.ic !== null ? formatNumCell(totals.ic) : 'N/D'}</td>
      <td colspan="2"></td>
    </tr>
  </table>
</body>
</html>`;

  downloadExcelHtml(html, `${buildSafeFileSlug('eaaam_anexo1_gee', generator.idgee)}.xls`);
}

export async function exportAnexo1Pdf(params: Anexo1ExportParams): Promise<void> {
  const { generator, periodLabel, operations, observacionesById, totals } = params;
  const logoDataUrl = await loadCompanyLogoDataUrl();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const marginX = 10;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;
  const centerX = pageWidth / 2;

  // Encabezado institucional
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', marginX, 7.5, 17, 17);
    } catch {
      // Continuar exportación si el logo no pudiera incrustarse
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL', centerX, 12.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Anexo 1 · Registro de operaciones de grupo electrógeno', centerX, 17.8, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Período: ${periodLabel}`, centerX, 22.8, {
    align: 'center',
  });

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.5);
  doc.line(marginX, 26.5, pageWidth - marginX, 26.5);

  // Datos generales del grupo electrógeno (cuadrícula 4x2)
  const boxY = 29.5;
  const boxHeight = 14;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(marginX, boxY, contentWidth, boxHeight, 'FD');

  const colW = contentWidth / 4;
  const row1Y = boxY + 5;
  const row2Y = boxY + 10.5;

  const drawField = (label: string, val: string, colIdx: number, y: number) => {
    const x = marginX + 2.5 + colIdx * colW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, y);
    const labelW = doc.getTextWidth(label);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, x + labelW, y, { maxWidth: colW - labelW - 3 });
  };

  drawField('Provincia: ', generator.provincia, 0, row1Y);
  drawField('Municipio: ', generator.municipio, 1, row1Y);
  drawField('Organismo: ', generator.organismo, 2, row1Y);
  drawField('Empresa: ', generator.empresa, 3, row1Y);

  drawField('Entidad u objetivo: ', generator.entidadObjetivo, 0, row2Y);
  drawField('Marca: ', generator.marca, 1, row2Y);
  drawField('Capacidad: ', `${formatNumCell(generator.capacidadKva)} kVA`, 2, row2Y);
  drawField('IDGEE: ', generator.idgee, 3, row2Y);

  const tableRows =
    operations.length === 0
      ? [
          [
            {
              content:
                'No existen operaciones registradas para los criterios consultados.',
              colSpan: 14,
              styles: { halign: 'center' as const, textColor: [100, 116, 139] as [number, number, number] },
            },
          ],
        ]
      : operations.map((op) => [
          op.fecha,
          op.tipoOperacion,
          op.horaInicial || '—',
          op.horaFinal || '—',
          formatNumCell(op.horometroInicial),
          formatNumCell(op.horometroFinal),
          formatNumCell(op.tiempoTrabajado),
          formatNumCell(op.energiaGenerada),
          formatNumCell(op.combustibleAbastecido),
          formatNumCell(op.combustibleConsumido),
          formatNumCell(op.existenciaActual),
          op.ic !== null ? formatNumCell(op.ic) : 'N/D',
          observacionesById[op.id] ?? '',
          op.firmaSupervisor || '',
        ]);

  autoTable(doc, {
    startY: boxY + boxHeight + 4,
    margin: { left: marginX, right: marginX, bottom: 10 },
    theme: 'grid',
    head: [
      [
        'Fecha',
        'Tipo',
        'Hora ini.',
        'Hora fin.',
        'Horóm. ini.',
        'Horóm. fin.',
        'Tiempo (h)',
        'Energía gen.',
        'Abast. (L)',
        'Cons. (L)',
        'Exist. (L)',
        'IC',
        'Observaciones',
        'Firma',
      ],
    ],
    body: tableRows,
    foot: [
      [
        {
          content: `TOTALES DEL PERÍODO (${operations.length} reg.)`,
          colSpan: 6,
          styles: { halign: 'right' },
        },
        formatNumCell(totals.horas),
        formatNumCell(totals.energia),
        formatNumCell(totals.abast),
        formatNumCell(totals.cons),
        totals.lastExistencia !== null ? formatNumCell(totals.lastExistencia) : '—',
        totals.ic !== null ? formatNumCell(totals.ic) : 'N/D',
        { content: '', colSpan: 2 },
      ],
    ],
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 1.6,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [30, 41, 59],
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 19 },
      1: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'right', cellWidth: 18 },
      5: { halign: 'right', cellWidth: 18 },
      6: { halign: 'right', cellWidth: 17 },
      7: { halign: 'right', cellWidth: 19 },
      8: { halign: 'right', cellWidth: 17 },
      9: { halign: 'right', cellWidth: 17 },
      10: { halign: 'right', cellWidth: 18, fontStyle: 'bold' },
      11: { halign: 'right', cellWidth: 13 },
      12: { halign: 'left', cellWidth: 59 },
      13: { halign: 'left', cellWidth: 22 },
    },
  });

  doc.save(`${buildSafeFileSlug('eaaam_anexo1_gee', generator.idgee)}.pdf`);
}

export async function exportOperacionesExcel(params: OperacionesExportParams): Promise<void> {
  const { generator, periodLabel, operations } = params;
  const logoDataUrl = await loadCompanyLogoDataUrl();

  const bodyRowsHtml =
    operations.length === 0
      ? `<tr>
          <td colspan="10" style="text-align:center;vertical-align:middle;padding:14px;color:#64748b;">
            No existen operaciones registradas para los criterios consultados.
          </td>
        </tr>`
      : operations
          .map((op) => {
            const horario =
              op.horaInicial && op.horaFinal
                ? `${op.horaInicial}-${op.horaFinal}`
                : op.horaInicial || op.horaFinal || '—';
            const horometros = `${formatNumCell(op.horometroInicial)}-${formatNumCell(op.horometroFinal)}`;
            return `<tr>
              <td style="text-align:center;vertical-align:middle;mso-number-format:'\\@';">${escapeHtmlCell(op.fecha)}</td>
              <td style="text-align:center;vertical-align:middle;font-weight:bold;">${escapeHtmlCell(op.tipoOperacion)}</td>
              <td style="text-align:center;vertical-align:middle;mso-number-format:'\\@';">${escapeHtmlCell(horario)}</td>
              <td style="text-align:center;vertical-align:middle;mso-number-format:'\\@';">${escapeHtmlCell(horometros)}</td>
              <td style="text-align:center;vertical-align:middle;">${formatNumCell(op.tiempoTrabajado)}</td>
              <td style="text-align:center;vertical-align:middle;">${formatNumCell(op.energiaGenerada)}</td>
              <td style="text-align:center;vertical-align:middle;color:#047857;">${formatNumCell(op.combustibleAbastecido)}</td>
              <td style="text-align:center;vertical-align:middle;color:#b45309;">${formatNumCell(op.combustibleConsumido)}</td>
              <td style="text-align:center;vertical-align:middle;font-weight:bold;">${formatNumCell(op.existenciaActual)}</td>
              <td style="text-align:center;vertical-align:middle;">${op.ic !== null ? formatNumCell(op.ic) : 'N/D'}</td>
            </tr>`;
          })
          .join('');

  const logoCellHtml = logoDataUrl
    ? `<img src="${logoDataUrl}" width="58" height="58" alt="Logo Aguas Mariel" />`
    : '';

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
  <meta charset="utf-8" />
  <!--[if gte mso 9]>
  <xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>Operaciones</x:Name>
          <x:WorksheetOptions>
            <x:PageSetup>
              <x:Layout x:Orientation="Landscape" />
              <x:PageMargins x:Bottom="0.35" x:Left="0.35" x:Right="0.35" x:Top="0.35" />
            </x:PageSetup>
            <x:FitToPage />
          </x:WorksheetOptions>
        </x:ExcelWorksheet>
      </x:ExcelWorksheets>
    </x:ExcelWorkbook>
  </xml>
  <![endif]-->
  <style>
    @page { size: landscape; mso-page-orientation: landscape; margin: 0.35in; }
    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; width: 100%; }
    th, td { border: 1px solid #94a3b8; padding: 4px 6px; white-space: nowrap; text-align: center; vertical-align: middle; }
    .hdr-logo { border: none; text-align: left; vertical-align: middle; }
    .hdr-spacer { border: none; }
    .hdr-org { font-size: 13pt; font-weight: bold; color: #0f172a; border: none; text-transform: uppercase; text-align: center; vertical-align: middle; }
    .hdr-title { font-size: 9.5pt; font-weight: normal; color: #334155; border: none; text-align: center; vertical-align: middle; }
    .hdr-period { font-size: 9.5pt; font-weight: normal; color: #475569; border: none; text-align: center; vertical-align: middle; }
    .hdr-divider td { border: none; border-bottom: 2px solid #1e293b; padding: 0; height: 6px; }
    .meta-cell { background: #f8fafc; color: #0f172a; font-size: 9.5pt; border: 1px solid #cbd5e1; text-align: center; vertical-align: middle; }
    .th-head { background: #e2e8f0; color: #0f172a; font-weight: bold; text-align: center; vertical-align: middle; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td rowspan="3" class="hdr-logo">${logoCellHtml}</td>
      <td colspan="8" class="hdr-org">
        EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL
      </td>
      <td rowspan="3" class="hdr-spacer"></td>
    </tr>
    <tr>
      <td colspan="8" class="hdr-title">
        Registro de operaciones · Grupo electrógeno
      </td>
    </tr>
    <tr>
      <td colspan="8" class="hdr-period">
        Período: ${escapeHtmlCell(periodLabel)}
      </td>
    </tr>
    <tr class="hdr-divider"><td colspan="10"></td></tr>
    <tr>
      <td colspan="3" class="meta-cell">IDGEE: <strong>${escapeHtmlCell(generator.idgee)}</strong></td>
      <td colspan="3" class="meta-cell">Entidad u objetivo: <strong>${escapeHtmlCell(generator.entidadObjetivo)}</strong></td>
      <td colspan="2" class="meta-cell">Marca: <strong>${escapeHtmlCell(generator.marca)}</strong></td>
      <td colspan="2" class="meta-cell">Capacidad: <strong>${formatNumCell(generator.capacidadKva)} kVA</strong></td>
    </tr>
    <tr>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Fecha</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Tipo</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Horario</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Horómetro</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Tiempo (h)</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Energía</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Abast. (L)</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Cons. (L)</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">Exist. (L)</th>
      <th class="th-head" style="text-align:center;vertical-align:middle;">IC (L/h)</th>
    </tr>
    ${bodyRowsHtml}
  </table>
</body>
</html>`;

  downloadExcelHtml(html, `${buildSafeFileSlug('eaaam_operaciones_gee', generator.idgee)}.xls`);
}

export async function exportOperacionesPdf(params: OperacionesExportParams): Promise<void> {
  const { generator, periodLabel, operations } = params;
  const logoDataUrl = await loadCompanyLogoDataUrl();

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const marginX = 10;
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', marginX, 7.5, 17, 17);
    } catch {
      // Continuar exportación si el logo no pudiera incrustarse
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL', centerX, 12.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Registro de operaciones · Grupo electrógeno', centerX, 17.8, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `IDGEE ${generator.idgee} · ${generator.entidadObjetivo}  |  Período: ${periodLabel}`,
    centerX,
    22.8,
    { align: 'center' }
  );

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.5);
  doc.line(marginX, 26.5, pageWidth - marginX, 26.5);

  const tableRows =
    operations.length === 0
      ? [
          [
            {
              content: 'No existen operaciones registradas para los criterios consultados.',
              colSpan: 10,
              styles: {
                halign: 'center' as const,
                valign: 'middle' as const,
                textColor: [100, 116, 139] as [number, number, number],
              },
            },
          ],
        ]
      : operations.map((op) => {
          const horario =
            op.horaInicial && op.horaFinal
              ? `${op.horaInicial}-${op.horaFinal}`
              : op.horaInicial || op.horaFinal || '—';
          const horometros = `${formatNumCell(op.horometroInicial)}-${formatNumCell(op.horometroFinal)}`;
          return [
            op.fecha,
            op.tipoOperacion,
            horario,
            horometros,
            formatNumCell(op.tiempoTrabajado),
            formatNumCell(op.energiaGenerada),
            formatNumCell(op.combustibleAbastecido),
            formatNumCell(op.combustibleConsumido),
            formatNumCell(op.existenciaActual),
            op.ic !== null ? formatNumCell(op.ic) : 'N/D',
          ];
        });

  autoTable(doc, {
    startY: 30.5,
    margin: { left: marginX, right: marginX, bottom: 10 },
    theme: 'grid',
    head: [
      [
        'Fecha',
        'Tipo',
        'Horario',
        'Horómetro',
        'Tiempo (h)',
        'Energía',
        'Abast. (L)',
        'Cons. (L)',
        'Exist. (L)',
        'IC (L/h)',
      ],
    ],
    body: tableRows,
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      halign: 'center',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [30, 41, 59],
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 24 },
      1: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 30 },
      3: { halign: 'center', cellWidth: 45 },
      4: { halign: 'center', cellWidth: 25 },
      5: { halign: 'center', cellWidth: 28 },
      6: { halign: 'center', cellWidth: 27 },
      7: { halign: 'center', cellWidth: 27 },
      8: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
      9: { halign: 'center', cellWidth: 25 },
    },
  });

  doc.save(`${buildSafeFileSlug('eaaam_operaciones_gee', generator.idgee)}.pdf`);
}

export function exportAcumulativoExcel(params: AcumulativoExportParams): void {
  const { generator, summary } = params;

  const bodyRowsHtml = summary.months
    .map(
      (row) => `<tr>
        <td style="text-align:left;font-weight:bold;">${escapeHtmlCell(row.monthLabel)}</td>
        <td style="text-align:right;">${formatNumCell(row.horasTrabajadas)}</td>
        <td style="text-align:right;">${formatNumCell(row.combustibleConsumido)}</td>
        <td style="text-align:right;">${row.indiceConsumoReal !== null ? formatNumCell(row.indiceConsumoReal) : 'No disponible'}</td>
        <td style="text-align:right;">${formatNumCell(row.energiaGenerada)}</td>
        <td style="text-align:right;color:#047857;">${formatNumCell(row.combustibleAbastecido)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
  <meta charset="utf-8" />
  <!--[if gte mso 9]>
  <xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>Resumen ${summary.year}</x:Name>
          <x:WorksheetOptions>
            <x:PageSetup>
              <x:Layout x:Orientation="Landscape" />
              <x:PageMargins x:Bottom="0.35" x:Left="0.35" x:Right="0.35" x:Top="0.35" />
            </x:PageSetup>
            <x:FitToPage />
          </x:WorksheetOptions>
        </x:ExcelWorksheet>
      </x:ExcelWorksheets>
    </x:ExcelWorkbook>
  </xml>
  <![endif]-->
  <style>
    @page { size: landscape; mso-page-orientation: landscape; margin: 0.35in; }
    table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; width: 100%; }
    th, td { border: 1px solid #94a3b8; padding: 5px 8px; white-space: nowrap; }
    .hdr-org { font-size: 9.5pt; font-weight: bold; color: #334155; border: none; text-transform: uppercase; }
    .hdr-title { font-size: 12.5pt; font-weight: bold; color: #0f172a; border: none; }
    .hdr-period { font-size: 10pt; color: #475569; border: none; border-bottom: 2px solid #1e293b; padding-bottom: 6px; }
    .meta-cell { background: #f8fafc; color: #0f172a; font-size: 9.5pt; border: 1px solid #cbd5e1; }
    .th-head { background: #e2e8f0; color: #0f172a; font-weight: bold; }
    .tot-row { background: #f1f5f9; font-weight: bold; color: #0f172a; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="6" class="hdr-org">
        Empresa de Acueducto y Alcantarillado Aguas Mariel (EAAAM)
      </td>
    </tr>
    <tr>
      <td colspan="6" class="hdr-title">
        RESUMEN ACUMULATIVO ANUAL · AÑO ${summary.year}
      </td>
    </tr>
    <tr>
      <td colspan="6" class="hdr-period">
        Consolidado de 12 meses basado en operaciones registradas
      </td>
    </tr>
    <tr>
      <td colspan="2" class="meta-cell">IDGEE: <strong>${escapeHtmlCell(generator.idgee)}</strong></td>
      <td colspan="2" class="meta-cell">Entidad u objetivo: <strong>${escapeHtmlCell(generator.entidadObjetivo)}</strong></td>
      <td colspan="1" class="meta-cell">Marca: <strong>${escapeHtmlCell(generator.marca)}</strong></td>
      <td colspan="1" class="meta-cell">Capacidad: <strong>${formatNumCell(generator.capacidadKva)} kVA</strong></td>
    </tr>
    <tr>
      <th class="th-head" style="text-align:left;">Mes</th>
      <th class="th-head" style="text-align:right;">Horas trabajadas</th>
      <th class="th-head" style="text-align:right;">Combustible consumido</th>
      <th class="th-head" style="text-align:right;">Índice de consumo real</th>
      <th class="th-head" style="text-align:right;">Energía generada</th>
      <th class="th-head" style="text-align:right;">Combustible abastecido</th>
    </tr>
    ${bodyRowsHtml}
    <tr class="tot-row">
      <td style="text-align:left;">TOTAL ${summary.year}</td>
      <td style="text-align:right;">${formatNumCell(summary.totals.horasTrabajadas)}</td>
      <td style="text-align:right;">${formatNumCell(summary.totals.combustibleConsumido)}</td>
      <td style="text-align:right;">${summary.totals.indiceConsumoReal !== null ? formatNumCell(summary.totals.indiceConsumoReal) : 'No disponible'}</td>
      <td style="text-align:right;">${formatNumCell(summary.totals.energiaGenerada)}</td>
      <td style="text-align:right;color:#065f46;">${formatNumCell(summary.totals.combustibleAbastecido)}</td>
    </tr>
  </table>
</body>
</html>`;

  downloadExcelHtml(html, `${buildSafeFileSlug(`eaaam_acumulativo_${summary.year}`, generator.idgee)}.xls`);
}

export function exportAcumulativoPdf(params: AcumulativoExportParams): void {
  const { generator, summary } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const marginX = 12;
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('EMPRESA DE ACUEDUCTO Y ALCANTARILLADO AGUAS MARIEL (EAAAM)', marginX, 12);

  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`RESUMEN ACUMULATIVO ANUAL · AÑO ${summary.year}`, marginX, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `IDGEE ${generator.idgee} · ${generator.entidadObjetivo} (${formatNumCell(generator.capacidadKva)} kVA)  |  Marca: ${generator.marca}`,
    marginX,
    23.5
  );

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.5);
  doc.line(marginX, 26, pageWidth - marginX, 26);

  autoTable(doc, {
    startY: 31,
    margin: { left: marginX, right: marginX, bottom: 12 },
    theme: 'grid',
    head: [
      [
        'Mes',
        'Horas trabajadas',
        'Combustible consumido',
        'Índice de consumo real',
        'Energía generada',
        'Combustible abastecido',
      ],
    ],
    body: summary.months.map((row) => [
      row.monthLabel,
      formatNumCell(row.horasTrabajadas),
      formatNumCell(row.combustibleConsumido),
      row.indiceConsumoReal !== null ? formatNumCell(row.indiceConsumoReal) : 'No disponible',
      formatNumCell(row.energiaGenerada),
      formatNumCell(row.combustibleAbastecido),
    ]),
    foot: [
      [
        `TOTAL ${summary.year}`,
        formatNumCell(summary.totals.horasTrabajadas),
        formatNumCell(summary.totals.combustibleConsumido),
        summary.totals.indiceConsumoReal !== null
          ? formatNumCell(summary.totals.indiceConsumoReal)
          : 'No disponible',
        formatNumCell(summary.totals.energiaGenerada),
        formatNumCell(summary.totals.combustibleAbastecido),
      ],
    ],
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 2.5,
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [30, 41, 59],
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 48, fontStyle: 'bold' },
      1: { halign: 'right', cellWidth: 42 },
      2: { halign: 'right', cellWidth: 48 },
      3: { halign: 'right', cellWidth: 47 },
      4: { halign: 'right', cellWidth: 44 },
      5: { halign: 'right', cellWidth: 44 },
    },
  });

  doc.save(`${buildSafeFileSlug(`eaaam_acumulativo_${summary.year}`, generator.idgee)}.pdf`);
}
