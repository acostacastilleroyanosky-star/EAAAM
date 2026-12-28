import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  clampStr,
  db,
  handleFirestoreError,
  sanitizeDocId,
} from './firebaseClient';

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
  /** Saldo Final manual del mes anterior para Gasolina Regular (fila 041), en Miles de Litros */
  saldoAnteriorGasolinaMilesL?: number | null;
  /** Saldo Final manual del mes anterior para Diésel Regular (fila 140), en Miles de Litros */
  saldoAnteriorDieselMilesL?: number | null;
  updatedAt: string;
  updatedBy: string;
}

const COL_CONFIG = 'modelo_5073_config_versiones';
const COL_ENTREGAS = 'modelo_5073_entregas';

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
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000) {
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
  if (!Number.isFinite(value) || value < 0 || value > 1000000) {
    throw new Error(`El saldo anterior de ${label} debe ser un número válido mayor o igual a 0.`);
  }
  return Math.round(value * 100) / 100;
}

export async function saveModelo5073EntregaDb(input: {
  year: number;
  month: number;
  fechaEntrega?: string;
  saldoAnteriorGasolinaMilesL?: number | null;
  saldoAnteriorDieselMilesL?: number | null;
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
  const saldoGas =
    input.saldoAnteriorGasolinaMilesL !== undefined
      ? normalizeOptSaldo(input.saldoAnteriorGasolinaMilesL, 'Gasolina Regular (fila 041)')
      : (input.existingRecord?.saldoAnteriorGasolinaMilesL ?? null);
  const saldoDiesel =
    input.saldoAnteriorDieselMilesL !== undefined
      ? normalizeOptSaldo(input.saldoAnteriorDieselMilesL, 'Diésel Regular (fila 140)')
      : (input.existingRecord?.saldoAnteriorDieselMilesL ?? null);

  const payload: Modelo5073EntregaRecord = {
    id: docId,
    year,
    month,
    fechaEntrega: cleanDate,
    saldoAnteriorGasolinaMilesL: saldoGas,
    saldoAnteriorDieselMilesL: saldoDiesel,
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
