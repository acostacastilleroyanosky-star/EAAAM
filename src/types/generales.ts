export type GeneralesSectionId =
  | 'tarjetas'
  | 'fincimex'
  | 'vehiculos'
  | 'choferes'
  | 'servicios_electricos'
  | 'combustible'
  | 'actividades'
  | 'areas';

export type TarjetaEstado = 'Activa' | 'Inactiva' | 'Vencida' | 'Reserva' | 'Bloqueada';
export type CuentaFincimexEstado = 'Activa' | 'Inactiva' | 'Suspendida';
export type VehiculoEstado =
  | 'Activo'
  | 'Paralizado'
  | 'En mantenimiento'
  | 'En proceso de traslado o baja';
export type CombustibleEstado = 'Vigente' | 'Inactivo';
export type ActividadEstado = 'Activa' | 'Inactiva';
export type AreaEstado = 'Activa' | 'Inactiva';
export type TipoConsumidorElectrico = 'MAYOR' | 'MENOR';
export type TarifaElectrica = 'M1A' | 'M1C' | 'B1' | 'B2';

export interface FuelPriceHistoryEntry {
  id: string;
  precio: number;
  fechaDesde: string;
  fechaHasta: string | null;
  observaciones: string;
  registradoEn: string;
}

export interface CombustibleRecord {
  id: string;
  nombre: string;
  precioPorLitro: number;
  fechaVigencia: string;
  estado: CombustibleEstado;
  observaciones: string;
  historialPrecios: FuelPriceHistoryEntry[];
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ChoferRecord {
  id: string;
  nombreApellidos: string;
  carneIdentidad: string;
  numeroLicencia: string;
  telefono: string;
  observaciones: string;
  fechaInicio?: string;
  fechaBaja?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const CHOFER_CAJA_ID = '__caja__';
export const CHOFER_CAJA_LABEL = 'Caja';

export function isCajaChoferId(choferId: string | null | undefined): boolean {
  return choferId === CHOFER_CAJA_ID;
}

export function isChoferDeBaja(chofer: Pick<ChoferRecord, 'fechaBaja'> | null | undefined): boolean {
  return Boolean(chofer && chofer.fechaBaja && chofer.fechaBaja.trim() !== '');
}

export function formatChoferLabel(
  choferId: string | null | undefined,
  driverById: Map<string, ChoferRecord>,
  fallback = 'Sin asignar'
): string {
  if (!choferId) return fallback;
  if (isCajaChoferId(choferId)) return CHOFER_CAJA_LABEL;
  return driverById.get(choferId)?.nombreApellidos ?? fallback;
}

export const DEFAULT_VEHICLE_TYPES = [
  'Camión cisterna',
  'Camión autocargable',
  'Camión limpia fosa',
  'Camión volteo',
  'Camión alta presión',
  'Camioneta',
  'Jeep',
  'Auto ligero',
  'Ómnibus / Brigada',
  'Equipo pesado',
  'Retroexcavadora',
  'Generador eléctrico',
  'Motobomba',
  'Moto',
  'Otro',
] as const;

export interface TipoVehiculoRecord {
  id: string;
  nombre: string;
}

export interface HistorialChoferVehiculoRecord {
  id: string;
  vehiculoId: string;
  vehiculoMatriculaSnapshot: string;
  choferId: string;
  choferNombreSnapshot: string;
  fechaInicio: string;
  fechaBaja: string | null;
  motivo: string;
  registradoEn: string;
}

export interface VehiculoRecord {
  id: string;
  matricula: string;
  marca: string;
  modelo: string;
  tipoVehiculo: string;
  area: string;
  choferId: string | null;
  capacidadTanque: number;
  indiceConsumoKm: number;
  indiceConsumoHoras: number;
  estado: VehiculoEstado;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TarjetaCombustibleRecord {
  id: string;
  numeroTarjeta: string;
  combustibleId: string;
  vehiculoId: string | null;
  estado: TarjetaEstado;
  fechaVencimiento: string;
  saldoInicial: number;
  observaciones: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CuentaFincimexRecord {
  id: string;
  identificacionCuenta: string;
  combustibleId: string;
  informacionCuenta: string;
  saldoCorrespondiente: number;
  estado: CuentaFincimexEstado;
  observaciones: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const SERVICIO_ELECTRICO_ACTIVIDADES = [
  'Estaciones de Bombeo',
  'Estaciones de Rebombeo',
  'Plantas Potabilizadoras',
  'Plantas de Tratamiento a Residuales',
  'Rebombeo de Residuales',
  'Estación de Cloración',
  'Desalinizadoras',
  'Actividad Administrativa',
  'Servicios Administrativos Combinados',
  'Aseguramiento Productivo',
] as const;

export type ServicioElectricoActividad = (typeof SERVICIO_ELECTRICO_ACTIVIDADES)[number];

export type ServicioElectricoEstadoMetro =
  | 'operativo'
  | 'defectuoso'
  | 'no_metrado'
  | 'sin_servicio';

export const SERVICIO_ELECTRICO_ESTADOS_METRO: Array<{
  value: ServicioElectricoEstadoMetro;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'operativo',
    label: 'Metro operativo',
    shortLabel: 'Operativo',
    description: 'Exige autolecturas diarias y se muestra en Alertas informativas.',
  },
  {
    value: 'defectuoso',
    label: 'Metro defectuoso',
    shortLabel: 'Defectuoso',
    description: 'Mantiene automáticamente cada día la última lectura registrada.',
  },
  {
    value: 'no_metrado',
    label: 'No metrado',
    shortLabel: 'No metrado',
    description: 'No exige autolecturas diarias ni aparece en pendientes o alertas.',
  },
  {
    value: 'sin_servicio',
    label: 'Sin servicio',
    shortLabel: 'Sin servicio',
    description: 'Mantiene automáticamente cada día la última lectura registrada.',
  },
];

export interface ServicioElectricoRecord {
  id: string;
  municipio: string;
  ruta: string;
  folio: string;
  codigoCliente: string;
  tipoConsumidor: TipoConsumidorElectrico;
  nombreServicio: string;
  tarifa: TarifaElectrica;
  demandaContratada: number;
  numeroMetroActivo: string;
  actividad?: string;
  observaciones: string;
  estadoMetro?: ServicioElectricoEstadoMetro;
  metroRoto?: boolean;
  permitirAjusteManualPendiente?: boolean;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export function getServicioEstadoMetro(
  service: Pick<ServicioElectricoRecord, 'estadoMetro' | 'metroRoto'> | null | undefined
): ServicioElectricoEstadoMetro {
  if (
    service?.estadoMetro === 'operativo' ||
    service?.estadoMetro === 'defectuoso' ||
    service?.estadoMetro === 'no_metrado' ||
    service?.estadoMetro === 'sin_servicio'
  ) {
    return service.estadoMetro;
  }
  return service?.metroRoto ? 'defectuoso' : 'operativo';
}

export function getServicioEstadoMetroLabel(estado: ServicioElectricoEstadoMetro): string {
  return (
    SERVICIO_ELECTRICO_ESTADOS_METRO.find((item) => item.value === estado)?.label ??
    'Metro operativo'
  );
}

export function isAutoMaintainedEstadoMetro(estado: ServicioElectricoEstadoMetro): boolean {
  return estado === 'defectuoso' || estado === 'sin_servicio';
}

export function isAutoMaintainedMetro(
  service: Pick<ServicioElectricoRecord, 'estadoMetro' | 'metroRoto'> | null | undefined
): boolean {
  return isAutoMaintainedEstadoMetro(getServicioEstadoMetro(service));
}

export function isNoMetrado(
  service: Pick<ServicioElectricoRecord, 'estadoMetro' | 'metroRoto'> | null | undefined
): boolean {
  return getServicioEstadoMetro(service) === 'no_metrado';
}

export function requiresManualAutolectura(
  service: Pick<ServicioElectricoRecord, 'estadoMetro' | 'metroRoto'> | null | undefined
): boolean {
  return getServicioEstadoMetro(service) === 'operativo';
}

export function isMetroRoto(
  service: Pick<ServicioElectricoRecord, 'estadoMetro' | 'metroRoto'> | null | undefined
): boolean {
  return getServicioEstadoMetro(service) === 'defectuoso';
}

export interface ActividadRecord {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: ActividadEstado;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AreaRecord {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: AreaEstado;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface GeneralesCatalogState {
  tarjetas: TarjetaCombustibleRecord[];
  fincimex: CuentaFincimexRecord[];
  vehiculos: VehiculoRecord[];
  choferes: ChoferRecord[];
  servicios_electricos: ServicioElectricoRecord[];
  combustible: CombustibleRecord[];
  actividades: ActividadRecord[];
  areas: AreaRecord[];
  tipos_vehiculo: TipoVehiculoRecord[];
  historial_chofer_vehiculo: HistorialChoferVehiculoRecord[];
}

export type AnyGeneralesRecord =
  | TarjetaCombustibleRecord
  | CuentaFincimexRecord
  | VehiculoRecord
  | ChoferRecord
  | ServicioElectricoRecord
  | CombustibleRecord
  | ActividadRecord
  | AreaRecord;

export interface SortConfig {
  key: string;
  direction: 'asc' | 'desc';
}
