import { describe, expect, it } from 'vitest';
import {
  buildBackupBundle,
  buildRestorePreflightReport,
  canonicalizeForHash,
  verifyBackupBundle,
} from '../src/services/backupEngine';
import type { PeriodoCerradoRecord } from '../src/types/periodos';

const CLOSED_DEC: PeriodoCerradoRecord = {
  id: '2026-12',
  year: 2026,
  month: 12,
  cerrado: true,
  motivo: 'Cierre contable diciembre',
  modulosBloqueados: ['control_combustible'],
  cerradoPor: 'Admin',
  cerradoPorUid: 'admin_uid',
  cerradoEn: '2027-01-05T00:00:00.000Z',
  reabiertoPor: null,
  reabiertoEn: null,
  updatedAt: '2027-01-05T00:00:00.000Z',
  updatedBy: 'Admin',
};

describe('backupEngine (integridad SHA-256 y preflight de restauración)', () => {
  it('canonicaliza objetos anidados de forma determinista y genera hash verificable', async () => {
    const a = canonicalizeForHash({ b: 1, a: { z: true, y: [2, { d: 4, c: 3 }] } });
    const b = canonicalizeForHash({ a: { y: [2, { c: 3, d: 4 }], z: true }, b: 1 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));

    const bundle = await buildBackupBundle({
      projectId: 'jumping-watch-0wpgt',
      firestoreDatabaseId: 'ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434',
      createdBy: 'Admin Prueba',
      selectedGroups: ['generales', 'control_combustible'],
      createdAt: '2027-01-01T00:00:00.000Z',
      collections: {
        combustibles: [
          {
            id: 'diesel_1',
            data: { nombre: 'Diésel', precioPorLitro: 150, id: 'diesel_1' },
          },
        ],
        movimientos_combustible: [
          {
            id: 'mov_1',
            data: { id: 'mov_1', fecha: '2026-12-10', litros: 40 },
          },
        ],
      },
    });

    expect(bundle.manifest.totalDocuments).toBe(2);
    expect(bundle.manifest.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Incluso si se reordenan propiedades al parsear, el hash debe seguir coincidiendo
    const reordered = {
      manifest: bundle.manifest,
      collections: {
        movimientos_combustible: [
          { id: 'mov_1', data: { litros: 40, fecha: '2026-12-10', id: 'mov_1' } },
        ],
        combustibles: [
          { id: 'diesel_1', data: { id: 'diesel_1', precioPorLitro: 150, nombre: 'Diésel' } },
        ],
      },
    };

    const result = await verifyBackupBundle(reordered, {
      projectId: 'jumping-watch-0wpgt',
      firestoreDatabaseId: 'ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434',
    });

    expect(result.valid).toBe(true);
    expect(result.hashMatched).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.totalDocuments).toBe(2);
  });

  it('rechaza archivos alterados (SHA-256 distinto) o con colecciones no autorizadas', async () => {
    const bundle = await buildBackupBundle({
      projectId: 'jumping-watch-0wpgt',
      firestoreDatabaseId: 'ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434',
      createdBy: 'Admin',
      selectedGroups: ['generales'],
      collections: {
        combustibles: [
          { id: 'gas_1', data: { id: 'gas_1', nombre: 'Gasolina', precioPorLitro: 180 } },
        ],
      },
    });

    const tampered = structuredClone(bundle);
    tampered.collections.combustibles[0].data.precioPorLitro = 999;
    const tamperedCheck = await verifyBackupBundle(tampered);
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.hashMatched).toBe(false);
    expect(tamperedCheck.errors[0]).toMatch(/SHA-256/);

    const forbidden = structuredClone(bundle);
    forbidden.collections.perfiles_usuario = [{ id: 'admin', data: { rol: 'administrador' } }];
    const forbiddenCheck = await verifyBackupBundle(forbidden);
    expect(forbiddenCheck.valid).toBe(false);
    expect(forbiddenCheck.errors.some((e) => e.includes('perfiles_usuario'))).toBe(true);
  });

  it('calcula correctamente el preflight omitiendo períodos cerrados y colecciones protegidas', async () => {
    const bundle = await buildBackupBundle({
      projectId: 'jumping-watch-0wpgt',
      firestoreDatabaseId: 'ai-studio-eaaam-83fc690b-f29b-495d-9502-2f02b0242434',
      createdBy: 'Admin',
      selectedGroups: ['control_combustible', 'electricidad', 'gobierno', 'auditoria'],
      collections: {
        movimientos_combustible: [
          { id: 'mov_nov', data: { id: 'mov_nov', fecha: '2026-11-12', litros: 20 } },
          { id: 'mov_dec', data: { id: 'mov_dec', fecha: '2026-12-12', litros: 30 } },
        ],
        autolecturas_electricas: [
          { id: 'auto_dec', data: { id: 'auto_dec', fecha: '2026-12-12', lecturaDia: 10 } },
        ],
        periodos_cerrados: [
          { id: '2026-12', data: { id: '2026-12', cerrado: true } },
        ],
        config_sistema: [
          { id: 'registro_publico', data: { allowSelfRegistration: false } },
          { id: 'bootstrap', data: { adminUid: 'should_skip' } },
        ],
        auditoria_eventos: [
          { id: 'aud_1', data: { id: 'aud_1', summary: 'Evento histórico' } },
        ],
      },
    });

    const report = buildRestorePreflightReport({
      bundle,
      selectedGroups: ['control_combustible', 'electricidad', 'gobierno', 'auditoria'],
      mode: 'missing_only',
      periodosCerrados: [CLOSED_DEC],
    });

    expect(report.canExecute).toBe(true);
    expect(report.totalBlockedByClosedPeriod).toBe(1);
    expect(report.blockedPeriodIds).toEqual(['2026-12']);
    // periodos_cerrados (1) + config_sistema/bootstrap (1) + auditoria_eventos (1) = 3 protegidos
    expect(report.totalProtectedSkipped).toBe(3);
    // mov_nov (1) + auto_dec (1) + registro_publico (1) = 3 elegibles
    expect(report.totalEligible).toBe(3);
  });
});
