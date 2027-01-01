import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { round2 } from './combustibleEngine';
import { buildAccountingPeriodId } from '../types/periodos';
import {
  OperationType,
  clampStr,
  db,
  handleFirestoreError,
  nonNegativeNum,
  sanitizeDocId,
} from './firebaseClient';
import { assertPeriodOpenInTransaction, isLockedPeriodError } from './periodosRepository';

export interface BoletaAsignacionLinea {
  combustibleId: string;
  combustibleNombre: string;
  cantidadLitros: number;
  precioAplicado: number;
  importeCup: number;
}

export interface BoletaAsignacionRecord {
  id: string;
  fecha: string; // YYYY-MM-DD
  year: number;
  month: number; // 1..12
  numeroBoleta: string;
  lineas: BoletaAsignacionLinea[];
  totalLitros: number;
  totalImporteCup: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

const COL_BOLETAS = 'distribuciones_boletas_asignacion';

function normalizeLinea(raw: Record<string, unknown>): BoletaAsignacionLinea {
  const cantidadLitros = nonNegativeNum(Number(raw.cantidadLitros));
  const precioAplicado = nonNegativeNum(Number(raw.precioAplicado));
  const rawImporte = raw.importeCup;
  const importeCup =
    typeof rawImporte === 'number' && Number.isFinite(rawImporte) && rawImporte >= 0
      ? round2(rawImporte)
      : round2(cantidadLitros * precioAplicado);

  return {
    combustibleId: sanitizeDocId(String(raw.combustibleId ?? '')),
    combustibleNombre: clampStr(String(raw.combustibleNombre ?? ''), 120),
    cantidadLitros: round2(cantidadLitros),
    precioAplicado: round2(precioAplicado),
    importeCup,
  };
}

export function subscribeBoletasAsignacion(
  onUpdate: (records: BoletaAsignacionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_BOLETAS), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<string, BoletaAsignacionRecord>();
      for (const d of snap.docs) {
        const r = d.data();
        const rawLineas = Array.isArray(r.lineas) ? r.lineas : [];
        const lineas = rawLineas
          .filter((item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object')
          )
          .map(normalizeLinea);
        const totalLitros = round2(
          typeof r.totalLitros === 'number'
            ? r.totalLitros
            : lineas.reduce((acc, l) => acc + l.cantidadLitros, 0)
        );
        const totalImporteCup = round2(
          typeof r.totalImporteCup === 'number'
            ? r.totalImporteCup
            : lineas.reduce((acc, l) => acc + l.importeCup, 0)
        );

        const docId = String(d.id || r.id || '');
        byId.set(docId, {
          id: docId,
          fecha: String(r.fecha ?? ''),
          year: Number(r.year ?? 0),
          month: Number(r.month ?? 1),
          numeroBoleta: String(r.numeroBoleta ?? ''),
          lineas,
          totalLitros,
          totalImporteCup,
          createdAt: String(r.createdAt ?? ''),
          createdBy: String(r.createdBy ?? ''),
          updatedAt: String(r.updatedAt ?? ''),
          updatedBy: String(r.updatedBy ?? ''),
        });
      }

      const list = Array.from(byId.values()).sort((a, b) => {
        const byDate = b.fecha.localeCompare(a.fecha);
        if (byDate !== 0) return byDate;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Error escuchando distribuciones_boletas_asignacion:', error);
    }
  );
}

export async function upsertBoletaAsignacionDb(
  record: BoletaAsignacionRecord
): Promise<BoletaAsignacionRecord> {
  const id = sanitizeDocId(record.id);
  const fecha = clampStr(record.fecha.trim(), 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw new Error('La fecha debe tener el formato AAAA-MM-DD.');
  }

  const numeroBoleta = clampStr(record.numeroBoleta.trim(), 80);
  if (!numeroBoleta) {
    throw new Error('El número de boleta es obligatorio.');
  }

  const lineas = record.lineas.slice(0, 20).map((l) => {
    const cantidadLitros = round2(nonNegativeNum(l.cantidadLitros));
    const precioAplicado = round2(nonNegativeNum(l.precioAplicado));
    return {
      combustibleId: sanitizeDocId(l.combustibleId),
      combustibleNombre: clampStr(l.combustibleNombre, 120),
      cantidadLitros,
      precioAplicado,
      importeCup: round2(cantidadLitros * precioAplicado),
    };
  });

  if (lineas.length === 0) {
    throw new Error('Debes incluir al menos un tipo de combustible con cantidad válida.');
  }

  const totalLitros = round2(lineas.reduce((acc, l) => acc + l.cantidadLitros, 0));
  const totalImporteCup = round2(lineas.reduce((acc, l) => acc + l.importeCup, 0));
  const year = Math.min(2100, Math.max(2000, Math.trunc(Number(fecha.slice(0, 4)))));
  const month = Math.min(12, Math.max(1, Math.trunc(Number(fecha.slice(5, 7)))));

  const payload: BoletaAsignacionRecord = {
    id,
    fecha,
    year,
    month,
    numeroBoleta,
    lineas,
    totalLitros,
    totalImporteCup,
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy || 'Usuario EAAAM', 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy || 'Usuario EAAAM', 150),
  };

  const incomingPeriodId = buildAccountingPeriodId(year, month);
  const targetRef = doc(db, COL_BOLETAS, id);
  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(targetRef);
      const existingPeriodId = existingSnap.exists()
        ? buildAccountingPeriodId(
            Number(existingSnap.data()?.year ?? year),
            Number(existingSnap.data()?.month ?? month)
          )
        : null;
      await assertPeriodOpenInTransaction(tx, 'distribuciones', incomingPeriodId);
      if (existingPeriodId && existingPeriodId !== incomingPeriodId) {
        await assertPeriodOpenInTransaction(tx, 'distribuciones', existingPeriodId);
      }
      tx.set(targetRef, payload);
    });
    return payload;
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${COL_BOLETAS}/${id}`);
  }
}

export async function deleteBoletaAsignacionDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  const targetRef = doc(db, COL_BOLETAS, docId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(targetRef);
      if (!snap.exists()) return;
      const existingPeriodId = buildAccountingPeriodId(
        Number(snap.data()?.year ?? new Date().getFullYear()),
        Number(snap.data()?.month ?? 1)
      );
      await assertPeriodOpenInTransaction(tx, 'distribuciones', existingPeriodId);
      tx.delete(targetRef);
    });
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, `${COL_BOLETAS}/${docId}`);
  }
}
