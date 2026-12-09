import { round2, sortReadingsChronologically } from './electricidadEngine';
import { sanitizeDocId } from './firebaseClient';
import type { AutolecturaRecord } from '../types/electricidad';

export type ImportConflictMode = 'skip' | 'update';

export interface ParsedAutolecturaRow {
  lineNumber: number;
  rawDate: string;
  fecha: string; // YYYY-MM-DD
  lecturaPico: number;
  lecturaDia: number;
  lecturaMadrugada: number;
  lecturaReactivo: number;
  observaciones: string;
}

export interface AutolecturasImportPreview {
  totalLines: number;
  validRows: ParsedAutolecturaRow[];
  skippedEmptyCount: number;
  invalidRows: Array<{ lineNumber: number; rawLine: string; reason: string }>;
  newRecords: AutolecturaRecord[];
  updateRecords: AutolecturaRecord[];
  skippedExistingCount: number;
  warnings: string[];
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function normalizeImportDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // DD-MM-YY, DD/MM/YY, DD-MM-YYYY, DD/MM/YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const rawYear = dmyMatch[3];
    const year = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return null;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 5).join('\n');
  const tabCount = (sample.match(/\t/g) ?? []).length;
  const semiCount = (sample.match(/;/g) ?? []).length;
  const commaCount = (sample.match(/,/g) ?? []).length;
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function parseReadingNumber(raw: string, delimiter: string): number {
  const clean = raw.trim().replace(/\s+/g, '');
  if (!clean) return Number.NaN;
  const normalized =
    delimiter === ','
      ? clean
      : clean.includes(',') && !clean.includes('.')
        ? clean.replace(',', '.')
        : clean.replace(/,/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function buildAutolecturasImportPreview(params: {
  rawText: string;
  servicioId: string;
  existingReadings: AutolecturaRecord[];
  conflictMode: ImportConflictMode;
  defaultObservaciones?: string;
}): AutolecturasImportPreview {
  const {
    rawText,
    servicioId,
    existingReadings,
    conflictMode,
    defaultObservaciones = 'Importación CSV / Excel',
  } = params;

  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      totalLines: 0,
      validRows: [],
      skippedEmptyCount: 0,
      invalidRows: [],
      newRecords: [],
      updateRecords: [],
      skippedExistingCount: 0,
      warnings: [],
    };
  }

  const delimiter = detectDelimiter(lines);
  const validByDate = new Map<string, ParsedAutolecturaRow>();
  const invalidRows: Array<{ lineNumber: number; rawLine: string; reason: string }> = [];
  const warnings: string[] = [];
  let skippedEmptyCount = 0;

  lines.forEach((line, idx) => {
    const lineNumber = idx + 1;
    const cells = splitDelimitedLine(line, delimiter);

    // Detectar fila de encabezado
    if (
      idx === 0 &&
      cells[0] &&
      /fecha/i.test(cells[0]) &&
      cells.some((c) => /pico|dia|día|mad|react/i.test(c))
    ) {
      return;
    }

    const rawDate = cells[0] ?? '';
    const rawPico = cells[1] ?? '';
    const rawDia = cells[2] ?? '';
    const rawMad = cells[3] ?? '';
    const rawReact = cells[4] ?? '';
    const rawObs = cells[5] ?? '';

    const allReadingsEmpty = !rawPico && !rawDia && !rawMad && !rawReact;
    if (allReadingsEmpty) {
      skippedEmptyCount++;
      return;
    }

    const fecha = normalizeImportDate(rawDate);
    if (!fecha) {
      invalidRows.push({
        lineNumber,
        rawLine: line,
        reason: `Fecha inválida o no reconocida ("${rawDate}")`,
      });
      return;
    }

    if (!rawPico || !rawDia || !rawMad || !rawReact) {
      invalidRows.push({
        lineNumber,
        rawLine: line,
        reason: 'Fila incompleta: faltan una o más lecturas (Pico, Día, Madrugada o Reactivo).',
      });
      return;
    }

    const lecturaPico = parseReadingNumber(rawPico, delimiter);
    const lecturaDia = parseReadingNumber(rawDia, delimiter);
    const lecturaMadrugada = parseReadingNumber(rawMad, delimiter);
    const lecturaReactivo = parseReadingNumber(rawReact, delimiter);

    if (
      Number.isNaN(lecturaPico) ||
      lecturaPico < 0 ||
      Number.isNaN(lecturaDia) ||
      lecturaDia < 0 ||
      Number.isNaN(lecturaMadrugada) ||
      lecturaMadrugada < 0 ||
      Number.isNaN(lecturaReactivo) ||
      lecturaReactivo < 0
    ) {
      invalidRows.push({
        lineNumber,
        rawLine: line,
        reason: 'Alguna lectura no es un número válido mayor o igual a 0.',
      });
      return;
    }

    if (validByDate.has(fecha)) {
      warnings.push(`Fecha duplicada en el archivo (${fecha}); se conservó la última fila.`);
    }

    validByDate.set(fecha, {
      lineNumber,
      rawDate,
      fecha,
      lecturaPico: round2(lecturaPico),
      lecturaDia: round2(lecturaDia),
      lecturaMadrugada: round2(lecturaMadrugada),
      lecturaReactivo: round2(lecturaReactivo),
      observaciones: rawObs || defaultObservaciones,
    });
  });

  const validRows = Array.from(validByDate.values()).sort((a, b) =>
    a.fecha.localeCompare(b.fecha)
  );

  // Verificar saltos decrecientes dentro del lote
  for (let i = 1; i < validRows.length; i++) {
    const prev = validRows[i - 1];
    const curr = validRows[i];
    if (
      curr.lecturaPico < prev.lecturaPico ||
      curr.lecturaDia < prev.lecturaDia ||
      curr.lecturaMadrugada < prev.lecturaMadrugada ||
      curr.lecturaReactivo < prev.lecturaReactivo
    ) {
      warnings.push(
        `Lectura menor a la anterior entre ${prev.fecha} y ${curr.fecha} (revisar si hubo reinicio de metro).`
      );
    }
  }

  const existingByDate = new Map<string, AutolecturaRecord>();
  if (servicioId) {
    existingReadings
      .filter((r) => r.servicioId === servicioId)
      .forEach((r) => existingByDate.set(r.fecha, r));
  }

  const nowIso = new Date().toISOString();
  const cleanServiceId = servicioId ? sanitizeDocId(servicioId) : '';
  const newRecords: AutolecturaRecord[] = [];
  const updateRecords: AutolecturaRecord[] = [];
  let skippedExistingCount = 0;

  if (cleanServiceId) {
    validRows.forEach((row) => {
      const existing = existingByDate.get(row.fecha);
      if (existing) {
        if (conflictMode === 'update') {
          updateRecords.push({
            id: existing.id,
            servicioId: cleanServiceId,
            fecha: row.fecha,
            createdAt: existing.createdAt || nowIso,
            lecturaPico: row.lecturaPico,
            lecturaDia: row.lecturaDia,
            lecturaMadrugada: row.lecturaMadrugada,
            lecturaReactivo: row.lecturaReactivo,
            observaciones: row.observaciones,
          });
        } else {
          skippedExistingCount++;
        }
      } else {
        newRecords.push({
          id: sanitizeDocId(`alec-${cleanServiceId}-${row.fecha}`),
          servicioId: cleanServiceId,
          fecha: row.fecha,
          createdAt: nowIso,
          lecturaPico: row.lecturaPico,
          lecturaDia: row.lecturaDia,
          lecturaMadrugada: row.lecturaMadrugada,
          lecturaReactivo: row.lecturaReactivo,
          observaciones: row.observaciones,
        });
      }
    });
  }

  return {
    totalLines: lines.length,
    validRows,
    skippedEmptyCount,
    invalidRows,
    newRecords: sortReadingsChronologically(newRecords),
    updateRecords: sortReadingsChronologically(updateRecords),
    skippedExistingCount,
    warnings,
  };
}
