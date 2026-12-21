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
}

export interface ChoferRecord {
  id: string;
  nombreApellidos: string;
  carneIdentidad: string;
  numeroLicencia: string;
  telefono: string;
  observaciones: string;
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
}

export interface CuentaFincimexRecord {
  id: string;
  identificacionCuenta: string;
  combustibleId: string;
  informacionCuenta: string;
  saldoCorrespondiente: number;
  estado: CuentaFincimexEstado;
  observaciones: string;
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
}

export interface ActividadRecord {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: ActividadEstado;
}

export interface AreaRecord {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: AreaEstado;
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
