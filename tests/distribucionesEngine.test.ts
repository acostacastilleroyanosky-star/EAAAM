import { describe, expect, it } from 'vitest';
import {
  buildDailyDistributionDocument,
  computeAllAssignmentMetrics,
  computeAllPlanMetrics,
  computeConsolidatedLoadsAndSupplies,
  computeControlDistributionRows,
  computeDistribucionesDashboardStats,
  resolveCardRelation,
  resolveEffectiveDetailMetrics,
  resolveExecutionStatus,
  resolveFuelSlot,
} from '../src/services/distribucionesEngine';
import type { FuelMovementRecord } from '../src/types/combustible';
import type {
  DailyDistributionDetailRecord,
  DailyDistributionRecord,
  DistribucionesAuxiliaryCatalogs,
  FuelAssignmentRecord,
  FuelPlanRecord,
  OtherFuelSupplyRecord,
} from '../src/types/distribuciones';
import { CHOFER_CAJA_ID, type GeneralesCatalogState } from '../src/types/generales';
import type { GeneratorOperationRecord, GeneratorRecord } from '../src/types/grupoElectrogeno';

const auxiliary: DistribucionesAuxiliaryCatalogs = {
  codigoEntidad: '113-0-14518',
  nombreEntidad: 'EAA Aguas Mariel',
  aprobadoPorDefault: 'Director General',
  excluirTarjetasReservaEnDiaria: true,
  excluirSinVehiculoOperativoEnDiaria: true,
  fuelSlotMappings: { f_custom_b90: 'B-90' },
  procedimientosAbastecimiento: ['Cupo directo'],
};

const catalogs: GeneralesCatalogState = {
  combustible: [
    {
      id: 'f_diesel',
      nombre: 'Diésel Regular',
      precioPorLitro: 150,
      fechaVigencia: '2026-01-01',
      estado: 'Vigente',
      observaciones: '',
      historialPrecios: [
        {
          id: 'hp1',
          precio: 120,
          fechaDesde: '2025-01-01',
          fechaHasta: '2025-12-31',
          observaciones: '',
          registradoEn: '2025-01-01T00:00:00.000Z',
        },
        {
          id: 'hp2',
          precio: 150,
          fechaDesde: '2026-01-01',
          fechaHasta: null,
          observaciones: '',
          registradoEn: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    {
      id: 'f_custom_b90',
      nombre: 'Nafta Especialmente Etiquetada',
      precioPorLitro: 100,
      fechaVigencia: '2026-01-01',
      estado: 'Vigente',
      observaciones: '',
      historialPrecios: [],
    },
  ],
  choferes: [
    {
      id: 'ch_1',
      nombreApellidos: 'Carlos Pérez',
      carneIdentidad: '850101',
      numeroLicencia: 'L-100',
      telefono: '555-1234',
      observaciones: '',
    },
  ],
  vehiculos: [
    {
      id: 'v_activo',
      matricula: 'B-123456',
      marca: 'Kamaz',
      modelo: '65115',
      tipoVehiculo: 'Camión cisterna',
      area: 'Operaciones',
      choferId: 'ch_1',
      capacidadTanque: 300,
      indiceConsumoKm: 3.5,
      indiceConsumoHoras: 0,
      estado: 'Activo',
    },
    {
      id: 'v_caja_paralizado',
      matricula: 'B-999999',
      marca: 'UAZ',
      modelo: '469',
      tipoVehiculo: 'Jeep',
      area: 'Taller',
      choferId: CHOFER_CAJA_ID,
      capacidadTanque: 80,
      indiceConsumoKm: 8,
      indiceConsumoHoras: 0,
      estado: 'Paralizado',
    },
  ],
  tarjetas: [
    {
      id: 'tar_1',
      numeroTarjeta: '0669',
      combustibleId: 'f_diesel',
      vehiculoId: 'v_activo',
      estado: 'Activa',
      fechaVencimiento: '2028-12-31',
      saldoInicial: 15000,
      observaciones: '',
    },
    {
      id: 'tar_res',
      numeroTarjeta: '0999',
      combustibleId: 'f_diesel',
      vehiculoId: 'v_caja_paralizado',
      estado: 'Reserva',
      fechaVencimiento: '2028-12-31',
      saldoInicial: 0,
      observaciones: '',
    },
  ],
  fincimex: [],
  servicios_electricos: [],
  actividades: [],
  areas: [],
  tipos_vehiculo: [],
  historial_chofer_vehiculo: [],
};

describe('distribucionesEngine', () => {
  it('resuelve slots de combustible por mapeo explícito o normalización de nombre', () => {
    expect(resolveFuelSlot(catalogs.combustible[1], auxiliary.fuelSlotMappings)).toBe('B-90');
    expect(resolveFuelSlot(catalogs.combustible[0], {})).toBe('DIESEL');
    expect(
      resolveFuelSlot(
        {
          id: 'b94',
          nombre: 'Gasolina Especial B-94',
          precioPorLitro: 130,
          fechaVigencia: '2026-01-01',
          estado: 'Vigente',
          observaciones: '',
          historialPrecios: [],
        },
        {}
      )
    ).toBe('B-94');
    expect(resolveFuelSlot(undefined, {})).toBeNull();
  });

  it('clasifica el estado de ejecución con tolerancia de redondeo de 0.01', () => {
    expect(resolveExecutionStatus(100, 0)).toBe('Pendiente');
    expect(resolveExecutionStatus(100, 50)).toBe('Parcial');
    expect(resolveExecutionStatus(100, 99.99)).toBe('Cumplido');
    expect(resolveExecutionStatus(100, 100.01)).toBe('Cumplido');
    expect(resolveExecutionStatus(100, 105)).toBe('Excedido');
    expect(resolveExecutionStatus(0, 10)).toBe('Excedido');
  });

  it('evalúa relaciones de tarjeta, exclusión de reserva/paralizado y responsable Caja', () => {
    const relActive = resolveCardRelation(catalogs.tarjetas[0], catalogs, auxiliary);
    expect(relActive.isOrdinaryEligible).toBe(true);
    expect(relActive.responsable).toBe('Carlos Pérez');
    expect(relActive.warnings).toEqual([]);

    const relReserva = resolveCardRelation(catalogs.tarjetas[1], catalogs, auxiliary);
    expect(relReserva.isOrdinaryEligible).toBe(false);
    expect(relReserva.isReserva).toBe(true);
    expect(relReserva.isOperativeVehicle).toBe(false);
    expect(relReserva.responsable).toBe('Caja');
  });

  it('recalcula litros de detalles vinculados a movimientos de combustible usando tarifa histórica', () => {
    const mov: FuelMovementRecord = {
      id: 'mov_10',
      fecha: '2026-02-10',
      createdAt: '2026-02-10T08:00:00.000Z',
      tarjetaId: 'tar_1',
      vehiculoId: 'v_activo',
      choferId: 'ch_1',
      combustibleId: 'f_diesel',
      numeroComprobante: 'CP-10',
      tipoOperacion: 'Carga',
      litros: 80, // digitado mal originalmente
      precioAplicado: 150,
      importeCup: 15000, // 15000 / 150 = 100 L reales
      observaciones: '',
    };

    const detail: DailyDistributionDetailRecord = {
      id: 'det_1',
      distributionId: 'dist_1',
      fecha: '2026-02-10',
      tarjetaId: 'tar_1',
      numeroTarjetaSnapshot: '0669',
      vehiculoId: 'v_activo',
      choferId: 'ch_1',
      combustibleId: 'f_diesel',
      planId: 'plan_1',
      assignmentId: 'asg_1',
      sourceMovementId: 'mov_10',
      numeroComprobante: 'CP-10',
      origen: 'movimientos_combustible',
      planLitros: 100,
      litros: 80,
      precioAplicado: 150,
      importeCup: 15000,
      observaciones: '',
      createdAt: '2026-02-10T08:00:00.000Z',
      createdBy: 'Op',
      updatedAt: '2026-02-10T08:00:00.000Z',
      updatedBy: 'Op',
    };

    const effective = resolveEffectiveDetailMetrics(detail, [mov], catalogs);
    expect(effective.litros).toBe(100);
    expect(effective.precioAplicado).toBe(150);
    expect(effective.importeCup).toBe(15000);
    expect(effective.warningMessage).toContain('Litros recalculados');
  });

  it('construye la Distribución Diaria, métricas de planes/asignaciones, control y resumen consolidado sin duplicados', () => {
    const plans: FuelPlanRecord[] = [
      {
        id: 'plan_1',
        codigo: 'PL-2026-02',
        nombre: 'Plan Febrero Diésel',
        year: 2026,
        month: 2,
        combustibleId: 'f_diesel',
        cantidadPlanificadaLitros: 500,
        importePlanificadoCup: 75000,
        estado: 'En ejecución',
        observaciones: '',
        modificationHistory: [],
        createdAt: '2026-02-01T00:00:00.000Z',
        createdBy: 'Admin',
        updatedAt: '2026-02-01T00:00:00.000Z',
        updatedBy: 'Admin',
      },
    ];

    const assignments: FuelAssignmentRecord[] = [
      {
        id: 'asg_1',
        planId: 'plan_1',
        year: 2026,
        month: 2,
        tarjetaId: 'tar_1',
        numeroTarjetaSnapshot: '0669',
        vehiculoId: 'v_activo',
        choferId: 'ch_1',
        combustibleId: 'f_diesel',
        area: 'Operaciones',
        cantidadAsignadaLitros: 200,
        importeAsignadoCup: 30000,
        estado: 'Activa',
        observaciones: '',
        createdAt: '2026-02-01T00:00:00.000Z',
        createdBy: 'Admin',
        updatedAt: '2026-02-01T00:00:00.000Z',
        updatedBy: 'Admin',
      },
    ];

    const distributions: DailyDistributionRecord[] = [
      {
        id: 'dist_1',
        codigo: 'DD-20260210',
        fecha: '2026-02-10',
        year: 2026,
        month: 2,
        codigoEntidad: '113-0-14518',
        nombreEntidad: 'EAA Aguas Mariel',
        aprobadoPor: 'Director',
        observaciones: '',
        estado: 'Confirmada',
        createdAt: '2026-02-10T10:00:00.000Z',
        createdBy: 'Op',
        updatedAt: '2026-02-10T10:00:00.000Z',
        updatedBy: 'Op',
      },
    ];

    const details: DailyDistributionDetailRecord[] = [
      {
        id: 'det_synced',
        distributionId: 'dist_1',
        fecha: '2026-02-10',
        tarjetaId: 'tar_1',
        numeroTarjetaSnapshot: '0669',
        vehiculoId: 'v_activo',
        choferId: 'ch_1',
        combustibleId: 'f_diesel',
        planId: 'plan_1',
        assignmentId: 'asg_1',
        sourceMovementId: 'mov_synced',
        numeroComprobante: 'CP-SYNC',
        origen: 'movimientos_combustible',
        planLitros: 200,
        litros: 100,
        precioAplicado: 150,
        importeCup: 15000,
        observaciones: '',
        createdAt: '2026-02-10T09:00:00.000Z',
        createdBy: 'Op',
        updatedAt: '2026-02-10T09:00:00.000Z',
        updatedBy: 'Op',
      },
    ];

    const fuelMovements: FuelMovementRecord[] = [
      {
        id: 'mov_synced',
        fecha: '2026-02-10',
        createdAt: '2026-02-10T09:00:00.000Z',
        tarjetaId: 'tar_1',
        vehiculoId: 'v_activo',
        choferId: 'ch_1',
        combustibleId: 'f_diesel',
        numeroComprobante: 'CP-SYNC',
        tipoOperacion: 'Carga',
        litros: 100,
        precioAplicado: 150,
        importeCup: 15000,
        observaciones: '',
      },
      {
        id: 'mov_unsynced',
        fecha: '2026-02-10',
        createdAt: '2026-02-10T11:00:00.000Z',
        tarjetaId: 'tar_1',
        vehiculoId: 'v_activo',
        choferId: 'ch_1',
        combustibleId: 'f_diesel',
        numeroComprobante: 'CP-UNSYNC',
        tipoOperacion: 'Carga',
        litros: 50,
        precioAplicado: 150,
        importeCup: 7500,
        observaciones: '',
      },
      {
        id: 'mov_consumo_ignorado',
        fecha: '2026-02-10',
        createdAt: '2026-02-10T12:00:00.000Z',
        tarjetaId: 'tar_1',
        vehiculoId: 'v_activo',
        choferId: 'ch_1',
        combustibleId: 'f_diesel',
        numeroComprobante: 'CP-CONS',
        tipoOperacion: 'Consumo',
        litros: 20,
        precioAplicado: 150,
        importeCup: 3000,
        observaciones: '',
      },
    ];

    const docModel = buildDailyDistributionDocument({
      fecha: '2026-02-10',
      catalogs,
      fuelMovements,
      plans,
      assignments,
      distributions,
      details,
      auxiliary,
    });

    expect(docModel.ordinaryRows).toHaveLength(1);
    expect(docModel.excludedRows).toHaveLength(1);
    expect(docModel.unsyncedMovementsCount).toBe(1);
    // 100 L guardados + 50 L vista previa = 150 L en diesel (22 500 CUP)
    expect(docModel.totals.diesel.litros).toBe(150);
    expect(docModel.totals.diesel.importeCup).toBe(22500);
    expect(docModel.totals.totalPlanLitros).toBe(200);

    const planMetrics = computeAllPlanMetrics({
      plans,
      assignments,
      details,
      fuelMovements,
      catalogs,
      auxiliary,
    });
    expect(planMetrics[0]).toMatchObject({
      planificadoLitros: 500,
      asignadoLitros: 200,
      distribuidoLitros: 100,
      saldoPorAsignarLitros: 300,
      saldoPendienteDistribuirLitros: 400,
      porcentajeAsignado: 40,
      porcentajeCumplimiento: 20,
      executionStatus: 'Parcial',
    });

    const assignmentMetrics = computeAllAssignmentMetrics({
      assignments,
      plans,
      details,
      fuelMovements,
      catalogs,
      auxiliary,
    });
    expect(assignmentMetrics[0]).toMatchObject({
      asignadoLitros: 200,
      distribuidoLitros: 100,
      diferenciaLitros: 100,
      porcentajeCumplimiento: 50,
      executionStatus: 'Parcial',
    });

    const controlRows = computeControlDistributionRows({
      plans,
      assignments,
      details,
      fuelMovements,
      catalogs,
      auxiliary,
    });
    expect(controlRows).toHaveLength(1);
    expect(controlRows[0].scope).toBe('asignacion_tarjeta');

    const otherSupplies: OtherFuelSupplyRecord[] = [
      {
        id: 'oth_1',
        fecha: '2026-02-12',
        combustibleId: 'f_diesel',
        procedimiento: 'Cupo directo',
        documento: 'VALE-EXT-1',
        destino: 'Cisterna',
        litros: 300,
        precioAplicado: 150,
        importeCup: 45000,
        observaciones: '',
        createdAt: '2026-02-12T08:00:00.000Z',
        createdBy: 'Op',
        updatedAt: '2026-02-12T08:00:00.000Z',
        updatedBy: 'Op',
      },
    ];
    const geeGens: GeneratorRecord[] = [
      {
        id: 'g1',
        provincia: 'Artemisa',
        municipio: 'Mariel',
        organismo: 'INRH',
        empresa: 'EAAAM',
        entidadObjetivo: 'Planta',
        marca: 'Perkins',
        capacidadKva: 100,
        idgee: 'GEE-10',
        estado: 'Activo',
        parameters: {
          indiceSinCargaLh: 3,
          indiceConCargaLh: 10,
          coeficienteEnergia: 3.4,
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
    ];
    const geeOps: GeneratorOperationRecord[] = [
      {
        id: 'gop1',
        generatorId: 'g1',
        fecha: '2026-02-15',
        tipoOperacion: 'Abast',
        horaInicial: '08:00',
        horaFinal: '08:00',
        horometroInicial: 10,
        horometroFinal: 10,
        combustibleAbastecido: 400,
        combustibleConsumido: 0,
        coeficienteEnergiaAplicado: 3.4,
        observaciones: '',
        firmaSupervisor: 'Sup',
        createdAt: '2026-02-15T08:00:00.000Z',
        createdBy: 'Op',
        updatedAt: '2026-02-15T08:00:00.000Z',
        updatedBy: 'Op',
      },
    ];

    const consolidated = computeConsolidatedLoadsAndSupplies({
      fuelMovements,
      otherSupplies,
      geeGenerators: geeGens,
      geeOperations: geeOps,
      catalogs,
    });
    // 2 cargas de tarjeta + 1 otro abastecimiento + 1 GEE (el Consumo no se incluye)
    expect(consolidated).toHaveLength(4);
    expect(consolidated.map((c) => c.id)).toEqual([
      'src-gee-gop1',
      'src-other-oth_1',
      'src-mov-mov_synced',
      'src-mov-mov_unsynced',
    ]);
    expect(consolidated[0].importeCup).toBe(60000); // 400 * 150

    const stats = computeDistribucionesDashboardStats({
      year: 2026,
      month: 2,
      plans,
      assignments,
      distributions,
      details,
      fuelMovements,
      catalogs,
      auxiliary,
    });
    expect(stats.totalPlanificadoLitros).toBe(500);
    expect(stats.totalDistribuidoLitros).toBe(100);
    expect(stats.distribucionesRealizadas).toBe(1);
    expect(stats.integrityWarnings.some((w) => w.includes('no se han guardado'))).toBe(true);
  });
});
