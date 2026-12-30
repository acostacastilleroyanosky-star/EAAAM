export type FuelOperationType = 'Carga' | 'Consumo';

export interface FuelMovementRecord {
  id: string;
  fecha: string; // YYYY-MM-DD
  hora?: string; // HH:mm opcional del comprobante
  createdAt: string; // ISO timestamp para orden cronológico exacto en un mismo día
  tarjetaId: string;
  vehiculoId: string | null;
  choferId: string | null;
  combustibleId: string;
  numeroComprobante: string;
  tipoOperacion: FuelOperationType;
  litros: number;
  precioAplicado: number;
  importeCup: number;
  observaciones: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ComputedCardMovement extends FuelMovementRecord {
  saldoInicialCup: number;
  saldoInicialLitros: number;
  cargaCup: number;
  cargaLitros: number;
  consumoCup: number;
  consumoLitros: number;
  saldoFinalCup: number;
  saldoFinalLitros: number;
}

export interface CardSubmayorPeriodResult {
  tarjetaId: string;
  saldoInicialCup: number;
  saldoInicialLitros: number;
  totalCargasCup: number;
  totalCargasLitros: number;
  totalConsumosCup: number;
  totalConsumosLitros: number;
  saldoFinalCup: number;
  saldoFinalLitros: number;
  movimientos: ComputedCardMovement[];
}

export interface FincimexMovementRecord {
  id: string;
  cuentaId: string;
  fecha: string; // YYYY-MM-DD
  createdAt: string;
  documento: string;
  debito: number;
  credito: number;
  enganchePos: number;
  devoluciones: number;
  otrasEntradas: number;
  otrasSalidas: number;
  observaciones: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ComputedFincimexMovement extends FincimexMovementRecord {
  saldoInicial: number;
  totalEntradas: number;
  totalSalidas: number;
  saldoFinal: number;
}

export interface FincimexPeriodResult {
  cuentaId: string;
  saldoInicial: number;
  totalDebitos: number;
  totalCreditos: number;
  totalEnganchesPos: number;
  totalDevoluciones: number;
  totalOtrasEntradas: number;
  totalOtrasSalidas: number;
  saldoFinal: number;
  movimientos: ComputedFincimexMovement[];
}

export interface ApplicablePriceResult {
  precio: number;
  fechaDesde: string;
  fechaHasta: string | null;
  isFallback: boolean;
}
