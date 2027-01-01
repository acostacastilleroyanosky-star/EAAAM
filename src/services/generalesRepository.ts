import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_VEHICLE_TYPES,
  type ActividadEstado,
  type ActividadRecord,
  type AreaEstado,
  type AreaRecord,
  type ChoferRecord,
  type CombustibleEstado,
  type CombustibleRecord,
  type CuentaFincimexEstado,
  type CuentaFincimexRecord,
  type FuelPriceHistoryEntry,
  type GeneralesCatalogState,
  type HistorialChoferVehiculoRecord,
  type ServicioElectricoRecord,
  type TarifaElectrica,
  type TarjetaCombustibleRecord,
  type TarjetaEstado,
  type TipoConsumidorElectrico,
  type TipoVehiculoRecord,
  type VehiculoEstado,
  type VehiculoRecord,
} from '../types/generales';
import { clientMemoryCache } from '../utils/memoryCache';
import {
  OperationType,
  auth,
  clampOptStr,
  clampStr,
  createUuid,
  db,
  handleFirestoreError,
  nonNegativeNum,
  sanitizeDocId,
  type FirestoreErrorInfo,
} from './firebaseClient';

const GENERALES_CACHE_KEY = 'generales_catalogs_snapshot';
const GENERALES_CACHE_TTL_MS = 60_000;

export function invalidateGeneralesCache(): void {
  clientMemoryCache.invalidate(GENERALES_CACHE_KEY);
}

const COL = {
  combustibles: 'combustibles',
  historialPrecios: 'historial_precios_combustible',
  choferes: 'choferes',
  vehiculos: 'vehiculos',
  tarjetas: 'tarjetas_combustible',
  fincimex: 'cuentas_fincimex',
  serviciosElectricos: 'servicios_electricos',
  actividades: 'actividades',
  areas: 'areas',
  tiposVehiculo: 'tipos_vehiculo',
  historialChoferVehiculo: 'historial_chofer_vehiculo',
} as const;

async function fetchCollectionBounded<T>(
  collectionName: string,
  mapper: (id: string, data: Record<string, unknown>) => T,
  maxDocs = 500
): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(maxDocs)));
    return snap.docs.map((d) => mapper(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function fetchAllGeneralesCatalogs(options?: {
  force?: boolean;
}): Promise<GeneralesCatalogState> {
  if (!options?.force) {
    const cached = clientMemoryCache.get<GeneralesCatalogState>(GENERALES_CACHE_KEY);
    if (cached) return cached;
  }
  const [
    combustiblesRaw,
    historialRaw,
    choferesRaw,
    vehiculosRaw,
    tarjetasRaw,
    fincimexRaw,
    serviciosRaw,
    actividadesRaw,
    areasRaw,
    tiposVehiculoRaw,
    historialChoferVehiculoRaw,
  ] = await Promise.all([
    fetchCollectionBounded(COL.combustibles, (id, row) => ({
      id: String(row.id ?? id),
      nombre: String(row.nombre ?? ''),
      precioPorLitro: Number(row.precioPorLitro ?? 0),
      fechaVigencia: String(row.fechaVigencia ?? ''),
      estado: row.estado as CombustibleEstado,
      observaciones: String(row.observaciones ?? ''),
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.historialPrecios, (id, row) => ({
      id: String(row.id ?? id),
      combustibleId: String(row.combustibleId ?? ''),
      precio: Number(row.precio ?? 0),
      fechaDesde: String(row.fechaDesde ?? ''),
      fechaHasta: row.fechaHasta ? String(row.fechaHasta) : null,
      observaciones: String(row.observaciones ?? ''),
      registradoEn: String(row.registradoEn ?? ''),
    })),
    fetchCollectionBounded(COL.choferes, (id, row): ChoferRecord => ({
      id: String(row.id ?? id),
      nombreApellidos: String(row.nombreApellidos ?? ''),
      carneIdentidad: String(row.carneIdentidad ?? ''),
      numeroLicencia: String(row.numeroLicencia ?? ''),
      telefono: String(row.telefono ?? ''),
      observaciones: String(row.observaciones ?? ''),
      fechaInicio: String(row.fechaInicio ?? ''),
      fechaBaja: String(row.fechaBaja ?? ''),
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.vehiculos, (id, row): VehiculoRecord => ({
      id: String(row.id ?? id),
      matricula: String(row.matricula ?? ''),
      marca: String(row.marca ?? ''),
      modelo: String(row.modelo ?? ''),
      tipoVehiculo: String(row.tipoVehiculo ?? ''),
      area: String(row.area ?? ''),
      choferId: row.choferId ? String(row.choferId) : null,
      capacidadTanque: Number(row.capacidadTanque ?? 0),
      indiceConsumoKm: Number(row.indiceConsumoKm ?? 0),
      indiceConsumoHoras: Number(row.indiceConsumoHoras ?? 0),
      estado: row.estado as VehiculoEstado,
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.tarjetas, (id, row): TarjetaCombustibleRecord => ({
      id: String(row.id ?? id),
      numeroTarjeta: String(row.numeroTarjeta ?? ''),
      combustibleId: String(row.combustibleId ?? ''),
      vehiculoId: row.vehiculoId ? String(row.vehiculoId) : null,
      estado: row.estado as TarjetaEstado,
      fechaVencimiento: String(row.fechaVencimiento ?? ''),
      saldoInicial: Number(row.saldoInicial ?? 0),
      observaciones: String(row.observaciones ?? ''),
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.fincimex, (id, row): CuentaFincimexRecord => ({
      id: String(row.id ?? id),
      identificacionCuenta: String(row.identificacionCuenta ?? ''),
      combustibleId: String(row.combustibleId ?? ''),
      informacionCuenta: String(row.informacionCuenta ?? ''),
      saldoCorrespondiente: Number(row.saldoCorrespondiente ?? 0),
      estado: row.estado as CuentaFincimexEstado,
      observaciones: String(row.observaciones ?? ''),
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.serviciosElectricos, (id, row): ServicioElectricoRecord => {
      const legacyBroken = Boolean(row.metroRoto);
      const rawEstado = String(row.estadoMetro ?? '');
      const estadoMetro =
        rawEstado === 'operativo' ||
        rawEstado === 'defectuoso' ||
        rawEstado === 'no_metrado' ||
        rawEstado === 'sin_servicio'
          ? rawEstado
          : legacyBroken
            ? 'defectuoso'
            : 'operativo';
      return {
        id: String(row.id ?? id),
        municipio: String(row.municipio ?? ''),
        ruta: String(row.ruta ?? ''),
        folio: String(row.folio ?? ''),
        codigoCliente: String(row.codigoCliente ?? ''),
        tipoConsumidor: row.tipoConsumidor as TipoConsumidorElectrico,
        nombreServicio: String(row.nombreServicio ?? ''),
        tarifa: row.tarifa as TarifaElectrica,
        demandaContratada: Number(row.demandaContratada ?? 0),
        numeroMetroActivo: String(row.numeroMetroActivo ?? ''),
        actividad: String(row.actividad ?? ''),
        observaciones: String(row.observaciones ?? ''),
        estadoMetro,
        metroRoto: estadoMetro === 'defectuoso',
        ...(row.permitirAjusteManualPendiente === true
          ? { permitirAjusteManualPendiente: true }
          : {}),
        ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
        ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
        ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
        ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
      };
    }),
    fetchCollectionBounded(COL.actividades, (id, row): ActividadRecord => ({
      id: String(row.id ?? id),
      codigo: String(row.codigo ?? ''),
      nombre: String(row.nombre ?? ''),
      descripcion: String(row.descripcion ?? ''),
      estado: row.estado as ActividadEstado,
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.areas, (id, row): AreaRecord => ({
      id: String(row.id ?? id),
      codigo: String(row.codigo ?? ''),
      nombre: String(row.nombre ?? ''),
      descripcion: String(row.descripcion ?? ''),
      estado: row.estado as AreaEstado,
      ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
      ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
      ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
      ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
    })),
    fetchCollectionBounded(COL.tiposVehiculo, (id, row): TipoVehiculoRecord => ({
      id: String(row.id ?? id),
      nombre: String(row.nombre ?? ''),
    })),
    fetchCollectionBounded(
      COL.historialChoferVehiculo,
      (id, row): HistorialChoferVehiculoRecord => ({
        id: String(row.id ?? id),
        vehiculoId: String(row.vehiculoId ?? ''),
        vehiculoMatriculaSnapshot: String(row.vehiculoMatriculaSnapshot ?? ''),
        choferId: String(row.choferId ?? ''),
        choferNombreSnapshot: String(row.choferNombreSnapshot ?? ''),
        fechaInicio: String(row.fechaInicio ?? ''),
        fechaBaja: row.fechaBaja ? String(row.fechaBaja) : null,
        motivo: String(row.motivo ?? ''),
        registradoEn: String(row.registradoEn ?? ''),
      }),
      1000
    ),
  ]);

  const historyByFuelId = new Map<string, FuelPriceHistoryEntry[]>();
  historialRaw
    .sort((a, b) => {
      const d = a.fechaDesde.localeCompare(b.fechaDesde);
      return d !== 0 ? d : a.registradoEn.localeCompare(b.registradoEn);
    })
    .forEach((entry) => {
      const list = historyByFuelId.get(entry.combustibleId) ?? [];
      list.push({
        id: entry.id,
        precio: entry.precio,
        fechaDesde: entry.fechaDesde,
        fechaHasta: entry.fechaHasta,
        observaciones: entry.observaciones,
        registradoEn: entry.registradoEn.slice(0, 10),
      });
      historyByFuelId.set(entry.combustibleId, list);
    });

  const combustible: CombustibleRecord[] = combustiblesRaw
    .map((c) => ({
      ...c,
      historialPrecios: historyByFuelId.get(c.id) ?? [],
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const result: GeneralesCatalogState = {
    combustible,
    choferes: choferesRaw.sort((a, b) => a.nombreApellidos.localeCompare(b.nombreApellidos, 'es')),
    vehiculos: vehiculosRaw.sort(compareVehiculosByMatricula),
    tarjetas: tarjetasRaw.sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es')),
    fincimex: fincimexRaw.sort((a, b) =>
      a.identificacionCuenta.localeCompare(b.identificacionCuenta, 'es')
    ),
    servicios_electricos: serviciosRaw.sort(compareServiciosElectricos),
    actividades: actividadesRaw.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es')),
    areas: areasRaw.sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true })
    ),
    tipos_vehiculo: tiposVehiculoRaw.sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    ),
    historial_chofer_vehiculo: historialChoferVehiculoRaw.sort(compareHistorialChoferVehiculo),
  };
  clientMemoryCache.set(GENERALES_CACHE_KEY, result, GENERALES_CACHE_TTL_MS);
  return result;
}

interface RawHistorialPrecioRow {
  id: string;
  combustibleId: string;
  precio: number;
  fechaDesde: string;
  fechaHasta: string | null;
  observaciones: string;
  registradoEn: string;
}

type RawCombustibleRow = Omit<CombustibleRecord, 'historialPrecios'>;

export function subscribeGeneralesCatalogs(
  onUpdate: (state: GeneralesCatalogState) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const loadedKeys = new Set<string>();
  let combustiblesRaw: RawCombustibleRow[] = [];
  let historialRaw: RawHistorialPrecioRow[] = [];
  let choferesRaw: ChoferRecord[] = [];
  let vehiculosRaw: VehiculoRecord[] = [];
  let tarjetasRaw: TarjetaCombustibleRecord[] = [];
  let fincimexRaw: CuentaFincimexRecord[] = [];
  let serviciosRaw: ServicioElectricoRecord[] = [];
  let actividadesRaw: ActividadRecord[] = [];
  let areasRaw: AreaRecord[] = [];
  let tiposVehiculoRaw: TipoVehiculoRecord[] = [];
  let historialChoferVehiculoRaw: HistorialChoferVehiculoRecord[] = [];

  const emitIfReady = () => {
    if (loadedKeys.size < 11) return;

    const historyByFuelId = new Map<string, FuelPriceHistoryEntry[]>();
    [...historialRaw]
      .sort((a, b) => {
        const d = a.fechaDesde.localeCompare(b.fechaDesde);
        return d !== 0 ? d : a.registradoEn.localeCompare(b.registradoEn);
      })
      .forEach((entry) => {
        const list = historyByFuelId.get(entry.combustibleId) ?? [];
        list.push({
          id: entry.id,
          precio: entry.precio,
          fechaDesde: entry.fechaDesde,
          fechaHasta: entry.fechaHasta,
          observaciones: entry.observaciones,
          registradoEn: entry.registradoEn.slice(0, 10),
        });
        historyByFuelId.set(entry.combustibleId, list);
      });

    const combustible: CombustibleRecord[] = combustiblesRaw
      .map((c) => ({
        ...c,
        historialPrecios: historyByFuelId.get(c.id) ?? [],
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

    const nextState: GeneralesCatalogState = {
      combustible,
      choferes: [...choferesRaw].sort((a, b) => a.nombreApellidos.localeCompare(b.nombreApellidos, 'es')),
      vehiculos: [...vehiculosRaw].sort(compareVehiculosByMatricula),
      tarjetas: [...tarjetasRaw].sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es')),
      fincimex: [...fincimexRaw].sort((a, b) =>
        a.identificacionCuenta.localeCompare(b.identificacionCuenta, 'es')
      ),
      servicios_electricos: [...serviciosRaw].sort(compareServiciosElectricos),
      actividades: [...actividadesRaw].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es')),
      areas: [...areasRaw].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true })
      ),
      tipos_vehiculo: [...tiposVehiculoRaw].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
      ),
      historial_chofer_vehiculo: [...historialChoferVehiculoRaw].sort(
        compareHistorialChoferVehiculo
      ),
    };
    clientMemoryCache.set(GENERALES_CACHE_KEY, nextState, GENERALES_CACHE_TTL_MS);
    onUpdate(nextState);
  };

  const handleSnapError = (colName: string, error: unknown) => {
    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      operationType: OperationType.LIST,
      path: colName,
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
    if (onError) onError(new Error(JSON.stringify(errInfo)));
  };

  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(db, COL.combustibles), limit(500)),
      (snap) => {
        combustiblesRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            nombre: String(row.nombre ?? ''),
            precioPorLitro: Number(row.precioPorLitro ?? 0),
            fechaVigencia: String(row.fechaVigencia ?? ''),
            estado: row.estado as CombustibleEstado,
            observaciones: String(row.observaciones ?? ''),
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.combustibles);
        emitIfReady();
      },
      (err) => handleSnapError(COL.combustibles, err)
    ),
    onSnapshot(
      query(collection(db, COL.historialPrecios), limit(500)),
      (snap) => {
        historialRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            combustibleId: String(row.combustibleId ?? ''),
            precio: Number(row.precio ?? 0),
            fechaDesde: String(row.fechaDesde ?? ''),
            fechaHasta: row.fechaHasta ? String(row.fechaHasta) : null,
            observaciones: String(row.observaciones ?? ''),
            registradoEn: String(row.registradoEn ?? ''),
          };
        });
        loadedKeys.add(COL.historialPrecios);
        emitIfReady();
      },
      (err) => handleSnapError(COL.historialPrecios, err)
    ),
    onSnapshot(
      query(collection(db, COL.choferes), limit(500)),
      (snap) => {
        choferesRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            nombreApellidos: String(row.nombreApellidos ?? ''),
            carneIdentidad: String(row.carneIdentidad ?? ''),
            numeroLicencia: String(row.numeroLicencia ?? ''),
            telefono: String(row.telefono ?? ''),
            observaciones: String(row.observaciones ?? ''),
            fechaInicio: String(row.fechaInicio ?? ''),
            fechaBaja: String(row.fechaBaja ?? ''),
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.choferes);
        emitIfReady();
      },
      (err) => handleSnapError(COL.choferes, err)
    ),
    onSnapshot(
      query(collection(db, COL.vehiculos), limit(500)),
      (snap) => {
        vehiculosRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            matricula: String(row.matricula ?? ''),
            marca: String(row.marca ?? ''),
            modelo: String(row.modelo ?? ''),
            tipoVehiculo: String(row.tipoVehiculo ?? ''),
            area: String(row.area ?? ''),
            choferId: row.choferId ? String(row.choferId) : null,
            capacidadTanque: Number(row.capacidadTanque ?? 0),
            indiceConsumoKm: Number(row.indiceConsumoKm ?? 0),
            indiceConsumoHoras: Number(row.indiceConsumoHoras ?? 0),
            estado: row.estado as VehiculoEstado,
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.vehiculos);
        emitIfReady();
      },
      (err) => handleSnapError(COL.vehiculos, err)
    ),
    onSnapshot(
      query(collection(db, COL.tarjetas), limit(500)),
      (snap) => {
        tarjetasRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            numeroTarjeta: String(row.numeroTarjeta ?? ''),
            combustibleId: String(row.combustibleId ?? ''),
            vehiculoId: row.vehiculoId ? String(row.vehiculoId) : null,
            estado: row.estado as TarjetaEstado,
            fechaVencimiento: String(row.fechaVencimiento ?? ''),
            saldoInicial: Number(row.saldoInicial ?? 0),
            observaciones: String(row.observaciones ?? ''),
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.tarjetas);
        emitIfReady();
      },
      (err) => handleSnapError(COL.tarjetas, err)
    ),
    onSnapshot(
      query(collection(db, COL.fincimex), limit(500)),
      (snap) => {
        fincimexRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            identificacionCuenta: String(row.identificacionCuenta ?? ''),
            combustibleId: String(row.combustibleId ?? ''),
            informacionCuenta: String(row.informacionCuenta ?? ''),
            saldoCorrespondiente: Number(row.saldoCorrespondiente ?? 0),
            estado: row.estado as CuentaFincimexEstado,
            observaciones: String(row.observaciones ?? ''),
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.fincimex);
        emitIfReady();
      },
      (err) => handleSnapError(COL.fincimex, err)
    ),
    onSnapshot(
      query(collection(db, COL.serviciosElectricos), limit(500)),
      (snap) => {
        serviciosRaw = snap.docs.map((d) => {
          const row = d.data();
          const legacyBroken = Boolean(row.metroRoto);
          const rawEstado = String(row.estadoMetro ?? '');
          const estadoMetro =
            rawEstado === 'operativo' ||
            rawEstado === 'defectuoso' ||
            rawEstado === 'no_metrado' ||
            rawEstado === 'sin_servicio'
              ? rawEstado
              : legacyBroken
                ? 'defectuoso'
                : 'operativo';
          return {
            id: String(row.id ?? d.id),
            municipio: String(row.municipio ?? ''),
            ruta: String(row.ruta ?? ''),
            folio: String(row.folio ?? ''),
            codigoCliente: String(row.codigoCliente ?? ''),
            tipoConsumidor: row.tipoConsumidor as TipoConsumidorElectrico,
            nombreServicio: String(row.nombreServicio ?? ''),
            tarifa: row.tarifa as TarifaElectrica,
            demandaContratada: Number(row.demandaContratada ?? 0),
            numeroMetroActivo: String(row.numeroMetroActivo ?? ''),
            actividad: String(row.actividad ?? ''),
            observaciones: String(row.observaciones ?? ''),
            estadoMetro,
            metroRoto: estadoMetro === 'defectuoso',
            ...(row.permitirAjusteManualPendiente === true
              ? { permitirAjusteManualPendiente: true }
              : {}),
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.serviciosElectricos);
        emitIfReady();
      },
      (err) => handleSnapError(COL.serviciosElectricos, err)
    ),
    onSnapshot(
      query(collection(db, COL.actividades), limit(500)),
      (snap) => {
        actividadesRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            codigo: String(row.codigo ?? ''),
            nombre: String(row.nombre ?? ''),
            descripcion: String(row.descripcion ?? ''),
            estado: row.estado as ActividadEstado,
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.actividades);
        emitIfReady();
      },
      (err) => handleSnapError(COL.actividades, err)
    ),
    onSnapshot(
      query(collection(db, COL.areas), limit(500)),
      (snap) => {
        areasRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            codigo: String(row.codigo ?? ''),
            nombre: String(row.nombre ?? ''),
            descripcion: String(row.descripcion ?? ''),
            estado: row.estado as AreaEstado,
            ...(row.createdAt ? { createdAt: String(row.createdAt) } : {}),
            ...(row.createdBy ? { createdBy: String(row.createdBy) } : {}),
            ...(row.updatedAt ? { updatedAt: String(row.updatedAt) } : {}),
            ...(row.updatedBy ? { updatedBy: String(row.updatedBy) } : {}),
          };
        });
        loadedKeys.add(COL.areas);
        emitIfReady();
      },
      (err) => handleSnapError(COL.areas, err)
    ),
    onSnapshot(
      query(collection(db, COL.tiposVehiculo), limit(500)),
      (snap) => {
        tiposVehiculoRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            nombre: String(row.nombre ?? ''),
          };
        });
        loadedKeys.add(COL.tiposVehiculo);
        emitIfReady();
      },
      (err) => handleSnapError(COL.tiposVehiculo, err)
    ),
    onSnapshot(
      query(collection(db, COL.historialChoferVehiculo), limit(1000)),
      (snap) => {
        historialChoferVehiculoRaw = snap.docs.map((d) => {
          const row = d.data();
          return {
            id: String(row.id ?? d.id),
            vehiculoId: String(row.vehiculoId ?? ''),
            vehiculoMatriculaSnapshot: String(row.vehiculoMatriculaSnapshot ?? ''),
            choferId: String(row.choferId ?? ''),
            choferNombreSnapshot: String(row.choferNombreSnapshot ?? ''),
            fechaInicio: String(row.fechaInicio ?? ''),
            fechaBaja: row.fechaBaja ? String(row.fechaBaja) : null,
            motivo: String(row.motivo ?? ''),
            registradoEn: String(row.registradoEn ?? ''),
          };
        });
        loadedKeys.add(COL.historialChoferVehiculo);
        emitIfReady();
      },
      (err) => handleSnapError(COL.historialChoferVehiculo, err)
    ),
  ];

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export function compareVehiculosByMatricula(a: VehiculoRecord, b: VehiculoRecord): number {
  return a.matricula.localeCompare(b.matricula, 'es', {
    sensitivity: 'base',
    numeric: true,
  });
}

export function compareHistorialChoferVehiculo(
  a: HistorialChoferVehiculoRecord,
  b: HistorialChoferVehiculoRecord
): number {
  const byStart = b.fechaInicio.localeCompare(a.fechaInicio);
  if (byStart !== 0) return byStart;
  return b.registradoEn.localeCompare(a.registradoEn);
}

export function compareServiciosElectricos(
  a: ServicioElectricoRecord,
  b: ServicioElectricoRecord
): number {
  const munCmp = a.municipio.localeCompare(b.municipio, 'es', {
    sensitivity: 'base',
    numeric: true,
  });
  if (munCmp !== 0) return munCmp;
  return a.nombreServicio.localeCompare(b.nombreServicio, 'es', {
    sensitivity: 'base',
    numeric: true,
  });
}

function buildAuditPatchForSave(
  existingMeta: { createdAt?: string; createdBy?: string } | undefined,
  isCreate: boolean,
  actorName?: string
): { createdAt?: string; createdBy?: string; updatedAt: string; updatedBy: string } {
  const nowIso = new Date().toISOString();
  const actor = clampStr(
    actorName?.trim() || auth.currentUser?.displayName || auth.currentUser?.email || 'Usuario EAAAM',
    150
  );
  const cleanCreatedAt = existingMeta?.createdAt ? clampStr(existingMeta.createdAt, 64) : '';
  const cleanCreatedBy = existingMeta?.createdBy ? clampStr(existingMeta.createdBy, 150) : '';
  if (isCreate) {
    return {
      createdAt: cleanCreatedAt || nowIso,
      createdBy: cleanCreatedBy || actor,
      updatedAt: nowIso,
      updatedBy: actor,
    };
  }
  return {
    ...(cleanCreatedAt ? { createdAt: cleanCreatedAt } : {}),
    ...(cleanCreatedBy ? { createdBy: cleanCreatedBy } : {}),
    updatedAt: nowIso,
    updatedBy: actor,
  };
}

// ============================================================================
// CRUD TARJETAS DE COMBUSTIBLE
// ============================================================================

export async function saveTarjetaDb(
  record: Omit<TarjetaCombustibleRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<TarjetaCombustibleRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: TarjetaCombustibleRecord = {
    id,
    numeroTarjeta: clampStr(record.numeroTarjeta, 60),
    combustibleId: sanitizeDocId(record.combustibleId),
    vehiculoId: record.vehiculoId ? sanitizeDocId(record.vehiculoId) : null,
    estado: record.estado,
    fechaVencimiento: clampStr(record.fechaVencimiento, 20),
    saldoInicial: nonNegativeNum(record.saldoInicial),
    observaciones: clampStr(record.observaciones, 500),
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.tarjetas, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.tarjetas}/${id}`
    );
  }
}

export async function deleteTarjetaDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL.tarjetas, docId));
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.tarjetas}/${docId}`);
  }
}

// ============================================================================
// CRUD CUENTAS FINCIMEX
// ============================================================================

export async function saveFincimexDb(
  record: Omit<CuentaFincimexRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<CuentaFincimexRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: CuentaFincimexRecord = {
    id,
    identificacionCuenta: clampStr(record.identificacionCuenta, 100),
    combustibleId: sanitizeDocId(record.combustibleId),
    informacionCuenta: clampStr(record.informacionCuenta, 200),
    saldoCorrespondiente: Number(record.saldoCorrespondiente ?? 0) || 0,
    estado: record.estado,
    observaciones: clampStr(record.observaciones, 500),
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.fincimex, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.fincimex}/${id}`
    );
  }
}

export async function deleteFincimexDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL.fincimex, docId));
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.fincimex}/${docId}`);
  }
}

// ============================================================================
// CRUD VEHÍCULOS
// ============================================================================

export async function saveVehiculoDb(
  record: Omit<VehiculoRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<VehiculoRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: VehiculoRecord = {
    id,
    matricula: clampStr(record.matricula, 40),
    marca: clampStr(record.marca, 80),
    modelo: clampStr(record.modelo, 80),
    tipoVehiculo: clampStr(record.tipoVehiculo, 80),
    area: clampStr(record.area, 120),
    choferId: record.choferId ? sanitizeDocId(record.choferId) : null,
    capacidadTanque: nonNegativeNum(record.capacidadTanque),
    indiceConsumoKm: nonNegativeNum(record.indiceConsumoKm),
    indiceConsumoHoras: nonNegativeNum(record.indiceConsumoHoras),
    estado: record.estado,
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.vehiculos, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.vehiculos}/${id}`
    );
  }
}

export async function deleteVehiculoDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    const linkedCardsSnap = await getDocs(
      query(collection(db, COL.tarjetas), where('vehiculoId', '==', docId), limit(100))
    );
    const vehicleRef = doc(db, COL.vehiculos, docId);
    const cardRefs = linkedCardsSnap.docs.map((d) => d.ref);

    await runTransaction(db, async (tx) => {
      const cardSnaps = await Promise.all(cardRefs.map((ref) => tx.get(ref)));
      cardSnaps.forEach((snap) => {
        if (snap.exists() && snap.data()?.vehiculoId === docId) {
          tx.update(snap.ref, { vehiculoId: null });
        }
      });
      tx.delete(vehicleRef);
    });
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.vehiculos}/${docId}`);
  }
}

// ============================================================================
// CRUD CHOFERES
// ============================================================================

export async function saveChoferDb(
  record: Omit<ChoferRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<ChoferRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: ChoferRecord = {
    id,
    nombreApellidos: clampStr(record.nombreApellidos, 160),
    carneIdentidad: clampStr(record.carneIdentidad, 40),
    numeroLicencia: clampStr(record.numeroLicencia, 40),
    telefono: clampStr(record.telefono, 40),
    observaciones: clampStr(record.observaciones, 500),
    fechaInicio: clampStr(record.fechaInicio ?? '', 20),
    fechaBaja: clampStr(record.fechaBaja ?? '', 20),
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.choferes, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.choferes}/${id}`
    );
  }
}

export async function deleteChoferDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    const linkedVehiclesSnap = await getDocs(
      query(collection(db, COL.vehiculos), where('choferId', '==', docId), limit(100))
    );
    const driverRef = doc(db, COL.choferes, docId);
    const vehicleRefs = linkedVehiclesSnap.docs.map((d) => d.ref);

    await runTransaction(db, async (tx) => {
      const vehicleSnaps = await Promise.all(vehicleRefs.map((ref) => tx.get(ref)));
      vehicleSnaps.forEach((snap) => {
        if (snap.exists() && snap.data()?.choferId === docId) {
          tx.update(snap.ref, { choferId: null });
        }
      });
      tx.delete(driverRef);
    });
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.choferes}/${docId}`);
  }
}

// ============================================================================
// CRUD SERVICIOS ELÉCTRICOS
// ============================================================================

export async function saveServicioElectricoDb(
  record: Omit<ServicioElectricoRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<ServicioElectricoRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const estadoMetro =
    record.estadoMetro ?? (record.metroRoto ? 'defectuoso' : 'operativo');
  const payload: ServicioElectricoRecord = {
    id,
    municipio: clampStr(record.municipio, 80),
    ruta: clampStr(record.ruta, 40),
    folio: clampStr(record.folio, 40),
    codigoCliente: clampStr(record.codigoCliente, 60),
    tipoConsumidor: record.tipoConsumidor,
    nombreServicio: clampStr(record.nombreServicio, 160),
    tarifa: record.tarifa,
    demandaContratada: nonNegativeNum(record.demandaContratada),
    numeroMetroActivo: clampStr(record.numeroMetroActivo, 60),
    actividad: clampStr(record.actividad, 100),
    observaciones: clampStr(record.observaciones, 500),
    estadoMetro,
    metroRoto: estadoMetro === 'defectuoso',
    permitirAjusteManualPendiente: Boolean(record.permitirAjusteManualPendiente),
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.serviciosElectricos, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.serviciosElectricos}/${id}`
    );
  }
}

export async function updateServiciosElectricosMetroStatusBatchDb(
  updates: Array<{
    id: string;
    estadoMetro: NonNullable<ServicioElectricoRecord['estadoMetro']>;
    permitirAjusteManualPendiente?: boolean;
    numeroMetroActivo?: string;
  }>,
  actorName?: string
): Promise<void> {
  if (updates.length === 0) return;
  const nowIso = new Date().toISOString();
  const actor = clampStr(
    actorName?.trim() || auth.currentUser?.displayName || auth.currentUser?.email || 'Usuario EAAAM',
    150
  );
  try {
    for (let i = 0; i < updates.length; i += 400) {
      const chunk = updates.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach(({ id, estadoMetro, permitirAjusteManualPendiente, numeroMetroActivo }) => {
        const docId = sanitizeDocId(id);
        batch.update(doc(db, COL.serviciosElectricos, docId), {
          estadoMetro,
          metroRoto: estadoMetro === 'defectuoso',
          ...(permitirAjusteManualPendiente !== undefined
            ? { permitirAjusteManualPendiente: Boolean(permitirAjusteManualPendiente) }
            : {}),
          ...(numeroMetroActivo !== undefined
            ? { numeroMetroActivo: clampStr(numeroMetroActivo, 60) }
            : {}),
          updatedAt: nowIso,
          updatedBy: actor,
        });
      });
      await batch.commit();
    }
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COL.serviciosElectricos);
  }
}

export async function deleteServicioElectricoDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL.serviciosElectricos, docId));
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.serviciosElectricos}/${docId}`);
  }
}

// ============================================================================
// CRUD COMBUSTIBLES + HISTORIAL DE PRECIOS
// ============================================================================

export async function createCombustibleDb(
  input: {
    nombre: string;
    precioPorLitro: number;
    fechaVigencia: string;
    estado: CombustibleEstado;
    observaciones: string;
  },
  actorName?: string
): Promise<CombustibleRecord> {
  const id = createUuid();
  const histId = createUuid();
  const nowIso = new Date().toISOString();
  const auditPatch = buildAuditPatchForSave(undefined, true, actorName);

  const fuelDoc = {
    id,
    nombre: clampStr(input.nombre, 120),
    precioPorLitro: nonNegativeNum(input.precioPorLitro),
    fechaVigencia: clampStr(input.fechaVigencia, 20),
    estado: input.estado,
    observaciones: clampStr(input.observaciones, 500),
    ...auditPatch,
  };

  const histDoc = {
    id: histId,
    combustibleId: id,
    precio: fuelDoc.precioPorLitro,
    fechaDesde: fuelDoc.fechaVigencia,
    fechaHasta: null as string | null,
    observaciones: clampStr(input.observaciones || 'Precio inicial registrado', 500),
    registradoEn: nowIso,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COL.combustibles, id), fuelDoc);
    batch.set(doc(db, COL.historialPrecios, histId), histDoc);
    await batch.commit();
    invalidateGeneralesCache();

    return {
      ...fuelDoc,
      historialPrecios: [
        {
          id: histId,
          precio: histDoc.precio,
          fechaDesde: histDoc.fechaDesde,
          fechaHasta: null,
          observaciones: histDoc.observaciones,
          registradoEn: nowIso.slice(0, 10),
        },
      ],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COL.combustibles}/${id}`);
  }
}

export async function updateCombustibleDb(
  existing: CombustibleRecord,
  input: {
    nombre: string;
    precioPorLitro: number;
    fechaVigencia: string;
    estado: CombustibleEstado;
    observaciones: string;
  },
  closedDateForPreviousPrice: string,
  actorName?: string
): Promise<CombustibleRecord> {
  const fuelId = sanitizeDocId(existing.id);
  const auditPatch = buildAuditPatchForSave(existing, false, actorName);
  const cleanPrecio = nonNegativeNum(input.precioPorLitro);
  const cleanFechaVigencia = clampStr(input.fechaVigencia, 20);
  const cleanNombre = clampStr(input.nombre, 120);
  const cleanObs = clampStr(input.observaciones, 500);
  const closedDate = clampOptStr(closedDateForPreviousPrice, 20);

  try {
    const openHistSnap = await getDocs(
      query(
        collection(db, COL.historialPrecios),
        where('combustibleId', '==', fuelId),
        where('fechaHasta', '==', null),
        limit(50)
      )
    );
    const fuelRef = doc(db, COL.combustibles, fuelId);
    const openHistRefs = openHistSnap.docs.map((d) => d.ref);

    const result = await runTransaction(db, async (tx) => {
      const [fuelSnap, ...histSnaps] = await Promise.all([
        tx.get(fuelRef),
        ...openHistRefs.map((ref) => tx.get(ref)),
      ]);
      const livePrecio = fuelSnap.exists()
        ? Number(fuelSnap.data()?.precioPorLitro ?? existing.precioPorLitro)
        : existing.precioPorLitro;
      const priceChanged = Number(cleanPrecio.toFixed(2)) !== Number(livePrecio.toFixed(2));

      const fuelDoc = {
        id: fuelId,
        nombre: cleanNombre,
        precioPorLitro: cleanPrecio,
        fechaVigencia: cleanFechaVigencia,
        estado: input.estado,
        observaciones: cleanObs,
        ...(fuelSnap.exists() && fuelSnap.data()?.createdAt
          ? { createdAt: String(fuelSnap.data()?.createdAt) }
          : auditPatch.createdAt
            ? { createdAt: auditPatch.createdAt }
            : {}),
        ...(fuelSnap.exists() && fuelSnap.data()?.createdBy
          ? { createdBy: String(fuelSnap.data()?.createdBy) }
          : auditPatch.createdBy
            ? { createdBy: auditPatch.createdBy }
            : {}),
        updatedAt: auditPatch.updatedAt,
        updatedBy: auditPatch.updatedBy,
      };

      tx.set(fuelRef, fuelDoc);

      let updatedHistory = existing.historialPrecios;
      if (priceChanged) {
        const closedHistIds = new Set<string>();
        histSnaps.forEach((snap) => {
          if (snap.exists() && !snap.data()?.fechaHasta) {
            tx.update(snap.ref, { fechaHasta: closedDate });
            closedHistIds.add(snap.id);
          }
        });

        const histId = createUuid();
        const nowIso = new Date().toISOString();
        const newHistDoc = {
          id: histId,
          combustibleId: fuelId,
          precio: cleanPrecio,
          fechaDesde: cleanFechaVigencia,
          fechaHasta: null as string | null,
          observaciones: clampStr(input.observaciones || 'Actualización de tarifa', 500),
          registradoEn: nowIso,
        };
        tx.set(doc(db, COL.historialPrecios, histId), newHistDoc);

        updatedHistory = [
          ...existing.historialPrecios.map((h) =>
            h.fechaHasta === null || closedHistIds.has(h.id)
              ? { ...h, fechaHasta: closedDateForPreviousPrice }
              : h
          ),
          {
            id: histId,
            precio: newHistDoc.precio,
            fechaDesde: newHistDoc.fechaDesde,
            fechaHasta: null,
            observaciones: newHistDoc.observaciones,
            registradoEn: nowIso.slice(0, 10),
          },
        ];
      }

      return {
        ...fuelDoc,
        historialPrecios: updatedHistory,
      };
    });

    invalidateGeneralesCache();
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COL.combustibles}/${fuelId}`);
  }
}

export async function deleteCombustibleDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    const histSnap = await getDocs(
      query(collection(db, COL.historialPrecios), where('combustibleId', '==', docId), limit(200))
    );
    const fuelRef = doc(db, COL.combustibles, docId);
    const histRefs = histSnap.docs.map((d) => d.ref);

    await runTransaction(db, async (tx) => {
      const histSnaps = await Promise.all(histRefs.map((ref) => tx.get(ref)));
      histSnaps.forEach((snap) => {
        if (snap.exists()) {
          tx.delete(snap.ref);
        }
      });
      tx.delete(fuelRef);
    });
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.combustibles}/${docId}`);
  }
}

// ============================================================================
// CRUD ACTIVIDADES
// ============================================================================

export async function saveActividadDb(
  record: Omit<ActividadRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<ActividadRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: ActividadRecord = {
    id,
    codigo: clampStr(record.codigo, 40),
    nombre: clampStr(record.nombre, 140),
    descripcion: clampStr(record.descripcion, 500),
    estado: record.estado,
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.actividades, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.actividades}/${id}`
    );
  }
}

export async function deleteActividadDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL.actividades, docId));
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.actividades}/${docId}`);
  }
}

// ============================================================================
// CRUD ÁREAS
// ============================================================================

export async function saveAreaDb(
  record: Omit<AreaRecord, 'id'> & { id?: string },
  isCreate: boolean,
  actorName?: string
): Promise<AreaRecord> {
  const id = isCreate ? createUuid() : sanitizeDocId(record.id as string);
  const payload: AreaRecord = {
    id,
    codigo: clampStr(record.codigo ?? '', 40),
    nombre: clampStr(record.nombre, 140),
    descripcion: clampStr(record.descripcion ?? '', 500),
    estado: record.estado ?? 'Activa',
    ...buildAuditPatchForSave(record, isCreate, actorName),
  };

  try {
    await setDoc(doc(db, COL.areas, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.areas}/${id}`
    );
  }
}

export async function deleteAreaDb(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, COL.areas, docId));
    invalidateGeneralesCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.areas}/${docId}`);
  }
}

// ============================================================================
// CRUD TIPOS DE VEHÍCULO
// ============================================================================

export async function addTipoVehiculoDb(
  nombreInput: string,
  existingTipos: TipoVehiculoRecord[]
): Promise<TipoVehiculoRecord[]> {
  const nombre = clampStr(nombreInput, 80);
  if (!nombre) return existingTipos;

  const normalized = nombre.toLowerCase();
  const baseList: TipoVehiculoRecord[] = [];
  const batch = writeBatch(db);

  try {
    if (existingTipos.length === 0) {
      for (const defaultName of DEFAULT_VEHICLE_TYPES) {
        const id = createUuid();
        const item: TipoVehiculoRecord = { id, nombre: defaultName };
        baseList.push(item);
        batch.set(doc(db, COL.tiposVehiculo, id), item);
      }
    } else {
      baseList.push(...existingTipos);
    }

    if (!baseList.some((t) => t.nombre.trim().toLowerCase() === normalized)) {
      const id = createUuid();
      const created: TipoVehiculoRecord = { id, nombre };
      baseList.push(created);
      batch.set(doc(db, COL.tiposVehiculo, id), created);
    }

    await batch.commit();
    invalidateGeneralesCache();
    return baseList.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COL.tiposVehiculo);
  }
}

export async function deleteTipoVehiculoDb(
  targetIdOrName: string,
  existingTipos: TipoVehiculoRecord[]
): Promise<TipoVehiculoRecord[]> {
  try {
    if (existingTipos.length === 0) {
      const normalized = targetIdOrName.trim().toLowerCase();
      const remaining: TipoVehiculoRecord[] = [];
      const batch = writeBatch(db);
      for (const defaultName of DEFAULT_VEHICLE_TYPES) {
        if (defaultName.toLowerCase() === normalized) continue;
        const id = createUuid();
        const item: TipoVehiculoRecord = { id, nombre: defaultName };
        remaining.push(item);
        batch.set(doc(db, COL.tiposVehiculo, id), item);
      }
      await batch.commit();
      invalidateGeneralesCache();
      return remaining.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
    }

    const docId = sanitizeDocId(targetIdOrName);
    await deleteDoc(doc(db, COL.tiposVehiculo, docId));
    invalidateGeneralesCache();
    return existingTipos
      .filter((t) => t.id !== docId)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COL.tiposVehiculo}/${targetIdOrName}`);
  }
}

// ============================================================================
// HISTORIAL CHOFER <-> VEHÍCULO
// ============================================================================

export async function saveHistorialChoferVehiculoDb(
  entry: Omit<HistorialChoferVehiculoRecord, 'id' | 'registradoEn'> & {
    id?: string;
    registradoEn?: string;
  }
): Promise<HistorialChoferVehiculoRecord> {
  const isCreate = !entry.id;
  const id = isCreate ? createUuid() : sanitizeDocId(entry.id as string);
  const payload: HistorialChoferVehiculoRecord = {
    id,
    vehiculoId: sanitizeDocId(entry.vehiculoId),
    vehiculoMatriculaSnapshot: clampStr(entry.vehiculoMatriculaSnapshot, 40),
    choferId: sanitizeDocId(entry.choferId),
    choferNombreSnapshot: clampStr(entry.choferNombreSnapshot, 160),
    fechaInicio: clampStr(entry.fechaInicio, 20),
    fechaBaja: clampOptStr(entry.fechaBaja, 20),
    motivo: clampStr(entry.motivo, 300),
    registradoEn: clampStr(entry.registradoEn ?? new Date().toISOString(), 64),
  };

  try {
    await setDoc(doc(db, COL.historialChoferVehiculo, id), payload);
    invalidateGeneralesCache();
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.historialChoferVehiculo}/${id}`
    );
  }
}

export async function closeOpenHistoryForVehicleDb(
  vehiculoId: string,
  fechaBaja: string,
  motivo?: string
): Promise<string[]> {
  const safeVehicleId = sanitizeDocId(vehiculoId);
  try {
    const snap = await getDocs(
      query(
        collection(db, COL.historialChoferVehiculo),
        where('vehiculoId', '==', safeVehicleId),
        limit(200)
      )
    );
    const candidateRefs = snap.docs.filter((d) => !d.data().fechaBaja).map((d) => d.ref);
    if (candidateRefs.length === 0) return [];

    const closedIds = await runTransaction(db, async (tx) => {
      const liveSnaps = await Promise.all(candidateRefs.map((ref) => tx.get(ref)));
      const ids: string[] = [];
      for (const s of liveSnaps) {
        if (!s.exists() || s.data()?.fechaBaja) continue;
        ids.push(s.id);
        const patch: Record<string, string> = { fechaBaja: clampStr(fechaBaja, 20) };
        if (motivo) patch.motivo = clampStr(motivo, 300);
        tx.update(s.ref, patch);
      }
      return ids;
    });
    invalidateGeneralesCache();
    return closedIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COL.historialChoferVehiculo);
  }
}

export async function closeOpenHistoryForDriverDb(
  choferId: string,
  fechaBaja: string,
  motivo?: string
): Promise<string[]> {
  const safeDriverId = sanitizeDocId(choferId);
  try {
    const snap = await getDocs(
      query(
        collection(db, COL.historialChoferVehiculo),
        where('choferId', '==', safeDriverId),
        limit(200)
      )
    );
    const candidateRefs = snap.docs.filter((d) => !d.data().fechaBaja).map((d) => d.ref);
    if (candidateRefs.length === 0) return [];

    const closedIds = await runTransaction(db, async (tx) => {
      const liveSnaps = await Promise.all(candidateRefs.map((ref) => tx.get(ref)));
      const ids: string[] = [];
      for (const s of liveSnaps) {
        if (!s.exists() || s.data()?.fechaBaja) continue;
        ids.push(s.id);
        const patch: Record<string, string> = { fechaBaja: clampStr(fechaBaja, 20) };
        if (motivo) patch.motivo = clampStr(motivo, 300);
        tx.update(s.ref, patch);
      }
      return ids;
    });
    invalidateGeneralesCache();
    return closedIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, COL.historialChoferVehiculo);
  }
}

export async function assignVehicleDriverTransactionDb(input: {
  vehiculo: Omit<VehiculoRecord, 'id'> & { id?: string };
  isCreate: boolean;
  closeFechaBaja?: string;
  closeMotivo?: string;
  newHistory?: {
    choferId: string;
    choferNombreSnapshot: string;
    fechaInicio: string;
    motivo: string;
  } | null;
  actorName?: string;
}): Promise<{
  vehiculo: VehiculoRecord;
  closedHistoryIds: string[];
  createdHistory: HistorialChoferVehiculoRecord | null;
}> {
  const id = input.isCreate ? createUuid() : sanitizeDocId(input.vehiculo.id as string);
  const vehiculoPayload: VehiculoRecord = {
    id,
    matricula: clampStr(input.vehiculo.matricula, 40),
    marca: clampStr(input.vehiculo.marca, 80),
    modelo: clampStr(input.vehiculo.modelo, 80),
    tipoVehiculo: clampStr(input.vehiculo.tipoVehiculo, 80),
    area: clampStr(input.vehiculo.area, 120),
    choferId: input.vehiculo.choferId ? sanitizeDocId(input.vehiculo.choferId) : null,
    capacidadTanque: nonNegativeNum(input.vehiculo.capacidadTanque),
    indiceConsumoKm: nonNegativeNum(input.vehiculo.indiceConsumoKm),
    indiceConsumoHoras: nonNegativeNum(input.vehiculo.indiceConsumoHoras),
    estado: input.vehiculo.estado,
    ...buildAuditPatchForSave(input.vehiculo, input.isCreate, input.actorName),
  };

  try {
    const candidateHistorySnap =
      !input.isCreate && input.closeFechaBaja
        ? await getDocs(
            query(
              collection(db, COL.historialChoferVehiculo),
              where('vehiculoId', '==', id),
              limit(200)
            )
          )
        : null;
    const candidateRefs = candidateHistorySnap
      ? candidateHistorySnap.docs.filter((d) => !d.data().fechaBaja).map((d) => d.ref)
      : [];

    const vehiculoRef = doc(db, COL.vehiculos, id);

    const res = await runTransaction(db, async (tx) => {
      const [vehiculoSnap, ...histSnaps] = await Promise.all([
        tx.get(vehiculoRef),
        ...candidateRefs.map((ref) => tx.get(ref)),
      ]);

      const finalVehiculoPayload: VehiculoRecord = {
        ...vehiculoPayload,
        ...(vehiculoSnap.exists() && vehiculoSnap.data()?.createdAt
          ? { createdAt: String(vehiculoSnap.data()?.createdAt) }
          : {}),
        ...(vehiculoSnap.exists() && vehiculoSnap.data()?.createdBy
          ? { createdBy: String(vehiculoSnap.data()?.createdBy) }
          : {}),
      };

      tx.set(vehiculoRef, finalVehiculoPayload);

      const closedHistoryIds: string[] = [];
      if (input.closeFechaBaja) {
        const safeFechaBaja = clampStr(input.closeFechaBaja, 20);
        const safeMotivo = input.closeMotivo ? clampStr(input.closeMotivo, 300) : '';
        for (const s of histSnaps) {
          if (!s.exists() || s.data()?.fechaBaja) continue;
          closedHistoryIds.push(s.id);
          const patch: Record<string, string> = { fechaBaja: safeFechaBaja };
          if (safeMotivo) patch.motivo = safeMotivo;
          tx.update(s.ref, patch);
        }
      }

      let createdHistory: HistorialChoferVehiculoRecord | null = null;
      if (input.newHistory) {
        const histId = createUuid();
        createdHistory = {
          id: histId,
          vehiculoId: id,
          vehiculoMatriculaSnapshot: finalVehiculoPayload.matricula,
          choferId: sanitizeDocId(input.newHistory.choferId),
          choferNombreSnapshot: clampStr(input.newHistory.choferNombreSnapshot, 160),
          fechaInicio: clampStr(input.newHistory.fechaInicio, 20),
          fechaBaja: null,
          motivo: clampStr(input.newHistory.motivo, 300),
          registradoEn: new Date().toISOString(),
        };
        tx.set(doc(db, COL.historialChoferVehiculo, histId), createdHistory);
      }

      return { vehiculo: finalVehiculoPayload, closedHistoryIds, createdHistory };
    });

    invalidateGeneralesCache();
    return res;
  } catch (error) {
    handleFirestoreError(
      error,
      input.isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.vehiculos}/${id}`
    );
  }
}

export async function saveChoferWithBajaTransactionDb(input: {
  chofer: Omit<ChoferRecord, 'id'> & { id?: string };
  isCreate: boolean;
  closeFechaBaja?: string;
  closeMotivo?: string;
  actorName?: string;
}): Promise<{
  chofer: ChoferRecord;
  closedHistoryIds: string[];
}> {
  const id = input.isCreate ? createUuid() : sanitizeDocId(input.chofer.id as string);
  const choferPayload: ChoferRecord = {
    id,
    nombreApellidos: clampStr(input.chofer.nombreApellidos, 160),
    carneIdentidad: clampStr(input.chofer.carneIdentidad, 40),
    numeroLicencia: clampStr(input.chofer.numeroLicencia, 40),
    telefono: clampStr(input.chofer.telefono, 40),
    observaciones: clampStr(input.chofer.observaciones, 500),
    fechaInicio: clampStr(input.chofer.fechaInicio ?? '', 20),
    fechaBaja: clampStr(input.chofer.fechaBaja ?? '', 20),
    ...buildAuditPatchForSave(input.chofer, input.isCreate, input.actorName),
  };

  try {
    const candidateHistorySnap =
      !input.isCreate && input.closeFechaBaja
        ? await getDocs(
            query(
              collection(db, COL.historialChoferVehiculo),
              where('choferId', '==', id),
              limit(200)
            )
          )
        : null;
    const candidateRefs = candidateHistorySnap
      ? candidateHistorySnap.docs.filter((d) => !d.data().fechaBaja).map((d) => d.ref)
      : [];

    const choferRef = doc(db, COL.choferes, id);

    const res = await runTransaction(db, async (tx) => {
      const [choferSnap, ...histSnaps] = await Promise.all([
        tx.get(choferRef),
        ...candidateRefs.map((ref) => tx.get(ref)),
      ]);

      const finalChoferPayload: ChoferRecord = {
        ...choferPayload,
        ...(choferSnap.exists() && choferSnap.data()?.createdAt
          ? { createdAt: String(choferSnap.data()?.createdAt) }
          : {}),
        ...(choferSnap.exists() && choferSnap.data()?.createdBy
          ? { createdBy: String(choferSnap.data()?.createdBy) }
          : {}),
      };

      tx.set(choferRef, finalChoferPayload);

      const closedHistoryIds: string[] = [];
      if (input.closeFechaBaja) {
        const safeFechaBaja = clampStr(input.closeFechaBaja, 20);
        const safeMotivo = input.closeMotivo ? clampStr(input.closeMotivo, 300) : '';
        for (const s of histSnaps) {
          if (!s.exists() || s.data()?.fechaBaja) continue;
          closedHistoryIds.push(s.id);
          const patch: Record<string, string> = { fechaBaja: safeFechaBaja };
          if (safeMotivo) patch.motivo = safeMotivo;
          tx.update(s.ref, patch);
        }
      }

      return { chofer: finalChoferPayload, closedHistoryIds };
    });

    invalidateGeneralesCache();
    return res;
  } catch (error) {
    handleFirestoreError(
      error,
      input.isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `${COL.choferes}/${id}`
    );
  }
}
