import { describe, expect, it } from 'vitest';
import {
  computeAsignadoForPeriod,
  computeConsumoForPeriod,
  computeElectricidadConsumoMwhForPeriod,
  computeGeeStatsForPeriod,
  computeGeeTarjetaConsumoForPeriod,
  computeRow140FlowForPeriod,
  isDieselRegularFor5073,
  isGasolinaEspecialFor5073,
  isGasolinaRegularFor5073,
  resolveCol6Inventory,
  resolveCol14ForRow,
  resolveSaldoAndCol11,
} from '../src/modules/combustible/components/modelo5073Calculations';
import type { BoletaAsignacionRecord } from '../src/services/boletaAsignacionRepository';
import {
  buildAcumuladoAnteriorKey,
  buildPeriodKey,
  type Modelo5073AcumuladoAnteriorRecord,
  type Modelo5073EntregaRecord,
} from '../src/services/modelo5073Repository';
import type { FuelMovementRecord } from '../src/types/combustible';
import type { AutolecturaRecord } from '../src/types/electricidad';
import type {
  CombustibleRecord,
  ServicioElectricoRecord,
  TarjetaCombustibleRecord,
} from '../src/types/generales';
import type { GrupoElectrogenoPersistedState } from '../src/types/grupoElectrogeno';

const fuels: CombustibleRecord[] = [
  {
    id: 'f_b90',
    nombre: 'Gasolina Regular (B-90)',
    precioPorLitro: 100,
    fechaVigencia: '2026-01-01',
    estado: 'Vigente',
    observaciones: '',
    historialPrecios: [],
  },
  {
    id: 'f_b94',
    nombre: 'Gasolina Especial (B-94)',
    precioPorLitro: 130,
    fechaVigencia: '2026-01-01',
    estado: 'Vigente',
    observaciones: '',
    historialPrecios: [],
  },
  {
    id: 'f_diesel',
    nombre: 'Diésel Regular',
    precioPorLitro: 150,
    fechaVigencia: '2026-01-01',
    estado: 'Vigente',
    observaciones: '',
    historialPrecios: [],
  },
];

const cards: TarjetaCombustibleRecord[] = [
  {
    id: 't_b90',
    numeroTarjeta: '1001',
    combustibleId: 'f_b90',
    vehiculoId: 'v1',
    estado: 'Activa',
    fechaVencimiento: '2028-12-31',
    saldoInicial: 50000,
    observaciones: '',
  },
  {
    id: 't_diesel',
    numeroTarjeta: '2001',
    combustibleId: 'f_diesel',
    vehiculoId: 'v2',
    estado: 'Activa',
    fechaVencimiento: '2028-12-31',
    saldoInicial: 150000,
    observaciones: '',
  },
  {
    id: 't_gee',
    numeroTarjeta: '3001',
    combustibleId: 'f_diesel',
    vehiculoId: null,
    estado: 'Activa',
    fechaVencimiento: '2028-12-31',
    saldoInicial: 300000,
    observaciones: '',
  },
];

const emptyGee: GrupoElectrogenoPersistedState = {
  version: 1,
  generators: [],
  operationTypes: [],
  operations: [],
  uneMonthly: [],
};

describe('modelo5073Calculations', () => {
  describe('clasificadores de portadores ONEI 5073-09', () => {
    it('identifica correctamente Gasolina Regular, Especial y Diésel Regular sin confundir B-83 ni B-100', () => {
      expect(isGasolinaRegularFor5073('Gasolina B-90')).toBe(true);
      expect(isGasolinaRegularFor5073('Gasolina Regular (B-91)')).toBe(true);
      expect(isGasolinaRegularFor5073('Gasolina Especial B-94')).toBe(false);
      expect(isGasolinaRegularFor5073('Gasolina de Avión B-100')).toBe(false);
      expect(isGasolinaRegularFor5073('Gasolina Motor B-83')).toBe(false);

      expect(isGasolinaEspecialFor5073('Gasolina Especial B-94')).toBe(true);
      expect(isGasolinaEspecialFor5073('B95')).toBe(true);
      expect(isGasolinaEspecialFor5073('Gasolina B-90')).toBe(false);

      expect(isDieselRegularFor5073('Diésel Regular')).toBe(true);
      expect(isDieselRegularFor5073('Gasoil')).toBe(true);
      expect(isDieselRegularFor5073('Diésel Especial')).toBe(false);
    });
  });

  describe('Columna 7 (Asignado), Columna 9 (Consumo) y encadenamiento Columna 11 (Saldo Final Tarjeta)', () => {
    const fuelNameById = new Map(fuels.map((f) => [f.id, f.nombre]));
    const boletas: BoletaAsignacionRecord[] = [
      {
        id: 'bol_jan',
        fecha: '2026-01-03',
        year: 2026,
        month: 1,
        numeroBoleta: 'BOL-01',
        lineas: [
          { combustibleId: 'f_b90', combustibleNombre: 'Gasolina Regular (B-90)', cantidadLitros: 2000, precioAplicado: 100, importeCup: 200000 },
          { combustibleId: 'f_diesel', combustibleNombre: 'Diésel Regular', cantidadLitros: 5000, precioAplicado: 150, importeCup: 750000 },
        ],
        totalLitros: 7000,
        totalImporteCup: 950000,
        createdAt: '2026-01-03T00:00:00.000Z',
        createdBy: 'Admin',
        updatedAt: '2026-01-03T00:00:00.000Z',
        updatedBy: 'Admin',
      },
      {
        id: 'bol_feb',
        fecha: '2026-02-02',
        year: 2026,
        month: 2,
        numeroBoleta: 'BOL-02',
        lineas: [
          { combustibleId: 'f_b90', combustibleNombre: 'Gasolina Regular (B-90)', cantidadLitros: 1500, precioAplicado: 100, importeCup: 150000 },
        ],
        totalLitros: 1500,
        totalImporteCup: 150000,
        createdAt: '2026-02-02T00:00:00.000Z',
        createdBy: 'Admin',
        updatedAt: '2026-02-02T00:00:00.000Z',
        updatedBy: 'Admin',
      },
    ];

    const movements: FuelMovementRecord[] = [
      {
        id: 'mv1',
        fecha: '2026-01-12',
        createdAt: '2026-01-12T10:00:00.000Z',
        tarjetaId: 't_b90',
        vehiculoId: 'v1',
        choferId: 'ch1',
        combustibleId: 'f_b90',
        numeroComprobante: 'MC-1',
        tipoOperacion: 'Consumo',
        litros: 1200,
        precioAplicado: 100,
        importeCup: 120000,
        observaciones: '',
      },
      {
        id: 'mv2',
        fecha: '2026-02-14',
        createdAt: '2026-02-14T10:00:00.000Z',
        tarjetaId: 't_b90',
        vehiculoId: 'v1',
        choferId: 'ch1',
        combustibleId: 'f_b90',
        numeroComprobante: 'MC-2',
        tipoOperacion: 'Consumo',
        litros: 1000,
        precioAplicado: 100,
        importeCup: 100000,
        observaciones: '',
      },
    ];

    it('convierte asignaciones y consumos a Miles L correctamente', () => {
      const asigJan = computeAsignadoForPeriod(boletas, fuelNameById, 2026, 1);
      expect(asigJan.gasolinaLitros).toBe(2000);
      expect(asigJan.gasolinaMilesL).toBe(2);
      expect(asigJan.dieselMilesL).toBe(5);

      const consJan = computeConsumoForPeriod(fuels, cards, movements, 2026, 1);
      expect(consJan.gasolinaLitros).toBe(1200);
      expect(consJan.gasolinaMilesL).toBe(1.2);
    });

    it('encadena Col. 11 automáticamente desde un saldo manual previo y reporta missing sin ancla', () => {
      const entregasByKey = new Map<string, Modelo5073EntregaRecord>([
        [
          buildPeriodKey(2026, 1),
          {
            id: '2026-01',
            year: 2026,
            month: 1,
            fechaEntrega: '2026-02-05',
            saldoAnteriorGasolinaMilesL: 3.5,
            updatedAt: '2026-02-05T00:00:00.000Z',
            updatedBy: 'Admin',
          },
        ],
      ]);

      // Enero (manual): 3.50 + 2.00 - 1.20 = 4.30 Miles L
      const janRes = resolveSaldoAndCol11(
        'gasolina',
        2026,
        1,
        entregasByKey,
        boletas,
        fuelNameById,
        fuels,
        cards,
        movements
      );
      expect(janRes).toEqual({
        saldoAnterior: 3.5,
        saldoSource: 'manual',
        sourcePeriodKey: null,
        col7MilesL: 2,
        col9MilesL: 1.2,
        col11: 4.3,
      });

      // Febrero (auto): arrastra 4.30 + 1.50 - 1.00 = 4.80 Miles L
      const febRes = resolveSaldoAndCol11(
        'gasolina',
        2026,
        2,
        entregasByKey,
        boletas,
        fuelNameById,
        fuels,
        cards,
        movements
      );
      expect(febRes).toEqual({
        saldoAnterior: 4.3,
        saldoSource: 'auto',
        sourcePeriodKey: '2026-01',
        col7MilesL: 1.5,
        col9MilesL: 1,
        col11: 4.8,
      });

      // Sin saldo base en diésel -> missing
      const dieselMissing = resolveSaldoAndCol11(
        'diesel',
        2026,
        2,
        entregasByKey,
        boletas,
        fuelNameById,
        fuels,
        cards,
        movements
      );
      expect(dieselMissing.saldoSource).toBe('missing');
      expect(dieselMissing.col11).toBeNull();
    });
  });

  describe('Grupo Electrógeno, Fila 140, Fila 970 (Col. 6) y Fila 950 / Columna 14 acumulada', () => {
    const geeState: GrupoElectrogenoPersistedState = {
      version: 1,
      generators: [
        {
          id: 'gen_1',
          provincia: 'Artemisa',
          municipio: 'Mariel',
          organismo: 'INRH',
          empresa: 'EAAAM',
          entidadObjetivo: 'Planta Mariel',
          marca: 'FG Wilson',
          capacidadKva: 250,
          idgee: 'GEE-01',
          estado: 'Activo',
          tarjetaId: 't_gee',
          parameters: {
            indiceSinCargaLh: 5,
            indiceConCargaLh: 25,
            coeficienteEnergia: 3.5,
            parametroCoberturaReserva1: 24,
            parametroCoberturaReserva2: 48,
            recordatorioOperativo: '',
          },
          parameterHistory: [],
          createdAt: '2026-01-01T00:00:00.000Z',
          createdBy: 'Admin',
          updatedAt: '2026-01-01T00:00:00.000Z',
          updatedBy: 'Admin',
        },
      ],
      operationTypes: [],
      operations: [
        {
          id: 'op_jan',
          generatorId: 'gen_1',
          fecha: '2026-01-10',
          tipoOperacion: 'SC',
          horaInicial: '08:00',
          horaFinal: '12:00',
          horometroInicial: 100,
          horometroFinal: 104,
          combustibleAbastecido: 1500,
          combustibleConsumido: 500,
          existenciaInicialManual: 1000,
          coeficienteEnergiaAplicado: 3.5,
          observaciones: '',
          firmaSupervisor: 'Sup',
          createdAt: '2026-01-10T12:00:00.000Z',
          createdBy: 'Admin',
          updatedAt: '2026-01-10T12:00:00.000Z',
          updatedBy: 'Admin',
        },
      ],
      uneMonthly: [],
    };

    const geeCardMovements: FuelMovementRecord[] = [
      {
        id: 'mov_gee_1',
        fecha: '2026-01-11',
        createdAt: '2026-01-11T10:00:00.000Z',
        tarjetaId: 't_gee',
        vehiculoId: null,
        choferId: null,
        combustibleId: 'f_diesel',
        numeroComprobante: 'GEE-CARD-1',
        tipoOperacion: 'Consumo',
        litros: 200,
        precioAplicado: 150,
        importeCup: 30000,
        observaciones: '',
      },
    ];

    it('calcula métricas GEE y flujo Fila 140 descontando el consumo en tarjeta vinculada al GEE', () => {
      const geeStats = computeGeeStatsForPeriod(geeState, 2026, 1);
      expect(geeStats.cantidadActivos).toBe(1);
      expect(geeStats.potenciaInstaladaMw).toBe(0.25);
      expect(geeStats.abastecidoMilesL).toBe(1.5);
      expect(geeStats.consumidoMilesL).toBe(0.5);
      // energiaGenerada = 500 * 3.5 = 1750 kWh = 1.75 MWh
      expect(geeStats.energiaGeneradaMwh).toBe(1.75);
      // existenciaFinal = (1000 + 1500 - 500) / 1000 = 2.00 Miles L
      expect(geeStats.existenciaFinalMilesL).toBe(2);

      const tarjetaStats = computeGeeTarjetaConsumoForPeriod(
        geeState,
        fuels,
        cards,
        geeCardMovements,
        2026,
        1
      );
      expect(tarjetaStats.hasLinkedCard).toBe(true);
      expect(tarjetaStats.consumoMilesL).toBe(0.2);

      // Fila 140: col1 = abastecidoMilesL (1.50), col3 = 0.50 (GEE) - 0.20 (tarjeta) = 0.30
      const flow140 = computeRow140FlowForPeriod(
        geeState,
        fuels,
        cards,
        geeCardMovements,
        2026,
        1
      );
      expect(flow140).toEqual({ col1: 1.5, col2: 0, col3: 0.3, col4: 0, col5: 0 });
    });

    it('resuelve Col. 6 para filas 970, 140 y 220 con ancla manual, arrastre o cadena GEE', () => {
      const entregas = new Map<string, Modelo5073EntregaRecord>([
        [
          buildPeriodKey(2026, 1),
          {
            id: '2026-01',
            year: 2026,
            month: 1,
            fechaEntrega: '2026-02-05',
            saldoAnterior140Col6: 4.0,
            saldoAnterior220Col6: 0.85,
            saldoAnterior970Col6: 1.0,
            updatedAt: '2026-02-05T00:00:00.000Z',
            updatedBy: 'Admin',
          },
        ],
      ]);

      // Fila 970 en enero con manual 1.00: 1.00 + 1.50 - 0.50 = 2.00
      const r970Jan = resolveCol6Inventory('970', 2026, 1, entregas, geeState);
      expect(r970Jan.source).toBe('manual');
      expect(r970Jan.value).toBe(2);

      // Fila 970 en febrero hereda 2.00
      const r970Feb = resolveCol6Inventory('970', 2026, 2, entregas, geeState);
      expect(r970Feb.source).toBe('auto');
      expect(r970Feb.value).toBe(2);

      // Fila 970 sin entregas manuales recurre a gee_chain
      const r970Chain = resolveCol6Inventory('970', 2026, 1, new Map(), geeState);
      expect(r970Chain.source).toBe('gee_chain');
      expect(r970Chain.value).toBe(2);

      // Fila 140 en enero: 4.00 + 1.50 - 0.30 = 5.20
      const r140Jan = resolveCol6Inventory(
        '140',
        2026,
        1,
        entregas,
        geeState,
        fuels,
        cards,
        geeCardMovements
      );
      expect(r140Jan.source).toBe('manual');
      expect(r140Jan.value).toBe(5.2);

      // Fila 220 hereda inventario histórico
      const r220Feb = resolveCol6Inventory('220', 2026, 2, entregas, emptyGee);
      expect(r220Feb.source).toBe('auto');
      expect(r220Feb.value).toBe(0.85);
    });

    it('calcula consumo eléctrico MWh (fila 950) y Col. 14 anclada + calculada para múltiples filas', () => {
      const servicios: ServicioElectricoRecord[] = [
        {
          id: 'svc_1',
          municipio: 'Mariel',
          ruta: 'R1',
          folio: 'F1',
          codigoCliente: 'CLI-1',
          tipoConsumidor: 'MAYOR',
          nombreServicio: 'Bombeo 1',
          tarifa: 'M1A',
          demandaContratada: 50,
          numeroMetroActivo: 'M-100',
          observaciones: '',
        },
      ];
      const readings: AutolecturaRecord[] = [
        {
          id: 'al1',
          servicioId: 'svc_1',
          fecha: '2026-02-01',
          createdAt: '2026-02-01T07:00:00.000Z',
          lecturaPico: 100,
          lecturaDia: 1000,
          lecturaMadrugada: 400,
          lecturaReactivo: 50,
          observaciones: '',
        },
        {
          id: 'al2',
          servicioId: 'svc_1',
          fecha: '2026-02-02',
          createdAt: '2026-02-02T07:00:00.000Z',
          lecturaPico: 300, // +200
          lecturaDia: 2000, // +1000
          lecturaMadrugada: 700, // +300 -> total 1500 kWh = 1.5 MWh
          lecturaReactivo: 70,
          observaciones: '',
        },
      ];

      expect(computeElectricidadConsumoMwhForPeriod(servicios, readings, 2026, 2)).toBe(1.5);

      const acumByKey = new Map<string, Modelo5073AcumuladoAnteriorRecord>([
        [
          buildAcumuladoAnteriorKey(2026, '950'),
          {
            id: '2026-950',
            year: 2026,
            fila: '950',
            m01: 10.5,
            m02: null,
            m03: null,
            m04: null,
            m05: null,
            m06: null,
            m07: null,
            m08: null,
            m09: null,
            m10: null,
            m11: null,
            m12: null,
            updatedAt: '2026-02-01T00:00:00.000Z',
            updatedBy: 'Admin',
          },
        ],
      ]);

      const col14Elec = resolveCol14ForRow({
        fila: '950',
        year: 2026,
        month: 2,
        acumuladoByKey: acumByKey,
        combustibles: fuels,
        tarjetas: cards,
        fuelMovements: [],
        serviciosElectricos: servicios,
        electricidadReadings: readings,
        gee: emptyGee,
      });

      expect(col14Elec.source).toBe('anchored');
      expect(col14Elec.anchorMonth).toBe(1);
      expect(col14Elec.anchorValue).toBe(10.5);
      expect(col14Elec.periodDelta).toBe(1.5);
      expect(col14Elec.value).toBe(12);

      // Fila 954 devuelve instantánea de GEE activos
      const col14Generators = resolveCol14ForRow({
        fila: '954',
        year: 2026,
        month: 1,
        acumuladoByKey: new Map(),
        combustibles: fuels,
        tarjetas: cards,
        fuelMovements: [],
        serviciosElectricos: servicios,
        electricidadReadings: readings,
        gee: geeState,
      });
      expect(col14Generators.source).toBe('live_snapshot');
      expect(col14Generators.value).toBe(1);
    });
  });
});
