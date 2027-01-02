import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { createInitialDistribucionesAuxiliary } from '../data/distribucionesDefaults';
import type {
  FincimexMovementRecord,
  FuelMovementRecord,
  FuelOperationType,
} from '../types/combustible';
import type {
  AssignmentStatus,
  DailyDistributionDetailRecord,
  DailyDistributionRecord,
  DistribucionesAuxiliaryCatalogs,
  DistribucionesPersistedState,
  DistributionDetailOrigin,
  DistributionDocStatus,
  FuelAssignmentRecord,
  FuelPlanRecord,
  OtherFuelSupplyRecord,
  PlanModificationLog,
  PlanStatus,
} from '../types/distribuciones';
import type {
  AutolecturaRecord,
  ElectricidadPlanMensualRecord,
  ElectricidadPlanServicioRecord,
  ElectricidadPlanesPersistedState,
} from '../types/electricidad';
import type {
  GeneratorOperationRecord,
  GeneratorParameters,
  GeneratorRecord,
  GeneratorUneMonthlyRecord,
  GrupoElectrogenoPersistedState,
  OperationTypeConfig,
  ParameterChangeHistoryEntry,
} from '../types/grupoElectrogeno';
import type {
  EficienciaMotorHistoryEntry,
  OperacionBombeoRecord,
  OperacionEstacionConfigRecord,
} from '../types/operaciones';
import {
  buildAccountingPeriodId,
  extractPeriodIdFromDate,
  isRecordLockingModule,
  type PeriodoModuloId,
} from '../types/periodos';
import {
  OperationType,
  auth,
  clampOptStr,
  clampStr,
  db,
  handleFirestoreError,
  nonNegativeNum,
  sanitizeDocId,
  type FirestoreErrorInfo,
} from './firebaseClient';
import {
  assertPeriodOpenForYearMonthDb,
  assertPeriodOpenInTransaction,
  assertPeriodoDataOpen,
  assertPeriodsOpenBatchDb,
  buildLockedPeriodErrorMessage,
  fetchPeriodosCerradosDb,
  isLockedPeriodError,
} from './periodosRepository';

const COL = {
  movCombustible: 'movimientos_combustible',
  movFincimex: 'movimientos_fincimex',
  autolecturas: 'autolecturas_electricas',
  elecPlanesMensuales: 'electricidad_planes_mensuales',
  elecPlanesServicios: 'electricidad_planes_servicios',
  distPlanes: 'distribuciones_planes',
  distAsignaciones: 'distribuciones_asignaciones',
  distDiarias: 'distribuciones_diarias',
  distDetalles: 'distribuciones_detalles',
  otrosAbast: 'otros_abastecimientos',
  distConfig: 'distribuciones_configuracion',
  geeGeneradores: 'gee_generadores',
  geeTiposOp: 'gee_tipos_operacion',
  geeOperaciones: 'gee_operaciones',
  geeUneMensual: 'gee_une_mensual',
  operacionesBombeo: 'operaciones_bombeo_diario',
  operacionesEstacionesConfig: 'operaciones_estaciones_config',
} as const;

async function fetchList<T>(
  collectionName: string,
  mapper: (id: string, data: Record<string, unknown>) => T,
  maxDocs = 2000
): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(maxDocs)));
    return snap.docs.map((d) => mapper(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  path: string
): Promise<void> {
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK_SIZE).forEach((fn) => fn(batch));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function periodIdFromRawData(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  if (typeof data.fecha === 'string') {
    const byDate = extractPeriodIdFromDate(data.fecha);
    if (byDate) return byDate;
  }
  const y = Number(data.year);
  const m = Number(data.month);
  if (Number.isFinite(y) && Number.isFinite(m) && y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
    return buildAccountingPeriodId(y, m);
  }
  return null;
}

async function runDocWriteWithPeriodLock(
  collectionName: string,
  docId: string,
  moduleId: PeriodoModuloId,
  incomingPeriodId: string | null,
  payload: object
): Promise<void> {
  const targetRef = doc(db, collectionName, docId);
  try {
    await runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(targetRef);
      const existingPeriodId = targetSnap.exists()
        ? periodIdFromRawData(targetSnap.data() as Record<string, unknown>)
        : null;

      await assertPeriodOpenInTransaction(tx, moduleId, incomingPeriodId);
      if (existingPeriodId && existingPeriodId !== incomingPeriodId) {
        await assertPeriodOpenInTransaction(tx, moduleId, existingPeriodId);
      }

      tx.set(targetRef, payload);
    });
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${docId}`);
  }
}

async function runDocDeleteWithPeriodLock(
  collectionName: string,
  docId: string,
  moduleId: PeriodoModuloId
): Promise<void> {
  const targetRef = doc(db, collectionName, docId);
  try {
    await runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(targetRef);
      if (!targetSnap.exists()) return;
      const existingPeriodId = periodIdFromRawData(targetSnap.data() as Record<string, unknown>);
      await assertPeriodOpenInTransaction(tx, moduleId, existingPeriodId);
      tx.delete(targetRef);
    });
  } catch (error) {
    if (isLockedPeriodError(error)) throw error;
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${docId}`);
  }
}

function logOperationalSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string
): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Snapshot Error: ', JSON.stringify(errInfo));
}

// ============================================================================
// 1. CONTROL DE COMBUSTIBLE
// ============================================================================

export async function fetchCombustibleDb(): Promise<{
  fuelMovements: FuelMovementRecord[];
  fincimexMovements: FincimexMovementRecord[];
}> {
  const [fuelMovements, fincimexMovements] = await Promise.all([
    fetchList(COL.movCombustible, (id, r): FuelMovementRecord => ({
      id: String(r.id ?? id),
      fecha: String(r.fecha ?? ''),
      hora: r.hora ? String(r.hora) : '',
      createdAt: String(r.createdAt ?? ''),
      tarjetaId: String(r.tarjetaId ?? ''),
      vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
      choferId: r.choferId ? String(r.choferId) : null,
      combustibleId: String(r.combustibleId ?? ''),
      numeroComprobante: String(r.numeroComprobante ?? ''),
      tipoOperacion: r.tipoOperacion as FuelOperationType,
      litros: Number(r.litros ?? 0),
      precioAplicado: Number(r.precioAplicado ?? 0),
      importeCup: Number(r.importeCup ?? 0),
      observaciones: String(r.observaciones ?? ''),
      ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
      ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
      ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
    })),
    fetchList(COL.movFincimex, (id, r): FincimexMovementRecord => ({
      id: String(r.id ?? id),
      cuentaId: String(r.cuentaId ?? ''),
      fecha: String(r.fecha ?? ''),
      createdAt: String(r.createdAt ?? ''),
      documento: String(r.documento ?? ''),
      debito: Number(r.debito ?? 0),
      credito: Number(r.credito ?? 0),
      enganchePos: Number(r.enganchePos ?? 0),
      devoluciones: Number(r.devoluciones ?? 0),
      otrasEntradas: Number(r.otrasEntradas ?? 0),
      otrasSalidas: Number(r.otrasSalidas ?? 0),
      observaciones: String(r.observaciones ?? ''),
      ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
      ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
      ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
    })),
  ]);

  fuelMovements.sort((a, b) => {
    const d = a.fecha.localeCompare(b.fecha);
    if (d !== 0) return d;
    if (a.hora && b.hora && a.hora !== b.hora) return a.hora.localeCompare(b.hora);
    return a.createdAt.localeCompare(b.createdAt);
  });
  fincimexMovements.sort((a, b) => {
    const d = a.fecha.localeCompare(b.fecha);
    return d !== 0 ? d : a.createdAt.localeCompare(b.createdAt);
  });

  return { fuelMovements, fincimexMovements };
}

function resolveOpActorName(preferred?: string): string {
  return clampStr(
    preferred?.trim() || auth.currentUser?.displayName || auth.currentUser?.email || 'Usuario EAAAM',
    150
  );
}

function buildFuelMovementDoc(
  record: FuelMovementRecord,
  actorName?: string
): FuelMovementRecord {
  const id = sanitizeDocId(record.id);
  const nowIso = new Date().toISOString();
  const actor = resolveOpActorName(actorName);
  const cleanCreatedBy = record.createdBy?.trim() ? clampStr(record.createdBy, 150) : '';
  return {
    id,
    fecha: clampStr(record.fecha, 20),
    hora: clampStr(record.hora ?? '', 10),
    createdAt: clampStr(record.createdAt, 64),
    tarjetaId: sanitizeDocId(record.tarjetaId),
    vehiculoId: record.vehiculoId ? sanitizeDocId(record.vehiculoId) : null,
    choferId: record.choferId ? sanitizeDocId(record.choferId) : null,
    combustibleId: sanitizeDocId(record.combustibleId),
    numeroComprobante: clampStr(record.numeroComprobante, 80),
    tipoOperacion: record.tipoOperacion,
    litros: nonNegativeNum(record.litros),
    precioAplicado: nonNegativeNum(record.precioAplicado),
    importeCup: nonNegativeNum(record.importeCup),
    observaciones: clampStr(record.observaciones, 500),
    ...(cleanCreatedBy ? { createdBy: cleanCreatedBy } : {}),
    updatedAt: clampStr(record.updatedAt?.trim() || nowIso, 64),
    updatedBy: clampStr(record.updatedBy?.trim() || actor, 150),
  };
}

export async function upsertFuelMovementDb(
  record: FuelMovementRecord,
  actorName?: string
): Promise<void> {
  const payload = buildFuelMovementDoc(record, actorName);
  await runDocWriteWithPeriodLock(
    COL.movCombustible,
    payload.id,
    'control_combustible',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function upsertFuelMovementsBatchDb(
  records: FuelMovementRecord[],
  actorName?: string
): Promise<FuelMovementRecord[]> {
  if (records.length === 0) return [];
  const payloads = records.map((r) => buildFuelMovementDoc(r, actorName));
  await assertPeriodsOpenBatchDb(
    'control_combustible',
    payloads.map((p) => extractPeriodIdFromDate(p.fecha))
  );
  const ops = payloads.map(
    (payload) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.movCombustible, payload.id), payload)
  );
  await commitInChunks(ops, COL.movCombustible);
  return payloads;
}

export async function deleteFuelMovementDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.movCombustible, docId, 'control_combustible');
}

export async function upsertFincimexMovementDb(
  record: FincimexMovementRecord,
  actorName?: string
): Promise<void> {
  const id = sanitizeDocId(record.id);
  const nowIso = new Date().toISOString();
  const actor = resolveOpActorName(actorName);
  const cleanCreatedBy = record.createdBy?.trim() ? clampStr(record.createdBy, 150) : '';
  const payload: FincimexMovementRecord = {
    id,
    cuentaId: sanitizeDocId(record.cuentaId),
    fecha: clampStr(record.fecha, 20),
    createdAt: clampStr(record.createdAt, 64),
    documento: clampStr(record.documento, 100),
    debito: nonNegativeNum(record.debito),
    credito: nonNegativeNum(record.credito),
    enganchePos: nonNegativeNum(record.enganchePos),
    devoluciones: nonNegativeNum(record.devoluciones),
    otrasEntradas: nonNegativeNum(record.otrasEntradas),
    otrasSalidas: nonNegativeNum(record.otrasSalidas),
    observaciones: clampStr(record.observaciones, 500),
    ...(cleanCreatedBy ? { createdBy: cleanCreatedBy } : {}),
    updatedAt: clampStr(record.updatedAt?.trim() || nowIso, 64),
    updatedBy: clampStr(record.updatedBy?.trim() || actor, 150),
  };

  await runDocWriteWithPeriodLock(
    COL.movFincimex,
    id,
    'control_combustible',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function deleteFincimexMovementDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.movFincimex, docId, 'control_combustible');
}

// ============================================================================
// 2. ELECTRICIDAD (AUTOLECTURAS)
// ============================================================================

export async function fetchElectricidadDb(): Promise<AutolecturaRecord[]> {
  const readings = await fetchList(
    COL.autolecturas,
    (id, r): AutolecturaRecord => {
      const rawOrigin = String(r.estadoMetroOrigen ?? '');
      const estadoMetroOrigen =
        rawOrigin === 'operativo' ||
        rawOrigin === 'defectuoso' ||
        rawOrigin === 'no_metrado' ||
        rawOrigin === 'sin_servicio'
          ? rawOrigin
          : undefined;
      return {
        id: String(r.id ?? id),
        servicioId: String(r.servicioId ?? ''),
        fecha: String(r.fecha ?? ''),
        createdAt: String(r.createdAt ?? ''),
        lecturaPico: Number(r.lecturaPico ?? 0),
        lecturaDia: Number(r.lecturaDia ?? 0),
        lecturaMadrugada: Number(r.lecturaMadrugada ?? 0),
        lecturaReactivo: Number(r.lecturaReactivo ?? 0),
        observaciones: String(r.observaciones ?? ''),
        ...(r.autoGenerada === true ? { autoGenerada: true } : {}),
        ...(estadoMetroOrigen ? { estadoMetroOrigen } : {}),
        ...(r.cambioMetro === true ? { cambioMetro: true } : {}),
        ...(r.numeroMetro ? { numeroMetro: String(r.numeroMetro) } : {}),
        ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
        ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
        ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
      };
    },
    10000
  );

  readings.sort((a, b) => {
    const d = a.fecha.localeCompare(b.fecha);
    return d !== 0 ? d : a.createdAt.localeCompare(b.createdAt);
  });

  return readings;
}

function buildAutolecturaDoc(
  record: AutolecturaRecord,
  actorName?: string
): AutolecturaRecord {
  const nowIso = new Date().toISOString();
  const actor = resolveOpActorName(actorName);
  const cleanCreatedBy = record.createdBy?.trim() ? clampStr(record.createdBy, 150) : '';
  const cleanNumeroMetro = record.numeroMetro?.trim() ? clampStr(record.numeroMetro, 60) : '';
  return {
    id: sanitizeDocId(record.id),
    servicioId: sanitizeDocId(record.servicioId),
    fecha: clampStr(record.fecha, 20),
    createdAt: clampStr(record.createdAt, 64),
    lecturaPico: nonNegativeNum(record.lecturaPico),
    lecturaDia: nonNegativeNum(record.lecturaDia),
    lecturaMadrugada: nonNegativeNum(record.lecturaMadrugada),
    lecturaReactivo: nonNegativeNum(record.lecturaReactivo),
    observaciones: clampStr(record.observaciones, 500),
    ...(record.autoGenerada ? { autoGenerada: true } : {}),
    ...(record.estadoMetroOrigen ? { estadoMetroOrigen: record.estadoMetroOrigen } : {}),
    ...(record.cambioMetro ? { cambioMetro: true } : {}),
    ...(cleanNumeroMetro ? { numeroMetro: cleanNumeroMetro } : {}),
    ...(cleanCreatedBy ? { createdBy: cleanCreatedBy } : {}),
    updatedAt: clampStr(record.updatedAt?.trim() || nowIso, 64),
    updatedBy: clampStr(record.updatedBy?.trim() || actor, 150),
  };
}

export async function upsertAutolecturaDb(
  record: AutolecturaRecord,
  actorName?: string
): Promise<void> {
  const payload = buildAutolecturaDoc(record, actorName);
  await runDocWriteWithPeriodLock(
    COL.autolecturas,
    payload.id,
    'electricidad',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function upsertAutolecturasBatchDb(
  records: AutolecturaRecord[],
  actorName?: string
): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map((record) => buildAutolecturaDoc(record, actorName));
  await assertPeriodsOpenBatchDb(
    'electricidad',
    payloads.map((p) => extractPeriodIdFromDate(p.fecha))
  );
  const ops = payloads.map(
    (payload) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.autolecturas, payload.id), payload)
  );
  await commitInChunks(ops, COL.autolecturas);
}

export async function deleteAutolecturaDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.autolecturas, docId, 'electricidad');
}

export async function deleteAutolecturasBatchDb(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const cleanIds = ids.map((id) => sanitizeDocId(id));
  const snaps = await Promise.all(
    cleanIds.map((docId) => getDoc(doc(db, COL.autolecturas, docId)))
  );
  const periodIds = snaps
    .filter((s) => s.exists())
    .map((s) => periodIdFromRawData(s.data() as Record<string, unknown>));
  await assertPeriodsOpenBatchDb('electricidad', periodIds);
  const ops = cleanIds.map(
    (docId) => (batch: ReturnType<typeof writeBatch>) =>
      batch.delete(doc(db, COL.autolecturas, docId))
  );
  await commitInChunks(ops, COL.autolecturas);
}

export async function deleteAllAutolecturasDb(): Promise<number> {
  const periodos = await fetchPeriodosCerradosDb();
  const locked = periodos.find((p) => isRecordLockingModule(p, 'electricidad'));
  if (locked) {
    throw new Error(buildLockedPeriodErrorMessage(locked.id, 'electricidad', locked.motivo));
  }
  let deletedCount = 0;
  try {
    while (true) {
      const snap = await getDocs(query(collection(db, COL.autolecturas), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
      deletedCount += snap.size;
      if (snap.size < 400) break;
    }
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, COL.autolecturas);
  }
}

// ============================================================================
// 2B. ELECTRICIDAD (PLANES MENSUALES Y DESGLOSE POR SERVICIO)
// ============================================================================

export async function fetchElectricidadPlanesDb(): Promise<ElectricidadPlanesPersistedState> {
  const [monthlyPlans, servicePlans] = await Promise.all([
    fetchList(COL.elecPlanesMensuales, (id, r): ElectricidadPlanMensualRecord => ({
      id: String(r.id ?? id),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      planMensualAsignado: Number(r.planMensualAsignado ?? 0),
      organismo: String(r.organismo ?? ''),
      observaciones: String(r.observaciones ?? ''),
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.elecPlanesServicios, (id, r): ElectricidadPlanServicioRecord => ({
      id: String(r.id ?? id),
      planMensualId: String(r.planMensualId ?? ''),
      servicioId: String(r.servicioId ?? ''),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      planDia: Number(r.planDia ?? 0),
      planPico: Number(r.planPico ?? 0),
      planTotal: Number(r.planTotal ?? 0),
      observaciones: String(r.observaciones ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
  ]);

  monthlyPlans.sort((a, b) => b.year - a.year || b.month - a.month);
  servicePlans.sort((a, b) => b.year - a.year || b.month - a.month || a.servicioId.localeCompare(b.servicioId));

  return {
    monthlyPlans,
    servicePlans,
  };
}

function buildElectricidadPlanMensualDoc(
  plan: ElectricidadPlanMensualRecord
): ElectricidadPlanMensualRecord {
  return {
    id: sanitizeDocId(plan.id),
    year: Math.trunc(Number(plan.year)),
    month: Math.trunc(Number(plan.month)),
    planMensualAsignado: nonNegativeNum(plan.planMensualAsignado),
    organismo: clampStr(plan.organismo, 150),
    observaciones: clampStr(plan.observaciones, 500),
    createdAt: clampStr(plan.createdAt, 64),
    createdBy: clampStr(plan.createdBy, 150),
    updatedAt: clampStr(plan.updatedAt, 64),
    updatedBy: clampStr(plan.updatedBy, 150),
  };
}

export async function saveElectricidadMonthlyPlansBulkDb(
  plans: ElectricidadPlanMensualRecord[]
): Promise<ElectricidadPlanMensualRecord[]> {
  if (plans.length === 0) return [];
  const payloads = plans.map(buildElectricidadPlanMensualDoc);
  await assertPeriodsOpenBatchDb(
    'electricidad',
    payloads.map((p) => buildAccountingPeriodId(p.year, p.month))
  );
  const ops = payloads.map(
    (payload) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.elecPlanesMensuales, payload.id), payload)
  );
  await commitInChunks(ops, COL.elecPlanesMensuales);
  return payloads;
}

export async function saveElectricidadPlanMensualBatchDb(params: {
  monthlyPlan: ElectricidadPlanMensualRecord;
  serviceAllocations: ElectricidadPlanServicioRecord[];
}): Promise<{
  monthlyPlan: ElectricidadPlanMensualRecord;
  serviceAllocations: ElectricidadPlanServicioRecord[];
}> {
  const monthlyPayload = buildElectricidadPlanMensualDoc(params.monthlyPlan);
  const cleanMonthlyId = monthlyPayload.id;
  const periodId = buildAccountingPeriodId(monthlyPayload.year, monthlyPayload.month);

  const cleanAllocations: ElectricidadPlanServicioRecord[] = params.serviceAllocations.map((item) => {
    const cleanDia = nonNegativeNum(item.planDia);
    const cleanPico = nonNegativeNum(item.planPico);
    const cleanTotal = Math.round((cleanDia + cleanPico + Number.EPSILON) * 100) / 100;
    return {
      id: sanitizeDocId(item.id),
      planMensualId: cleanMonthlyId,
      servicioId: sanitizeDocId(item.servicioId),
      year: monthlyPayload.year,
      month: monthlyPayload.month,
      planDia: cleanDia,
      planPico: cleanPico,
      planTotal: cleanTotal,
      observaciones: clampStr(item.observaciones, 500),
      updatedAt: clampStr(item.updatedAt || monthlyPayload.updatedAt, 64),
      updatedBy: clampStr(item.updatedBy || monthlyPayload.updatedBy, 150),
    };
  });

  if (cleanAllocations.length <= 400) {
    const monthlyRef = doc(db, COL.elecPlanesMensuales, cleanMonthlyId);
    const periodoRef = doc(db, 'periodos_cerrados', periodId);
    try {
      const mergedMonthly = await runTransaction(db, async (tx) => {
        const [monthlySnap, periodoSnap] = await Promise.all([
          tx.get(monthlyRef),
          tx.get(periodoRef),
        ]);
        if (periodoSnap.exists()) {
          assertPeriodoDataOpen(periodId, periodoSnap.data() as Record<string, unknown>, 'electricidad');
        }
        const liveData = monthlySnap.exists()
          ? (monthlySnap.data() as Partial<ElectricidadPlanMensualRecord>)
          : null;
        if (liveData) {
          const existingPeriod = buildAccountingPeriodId(
            Number(liveData.year ?? monthlyPayload.year),
            Number(liveData.month ?? monthlyPayload.month)
          );
          if (existingPeriod !== periodId) {
            await assertPeriodOpenInTransaction(tx, 'electricidad', existingPeriod);
          }
        }
        const finalMonthly: ElectricidadPlanMensualRecord = {
          ...monthlyPayload,
          createdAt: clampStr(liveData?.createdAt || monthlyPayload.createdAt, 64),
          createdBy: clampStr(liveData?.createdBy || monthlyPayload.createdBy, 150),
        };
        tx.set(monthlyRef, finalMonthly);
        cleanAllocations.forEach((svc) => {
          tx.set(doc(db, COL.elecPlanesServicios, svc.id), svc);
        });
        return finalMonthly;
      });
      return {
        monthlyPlan: mergedMonthly,
        serviceAllocations: cleanAllocations,
      };
    } catch (error) {
      if (isLockedPeriodError(error)) throw error;
      handleFirestoreError(error, OperationType.WRITE, `${COL.elecPlanesMensuales}/${cleanMonthlyId}`);
    }
  }

  await assertPeriodOpenForYearMonthDb('electricidad', monthlyPayload.year, monthlyPayload.month);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    (batch) => batch.set(doc(db, COL.elecPlanesMensuales, cleanMonthlyId), monthlyPayload),
    ...cleanAllocations.map(
      (svc) => (batch: ReturnType<typeof writeBatch>) =>
        batch.set(doc(db, COL.elecPlanesServicios, svc.id), svc)
    ),
  ];

  await commitInChunks(ops, COL.elecPlanesMensuales);
  return {
    monthlyPlan: monthlyPayload,
    serviceAllocations: cleanAllocations,
  };
}

export async function deleteElectricidadPlanMensualDb(
  planMensualId: string,
  serviceIdsToDelete: string[]
): Promise<void> {
  const cleanMonthlyId = sanitizeDocId(planMensualId);
  const cleanServiceIds = serviceIdsToDelete.map((id) => sanitizeDocId(id));
  const monthlyRef = doc(db, COL.elecPlanesMensuales, cleanMonthlyId);

  if (cleanServiceIds.length <= 400) {
    try {
      await runTransaction(db, async (tx) => {
        const monthlySnap = await tx.get(monthlyRef);
        const existingPeriodId = monthlySnap.exists()
          ? periodIdFromRawData(monthlySnap.data() as Record<string, unknown>)
          : null;
        await assertPeriodOpenInTransaction(tx, 'electricidad', existingPeriodId);
        cleanServiceIds.forEach((cleanId) => {
          tx.delete(doc(db, COL.elecPlanesServicios, cleanId));
        });
        tx.delete(monthlyRef);
      });
      return;
    } catch (error) {
      if (isLockedPeriodError(error)) throw error;
      handleFirestoreError(error, OperationType.DELETE, `${COL.elecPlanesMensuales}/${cleanMonthlyId}`);
    }
  }

  const monthlySnap = await getDoc(monthlyRef);
  if (monthlySnap.exists()) {
    const existingPeriodId = periodIdFromRawData(monthlySnap.data() as Record<string, unknown>);
    await assertPeriodsOpenBatchDb('electricidad', [existingPeriodId]);
  }
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    ...cleanServiceIds.map(
      (cleanId) => (batch: ReturnType<typeof writeBatch>) =>
        batch.delete(doc(db, COL.elecPlanesServicios, cleanId))
    ),
    (batch) => batch.delete(monthlyRef),
  ];
  await commitInChunks(ops, COL.elecPlanesMensuales);
}

// ============================================================================
// 3. DISTRIBUCIONES DE COMBUSTIBLE
// ============================================================================

export async function fetchDistribucionesDb(): Promise<DistribucionesPersistedState> {
  const [plans, assignments, distributions, details, otherSupplies, cfgSnap] = await Promise.all([
    fetchList(COL.distPlanes, (id, r): FuelPlanRecord => ({
      id: String(r.id ?? id),
      codigo: String(r.codigo ?? ''),
      nombre: String(r.nombre ?? ''),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      combustibleId: String(r.combustibleId ?? ''),
      cantidadPlanificadaLitros: Number(r.cantidadPlanificadaLitros ?? 0),
      importePlanificadoCup: Number(r.importePlanificadoCup ?? 0),
      estado: r.estado as PlanStatus,
      observaciones: String(r.observaciones ?? ''),
      modificationHistory: Array.isArray(r.modificationHistory)
        ? (r.modificationHistory as PlanModificationLog[])
        : [],
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.distAsignaciones, (id, r): FuelAssignmentRecord => ({
      id: String(r.id ?? id),
      planId: String(r.planId ?? ''),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      tarjetaId: String(r.tarjetaId ?? ''),
      numeroTarjetaSnapshot: String(r.numeroTarjetaSnapshot ?? ''),
      vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
      choferId: r.choferId ? String(r.choferId) : null,
      combustibleId: String(r.combustibleId ?? ''),
      area: String(r.area ?? ''),
      cantidadAsignadaLitros: Number(r.cantidadAsignadaLitros ?? 0),
      importeAsignadoCup: Number(r.importeAsignadoCup ?? 0),
      estado: r.estado as AssignmentStatus,
      observaciones: String(r.observaciones ?? ''),
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.distDiarias, (id, r): DailyDistributionRecord => ({
      id: String(r.id ?? id),
      codigo: String(r.codigo ?? ''),
      fecha: String(r.fecha ?? ''),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      codigoEntidad: String(r.codigoEntidad ?? ''),
      nombreEntidad: String(r.nombreEntidad ?? ''),
      aprobadoPor: String(r.aprobadoPor ?? ''),
      observaciones: String(r.observaciones ?? ''),
      estado: r.estado as DistributionDocStatus,
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.distDetalles, (id, r): DailyDistributionDetailRecord => ({
      id: String(r.id ?? id),
      distributionId: String(r.distributionId ?? ''),
      fecha: String(r.fecha ?? ''),
      tarjetaId: String(r.tarjetaId ?? ''),
      numeroTarjetaSnapshot: String(r.numeroTarjetaSnapshot ?? ''),
      vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
      choferId: r.choferId ? String(r.choferId) : null,
      combustibleId: String(r.combustibleId ?? ''),
      planId: r.planId ? String(r.planId) : null,
      assignmentId: r.assignmentId ? String(r.assignmentId) : null,
      sourceMovementId: r.sourceMovementId ? String(r.sourceMovementId) : null,
      numeroComprobante: String(r.numeroComprobante ?? ''),
      origen: r.origen as DistributionDetailOrigin,
      planLitros: Number(r.planLitros ?? 0),
      litros: Number(r.litros ?? 0),
      precioAplicado: Number(r.precioAplicado ?? 0),
      importeCup: Number(r.importeCup ?? 0),
      observaciones: String(r.observaciones ?? ''),
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.otrosAbast, (id, r): OtherFuelSupplyRecord => ({
      id: String(r.id ?? id),
      fecha: String(r.fecha ?? ''),
      combustibleId: String(r.combustibleId ?? ''),
      procedimiento: String(r.procedimiento ?? ''),
      documento: String(r.documento ?? ''),
      destino: String(r.destino ?? ''),
      litros: Number(r.litros ?? 0),
      precioAplicado: Number(r.precioAplicado ?? 0),
      importeCup: Number(r.importeCup ?? 0),
      observaciones: String(r.observaciones ?? ''),
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    (async () => {
      try {
        return await getDoc(doc(db, COL.distConfig, 'default'));
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `${COL.distConfig}/default`);
      }
    })(),
  ]);

  const defaultsAux = createInitialDistribucionesAuxiliary();
  const cfgRow = cfgSnap.exists() ? cfgSnap.data() : null;
  const auxiliary: DistribucionesAuxiliaryCatalogs = cfgRow
    ? {
        codigoEntidad: String(cfgRow.codigoEntidad ?? defaultsAux.codigoEntidad),
        nombreEntidad: String(cfgRow.nombreEntidad ?? defaultsAux.nombreEntidad),
        aprobadoPorDefault: String(cfgRow.aprobadoPorDefault ?? defaultsAux.aprobadoPorDefault),
        excluirTarjetasReservaEnDiaria: Boolean(cfgRow.excluirTarjetasReservaEnDiaria),
        excluirSinVehiculoOperativoEnDiaria: Boolean(cfgRow.excluirSinVehiculoOperativoEnDiaria),
        fuelSlotMappings:
          cfgRow.fuelSlotMappings && typeof cfgRow.fuelSlotMappings === 'object'
            ? (cfgRow.fuelSlotMappings as DistribucionesAuxiliaryCatalogs['fuelSlotMappings'])
            : defaultsAux.fuelSlotMappings,
        procedimientosAbastecimiento: Array.isArray(cfgRow.procedimientosAbastecimiento)
          ? (cfgRow.procedimientosAbastecimiento as string[])
          : defaultsAux.procedimientosAbastecimiento,
      }
    : defaultsAux;

  plans.sort((a, b) => b.year - a.year || b.month - a.month);
  assignments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  distributions.sort((a, b) => b.fecha.localeCompare(a.fecha));
  details.sort((a, b) => a.fecha.localeCompare(b.fecha));
  otherSupplies.sort((a, b) => b.fecha.localeCompare(a.fecha));

  return {
    version: 1,
    plans,
    assignments,
    distributions,
    details,
    otherSupplies,
    auxiliary,
  };
}

function buildPlanDoc(record: FuelPlanRecord): FuelPlanRecord {
  return {
    id: sanitizeDocId(record.id),
    codigo: clampStr(record.codigo, 60),
    nombre: clampStr(record.nombre, 160),
    year: Number(record.year),
    month: Number(record.month),
    combustibleId: sanitizeDocId(record.combustibleId),
    cantidadPlanificadaLitros: nonNegativeNum(record.cantidadPlanificadaLitros),
    importePlanificadoCup: nonNegativeNum(record.importePlanificadoCup),
    estado: record.estado,
    observaciones: clampStr(record.observaciones, 500),
    modificationHistory: (record.modificationHistory ?? []).slice(-200),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };
}

function buildAssignmentDoc(record: FuelAssignmentRecord): FuelAssignmentRecord {
  return {
    id: sanitizeDocId(record.id),
    planId: sanitizeDocId(record.planId),
    year: Number(record.year),
    month: Number(record.month),
    tarjetaId: sanitizeDocId(record.tarjetaId),
    numeroTarjetaSnapshot: clampStr(record.numeroTarjetaSnapshot, 60),
    vehiculoId: record.vehiculoId ? sanitizeDocId(record.vehiculoId) : null,
    choferId: record.choferId ? sanitizeDocId(record.choferId) : null,
    combustibleId: sanitizeDocId(record.combustibleId),
    area: clampStr(record.area, 120),
    cantidadAsignadaLitros: nonNegativeNum(record.cantidadAsignadaLitros),
    importeAsignadoCup: nonNegativeNum(record.importeAsignadoCup),
    estado: record.estado,
    observaciones: clampStr(record.observaciones, 500),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };
}

function buildDistributionDoc(record: DailyDistributionRecord): DailyDistributionRecord {
  return {
    id: sanitizeDocId(record.id),
    codigo: clampStr(record.codigo, 60),
    fecha: clampStr(record.fecha, 20),
    year: Number(record.year),
    month: Number(record.month),
    codigoEntidad: clampStr(record.codigoEntidad, 60),
    nombreEntidad: clampStr(record.nombreEntidad, 160),
    aprobadoPor: clampStr(record.aprobadoPor, 150),
    observaciones: clampStr(record.observaciones, 500),
    estado: record.estado,
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };
}

function buildDetailDoc(record: DailyDistributionDetailRecord): DailyDistributionDetailRecord {
  return {
    id: sanitizeDocId(record.id),
    distributionId: sanitizeDocId(record.distributionId),
    fecha: clampStr(record.fecha, 20),
    tarjetaId: sanitizeDocId(record.tarjetaId),
    numeroTarjetaSnapshot: clampStr(record.numeroTarjetaSnapshot, 60),
    vehiculoId: record.vehiculoId ? sanitizeDocId(record.vehiculoId) : null,
    choferId: record.choferId ? sanitizeDocId(record.choferId) : null,
    combustibleId: sanitizeDocId(record.combustibleId),
    planId: record.planId ? sanitizeDocId(record.planId) : null,
    assignmentId: record.assignmentId ? sanitizeDocId(record.assignmentId) : null,
    sourceMovementId: record.sourceMovementId ? sanitizeDocId(record.sourceMovementId) : null,
    numeroComprobante: clampStr(record.numeroComprobante, 80),
    origen: record.origen,
    planLitros: nonNegativeNum(record.planLitros),
    litros: nonNegativeNum(record.litros),
    precioAplicado: nonNegativeNum(record.precioAplicado),
    importeCup: nonNegativeNum(record.importeCup),
    observaciones: clampStr(record.observaciones, 500),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };
}

export async function upsertPlanDb(record: FuelPlanRecord): Promise<void> {
  const payload = buildPlanDoc(record);
  await runDocWriteWithPeriodLock(
    COL.distPlanes,
    payload.id,
    'distribuciones',
    buildAccountingPeriodId(payload.year, payload.month),
    payload
  );
}

export async function deletePlanDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.distPlanes, docId, 'distribuciones');
}

export async function upsertAssignmentDb(record: FuelAssignmentRecord): Promise<void> {
  const payload = buildAssignmentDoc(record);
  await runDocWriteWithPeriodLock(
    COL.distAsignaciones,
    payload.id,
    'distribuciones',
    buildAccountingPeriodId(payload.year, payload.month),
    payload
  );
}

export async function deleteAssignmentDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.distAsignaciones, docId, 'distribuciones');
}

export async function upsertDailyDistributionWithDetailsDb(
  distribution: DailyDistributionRecord,
  detailsToUpsert: DailyDistributionDetailRecord[]
): Promise<void> {
  const distDoc = buildDistributionDoc(distribution);
  const distRef = doc(db, COL.distDiarias, distDoc.id);
  const periodId =
    extractPeriodIdFromDate(distDoc.fecha) ?? buildAccountingPeriodId(distDoc.year, distDoc.month);
  const detDocs = detailsToUpsert.map(buildDetailDoc);
  const detailPeriodIds = detDocs
    .map((d) => extractPeriodIdFromDate(d.fecha))
    .filter((id): id is string => Boolean(id));
  const uniquePeriods = Array.from(new Set([periodId, ...detailPeriodIds]));

  if (detDocs.length < 400 && uniquePeriods.length <= 5) {
    try {
      await runTransaction(db, async (tx) => {
        const existingDistSnap = await tx.get(distRef);
        const existingDistPeriod = existingDistSnap.exists()
          ? periodIdFromRawData(existingDistSnap.data() as Record<string, unknown>)
          : null;
        const periodsToCheck = Array.from(
          new Set([
            ...uniquePeriods,
            ...(existingDistPeriod ? [existingDistPeriod] : []),
          ])
        );
        for (const pId of periodsToCheck) {
          await assertPeriodOpenInTransaction(tx, 'distribuciones', pId);
        }

        if (detDocs.length === 0 || !existingDistSnap.exists()) {
          tx.set(distRef, distDoc);
        }
        detDocs.forEach((detDoc) => {
          tx.set(doc(db, COL.distDetalles, detDoc.id), detDoc);
        });
      });
      return;
    } catch (error) {
      if (isLockedPeriodError(error)) throw error;
      handleFirestoreError(error, OperationType.WRITE, `${COL.distDiarias}/${distDoc.id}`);
    }
  }

  await assertPeriodsOpenBatchDb('distribuciones', uniquePeriods);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  if (detDocs.length > 0) {
    try {
      const existingDistSnap = await getDoc(distRef);
      if (!existingDistSnap.exists()) {
        ops.push((batch) => batch.set(distRef, distDoc));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${COL.distDiarias}/${distDoc.id}`);
    }
  } else {
    ops.push((batch) => batch.set(distRef, distDoc));
  }

  detDocs.forEach((detDoc) => {
    ops.push((batch) => batch.set(doc(db, COL.distDetalles, detDoc.id), detDoc));
  });

  await commitInChunks(ops, `${COL.distDiarias}/${distDoc.id}`);
}

export async function deleteDistributionDetailDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.distDetalles, docId, 'distribuciones');
}

export async function upsertOtherSupplyDb(record: OtherFuelSupplyRecord): Promise<void> {
  const id = sanitizeDocId(record.id);
  const payload: OtherFuelSupplyRecord = {
    id,
    fecha: clampStr(record.fecha, 20),
    combustibleId: sanitizeDocId(record.combustibleId),
    procedimiento: clampStr(record.procedimiento, 120),
    documento: clampStr(record.documento, 100),
    destino: clampStr(record.destino, 160),
    litros: nonNegativeNum(record.litros),
    precioAplicado: nonNegativeNum(record.precioAplicado),
    importeCup: nonNegativeNum(record.importeCup),
    observaciones: clampStr(record.observaciones, 500),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };

  await runDocWriteWithPeriodLock(
    COL.otrosAbast,
    id,
    'distribuciones',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function deleteOtherSupplyDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.otrosAbast, docId, 'distribuciones');
}

export async function saveDistribucionesAuxDb(
  auxiliary: DistribucionesAuxiliaryCatalogs
): Promise<void> {
  const payload = {
    id: 'default',
    codigoEntidad: clampStr(auxiliary.codigoEntidad, 60),
    nombreEntidad: clampStr(auxiliary.nombreEntidad, 160),
    aprobadoPorDefault: clampStr(auxiliary.aprobadoPorDefault, 150),
    excluirTarjetasReservaEnDiaria: Boolean(auxiliary.excluirTarjetasReservaEnDiaria),
    excluirSinVehiculoOperativoEnDiaria: Boolean(auxiliary.excluirSinVehiculoOperativoEnDiaria),
    fuelSlotMappings: auxiliary.fuelSlotMappings ?? {},
    procedimientosAbastecimiento: (auxiliary.procedimientosAbastecimiento ?? [])
      .map((s) => clampStr(s, 120))
      .slice(0, 50),
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, COL.distConfig, 'default'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL.distConfig}/default`);
  }
}

export async function importDistribucionesBatchDb(batchData: {
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  distributions: DailyDistributionRecord[];
  details: DailyDistributionDetailRecord[];
}): Promise<void> {
  const periodIds: Array<string | null> = [
    ...batchData.plans.map((p) => buildAccountingPeriodId(p.year, p.month)),
    ...batchData.assignments.map((a) => buildAccountingPeriodId(a.year, a.month)),
    ...batchData.distributions.map(
      (dist) => extractPeriodIdFromDate(dist.fecha) ?? buildAccountingPeriodId(dist.year, dist.month)
    ),
    ...batchData.details.map((det) => extractPeriodIdFromDate(det.fecha)),
  ];
  await assertPeriodsOpenBatchDb('distribuciones', periodIds);

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
    ...batchData.plans.map((p) => {
      const d = buildPlanDoc(p);
      return (b: ReturnType<typeof writeBatch>) => b.set(doc(db, COL.distPlanes, d.id), d);
    }),
    ...batchData.assignments.map((a) => {
      const d = buildAssignmentDoc(a);
      return (b: ReturnType<typeof writeBatch>) => b.set(doc(db, COL.distAsignaciones, d.id), d);
    }),
    ...batchData.distributions.map((dist) => {
      const d = buildDistributionDoc(dist);
      return (b: ReturnType<typeof writeBatch>) => b.set(doc(db, COL.distDiarias, d.id), d);
    }),
    ...batchData.details.map((det) => {
      const d = buildDetailDoc(det);
      return (b: ReturnType<typeof writeBatch>) => b.set(doc(db, COL.distDetalles, d.id), d);
    }),
  ];

  await commitInChunks(ops, COL.distPlanes);
}

// ============================================================================
// 4. GRUPO ELECTRÓGENO (GEE)
// ============================================================================

export async function fetchGrupoElectrogenoDb(): Promise<GrupoElectrogenoPersistedState> {
  const [generators, operationTypes, operations, uneMonthly] = await Promise.all([
    fetchList(COL.geeGeneradores, (id, r): GeneratorRecord => ({
      id: String(r.id ?? id),
      provincia: String(r.provincia ?? ''),
      municipio: String(r.municipio ?? ''),
      organismo: String(r.organismo ?? ''),
      empresa: String(r.empresa ?? ''),
      entidadObjetivo: String(r.entidadObjetivo ?? ''),
      marca: String(r.marca ?? ''),
      capacidadKva: Number(r.capacidadKva ?? 0),
      idgee: String(r.idgee ?? ''),
      estado: r.estado as GeneratorRecord['estado'],
      tarjetaId:
        typeof r.tarjetaId === 'string' && r.tarjetaId.trim().length > 0
          ? r.tarjetaId.trim()
          : null,
      parameters: (r.parameters ?? {}) as GeneratorParameters,
      parameterHistory: Array.isArray(r.parameterHistory)
        ? (r.parameterHistory as ParameterChangeHistoryEntry[])
        : [],
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.geeTiposOp, (id, r): OperationTypeConfig => ({
      codigo: String(r.codigo ?? id),
      descripcion: String(r.descripcion ?? ''),
      protectedCode: Boolean(r.protectedCode),
    })),
    fetchList(COL.geeOperaciones, (id, r): GeneratorOperationRecord => ({
      id: String(r.id ?? id),
      generatorId: String(r.generatorId ?? ''),
      fecha: String(r.fecha ?? ''),
      tipoOperacion: String(r.tipoOperacion ?? ''),
      horaInicial: String(r.horaInicial ?? ''),
      horaFinal: String(r.horaFinal ?? ''),
      horometroInicial: Number(r.horometroInicial ?? 0),
      horometroFinal: Number(r.horometroFinal ?? 0),
      combustibleAbastecido: Number(r.combustibleAbastecido ?? 0),
      combustibleConsumido: Number(r.combustibleConsumido ?? 0),
      existenciaInicialManual:
        r.existenciaInicialManual === null || r.existenciaInicialManual === undefined
          ? null
          : Number(r.existenciaInicialManual),
      coeficienteEnergiaAplicado: Number(r.coeficienteEnergiaAplicado ?? 0),
      observaciones: String(r.observaciones ?? ''),
      firmaSupervisor: String(r.firmaSupervisor ?? ''),
      createdAt: String(r.createdAt ?? ''),
      createdBy: String(r.createdBy ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
    fetchList(COL.geeUneMensual, (id, r): GeneratorUneMonthlyRecord => ({
      id: String(r.id ?? id),
      generatorId: String(r.generatorId ?? ''),
      year: Number(r.year ?? new Date().getFullYear()),
      month: Number(r.month ?? 1),
      combustibleCertificadoUne: Number(r.combustibleCertificadoUne ?? 0),
      observaciones: String(r.observaciones ?? ''),
      updatedAt: String(r.updatedAt ?? ''),
      updatedBy: String(r.updatedBy ?? ''),
    })),
  ]);

  generators.sort((a, b) => a.idgee.localeCompare(b.idgee, 'es'));
  operationTypes.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es'));
  operations.sort((a, b) => a.fecha.localeCompare(b.fecha));
  uneMonthly.sort((a, b) => b.year - a.year || b.month - a.month);

  return {
    version: 1,
    anexo1Seed2026Applied: true,
    anexo1TimeSync2026Applied: true,
    generators,
    operationTypes,
    operations,
    uneMonthly,
  };
}

export async function upsertGeneratorDb(record: GeneratorRecord): Promise<void> {
  const id = sanitizeDocId(record.id);
  const payload: GeneratorRecord = {
    id,
    provincia: clampStr(record.provincia, 80),
    municipio: clampStr(record.municipio, 80),
    organismo: clampStr(record.organismo, 120),
    empresa: clampStr(record.empresa, 120),
    entidadObjetivo: clampStr(record.entidadObjetivo, 120),
    marca: clampStr(record.marca, 80),
    capacidadKva: nonNegativeNum(record.capacidadKva),
    idgee: clampStr(record.idgee, 60),
    estado: record.estado,
    tarjetaId: clampOptStr(record.tarjetaId, 128),
    parameters: record.parameters,
    parameterHistory: (record.parameterHistory ?? []).slice(-200),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };

  try {
    await setDoc(doc(db, COL.geeGeneradores, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL.geeGeneradores}/${id}`);
  }
}

export async function ensureGeneratorExistsDb(record: GeneratorRecord): Promise<void> {
  const id = sanitizeDocId(record.id);
  const ref = doc(db, COL.geeGeneradores, id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await upsertGeneratorDb(record);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COL.geeGeneradores}/${id}`);
  }
}

export async function upsertOperationTypeDb(record: OperationTypeConfig): Promise<void> {
  const cleanCode = sanitizeDocId(record.codigo);
  const payload: OperationTypeConfig = {
    codigo: cleanCode,
    descripcion: clampStr(record.descripcion, 200),
    protectedCode: Boolean(record.protectedCode),
  };

  try {
    await setDoc(doc(db, COL.geeTiposOp, cleanCode), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COL.geeTiposOp}/${cleanCode}`);
  }
}

function buildGeeOperationDoc(record: GeneratorOperationRecord): GeneratorOperationRecord {
  return {
    id: sanitizeDocId(record.id),
    generatorId: sanitizeDocId(record.generatorId),
    fecha: clampStr(record.fecha, 20),
    tipoOperacion: clampStr(record.tipoOperacion.trim(), 40),
    horaInicial: clampStr(record.horaInicial, 16),
    horaFinal: clampStr(record.horaFinal, 16),
    horometroInicial: nonNegativeNum(record.horometroInicial),
    horometroFinal: nonNegativeNum(record.horometroFinal),
    combustibleAbastecido: nonNegativeNum(record.combustibleAbastecido),
    combustibleConsumido: nonNegativeNum(record.combustibleConsumido),
    existenciaInicialManual:
      record.existenciaInicialManual === null || record.existenciaInicialManual === undefined
        ? null
        : Number(record.existenciaInicialManual),
    coeficienteEnergiaAplicado: nonNegativeNum(record.coeficienteEnergiaAplicado),
    observaciones: clampStr(record.observaciones, 500),
    firmaSupervisor: clampStr(record.firmaSupervisor, 150),
    createdAt: clampStr(record.createdAt, 64),
    createdBy: clampStr(record.createdBy, 150),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };
}

export async function upsertGeneratorOperationDb(record: GeneratorOperationRecord): Promise<void> {
  const payload = buildGeeOperationDoc(record);
  await runDocWriteWithPeriodLock(
    COL.geeOperaciones,
    payload.id,
    'grupo_electrogeno',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function upsertGeneratorOperationsBatchDb(
  records: GeneratorOperationRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map(buildGeeOperationDoc);
  await assertPeriodsOpenBatchDb(
    'grupo_electrogeno',
    payloads.map((p) => extractPeriodIdFromDate(p.fecha))
  );
  const ops = payloads.map(
    (docData) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.geeOperaciones, docData.id), docData)
  );
  await commitInChunks(ops, COL.geeOperaciones);
}

export async function deleteGeneratorOperationDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.geeOperaciones, docId, 'grupo_electrogeno');
}

export async function upsertUneMonthlyDb(record: GeneratorUneMonthlyRecord): Promise<void> {
  const id = sanitizeDocId(record.id);
  const payload: GeneratorUneMonthlyRecord = {
    id,
    generatorId: sanitizeDocId(record.generatorId),
    year: Number(record.year),
    month: Number(record.month),
    combustibleCertificadoUne: nonNegativeNum(record.combustibleCertificadoUne),
    observaciones: clampStr(record.observaciones ?? '', 500),
    updatedAt: clampStr(record.updatedAt, 64),
    updatedBy: clampStr(record.updatedBy, 150),
  };

  await runDocWriteWithPeriodLock(
    COL.geeUneMensual,
    id,
    'grupo_electrogeno',
    buildAccountingPeriodId(payload.year, payload.month),
    payload
  );
}

// ============================================================================
// 4B. OPERACIONES (REGISTRO DIARIO DE HORAS DE BOMBEO)
// ============================================================================

function mapOperacionBombeoDoc(id: string, r: Record<string, unknown>): OperacionBombeoRecord {
  const rawHours = Number(r.horasBombeo ?? 0);
  const horasBombeo = Number.isFinite(rawHours)
    ? Math.max(0, Math.min(24, Math.round((rawHours + Number.EPSILON) * 100) / 100))
    : 0;
  return {
    id: String(r.id ?? id),
    servicioId: String(r.servicioId ?? ''),
    fecha: String(r.fecha ?? ''),
    horasBombeo,
    observaciones: String(r.observaciones ?? ''),
    createdAt: String(r.createdAt ?? ''),
    ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
    ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
    ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
  };
}

function buildOperacionBombeoDoc(
  record: OperacionBombeoRecord,
  actorName?: string
): OperacionBombeoRecord {
  const nowIso = new Date().toISOString();
  const actor = resolveOpActorName(actorName);
  const cleanCreatedBy = record.createdBy?.trim() ? clampStr(record.createdBy, 150) : '';
  const clampedHours = Math.max(0, Math.min(24, nonNegativeNum(record.horasBombeo)));
  return {
    id: sanitizeDocId(record.id),
    servicioId: sanitizeDocId(record.servicioId),
    fecha: clampStr(record.fecha, 10),
    horasBombeo: clampedHours,
    observaciones: clampStr(record.observaciones, 500),
    createdAt: clampStr(record.createdAt?.trim() || nowIso, 64),
    ...(cleanCreatedBy ? { createdBy: cleanCreatedBy } : {}),
    updatedAt: clampStr(record.updatedAt?.trim() || nowIso, 64),
    updatedBy: clampStr(record.updatedBy?.trim() || actor, 150),
  };
}

export async function fetchOperacionesBombeoDb(): Promise<OperacionBombeoRecord[]> {
  const records = await fetchList(
    COL.operacionesBombeo,
    mapOperacionBombeoDoc,
    10000
  );
  records.sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    return byDate !== 0 ? byDate : a.createdAt.localeCompare(b.createdAt);
  });
  return records;
}

export async function upsertOperacionBombeoDb(
  record: OperacionBombeoRecord,
  actorName?: string
): Promise<void> {
  const payload = buildOperacionBombeoDoc(record, actorName);
  await runDocWriteWithPeriodLock(
    COL.operacionesBombeo,
    payload.id,
    'operaciones',
    extractPeriodIdFromDate(payload.fecha),
    payload
  );
}

export async function upsertOperacionesBombeoBatchDb(
  records: OperacionBombeoRecord[],
  actorName?: string
): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map((record) => buildOperacionBombeoDoc(record, actorName));
  await assertPeriodsOpenBatchDb(
    'operaciones',
    payloads.map((p) => extractPeriodIdFromDate(p.fecha))
  );
  const ops = payloads.map(
    (payload) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.operacionesBombeo, payload.id), payload)
  );
  await commitInChunks(ops, COL.operacionesBombeo);
}

export async function deleteOperacionBombeoDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await runDocDeleteWithPeriodLock(COL.operacionesBombeo, docId, 'operaciones');
}

function mapEficienciaHistoryEntry(raw: unknown): EficienciaMotorHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const effNew = Number(r.eficienciaNuevaPct ?? 0);
  const effPrev =
    r.eficienciaAnteriorPct === null || r.eficienciaAnteriorPct === undefined
      ? null
      : Number(r.eficienciaAnteriorPct);
  const potNew = Number(r.potenciaKwNueva ?? 0);
  const potPrev =
    r.potenciaKwAnterior === null || r.potenciaKwAnterior === undefined
      ? null
      : Number(r.potenciaKwAnterior);
  return {
    id: clampStr(String(r.id ?? ''), 128) || 'efh',
    fecha: clampStr(String(r.fecha ?? ''), 10),
    eficienciaAnteriorPct:
      effPrev !== null && Number.isFinite(effPrev)
        ? Math.max(0, Math.min(100, effPrev))
        : null,
    eficienciaNuevaPct: Number.isFinite(effNew)
      ? Math.max(0, Math.min(100, effNew))
      : 0,
    potenciaKwAnterior:
      potPrev !== null && Number.isFinite(potPrev)
        ? Math.max(0, Math.min(100000, potPrev))
        : null,
    potenciaKwNueva: Number.isFinite(potNew)
      ? Math.max(0, Math.min(100000, potNew))
      : 0,
    motivo: clampStr(String(r.motivo ?? ''), 300),
    changedAt: clampStr(String(r.changedAt ?? ''), 64),
    changedBy: clampStr(String(r.changedBy ?? ''), 150),
  };
}

function mapOperacionEstacionConfigDoc(
  id: string,
  r: Record<string, unknown>
): OperacionEstacionConfigRecord {
  const rawPot = Number(r.potenciaKw ?? 0);
  const rawEff = Number(r.eficienciaMotorPct ?? 0);
  const rawHistory = Array.isArray(r.historialEficiencia) ? r.historialEficiencia : [];
  const historialEficiencia = rawHistory
    .map(mapEficienciaHistoryEntry)
    .filter((item): item is EficienciaMotorHistoryEntry => item !== null)
    .sort((a, b) => {
      const byDate = a.fecha.localeCompare(b.fecha);
      return byDate !== 0 ? byDate : a.changedAt.localeCompare(b.changedAt);
    });

  return {
    id: String(r.id ?? id),
    servicioId: String(r.servicioId ?? id),
    potenciaKw: Number.isFinite(rawPot)
      ? Math.max(0, Math.min(100000, Math.round((rawPot + Number.EPSILON) * 100) / 100))
      : 0,
    eficienciaMotorPct: Number.isFinite(rawEff)
      ? Math.max(0, Math.min(100, Math.round((rawEff + Number.EPSILON) * 100) / 100))
      : 0,
    fechaEficiencia: String(r.fechaEficiencia ?? ''),
    historialEficiencia,
    observaciones: String(r.observaciones ?? ''),
    createdAt: String(r.createdAt ?? ''),
    createdBy: String(r.createdBy ?? ''),
    updatedAt: String(r.updatedAt ?? ''),
    updatedBy: String(r.updatedBy ?? ''),
  };
}

function buildOperacionEstacionConfigDoc(
  record: OperacionEstacionConfigRecord,
  actorName?: string
): OperacionEstacionConfigRecord {
  const nowIso = new Date().toISOString();
  const actor = resolveOpActorName(actorName);
  const servicioId = sanitizeDocId(record.servicioId || record.id);
  const cleanHistory = (record.historialEficiencia ?? [])
    .slice(-200)
    .map((entry): EficienciaMotorHistoryEntry => ({
      id: sanitizeDocId(entry.id),
      fecha: clampStr(entry.fecha, 10),
      eficienciaAnteriorPct:
        entry.eficienciaAnteriorPct === null || entry.eficienciaAnteriorPct === undefined
          ? null
          : Math.max(0, Math.min(100, nonNegativeNum(entry.eficienciaAnteriorPct))),
      eficienciaNuevaPct: Math.max(0, Math.min(100, nonNegativeNum(entry.eficienciaNuevaPct))),
      potenciaKwAnterior:
        entry.potenciaKwAnterior === null || entry.potenciaKwAnterior === undefined
          ? null
          : Math.max(0, Math.min(100000, nonNegativeNum(entry.potenciaKwAnterior))),
      potenciaKwNueva: Math.max(0, Math.min(100000, nonNegativeNum(entry.potenciaKwNueva))),
      motivo: clampStr(entry.motivo, 300),
      changedAt: clampStr(entry.changedAt || nowIso, 64),
      changedBy: clampStr(entry.changedBy || actor, 150),
    }));

  return {
    id: servicioId,
    servicioId,
    potenciaKw: Math.max(0, Math.min(100000, nonNegativeNum(record.potenciaKw))),
    eficienciaMotorPct: Math.max(0, Math.min(100, nonNegativeNum(record.eficienciaMotorPct))),
    fechaEficiencia: clampStr(record.fechaEficiencia, 10),
    historialEficiencia: cleanHistory,
    observaciones: clampStr(record.observaciones, 500),
    createdAt: clampStr(record.createdAt || nowIso, 64),
    createdBy: clampStr(record.createdBy || actor, 150),
    updatedAt: clampStr(record.updatedAt || nowIso, 64),
    updatedBy: clampStr(record.updatedBy || actor, 150),
  };
}

export async function fetchOperacionesEstacionesConfigDb(): Promise<
  OperacionEstacionConfigRecord[]
> {
  return fetchList(
    COL.operacionesEstacionesConfig,
    mapOperacionEstacionConfigDoc,
    1000
  );
}

export async function upsertOperacionesEstacionesConfigBatchDb(
  records: OperacionEstacionConfigRecord[],
  actorName?: string
): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map((r) => buildOperacionEstacionConfigDoc(r, actorName));
  const ops = payloads.map(
    (payload) => (batch: ReturnType<typeof writeBatch>) =>
      batch.set(doc(db, COL.operacionesEstacionesConfig, payload.id), payload)
  );
  await commitInChunks(ops, COL.operacionesEstacionesConfig);
}

// ============================================================================
// 5. SUSCRIPCIONES EN TIEMPO REAL (MULTI-USUARIO)
// ============================================================================

export function subscribeCombustibleDb(
  onFuelMovements: (list: FuelMovementRecord[]) => void,
  onFincimexMovements: (list: FincimexMovementRecord[]) => void
): Unsubscribe {
  const unsubFuel = onSnapshot(
    query(collection(db, COL.movCombustible), limit(2000)),
    (snap) => {
      const list = snap.docs
        .map((d): FuelMovementRecord => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            fecha: String(r.fecha ?? ''),
            hora: r.hora ? String(r.hora) : '',
            createdAt: String(r.createdAt ?? ''),
            tarjetaId: String(r.tarjetaId ?? ''),
            vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
            choferId: r.choferId ? String(r.choferId) : null,
            combustibleId: String(r.combustibleId ?? ''),
            numeroComprobante: String(r.numeroComprobante ?? ''),
            tipoOperacion: r.tipoOperacion as FuelOperationType,
            litros: Number(r.litros ?? 0),
            precioAplicado: Number(r.precioAplicado ?? 0),
            importeCup: Number(r.importeCup ?? 0),
            observaciones: String(r.observaciones ?? ''),
            ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
            ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
            ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
          };
        })
        .sort((a, b) => {
          const d = a.fecha.localeCompare(b.fecha);
          if (d !== 0) return d;
          if (a.hora && b.hora && a.hora !== b.hora) return a.hora.localeCompare(b.hora);
          return a.createdAt.localeCompare(b.createdAt);
        });
      onFuelMovements(list);
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.movCombustible)
  );

  const unsubFincimex = onSnapshot(
    query(collection(db, COL.movFincimex), limit(2000)),
    (snap) => {
      const list = snap.docs
        .map((d): FincimexMovementRecord => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            cuentaId: String(r.cuentaId ?? ''),
            fecha: String(r.fecha ?? ''),
            createdAt: String(r.createdAt ?? ''),
            documento: String(r.documento ?? ''),
            debito: Number(r.debito ?? 0),
            credito: Number(r.credito ?? 0),
            enganchePos: Number(r.enganchePos ?? 0),
            devoluciones: Number(r.devoluciones ?? 0),
            otrasEntradas: Number(r.otrasEntradas ?? 0),
            otrasSalidas: Number(r.otrasSalidas ?? 0),
            observaciones: String(r.observaciones ?? ''),
            ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
            ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
            ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
          };
        })
        .sort((a, b) => {
          const d = a.fecha.localeCompare(b.fecha);
          return d !== 0 ? d : a.createdAt.localeCompare(b.createdAt);
        });
      onFincimexMovements(list);
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.movFincimex)
  );

  return () => {
    unsubFuel();
    unsubFincimex();
  };
}

export function subscribeElectricidadDb(
  onReadings: (list: AutolecturaRecord[]) => void,
  onPlanesPatch: (patch: Partial<ElectricidadPlanesPersistedState>) => void
): Unsubscribe {
  const unsubAuto = onSnapshot(
    query(collection(db, COL.autolecturas), limit(10000)),
    (snap) => {
      const list = snap.docs
        .map((d): AutolecturaRecord => {
          const r = d.data();
          const rawOrigin = String(r.estadoMetroOrigen ?? '');
          const estadoMetroOrigen =
            rawOrigin === 'operativo' ||
            rawOrigin === 'defectuoso' ||
            rawOrigin === 'no_metrado' ||
            rawOrigin === 'sin_servicio'
              ? rawOrigin
              : undefined;
          return {
            id: String(r.id ?? d.id),
            servicioId: String(r.servicioId ?? ''),
            fecha: String(r.fecha ?? ''),
            createdAt: String(r.createdAt ?? ''),
            lecturaPico: Number(r.lecturaPico ?? 0),
            lecturaDia: Number(r.lecturaDia ?? 0),
            lecturaMadrugada: Number(r.lecturaMadrugada ?? 0),
            lecturaReactivo: Number(r.lecturaReactivo ?? 0),
            observaciones: String(r.observaciones ?? ''),
            ...(r.autoGenerada === true ? { autoGenerada: true } : {}),
            ...(estadoMetroOrigen ? { estadoMetroOrigen } : {}),
            ...(r.cambioMetro === true ? { cambioMetro: true } : {}),
            ...(r.numeroMetro ? { numeroMetro: String(r.numeroMetro) } : {}),
            ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}),
            ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
            ...(r.updatedBy ? { updatedBy: String(r.updatedBy) } : {}),
          };
        })
        .sort((a, b) => {
          const d = a.fecha.localeCompare(b.fecha);
          return d !== 0 ? d : a.createdAt.localeCompare(b.createdAt);
        });
      onReadings(list);
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.autolecturas)
  );

  const unsubMonthly = onSnapshot(
    query(collection(db, COL.elecPlanesMensuales), limit(2000)),
    (snap) => {
      const monthlyPlans = snap.docs
        .map((d): ElectricidadPlanMensualRecord => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            year: Number(r.year ?? new Date().getFullYear()),
            month: Number(r.month ?? 1),
            planMensualAsignado: Number(r.planMensualAsignado ?? 0),
            organismo: String(r.organismo ?? ''),
            observaciones: String(r.observaciones ?? ''),
            createdAt: String(r.createdAt ?? ''),
            createdBy: String(r.createdBy ?? ''),
            updatedAt: String(r.updatedAt ?? ''),
            updatedBy: String(r.updatedBy ?? ''),
          };
        })
        .sort((a, b) => b.year - a.year || b.month - a.month);
      onPlanesPatch({ monthlyPlans });
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.elecPlanesMensuales)
  );

  const unsubServicePlans = onSnapshot(
    query(collection(db, COL.elecPlanesServicios), limit(2000)),
    (snap) => {
      const servicePlans = snap.docs
        .map((d): ElectricidadPlanServicioRecord => {
          const r = d.data();
          return {
            id: String(r.id ?? d.id),
            planMensualId: String(r.planMensualId ?? ''),
            servicioId: String(r.servicioId ?? ''),
            year: Number(r.year ?? new Date().getFullYear()),
            month: Number(r.month ?? 1),
            planDia: Number(r.planDia ?? 0),
            planPico: Number(r.planPico ?? 0),
            planTotal: Number(r.planTotal ?? 0),
            observaciones: String(r.observaciones ?? ''),
            updatedAt: String(r.updatedAt ?? ''),
            updatedBy: String(r.updatedBy ?? ''),
          };
        })
        .sort((a, b) => b.year - a.year || b.month - a.month || a.servicioId.localeCompare(b.servicioId));
      onPlanesPatch({ servicePlans });
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.elecPlanesServicios)
  );

  return () => {
    unsubAuto();
    unsubMonthly();
    unsubServicePlans();
  };
}

export function subscribeDistribucionesDb(
  onPatch: (patch: Partial<DistribucionesPersistedState>) => void
): Unsubscribe {
  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(db, COL.distPlanes), limit(2000)),
      (snap) => {
        const plans = snap.docs
          .map((d): FuelPlanRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              codigo: String(r.codigo ?? ''),
              nombre: String(r.nombre ?? ''),
              year: Number(r.year ?? new Date().getFullYear()),
              month: Number(r.month ?? 1),
              combustibleId: String(r.combustibleId ?? ''),
              cantidadPlanificadaLitros: Number(r.cantidadPlanificadaLitros ?? 0),
              importePlanificadoCup: Number(r.importePlanificadoCup ?? 0),
              estado: r.estado as PlanStatus,
              observaciones: String(r.observaciones ?? ''),
              modificationHistory: Array.isArray(r.modificationHistory)
                ? (r.modificationHistory as PlanModificationLog[])
                : [],
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => b.year - a.year || b.month - a.month);
        onPatch({ plans });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.distPlanes)
    ),
    onSnapshot(
      query(collection(db, COL.distAsignaciones), limit(2000)),
      (snap) => {
        const assignments = snap.docs
          .map((d): FuelAssignmentRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              planId: String(r.planId ?? ''),
              year: Number(r.year ?? new Date().getFullYear()),
              month: Number(r.month ?? 1),
              tarjetaId: String(r.tarjetaId ?? ''),
              numeroTarjetaSnapshot: String(r.numeroTarjetaSnapshot ?? ''),
              vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
              choferId: r.choferId ? String(r.choferId) : null,
              combustibleId: String(r.combustibleId ?? ''),
              area: String(r.area ?? ''),
              cantidadAsignadaLitros: Number(r.cantidadAsignadaLitros ?? 0),
              importeAsignadoCup: Number(r.importeAsignadoCup ?? 0),
              estado: r.estado as AssignmentStatus,
              observaciones: String(r.observaciones ?? ''),
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        onPatch({ assignments });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.distAsignaciones)
    ),
    onSnapshot(
      query(collection(db, COL.distDiarias), limit(2000)),
      (snap) => {
        const distributions = snap.docs
          .map((d): DailyDistributionRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              codigo: String(r.codigo ?? ''),
              fecha: String(r.fecha ?? ''),
              year: Number(r.year ?? new Date().getFullYear()),
              month: Number(r.month ?? 1),
              codigoEntidad: String(r.codigoEntidad ?? ''),
              nombreEntidad: String(r.nombreEntidad ?? ''),
              aprobadoPor: String(r.aprobadoPor ?? ''),
              observaciones: String(r.observaciones ?? ''),
              estado: r.estado as DistributionDocStatus,
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => b.fecha.localeCompare(a.fecha));
        onPatch({ distributions });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.distDiarias)
    ),
    onSnapshot(
      query(collection(db, COL.distDetalles), limit(2000)),
      (snap) => {
        const details = snap.docs
          .map((d): DailyDistributionDetailRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              distributionId: String(r.distributionId ?? ''),
              fecha: String(r.fecha ?? ''),
              tarjetaId: String(r.tarjetaId ?? ''),
              numeroTarjetaSnapshot: String(r.numeroTarjetaSnapshot ?? ''),
              vehiculoId: r.vehiculoId ? String(r.vehiculoId) : null,
              choferId: r.choferId ? String(r.choferId) : null,
              combustibleId: String(r.combustibleId ?? ''),
              planId: r.planId ? String(r.planId) : null,
              assignmentId: r.assignmentId ? String(r.assignmentId) : null,
              sourceMovementId: r.sourceMovementId ? String(r.sourceMovementId) : null,
              numeroComprobante: String(r.numeroComprobante ?? ''),
              origen: r.origen as DistributionDetailOrigin,
              planLitros: Number(r.planLitros ?? 0),
              litros: Number(r.litros ?? 0),
              precioAplicado: Number(r.precioAplicado ?? 0),
              importeCup: Number(r.importeCup ?? 0),
              observaciones: String(r.observaciones ?? ''),
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => a.fecha.localeCompare(b.fecha));
        onPatch({ details });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.distDetalles)
    ),
    onSnapshot(
      query(collection(db, COL.otrosAbast), limit(2000)),
      (snap) => {
        const otherSupplies = snap.docs
          .map((d): OtherFuelSupplyRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              fecha: String(r.fecha ?? ''),
              combustibleId: String(r.combustibleId ?? ''),
              procedimiento: String(r.procedimiento ?? ''),
              documento: String(r.documento ?? ''),
              destino: String(r.destino ?? ''),
              litros: Number(r.litros ?? 0),
              precioAplicado: Number(r.precioAplicado ?? 0),
              importeCup: Number(r.importeCup ?? 0),
              observaciones: String(r.observaciones ?? ''),
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => b.fecha.localeCompare(a.fecha));
        onPatch({ otherSupplies });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.otrosAbast)
    ),
    onSnapshot(
      doc(db, COL.distConfig, 'default'),
      (snap) => {
        const defaultsAux = createInitialDistribucionesAuxiliary();
        const cfgRow = snap.exists() ? snap.data() : null;
        const auxiliary: DistribucionesAuxiliaryCatalogs = cfgRow
          ? {
              codigoEntidad: String(cfgRow.codigoEntidad ?? defaultsAux.codigoEntidad),
              nombreEntidad: String(cfgRow.nombreEntidad ?? defaultsAux.nombreEntidad),
              aprobadoPorDefault: String(cfgRow.aprobadoPorDefault ?? defaultsAux.aprobadoPorDefault),
              excluirTarjetasReservaEnDiaria: Boolean(cfgRow.excluirTarjetasReservaEnDiaria),
              excluirSinVehiculoOperativoEnDiaria: Boolean(
                cfgRow.excluirSinVehiculoOperativoEnDiaria
              ),
              fuelSlotMappings:
                cfgRow.fuelSlotMappings && typeof cfgRow.fuelSlotMappings === 'object'
                  ? (cfgRow.fuelSlotMappings as DistribucionesAuxiliaryCatalogs['fuelSlotMappings'])
                  : defaultsAux.fuelSlotMappings,
              procedimientosAbastecimiento: Array.isArray(cfgRow.procedimientosAbastecimiento)
                ? (cfgRow.procedimientosAbastecimiento as string[])
                : defaultsAux.procedimientosAbastecimiento,
            }
          : defaultsAux;
        onPatch({ auxiliary });
      },
      (err) => logOperationalSnapshotError(err, OperationType.GET, `${COL.distConfig}/default`)
    ),
  ];

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export function subscribeGrupoElectrogenoDb(
  onPatch: (patch: Partial<GrupoElectrogenoPersistedState>) => void
): Unsubscribe {
  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(db, COL.geeGeneradores), limit(500)),
      (snap) => {
        const generators = snap.docs
          .map((d): GeneratorRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              provincia: String(r.provincia ?? ''),
              municipio: String(r.municipio ?? ''),
              organismo: String(r.organismo ?? ''),
              empresa: String(r.empresa ?? ''),
              entidadObjetivo: String(r.entidadObjetivo ?? ''),
              marca: String(r.marca ?? ''),
              capacidadKva: Number(r.capacidadKva ?? 0),
              idgee: String(r.idgee ?? ''),
              estado: r.estado as GeneratorRecord['estado'],
              tarjetaId:
                typeof r.tarjetaId === 'string' && r.tarjetaId.trim().length > 0
                  ? r.tarjetaId.trim()
                  : null,
              parameters: (r.parameters ?? {}) as GeneratorParameters,
              parameterHistory: Array.isArray(r.parameterHistory)
                ? (r.parameterHistory as ParameterChangeHistoryEntry[])
                : [],
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => a.idgee.localeCompare(b.idgee, 'es'));
        if (generators.length > 0) {
          onPatch({ generators });
        }
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.geeGeneradores)
    ),
    onSnapshot(
      query(collection(db, COL.geeTiposOp), limit(500)),
      (snap) => {
        const operationTypes = snap.docs
          .map((d): OperationTypeConfig => {
            const r = d.data();
            return {
              codigo: String(r.codigo ?? d.id),
              descripcion: String(r.descripcion ?? ''),
              protectedCode: Boolean(r.protectedCode),
            };
          })
          .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es'));
        if (operationTypes.length > 0) {
          onPatch({ operationTypes });
        }
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.geeTiposOp)
    ),
    onSnapshot(
      query(collection(db, COL.geeOperaciones), limit(2000)),
      (snap) => {
        const operations = snap.docs
          .map((d): GeneratorOperationRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              generatorId: String(r.generatorId ?? ''),
              fecha: String(r.fecha ?? ''),
              tipoOperacion: String(r.tipoOperacion ?? ''),
              horaInicial: String(r.horaInicial ?? ''),
              horaFinal: String(r.horaFinal ?? ''),
              horometroInicial: Number(r.horometroInicial ?? 0),
              horometroFinal: Number(r.horometroFinal ?? 0),
              combustibleAbastecido: Number(r.combustibleAbastecido ?? 0),
              combustibleConsumido: Number(r.combustibleConsumido ?? 0),
              existenciaInicialManual:
                r.existenciaInicialManual === null || r.existenciaInicialManual === undefined
                  ? null
                  : Number(r.existenciaInicialManual),
              coeficienteEnergiaAplicado: Number(r.coeficienteEnergiaAplicado ?? 0),
              observaciones: String(r.observaciones ?? ''),
              firmaSupervisor: String(r.firmaSupervisor ?? ''),
              createdAt: String(r.createdAt ?? ''),
              createdBy: String(r.createdBy ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => a.fecha.localeCompare(b.fecha));
        onPatch({ operations });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.geeOperaciones)
    ),
    onSnapshot(
      query(collection(db, COL.geeUneMensual), limit(2000)),
      (snap) => {
        const uneMonthly = snap.docs
          .map((d): GeneratorUneMonthlyRecord => {
            const r = d.data();
            return {
              id: String(r.id ?? d.id),
              generatorId: String(r.generatorId ?? ''),
              year: Number(r.year ?? new Date().getFullYear()),
              month: Number(r.month ?? 1),
              combustibleCertificadoUne: Number(r.combustibleCertificadoUne ?? 0),
              observaciones: String(r.observaciones ?? ''),
              updatedAt: String(r.updatedAt ?? ''),
              updatedBy: String(r.updatedBy ?? ''),
            };
          })
          .sort((a, b) => b.year - a.year || b.month - a.month);
        onPatch({ uneMonthly });
      },
      (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.geeUneMensual)
    ),
  ];

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export function subscribeOperacionesBombeoDb(
  onUpdate: (list: OperacionBombeoRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COL.operacionesBombeo), limit(10000)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapOperacionBombeoDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const byDate = a.fecha.localeCompare(b.fecha);
          return byDate !== 0 ? byDate : a.createdAt.localeCompare(b.createdAt);
        });
      onUpdate(list);
    },
    (err) => logOperationalSnapshotError(err, OperationType.LIST, COL.operacionesBombeo)
  );
}

export function subscribeOperacionesEstacionesConfigDb(
  onUpdate: (list: OperacionEstacionConfigRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COL.operacionesEstacionesConfig), limit(1000)),
    (snap) => {
      const list = snap.docs.map((d) =>
        mapOperacionEstacionConfigDoc(d.id, d.data() as Record<string, unknown>)
      );
      onUpdate(list);
    },
    (err) =>
      logOperationalSnapshotError(
        err,
        OperationType.LIST,
        COL.operacionesEstacionesConfig
      )
  );
}
