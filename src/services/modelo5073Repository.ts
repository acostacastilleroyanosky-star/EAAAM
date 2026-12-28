import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  clampStr,
  db,
  handleFirestoreError,
  sanitizeDocId,
} from './firebaseClient';
import {
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS,
  MODELO_5073_MONTH_KEYS,
  MODELO_5073_SALDOS_ANTERIORES_FIELDS,
  type Modelo5073AcumuladoFila,
  type Modelo5073MonthKey,
  type Modelo5073SaldoAnteriorKey,
} from '../modules/combustible/components/modelo5073Config';

export type Modelo5073TipoCentro = 'consumidor' | 'servicentro';

export interface Modelo5073ConfigVersionRecord {
  id: string;
  /** Fecha desde la cual rigen estos valores (YYYY-MM-DD, no retroactivo). */
  vigenteDesde: string;
  centroInformante: string;
  codigoCentroInformante: string;
  tipoCentro: Modelo5073TipoCentro;
  directorAreaEnergetica: string;
  directorEconomico: string;
  directorGeneral: string;
  updatedAt: string;
  updatedBy: string;
}

export interface Modelo5073EntregaRecord {
  /** Clave del período en formato YYYY-MM */
  id: string;
  year: number;
  month: number;
  /** Fecha de entrega en formato YYYY-MM-DD (o '' si aún no se define) */
  fechaEntrega: string;
  /** Saldo Final manual del mes anterior para Gasolina Regular (fila 041, Col. 11), en Miles L */
  saldoAnteriorGasolinaMilesL?: number | null;
  /** Saldo Final manual del mes anterior para Diésel Regular (fila 140, Col. 11), en Miles L */
  saldoAnteriorDieselMilesL?: number | null;
  /** Saldo Final manual del mes anterior para Gasolina Especial (fila 042, Col. 11), en Miles L */
  saldoAnterior042Col11?: number | null;
  /** Inventario Final manual del mes anterior para Combustible Diesel Regular (fila 140, Col. 6), en Miles L */
  saldoAnterior140Col6?: number | null;
  /** Inventario Final manual del mes anterior para Aceite lubricante motor (fila 220, Col. 6), en Miles L */
  saldoAnterior220Col6?: number | null;
  /** Inventario Final manual del mes anterior para Diesel Total utilizado (fila 970, Col. 6), en Miles L */
  saldoAnterior970Col6?: number | null;
  /** Indica si el período está cerrado con candado (solo reversible por administrador) */
  cerrado?: boolean;
  /** Timestamp ISO del último cierre del período */
  cerradoEn?: string;
  /** Nombre o correo de quien cerró el período */
  cerradoPor?: string;
  updatedAt: string;
  updatedBy: string;
}

export type Modelo5073MonthValues = Record<Modelo5073MonthKey, number | null>;

export interface Modelo5073AcumuladoAnteriorRecord extends Modelo5073MonthValues {
  /** Clave del registro en formato YYYY-FFF (ej: 2025-041) */
  id: string;
  year: number;
  fila: Modelo5073AcumuladoFila;
  updatedAt: string;
  updatedBy: string;
}

const COL_CONFIG = 'modelo_5073_config_versiones';
const COL_ENTREGAS = 'modelo_5073_entregas';
const COL_ACUMULADO_ANTERIOR = 'modelo_5073_acumulado_anterior';

const ALLOWED_ACUM_FILAS = new Set<string>(
  MODELO_5073_ACUMULADO_ANTERIOR_FILAS.map((f) => f.fila)
);

export function buildAcumuladoAnteriorKey(year: number | string, fila: string): string {
  const y = String(year).padStart(4, '0');
  return `${y}-${fila}`;
}

export function buildPeriodKey(year: number | string, month: number | string): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  return `${y}-${m}`;
}

export function getLastDayOfMonthIso(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month, 0));
  return d.toISOString().slice(0, 10);
}

/**
 * Resuelve la configuración vigente para un período determinado sin efecto retroactivo:
 * - Si el período tiene fecha de entrega, evalúa en esa fecha exacta.
 * - De lo contrario, evalúa al último día del mes seleccionado.
 * - Selecciona la versión más reciente cuya fecha `vigenteDesde <= fechaReferencia`.
 */
export function resolveModelo5073ConfigForPeriod(
  versions: readonly Modelo5073ConfigVersionRecord[],
  year: number,
  month: number,
  fechaEntrega?: string
): Modelo5073ConfigVersionRecord | null {
  if (versions.length === 0) return null;
  const referenceDate =
    fechaEntrega && /^\d{4}-\d{2}-\d{2}$/.test(fechaEntrega)
      ? fechaEntrega
      : getLastDayOfMonthIso(year, month);

  const eligible = versions
    .filter((v) => v.vigenteDesde <= referenceDate)
    .sort((a, b) => {
      const byDate = b.vigenteDesde.localeCompare(a.vigenteDesde);
      if (byDate !== 0) return byDate;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  return eligible[0] ?? null;
}

export function subscribeModelo5073ConfigVersions(
  onUpdate: (versions: Modelo5073ConfigVersionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_CONFIG), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: Modelo5073ConfigVersionRecord[] = snap.docs
        .map((d) => {
          const r = d.data();
          const tipoRaw = String(r.tipoCentro ?? 'consumidor');
          return {
            id: String(r.id ?? d.id),
            vigenteDesde: String(r.vigenteDesde ?? ''),
            centroInformante: String(r.centroInformante ?? ''),
            codigoCentroInformante: String(r.codigoCentroInformante ?? ''),
            tipoCentro: (tipoRaw === 'servicentro'
              ? 'servicentro'
              : 'consumidor') as Modelo5073TipoCentro,
            directorAreaEnergetica: String(r.directorAreaEnergetica ?? ''),
            directorEconomico: String(r.directorEconomico ?? ''),
            directorGeneral: String(r.directorGeneral ?? ''),
            updatedAt: String(r.updatedAt ?? ''),
            updatedBy: String(r.updatedBy ?? ''),
          };
        })
        .sort((a, b) => {
          const byDate = b.vigenteDesde.localeCompare(a.vigenteDesde);
          if (byDate !== 0) return byDate;
          return b.updatedAt.localeCompare(a.updatedAt);
        });
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Error escuchando modelo_5073_config_versiones:', error);
    }
  );
}

export function subscribeModelo5073Entregas(
  onUpdate: (entregas: Modelo5073EntregaRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const parseOptSaldo = (value: unknown): number | null => {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000000) {
      return value;
    }
    return null;
  };
  const q = query(collection(db, COL_ENTREGAS), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list: Modelo5073EntregaRecord[] = snap.docs
        .map((d) => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            year: Number(r.year ?? 0),
            month: Number(r.month ?? 0),
            fechaEntrega: String(r.fechaEntrega ?? ''),
            saldoAnteriorGasolinaMilesL: parseOptSaldo(r.saldoAnteriorGasolinaMilesL),
            saldoAnteriorDieselMilesL: parseOptSaldo(r.saldoAnteriorDieselMilesL),
            saldoAnterior042Col11: parseOptSaldo(r.saldoAnterior042Col11),
            saldoAnterior140Col6: parseOptSaldo(r.saldoAnterior140Col6),
            saldoAnterior220Col6: parseOptSaldo(r.saldoAnterior220Col6),
            saldoAnterior970Col6: parseOptSaldo(r.saldoAnterior970Col6),
            cerrado: r.cerrado === true,
            cerradoEn: String(r.cerradoEn ?? ''),
            cerradoPor: String(r.cerradoPor ?? ''),
            updatedAt: String(r.updatedAt ?? ''),
            updatedBy: String(r.updatedBy ?? ''),
          };
        })
        .sort((a, b) => b.id.localeCompare(a.id));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Error escuchando modelo_5073_entregas:', error);
    }
  );
}

export function subscribeModelo5073AcumuladoAnterior(
  onUpdate: (records: Modelo5073AcumuladoAnteriorRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const parseOptVal = (value: unknown): number | null => {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100000000) {
      return value;
    }
    return null;
  };
  const q = query(collection(db, COL_ACUMULADO_ANTERIOR), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list: Modelo5073AcumuladoAnteriorRecord[] = snap.docs
        .map((d) => {
          const r = d.data();
          const rawFila = String(r.fila ?? '');
          if (!ALLOWED_ACUM_FILAS.has(rawFila)) return null;
          const rec: Modelo5073AcumuladoAnteriorRecord = {
            id: String(r.id ?? d.id),
            year: Number(r.year ?? 0),
            fila: rawFila as Modelo5073AcumuladoFila,
            m01: parseOptVal(r.m01),
            m02: parseOptVal(r.m02),
            m03: parseOptVal(r.m03),
            m04: parseOptVal(r.m04),
            m05: parseOptVal(r.m05),
            m06: parseOptVal(r.m06),
            m07: parseOptVal(r.m07),
            m08: parseOptVal(r.m08),
            m09: parseOptVal(r.m09),
            m10: parseOptVal(r.m10),
            m11: parseOptVal(r.m11),
            m12: parseOptVal(r.m12),
            updatedAt: String(r.updatedAt ?? ''),
            updatedBy: String(r.updatedBy ?? ''),
          };
          return rec;
        })
        .filter((x): x is Modelo5073AcumuladoAnteriorRecord => x !== null)
        .sort((a, b) => a.id.localeCompare(b.id));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Error escuchando modelo_5073_acumulado_anterior:', error);
    }
  );
}

export async function saveModelo5073ConfigVersionDb(
  input: Omit<Modelo5073ConfigVersionRecord, 'id' | 'updatedAt'> & { id?: string }
): Promise<Modelo5073ConfigVersionRecord> {
  const safeDate = clampStr(input.vigenteDesde, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDate)) {
    throw new Error('La fecha de vigencia debe tener el formato AAAA-MM-DD.');
  }
  const docId = input.id ? sanitizeDocId(input.id) : sanitizeDocId(`vig-${safeDate}`);
  const payload: Modelo5073ConfigVersionRecord = {
    id: docId,
    vigenteDesde: safeDate,
    centroInformante: clampStr(input.centroInformante, 160),
    codigoCentroInformante: clampStr(input.codigoCentroInformante, 64),
    tipoCentro: input.tipoCentro === 'servicentro' ? 'servicentro' : 'consumidor',
    directorAreaEnergetica: clampStr(input.directorAreaEnergetica, 160),
    directorEconomico: clampStr(input.directorEconomico, 160),
    directorGeneral: clampStr(input.directorGeneral, 160),
    updatedAt: new Date().toISOString(),
    updatedBy: clampStr(input.updatedBy || 'Usuario EAAAM', 150),
  };

  try {
    await setDoc(doc(db, COL_CONFIG, docId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_CONFIG}/${docId}`);
  }
}

export async function deleteModelo5073ConfigVersionDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL_CONFIG, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL_CONFIG}/${docId}`);
  }
}

function normalizeOptSaldo(value: number | null | undefined, label: string): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isFinite(value) || value < 0 || value > 100000000) {
    throw new Error(`El valor de ${label} debe ser un número válido mayor o igual a 0.`);
  }
  return Math.round(value * 100) / 100;
}

export async function saveModelo5073EntregaDb(input: {
  year: number;
  month: number;
  fechaEntrega?: string;
  saldoAnteriorGasolinaMilesL?: number | null;
  saldoAnteriorDieselMilesL?: number | null;
  saldoAnterior042Col11?: number | null;
  saldoAnterior140Col6?: number | null;
  saldoAnterior220Col6?: number | null;
  saldoAnterior970Col6?: number | null;
  existingRecord?: Modelo5073EntregaRecord | null;
  updatedBy: string;
}): Promise<Modelo5073EntregaRecord> {
  const year = Math.min(2100, Math.max(2000, Math.trunc(input.year)));
  const month = Math.min(12, Math.max(1, Math.trunc(input.month)));
  const docId = buildPeriodKey(year, month);
  const rawDate = input.fechaEntrega !== undefined ? input.fechaEntrega : (input.existingRecord?.fechaEntrega ?? '');
  const cleanDate = clampStr(rawDate.trim(), 10);
  if (cleanDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('La fecha de entrega debe tener el formato AAAA-MM-DD.');
  }
  const pickSaldo = (
    incoming: number | null | undefined,
    existing: number | null | undefined,
    label: string
  ): number | null =>
    incoming !== undefined ? normalizeOptSaldo(incoming, label) : (existing ?? null);

  const payload: Modelo5073EntregaRecord = {
    id: docId,
    year,
    month,
    fechaEntrega: cleanDate,
    saldoAnteriorGasolinaMilesL: pickSaldo(
      input.saldoAnteriorGasolinaMilesL,
      input.existingRecord?.saldoAnteriorGasolinaMilesL,
      'fila 041 (Col. 11)'
    ),
    saldoAnteriorDieselMilesL: pickSaldo(
      input.saldoAnteriorDieselMilesL,
      input.existingRecord?.saldoAnteriorDieselMilesL,
      'fila 140 (Col. 11)'
    ),
    saldoAnterior042Col11: pickSaldo(
      input.saldoAnterior042Col11,
      input.existingRecord?.saldoAnterior042Col11,
      'fila 042 (Col. 11)'
    ),
    saldoAnterior140Col6: pickSaldo(
      input.saldoAnterior140Col6,
      input.existingRecord?.saldoAnterior140Col6,
      'fila 140 (Col. 6)'
    ),
    saldoAnterior220Col6: pickSaldo(
      input.saldoAnterior220Col6,
      input.existingRecord?.saldoAnterior220Col6,
      'fila 220 (Col. 6)'
    ),
    saldoAnterior970Col6: pickSaldo(
      input.saldoAnterior970Col6,
      input.existingRecord?.saldoAnterior970Col6,
      'fila 970 (Col. 6)'
    ),
    cerrado: input.existingRecord?.cerrado === true,
    cerradoEn: clampStr(input.existingRecord?.cerradoEn ?? '', 64),
    cerradoPor: clampStr(input.existingRecord?.cerradoPor ?? '', 150),
    updatedAt: new Date().toISOString(),
    updatedBy: clampStr(input.updatedBy || 'Usuario EAAAM', 150),
  };

  try {
    await setDoc(doc(db, COL_ENTREGAS, docId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_ENTREGAS}/${docId}`);
  }
}

function getNextMonthYear(year: number, month: number): { year: number; month: number } {
  if (month >= 12) return { year: year + 1, month: 1 };
  return { year, month: month + 1 };
}

export async function closeModelo5073MonthBatchDb(input: {
  year: number;
  month: number;
  existingEntrega?: Modelo5073EntregaRecord | null;
  nextExistingEntrega?: Modelo5073EntregaRecord | null;
  col14Values: Partial<Record<Modelo5073AcumuladoFila, number>>;
  existingAcumuladoRecords: readonly Modelo5073AcumuladoAnteriorRecord[];
  saldosCierre: Partial<Record<Modelo5073SaldoAnteriorKey, number>>;
  closedBy: string;
}): Promise<{ savedAcumRows: number; savedSaldosCount: number }> {
  const year = Math.min(2100, Math.max(2000, Math.trunc(input.year)));
  const month = Math.min(12, Math.max(1, Math.trunc(input.month)));
  const monthKey = `m${String(month).padStart(2, '0')}` as Modelo5073MonthKey;
  const currentDocId = buildPeriodKey(year, month);
  const nextPeriod = getNextMonthYear(year, month);
  const nextDocId = buildPeriodKey(nextPeriod.year, nextPeriod.month);

  const nowIso = new Date().toISOString();
  const safeUser = clampStr(input.closedBy || 'Usuario EAAAM', 150);
  const batch = writeBatch(db);

  // 1. Bloquear el mes actual (manteniendo fecha de entrega y saldos previos)
  const lockedPayload: Modelo5073EntregaRecord = {
    id: currentDocId,
    year,
    month,
    fechaEntrega: clampStr(input.existingEntrega?.fechaEntrega ?? '', 10),
    saldoAnteriorGasolinaMilesL: input.existingEntrega?.saldoAnteriorGasolinaMilesL ?? null,
    saldoAnteriorDieselMilesL: input.existingEntrega?.saldoAnteriorDieselMilesL ?? null,
    saldoAnterior042Col11: input.existingEntrega?.saldoAnterior042Col11 ?? null,
    saldoAnterior140Col6: input.existingEntrega?.saldoAnterior140Col6 ?? null,
    saldoAnterior220Col6: input.existingEntrega?.saldoAnterior220Col6 ?? null,
    saldoAnterior970Col6: input.existingEntrega?.saldoAnterior970Col6 ?? null,
    cerrado: true,
    cerradoEn: nowIso,
    cerradoPor: safeUser,
    updatedAt: nowIso,
    updatedBy: safeUser,
  };
  batch.set(doc(db, COL_ENTREGAS, currentDocId), lockedPayload);

  // 2. Guardar saldos de cierre como base inicial del mes siguiente (solo campos numéricos presentes)
  let savedSaldosCount = 0;
  const mergedSaldos: Record<Modelo5073SaldoAnteriorKey, number | null> = {
    saldoAnteriorGasolinaMilesL: input.nextExistingEntrega?.saldoAnteriorGasolinaMilesL ?? null,
    saldoAnteriorDieselMilesL: input.nextExistingEntrega?.saldoAnteriorDieselMilesL ?? null,
    saldoAnterior042Col11: input.nextExistingEntrega?.saldoAnterior042Col11 ?? null,
    saldoAnterior140Col6: input.nextExistingEntrega?.saldoAnterior140Col6 ?? null,
    saldoAnterior220Col6: input.nextExistingEntrega?.saldoAnterior220Col6 ?? null,
    saldoAnterior970Col6: input.nextExistingEntrega?.saldoAnterior970Col6 ?? null,
  };
  for (const field of MODELO_5073_SALDOS_ANTERIORES_FIELDS) {
    const incomingVal = input.saldosCierre[field.key];
    if (typeof incomingVal === 'number') {
      mergedSaldos[field.key] = normalizeOptSaldo(
        incomingVal,
        `fila ${field.fila} (Col. ${field.columna})`
      );
      savedSaldosCount += 1;
    }
  }

  if (savedSaldosCount > 0) {
    const nextPayload: Modelo5073EntregaRecord = {
      id: nextDocId,
      year: nextPeriod.year,
      month: nextPeriod.month,
      fechaEntrega: clampStr(input.nextExistingEntrega?.fechaEntrega ?? '', 10),
      ...mergedSaldos,
      cerrado: input.nextExistingEntrega?.cerrado === true,
      cerradoEn: clampStr(input.nextExistingEntrega?.cerradoEn ?? '', 64),
      cerradoPor: clampStr(input.nextExistingEntrega?.cerradoPor ?? '', 150),
      updatedAt: nowIso,
      updatedBy: safeUser,
    };
    batch.set(doc(db, COL_ENTREGAS, nextDocId), nextPayload);
  }

  // 3. Guardar valores de Columna 14 en Acumulado por mes (preservando los otros 11 meses)
  const acumByKey = new Map(input.existingAcumuladoRecords.map((r) => [r.id, r]));
  let savedAcumRows = 0;

  for (const rowMeta of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
    const incomingVal = input.col14Values[rowMeta.fila];
    if (typeof incomingVal !== 'number') continue;
    const normalizedVal = normalizeOptSaldo(
      incomingVal,
      `fila ${rowMeta.fila} (${monthKey})`
    );
    const docId = sanitizeDocId(buildAcumuladoAnteriorKey(year, rowMeta.fila));
    const existing = acumByKey.get(docId);
    const mergedMonths = {} as Modelo5073MonthValues;
    for (const mk of MODELO_5073_MONTH_KEYS) {
      mergedMonths[mk] = existing?.[mk] ?? null;
    }
    mergedMonths[monthKey] = normalizedVal;

    const acumPayload: Modelo5073AcumuladoAnteriorRecord = {
      id: docId,
      year,
      fila: rowMeta.fila,
      ...mergedMonths,
      updatedAt: nowIso,
      updatedBy: safeUser,
    };
    batch.set(doc(db, COL_ACUMULADO_ANTERIOR, docId), acumPayload);
    savedAcumRows += 1;
  }

  try {
    await batch.commit();
    return { savedAcumRows, savedSaldosCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_ENTREGAS}/${currentDocId}`);
  }
}

export async function reopenModelo5073MonthDb(input: {
  year: number;
  month: number;
  existingEntrega?: Modelo5073EntregaRecord | null;
  updatedBy: string;
}): Promise<Modelo5073EntregaRecord> {
  const year = Math.min(2100, Math.max(2000, Math.trunc(input.year)));
  const month = Math.min(12, Math.max(1, Math.trunc(input.month)));
  const docId = buildPeriodKey(year, month);
  const nowIso = new Date().toISOString();
  const safeUser = clampStr(input.updatedBy || 'Usuario EAAAM', 150);

  const payload: Modelo5073EntregaRecord = {
    id: docId,
    year,
    month,
    fechaEntrega: clampStr(input.existingEntrega?.fechaEntrega ?? '', 10),
    saldoAnteriorGasolinaMilesL: input.existingEntrega?.saldoAnteriorGasolinaMilesL ?? null,
    saldoAnteriorDieselMilesL: input.existingEntrega?.saldoAnteriorDieselMilesL ?? null,
    saldoAnterior042Col11: input.existingEntrega?.saldoAnterior042Col11 ?? null,
    saldoAnterior140Col6: input.existingEntrega?.saldoAnterior140Col6 ?? null,
    saldoAnterior220Col6: input.existingEntrega?.saldoAnterior220Col6 ?? null,
    saldoAnterior970Col6: input.existingEntrega?.saldoAnterior970Col6 ?? null,
    cerrado: false,
    cerradoEn: '',
    cerradoPor: '',
    updatedAt: nowIso,
    updatedBy: safeUser,
  };

  try {
    await setDoc(doc(db, COL_ENTREGAS, docId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL_ENTREGAS}/${docId}`);
  }
}

export async function saveModelo5073AcumuladoAnteriorBatchDb(
  entries: {
    year: number;
    fila: Modelo5073AcumuladoFila;
    values: Modelo5073MonthValues;
  }[],
  updatedBy: string
): Promise<void> {
  if (entries.length === 0) return;
  const nowIso = new Date().toISOString();
  const safeUser = clampStr(updatedBy || 'Usuario EAAAM', 150);
  const batch = writeBatch(db);

  for (const entry of entries) {
    const year = Math.min(2100, Math.max(2000, Math.trunc(entry.year)));
    if (!ALLOWED_ACUM_FILAS.has(entry.fila)) {
      throw new Error(`Fila no permitida para acumulado anterior: ${entry.fila}`);
    }
    const docId = sanitizeDocId(buildAcumuladoAnteriorKey(year, entry.fila));
    const normalizedMonths = {} as Modelo5073MonthValues;
    for (const mk of MODELO_5073_MONTH_KEYS) {
      normalizedMonths[mk] = normalizeOptSaldo(entry.values[mk], `fila ${entry.fila} (${mk})`);
    }
    const payload: Modelo5073AcumuladoAnteriorRecord = {
      id: docId,
      year,
      fila: entry.fila,
      ...normalizedMonths,
      updatedAt: nowIso,
      updatedBy: safeUser,
    };
    batch.set(doc(db, COL_ACUMULADO_ANTERIOR, docId), payload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_ACUMULADO_ANTERIOR);
  }
}

export async function moveOrCopyModelo5073AcumuladoMonthDb(input: {
  fromYear: number;
  fromMonthKey: Modelo5073MonthKey;
  toYear: number;
  toMonthKey: Modelo5073MonthKey;
  deleteSource: boolean;
  records: readonly Modelo5073AcumuladoAnteriorRecord[];
  updatedBy: string;
}): Promise<number> {
  const fromYear = Math.min(2100, Math.max(2000, Math.trunc(input.fromYear)));
  const toYear = Math.min(2100, Math.max(2000, Math.trunc(input.toYear)));
  if (fromYear === toYear && input.fromMonthKey === input.toMonthKey) {
    throw new Error('El mes de origen y destino deben ser diferentes.');
  }

  const byKey = new Map(input.records.map((r) => [r.id, r]));
  const nowIso = new Date().toISOString();
  const safeUser = clampStr(input.updatedBy || 'Usuario EAAAM', 150);
  const batch = writeBatch(db);
  let movedCount = 0;

  for (const rowMeta of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
    const srcId = sanitizeDocId(buildAcumuladoAnteriorKey(fromYear, rowMeta.fila));
    const srcRec = byKey.get(srcId);
    const val = srcRec?.[input.fromMonthKey] ?? null;
    if (srcRec === undefined || val === null) continue;

    movedCount += 1;

    const dstId = sanitizeDocId(buildAcumuladoAnteriorKey(toYear, rowMeta.fila));
    const dstExisting = byKey.get(dstId);
    const dstMonths = {} as Modelo5073MonthValues;
    for (const mk of MODELO_5073_MONTH_KEYS) {
      dstMonths[mk] = dstExisting?.[mk] ?? null;
    }
    dstMonths[input.toMonthKey] = normalizeOptSaldo(val, `fila ${rowMeta.fila} (${input.toMonthKey})`);

    const dstPayload: Modelo5073AcumuladoAnteriorRecord = {
      id: dstId,
      year: toYear,
      fila: rowMeta.fila,
      ...dstMonths,
      updatedAt: nowIso,
      updatedBy: safeUser,
    };
    batch.set(doc(db, COL_ACUMULADO_ANTERIOR, dstId), dstPayload);

    if (input.deleteSource) {
      const updatedSrcMonths = {} as Modelo5073MonthValues;
      let anyRemaining = false;
      for (const mk of MODELO_5073_MONTH_KEYS) {
        const nextVal = mk === input.fromMonthKey ? null : (srcRec[mk] ?? null);
        updatedSrcMonths[mk] = nextVal;
        if (nextVal !== null) anyRemaining = true;
      }

      if (!anyRemaining) {
        batch.delete(doc(db, COL_ACUMULADO_ANTERIOR, srcId));
      } else {
        const srcPayload: Modelo5073AcumuladoAnteriorRecord = {
          id: srcId,
          year: fromYear,
          fila: rowMeta.fila,
          ...updatedSrcMonths,
          updatedAt: nowIso,
          updatedBy: safeUser,
        };
        batch.set(doc(db, COL_ACUMULADO_ANTERIOR, srcId), srcPayload);
      }
    }
  }

  if (movedCount === 0) return 0;

  try {
    await batch.commit();
    return movedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_ACUMULADO_ANTERIOR);
  }
}

