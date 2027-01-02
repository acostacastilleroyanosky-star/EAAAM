import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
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
import { buildLockedPeriodErrorMessage } from './periodosRepository';
import { isRecordLockingModule, type PeriodoCerradoRecord } from '../types/periodos';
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

function assertPeriodoSnapOpenForCombustible(
  periodId: string,
  snapData: Record<string, unknown> | undefined
): void {
  if (!snapData) return;
  const rec: PeriodoCerradoRecord = {
    id: periodId,
    year: Number(snapData.year ?? 2000),
    month: Number(snapData.month ?? 1),
    cerrado: snapData.cerrado === true,
    motivo: String(snapData.motivo ?? ''),
    modulosBloqueados: Array.isArray(snapData.modulosBloqueados)
      ? (snapData.modulosBloqueados as PeriodoCerradoRecord['modulosBloqueados'])
      : ['control_combustible', 'distribuciones', 'electricidad', 'grupo_electrogeno', 'operaciones'],
    cerradoPor: String(snapData.cerradoPor ?? ''),
    cerradoPorUid: String(snapData.cerradoPorUid ?? ''),
    cerradoEn: String(snapData.cerradoEn ?? ''),
    updatedAt: String(snapData.updatedAt ?? ''),
    updatedBy: String(snapData.updatedBy ?? ''),
  };
  if (isRecordLockingModule(rec, 'control_combustible')) {
    throw new Error(buildLockedPeriodErrorMessage(periodId, 'control_combustible', rec.motivo));
  }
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
  const rawDate =
    input.fechaEntrega !== undefined
      ? input.fechaEntrega
      : (input.existingRecord?.fechaEntrega ?? '');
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

  const entregaRef = doc(db, COL_ENTREGAS, docId);
  const periodoRef = doc(db, 'periodos_cerrados', docId);
  const nowIso = new Date().toISOString();
  const safeUser = clampStr(input.updatedBy || 'Usuario EAAAM', 150);

  try {
    return await runTransaction(db, async (tx) => {
      const [entregaSnap, periodoSnap] = await Promise.all([
        tx.get(entregaRef),
        tx.get(periodoRef),
      ]);
      if (periodoSnap.exists()) {
        assertPeriodoSnapOpenForCombustible(docId, periodoSnap.data() as Record<string, unknown>);
      }
      const liveExisting = entregaSnap.exists()
        ? (entregaSnap.data() as Partial<Modelo5073EntregaRecord>)
        : input.existingRecord;

      const resolvedDate =
        input.fechaEntrega !== undefined
          ? cleanDate
          : clampStr(liveExisting?.fechaEntrega ?? '', 10);

      const payload: Modelo5073EntregaRecord = {
        id: docId,
        year,
        month,
        fechaEntrega: resolvedDate,
        saldoAnteriorGasolinaMilesL: pickSaldo(
          input.saldoAnteriorGasolinaMilesL,
          liveExisting?.saldoAnteriorGasolinaMilesL,
          'fila 041 (Col. 11)'
        ),
        saldoAnteriorDieselMilesL: pickSaldo(
          input.saldoAnteriorDieselMilesL,
          liveExisting?.saldoAnteriorDieselMilesL,
          'fila 140 (Col. 11)'
        ),
        saldoAnterior042Col11: pickSaldo(
          input.saldoAnterior042Col11,
          liveExisting?.saldoAnterior042Col11,
          'fila 042 (Col. 11)'
        ),
        saldoAnterior140Col6: pickSaldo(
          input.saldoAnterior140Col6,
          liveExisting?.saldoAnterior140Col6,
          'fila 140 (Col. 6)'
        ),
        saldoAnterior220Col6: pickSaldo(
          input.saldoAnterior220Col6,
          liveExisting?.saldoAnterior220Col6,
          'fila 220 (Col. 6)'
        ),
        saldoAnterior970Col6: pickSaldo(
          input.saldoAnterior970Col6,
          liveExisting?.saldoAnterior970Col6,
          'fila 970 (Col. 6)'
        ),
        cerrado: liveExisting?.cerrado === true,
        cerradoEn: clampStr(liveExisting?.cerradoEn ?? '', 64),
        cerradoPor: clampStr(liveExisting?.cerradoPor ?? '', 150),
        updatedAt: nowIso,
        updatedBy: safeUser,
      };
      tx.set(entregaRef, payload);
      return payload;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('El período contable ')) {
      throw error;
    }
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

  const normalizedSaldosToApply: Partial<Record<Modelo5073SaldoAnteriorKey, number>> = {};
  let savedSaldosCount = 0;
  for (const field of MODELO_5073_SALDOS_ANTERIORES_FIELDS) {
    const incomingVal = input.saldosCierre[field.key];
    if (typeof incomingVal === 'number') {
      normalizedSaldosToApply[field.key] =
        normalizeOptSaldo(incomingVal, `fila ${field.fila} (Col. ${field.columna})`) ?? 0;
      savedSaldosCount += 1;
    }
  }

  const acumTargets: Array<{
    fila: Modelo5073AcumuladoFila;
    docId: string;
    normalizedVal: number | null;
    ref: ReturnType<typeof doc>;
  }> = [];
  for (const rowMeta of MODELO_5073_ACUMULADO_ANTERIOR_FILAS) {
    const incomingVal = input.col14Values[rowMeta.fila];
    if (typeof incomingVal !== 'number') continue;
    const normalizedVal = normalizeOptSaldo(incomingVal, `fila ${rowMeta.fila} (${monthKey})`);
    const docId = sanitizeDocId(buildAcumuladoAnteriorKey(year, rowMeta.fila));
    acumTargets.push({
      fila: rowMeta.fila,
      docId,
      normalizedVal,
      ref: doc(db, COL_ACUMULADO_ANTERIOR, docId),
    });
  }

  const currentEntregaRef = doc(db, COL_ENTREGAS, currentDocId);
  const currentPeriodoRef = doc(db, 'periodos_cerrados', currentDocId);
  const nextEntregaRef = doc(db, COL_ENTREGAS, nextDocId);
  const nextPeriodoRef = doc(db, 'periodos_cerrados', nextDocId);

  try {
    return await runTransaction(db, async (tx) => {
      // 1. Todas las lecturas atómicas primero (<= 14 documentos)
      const [currentEntregaSnap, currentPeriodoSnap, nextEntregaSnap, nextPeriodoSnap, ...acumSnaps] =
        await Promise.all([
          tx.get(currentEntregaRef),
          tx.get(currentPeriodoRef),
          savedSaldosCount > 0 ? tx.get(nextEntregaRef) : Promise.resolve(null),
          savedSaldosCount > 0 ? tx.get(nextPeriodoRef) : Promise.resolve(null),
          ...acumTargets.map((t) => tx.get(t.ref)),
        ]);

      if (currentPeriodoSnap.exists()) {
        assertPeriodoSnapOpenForCombustible(
          currentDocId,
          currentPeriodoSnap.data() as Record<string, unknown>
        );
      }
      if (nextPeriodoSnap && nextPeriodoSnap.exists()) {
        assertPeriodoSnapOpenForCombustible(
          nextDocId,
          nextPeriodoSnap.data() as Record<string, unknown>
        );
      }

      const liveCurrent = currentEntregaSnap.exists()
        ? (currentEntregaSnap.data() as Partial<Modelo5073EntregaRecord>)
        : input.existingEntrega;

      if (liveCurrent?.cerrado === true) {
        throw new Error(`El período ${currentDocId} en Modelo 5073-09 ya fue cerrado por otro usuario.`);
      }

      // 2. Bloquear el mes actual preservando los datos reales del servidor
      const lockedPayload: Modelo5073EntregaRecord = {
        id: currentDocId,
        year,
        month,
        fechaEntrega: clampStr(liveCurrent?.fechaEntrega ?? '', 10),
        saldoAnteriorGasolinaMilesL: liveCurrent?.saldoAnteriorGasolinaMilesL ?? null,
        saldoAnteriorDieselMilesL: liveCurrent?.saldoAnteriorDieselMilesL ?? null,
        saldoAnterior042Col11: liveCurrent?.saldoAnterior042Col11 ?? null,
        saldoAnterior140Col6: liveCurrent?.saldoAnterior140Col6 ?? null,
        saldoAnterior220Col6: liveCurrent?.saldoAnterior220Col6 ?? null,
        saldoAnterior970Col6: liveCurrent?.saldoAnterior970Col6 ?? null,
        cerrado: true,
        cerradoEn: nowIso,
        cerradoPor: safeUser,
        updatedAt: nowIso,
        updatedBy: safeUser,
      };
      tx.set(currentEntregaRef, lockedPayload);

      // 3. Guardar saldos de cierre como base inicial del mes siguiente desde estado vivo
      if (savedSaldosCount > 0) {
        const liveNext =
          nextEntregaSnap && nextEntregaSnap.exists()
            ? (nextEntregaSnap.data() as Partial<Modelo5073EntregaRecord>)
            : input.nextExistingEntrega;

        const mergedSaldos: Record<Modelo5073SaldoAnteriorKey, number | null> = {
          saldoAnteriorGasolinaMilesL:
            normalizedSaldosToApply.saldoAnteriorGasolinaMilesL ??
            liveNext?.saldoAnteriorGasolinaMilesL ??
            null,
          saldoAnteriorDieselMilesL:
            normalizedSaldosToApply.saldoAnteriorDieselMilesL ??
            liveNext?.saldoAnteriorDieselMilesL ??
            null,
          saldoAnterior042Col11:
            normalizedSaldosToApply.saldoAnterior042Col11 ??
            liveNext?.saldoAnterior042Col11 ??
            null,
          saldoAnterior140Col6:
            normalizedSaldosToApply.saldoAnterior140Col6 ??
            liveNext?.saldoAnterior140Col6 ??
            null,
          saldoAnterior220Col6:
            normalizedSaldosToApply.saldoAnterior220Col6 ??
            liveNext?.saldoAnterior220Col6 ??
            null,
          saldoAnterior970Col6:
            normalizedSaldosToApply.saldoAnterior970Col6 ??
            liveNext?.saldoAnterior970Col6 ??
            null,
        };

        const nextPayload: Modelo5073EntregaRecord = {
          id: nextDocId,
          year: nextPeriod.year,
          month: nextPeriod.month,
          fechaEntrega: clampStr(liveNext?.fechaEntrega ?? '', 10),
          ...mergedSaldos,
          cerrado: liveNext?.cerrado === true,
          cerradoEn: clampStr(liveNext?.cerradoEn ?? '', 64),
          cerradoPor: clampStr(liveNext?.cerradoPor ?? '', 150),
          updatedAt: nowIso,
          updatedBy: safeUser,
        };
        tx.set(nextEntregaRef, nextPayload);
      }

      // 4. Guardar valores de Columna 14 preservando los otros 11 meses desde Firestore
      const fallbackAcumByKey = new Map(input.existingAcumuladoRecords.map((r) => [r.id, r]));
      acumTargets.forEach((target, idx) => {
        const snap = acumSnaps[idx];
        const liveData = snap?.exists()
          ? (snap.data() as Partial<Modelo5073AcumuladoAnteriorRecord>)
          : fallbackAcumByKey.get(target.docId);

        const mergedMonths = {} as Modelo5073MonthValues;
        for (const mk of MODELO_5073_MONTH_KEYS) {
          const val = liveData?.[mk];
          mergedMonths[mk] = typeof val === 'number' && Number.isFinite(val) ? val : null;
        }
        mergedMonths[monthKey] = target.normalizedVal;

        const acumPayload: Modelo5073AcumuladoAnteriorRecord = {
          id: target.docId,
          year,
          fila: target.fila,
          ...mergedMonths,
          updatedAt: nowIso,
          updatedBy: safeUser,
        };
        tx.set(target.ref, acumPayload);
      });

      return { savedAcumRows: acumTargets.length, savedSaldosCount };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('El período ') || error.message.startsWith('El período contable '))
    ) {
      throw error;
    }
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

  const entregaRef = doc(db, COL_ENTREGAS, docId);
  const periodoRef = doc(db, 'periodos_cerrados', docId);

  try {
    return await runTransaction(db, async (tx) => {
      const [entregaSnap, periodoSnap] = await Promise.all([
        tx.get(entregaRef),
        tx.get(periodoRef),
      ]);
      if (periodoSnap.exists()) {
        assertPeriodoSnapOpenForCombustible(docId, periodoSnap.data() as Record<string, unknown>);
      }

      const live = entregaSnap.exists()
        ? (entregaSnap.data() as Partial<Modelo5073EntregaRecord>)
        : input.existingEntrega;

      const payload: Modelo5073EntregaRecord = {
        id: docId,
        year,
        month,
        fechaEntrega: clampStr(live?.fechaEntrega ?? '', 10),
        saldoAnteriorGasolinaMilesL: live?.saldoAnteriorGasolinaMilesL ?? null,
        saldoAnteriorDieselMilesL: live?.saldoAnteriorDieselMilesL ?? null,
        saldoAnterior042Col11: live?.saldoAnterior042Col11 ?? null,
        saldoAnterior140Col6: live?.saldoAnterior140Col6 ?? null,
        saldoAnterior220Col6: live?.saldoAnterior220Col6 ?? null,
        saldoAnterior970Col6: live?.saldoAnterior970Col6 ?? null,
        cerrado: false,
        cerradoEn: '',
        cerradoPor: '',
        updatedAt: nowIso,
        updatedBy: safeUser,
      };
      tx.set(entregaRef, payload);
      return payload;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('El período contable ')) {
      throw error;
    }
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

  const nowIso = new Date().toISOString();
  const safeUser = clampStr(input.updatedBy || 'Usuario EAAAM', 150);

  const pairs = MODELO_5073_ACUMULADO_ANTERIOR_FILAS.map((rowMeta) => {
    const srcId = sanitizeDocId(buildAcumuladoAnteriorKey(fromYear, rowMeta.fila));
    const dstId = sanitizeDocId(buildAcumuladoAnteriorKey(toYear, rowMeta.fila));
    return {
      fila: rowMeta.fila,
      srcId,
      dstId,
      srcRef: doc(db, COL_ACUMULADO_ANTERIOR, srcId),
      dstRef: doc(db, COL_ACUMULADO_ANTERIOR, dstId),
    };
  });

  try {
    return await runTransaction(db, async (tx) => {
      // Leer todos los documentos origen y destino antes de escribir (<= 20 docs)
      const uniqueRefMap = new Map<string, ReturnType<typeof doc>>();
      for (const p of pairs) {
        uniqueRefMap.set(p.srcId, p.srcRef);
        uniqueRefMap.set(p.dstId, p.dstRef);
      }
      const uniqueKeys = Array.from(uniqueRefMap.keys());
      const snaps = await Promise.all(uniqueKeys.map((k) => tx.get(uniqueRefMap.get(k)!)));
      const liveById = new Map<string, Partial<Modelo5073AcumuladoAnteriorRecord>>();
      uniqueKeys.forEach((k, idx) => {
        const s = snaps[idx];
        if (s?.exists()) {
          liveById.set(k, s.data() as Partial<Modelo5073AcumuladoAnteriorRecord>);
        }
      });

      let movedCount = 0;

      for (const p of pairs) {
        const srcRec = liveById.get(p.srcId);
        const val = srcRec?.[input.fromMonthKey] ?? null;
        if (!srcRec || val === null) continue;

        movedCount += 1;

        const dstExisting = liveById.get(p.dstId);
        const dstMonths = {} as Modelo5073MonthValues;
        for (const mk of MODELO_5073_MONTH_KEYS) {
          const cur = dstExisting?.[mk];
          dstMonths[mk] = typeof cur === 'number' && Number.isFinite(cur) ? cur : null;
        }
        dstMonths[input.toMonthKey] = normalizeOptSaldo(
          val,
          `fila ${p.fila} (${input.toMonthKey})`
        );

        const dstPayload: Modelo5073AcumuladoAnteriorRecord = {
          id: p.dstId,
          year: toYear,
          fila: p.fila,
          ...dstMonths,
          updatedAt: nowIso,
          updatedBy: safeUser,
        };
        // Si srcId == dstId (mismo año, distinto mes), mantener coherencia en mapa vivo
        liveById.set(p.dstId, dstPayload);

        if (input.deleteSource && p.srcId === p.dstId) {
          dstMonths[input.fromMonthKey] = null;
          dstPayload[input.fromMonthKey] = null;
        }

        tx.set(p.dstRef, dstPayload);

        if (input.deleteSource && p.srcId !== p.dstId) {
          const updatedSrcMonths = {} as Modelo5073MonthValues;
          let anyRemaining = false;
          for (const mk of MODELO_5073_MONTH_KEYS) {
            const rawSrcVal = srcRec[mk];
            const nextVal =
              mk === input.fromMonthKey
                ? null
                : typeof rawSrcVal === 'number' && Number.isFinite(rawSrcVal)
                  ? rawSrcVal
                  : null;
            updatedSrcMonths[mk] = nextVal;
            if (nextVal !== null) anyRemaining = true;
          }

          if (!anyRemaining) {
            tx.delete(p.srcRef);
          } else {
            const srcPayload: Modelo5073AcumuladoAnteriorRecord = {
              id: p.srcId,
              year: fromYear,
              fila: p.fila,
              ...updatedSrcMonths,
              updatedAt: nowIso,
              updatedBy: safeUser,
            };
            tx.set(p.srcRef, srcPayload);
          }
        }
      }

      return movedCount;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_ACUMULADO_ANTERIOR);
  }
}

