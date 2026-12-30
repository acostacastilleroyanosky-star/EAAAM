export type LubricanteCategoria = 'GRASAS' | 'ACEITE MOTOR' | 'ACEITE CAJA';

export const LUBRICANTE_CATEGORIAS: readonly LubricanteCategoria[] = [
  'GRASAS',
  'ACEITE MOTOR',
  'ACEITE CAJA',
] as const;

export const LUBRICANTE_UM_OPTIONS: readonly string[] = [
  'LTS',
  'L',
  'Kg',
  'Gal',
  'Tambor',
  'Paila',
  'U',
] as const;

export const LUBRICANTE_MONTHS: readonly { value: string; num: number; label: string }[] = [
  { value: '01', num: 1, label: 'Enero' },
  { value: '02', num: 2, label: 'Febrero' },
  { value: '03', num: 3, label: 'Marzo' },
  { value: '04', num: 4, label: 'Abril' },
  { value: '05', num: 5, label: 'Mayo' },
  { value: '06', num: 6, label: 'Junio' },
  { value: '07', num: 7, label: 'Julio' },
  { value: '08', num: 8, label: 'Agosto' },
  { value: '09', num: 9, label: 'Septiembre' },
  { value: '10', num: 10, label: 'Octubre' },
  { value: '11', num: 11, label: 'Noviembre' },
  { value: '12', num: 12, label: 'Diciembre' },
];

export type LubricanteMovimientoTipo = 'Entrada' | 'Salida';

export interface LubricanteSaldoInicialRecord {
  id: string;
  year: number;
  month: number;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cantidad: number;
  precio: number;
  importe: number;
  cuentaContable: string;
  observaciones: string;
  updatedAt: string;
  updatedBy: string;
}

export interface LubricanteMovimientoRecord {
  id: string;
  year: number;
  month: number;
  tipo: LubricanteMovimientoTipo;
  fecha: string;
  documento: string;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cantidad: number;
  precio: number;
  importe: number;
  cuentaContable: string;
  contraparte: string;
  observaciones: string;
  createdAt: string;
  createdBy?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface LubricanteFirmante {
  cargo: string;
  nombre: string;
}

export const DEFAULT_LUBRICANTE_FIRMANTES: readonly LubricanteFirmante[] = [
  { cargo: 'Esp. Principal Economía', nombre: '' },
  { cargo: 'Esp. en Uso Racional de la Energía', nombre: '' },
];

export interface LubricanteConciliacionRecord {
  /** Clave en formato YYYY-MM */
  id: string;
  year: number;
  month: number;
  observaciones: string;
  firmantes: LubricanteFirmante[];
  updatedAt: string;
  updatedBy: string;
}

export interface LubricanteSaldoFinalRow {
  key: string;
  codigo: string;
  descripcion: string;
  categoria: LubricanteCategoria;
  um: string;
  ubicacion: string;
  cuentaContable: string;
  inicialCantidad: number;
  inicialImporte: number;
  entradasCantidad: number;
  entradasImporte: number;
  salidasCantidad: number;
  salidasImporte: number;
  finalCantidad: number;
  finalPrecio: number;
  finalImporte: number;
  hasNegativeBalance: boolean;
}
