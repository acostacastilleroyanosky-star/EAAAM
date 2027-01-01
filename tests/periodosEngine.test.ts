import { describe, expect, it } from 'vitest';
import {
  buildAccountingPeriodId,
  extractPeriodIdFromDate,
  formatAccountingPeriodLabel,
  getLockedPeriodForDate,
  getLockedPeriodForYearMonth,
  getLockedPeriodRecord,
  isRecordLockingModule,
  type PeriodoCerradoRecord,
} from '../src/types/periodos';
import {
  assertPeriodoDataOpen,
  buildLockedPeriodErrorMessage,
  isLockedPeriodError,
} from '../src/services/periodosRepository';

function makePeriodo(overrides: Partial<PeriodoCerradoRecord> = {}): PeriodoCerradoRecord {
  return {
    id: '2026-12',
    year: 2026,
    month: 12,
    cerrado: true,
    motivo: 'Cierre contable diciembre 2026',
    modulosBloqueados: ['control_combustible', 'distribuciones'],
    cerradoPor: 'Admin',
    cerradoPorUid: 'admin_uid',
    cerradoEn: '2027-01-05T10:00:00.000Z',
    reabiertoPor: null,
    reabiertoEn: null,
    updatedAt: '2027-01-05T10:00:00.000Z',
    updatedBy: 'Admin',
    ...overrides,
  };
}

describe('Periodos contables cerrados (helpers y validaciones)', () => {
  it('normaliza IDs de período y extrae YYYY-MM desde fechas válidas', () => {
    expect(buildAccountingPeriodId(2026, 3)).toBe('2026-03');
    expect(buildAccountingPeriodId(2026, 12)).toBe('2026-12');
    expect(buildAccountingPeriodId(1990, 15)).toBe('2000-12');

    expect(extractPeriodIdFromDate('2026-04-19')).toBe('2026-04');
    expect(extractPeriodIdFromDate(' 2026-11 ')).toBe('2026-11');
    expect(extractPeriodIdFromDate('2026-13-01')).toBeNull();
    expect(extractPeriodIdFromDate('invalid')).toBeNull();
    expect(extractPeriodIdFromDate(null)).toBeNull();

    expect(formatAccountingPeriodLabel('2026-01')).toBe('Enero 2026');
    expect(formatAccountingPeriodLabel('2026-12')).toBe('Diciembre 2026');
  });

  it('respeta estado cerrado, reapertura y bloqueo selectivo por módulo', () => {
    const cerradoParcial = makePeriodo({
      id: '2026-12',
      cerrado: true,
      modulosBloqueados: ['control_combustible'],
    });
    const reabierto = makePeriodo({
      id: '2026-11',
      year: 2026,
      month: 11,
      cerrado: false,
      modulosBloqueados: ['control_combustible', 'electricidad'],
    });

    expect(isRecordLockingModule(cerradoParcial, 'control_combustible')).toBe(true);
    expect(isRecordLockingModule(cerradoParcial, 'electricidad')).toBe(false);
    expect(isRecordLockingModule(reabierto, 'control_combustible')).toBe(false);
    expect(isRecordLockingModule(null, 'control_combustible')).toBe(false);

    const list = [cerradoParcial, reabierto];
    expect(getLockedPeriodRecord(list, 'control_combustible', '2026-12')?.id).toBe('2026-12');
    expect(getLockedPeriodForDate(list, 'control_combustible', '2026-12-20')?.id).toBe('2026-12');
    expect(getLockedPeriodForDate(list, 'electricidad', '2026-12-20')).toBeNull();
    expect(getLockedPeriodForDate(list, 'control_combustible', '2026-11-15')).toBeNull();
    expect(getLockedPeriodForYearMonth(list, 'control_combustible', 2026, 12)?.id).toBe('2026-12');
    expect(getLockedPeriodForYearMonth(list, 'control_combustible', 2026, 13)).toBeNull();
  });

  it('assertPeriodoDataOpen lanza error legible de período cerrado y permite módulos abiertos o reabiertos', () => {
    const lockedData: Record<string, unknown> = {
      id: '2026-10',
      year: 2026,
      month: 10,
      cerrado: true,
      motivo: 'Auditoría interna',
      modulosBloqueados: ['distribuciones', 'grupo_electrogeno'],
      cerradoPor: 'Jefe Económico',
      cerradoPorUid: 'uid_1',
      cerradoEn: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      updatedBy: 'Jefe Económico',
    };

    expect(() => assertPeriodoDataOpen('2026-10', lockedData, 'distribuciones')).toThrowError(
      /Octubre 2026 \(2026-10\)/
    );
    expect(() => assertPeriodoDataOpen('2026-10', lockedData, 'electricidad')).not.toThrow();

    const reopenedData = { ...lockedData, cerrado: false };
    expect(() => assertPeriodoDataOpen('2026-10', reopenedData, 'distribuciones')).not.toThrow();

    const msg = buildLockedPeriodErrorMessage('2026-10', 'distribuciones', 'Auditoría interna');
    expect(isLockedPeriodError(new Error(msg))).toBe(true);
    expect(isLockedPeriodError(new Error('Error genérico'))).toBe(false);
  });
});
