import { describe, expect, it } from 'vitest';
import {
  computeCardSubmayorPeriod,
  computeCurrentBalancesMap,
  computeFincimexPeriod,
  computeFullCardChain,
  getApplicableFuelPrice,
  round2,
  sortMovementsChronologically,
  validateCardMovementChange,
  validateFincimexChange,
} from '../src/services/combustibleEngine';
import type { FincimexMovementRecord, FuelMovementRecord } from '../src/types/combustible';
import type {
  CombustibleRecord,
  CuentaFincimexRecord,
  TarjetaCombustibleRecord,
} from '../src/types/generales';

function makeFuel(overrides: Partial<CombustibleRecord> = {}): CombustibleRecord {
  return {
    id: 'fuel_diesel',
    nombre: 'Diésel Regular',
    precioPorLitro: 150,
    fechaVigencia: '2026-01-01',
    estado: 'Vigente',
    observaciones: '',
    historialPrecios: [
      {
        id: 'p1',
        precio: 120,
        fechaDesde: '2025-01-01',
        fechaHasta: '2025-12-31',
        observaciones: 'Tarifa 2025',
        registradoEn: '2025-01-01T00:00:00.000Z',
      },
      {
        id: 'p2',
        precio: 150,
        fechaDesde: '2026-01-01',
        fechaHasta: null,
        observaciones: 'Tarifa 2026',
        registradoEn: '2026-01-01T00:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function makeCard(overrides: Partial<TarjetaCombustibleRecord> = {}): TarjetaCombustibleRecord {
  return {
    id: 'tar_1',
    numeroTarjeta: '0669',
    combustibleId: 'fuel_diesel',
    vehiculoId: 'veh_1',
    estado: 'Activa',
    fechaVencimiento: '2028-12-31',
    saldoInicial: 12000,
    observaciones: '',
    ...overrides,
  };
}

function makeMov(overrides: Partial<FuelMovementRecord>): FuelMovementRecord {
  return {
    id: 'mov_1',
    fecha: '2026-01-10',
    hora: '09:00',
    createdAt: '2026-01-10T09:00:00.000Z',
    tarjetaId: 'tar_1',
    vehiculoId: 'veh_1',
    choferId: 'cho_1',
    combustibleId: 'fuel_diesel',
    numeroComprobante: 'COMP-001',
    tipoOperacion: 'Carga',
    litros: 50,
    precioAplicado: 150,
    importeCup: 7500,
    observaciones: '',
    ...overrides,
  };
}

describe('combustibleEngine', () => {
  describe('getApplicableFuelPrice', () => {
    it('devuelve precio 0 con fallback si no existe combustible', () => {
      const res = getApplicableFuelPrice(undefined, '2026-03-01');
      expect(res).toEqual({ precio: 0, fechaDesde: '', fechaHasta: null, isFallback: true });
    });

    it('selecciona el tramo histórico exacto y usa fallback para fechas anteriores al historial', () => {
      const fuel = makeFuel();

      expect(getApplicableFuelPrice(fuel, '2025-06-15')).toEqual({
        precio: 120,
        fechaDesde: '2025-01-01',
        fechaHasta: '2025-12-31',
        isFallback: false,
      });

      expect(getApplicableFuelPrice(fuel, '2026-02-10')).toEqual({
        precio: 150,
        fechaDesde: '2026-01-01',
        fechaHasta: null,
        isFallback: false,
      });

      expect(getApplicableFuelPrice(fuel, '2024-11-20')).toEqual({
        precio: 120,
        fechaDesde: '2025-01-01',
        fechaHasta: '2025-12-31',
        isFallback: true,
      });
    });

    it('usa el precio base del combustible cuando historialPrecios está vacío', () => {
      const fuel = makeFuel({ historialPrecios: [], precioPorLitro: 175, fechaVigencia: '2026-05-01' });
      expect(getApplicableFuelPrice(fuel, '2026-05-10')).toEqual({
        precio: 175,
        fechaDesde: '2026-05-01',
        fechaHasta: null,
        isFallback: false,
      });
    });
  });

  describe('sortMovementsChronologically y computeFullCardChain', () => {
    it('ordena por fecha, luego hora y createdAt antes de encadenar saldos', () => {
      const fuel = makeFuel();
      const card = makeCard({ saldoInicial: 12000 }); // 12000 / 120 = 100 L iniciales

      const movements: FuelMovementRecord[] = [
        makeMov({
          id: 'm2',
          fecha: '2026-01-15',
          hora: '14:00',
          createdAt: '2026-01-15T14:00:00.000Z',
          numeroComprobante: 'C-02',
          tipoOperacion: 'Consumo',
          litros: 40,
          importeCup: 6000,
        }),
        makeMov({
          id: 'm1',
          fecha: '2026-01-15',
          hora: '08:00',
          createdAt: '2026-01-15T16:00:00.000Z',
          numeroComprobante: 'C-01',
          tipoOperacion: 'Carga',
          litros: 20,
          importeCup: 3000,
        }),
      ];

      const sorted = sortMovementsChronologically(movements);
      expect(sorted.map((m) => m.id)).toEqual(['m1', 'm2']);

      const chain = computeFullCardChain(card, fuel, movements);
      expect(chain).toHaveLength(2);
      expect(chain[0]).toMatchObject({
        id: 'm1',
        saldoInicialCup: 12000,
        saldoInicialLitros: 100,
        cargaCup: 3000,
        cargaLitros: 20,
        saldoFinalCup: 15000,
        saldoFinalLitros: 120,
      });
      expect(chain[1]).toMatchObject({
        id: 'm2',
        saldoInicialCup: 15000,
        saldoInicialLitros: 120,
        consumoCup: 6000,
        consumoLitros: 40,
        saldoFinalCup: 9000,
        saldoFinalLitros: 80,
      });
    });

    it('mantiene el arrastre exacto entre meses en computeCardSubmayorPeriod y computeCurrentBalancesMap', () => {
      const fuel = makeFuel();
      const card = makeCard({ saldoInicial: 12000 }); // 100 L al precio inicial de 120
      const movements: FuelMovementRecord[] = [
        makeMov({
          id: 'dec-carga',
          fecha: '2025-12-20',
          numeroComprobante: 'C-DEC',
          tipoOperacion: 'Carga',
          litros: 50,
          precioAplicado: 120,
          importeCup: 6000,
        }),
        makeMov({
          id: 'jan-cons',
          fecha: '2026-01-05',
          numeroComprobante: 'C-JAN-1',
          tipoOperacion: 'Consumo',
          litros: 30,
          precioAplicado: 150,
          importeCup: 4500,
        }),
        makeMov({
          id: 'feb-cons',
          fecha: '2026-02-02',
          numeroComprobante: 'C-FEB-1',
          tipoOperacion: 'Consumo',
          litros: 10,
          precioAplicado: 150,
          importeCup: 1500,
        }),
      ];

      const jan = computeCardSubmayorPeriod(card, fuel, movements, '2026', '01');
      expect(jan.saldoInicialCup).toBe(18000);
      expect(jan.saldoInicialLitros).toBe(150);
      expect(jan.totalCargasLitros).toBe(0);
      expect(jan.totalConsumosLitros).toBe(30);
      expect(jan.totalConsumosCup).toBe(4500);
      expect(jan.saldoFinalCup).toBe(13500);
      expect(jan.saldoFinalLitros).toBe(120);
      expect(jan.movimientos.map((m) => m.id)).toEqual(['jan-cons']);

      const balances = computeCurrentBalancesMap([card], [fuel], movements);
      expect(balances.get('tar_1')).toEqual({
        saldoCup: 12000,
        saldoLitros: 110,
        movementsCount: 3,
      });
    });
  });

  describe('validateCardMovementChange', () => {
    it('rechaza comprobantes duplicados en la misma tarjeta (ignorando mayúsculas/espacios) pero permite editar el mismo ID', () => {
      const fuel = makeFuel();
      const card = makeCard({ saldoInicial: 15000 });
      const existing = makeMov({
        id: 'm1',
        fecha: '2026-01-10',
        numeroComprobante: 'VALE-100',
        tipoOperacion: 'Carga',
        litros: 10,
        importeCup: 1500,
      });

      const dupCandidate = makeMov({
        id: 'm2',
        fecha: '2026-01-11',
        numeroComprobante: ' vale-100 ',
        tipoOperacion: 'Carga',
        litros: 10,
        importeCup: 1500,
      });

      const dupCheck = validateCardMovementChange({
        nextMovements: [existing, dupCandidate],
        tarjeta: card,
        fuel,
        candidateMovement: dupCandidate,
      });
      expect(dupCheck.valid).toBe(false);
      expect(dupCheck.error).toContain('ya está registrado');

      const selfEdit = validateCardMovementChange({
        nextMovements: [existing],
        tarjeta: card,
        fuel,
        candidateMovement: { ...existing, observaciones: 'Editado' },
      });
      expect(selfEdit).toEqual({ valid: true, error: null });
    });

    it('rechaza cualquier operación que deje saldo negativo intermedio o final en la cadena cronológica', () => {
      const fuel = makeFuel();
      const card = makeCard({ saldoInicial: 1200 }); // 10 L a 120 CUP/L

      const bigConsumo = makeMov({
        id: 'm_neg',
        fecha: '2026-01-05',
        numeroComprobante: 'CONS-BIG',
        tipoOperacion: 'Consumo',
        litros: 15,
        importeCup: 2250,
      });

      const res = validateCardMovementChange({
        nextMovements: [bigConsumo],
        tarjeta: card,
        fuel,
        candidateMovement: bigConsumo,
      });
      expect(res.valid).toBe(false);
      expect(res.error).toContain('saldo negativo');
    });
  });

  describe('FINCIMEX submayor y validación', () => {
    const cuenta: CuentaFincimexRecord = {
      id: 'cta_1',
      identificacionCuenta: 'FINCIMEX-01',
      combustibleId: 'fuel_diesel',
      informacionCuenta: 'Cuenta principal',
      saldoCorrespondiente: 10000,
      estado: 'Activa',
      observaciones: '',
    };

    const entries: FincimexMovementRecord[] = [
      {
        id: 'f1',
        cuentaId: 'cta_1',
        fecha: '2026-01-05',
        createdAt: '2026-01-05T10:00:00.000Z',
        documento: 'DOC-01',
        debito: 2500,
        credito: 5000,
        enganchePos: 500,
        devoluciones: 200,
        otrasEntradas: 300,
        otrasSalidas: 100,
        observaciones: '',
      },
      {
        id: 'f2',
        cuentaId: 'cta_1',
        fecha: '2026-02-10',
        createdAt: '2026-02-10T10:00:00.000Z',
        documento: 'DOC-02',
        debito: 4000,
        credito: 1000,
        enganchePos: 0,
        devoluciones: 0,
        otrasEntradas: 0,
        otrasSalidas: 0,
        observaciones: '',
      },
    ];

    it('calcula entradas, salidas y arrastre de saldo por período en computeFincimexPeriod', () => {
      const jan = computeFincimexPeriod(cuenta, entries, '2026', '01');
      // Entradas ene = 5000 + 200 + 300 = 5500; Salidas ene = 2500 + 500 + 100 = 3100
      // Saldo final ene = 10000 + 5500 - 3100 = 12400
      expect(jan.saldoInicial).toBe(10000);
      expect(jan.totalCreditos).toBe(5000);
      expect(jan.totalDevoluciones).toBe(200);
      expect(jan.totalOtrasEntradas).toBe(300);
      expect(jan.totalDebitos).toBe(2500);
      expect(jan.totalEnganchesPos).toBe(500);
      expect(jan.totalOtrasSalidas).toBe(100);
      expect(jan.saldoFinal).toBe(12400);

      const feb = computeFincimexPeriod(cuenta, entries, '2026', '02');
      expect(feb.saldoInicial).toBe(12400);
      expect(feb.saldoFinal).toBe(round2(12400 + 1000 - 4000));
    });

    it('bloquea documentos duplicados y saldos negativos en validateFincimexChange', () => {
      const dup: FincimexMovementRecord = {
        ...entries[1],
        id: 'f3',
        documento: 'doc-01',
      };
      const dupRes = validateFincimexChange(cuenta, [...entries, dup], dup);
      expect(dupRes.valid).toBe(false);
      expect(dupRes.error).toContain('ya existe');

      const overdraft: FincimexMovementRecord = {
        ...entries[1],
        id: 'f4',
        documento: 'DOC-OVER',
        debito: 50000,
      };
      const negRes = validateFincimexChange(cuenta, [...entries, overdraft], overdraft);
      expect(negRes.valid).toBe(false);
      expect(negRes.error).toContain('saldo negativo');

      expect(validateFincimexChange(cuenta, entries)).toEqual({ valid: true, error: null });
    });
  });
});
