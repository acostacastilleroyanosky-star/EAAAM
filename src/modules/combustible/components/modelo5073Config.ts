export type Modelo5073RowKind = 'data' | 'separator' | 'section' | 'total';

export interface Modelo5073RowDef {
  id: string;
  kind: Modelo5073RowKind;
  producto: string;
  fila: string;
  um: string;
  /** Columnas (1..15) sombreadas/bloqueadas según el Modelo oficial 5073-09 */
  blockedColumns: readonly number[];
}

export const MODELO_5073_METADATA = {
  entidadEstadistica: 'ONEI',
  entidadEstadisticaSub: 'OFICINA NACIONAL DE ESTADÍSTICA E INFORMACIÓN',
  pais: 'República de Cuba',
  sistema: 'Sistema de Información de Estadística Nacional (SIEN)',
  titulo: 'BALANCE DE CONSUMO DE PORTADORES ENERGÉTICOS',
  unidadMedidaNota: 'Entero con dos decimales',
  codigoModelo: 'Modelo 5073-09',
  pagina: 'Página 1 de 2',
  periodicidad: 'MENSUAL',
  centroInformante: 'E.A.A. AGUAS MARIEL',
  codigoCentroInformante: '113-0-14518',
  certificacion:
    'Certificamos que los datos contenidos en este modelo corresponden a los anotados en nuestros registros primarios y de acuerdo a las instrucciones vigentes para la elaboración del mismo.',
} as const;

export const MODELO_5073_COLUMNS: readonly { num: number; label: string }[] = [
  { num: 1, label: 'Compras a CUPET' },
  { num: 2, label: 'Otras entradas' },
  { num: 3, label: 'Consumo Directo' },
  { num: 4, label: 'Consumo Indirecto' },
  { num: 5, label: 'Otras Salidas' },
  { num: 6, label: 'Inventario Final' },
  { num: 7, label: 'Asignado en el mes' },
  { num: 8, label: 'Recibido del que efectúa carga' },
  { num: 9, label: 'Consumo (Tarjeta)' },
  { num: 10, label: 'Entregado para Consumo' },
  { num: 11, label: 'Saldo Final (Tarjeta)' },
  { num: 12, label: 'De ello: para utilizar el próximo mes' },
  { num: 13, label: 'De ello: Disponible en FINCIMEX' },
  { num: 14, label: 'Consumo Acumulado REAL' },
  { num: 15, label: 'Consumo Acumulado Año Anterior' },
];

const BLOCKED_TARJETA_COLS = [7, 8, 9, 10, 11, 12, 13] as const;
const BLOCKED_FUEL_CARD_PARTIAL = [8, 13] as const;
const BLOCKED_ELECTRIC_ROW = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;
const BLOCKED_GEE_ONLY_ACUM = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as const;
const BLOCKED_ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;

export const MODELO_5073_ROWS: readonly Modelo5073RowDef[] = [
  {
    id: 'row-040',
    kind: 'data',
    producto: 'Gasolina Motor (B - 83 Octano)',
    fila: '040',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-041',
    kind: 'data',
    producto: 'Gasolina Regular (B - 91 Octano)',
    fila: '041',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-042',
    kind: 'data',
    producto: 'Gasolina Especial (B - 95 Octano)',
    fila: '042',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-098',
    kind: 'data',
    producto: 'Gasolina Gasolina de Avion (B - 100 Octano)',
    fila: '098',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-120',
    kind: 'data',
    producto: 'Combustible Diesel Especial',
    fila: '120',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-140',
    kind: 'data',
    producto: 'Combustible Diesel Regular',
    fila: '140',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-200',
    kind: 'data',
    producto: 'Grasas',
    fila: '200',
    um: 'Kg',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-220',
    kind: 'data',
    producto: 'Aceite lubricante motor',
    fila: '220',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-235',
    kind: 'data',
    producto: 'Aceite lubricante transmisión',
    fila: '235',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-260',
    kind: 'data',
    producto: 'Aceite lubricante industrial',
    fila: '260',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-275',
    kind: 'data',
    producto: 'Otros lubricantes',
    fila: '275',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-360',
    kind: 'data',
    producto: 'GLP facturado en unidades de volumen',
    fila: '360',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-370',
    kind: 'data',
    producto: 'GLP facturado en unidades de masa',
    fila: '370',
    um: 'Kg',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-700',
    kind: 'data',
    producto: 'Solvente Nafta especial',
    fila: '700',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-sep-1',
    kind: 'separator',
    producto: '',
    fila: '',
    um: '',
    blockedColumns: [],
  },
  {
    id: 'row-920',
    kind: 'data',
    producto: 'Combustible Diesel total en transporte',
    fila: '920',
    um: 'Miles L',
    blockedColumns: BLOCKED_FUEL_CARD_PARTIAL,
  },
  {
    id: 'row-950',
    kind: 'data',
    producto: 'Energía eléctrica consumida de la red',
    fila: '950',
    um: 'MW.h',
    blockedColumns: BLOCKED_ELECTRIC_ROW,
  },
  {
    id: 'row-952',
    kind: 'data',
    producto: 'Energía eléctrica facturada para Alumbrado Público',
    fila: '952',
    um: 'MW.h',
    blockedColumns: BLOCKED_ELECTRIC_ROW,
  },
  {
    id: 'row-section-gee',
    kind: 'section',
    producto: 'Sobre grupos electrógenos de emergencia y Sincronizados',
    fila: '',
    um: '',
    blockedColumns: BLOCKED_ALL,
  },
  {
    id: 'row-954',
    kind: 'data',
    producto: 'Cantidad',
    fila: '954',
    um: 'U',
    blockedColumns: BLOCKED_GEE_ONLY_ACUM,
  },
  {
    id: 'row-958',
    kind: 'data',
    producto: 'Potencia Instalada',
    fila: '958',
    um: 'MW',
    blockedColumns: BLOCKED_GEE_ONLY_ACUM,
  },
  {
    id: 'row-960',
    kind: 'data',
    producto: 'Energía eléctrica generada',
    fila: '960',
    um: 'MW.h',
    blockedColumns: BLOCKED_ELECTRIC_ROW,
  },
  {
    id: 'row-970',
    kind: 'data',
    producto: 'Diesel Total utilizado',
    fila: '970',
    um: 'Miles L',
    blockedColumns: [7, 8, 10, 11, 12, 13],
  },
  {
    id: 'row-980',
    kind: 'data',
    producto: 'Petróleo oil total utilizado',
    fila: '980',
    um: 'Miles L',
    blockedColumns: BLOCKED_TARJETA_COLS,
  },
  {
    id: 'row-999',
    kind: 'total',
    producto: 'SUMA DE CONTROL (pagina 1 de 1)',
    fila: '999',
    um: '',
    blockedColumns: [],
  },
];

export const MODELO_5073_MONTHS = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
] as const;

export const MODELO_5073_SIGNATORIES = [
  'DIRECTOR ÁREA ENERGÉTICA',
  'DIRECTOR ECONÓMICO',
  'DIRECTOR GENERAL',
] as const;

export const MODELO_5073_ACUMULADO_ANTERIOR_FILAS = [
  { fila: '041', producto: 'Gasolina Regular (B - 91 Octano)', um: 'Miles L' },
  { fila: '042', producto: 'Gasolina Especial (B - 95 Octano)', um: 'Miles L' },
  { fila: '140', producto: 'Combustible Diesel Regular', um: 'Miles L' },
  { fila: '220', producto: 'Aceite lubricante motor', um: 'Miles L' },
  { fila: '920', producto: 'Combustible Diesel total en transporte', um: 'Miles L' },
  { fila: '950', producto: 'Energía eléctrica consumida de la red', um: 'MW.h' },
  { fila: '954', producto: 'Cantidad (GEE)', um: 'U' },
  { fila: '958', producto: 'Potencia Instalada (GEE)', um: 'MW' },
  { fila: '960', producto: 'Energía eléctrica generada (GEE)', um: 'MW.h' },
  { fila: '970', producto: 'Diesel Total utilizado', um: 'Miles L' },
] as const;

export type Modelo5073AcumuladoFila =
  (typeof MODELO_5073_ACUMULADO_ANTERIOR_FILAS)[number]['fila'];

export const MODELO_5073_SALDOS_ANTERIORES_FIELDS = [
  {
    key: 'saldoAnteriorGasolinaMilesL',
    fila: '041',
    columna: 11,
    columnaLabel: 'Saldo Final',
    producto: 'Gasolina Regular (B - 91 Octano)',
    um: 'Miles L',
    autoChained: true,
  },
  {
    key: 'saldoAnterior042Col11',
    fila: '042',
    columna: 11,
    columnaLabel: 'Saldo Final',
    producto: 'Gasolina Especial (B - 95 Octano)',
    um: 'Miles L',
    autoChained: false,
  },
  {
    key: 'saldoAnterior140Col6',
    fila: '140',
    columna: 6,
    columnaLabel: 'Inventario Final',
    producto: 'Combustible Diesel Regular',
    um: 'Miles L',
    autoChained: false,
  },
  {
    key: 'saldoAnteriorDieselMilesL',
    fila: '140',
    columna: 11,
    columnaLabel: 'Saldo Final',
    producto: 'Combustible Diesel Regular',
    um: 'Miles L',
    autoChained: true,
  },
  {
    key: 'saldoAnterior220Col6',
    fila: '220',
    columna: 6,
    columnaLabel: 'Inventario Final',
    producto: 'Aceite lubricante motor',
    um: 'Miles L',
    autoChained: false,
  },
  {
    key: 'saldoAnterior970Col6',
    fila: '970',
    columna: 6,
    columnaLabel: 'Inventario Final',
    producto: 'Diesel Total utilizado',
    um: 'Miles L',
    autoChained: false,
  },
] as const;

export type Modelo5073SaldoAnteriorKey =
  (typeof MODELO_5073_SALDOS_ANTERIORES_FIELDS)[number]['key'];

export const MODELO_5073_MONTH_KEYS = [
  'm01',
  'm02',
  'm03',
  'm04',
  'm05',
  'm06',
  'm07',
  'm08',
  'm09',
  'm10',
  'm11',
  'm12',
] as const;

export type Modelo5073MonthKey = (typeof MODELO_5073_MONTH_KEYS)[number];

