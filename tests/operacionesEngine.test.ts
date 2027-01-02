import { describe, expect, it } from 'vitest';
import {
  buildOperacionesStationAlerts,
  buildOperacionesStationSummaries,
  buildUpdatedEstacionConfigRecord,
  filterOperacionesBombeoServices,
  filterOperacionesRecords,
  getEficienciaVigenteEnFecha,
  getNextExpectedOperacionDate,
  getPreviousOperacionRecord,
  validateOperacionBombeo,
  validateOperacionEstacionConfig,
} from '../src/services/operacionesEngine';
import type { ServicioElectricoRecord } from '../src/types/generales';
import {
  getOperacionActividadLabel,
  isOperacionesBombeoActivity,
  type OperacionBombeoRecord,
} from '../src/types/operaciones';

function makeService(
  id: string,
  actividad: ServicioElectricoRecord['actividad'] | string,
  overrides: Partial<ServicioElectricoRecord> = {}
): ServicioElectricoRecord {
  return {
    id,
    municipio: 'Guanabacoa',
    nombreServicio: `Servicio ${id}`,
    ruta: 'R-01',
    folio: `F-${id}`,
    codigoCliente: `C-${id}`,
    tarifa: 'M1A',
    tipoConsumidor: 'MAYOR',
    actividad: actividad as ServicioElectricoRecord['actividad'],
    demandaContratada: 50,
    estadoMetro: 'operativo',
    numeroMetroActivo: 'MT-1',
    observaciones: '',
    ...overrides,
  };
}

function makeRecord(
  id: string,
  servicioId: string,
  fecha: string,
  horasBombeo: number,
  overrides: Partial<OperacionBombeoRecord> = {}
): OperacionBombeoRecord {
  return {
    id,
    servicioId,
    fecha,
    horasBombeo,
    observaciones: '',
    createdAt: `${fecha}T10:00:00.000Z`,
    ...overrides,
  };
}

describe('operacionesEngine', () => {
  it('incluye únicamente Estaciones de Bombeo (Bombeo de Agua) y Estaciones de Rebombeo', () => {
    expect(isOperacionesBombeoActivity('Estaciones de Bombeo')).toBe(true);
    expect(isOperacionesBombeoActivity('Estaciones de Rebombeo')).toBe(true);
    expect(isOperacionesBombeoActivity('Bombeo de Agua')).toBe(true);
    expect(isOperacionesBombeoActivity('bombeo de agua')).toBe(true);

    // Excluye residuales y el resto de actividades
    expect(isOperacionesBombeoActivity('Rebombeo de Residuales')).toBe(false);
    expect(isOperacionesBombeoActivity('Plantas Potabilizadoras')).toBe(false);
    expect(isOperacionesBombeoActivity('Actividad Administrativa')).toBe(false);
    expect(isOperacionesBombeoActivity('')).toBe(false);
    expect(isOperacionesBombeoActivity(null)).toBe(false);
    expect(isOperacionesBombeoActivity(undefined)).toBe(false);

    expect(getOperacionActividadLabel('Bombeo de Agua')).toBe('Estaciones de Bombeo');
    expect(getOperacionActividadLabel('Estaciones de Rebombeo')).toBe('Estaciones de Rebombeo');
    expect(getOperacionActividadLabel('Rebombeo de Residuales')).toBe('Otra actividad');

    const services = [
      makeService('b1', 'Estaciones de Bombeo'),
      makeService('r1', 'Estaciones de Rebombeo'),
      makeService('res1', 'Rebombeo de Residuales'),
      makeService('p1', 'Plantas Potabilizadoras'),
      makeService('a1', 'Actividad Administrativa'),
    ];
    const filtered = filterOperacionesBombeoServices(services);
    expect(filtered.map((s) => s.id)).toEqual(['b1', 'r1']);
  });

  it('calcula fecha siguiente esperada y registro previo correctamente', () => {
    const records = [
      makeRecord('op-1', 'b1', '2026-03-01', 12),
      makeRecord('op-2', 'b1', '2026-03-02', 18.5),
      makeRecord('op-3', 'b1', '2026-03-04', 8),
    ];

    const next = getNextExpectedOperacionDate(records, 'b1');
    expect(next.hasPriorRecords).toBe(true);
    expect(next.lastRecord?.id).toBe('op-3');
    expect(next.nextDate).toBe('2026-03-05');

    const emptyNext = getNextExpectedOperacionDate(records, 'b2');
    expect(emptyNext.hasPriorRecords).toBe(false);
    expect(emptyNext.nextDate).toBeNull();

    const prevBeforeMar4 = getPreviousOperacionRecord(records, 'b1', {
      beforeDate: '2026-03-04',
    });
    expect(prevBeforeMar4?.id).toBe('op-2');

    const prevExcludingMar4 = getPreviousOperacionRecord(records, 'b1', {
      excludeId: 'op-3',
    });
    expect(prevExcludingMar4?.id).toBe('op-2');
  });

  it('valida rango 0..24, actividad permitida, unicidad (servicioId, fecha), fecha válida y notas', () => {
    const services = [
      makeService('b1', 'Estaciones de Bombeo'),
      makeService('r1', 'Estaciones de Rebombeo'),
      makeService('res1', 'Rebombeo de Residuales'),
    ];
    const existingRecords = [makeRecord('op-1', 'b1', '2026-03-01', 20)];

    // Permite horas menores al día anterior (no es lectura acumulada) y límites 0 y 24
    expect(
      validateOperacionBombeo({
        candidate: { servicioId: 'b1', fecha: '2026-03-02', horasBombeo: 0, observaciones: '' },
        services,
        existingRecords,
      }).valid
    ).toBe(true);

    expect(
      validateOperacionBombeo({
        candidate: { servicioId: 'r1', fecha: '2026-03-02', horasBombeo: 24, observaciones: 'Continuo' },
        services,
        existingRecords,
      }).valid
    ).toBe(true);

    // Permite editar el mismo registro conservando fecha
    expect(
      validateOperacionBombeo({
        candidate: { id: 'op-1', servicioId: 'b1', fecha: '2026-03-01', horasBombeo: 15.25 },
        services,
        existingRecords,
      }).valid
    ).toBe(true);

    // Rechaza actividad excluida
    const badAct = validateOperacionBombeo({
      candidate: { servicioId: 'res1', fecha: '2026-03-02', horasBombeo: 10 },
      services,
      existingRecords,
    });
    expect(badAct.valid).toBe(false);
    expect(badAct.errors.servicioId).toBeTruthy();

    // Rechaza fecha duplicada
    const dup = validateOperacionBombeo({
      candidate: { servicioId: 'b1', fecha: '2026-03-01', horasBombeo: 10 },
      services,
      existingRecords,
    });
    expect(dup.valid).toBe(false);
    expect(dup.errors.fecha).toBeTruthy();

    // Rechaza fecha inválida del calendario
    const badDate = validateOperacionBombeo({
      candidate: { servicioId: 'b1', fecha: '2026-02-30', horasBombeo: 10 },
      services,
      existingRecords,
    });
    expect(badDate.valid).toBe(false);
    expect(badDate.errors.fecha).toBeTruthy();

    // Rechaza horas < 0, > 24, NaN y notas > 500
    expect(
      validateOperacionBombeo({
        candidate: { servicioId: 'b1', fecha: '2026-03-03', horasBombeo: -0.5 },
        services,
        existingRecords,
      }).errors.horasBombeo
    ).toBeTruthy();

    expect(
      validateOperacionBombeo({
        candidate: { servicioId: 'b1', fecha: '2026-03-03', horasBombeo: 24.01 },
        services,
        existingRecords,
      }).errors.horasBombeo
    ).toBeTruthy();

    expect(
      validateOperacionBombeo({
        candidate: { servicioId: 'b1', fecha: '2026-03-03', horasBombeo: Number.NaN },
        services,
        existingRecords,
      }).errors.horasBombeo
    ).toBeTruthy();

    expect(
      validateOperacionBombeo({
        candidate: {
          servicioId: 'b1',
          fecha: '2026-03-03',
          horasBombeo: 8,
          observaciones: 'x'.repeat(501),
        },
        services,
        existingRecords,
      }).errors.observaciones
    ).toBeTruthy();
  });

  it('genera alertas, filtros y resúmenes por estación incluyendo estaciones sin registros', () => {
    const services = [
      makeService('b1', 'Estaciones de Bombeo', { nombreServicio: 'EB Norte' }),
      makeService('r1', 'Estaciones de Rebombeo', { nombreServicio: 'ER Sur' }),
      makeService('res1', 'Rebombeo de Residuales', { nombreServicio: 'Residuales X' }),
    ];
    const records = [
      makeRecord('op-1', 'b1', '2026-03-01', 12),
      makeRecord('op-2', 'b1', '2026-03-02', 0),
      makeRecord('op-3', 'b1', '2026-03-03', 24),
      makeRecord('op-4', 'b1', '2026-04-01', 10),
      makeRecord('op-res', 'res1', '2026-03-01', 8),
    ];

    const alerts = buildOperacionesStationAlerts(services, records);
    expect(alerts).toHaveLength(2);
    expect(alerts[0].lastFecha).toBe('2026-04-01');
    expect(alerts[0].lastHoras).toBe(10);
    expect(alerts[1].lastFecha).toBeNull();
    expect(alerts[1].lastHoras).toBeNull();

    const filteredMar = filterOperacionesRecords({
      records,
      services,
      yearFilter: '2026',
      monthFilter: '03',
    });
    expect(filteredMar.map((r) => r.id)).toEqual(['op-1', 'op-2', 'op-3']);

    const { summaries, totals } = buildOperacionesStationSummaries({
      services,
      records,
      yearFilter: '2026',
      monthFilter: '03',
    });
    expect(summaries).toHaveLength(2);

    const b1 = summaries.find((s) => s.service.id === 'b1')!;
    expect(b1.totalRegistros).toBe(3);
    expect(b1.diasConBombeo).toBe(2);
    expect(b1.diasEnCero).toBe(1);
    expect(b1.totalHoras).toBe(36);
    expect(b1.promedioHorasDia).toBe(12);
    expect(b1.minHorasDia).toBe(0);
    expect(b1.maxHorasDia).toBe(24);
    expect(b1.porcentajeDisponibilidad24h).toBe(50);
    expect(b1.ultimaFecha).toBe('2026-03-03');
    expect(b1.ultimasHoras).toBe(24);

    const r1 = summaries.find((s) => s.service.id === 'r1')!;
    expect(r1.totalRegistros).toBe(0);
    expect(r1.totalHoras).toBe(0);

    expect(totals.estacionesTotal).toBe(2);
    expect(totals.estacionesConRegistros).toBe(1);
    expect(totals.estacionesSinRegistros).toBe(1);
    expect(totals.totalRegistros).toBe(3);
    expect(totals.totalHoras).toBe(36);
    expect(totals.promedioHorasRegistro).toBe(12);
  });

  it('valida potencia (kW), eficiencia del motor (%), fecha y mantiene histórico fechado', () => {
    expect(
      validateOperacionEstacionConfig({
        potenciaKw: 75.5,
        eficienciaMotorPct: 92,
        fechaEficiencia: '2026-01-15',
      }).valid
    ).toBe(true);

    expect(
      validateOperacionEstacionConfig({
        potenciaKw: -1,
        eficienciaMotorPct: 92,
        fechaEficiencia: '2026-01-15',
      }).errors.potenciaKw
    ).toBeTruthy();

    expect(
      validateOperacionEstacionConfig({
        potenciaKw: 75,
        eficienciaMotorPct: 105,
        fechaEficiencia: '2026-01-15',
      }).errors.eficienciaMotorPct
    ).toBeTruthy();

    expect(
      validateOperacionEstacionConfig({
        potenciaKw: 75,
        eficienciaMotorPct: 90,
        fechaEficiencia: '2026-02-30',
      }).errors.fechaEficiencia
    ).toBeTruthy();

    // Configuración inicial
    const first = buildUpdatedEstacionConfigRecord({
      servicioId: 'b1',
      existing: null,
      potenciaKw: 75,
      eficienciaMotorPct: 90,
      fechaEficiencia: '2026-01-01',
      motivo: 'Alta inicial',
      actorName: 'Operador A',
      nowIso: '2026-01-01T08:00:00.000Z',
    });
    expect(first.changed).toBe(true);
    expect(first.historyEntryAdded).toBe(true);
    expect(first.record.historialEficiencia).toHaveLength(1);

    // Guardar sin cambios no agrega entrada duplicada
    const noop = buildUpdatedEstacionConfigRecord({
      servicioId: 'b1',
      existing: first.record,
      potenciaKw: 75,
      eficienciaMotorPct: 90,
      fechaEficiencia: '2026-01-01',
      actorName: 'Operador A',
    });
    expect(noop.changed).toBe(false);
    expect(noop.historyEntryAdded).toBe(false);

    // Cambio posterior conserva entrada previa y actualiza vigencia
    const second = buildUpdatedEstacionConfigRecord({
      servicioId: 'b1',
      existing: first.record,
      potenciaKw: 90,
      eficienciaMotorPct: 86.5,
      fechaEficiencia: '2026-06-01',
      motivo: 'Rebobinado de motor',
      actorName: 'Operador B',
      nowIso: '2026-06-01T10:00:00.000Z',
    });
    expect(second.record.historialEficiencia).toHaveLength(2);
    expect(second.record.eficienciaMotorPct).toBe(86.5);
    expect(second.record.fechaEficiencia).toBe('2026-06-01');
    expect(second.record.historialEficiencia[1].eficienciaAnteriorPct).toBe(90);
    expect(second.record.historialEficiencia[1].potenciaKwAnterior).toBe(75);

    // Inserción retroactiva mantiene la eficiencia vigente de la fecha más reciente
    const backdated = buildUpdatedEstacionConfigRecord({
      servicioId: 'b1',
      existing: second.record,
      potenciaKw: 90,
      eficienciaMotorPct: 88,
      fechaEficiencia: '2026-03-15',
      motivo: 'Medición intermedia',
      actorName: 'Operador C',
      nowIso: '2026-06-02T10:00:00.000Z',
    });
    expect(backdated.record.historialEficiencia).toHaveLength(3);
    expect(backdated.record.fechaEficiencia).toBe('2026-06-01');
    expect(backdated.record.eficienciaMotorPct).toBe(86.5);

    // Consulta de eficiencia vigente por fecha histórica
    expect(getEficienciaVigenteEnFecha(backdated.record, '2026-02-01')?.eficienciaMotorPct).toBe(90);
    expect(getEficienciaVigenteEnFecha(backdated.record, '2026-04-01')?.eficienciaMotorPct).toBe(88);
    expect(getEficienciaVigenteEnFecha(backdated.record, '2026-07-01')?.eficienciaMotorPct).toBe(86.5);
  });
});
