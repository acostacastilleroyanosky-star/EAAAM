import { supabase } from './supabaseClient';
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
import type { AutolecturaRecord } from '../types/electricidad';
import type {
  GeneratorOperationRecord,
  GeneratorParameters,
  GeneratorRecord,
  GeneratorUneMonthlyRecord,
  GrupoElectrogenoPersistedState,
  OperationTypeConfig,
  ParameterChangeHistoryEntry,
} from '../types/grupoElectrogeno';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }
  return supabase;
}

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  const message = String((error as { message?: string }).message ?? '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes('Could not find the table') ||
    message.includes('does not exist')
  );
}

function formatOpError(error: { message?: string; code?: string }): Error {
  if (isMissingTableError(error)) {
    return new Error(
      'Faltan las tablas operativas en Supabase. Ejecuta el archivo supabase/modulos_operativos.sql en el SQL Editor.'
    );
  }
  if (error.code === '42501') {
    return new Error(
      'Permiso denegado por RLS en Supabase. Verifica que hayas iniciado sesión y las políticas estén activas.'
    );
  }
  if (error.code === '23503') {
    return new Error(
      'No se puede completar la operación por integridad referencial con otro registro.'
    );
  }
  if (error.code === '23514') {
    return new Error(`Validación de base de datos rechazada: ${error.message ?? 'CHECK'}`);
  }
  return new Error(error.message || 'Error al operar con Supabase.');
}

// ============================================================================
// 1. CONTROL DE COMBUSTIBLE
// ============================================================================

export async function fetchCombustibleSupabase(): Promise<{
  fuelMovements: FuelMovementRecord[];
  fincimexMovements: FincimexMovementRecord[];
}> {
  const client = requireSupabase();
  const [movRes, finRes] = await Promise.all([
    client
      .from('movimientos_combustible')
      .select('*')
      .order('fecha', { ascending: true })
      .order('created_at', { ascending: true }),
    client
      .from('movimientos_fincimex')
      .select('*')
      .order('fecha', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (movRes.error) throw formatOpError(movRes.error);
  if (finRes.error) throw formatOpError(finRes.error);

  const fuelMovements: FuelMovementRecord[] = (movRes.data ?? []).map((r) => ({
    id: String(r.id),
    fecha: String(r.fecha),
    createdAt: String(r.created_at),
    tarjetaId: String(r.tarjeta_id),
    vehiculoId: r.vehiculo_id ? String(r.vehiculo_id) : null,
    choferId: r.chofer_id ? String(r.chofer_id) : null,
    combustibleId: String(r.combustible_id),
    numeroComprobante: String(r.numero_comprobante ?? ''),
    tipoOperacion: r.tipo_operacion as FuelOperationType,
    litros: Number(r.litros ?? 0),
    precioAplicado: Number(r.precio_aplicado ?? 0),
    importeCup: Number(r.importe_cup ?? 0),
    observaciones: String(r.observaciones ?? ''),
  }));

  const fincimexMovements: FincimexMovementRecord[] = (finRes.data ?? []).map((r) => ({
    id: String(r.id),
    cuentaId: String(r.cuenta_id),
    fecha: String(r.fecha),
    createdAt: String(r.created_at),
    documento: String(r.documento ?? ''),
    debito: Number(r.debito ?? 0),
    credito: Number(r.credito ?? 0),
    enganchePos: Number(r.enganche_pos ?? 0),
    devoluciones: Number(r.devoluciones ?? 0),
    otrasEntradas: Number(r.otras_entradas ?? 0),
    otrasSalidas: Number(r.otras_salidas ?? 0),
    observaciones: String(r.observaciones ?? ''),
  }));

  return { fuelMovements, fincimexMovements };
}

export async function upsertFuelMovementSupabase(record: FuelMovementRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('movimientos_combustible').upsert(
    {
      id: record.id,
      fecha: record.fecha,
      created_at: record.createdAt,
      tarjeta_id: record.tarjetaId,
      vehiculo_id: record.vehiculoId,
      chofer_id: record.choferId,
      combustible_id: record.combustibleId,
      numero_comprobante: record.numeroComprobante,
      tipo_operacion: record.tipoOperacion,
      litros: record.litros,
      precio_aplicado: record.precioAplicado,
      importe_cup: record.importeCup,
      observaciones: record.observaciones,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function deleteFuelMovementSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('movimientos_combustible').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function upsertFincimexMovementSupabase(
  record: FincimexMovementRecord
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('movimientos_fincimex').upsert(
    {
      id: record.id,
      cuenta_id: record.cuentaId,
      fecha: record.fecha,
      created_at: record.createdAt,
      documento: record.documento,
      debito: record.debito,
      credito: record.credito,
      enganche_pos: record.enganchePos,
      devoluciones: record.devoluciones,
      otras_entradas: record.otrasEntradas,
      otras_salidas: record.otrasSalidas,
      observaciones: record.observaciones,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function deleteFincimexMovementSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('movimientos_fincimex').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

// ============================================================================
// 2. ELECTRICIDAD (AUTOLECTURAS)
// ============================================================================

export async function fetchElectricidadSupabase(): Promise<AutolecturaRecord[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('autolecturas_electricas')
    .select('*')
    .order('fecha', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw formatOpError(error);

  return (data ?? []).map((r) => ({
    id: String(r.id),
    servicioId: String(r.servicio_id),
    fecha: String(r.fecha),
    createdAt: String(r.created_at),
    lecturaPico: Number(r.lectura_pico ?? 0),
    lecturaDia: Number(r.lectura_dia ?? 0),
    lecturaMadrugada: Number(r.lectura_madrugada ?? 0),
    lecturaReactivo: Number(r.lectura_reactivo ?? 0),
    observaciones: String(r.observaciones ?? ''),
  }));
}

export async function upsertAutolecturaSupabase(record: AutolecturaRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('autolecturas_electricas').upsert(
    {
      id: record.id,
      servicio_id: record.servicioId,
      fecha: record.fecha,
      created_at: record.createdAt,
      lectura_pico: record.lecturaPico,
      lectura_dia: record.lecturaDia,
      lectura_madrugada: record.lecturaMadrugada,
      lectura_reactivo: record.lecturaReactivo,
      observaciones: record.observaciones,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function deleteAutolecturaSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('autolecturas_electricas').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

// ============================================================================
// 3. DISTRIBUCIONES DE COMBUSTIBLE
// ============================================================================

export async function fetchDistribucionesSupabase(): Promise<DistribucionesPersistedState> {
  const client = requireSupabase();
  const [plansRes, asgRes, distRes, detRes, othRes, cfgRes] = await Promise.all([
    client.from('distribuciones_planes').select('*').order('year', { ascending: false }),
    client.from('distribuciones_asignaciones').select('*').order('created_at', { ascending: true }),
    client.from('distribuciones_diarias').select('*').order('fecha', { ascending: false }),
    client.from('distribuciones_detalles').select('*').order('fecha', { ascending: true }),
    client.from('otros_abastecimientos').select('*').order('fecha', { ascending: false }),
    client.from('distribuciones_configuracion').select('*').eq('id', 'default').maybeSingle(),
  ]);

  const firstError =
    plansRes.error ??
    asgRes.error ??
    distRes.error ??
    detRes.error ??
    othRes.error ??
    cfgRes.error;
  if (firstError) throw formatOpError(firstError);

  const defaultsAux = createInitialDistribucionesAuxiliary();
  const cfgRow = cfgRes.data;
  const auxiliary: DistribucionesAuxiliaryCatalogs = cfgRow
    ? {
        codigoEntidad: String(cfgRow.codigo_entidad ?? defaultsAux.codigoEntidad),
        nombreEntidad: String(cfgRow.nombre_entidad ?? defaultsAux.nombreEntidad),
        aprobadoPorDefault: String(cfgRow.aprobado_por_default ?? defaultsAux.aprobadoPorDefault),
        excluirTarjetasReservaEnDiaria: Boolean(cfgRow.excluir_tarjetas_reserva_en_diaria),
        excluirSinVehiculoOperativoEnDiaria: Boolean(
          cfgRow.excluir_sin_vehiculo_operativo_en_diaria
        ),
        fuelSlotMappings:
          cfgRow.fuel_slot_mappings && typeof cfgRow.fuel_slot_mappings === 'object'
            ? (cfgRow.fuel_slot_mappings as DistribucionesAuxiliaryCatalogs['fuelSlotMappings'])
            : defaultsAux.fuelSlotMappings,
        procedimientosAbastecimiento: Array.isArray(cfgRow.procedimientos_abastecimiento)
          ? (cfgRow.procedimientos_abastecimiento as string[])
          : defaultsAux.procedimientosAbastecimiento,
      }
    : defaultsAux;

  return {
    version: 1,
    plans: (plansRes.data ?? []).map(
      (r): FuelPlanRecord => ({
        id: String(r.id),
        codigo: String(r.codigo),
        nombre: String(r.nombre),
        year: Number(r.year),
        month: Number(r.month),
        combustibleId: String(r.combustible_id),
        cantidadPlanificadaLitros: Number(r.cantidad_planificada_litros ?? 0),
        importePlanificadoCup: Number(r.importe_planificado_cup ?? 0),
        estado: r.estado as PlanStatus,
        observaciones: String(r.observaciones ?? ''),
        modificationHistory: Array.isArray(r.modification_history)
          ? (r.modification_history as PlanModificationLog[])
          : [],
        createdAt: String(r.created_at),
        createdBy: String(r.created_by ?? ''),
        updatedAt: String(r.updated_at),
        updatedBy: String(r.updated_by ?? ''),
      })
    ),
    assignments: (asgRes.data ?? []).map(
      (r): FuelAssignmentRecord => ({
        id: String(r.id),
        planId: String(r.plan_id),
        year: Number(r.year),
        month: Number(r.month),
        tarjetaId: String(r.tarjeta_id),
        numeroTarjetaSnapshot: String(r.numero_tarjeta_snapshot),
        vehiculoId: r.vehiculo_id ? String(r.vehiculo_id) : null,
        choferId: r.chofer_id ? String(r.chofer_id) : null,
        combustibleId: String(r.combustible_id),
        area: String(r.area ?? ''),
        cantidadAsignadaLitros: Number(r.cantidad_asignada_litros ?? 0),
        importeAsignadoCup: Number(r.importe_asignado_cup ?? 0),
        estado: r.estado as AssignmentStatus,
        observaciones: String(r.observaciones ?? ''),
        createdAt: String(r.created_at),
        createdBy: String(r.created_by ?? ''),
        updatedAt: String(r.updated_at),
        updatedBy: String(r.updated_by ?? ''),
      })
    ),
    distributions: (distRes.data ?? []).map(
      (r): DailyDistributionRecord => ({
        id: String(r.id),
        codigo: String(r.codigo),
        fecha: String(r.fecha),
        year: Number(r.year),
        month: Number(r.month),
        codigoEntidad: String(r.codigo_entidad ?? ''),
        nombreEntidad: String(r.nombre_entidad ?? ''),
        aprobadoPor: String(r.aprobado_por ?? ''),
        observaciones: String(r.observaciones ?? ''),
        estado: r.estado as DistributionDocStatus,
        createdAt: String(r.created_at),
        createdBy: String(r.created_by ?? ''),
        updatedAt: String(r.updated_at),
        updatedBy: String(r.updated_by ?? ''),
      })
    ),
    details: (detRes.data ?? []).map(
      (r): DailyDistributionDetailRecord => ({
        id: String(r.id),
        distributionId: String(r.distribution_id),
        fecha: String(r.fecha),
        tarjetaId: String(r.tarjeta_id),
        numeroTarjetaSnapshot: String(r.numero_tarjeta_snapshot),
        vehiculoId: r.vehiculo_id ? String(r.vehiculo_id) : null,
        choferId: r.chofer_id ? String(r.chofer_id) : null,
        combustibleId: String(r.combustible_id),
        planId: r.plan_id ? String(r.plan_id) : null,
        assignmentId: r.assignment_id ? String(r.assignment_id) : null,
        sourceMovementId: r.source_movement_id ? String(r.source_movement_id) : null,
        numeroComprobante: String(r.numero_comprobante ?? ''),
        origen: r.origen as DistributionDetailOrigin,
        planLitros: Number(r.plan_litros ?? 0),
        litros: Number(r.litros ?? 0),
        precioAplicado: Number(r.precio_aplicado ?? 0),
        importeCup: Number(r.importe_cup ?? 0),
        observaciones: String(r.observaciones ?? ''),
        createdAt: String(r.created_at),
        createdBy: String(r.created_by ?? ''),
        updatedAt: String(r.updated_at),
        updatedBy: String(r.updated_by ?? ''),
      })
    ),
    otherSupplies: (othRes.data ?? []).map(
      (r): OtherFuelSupplyRecord => ({
        id: String(r.id),
        fecha: String(r.fecha),
        combustibleId: String(r.combustible_id),
        procedimiento: String(r.procedimiento),
        documento: String(r.documento ?? ''),
        destino: String(r.destino ?? ''),
        litros: Number(r.litros ?? 0),
        precioAplicado: Number(r.precio_aplicado ?? 0),
        importeCup: Number(r.importe_cup ?? 0),
        observaciones: String(r.observaciones ?? ''),
        createdAt: String(r.created_at),
        createdBy: String(r.created_by ?? ''),
        updatedAt: String(r.updated_at),
        updatedBy: String(r.updated_by ?? ''),
      })
    ),
    auxiliary,
  };
}

function mapPlanRow(record: FuelPlanRecord) {
  return {
    id: record.id,
    codigo: record.codigo,
    nombre: record.nombre,
    year: record.year,
    month: record.month,
    combustible_id: record.combustibleId,
    cantidad_planificada_litros: record.cantidadPlanificadaLitros,
    importe_planificado_cup: record.importePlanificadoCup,
    estado: record.estado,
    observaciones: record.observaciones,
    modification_history: record.modificationHistory,
    created_at: record.createdAt,
    created_by: record.createdBy,
    updated_at: record.updatedAt,
    updated_by: record.updatedBy,
  };
}

function mapAssignmentRow(record: FuelAssignmentRecord) {
  return {
    id: record.id,
    plan_id: record.planId,
    year: record.year,
    month: record.month,
    tarjeta_id: record.tarjetaId,
    numero_tarjeta_snapshot: record.numeroTarjetaSnapshot,
    vehiculo_id: record.vehiculoId,
    chofer_id: record.choferId,
    combustible_id: record.combustibleId,
    area: record.area,
    cantidad_asignada_litros: record.cantidadAsignadaLitros,
    importe_asignado_cup: record.importeAsignadoCup,
    estado: record.estado,
    observaciones: record.observaciones,
    created_at: record.createdAt,
    created_by: record.createdBy,
    updated_at: record.updatedAt,
    updated_by: record.updatedBy,
  };
}

function mapDistributionRow(record: DailyDistributionRecord) {
  return {
    id: record.id,
    codigo: record.codigo,
    fecha: record.fecha,
    year: record.year,
    month: record.month,
    codigo_entidad: record.codigoEntidad,
    nombre_entidad: record.nombreEntidad,
    aprobado_por: record.aprobadoPor,
    observaciones: record.observaciones,
    estado: record.estado,
    created_at: record.createdAt,
    created_by: record.createdBy,
    updated_at: record.updatedAt,
    updated_by: record.updatedBy,
  };
}

function mapDetailRow(record: DailyDistributionDetailRecord) {
  return {
    id: record.id,
    distribution_id: record.distributionId,
    fecha: record.fecha,
    tarjeta_id: record.tarjetaId,
    numero_tarjeta_snapshot: record.numeroTarjetaSnapshot,
    vehiculo_id: record.vehiculoId,
    chofer_id: record.choferId,
    combustible_id: record.combustibleId,
    plan_id: record.planId,
    assignment_id: record.assignmentId,
    source_movement_id: record.sourceMovementId,
    numero_comprobante: record.numeroComprobante,
    origen: record.origen,
    plan_litros: record.planLitros,
    litros: record.litros,
    precio_aplicado: record.precioAplicado,
    importe_cup: record.importeCup,
    observaciones: record.observaciones,
    created_at: record.createdAt,
    created_by: record.createdBy,
    updated_at: record.updatedAt,
    updated_by: record.updatedBy,
  };
}

export async function upsertPlanSupabase(record: FuelPlanRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('distribuciones_planes')
    .upsert(mapPlanRow(record), { onConflict: 'id' });
  if (error) throw formatOpError(error);
}

export async function deletePlanSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('distribuciones_planes').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function upsertAssignmentSupabase(record: FuelAssignmentRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('distribuciones_asignaciones')
    .upsert(mapAssignmentRow(record), { onConflict: 'id' });
  if (error) throw formatOpError(error);
}

export async function deleteAssignmentSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('distribuciones_asignaciones').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function upsertDailyDistributionWithDetailsSupabase(
  distribution: DailyDistributionRecord,
  detailsToUpsert: DailyDistributionDetailRecord[]
): Promise<void> {
  const client = requireSupabase();
  const { error: distErr } = await client
    .from('distribuciones_diarias')
    .upsert(mapDistributionRow(distribution), { onConflict: 'id' });
  if (distErr) throw formatOpError(distErr);

  if (detailsToUpsert.length > 0) {
    const { error: detErr } = await client
      .from('distribuciones_detalles')
      .upsert(detailsToUpsert.map(mapDetailRow), { onConflict: 'id' });
    if (detErr) throw formatOpError(detErr);
  }
}

export async function deleteDistributionDetailSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('distribuciones_detalles').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function upsertOtherSupplySupabase(record: OtherFuelSupplyRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('otros_abastecimientos').upsert(
    {
      id: record.id,
      fecha: record.fecha,
      combustible_id: record.combustibleId,
      procedimiento: record.procedimiento,
      documento: record.documento,
      destino: record.destino,
      litros: record.litros,
      precio_aplicado: record.precioAplicado,
      importe_cup: record.importeCup,
      observaciones: record.observaciones,
      created_at: record.createdAt,
      created_by: record.createdBy,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function deleteOtherSupplySupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('otros_abastecimientos').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function saveDistribucionesAuxSupabase(
  auxiliary: DistribucionesAuxiliaryCatalogs
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('distribuciones_configuracion').upsert(
    {
      id: 'default',
      codigo_entidad: auxiliary.codigoEntidad,
      nombre_entidad: auxiliary.nombreEntidad,
      aprobado_por_default: auxiliary.aprobadoPorDefault,
      excluir_tarjetas_reserva_en_diaria: auxiliary.excluirTarjetasReservaEnDiaria,
      excluir_sin_vehiculo_operativo_en_diaria: auxiliary.excluirSinVehiculoOperativoEnDiaria,
      fuel_slot_mappings: auxiliary.fuelSlotMappings,
      procedimientos_abastecimiento: auxiliary.procedimientosAbastecimiento,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function importDistribucionesBatchSupabase(batch: {
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  distributions: DailyDistributionRecord[];
  details: DailyDistributionDetailRecord[];
}): Promise<void> {
  const client = requireSupabase();
  if (batch.plans.length > 0) {
    const { error } = await client
      .from('distribuciones_planes')
      .upsert(batch.plans.map(mapPlanRow), { onConflict: 'id' });
    if (error) throw formatOpError(error);
  }
  if (batch.assignments.length > 0) {
    const { error } = await client
      .from('distribuciones_asignaciones')
      .upsert(batch.assignments.map(mapAssignmentRow), { onConflict: 'id' });
    if (error) throw formatOpError(error);
  }
  if (batch.distributions.length > 0) {
    const { error } = await client
      .from('distribuciones_diarias')
      .upsert(batch.distributions.map(mapDistributionRow), { onConflict: 'id' });
    if (error) throw formatOpError(error);
  }
  if (batch.details.length > 0) {
    const { error } = await client
      .from('distribuciones_detalles')
      .upsert(batch.details.map(mapDetailRow), { onConflict: 'id' });
    if (error) throw formatOpError(error);
  }
}

// ============================================================================
// 4. GRUPO ELECTRÓGENO (GEE)
// ============================================================================

export async function fetchGrupoElectrogenoSupabase(): Promise<GrupoElectrogenoPersistedState> {
  const client = requireSupabase();
  const [genRes, typesRes, opsRes, uneRes] = await Promise.all([
    client.from('gee_generadores').select('*').order('idgee', { ascending: true }),
    client.from('gee_tipos_operacion').select('*').order('codigo', { ascending: true }),
    client.from('gee_operaciones').select('*').order('fecha', { ascending: true }),
    client.from('gee_une_mensual').select('*').order('year', { ascending: false }),
  ]);

  const firstError = genRes.error ?? typesRes.error ?? opsRes.error ?? uneRes.error;
  if (firstError) throw formatOpError(firstError);

  const generators: GeneratorRecord[] = (genRes.data ?? []).map((r) => ({
    id: String(r.id),
    provincia: String(r.provincia),
    municipio: String(r.municipio),
    organismo: String(r.organismo),
    empresa: String(r.empresa),
    entidadObjetivo: String(r.entidad_objetivo),
    marca: String(r.marca),
    capacidadKva: Number(r.capacidad_kva ?? 0),
    idgee: String(r.idgee),
    estado: r.estado as GeneratorRecord['estado'],
    parameters: (r.parameters ?? {}) as GeneratorParameters,
    parameterHistory: Array.isArray(r.parameter_history)
      ? (r.parameter_history as ParameterChangeHistoryEntry[])
      : [],
    createdAt: String(r.created_at),
    createdBy: String(r.created_by ?? ''),
    updatedAt: String(r.updated_at),
    updatedBy: String(r.updated_by ?? ''),
  }));

  const operationTypes: OperationTypeConfig[] = (typesRes.data ?? []).map((r) => ({
    codigo: String(r.codigo),
    descripcion: String(r.descripcion ?? ''),
    protectedCode: Boolean(r.protected_code),
  }));

  const operations: GeneratorOperationRecord[] = (opsRes.data ?? []).map((r) => ({
    id: String(r.id),
    generatorId: String(r.generator_id),
    fecha: String(r.fecha),
    tipoOperacion: String(r.tipo_operacion),
    horaInicial: String(r.hora_inicial ?? ''),
    horaFinal: String(r.hora_final ?? ''),
    horometroInicial: Number(r.horometro_inicial ?? 0),
    horometroFinal: Number(r.horometro_final ?? 0),
    combustibleAbastecido: Number(r.combustible_abastecido ?? 0),
    combustibleConsumido: Number(r.combustible_consumido ?? 0),
    existenciaInicialManual:
      r.existencia_inicial_manual === null || r.existencia_inicial_manual === undefined
        ? null
        : Number(r.existencia_inicial_manual),
    coeficienteEnergiaAplicado: Number(r.coeficiente_energia_aplicado ?? 0),
    observaciones: String(r.observaciones ?? ''),
    firmaSupervisor: String(r.firma_supervisor ?? ''),
    createdAt: String(r.created_at),
    createdBy: String(r.created_by ?? ''),
    updatedAt: String(r.updated_at),
    updatedBy: String(r.updated_by ?? ''),
  }));

  const uneMonthly: GeneratorUneMonthlyRecord[] = (uneRes.data ?? []).map((r) => ({
    id: String(r.id),
    generatorId: String(r.generator_id),
    year: Number(r.year),
    month: Number(r.month),
    combustibleCertificadoUne: Number(r.combustible_certificado_une ?? 0),
    observaciones: String(r.observaciones ?? ''),
    updatedAt: String(r.updated_at),
    updatedBy: String(r.updated_by ?? ''),
  }));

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

export async function upsertGeneratorSupabase(record: GeneratorRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('gee_generadores').upsert(
    {
      id: record.id,
      provincia: record.provincia,
      municipio: record.municipio,
      organismo: record.organismo,
      empresa: record.empresa,
      entidad_objetivo: record.entidadObjetivo,
      marca: record.marca,
      capacidad_kva: record.capacidadKva,
      idgee: record.idgee,
      estado: record.estado,
      parameters: record.parameters,
      parameter_history: record.parameterHistory,
      created_at: record.createdAt,
      created_by: record.createdBy,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function upsertOperationTypeSupabase(record: OperationTypeConfig): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('gee_tipos_operacion').upsert(
    {
      codigo: record.codigo,
      descripcion: record.descripcion,
      protected_code: record.protectedCode,
    },
    { onConflict: 'codigo' }
  );
  if (error) throw formatOpError(error);
}

export async function upsertGeneratorOperationSupabase(
  record: GeneratorOperationRecord
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('gee_operaciones').upsert(
    {
      id: record.id,
      generator_id: record.generatorId,
      fecha: record.fecha,
      tipo_operacion: record.tipoOperacion,
      hora_inicial: record.horaInicial,
      hora_final: record.horaFinal,
      horometro_inicial: record.horometroInicial,
      horometro_final: record.horometroFinal,
      combustible_abastecido: record.combustibleAbastecido,
      combustible_consumido: record.combustibleConsumido,
      existencia_inicial_manual: record.existenciaInicialManual ?? null,
      coeficiente_energia_aplicado: record.coeficienteEnergiaAplicado,
      observaciones: record.observaciones,
      firma_supervisor: record.firmaSupervisor,
      created_at: record.createdAt,
      created_by: record.createdBy,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function upsertGeneratorOperationsBatchSupabase(
  records: GeneratorOperationRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const client = requireSupabase();
  const { error } = await client.from('gee_operaciones').upsert(
    records.map((record) => ({
      id: record.id,
      generator_id: record.generatorId,
      fecha: record.fecha,
      tipo_operacion: record.tipoOperacion,
      hora_inicial: record.horaInicial,
      hora_final: record.horaFinal,
      horometro_inicial: record.horometroInicial,
      horometro_final: record.horometroFinal,
      combustible_abastecido: record.combustibleAbastecido,
      combustible_consumido: record.combustibleConsumido,
      existencia_inicial_manual: record.existenciaInicialManual ?? null,
      coeficiente_energia_aplicado: record.coeficienteEnergiaAplicado,
      observaciones: record.observaciones,
      firma_supervisor: record.firmaSupervisor,
      created_at: record.createdAt,
      created_by: record.createdBy,
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    })),
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}

export async function deleteGeneratorOperationSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('gee_operaciones').delete().eq('id', id);
  if (error) throw formatOpError(error);
}

export async function upsertUneMonthlySupabase(record: GeneratorUneMonthlyRecord): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('gee_une_mensual').upsert(
    {
      id: record.id,
      generator_id: record.generatorId,
      year: record.year,
      month: record.month,
      combustible_certificado_une: record.combustibleCertificadoUne,
      observaciones: record.observaciones ?? '',
      updated_at: record.updatedAt,
      updated_by: record.updatedBy,
    },
    { onConflict: 'id' }
  );
  if (error) throw formatOpError(error);
}
