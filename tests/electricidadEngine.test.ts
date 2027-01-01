import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  buildFixedRangeReadings,
  buildMissingAutoMaintainedReadings,
  buildServiceBitacora,
  buildServiceMonthlyPlanByDateMap,
  compareTwoReadings,
  computeElectricidadPlanReconciliation,
  computeServiceReadingChain,
  countDaysInclusive,
  getDaysInMonth,
  getNextExpectedReadingDate,
  validateAutolectura,
} from '../src/services/electricidadEngine';
import type {
  AutolecturaRecord,
  ElectricidadPlanServicioRecord,
} from '../src/types/electricidad';
import type { ServicioElectricoRecord } from '../src/types/generales';

const svcOperativo: ServicioElectricoRecord = {
  id: 'svc_op',
  municipio: 'Mariel',
  ruta: 'R1',
  folio: 'F1',
  codigoCliente: 'CLI-OP',
  tipoConsumidor: 'MAYOR',
  nombreServicio: 'Bombeo Central',
  tarifa: 'M1A',
  demandaContratada: 80,
  numeroMetroActivo: 'MTR-01',
  estadoMetro: 'operativo',
  observaciones: '',
};

const svcDefectuoso: ServicioElectricoRecord = {
  ...svcOperativo,
  id: 'svc_def',
  codigoCliente: 'CLI-DEF',
  nombreServicio: 'Rebombeo Sur',
  estadoMetro: 'defectuoso',
};

const svcAjusteManual: ServicioElectricoRecord = {
  ...svcOperativo,
  id: 'svc_adj',
  codigoCliente: 'CLI-ADJ',
  permitirAjusteManualPendiente: true,
};

function makeReading(overrides: Partial<AutolecturaRecord>): AutolecturaRecord {
  return {
    id: 'r1',
    servicioId: 'svc_op',
    fecha: '2026-01-30',
    createdAt: '2026-01-30T07:00:00.000Z',
    lecturaPico: 100,
    lecturaDia: 500,
    lecturaMadrugada: 200,
    lecturaReactivo: 50,
    observaciones: '',
    ...overrides,
  };
}

describe('electricidadEngine', () => {
  describe('utilidades de calendario y cadena de variaciones', () => {
    it('calcula días en mes, sumas de fechas ISO y próxima fecha esperada', () => {
      expect(getDaysInMonth(2024, 2)).toBe(29);
      expect(getDaysInMonth(2026, 2)).toBe(28);
      expect(addDaysToIsoDate('2026-01-31', 1)).toBe('2026-02-01');
      expect(countDaysInclusive('2026-01-01', '2026-01-31')).toBe(31);

      const next = getNextExpectedReadingDate(
        [makeReading({ fecha: '2026-01-31' }), makeReading({ id: 'r0', fecha: '2026-01-30' })],
        'svc_op'
      );
      expect(next.hasPriorReadings).toBe(true);
      expect(next.nextDate).toBe('2026-02-01');
    });

    it('calcula deltas, detecta retrocesos negativos y reinicia cadena en cambioMetro', () => {
      const readings: AutolecturaRecord[] = [
        makeReading({ id: 'r1', fecha: '2026-01-01', lecturaPico: 100, lecturaDia: 200, lecturaMadrugada: 50, lecturaReactivo: 10 }),
        makeReading({ id: 'r2', fecha: '2026-01-02', lecturaPico: 120, lecturaDia: 250, lecturaMadrugada: 70, lecturaReactivo: 20 }),
        makeReading({ id: 'r3', fecha: '2026-01-03', lecturaPico: 115, lecturaDia: 260, lecturaMadrugada: 80, lecturaReactivo: 25 }),
        makeReading({ id: 'r4', fecha: '2026-01-04', lecturaPico: 0, lecturaDia: 0, lecturaMadrugada: 0, lecturaReactivo: 0, cambioMetro: true }),
      ];

      const chain = computeServiceReadingChain(readings, 'svc_op');
      expect(chain[0].variation.hasPrevious).toBe(false);
      expect(chain[1].variation).toMatchObject({
        deltaPico: 20,
        deltaDia: 50,
        deltaMadrugada: 20,
        deltaReactivo: 10,
        deltaActivaTotal: 90,
        hasNegativeDelta: false,
      });
      expect(chain[2].variation.hasNegativeDelta).toBe(true);
      expect(chain[2].variation.deltaActivaTotal).toBeNull();
      expect(chain[3].variation).toMatchObject({
        isMeterReplacement: true,
        hasNegativeDelta: false,
        deltaActivaTotal: null,
      });

      const cmp = compareTwoReadings(readings[0], readings[1]);
      expect(cmp.diffActivaTotal).toBe(90);
      expect(cmp.hasNegative).toBe(false);
    });
  });

  describe('validateAutolectura', () => {
    const existing = [
      makeReading({ id: 'r1', fecha: '2026-01-10', lecturaPico: 100, lecturaDia: 500, lecturaMadrugada: 200, lecturaReactivo: 50 }),
    ];

    it('rechaza fechas duplicadas y lecturas menores a la previa salvo cambioMetro o ajuste manual', () => {
      const dup = validateAutolectura({
        candidate: {
          servicioId: 'svc_op',
          fecha: '2026-01-10',
          lecturaPico: 110,
          lecturaDia: 510,
          lecturaMadrugada: 210,
          lecturaReactivo: 55,
        },
        services: [svcOperativo],
        existingReadings: existing,
      });
      expect(dup.valid).toBe(false);
      expect(dup.errors.fecha).toContain('Ya existe una autolectura');

      const lower = validateAutolectura({
        candidate: {
          servicioId: 'svc_op',
          fecha: '2026-01-11',
          lecturaPico: 90,
          lecturaDia: 510,
          lecturaMadrugada: 210,
          lecturaReactivo: 55,
        },
        services: [svcOperativo],
        existingReadings: existing,
      });
      expect(lower.valid).toBe(false);
      expect(lower.errors.lecturaPico).toContain('menor que la lectura anterior');
      expect(lower.errors.previousComparison).toBeTruthy();

      const withMeterReplacement = validateAutolectura({
        candidate: {
          servicioId: 'svc_op',
          fecha: '2026-01-11',
          lecturaPico: 0,
          lecturaDia: 0,
          lecturaMadrugada: 0,
          lecturaReactivo: 0,
          cambioMetro: true,
        },
        services: [svcOperativo],
        existingReadings: existing,
      });
      expect(withMeterReplacement.valid).toBe(true);

      const withManualFlag = validateAutolectura({
        candidate: {
          servicioId: 'svc_adj',
          fecha: '2026-01-11',
          lecturaPico: 5,
          lecturaDia: 10,
          lecturaMadrugada: 2,
          lecturaReactivo: 1,
        },
        services: [svcAjusteManual],
        existingReadings: [
          { ...existing[0], servicioId: 'svc_adj' },
        ],
      });
      expect(withManualFlag.valid).toBe(true);
    });

    it('bloquea creación manual cuando el metro está defectuoso o sin servicio', () => {
      const res = validateAutolectura({
        candidate: {
          servicioId: 'svc_def',
          fecha: '2026-01-11',
          lecturaPico: 100,
          lecturaDia: 500,
          lecturaMadrugada: 200,
          lecturaReactivo: 50,
        },
        services: [svcDefectuoso],
        existingReadings: [],
      });
      expect(res.valid).toBe(false);
      expect(res.errors.servicioId).toContain('defectuoso');
    });
  });

  describe('buildServiceBitacora, planes mensuales y lectura automática', () => {
    it('calcula bitácora D+1 - D, reinicio mensual vs anual, brechas de calendario e integridad', () => {
      const readings: AutolecturaRecord[] = [
        makeReading({ id: 'b1', fecha: '2026-01-30', lecturaPico: 100, lecturaDia: 200, lecturaMadrugada: 100, lecturaReactivo: 10 }),
        makeReading({ id: 'b2', fecha: '2026-01-31', lecturaPico: 120, lecturaDia: 260, lecturaMadrugada: 120, lecturaReactivo: 15 }),
        // Brecha de 1 día (falta 2026-02-01) -> consumo del 2026-01-31 se cierra con 2026-02-02
        makeReading({ id: 'b3', fecha: '2026-02-02', lecturaPico: 150, lecturaDia: 300, lecturaMadrugada: 150, lecturaReactivo: 20 }),
      ];

      const servicePlans: ElectricidadPlanServicioRecord[] = [
        {
          id: 'sp_jan',
          planMensualId: 'pm_jan',
          servicioId: 'svc_op',
          year: 2026,
          month: 1,
          planDia: 3100,
          planPico: 620, // 20/día pico, 120/día total en 31 días
          planTotal: 3720,
          observaciones: '',
          updatedAt: '2026-01-01T00:00:00.000Z',
          updatedBy: 'Admin',
        },
        {
          id: 'sp_feb',
          planMensualId: 'pm_feb',
          servicioId: 'svc_op',
          year: 2026,
          month: 2,
          planDia: 2240,
          planPico: 560,
          planTotal: 2800,
          observaciones: '',
          updatedAt: '2026-02-01T00:00:00.000Z',
          updatedBy: 'Admin',
        },
      ];

      const planMap = buildServiceMonthlyPlanByDateMap({
        servicioId: 'svc_op',
        servicePlans,
      });

      const monthlyRes = buildServiceBitacora({
        readings,
        servicioId: 'svc_op',
        planByDate: planMap,
        resetMode: 'monthly',
      });

      expect(monthlyRes.rows).toHaveLength(3);
      // 30 ene -> 31 ene: pico +20, dia +60, mad +20 => total 100
      expect(monthlyRes.rows[0].consumoTotal).toBe(100);
      expect(monthlyRes.rows[0].perdidasTransformacion).toBeNull();
      expect(monthlyRes.rows[0].fp).toBeNull();
      expect(monthlyRes.rows[0].diarioPlanPico).toBe(20);
      expect(monthlyRes.rows[0].diarioDiffPico).toBe(0);
      expect(monthlyRes.rows[0].diarioPlanTotal).toBe(120);
      expect(monthlyRes.rows[0].diarioDiffTotal).toBe(20);

      // 31 ene -> 02 feb: pico +30, dia +40, mad +30 => total 100; acumulado enero = 200
      expect(monthlyRes.rows[1].consumoTotal).toBe(100);
      expect(monthlyRes.rows[1].acumRealTotal).toBe(200);
      expect(monthlyRes.rows[1].dayGap).toBe(2);

      // 02 feb aún no tiene siguiente lectura -> pending
      expect(monthlyRes.rows[2].consumoTotal).toBeNull();
      expect(monthlyRes.summary.closedDays).toBe(2);
      expect(monthlyRes.summary.pendingDays).toBe(1);
      expect(monthlyRes.summary.totalConsumoActivo).toBe(200);
      expect(monthlyRes.integrity.missingCalendarGaps).toEqual([
        { fromFecha: '2026-01-31', toFecha: '2026-02-02', missingDays: 1 },
      ]);
      expect(monthlyRes.integrity.accumulationConsistencyOk).toBe(true);
      expect(monthlyRes.integrity.consumptionEquationOk).toBe(true);

      // Conciliación de plan mensual
      const recon = computeElectricidadPlanReconciliation(6520, [
        { planDia: 3100, planPico: 620 },
        { planDia: 2240, planPico: 560 },
      ]);
      expect(recon.sumaPlanTotal).toBe(6520);
      expect(recon.diferencia).toBe(0);
      expect(recon.isBalanced).toBe(true);
    });

    it('genera lecturas automáticas diarias para defectuoso/sin servicio y rangos fijos', () => {
      const existing: AutolecturaRecord[] = [
        makeReading({
          id: 'def_1',
          servicioId: 'svc_def',
          fecha: '2026-03-01',
          lecturaPico: 500,
          lecturaDia: 1200,
          lecturaMadrugada: 300,
          lecturaReactivo: 80,
        }),
      ];

      const missing = buildMissingAutoMaintainedReadings({
        services: [svcOperativo, svcDefectuoso],
        existingReadings: existing,
        targetEndDate: '2026-03-04',
        actorName: 'Sistema',
      });
      expect(missing.map((m) => m.fecha)).toEqual(['2026-03-02', '2026-03-03', '2026-03-04']);
      expect(missing[0]).toMatchObject({
        servicioId: 'svc_def',
        lecturaPico: 500,
        lecturaDia: 1200,
        autoGenerada: true,
        estadoMetroOrigen: 'defectuoso',
      });

      const fixed = buildFixedRangeReadings({
        servicioId: 'svc_def',
        estadoMetro: 'sin_servicio',
        startDate: '2026-04-01',
        endDate: '2026-04-03',
        lecturaPico: 500,
        lecturaDia: 1200,
        lecturaMadrugada: 300,
        lecturaReactivo: 80,
        numeroMetroActivo: 'MTR-01',
      });
      expect(fixed).toHaveLength(3);
      expect(fixed[2].fecha).toBe('2026-04-03');
      expect(fixed[2].estadoMetroOrigen).toBe('sin_servicio');
    });
  });
});
