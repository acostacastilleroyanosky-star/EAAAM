import { supabase } from './supabaseClient';
import type {
  ActividadEstado,
  ActividadRecord,
  ChoferRecord,
  CombustibleEstado,
  CombustibleRecord,
  CuentaFincimexEstado,
  CuentaFincimexRecord,
  FuelPriceHistoryEntry,
  GeneralesCatalogState,
  ServicioElectricoRecord,
  TarifaElectrica,
  TarjetaCombustibleRecord,
  TarjetaEstado,
  TipoConsumidorElectrico,
  VehiculoEstado,
  VehiculoRecord,
} from '../types/generales';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }
  return supabase;
}

function formatSupabaseError(error: { message?: string; code?: string; details?: string }): Error {
  if (error.code === '42501') {
    return new Error(
      'Permiso denegado por Row Level Security (RLS) en Supabase. Verifica las políticas de la tabla o inicia sesión.'
    );
  }
  if (error.code === '23503') {
    return new Error(
      'No se puede completar la operación porque el registro está referenciado por otra tabla.'
    );
  }
  if (error.code === '23514') {
    return new Error(`Validación de base de datos rechazada: ${error.message ?? 'restricción CHECK'}`);
  }
  return new Error(error.message || 'Error al comunicarse con Supabase.');
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ============================================================================
// LECTURA COMPLETA DE LOS 7 CATÁLOGOS DE GENERALES (+ HISTORIAL DE PRECIOS)
// ============================================================================

export async function fetchAllGeneralesCatalogs(): Promise<GeneralesCatalogState> {
  const client = requireSupabase();

  const [
    combRes,
    histRes,
    chofRes,
    vehRes,
    tarRes,
    finRes,
    elecRes,
    actRes,
  ] = await Promise.all([
    client.from('combustibles').select('*').order('nombre', { ascending: true }),
    client
      .from('historial_precios_combustible')
      .select('*')
      .order('fecha_desde', { ascending: true })
      .order('registrado_en', { ascending: true }),
    client.from('choferes').select('*').order('nombre_apellidos', { ascending: true }),
    client.from('vehiculos').select('*').order('matricula', { ascending: true }),
    client.from('tarjetas_combustible').select('*').order('numero_tarjeta', { ascending: true }),
    client.from('cuentas_fincimex').select('*').order('identificacion_cuenta', { ascending: true }),
    client.from('servicios_electricos').select('*').order('nombre_servicio', { ascending: true }),
    client.from('actividades').select('*').order('codigo', { ascending: true }),
  ]);

  const firstError =
    combRes.error ??
    histRes.error ??
    chofRes.error ??
    vehRes.error ??
    tarRes.error ??
    finRes.error ??
    elecRes.error ??
    actRes.error;

  if (firstError) {
    throw formatSupabaseError(firstError);
  }

  const historyByFuelId = new Map<string, FuelPriceHistoryEntry[]>();
  for (const row of histRes.data ?? []) {
    const fuelId = String(row.combustible_id);
    const list = historyByFuelId.get(fuelId) ?? [];
    list.push({
      id: String(row.id),
      precio: Number(row.precio ?? 0),
      fechaDesde: String(row.fecha_desde),
      fechaHasta: row.fecha_hasta ? String(row.fecha_hasta) : null,
      observaciones: String(row.observaciones ?? ''),
      registradoEn: String(row.registrado_en ?? '').slice(0, 10),
    });
    historyByFuelId.set(fuelId, list);
  }

  const combustible: CombustibleRecord[] = (combRes.data ?? []).map((row) => ({
    id: String(row.id),
    nombre: String(row.nombre),
    precioPorLitro: Number(row.precio_por_litro ?? 0),
    fechaVigencia: String(row.fecha_vigencia),
    estado: row.estado as CombustibleEstado,
    observaciones: String(row.observaciones ?? ''),
    historialPrecios: historyByFuelId.get(String(row.id)) ?? [],
  }));

  const choferes: ChoferRecord[] = (chofRes.data ?? []).map((row) => ({
    id: String(row.id),
    nombreApellidos: String(row.nombre_apellidos),
    carneIdentidad: String(row.carne_identidad),
    numeroLicencia: String(row.numero_licencia),
    telefono: String(row.telefono),
    observaciones: String(row.observaciones ?? ''),
  }));

  const vehiculos: VehiculoRecord[] = (vehRes.data ?? []).map((row) => ({
    id: String(row.id),
    matricula: String(row.matricula),
    marca: String(row.marca),
    modelo: String(row.modelo),
    tipoVehiculo: String(row.tipo_vehiculo),
    area: String(row.area),
    choferId: row.chofer_id ? String(row.chofer_id) : null,
    capacidadTanque: Number(row.capacidad_tanque ?? 0),
    indiceConsumoKm: Number(row.indice_consumo_km ?? 0),
    indiceConsumoHoras: Number(row.indice_consumo_horas ?? 0),
    estado: row.estado as VehiculoEstado,
  }));

  const tarjetas: TarjetaCombustibleRecord[] = (tarRes.data ?? []).map((row) => ({
    id: String(row.id),
    numeroTarjeta: String(row.numero_tarjeta),
    combustibleId: String(row.combustible_id),
    vehiculoId: row.vehiculo_id ? String(row.vehiculo_id) : null,
    estado: row.estado as TarjetaEstado,
    fechaVencimiento: String(row.fecha_vencimiento),
    saldoInicial: Number(row.saldo_inicial ?? 0),
    observaciones: String(row.observaciones ?? ''),
  }));

  const fincimex: CuentaFincimexRecord[] = (finRes.data ?? []).map((row) => ({
    id: String(row.id),
    identificacionCuenta: String(row.identificacion_cuenta),
    combustibleId: String(row.combustible_id),
    informacionCuenta: String(row.informacion_cuenta),
    saldoCorrespondiente: Number(row.saldo_correspondiente ?? 0),
    estado: row.estado as CuentaFincimexEstado,
    observaciones: String(row.observaciones ?? ''),
  }));

  const servicios_electricos: ServicioElectricoRecord[] = (elecRes.data ?? []).map((row) => ({
    id: String(row.id),
    municipio: String(row.municipio),
    ruta: String(row.ruta),
    folio: String(row.folio),
    tipoConsumidor: row.tipo_consumidor as TipoConsumidorElectrico,
    nombreServicio: String(row.nombre_servicio),
    tarifa: row.tarifa as TarifaElectrica,
    demandaContratada: Number(row.demanda_contratada ?? 0),
    numeroMetroActivo: String(row.numero_metro_activo),
    observaciones: String(row.observaciones ?? ''),
  }));

  const actividades: ActividadRecord[] = (actRes.data ?? []).map((row) => ({
    id: String(row.id),
    codigo: String(row.codigo),
    nombre: String(row.nombre),
    descripcion: String(row.descripcion ?? ''),
    estado: row.estado as ActividadEstado,
  }));

  return {
    combustible,
    choferes,
    vehiculos,
    tarjetas,
    fincimex,
    servicios_electricos,
    actividades,
  };
}

// ============================================================================
// CRUD TARJETAS DE COMBUSTIBLE
// ============================================================================

export async function saveTarjetaSupabase(
  record: Omit<TarjetaCombustibleRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<TarjetaCombustibleRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    numero_tarjeta: record.numeroTarjeta,
    combustible_id: record.combustibleId,
    vehiculo_id: record.vehiculoId,
    estado: record.estado,
    fecha_vencimiento: record.fechaVencimiento,
    saldo_inicial: record.saldoInicial,
    observaciones: record.observaciones,
  };

  const { data, error } = isCreate
    ? await client.from('tarjetas_combustible').insert(payload).select('*').single()
    : await client.from('tarjetas_combustible').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    numeroTarjeta: String(data.numero_tarjeta),
    combustibleId: String(data.combustible_id),
    vehiculoId: data.vehiculo_id ? String(data.vehiculo_id) : null,
    estado: data.estado as TarjetaEstado,
    fechaVencimiento: String(data.fecha_vencimiento),
    saldoInicial: Number(data.saldo_inicial ?? 0),
    observaciones: String(data.observaciones ?? ''),
  };
}

export async function deleteTarjetaSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('tarjetas_combustible').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD CUENTAS FINCIMEX
// ============================================================================

export async function saveFincimexSupabase(
  record: Omit<CuentaFincimexRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<CuentaFincimexRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    identificacion_cuenta: record.identificacionCuenta,
    combustible_id: record.combustibleId,
    informacion_cuenta: record.informacionCuenta,
    saldo_correspondiente: record.saldoCorrespondiente,
    estado: record.estado,
    observaciones: record.observaciones,
  };

  const { data, error } = isCreate
    ? await client.from('cuentas_fincimex').insert(payload).select('*').single()
    : await client.from('cuentas_fincimex').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    identificacionCuenta: String(data.identificacion_cuenta),
    combustibleId: String(data.combustible_id),
    informacionCuenta: String(data.informacion_cuenta),
    saldoCorrespondiente: Number(data.saldo_correspondiente ?? 0),
    estado: data.estado as CuentaFincimexEstado,
    observaciones: String(data.observaciones ?? ''),
  };
}

export async function deleteFincimexSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('cuentas_fincimex').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD VEHÍCULOS
// ============================================================================

export async function saveVehiculoSupabase(
  record: Omit<VehiculoRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<VehiculoRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    matricula: record.matricula,
    marca: record.marca,
    modelo: record.modelo,
    tipo_vehiculo: record.tipoVehiculo,
    area: record.area,
    chofer_id: record.choferId,
    capacidad_tanque: record.capacidadTanque,
    indice_consumo_km: record.indiceConsumoKm,
    indice_consumo_horas: record.indiceConsumoHoras,
    estado: record.estado,
  };

  const { data, error } = isCreate
    ? await client.from('vehiculos').insert(payload).select('*').single()
    : await client.from('vehiculos').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    matricula: String(data.matricula),
    marca: String(data.marca),
    modelo: String(data.modelo),
    tipoVehiculo: String(data.tipo_vehiculo),
    area: String(data.area),
    choferId: data.chofer_id ? String(data.chofer_id) : null,
    capacidadTanque: Number(data.capacidad_tanque ?? 0),
    indiceConsumoKm: Number(data.indice_consumo_km ?? 0),
    indiceConsumoHoras: Number(data.indice_consumo_horas ?? 0),
    estado: data.estado as VehiculoEstado,
  };
}

export async function deleteVehiculoSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  // Liberar tarjetas vinculadas primero (vehiculo_id FK sin ON DELETE SET NULL)
  const { error: unlinkError } = await client
    .from('tarjetas_combustible')
    .update({ vehiculo_id: null })
    .eq('vehiculo_id', id);
  if (unlinkError) throw formatSupabaseError(unlinkError);

  const { error } = await client.from('vehiculos').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD CHOFERES
// ============================================================================

export async function saveChoferSupabase(
  record: Omit<ChoferRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<ChoferRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    nombre_apellidos: record.nombreApellidos,
    carne_identidad: record.carneIdentidad,
    numero_licencia: record.numeroLicencia,
    telefono: record.telefono,
    observaciones: record.observaciones,
  };

  const { data, error } = isCreate
    ? await client.from('choferes').insert(payload).select('*').single()
    : await client.from('choferes').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    nombreApellidos: String(data.nombre_apellidos),
    carneIdentidad: String(data.carne_identidad),
    numeroLicencia: String(data.numero_licencia),
    telefono: String(data.telefono),
    observaciones: String(data.observaciones ?? ''),
  };
}

export async function deleteChoferSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  // Liberar vehículos vinculados primero (chofer_id FK sin ON DELETE SET NULL)
  const { error: unlinkError } = await client
    .from('vehiculos')
    .update({ chofer_id: null })
    .eq('chofer_id', id);
  if (unlinkError) throw formatSupabaseError(unlinkError);

  const { error } = await client.from('choferes').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD SERVICIOS ELÉCTRICOS
// ============================================================================

export async function saveServicioElectricoSupabase(
  record: Omit<ServicioElectricoRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<ServicioElectricoRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    municipio: record.municipio,
    ruta: record.ruta,
    folio: record.folio,
    tipo_consumidor: record.tipoConsumidor,
    nombre_servicio: record.nombreServicio,
    tarifa: record.tarifa,
    demanda_contratada: record.demandaContratada,
    numero_metro_activo: record.numeroMetroActivo,
    observaciones: record.observaciones,
  };

  const { data, error } = isCreate
    ? await client.from('servicios_electricos').insert(payload).select('*').single()
    : await client.from('servicios_electricos').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    municipio: String(data.municipio),
    ruta: String(data.ruta),
    folio: String(data.folio),
    tipoConsumidor: data.tipo_consumidor as TipoConsumidorElectrico,
    nombreServicio: String(data.nombre_servicio),
    tarifa: data.tarifa as TarifaElectrica,
    demandaContratada: Number(data.demanda_contratada ?? 0),
    numeroMetroActivo: String(data.numero_metro_activo),
    observaciones: String(data.observaciones ?? ''),
  };
}

export async function deleteServicioElectricoSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('servicios_electricos').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD COMBUSTIBLES + HISTORIAL DE PRECIOS
// ============================================================================

export async function createCombustibleSupabase(input: {
  nombre: string;
  precioPorLitro: number;
  fechaVigencia: string;
  estado: CombustibleEstado;
  observaciones: string;
}): Promise<CombustibleRecord> {
  const client = requireSupabase();
  const id = createUuid();
  const histId = createUuid();
  const nowIso = new Date().toISOString();

  const { data: fuelRow, error: fuelErr } = await client
    .from('combustibles')
    .insert({
      id,
      nombre: input.nombre,
      precio_por_litro: input.precioPorLitro,
      fecha_vigencia: input.fechaVigencia,
      estado: input.estado,
      observaciones: input.observaciones,
    })
    .select('*')
    .single();

  if (fuelErr) throw formatSupabaseError(fuelErr);

  const { data: histRow, error: histErr } = await client
    .from('historial_precios_combustible')
    .insert({
      id: histId,
      combustible_id: id,
      precio: input.precioPorLitro,
      fecha_desde: input.fechaVigencia,
      fecha_hasta: null,
      observaciones: input.observaciones || 'Precio inicial registrado',
      registrado_en: nowIso,
    })
    .select('*')
    .single();

  if (histErr) {
    // Limpiar el combustible recién creado si falla el historial
    await client.from('combustibles').delete().eq('id', id);
    throw formatSupabaseError(histErr);
  }

  return {
    id: String(fuelRow.id),
    nombre: String(fuelRow.nombre),
    precioPorLitro: Number(fuelRow.precio_por_litro ?? 0),
    fechaVigencia: String(fuelRow.fecha_vigencia),
    estado: fuelRow.estado as CombustibleEstado,
    observaciones: String(fuelRow.observaciones ?? ''),
    historialPrecios: [
      {
        id: String(histRow.id),
        precio: Number(histRow.precio ?? 0),
        fechaDesde: String(histRow.fecha_desde),
        fechaHasta: histRow.fecha_hasta ? String(histRow.fecha_hasta) : null,
        observaciones: String(histRow.observaciones ?? ''),
        registradoEn: String(histRow.registrado_en ?? nowIso).slice(0, 10),
      },
    ],
  };
}

export async function updateCombustibleSupabase(
  existing: CombustibleRecord,
  input: {
    nombre: string;
    precioPorLitro: number;
    fechaVigencia: string;
    estado: CombustibleEstado;
    observaciones: string;
  },
  closedDateForPreviousPrice: string
): Promise<CombustibleRecord> {
  const client = requireSupabase();
  const priceChanged =
    Number(input.precioPorLitro.toFixed(2)) !== Number(existing.precioPorLitro.toFixed(2));

  const { data: fuelRow, error: fuelErr } = await client
    .from('combustibles')
    .update({
      nombre: input.nombre,
      precio_por_litro: input.precioPorLitro,
      fecha_vigencia: input.fechaVigencia,
      estado: input.estado,
      observaciones: input.observaciones,
    })
    .eq('id', existing.id)
    .select('*')
    .single();

  if (fuelErr) throw formatSupabaseError(fuelErr);

  let updatedHistory = existing.historialPrecios;

  if (priceChanged) {
    const { error: closeErr } = await client
      .from('historial_precios_combustible')
      .update({ fecha_hasta: closedDateForPreviousPrice })
      .eq('combustible_id', existing.id)
      .is('fecha_hasta', null);

    if (closeErr) throw formatSupabaseError(closeErr);

    const histId = createUuid();
    const nowIso = new Date().toISOString();
    const { data: newHistRow, error: histErr } = await client
      .from('historial_precios_combustible')
      .insert({
        id: histId,
        combustible_id: existing.id,
        precio: input.precioPorLitro,
        fecha_desde: input.fechaVigencia,
        fecha_hasta: null,
        observaciones: input.observaciones || 'Actualización de tarifa',
        registrado_en: nowIso,
      })
      .select('*')
      .single();

    if (histErr) throw formatSupabaseError(histErr);

    updatedHistory = [
      ...existing.historialPrecios.map((h) =>
        h.fechaHasta === null ? { ...h, fechaHasta: closedDateForPreviousPrice } : h
      ),
      {
        id: String(newHistRow.id),
        precio: Number(newHistRow.precio ?? 0),
        fechaDesde: String(newHistRow.fecha_desde),
        fechaHasta: newHistRow.fecha_hasta ? String(newHistRow.fecha_hasta) : null,
        observaciones: String(newHistRow.observaciones ?? ''),
        registradoEn: String(newHistRow.registrado_en ?? nowIso).slice(0, 10),
      },
    ];
  }

  return {
    id: String(fuelRow.id),
    nombre: String(fuelRow.nombre),
    precioPorLitro: Number(fuelRow.precio_por_litro ?? 0),
    fechaVigencia: String(fuelRow.fecha_vigencia),
    estado: fuelRow.estado as CombustibleEstado,
    observaciones: String(fuelRow.observaciones ?? ''),
    historialPrecios: updatedHistory,
  };
}

export async function deleteCombustibleSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  // Eliminar primero el historial de precios por la FK sin ON DELETE CASCADE
  const { error: histErr } = await client
    .from('historial_precios_combustible')
    .delete()
    .eq('combustible_id', id);
  if (histErr) throw formatSupabaseError(histErr);

  const { error } = await client.from('combustibles').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}

// ============================================================================
// CRUD ACTIVIDADES
// ============================================================================

export async function saveActividadSupabase(
  record: Omit<ActividadRecord, 'id'> & { id?: string },
  isCreate: boolean
): Promise<ActividadRecord> {
  const client = requireSupabase();
  const id = isCreate ? createUuid() : (record.id as string);
  const payload = {
    id,
    codigo: record.codigo,
    nombre: record.nombre,
    descripcion: record.descripcion,
    estado: record.estado,
  };

  const { data, error } = isCreate
    ? await client.from('actividades').insert(payload).select('*').single()
    : await client.from('actividades').update(payload).eq('id', id).select('*').single();

  if (error) throw formatSupabaseError(error);

  return {
    id: String(data.id),
    codigo: String(data.codigo),
    nombre: String(data.nombre),
    descripcion: String(data.descripcion ?? ''),
    estado: data.estado as ActividadEstado,
  };
}

export async function deleteActividadSupabase(id: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('actividades').delete().eq('id', id);
  if (error) throw formatSupabaseError(error);
}
