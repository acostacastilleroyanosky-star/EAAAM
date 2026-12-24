import { getApplicableFuelPrice, round2 } from './combustibleEngine';
import type { FuelMovementRecord, FuelOperationType } from '../types/combustible';
import type {
  ChoferRecord,
  CombustibleRecord,
  GeneralesCatalogState,
  TarjetaCombustibleRecord,
  VehiculoRecord,
} from '../types/generales';

export const DEFAULT_DECEMBER_CSV_URL = '/assets/aistudio/mov_diciembre_54c70236.csv';
export const DEFAULT_DECEMBER_CSV_NAME = 'mov_diciembre_54c70236.csv';

export type CsvImportIssueSeverity = 'error' | 'warning';

export interface CsvImportIssue {
  code:
    | 'INVALID_DATE'
    | 'OLD_DATE'
    | 'UNMATCHED_CARD'
    | 'UNMATCHED_FUEL'
    | 'INVALID_AMOUNT'
    | 'EMPTY_VOUCHER'
    | 'DUPLICATE_EXISTING'
    | 'DUPLICATE_VOUCHER_IN_CSV'
    | 'MISSING_PRICE'
    | 'EMPTY_RESPONSABLE';
  severity: CsvImportIssueSeverity;
  message: string;
}

export interface SubmayorCsvRow {
  rowKey: string;
  csvLine: number;
  tarjetaRaw: string;
  matriculaRaw: string;
  combustibleRaw: string;
  responsableRaw: string;
  fecha: string;
  numeroComprobante: string;
  tipoOperacion: FuelOperationType;
  importeCup: number;
  saldoInicialCsv: number | null;
  saldoFinalCsv: number | null;
  // Resolved catalog links
  tarjetaId: string | null;
  tarjetaNumero: string | null;
  vehiculoId: string | null;
  vehiculoMatricula: string | null;
  choferId: string | null;
  choferNombre: string | null;
  combustibleId: string | null;
  combustibleNombre: string | null;
  precioAplicado: number;
  litros: number;
  // Validation & state
  isDuplicateExisting: boolean;
  issues: CsvImportIssue[];
  selected: boolean;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizePlate(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/\s+/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseCsvMatrix(csvText: string): string[][] {
  const content = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (content[i + 1] === '\n') i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function isValidIsoDate(fecha: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function matchCard(
  rawCard: string,
  tarjetas: TarjetaCombustibleRecord[]
): TarjetaCombustibleRecord | undefined {
  const trimmed = rawCard.trim();
  if (!trimmed) return undefined;

  const exact = tarjetas.find((t) => String(t.numeroTarjeta).trim() === trimmed);
  if (exact) return exact;

  const padded = /^\d+$/.test(trimmed) ? trimmed.padStart(4, '0') : trimmed;
  const byPadded = tarjetas.find((t) => {
    const num = String(t.numeroTarjeta).trim();
    return num === padded || (/^\d+$/.test(num) && num.padStart(4, '0') === padded);
  });
  if (byPadded) return byPadded;

  if (/^\d+$/.test(trimmed)) {
    const targetNum = Number(trimmed);
    const numericMatches = tarjetas.filter((t) => {
      const num = String(t.numeroTarjeta).trim();
      return /^\d+$/.test(num) && Number(num) === targetNum;
    });
    if (numericMatches.length === 1) return numericMatches[0];
  }

  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length >= 4) {
    const suffixMatches = tarjetas.filter((t) =>
      String(t.numeroTarjeta).replace(/\D/g, '').endsWith(digitsOnly)
    );
    if (suffixMatches.length === 1) return suffixMatches[0];
  }

  return undefined;
}

function matchFuel(
  rawFuel: string,
  card: TarjetaCombustibleRecord | undefined,
  combustibles: CombustibleRecord[]
): CombustibleRecord | undefined {
  if (card) {
    const byCard = combustibles.find((f) => f.id === card.combustibleId);
    if (byCard) return byCard;
  }

  const norm = normalizeText(rawFuel);
  if (!norm) return undefined;

  const exact = combustibles.find((f) => normalizeText(f.nombre) === norm);
  if (exact) return exact;

  if (norm.includes('diesel') || norm.includes('gasoil')) {
    return (
      combustibles.find(
        (f) =>
          normalizeText(f.nombre).includes('diesel') &&
          !normalizeText(f.nombre).includes('especial')
      ) ?? combustibles.find((f) => normalizeText(f.nombre).includes('diesel'))
    );
  }

  if (norm.includes('gasolina') && norm.includes('regular')) {
    return combustibles.find(
      (f) =>
        normalizeText(f.nombre).includes('gasolina') &&
        normalizeText(f.nombre).includes('regular')
    );
  }

  return combustibles.find(
    (f) => normalizeText(f.nombre).includes(norm) || norm.includes(normalizeText(f.nombre))
  );
}

function matchVehicle(
  rawPlate: string,
  card: TarjetaCombustibleRecord | undefined,
  vehiculos: VehiculoRecord[]
): VehiculoRecord | undefined {
  const norm = normalizePlate(rawPlate);
  if (norm) {
    const exact = vehiculos.find((v) => normalizePlate(v.matricula) === norm);
    if (exact) return exact;
  }
  if (card?.vehiculoId) {
    return vehiculos.find((v) => v.id === card.vehiculoId);
  }
  return undefined;
}

function matchDriver(
  rawDriver: string,
  vehicle: VehiculoRecord | undefined,
  choferes: ChoferRecord[]
): ChoferRecord | undefined {
  const norm = normalizeText(rawDriver);
  if (norm) {
    const exact = choferes.find((c) => normalizeText(c.nombreApellidos) === norm);
    if (exact) return exact;

    const partial = choferes.find((c) => {
      const cn = normalizeText(c.nombreApellidos);
      return cn.includes(norm) || norm.includes(cn);
    });
    if (partial) return partial;
  }
  if (vehicle?.choferId) {
    return choferes.find((c) => c.id === vehicle.choferId);
  }
  return undefined;
}

export function makeCompositeDuplicateKey(params: {
  tarjetaId: string;
  fecha: string;
  numeroComprobante: string;
  tipoOperacion: FuelOperationType;
  importeCup: number;
}): string {
  return [
    params.tarjetaId.trim(),
    params.fecha.trim(),
    params.numeroComprobante.trim().toLowerCase(),
    params.tipoOperacion,
    round2(params.importeCup).toFixed(2),
  ].join('|');
}

function evaluateRowIssues(
  row: Omit<SubmayorCsvRow, 'issues' | 'isDuplicateExisting' | 'selected'>,
  existingKeys: Set<string>,
  voucherCountsInCsv: Map<string, number>
): { issues: CsvImportIssue[]; isDuplicateExisting: boolean } {
  const issues: CsvImportIssue[] = [];
  let isDuplicateExisting = false;

  if (!row.tarjetaId) {
    issues.push({
      code: 'UNMATCHED_CARD',
      severity: 'error',
      message: `La tarjeta "${row.tarjetaRaw}" no existe en Generales → Tarjetas.`,
    });
  }

  if (!row.combustibleId) {
    issues.push({
      code: 'UNMATCHED_FUEL',
      severity: 'error',
      message: `No se pudo identificar el combustible "${row.combustibleRaw || '—'}".`,
    });
  }

  if (!isValidIsoDate(row.fecha)) {
    issues.push({
      code: 'INVALID_DATE',
      severity: 'error',
      message: `Fecha inválida ("${row.fecha || 'vacía'}"). Usa formato AAAA-MM-DD.`,
    });
  } else {
    const year = Number(row.fecha.slice(0, 4));
    if (year < 2020) {
      issues.push({
        code: 'OLD_DATE',
        severity: 'error',
        message: `Fecha anómala (${row.fecha}). Verifica y corrígela antes de importar.`,
      });
    }
  }

  if (!(row.importeCup > 0)) {
    issues.push({
      code: 'INVALID_AMOUNT',
      severity: 'error',
      message: 'El importe debe ser mayor que 0.',
    });
  }

  if (row.combustibleId && !(row.precioAplicado > 0)) {
    issues.push({
      code: 'MISSING_PRICE',
      severity: 'warning',
      message: 'No se encontró precio vigente (> 0) para calcular los litros.',
    });
  }

  if (!row.numeroComprobante.trim()) {
    issues.push({
      code: 'EMPTY_VOUCHER',
      severity: 'warning',
      message: 'Comprobante vacío. Puedes escribir uno o dejarlo en blanco.',
    });
  }

  if (!row.responsableRaw.trim()) {
    issues.push({
      code: 'EMPTY_RESPONSABLE',
      severity: 'warning',
      message: row.choferNombre
        ? `Responsable vacío en CSV (asignado desde vehículo: ${row.choferNombre}).`
        : 'Responsable vacío en CSV y sin chofer asociado al vehículo.',
    });
  }

  if (row.tarjetaId && isValidIsoDate(row.fecha) && row.importeCup > 0) {
    const key = makeCompositeDuplicateKey({
      tarjetaId: row.tarjetaId,
      fecha: row.fecha,
      numeroComprobante: row.numeroComprobante,
      tipoOperacion: row.tipoOperacion,
      importeCup: row.importeCup,
    });
    if (existingKeys.has(key)) {
      isDuplicateExisting = true;
      issues.push({
        code: 'DUPLICATE_EXISTING',
        severity: 'warning',
        message: 'Ya existe un movimiento idéntico registrado en Firestore.',
      });
    }
  }

  const voucherClean = row.numeroComprobante.trim().toLowerCase();
  if (row.tarjetaId && voucherClean) {
    const pairKey = `${row.tarjetaId}|${voucherClean}`;
    if ((voucherCountsInCsv.get(pairKey) ?? 0) > 1) {
      issues.push({
        code: 'DUPLICATE_VOUCHER_IN_CSV',
        severity: 'warning',
        message: `El comprobante "${row.numeroComprobante}" se repite en esta tarjeta dentro del CSV.`,
      });
    }
  }

  return { issues, isDuplicateExisting };
}

export function revalidateSubmayorCsvRows(
  rows: SubmayorCsvRow[],
  catalogs: GeneralesCatalogState,
  existingMovements: FuelMovementRecord[],
  preserveSelection = true
): SubmayorCsvRow[] {
  const existingKeys = new Set(
    existingMovements.map((m) =>
      makeCompositeDuplicateKey({
        tarjetaId: m.tarjetaId,
        fecha: m.fecha,
        numeroComprobante: m.numeroComprobante,
        tipoOperacion: m.tipoOperacion,
        importeCup: m.importeCup,
      })
    )
  );

  const voucherCountsInCsv = new Map<string, number>();
  for (const r of rows) {
    const voucherClean = r.numeroComprobante.trim().toLowerCase();
    if (r.tarjetaId && voucherClean) {
      const pairKey = `${r.tarjetaId}|${voucherClean}`;
      voucherCountsInCsv.set(pairKey, (voucherCountsInCsv.get(pairKey) ?? 0) + 1);
    }
  }

  const fuelById = new Map(catalogs.combustible.map((f) => [f.id, f]));

  return rows.map((row) => {
    const fuel = row.combustibleId ? fuelById.get(row.combustibleId) : undefined;
    const priceDate = isValidIsoDate(row.fecha) ? row.fecha : new Date().toISOString().slice(0, 10);
    const priceInfo = getApplicableFuelPrice(fuel, priceDate);
    const precioAplicado = priceInfo.precio > 0 ? round2(priceInfo.precio) : 0;
    const litros = precioAplicado > 0 ? round2(row.importeCup / precioAplicado) : 0;

    const updatedBase = {
      ...row,
      precioAplicado,
      litros,
    };
    const { issues, isDuplicateExisting } = evaluateRowIssues(
      updatedBase,
      existingKeys,
      voucherCountsInCsv
    );
    const hasErrors = issues.some((i) => i.severity === 'error');
    const selected = preserveSelection
      ? row.selected && !hasErrors && !isDuplicateExisting
      : !hasErrors && !isDuplicateExisting;

    return {
      ...updatedBase,
      issues,
      isDuplicateExisting,
      selected,
    };
  });
}

export function parseSubmayorCsv(
  csvText: string,
  catalogs: GeneralesCatalogState,
  existingMovements: FuelMovementRecord[]
): { rows: SubmayorCsvRow[]; error: string | null } {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { rows: [], error: 'El archivo CSV no contiene filas de datos.' };
  }

  const headerNorms = matrix[0].map(normalizeText);
  const colIndex = (candidates: string[]): number =>
    headerNorms.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const iTarjeta = colIndex(['tarjeta']);
  const iMatricula = colIndex(['matricula', 'chapa', 'vehiculo']);
  const iComb = colIndex(['combustible']);
  const iResp = colIndex(['responsable', 'chofer']);
  const iFecha = colIndex(['fecha']);
  const iComp = colIndex(['no_comp', 'comprobante', 'no. comp']);
  const iSaldoIni = colIndex(['saldo_inicial', 'saldo inicial']);
  const iCarga = colIndex(['carga']);
  const iConsumo = colIndex(['consumo']);
  const iSaldoCaja = colIndex(['saldo_final_caja', 'saldo final caja']);
  const iSaldoAntic = colIndex(['saldo_final_antic', 'saldo final antic', 'saldo_final']);

  if (iTarjeta < 0 || iFecha < 0 || (iCarga < 0 && iConsumo < 0)) {
    return {
      rows: [],
      error:
        'Encabezados inválidos. Se esperan columnas: Tarjeta, Fecha, Carga y/o Consumo (ej. mov_diciembre.csv).',
    };
  }

  const parsedRows: SubmayorCsvRow[] = [];
  for (let idx = 1; idx < matrix.length; idx += 1) {
    const cols = matrix[idx];
    const getCell = (col: number): string => (col >= 0 && col < cols.length ? cols[col].trim() : '');

    const tarjetaRaw = getCell(iTarjeta);
    const matriculaRaw = getCell(iMatricula);
    const combustibleRaw = getCell(iComb);
    const responsableRaw = getCell(iResp);
    const fecha = getCell(iFecha);
    const numeroComprobante = getCell(iComp);
    const saldoInicialCsv = iSaldoIni >= 0 ? parseOptionalNumber(getCell(iSaldoIni)) : null;
    const cargaVal = iCarga >= 0 ? parseOptionalNumber(getCell(iCarga)) : null;
    const consumoVal = iConsumo >= 0 ? parseOptionalNumber(getCell(iConsumo)) : null;
    const saldoCaja = iSaldoCaja >= 0 ? parseOptionalNumber(getCell(iSaldoCaja)) : null;
    const saldoAntic = iSaldoAntic >= 0 ? parseOptionalNumber(getCell(iSaldoAntic)) : null;

    if (!tarjetaRaw && !fecha && !cargaVal && !consumoVal) continue;

    const isCarga = cargaVal !== null && cargaVal > 0 && !(consumoVal !== null && consumoVal > 0);
    const tipoOperacion: FuelOperationType = isCarga ? 'Carga' : 'Consumo';
    const importeCup = round2(isCarga ? cargaVal ?? 0 : consumoVal ?? cargaVal ?? 0);
    const saldoFinalCsv = saldoAntic ?? saldoCaja;

    const card = matchCard(tarjetaRaw, catalogs.tarjetas);
    const fuel = matchFuel(combustibleRaw, card, catalogs.combustible);
    const vehicle = matchVehicle(matriculaRaw, card, catalogs.vehiculos);
    const driver = matchDriver(responsableRaw, vehicle, catalogs.choferes);

    const priceDate = isValidIsoDate(fecha) ? fecha : new Date().toISOString().slice(0, 10);
    const priceInfo = getApplicableFuelPrice(fuel, priceDate);
    const precioAplicado = priceInfo.precio > 0 ? round2(priceInfo.precio) : 0;
    const litros = precioAplicado > 0 ? round2(importeCup / precioAplicado) : 0;

    parsedRows.push({
      rowKey: `csv-row-${idx + 1}`,
      csvLine: idx + 1,
      tarjetaRaw,
      matriculaRaw,
      combustibleRaw,
      responsableRaw,
      fecha,
      numeroComprobante,
      tipoOperacion,
      importeCup,
      saldoInicialCsv,
      saldoFinalCsv,
      tarjetaId: card?.id ?? null,
      tarjetaNumero: card?.numeroTarjeta ?? null,
      vehiculoId: vehicle?.id ?? null,
      vehiculoMatricula: vehicle?.matricula ?? null,
      choferId: driver?.id ?? null,
      choferNombre: driver?.nombreApellidos ?? null,
      combustibleId: fuel?.id ?? null,
      combustibleNombre: fuel?.nombre ?? null,
      precioAplicado,
      litros,
      isDuplicateExisting: false,
      issues: [],
      selected: true,
    });
  }

  return {
    rows: revalidateSubmayorCsvRows(parsedRows, catalogs, existingMovements, false),
    error: null,
  };
}

function hashToken(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Convierte las filas seleccionadas y válidas en documentos FuelMovementRecord
 * ordenando las operaciones del mismo día por tarjeta (Carga primero y luego
 * Consumos según Saldo Inicial descendente) para preservar la cadena de saldos.
 */
export function buildFuelMovementRecordsFromCsvRows(
  rows: SubmayorCsvRow[],
  sourceFileName: string
): FuelMovementRecord[] {
  const validSelected = rows.filter(
    (r) =>
      r.selected &&
      !r.isDuplicateExisting &&
      r.tarjetaId &&
      r.combustibleId &&
      !r.issues.some((i) => i.severity === 'error')
  );

  // Agrupar por tarjeta+fecha para asignar timestamps determinísticos y ordenados
  const grouped = new Map<string, SubmayorCsvRow[]>();
  for (const r of validSelected) {
    const k = `${r.tarjetaId}|${r.fecha}`;
    const list = grouped.get(k) ?? [];
    list.push(r);
    grouped.set(k, list);
  }

  const ordered: Array<{ row: SubmayorCsvRow; seqInDay: number }> = [];
  for (const [, list] of grouped.entries()) {
    list.sort((a, b) => {
      if (a.tipoOperacion !== b.tipoOperacion) {
        return a.tipoOperacion === 'Carga' ? -1 : 1;
      }
      if (a.saldoInicialCsv !== null && b.saldoInicialCsv !== null && a.saldoInicialCsv !== b.saldoInicialCsv) {
        return b.saldoInicialCsv - a.saldoInicialCsv;
      }
      return a.csvLine - b.csvLine;
    });
    list.forEach((row, seqInDay) => ordered.push({ row, seqInDay }));
  }

  ordered.sort((a, b) => {
    const d = a.row.fecha.localeCompare(b.row.fecha);
    if (d !== 0) return d;
    const t = (a.row.tarjetaNumero ?? '').localeCompare(b.row.tarjetaNumero ?? '');
    if (t !== 0) return t;
    return a.seqInDay - b.seqInDay;
  });

  const safeFile = sourceFileName.slice(0, 60);
  return ordered.map(({ row, seqInDay }) => {
    const seconds = String(Math.min(59, seqInDay)).padStart(2, '0');
    const createdAt = `${row.fecha}T12:00:${seconds}.000Z`;
    const idSeed = [
      row.tarjetaId,
      row.fecha,
      row.tipoOperacion,
      row.numeroComprobante.trim().toLowerCase(),
      row.importeCup.toFixed(2),
      row.csvLine,
    ].join('|');
    const docId = `imp-${row.fecha.replace(/-/g, '')}-${hashToken(idSeed)}-${row.csvLine}`;

    const obsParts = [`Importado desde ${safeFile} (fila ${row.csvLine})`];
    if (row.responsableRaw.trim() && !row.choferId) {
      obsParts.push(`Resp. CSV: ${row.responsableRaw.trim()}`);
    }
    if (row.saldoFinalCsv !== null) {
      obsParts.push(`Saldo CSV: ${row.saldoFinalCsv.toFixed(2)} CUP`);
    }

    return {
      id: docId,
      fecha: row.fecha,
      createdAt,
      tarjetaId: row.tarjetaId as string,
      vehiculoId: row.vehiculoId,
      choferId: row.choferId,
      combustibleId: row.combustibleId as string,
      numeroComprobante: row.numeroComprobante.trim(),
      tipoOperacion: row.tipoOperacion,
      litros: row.litros,
      precioAplicado: row.precioAplicado,
      importeCup: row.importeCup,
      observaciones: obsParts.join(' · ').slice(0, 500),
    };
  });
}
