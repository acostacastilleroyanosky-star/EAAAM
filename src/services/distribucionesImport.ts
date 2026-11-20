import { round2 } from './combustibleEngine';
import type {
  DailyDistributionDetailRecord,
  DailyDistributionRecord,
  DistribucionesPersistedState,
  FuelAssignmentRecord,
  FuelPlanRecord,
  PlanStatus,
} from '../types/distribuciones';
import type { GeneralesCatalogState } from '../types/generales';

/**
 * Hojas derivadas del Excel `Distribuciones 2026.xlsx` que NO deben importarse como movimientos originales.
 */
export const DERIVED_EXCEL_SHEETS_TO_IGNORE = [
  'RESUMEN',
  'Control',
  'Control (Asignaciones)',
  'RESUMEN DE CARGAS Y ABAST',
] as const;

export interface RawImportPlanRow {
  id?: string;
  codigo?: string;
  nombre?: string;
  year: number;
  month: number;
  combustibleNombre?: string;
  combustibleId?: string;
  cantidadPlanificadaLitros: number;
  importePlanificadoCup?: number;
  estado?: PlanStatus;
  observaciones?: string;
}

export interface RawImportAssignmentRow {
  id?: string;
  planId?: string;
  planCodigo?: string;
  year: number;
  month: number;
  numeroTarjeta: string | number;
  combustibleNombre?: string;
  combustibleId?: string;
  area?: string;
  cantidadAsignadaLitros: number;
  importeAsignadoCup?: number;
  observaciones?: string;
}

export interface RawImportDistributionDetailRow {
  id?: string;
  fecha: string;
  numeroTarjeta: string | number;
  combustibleNombre?: string;
  combustibleId?: string;
  numeroComprobante?: string;
  planLitros?: number;
  litros: number;
  precioAplicado?: number;
  importeCup?: number;
  observaciones?: string;
}

export interface DistribucionesImportJsonPayload {
  sourceWorkbook?: string;
  exportedAt?: string;
  sheets?: {
    Planes?: RawImportPlanRow[];
    Asignaciones?: RawImportAssignmentRow[];
    Distribuciones?: {
      fecha: string;
      codigo?: string;
      observaciones?: string;
      aprobadoPor?: string;
      detalles?: RawImportDistributionDetailRow[];
    }[];
    RESUMEN?: unknown[];
    Control?: unknown[];
    'Control (Asignaciones)'?: unknown[];
    'RESUMEN DE CARGAS Y ABAST'?: unknown[];
    Lista?: Record<string, unknown>;
  };
}

export interface DistribucionesImportPreview {
  newPlans: FuelPlanRecord[];
  newAssignments: FuelAssignmentRecord[];
  newDistributions: DailyDistributionRecord[];
  newDetails: DailyDistributionDetailRecord[];
  skippedDuplicatesCount: number;
  ignoredDerivedSheets: string[];
  warnings: string[];
}

function normalizeCardNumber(raw: string | number | undefined | null): string {
  return String(raw ?? '').trim();
}

function findFuelIdByNameOrId(
  catalogs: GeneralesCatalogState,
  combustibleId?: string,
  combustibleNombre?: string
): string | null {
  if (combustibleId && catalogs.combustible.some((c) => c.id === combustibleId)) {
    return combustibleId;
  }
  const target = String(combustibleNombre ?? '').trim().toLowerCase();
  if (!target) return null;
  const found = catalogs.combustible.find(
    (c) =>
      c.nombre.trim().toLowerCase() === target ||
      c.nombre.trim().toLowerCase().includes(target)
  );
  return found?.id ?? null;
}

/**
 * Prepara e inspecciona un JSON exportado desde `Distribuciones 2026.xlsx`:
 * - Conserva números de tarjeta estrictamente como texto (ej. "0669").
 * - Ignora hojas de resumen/cálculo derivado para no duplicar movimientos.
 * - Evita reimportar registros ya existentes.
 * - Genera alertas claras ante datos incompletos o relaciones no resueltas en Generales.
 */
export function previewDistribucionesJsonImport(params: {
  payload: DistribucionesImportJsonPayload;
  currentState: DistribucionesPersistedState;
  catalogs: GeneralesCatalogState;
  importedBy: string;
}): DistribucionesImportPreview {
  const { payload, currentState, catalogs, importedBy } = params;
  const sheets = payload.sheets ?? {};
  const nowIso = new Date().toISOString();

  const ignoredDerivedSheets = DERIVED_EXCEL_SHEETS_TO_IGNORE.filter((name) =>
    Boolean(sheets[name])
  );
  const warnings: string[] = [];
  let skippedDuplicatesCount = 0;

  const existingPlanIds = new Set(currentState.plans.map((p) => p.id));
  const existingPlanKeys = new Set(
    currentState.plans.map((p) => `${p.codigo.toLowerCase()}|${p.year}|${p.month}`)
  );

  const newPlans: FuelPlanRecord[] = [];
  const resolvedPlanMap = new Map<string, FuelPlanRecord>(
    currentState.plans.map((p) => [p.codigo.toLowerCase(), p])
  );

  for (const rawPlan of sheets.Planes ?? []) {
    const codigo = String(
      rawPlan.codigo || `PLAN-${rawPlan.year}-${String(rawPlan.month).padStart(2, '0')}`
    ).trim();
    const id = rawPlan.id || `imp-plan-${codigo}-${rawPlan.year}-${rawPlan.month}`;
    const key = `${codigo.toLowerCase()}|${rawPlan.year}|${rawPlan.month}`;

    if (existingPlanIds.has(id) || existingPlanKeys.has(key)) {
      skippedDuplicatesCount += 1;
      continue;
    }

    const fuelId = findFuelIdByNameOrId(
      catalogs,
      rawPlan.combustibleId,
      rawPlan.combustibleNombre
    );
    if (!fuelId) {
      warnings.push(
        `Plan "${codigo}": no se encontró el combustible "${rawPlan.combustibleNombre ?? rawPlan.combustibleId ?? ''}" en Generales.`
      );
    }

    const planRecord: FuelPlanRecord = {
      id,
      codigo,
      nombre: rawPlan.nombre?.trim() || `Plan ${codigo}`,
      year: Number(rawPlan.year),
      month: Number(rawPlan.month),
      combustibleId: fuelId ?? rawPlan.combustibleId ?? '',
      cantidadPlanificadaLitros: round2(Math.max(0, Number(rawPlan.cantidadPlanificadaLitros) || 0)),
      importePlanificadoCup: round2(Math.max(0, Number(rawPlan.importePlanificadoCup) || 0)),
      estado: rawPlan.estado ?? 'Aprobado',
      observaciones: rawPlan.observaciones ?? '',
      modificationHistory: [],
      createdAt: nowIso,
      createdBy: importedBy,
      updatedAt: nowIso,
      updatedBy: importedBy,
    };

    newPlans.push(planRecord);
    resolvedPlanMap.set(codigo.toLowerCase(), planRecord);
    existingPlanIds.add(id);
    existingPlanKeys.add(key);
  }

  // Asignaciones
  const existingAsgKeys = new Set(
    currentState.assignments.map(
      (a) => `${a.planId}|${a.numeroTarjetaSnapshot}|${a.year}|${a.month}`
    )
  );
  const newAssignments: FuelAssignmentRecord[] = [];

  for (const rawAsg of sheets.Asignaciones ?? []) {
    const cardNum = normalizeCardNumber(rawAsg.numeroTarjeta);
    if (!cardNum) {
      warnings.push('Asignación omitida: número de tarjeta vacío.');
      continue;
    }

    const card = catalogs.tarjetas.find((t) => t.numeroTarjeta === cardNum);
    if (!card) {
      warnings.push(
        `Asignación tarjeta "${cardNum}": la tarjeta no existe en Generales (se conserva referencia en texto).`
      );
    }

    const matchedPlan =
      (rawAsg.planId
        ? [...currentState.plans, ...newPlans].find((p) => p.id === rawAsg.planId)
        : undefined) ??
      (rawAsg.planCodigo ? resolvedPlanMap.get(rawAsg.planCodigo.toLowerCase()) : undefined);

    if (!matchedPlan) {
      warnings.push(
        `Asignación tarjeta "${cardNum}": no se resolvió el plan "${rawAsg.planCodigo ?? rawAsg.planId ?? ''}".`
      );
    }

    const planId = matchedPlan?.id ?? rawAsg.planId ?? '';
    const key = `${planId}|${cardNum}|${rawAsg.year}|${rawAsg.month}`;
    if (existingAsgKeys.has(key)) {
      skippedDuplicatesCount += 1;
      continue;
    }

    const fuelId =
      findFuelIdByNameOrId(catalogs, rawAsg.combustibleId, rawAsg.combustibleNombre) ??
      card?.combustibleId ??
      matchedPlan?.combustibleId ??
      '';

    const veh = card?.vehiculoId
      ? catalogs.vehiculos.find((v) => v.id === card.vehiculoId)
      : undefined;

    newAssignments.push({
      id: rawAsg.id || `imp-asg-${planId}-${cardNum}-${Date.now()}`,
      planId,
      year: Number(rawAsg.year),
      month: Number(rawAsg.month),
      tarjetaId: card?.id ?? `unresolved-${cardNum}`,
      numeroTarjetaSnapshot: cardNum,
      vehiculoId: veh?.id ?? null,
      choferId: veh?.choferId ?? null,
      combustibleId: fuelId,
      area: veh?.area ?? rawAsg.area ?? 'Sin área',
      cantidadAsignadaLitros: round2(Math.max(0, Number(rawAsg.cantidadAsignadaLitros) || 0)),
      importeAsignadoCup: round2(Math.max(0, Number(rawAsg.importeAsignadoCup) || 0)),
      estado: 'Activa',
      observaciones: rawAsg.observaciones ?? '',
      createdAt: nowIso,
      createdBy: importedBy,
      updatedAt: nowIso,
      updatedBy: importedBy,
    });
    existingAsgKeys.add(key);
  }

  // Distribuciones y detalles
  const existingDistDates = new Set(currentState.distributions.map((d) => d.fecha));
  const existingDetailIds = new Set(currentState.details.map((d) => d.id));
  const newDistributions: DailyDistributionRecord[] = [];
  const newDetails: DailyDistributionDetailRecord[] = [];

  for (const rawDist of sheets.Distribuciones ?? []) {
    if (!rawDist.fecha) {
      warnings.push('Distribución omitida por no tener fecha válida.');
      continue;
    }

    const existingDist = currentState.distributions.find((d) => d.fecha === rawDist.fecha);
    const distId = existingDist?.id ?? `imp-dist-${rawDist.fecha}`;
    const y = Number(rawDist.fecha.slice(0, 4));
    const m = Number(rawDist.fecha.slice(5, 7));

    if (!existingDistDates.has(rawDist.fecha)) {
      newDistributions.push({
        id: distId,
        codigo: rawDist.codigo || `DIST-${rawDist.fecha}`,
        fecha: rawDist.fecha,
        year: y,
        month: m,
        codigoEntidad: currentState.auxiliary.codigoEntidad,
        nombreEntidad: currentState.auxiliary.nombreEntidad,
        aprobadoPor: rawDist.aprobadoPor || currentState.auxiliary.aprobadoPorDefault,
        observaciones: rawDist.observaciones ?? '',
        estado: 'Confirmada',
        createdAt: nowIso,
        createdBy: importedBy,
        updatedAt: nowIso,
        updatedBy: importedBy,
      });
      existingDistDates.add(rawDist.fecha);
    }

    for (const [idx, det] of (rawDist.detalles ?? []).entries()) {
      const cardNum = normalizeCardNumber(det.numeroTarjeta);
      const detId =
        det.id ||
        `imp-det-${rawDist.fecha}-${cardNum}-${det.numeroComprobante ?? idx}`;

      if (existingDetailIds.has(detId)) {
        skippedDuplicatesCount += 1;
        continue;
      }

      const card = catalogs.tarjetas.find((t) => t.numeroTarjeta === cardNum);
      if (!card) {
        warnings.push(
          `Detalle ${rawDist.fecha} tarjeta "${cardNum}": tarjeta no localizada en Generales.`
        );
      }
      const fuelId =
        findFuelIdByNameOrId(catalogs, det.combustibleId, det.combustibleNombre) ??
        card?.combustibleId ??
        '';
      const veh = card?.vehiculoId
        ? catalogs.vehiculos.find((v) => v.id === card.vehiculoId)
        : undefined;

      newDetails.push({
        id: detId,
        distributionId: distId,
        fecha: rawDist.fecha,
        tarjetaId: card?.id ?? `unresolved-${cardNum}`,
        numeroTarjetaSnapshot: cardNum,
        vehiculoId: veh?.id ?? null,
        choferId: veh?.choferId ?? null,
        combustibleId: fuelId,
        planId: null,
        assignmentId: null,
        sourceMovementId: null,
        numeroComprobante: det.numeroComprobante ?? '',
        origen: 'importado_excel',
        planLitros: round2(Math.max(0, Number(det.planLitros) || 0)),
        litros: round2(Math.max(0, Number(det.litros) || 0)),
        precioAplicado: round2(Math.max(0, Number(det.precioAplicado) || 0)),
        importeCup: round2(Math.max(0, Number(det.importeCup) || 0)),
        observaciones: det.observaciones ?? '',
        createdAt: nowIso,
        createdBy: importedBy,
        updatedAt: nowIso,
        updatedBy: importedBy,
      });
      existingDetailIds.add(detId);
    }
  }

  return {
    newPlans,
    newAssignments,
    newDistributions,
    newDetails,
    skippedDuplicatesCount,
    ignoredDerivedSheets: [...ignoredDerivedSheets],
    warnings: Array.from(new Set(warnings)),
  };
}
