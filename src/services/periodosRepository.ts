import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  PERIODO_MODULOS_ALL,
  PERIODO_MODULO_LABELS,
  buildAccountingPeriodId,
  extractPeriodIdFromDate,
  formatAccountingPeriodLabel,
  isRecordLockingModule,
  type PeriodoCerradoRecord,
  type PeriodoModuloId,
} from '../types/periodos';
import {
  OperationType,
  auth,
  clampStr,
  db,
  handleFirestoreError,
  sanitizeDocId,
} from './firebaseClient';

const COL_PERIODOS = 'periodos_cerrados';

const ALLOWED_MODULOS = new Set<PeriodoModuloId>(PERIODO_MODULOS_ALL);

function normalizeModulos(raw: unknown): PeriodoModuloId[] {
  if (!Array.isArray(raw)) return [...PERIODO_MODULOS_ALL];
  const unique = Array.from(
    new Set(
      raw
        .map((m) => String(m) as PeriodoModuloId)
        .filter((m) => ALLOWED_MODULOS.has(m))
    )
  );
  return unique.length > 0 ? unique : [...PERIODO_MODULOS_ALL];
}

function mapPeriodoDoc(id: string, data: Record<string, unknown>): PeriodoCerradoRecord {
  const safeId = /^\d{4}-\d{2}$/.test(String(data.id ?? id))
    ? String(data.id ?? id)
    : id;
  const fallbackYear = /^\d{4}-\d{2}$/.test(safeId)
    ? Number(safeId.slice(0, 4))
    : new Date().getFullYear();
  const fallbackMonth = /^\d{4}-\d{2}$/.test(safeId) ? Number(safeId.slice(5, 7)) : 1;

  return {
    id: safeId,
    year: Number(data.year ?? fallbackYear),
    month: Number(data.month ?? fallbackMonth),
    cerrado: data.cerrado === true,
    motivo: String(data.motivo ?? ''),
    modulosBloqueados: normalizeModulos(data.modulosBloqueados),
    cerradoPor: String(data.cerradoPor ?? ''),
    cerradoPorUid: String(data.cerradoPorUid ?? ''),
    cerradoEn: String(data.cerradoEn ?? ''),
    reabiertoPor: data.reabiertoPor ? String(data.reabiertoPor) : null,
    reabiertoEn: data.reabiertoEn ? String(data.reabiertoEn) : null,
    updatedAt: String(data.updatedAt ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
  };
}

export function subscribePeriodosCerradosDb(
  onUpdate: (records: PeriodoCerradoRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, COL_PERIODOS), limit(240));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPeriodoDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.id.localeCompare(a.id));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Error escuchando periodos_cerrados:', error);
    }
  );
}

export async function fetchPeriodosCerradosDb(): Promise<PeriodoCerradoRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, COL_PERIODOS), limit(240)));
    return snap.docs
      .map((d) => mapPeriodoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.id.localeCompare(a.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COL_PERIODOS);
  }
}

export function buildLockedPeriodErrorMessage(
  periodId: string,
  moduleId: PeriodoModuloId,
  motivo?: string
): string {
  const label = formatAccountingPeriodLabel(periodId);
  const modLabel = PERIODO_MODULO_LABELS[moduleId];
  const reasonSuffix = motivo?.trim() ? ` Motivo registrado: "${motivo.trim()}".` : '';
  return `El período contable ${label} (${periodId}) está cerrado para ${modLabel}. Un administrador debe reabrirlo en Usuarios y Roles → Períodos contables antes de guardar o eliminar cambios.${reasonSuffix}`;
}

export function isLockedPeriodError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.startsWith('El período contable ') || error.message.startsWith('El período '))
  );
}

export function assertPeriodoDataOpen(
  periodId: string,
  data: Record<string, unknown> | undefined,
  moduleId: PeriodoModuloId
): void {
  if (!data) return;
  const record = mapPeriodoDoc(periodId, data);
  if (isRecordLockingModule(record, moduleId)) {
    throw new Error(buildLockedPeriodErrorMessage(record.id, moduleId, record.motivo));
  }
}

export async function assertPeriodOpenInTransaction(
  tx: Transaction,
  moduleId: PeriodoModuloId,
  periodId: string | null | undefined
): Promise<void> {
  if (!periodId || !/^\d{4}-\d{2}$/.test(periodId.trim())) return;
  const cleanId = sanitizeDocId(periodId.trim());
  const snap = await tx.get(doc(db, COL_PERIODOS, cleanId));
  if (snap.exists()) {
    assertPeriodoDataOpen(cleanId, snap.data() as Record<string, unknown>, moduleId);
  }
}

export async function assertPeriodsOpenBatchDb(
  moduleId: PeriodoModuloId,
  periodIds: readonly (string | null | undefined)[]
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(
      periodIds
        .map((id) => (id ?? '').trim())
        .filter((id) => /^\d{4}-\d{2}$/.test(id))
    )
  );
  if (uniqueIds.length === 0) return;

  const snaps = await Promise.all(
    uniqueIds.map(async (periodId) => {
      try {
        return await getDoc(doc(db, COL_PERIODOS, sanitizeDocId(periodId)));
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `${COL_PERIODOS}/${periodId}`);
      }
    })
  );

  for (const snap of snaps) {
    if (!snap.exists()) continue;
    assertPeriodoDataOpen(snap.id, snap.data() as Record<string, unknown>, moduleId);
  }
}

export async function assertPeriodOpenForDateDb(
  moduleId: PeriodoModuloId,
  fecha: string | null | undefined
): Promise<void> {
  const periodId = extractPeriodIdFromDate(fecha);
  if (!periodId) return;
  await assertPeriodsOpenBatchDb(moduleId, [periodId]);
}

export async function assertPeriodOpenForYearMonthDb(
  moduleId: PeriodoModuloId,
  year: number,
  month: number
): Promise<void> {
  if (!Number.isFinite(year) || !Number.isFinite(month)) return;
  const periodId = buildAccountingPeriodId(year, month);
  await assertPeriodsOpenBatchDb(moduleId, [periodId]);
}

export async function setPeriodoCerradoTransactionDb(input: {
  year: number;
  month: number;
  cerrado: boolean;
  motivo: string;
  modulosBloqueados?: PeriodoModuloId[];
  actorName: string;
}): Promise<PeriodoCerradoRecord> {
  const year = Math.min(2100, Math.max(2000, Math.trunc(input.year)));
  const month = Math.min(12, Math.max(1, Math.trunc(input.month)));
  const periodId = buildAccountingPeriodId(year, month);
  const ref = doc(db, COL_PERIODOS, periodId);
  const nowIso = new Date().toISOString();
  const safeActor = clampStr(
    input.actorName.trim() || auth.currentUser?.displayName || auth.currentUser?.email || 'Administrador',
    150
  );
  const safeUid = clampStr(auth.currentUser?.uid || 'admin', 128);
  const safeMotivo = clampStr(input.motivo, 300);
  const safeModulos = normalizeModulos(input.modulosBloqueados);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const existing = snap.exists()
        ? mapPeriodoDoc(snap.id, snap.data() as Record<string, unknown>)
        : null;

      if (input.cerrado && existing?.cerrado === true) {
        throw new Error(
          `El período ${formatAccountingPeriodLabel(periodId)} ya se encuentra cerrado.`
        );
      }
      if (!input.cerrado && (!existing || existing.cerrado !== true)) {
        throw new Error(
          `El período ${formatAccountingPeriodLabel(periodId)} ya se encuentra abierto.`
        );
      }

      const payload: PeriodoCerradoRecord = input.cerrado
        ? {
            id: periodId,
            year,
            month,
            cerrado: true,
            motivo: safeMotivo || 'Cierre contable mensual',
            modulosBloqueados: safeModulos,
            cerradoPor: safeActor,
            cerradoPorUid: safeUid,
            cerradoEn: nowIso,
            reabiertoPor: null,
            reabiertoEn: null,
            updatedAt: nowIso,
            updatedBy: safeActor,
          }
        : {
            id: periodId,
            year,
            month,
            cerrado: false,
            motivo: safeMotivo || existing?.motivo || 'Período reabierto para ajuste autorizado',
            modulosBloqueados: existing?.modulosBloqueados ?? safeModulos,
            cerradoPor: existing?.cerradoPor ?? '',
            cerradoPorUid: existing?.cerradoPorUid ?? '',
            cerradoEn: existing?.cerradoEn ?? '',
            reabiertoPor: safeActor,
            reabiertoEn: nowIso,
            updatedAt: nowIso,
            updatedBy: safeActor,
          };

      tx.set(ref, payload);
      return payload;
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('El período ')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${COL_PERIODOS}/${periodId}`);
  }
}
