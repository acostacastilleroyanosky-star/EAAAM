import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  LubricanteCategoria,
  LubricanteConciliacionRecord,
  LubricanteFirmante,
  LubricanteMovimientoRecord,
  LubricanteMovimientoTipo,
  LubricanteSaldoInicialRecord,
} from '../types/lubricantes';
import {
  DEFAULT_LUBRICANTE_FIRMANTES,
  LUBRICANTE_CATEGORIAS,
} from '../types/lubricantes';
import { buildAccountingPeriodId } from '../types/periodos';
import {
  OperationType,
  clampStr,
  db,
  handleFirestoreError,
  nonNegativeNum,
  sanitizeDocId,
} from './firebaseClient';
import {
  assertPeriodOpenInTransaction,
  assertPeriodsOpenBatchDb,
  isLockedPeriodError,
} from './periodosRepository';

const COL_SALDOS = 'lubricantes_saldos_iniciales';
const COL_MOVIMIENTOS = 'lubricantes_movimientos';
const COL_CONCILIACIONES = 'lubricantes_conciliaciones';

const VALID_CATEGORIAS = new Set<string>(LUBRICANTE_CATEGORIAS);

function normalizeCategoria(raw: unknown): LubricanteCategoria {
  const str = String(raw ?? '').trim().toUpperCase();
  return VALID_CATEGORIAS.has(str) ? (str as LubricanteCategoria) : 'ACEITE MOTOR';
}

function normalizeTipo(raw: unknown): LubricanteMovimientoTipo {
  return String(raw ?? '') === 'Entrada' ? 'Entrada' : 'Salida';
}

function normalizeFirmantes(raw: unknown): LubricanteFirmante[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_LUBRICANTE_FIRMANTES.map((f) => ({ ...f }));
  }
  return raw.slice(0, 6).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      cargo: clampStr(String(obj.cargo ?? ''), 120),
      nombre: clampStr(String(obj.nombre ?? ''), 150),
    };
  });
}

function clampBounded(value: number): number {
  const n = nonNegativeNum(value);
  return Math.min(n, 100_000_000);
}

export function buildLubricantePeriodKey(year: number | string, month: number | string): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function buildLubricanteLineKey(codigo: string, ubicacion: string): string {
  return `${codigo.trim().toUpperCase()}__${ubicacion.trim().toUpperCase()}`;
}

function mapSaldoDoc(id: string, r: Record<string, unknown>): LubricanteSaldoInicialRecord {
  return {
    id: String(r.id ?? id),
    year: Number(r.year ?? new Date().getFullYear()),
    month: Number(r.month ?? 1),
    codigo: String(r.codigo ?? ''),
    descripcion: String(r.descripcion ?? ''),
    categoria: normalizeCategoria(r.categoria),
    um: String(r.um ?? 'L'),
    ubicacion: String(r.ubicacion ?? ''),
    cantidad: Number(r.cantidad ?? 0),
    precio: Number(r.precio ?? 0),
    importe: Number(r.importe ?? 0),
    cuentaContable: String(r.cuentaContable ?? ''),
    observaciones: String(r.observaciones ?? ''),
    updatedAt: String(r.updatedAt ?? ''),
    updatedBy: String(r.updatedBy ?? ''),
  };
}

function mapMovimientoDoc(id: string, r: Record<string, unknown>): LubricanteMovimientoRecord {
  return {
    id: String(r.id ?? id),
    year: Number(r.year ?? new Date().getFullYear()),
    month: Number(r.month ?? 1),
    tipo: normalizeTipo(r.tipo),
    fecha: String(r.fecha ?? ''),
    documento: String(r.documento ?? ''),
    codigo: String(r.codigo ?? ''),
    descripcion: String(r.descripcion ?? ''),
    categoria: normalizeCategoria(r.categoria),
    um: String(r.um ?? 'L'),
    ubicacion: String(r.ubicacion ?? ''),
    cantidad: Number(r.cantidad ?? 0),
    precio: Number(r.precio ?? 0),
    importe: Number(r.importe ?? 0),
    cuentaContable: String(r.cuentaContable ?? ''),
    contraparte: String(r.contraparte ?? ''),
    observaciones: String(r.observaciones ?? ''),
    createdAt: String(r.createdAt ?? ''),
    ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
    updatedAt: String(r.updatedAt ?? ''),
    updatedBy: String(r.updatedBy ?? ''),
  };
}

function mapConciliacionDoc(id: string, r: Record<string, unknown>): LubricanteConciliacionRecord {
  return {
    id: String(r.id ?? id),
    year: Number(r.year ?? new Date().getFullYear()),
    month: Number(r.month ?? 1),
    observaciones: String(r.observaciones ?? ''),
    firmantes: normalizeFirmantes(r.firmantes),
    updatedAt: String(r.updatedAt ?? ''),
    updatedBy: String(r.updatedBy ?? ''),
  };
}

export function subscribeLubricantesSaldosDb(
  onData: (rows: LubricanteSaldoInicialRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_SALDOS), limit(2000));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapSaldoDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error(`Error escuchando ${COL_SALDOS}:`, error);
    }
  );
}

export function subscribeLubricantesMovimientosDb(
  onData: (rows: LubricanteMovimientoRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_MOVIMIENTOS), limit(3000));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapMovimientoDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const d = a.fecha.localeCompare(b.fecha);
          return d !== 0 ? d : a.createdAt.localeCompare(b.createdAt);
        });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error(`Error escuchando ${COL_MOVIMIENTOS}:`, error);
    }
  );
}

export function subscribeLubricantesConciliacionesDb(
  onData: (rows: LubricanteConciliacionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_CONCILIACIONES), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapConciliacionDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error(`Error escuchando ${COL_CONCILIACIONES}:`, error);
    }
  );
}

function buildSaldoPayload(record: LubricanteSaldoInicialRecord): LubricanteSaldoInicialRecord {
  const cantidad = clampBounded(record.cantidad);
  const precio = clampBounded(record.precio);
  const importe = clampBounded(
    Number.isFinite(record.importe) ? record.importe : Math.round(cantidad * precio * 100) / 100
  );
  return {
    id: sanitizeDocId(record.id),
    year: Math.min(2100, Math.max(2000, Math.round(record.year))),
    month: Math.min(12, Math.max(1, Math.round(record.month))),
    codigo: clampStr(record.codigo.trim(), 40),
    descripcion: clampStr(record.descripcion.trim(), 180),
    categoria: normalizeCategoria(record.categoria),
    um: clampStr(record.um.trim() || 'L', 20),
    ubicacion: clampStr(record.ubicacion.trim(), 120),
    cantidad,
    precio,
    importe,
    cuentaContable: clampStr(record.cuentaContable.trim(), 60),
    observaciones: clampStr(record.observaciones.trim(), 300),
    updatedAt: clampStr(record.updatedAt || new Date().toISOString(), 64),
    updatedBy: clampStr(record.updatedBy || 'Usuario EAAAM', 150),
  };
}

export async function upsertLubricanteSaldoInicialDb(
  record: LubricanteSaldoInicialRecord
): Promise<LubricanteSaldoInicialRecord> {
  const payload = buildSaldoPayload(record);
  const incomingPeriodId = buildAccountingPeriodId(payload.year, payload.month);
  const targetRef = doc(db, COL_SALDOS, payload.id);
  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(targetRef);
      const existingPeriodId = existingSnap.exists()
        ? buildAccountingPeriodId(
            Number(existingSnap.data()?.year ?? payload.year),
            Number(existingSnap.data()?.month ?? payload.month)
          )
        : null;
      await assertPeriodOpenInTransaction(tx, 'control_combustible', incomingPeriodId);
      if (existingPeriodId && existingPeriodId !== incomingPeriodId) {
        await assertPeriodOpenInTransaction(tx, 'control_combustible', existingPeriodId);
      }
      tx.set(targetRef, payload);
    });
    return payload;
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${COL_SALDOS}/${payload.id}`);
  }
}

export async function upsertLubricanteSaldosBatchDb(
  records: LubricanteSaldoInicialRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map(buildSaldoPayload);
  await assertPeriodsOpenBatchDb(
    'control_combustible',
    payloads.map((p) => buildAccountingPeriodId(p.year, p.month))
  );
  const CHUNK = 400;
  try {
    for (let i = 0; i < payloads.length; i += CHUNK) {
      const batch = writeBatch(db);
      payloads.slice(i, i + CHUNK).forEach((payload) => {
        batch.set(doc(db, COL_SALDOS, payload.id), payload);
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL_SALDOS);
  }
}

export async function deleteLubricanteSaldoInicialDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  const targetRef = doc(db, COL_SALDOS, docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) return;
      const existingPeriodId = buildAccountingPeriodId(
        Number(snap.data()?.year ?? new Date().getFullYear()),
        Number(snap.data()?.month ?? 1)
      );
      await assertPeriodOpenInTransaction(tx, 'control_combustible', existingPeriodId);
      tx.delete(targetRef);
    });
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, `${COL_SALDOS}/${docId}`);
  }
}

function buildMovimientoPayload(record: LubricanteMovimientoRecord): LubricanteMovimientoRecord {
  const cantidad = clampBounded(record.cantidad);
  const precio = clampBounded(record.precio);
  const importe = clampBounded(
    Number.isFinite(record.importe) ? record.importe : Math.round(cantidad * precio * 100) / 100
  );
  const fechaIso = /^\d{4}-\d{2}-\d{2}$/.test(record.fecha)
    ? record.fecha
    : `${String(record.year).padStart(4, '0')}-${String(record.month).padStart(2, '0')}-01`;

  return {
    id: sanitizeDocId(record.id),
    year: Math.min(2100, Math.max(2000, Math.round(record.year))),
    month: Math.min(12, Math.max(1, Math.round(record.month))),
    tipo: normalizeTipo(record.tipo),
    fecha: fechaIso,
    documento: clampStr(record.documento.trim(), 80),
    codigo: clampStr(record.codigo.trim(), 40),
    descripcion: clampStr(record.descripcion.trim(), 180),
    categoria: normalizeCategoria(record.categoria),
    um: clampStr(record.um.trim() || 'L', 20),
    ubicacion: clampStr(record.ubicacion.trim(), 120),
    cantidad,
    precio,
    importe,
    cuentaContable: clampStr(record.cuentaContable.trim(), 60),
    contraparte: clampStr(record.contraparte.trim(), 160),
    observaciones: clampStr(record.observaciones.trim(), 300),
    createdAt: clampStr(record.createdAt || new Date().toISOString(), 64),
    ...(record.createdBy ? { createdBy: clampStr(record.createdBy, 150) } : {}),
    updatedAt: clampStr(record.updatedAt || new Date().toISOString(), 64),
    updatedBy: clampStr(record.updatedBy || 'Usuario EAAAM', 150),
  };
}

export async function upsertLubricanteMovimientoDb(
  record: LubricanteMovimientoRecord
): Promise<LubricanteMovimientoRecord> {
  const payload = buildMovimientoPayload(record);
  const incomingPeriodId = buildAccountingPeriodId(payload.year, payload.month);
  const targetRef = doc(db, COL_MOVIMIENTOS, payload.id);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(targetRef);
      const existingPeriodId = existingSnap.exists()
        ? buildAccountingPeriodId(
            Number(existingSnap.data()?.year ?? payload.year),
            Number(existingSnap.data()?.month ?? payload.month)
          )
        : null;
      await assertPeriodOpenInTransaction(tx, 'control_combustible', incomingPeriodId);
      if (existingPeriodId && existingPeriodId !== incomingPeriodId) {
        await assertPeriodOpenInTransaction(tx, 'control_combustible', existingPeriodId);
      }
      tx.set(targetRef, payload);
    });
    return payload;
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${COL_MOVIMIENTOS}/${payload.id}`);
  }
}

export async function deleteLubricanteMovimientoDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  const targetRef = doc(db, COL_MOVIMIENTOS, docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) return;
      const existingPeriodId = buildAccountingPeriodId(
        Number(snap.data()?.year ?? new Date().getFullYear()),
        Number(snap.data()?.month ?? 1)
      );
      await assertPeriodOpenInTransaction(tx, 'control_combustible', existingPeriodId);
      tx.delete(targetRef);
    });
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, `${COL_MOVIMIENTOS}/${docId}`);
  }
}

export async function upsertLubricanteConciliacionDb(
  record: LubricanteConciliacionRecord
): Promise<LubricanteConciliacionRecord> {
  const periodId = buildLubricantePeriodKey(record.year, record.month);
  const payload: LubricanteConciliacionRecord = {
    id: periodId,
    year: Math.min(2100, Math.max(2000, Math.round(record.year))),
    month: Math.min(12, Math.max(1, Math.round(record.month))),
    observaciones: clampStr(record.observaciones.trim(), 500),
    firmantes: normalizeFirmantes(record.firmantes),
    updatedAt: clampStr(record.updatedAt || new Date().toISOString(), 64),
    updatedBy: clampStr(record.updatedBy || 'Usuario EAAAM', 150),
  };

  const targetRef = doc(db, COL_CONCILIACIONES, payload.id);
  try {
    await runTransaction(db, async (tx) => {
      await assertPeriodOpenInTransaction(tx, 'control_combustible', periodId);
      tx.set(targetRef, payload);
    });
    return payload;
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${COL_CONCILIACIONES}/${payload.id}`);
  }
}
