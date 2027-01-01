import { getApplicableFuelPrice, round2 } from './combustibleEngine';
import type { FuelMovementRecord } from '../types/combustible';
import type {
  ComputedAssignmentMetrics,
  ComputedPlanMetrics,
  ConsolidatedLoadSupplyItem,
  ControlDistributionRow,
  DailyDistributionDetailRecord,
  DailyDistributionDocumentModel,
  DailyDistributionMatrixRow,
  DailyDistributionRecord,
  DailyOperationTraceItem,
  DistribucionesAuxiliaryCatalogs,
  DistribucionesDashboardStats,
  FuelAssignmentRecord,
  FuelPlanRecord,
  FuelSlotCellValues,
  FuelSlotKey,
  OtherFuelSupplyRecord,
  PlanExecutionStatus,
  ResolvedCardRelation,
} from '../types/distribuciones';
import {
  CHOFER_CAJA_ID,
  CHOFER_CAJA_LABEL,
  isCajaChoferId,
  type CombustibleRecord,
  type GeneralesCatalogState,
  type TarjetaCombustibleRecord,
} from '../types/generales';
import type { GeneratorOperationRecord, GeneratorRecord } from '../types/grupoElectrogeno';

export const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const SPANISH_MONTHS_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export function resolveFuelSlot(
  fuel: CombustibleRecord | undefined,
  mappings: Record<string, FuelSlotKey>
): FuelSlotKey | null {
  if (!fuel) return null;
  if (mappings[fuel.id]) {
    return mappings[fuel.id];
  }
  const normalized = fuel.nombre.trim().toUpperCase();
  if (normalized.includes('B-90') || normalized.includes('B90')) {
    return 'B-90';
  }
  if (
    normalized.includes('B-94') ||
    normalized.includes('B94') ||
    normalized.includes('B-95') ||
    normalized.includes('B95')
  ) {
    return 'B-94';
  }
  if (
    normalized.includes('DIÉSEL') ||
    normalized.includes('DIESEL') ||
    normalized.includes('GASOIL')
  ) {
    return 'DIESEL';
  }
  if (normalized.includes('REGULAR')) {
    return 'B-90';
  }
  if (normalized.includes('ESPECIAL')) {
    return 'B-94';
  }
  return null;
}

export function resolveExecutionStatus(
  targetLitros: number,
  distributedLitros: number
): PlanExecutionStatus {
  const target = round2(targetLitros);
  const dist = round2(distributedLitros);

  if (dist <= 0.005) return 'Pendiente';
  if (target <= 0) return dist > 0 ? 'Excedido' : 'Pendiente';
  if (dist > round2(target + 0.01)) return 'Excedido';
  if (round2(Math.abs(dist - target)) <= 0.01 || dist >= target) return 'Cumplido';
  return 'Parcial';
}

export function resolveCardRelation(
  tarjeta: TarjetaCombustibleRecord,
  catalogs: GeneralesCatalogState,
  auxiliary: DistribucionesAuxiliaryCatalogs
): ResolvedCardRelation {
  const fuel = catalogs.combustible.find((c) => c.id === tarjeta.combustibleId);
  const vehicle = tarjeta.vehiculoId
    ? catalogs.vehiculos.find((v) => v.id === tarjeta.vehiculoId)
    : undefined;
  const isCaja = isCajaChoferId(vehicle?.choferId);
  const driver =
    vehicle && vehicle.choferId && !isCaja
      ? catalogs.choferes.find((ch) => ch.id === vehicle.choferId)
      : undefined;

  const numeroTarjeta = String(tarjeta.numeroTarjeta ?? '');
  const hasMissingFuel = !fuel;
  const hasMissingVehicle = !vehicle;
  const hasMissingDriver = Boolean(vehicle) && !isCaja && !driver;
  const isReserva = tarjeta.estado === 'Reserva';
  const isOperativeVehicle = Boolean(vehicle && vehicle.estado === 'Activo');

  const warnings: string[] = [];
  if (hasMissingFuel) {
    warnings.push(`Tarjeta ${numeroTarjeta}: sin tipo de combustible válido en Generales.`);
  }
  if (hasMissingVehicle) {
    warnings.push(`Tarjeta ${numeroTarjeta}: sin vehículo vinculado.`);
  } else if (!isOperativeVehicle && vehicle) {
    warnings.push(
      `Tarjeta ${numeroTarjeta}: vehículo ${vehicle.matricula} en estado "${vehicle.estado}".`
    );
  }
  if (hasMissingDriver) {
    warnings.push(
      `Tarjeta ${numeroTarjeta}: vehículo ${vehicle?.matricula ?? ''} sin chofer/responsable asignado.`
    );
  }
  if (tarjeta.estado !== 'Activa') {
    warnings.push(`Tarjeta ${numeroTarjeta}: estado "${tarjeta.estado}".`);
  }

  const excludedByReserva = auxiliary.excluirTarjetasReservaEnDiaria && isReserva;
  const excludedByVehicle =
    auxiliary.excluirSinVehiculoOperativoEnDiaria && !isOperativeVehicle;
  const isOrdinaryEligible =
    tarjeta.estado === 'Activa' && !excludedByReserva && !excludedByVehicle;

  return {
    tarjetaId: tarjeta.id,
    numeroTarjeta,
    tarjetaEstado: tarjeta.estado,
    combustibleId: tarjeta.combustibleId,
    combustibleNombre: fuel?.nombre ?? 'Combustible no resuelto',
    fuelSlot: resolveFuelSlot(fuel, auxiliary.fuelSlotMappings),
    vehiculoId: vehicle?.id ?? null,
    matricula: vehicle?.matricula ?? 'Sin chapa',
    equipo: vehicle ? `${vehicle.marca} ${vehicle.modelo}`.trim() : 'Sin equipo',
    area: vehicle?.area ?? 'Sin área',
    vehiculoEstado: vehicle?.estado ?? null,
    choferId: isCaja ? CHOFER_CAJA_ID : driver?.id ?? null,
    responsable: isCaja ? CHOFER_CAJA_LABEL : driver?.nombreApellidos ?? 'Sin responsable',
    hasMissingVehicle,
    hasMissingDriver,
    hasMissingFuel,
    isReserva,
    isOperativeVehicle,
    isOrdinaryEligible,
    warnings,
  };
}

/**
 * Resuelve los valores efectivos de un detalle de distribución.
 * Si proviene de un movimiento de Control de Combustible (`sourceMovementId`) que aún existe,
 * recalcula desde el importe monetario del movimiento origen y el precio histórico aplicable a su fecha.
 */
export function resolveEffectiveDetailMetrics(
  detail: DailyDistributionDetailRecord,
  fuelMovements: FuelMovementRecord[],
  catalogs: GeneralesCatalogState
): {
  litros: number;
  precioAplicado: number;
  importeCup: number;
  hasPriceWarning: boolean;
  warningMessage: string | null;
} {
  const sourceMov = detail.sourceMovementId
    ? fuelMovements.find((m) => m.id === detail.sourceMovementId)
    : undefined;

  const targetFecha = sourceMov ? sourceMov.fecha : detail.fecha;
  const targetCombustibleId = sourceMov ? sourceMov.combustibleId : detail.combustibleId;
  const targetImporteCup = sourceMov ? sourceMov.importeCup : detail.importeCup;

  const fuel = catalogs.combustible.find((c) => c.id === targetCombustibleId);
  const priceResult = getApplicableFuelPrice(fuel, targetFecha);

  if (sourceMov) {
    // Usar tarifa histórica de la fecha del movimiento o la tarifa registrada en el movimiento si no hay historial en Generales
    const effectivePrice =
      priceResult.precio > 0 ? priceResult.precio : sourceMov.precioAplicado;

    if (!fuel || effectivePrice <= 0) {
      return {
        litros: 0,
        precioAplicado: 0,
        importeCup: round2(targetImporteCup),
        hasPriceWarning: true,
        warningMessage: `Sin precio histórico aplicable el ${targetFecha} para el movimiento ${sourceMov.numeroComprobante}.`,
      };
    }

    const litrosFromFormula = round2(targetImporteCup / effectivePrice);
    const hasMismatchWithStored =
      priceResult.isFallback || Math.abs(litrosFromFormula - sourceMov.litros) > 0.05;

    return {
      litros: litrosFromFormula,
      precioAplicado: round2(effectivePrice),
      importeCup: round2(targetImporteCup),
      hasPriceWarning: priceResult.isFallback,
      warningMessage: priceResult.isFallback
        ? `Precio histórico de respaldo (${effectivePrice}/L) aplicado para ${targetFecha}.`
        : hasMismatchWithStored
          ? `Litros recalculados con precio vigente el ${targetFecha} (${effectivePrice}/L).`
          : null,
    };
  }

  // Detalle manual o importado del Excel
  const priceToUse =
    detail.precioAplicado > 0 ? detail.precioAplicado : priceResult.precio;
  if (detail.litros > 0 && detail.importeCup > 0) {
    return {
      litros: round2(detail.litros),
      precioAplicado: round2(priceToUse),
      importeCup: round2(detail.importeCup),
      hasPriceWarning: priceToUse <= 0,
      warningMessage:
        priceToUse <= 0
          ? `No se pudo determinar precio aplicable para ${targetFecha}.`
          : null,
    };
  }

  if (detail.importeCup > 0 && priceToUse > 0) {
    return {
      litros: round2(detail.importeCup / priceToUse),
      precioAplicado: round2(priceToUse),
      importeCup: round2(detail.importeCup),
      hasPriceWarning: priceResult.isFallback,
      warningMessage: priceResult.isFallback
        ? `Precio de respaldo (${priceToUse}/L) utilizado para calcular litros.`
        : null,
    };
  }

  return {
    litros: round2(detail.litros),
    precioAplicado: round2(priceToUse),
    importeCup: round2(detail.importeCup),
    hasPriceWarning: detail.importeCup > 0 && priceToUse <= 0,
    warningMessage:
      detail.importeCup > 0 && priceToUse <= 0
        ? `No existe precio aplicable en ${targetFecha} para convertir importe a litros.`
        : null,
  };
}

export function findApplicablePlanAndAssignment(params: {
  year: number;
  month: number;
  combustibleId: string;
  tarjetaId: string;
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
}): { plan: FuelPlanRecord | null; assignment: FuelAssignmentRecord | null } {
  const { year, month, combustibleId, tarjetaId, plans, assignments } = params;

  const matchingPlans = plans.filter(
    (p) =>
      p.year === year &&
      p.month === month &&
      p.combustibleId === combustibleId &&
      p.estado !== 'Anulado'
  );
  const activePlan =
    matchingPlans.find((p) => p.estado !== 'Borrador') ?? matchingPlans[0] ?? null;

  const matchingAssignment =
    assignments.find(
      (a) =>
        a.tarjetaId === tarjetaId &&
        a.year === year &&
        a.month === month &&
        a.combustibleId === combustibleId &&
        a.estado !== 'Suspendida' &&
        (!activePlan || a.planId === activePlan.id)
    ) ??
    assignments.find(
      (a) =>
        a.tarjetaId === tarjetaId &&
        a.year === year &&
        a.month === month &&
        a.combustibleId === combustibleId
    ) ??
    null;

  const resolvedPlan =
    (matchingAssignment
      ? plans.find((p) => p.id === matchingAssignment.planId)
      : null) ?? activePlan;

  return { plan: resolvedPlan, assignment: matchingAssignment };
}

function emptyFuelSlot(): FuelSlotCellValues {
  return { planLitros: 0, litros: 0, importeCup: 0 };
}

/**
 * Construye el modelo oficial de Distribución Diaria para una fecha seleccionada,
 * integrando tarjetas activas, vehículos, choferes, planes/asignaciones, detalles guardados
 * y movimientos de carga pendientes de sincronizar de Control de Combustible.
 */
export function buildDailyDistributionDocument(params: {
  fecha: string;
  catalogs: GeneralesCatalogState;
  fuelMovements: FuelMovementRecord[];
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  distributions: DailyDistributionRecord[];
  details: DailyDistributionDetailRecord[];
  auxiliary: DistribucionesAuxiliaryCatalogs;
}): DailyDistributionDocumentModel {
  const {
    fecha,
    catalogs,
    fuelMovements,
    plans,
    assignments,
    distributions,
    details,
    auxiliary,
  } = params;

  const year = Number(fecha.slice(0, 4)) || new Date().getFullYear();
  const month = Number(fecha.slice(5, 7)) || 1;

  const savedDistribution =
    distributions.find((d) => d.fecha === fecha) ?? null;

  const savedDetailsForDate = details.filter((d) => d.fecha === fecha);
  const syncedMovementIds = new Set(
    savedDetailsForDate
      .map((d) => d.sourceMovementId)
      .filter((id): id is string => Boolean(id))
  );

  // Movimientos de carga del día en Control de Combustible aún no guardados en Distribuciones
  const unsyncedMovementsForDate = fuelMovements.filter(
    (m) =>
      m.fecha === fecha &&
      m.tipoOperacion === 'Carga' &&
      !syncedMovementIds.has(m.id)
  );

  const relationsMap = new Map<string, ResolvedCardRelation>();
  for (const card of catalogs.tarjetas) {
    relationsMap.set(card.id, resolveCardRelation(card, catalogs, auxiliary));
  }

  const operationTraceItems: DailyOperationTraceItem[] = [];
  const docWarnings = new Set<string>();

  // 1. Detalles guardados para la fecha
  for (const det of savedDetailsForDate) {
    const card = catalogs.tarjetas.find((t) => t.id === det.tarjetaId);
    const rel = card ? relationsMap.get(card.id) : undefined;
    const fuel = catalogs.combustible.find((c) => c.id === det.combustibleId);
    const effective = resolveEffectiveDetailMetrics(det, fuelMovements, catalogs);

    if (effective.warningMessage) docWarnings.add(effective.warningMessage);
    if (rel && rel.warnings.length > 0) {
      rel.warnings.forEach((w) => docWarnings.add(w));
    }
    if (!card) {
      docWarnings.add(
        `La tarjeta "${det.numeroTarjetaSnapshot}" de un detalle guardado no existe en Generales.`
      );
    }

    operationTraceItems.push({
      id: det.id,
      sourceType: 'detalle_guardado',
      fecha: det.fecha,
      tarjetaId: det.tarjetaId,
      numeroTarjeta: rel?.numeroTarjeta ?? String(det.numeroTarjetaSnapshot ?? ''),
      matricula: rel?.matricula ?? 'Sin chapa',
      responsable: rel?.responsable ?? 'Sin responsable',
      combustibleId: det.combustibleId,
      combustibleNombre: fuel?.nombre ?? rel?.combustibleNombre ?? 'No definido',
      fuelSlot: resolveFuelSlot(fuel, auxiliary.fuelSlotMappings),
      planId: det.planId,
      assignmentId: det.assignmentId,
      sourceMovementId: det.sourceMovementId,
      numeroComprobante: det.numeroComprobante || '—',
      planLitros: round2(det.planLitros),
      litros: effective.litros,
      precioAplicado: effective.precioAplicado,
      importeCup: effective.importeCup,
      hasPriceWarning: effective.hasPriceWarning,
      hasRelationWarning: !card || Boolean(rel && (rel.hasMissingVehicle || rel.hasMissingDriver || rel.hasMissingFuel)),
      warningMessage: effective.warningMessage ?? (rel?.warnings[0] ?? null),
      observaciones: det.observaciones,
    });
  }

  // 2. Movimientos de carga del día aún no sincronizados (vista previa viva)
  for (const mov of unsyncedMovementsForDate) {
    const card = catalogs.tarjetas.find((t) => t.id === mov.tarjetaId);
    const rel = card ? relationsMap.get(card.id) : undefined;
    const fuel = catalogs.combustible.find((c) => c.id === mov.combustibleId);
    const priceRes = getApplicableFuelPrice(fuel, mov.fecha);
    const effectivePrice = priceRes.precio > 0 ? priceRes.precio : mov.precioAplicado;
    const hasPriceWarning = !fuel || effectivePrice <= 0 || priceRes.isFallback;
    const litros =
      fuel && effectivePrice > 0 ? round2(mov.importeCup / effectivePrice) : 0;

    const { plan, assignment } = findApplicablePlanAndAssignment({
      year,
      month,
      combustibleId: mov.combustibleId,
      tarjetaId: mov.tarjetaId,
      plans,
      assignments,
    });

    let warnMsg: string | null = null;
    if (!fuel || effectivePrice <= 0) {
      warnMsg = `No hay precio histórico aplicable el ${mov.fecha} para el comprobante ${mov.numeroComprobante}; litros fijados en 0.00.`;
      docWarnings.add(warnMsg);
    } else if (priceRes.isFallback) {
      warnMsg = `Tarifa de respaldo (${effectivePrice}/L) aplicada al comprobante ${mov.numeroComprobante}.`;
      docWarnings.add(warnMsg);
    }
    if (card && card.combustibleId !== mov.combustibleId) {
      const mWarn = `El combustible del comprobante ${mov.numeroComprobante} no coincide con el de la tarjeta ${card.numeroTarjeta}.`;
      docWarnings.add(mWarn);
      warnMsg = warnMsg ?? mWarn;
    }

    operationTraceItems.push({
      id: `preview-${mov.id}`,
      sourceType: 'movimiento_sin_sincronizar',
      fecha: mov.fecha,
      tarjetaId: mov.tarjetaId,
      numeroTarjeta: rel?.numeroTarjeta ?? mov.tarjetaId,
      matricula: rel?.matricula ?? 'Sin chapa',
      responsable: rel?.responsable ?? 'Sin responsable',
      combustibleId: mov.combustibleId,
      combustibleNombre: fuel?.nombre ?? 'No definido',
      fuelSlot: resolveFuelSlot(fuel, auxiliary.fuelSlotMappings),
      planId: plan?.id ?? null,
      assignmentId: assignment?.id ?? null,
      sourceMovementId: mov.id,
      numeroComprobante: mov.numeroComprobante,
      planLitros: round2(assignment?.cantidadAsignadaLitros ?? 0),
      litros,
      precioAplicado: round2(effectivePrice),
      importeCup: round2(mov.importeCup),
      hasPriceWarning,
      hasRelationWarning: !card || Boolean(rel && (rel.hasMissingVehicle || rel.hasMissingDriver || rel.hasMissingFuel)),
      warningMessage: warnMsg ?? (rel?.warnings[0] ?? null),
      observaciones: mov.observaciones,
    });
  }

  // Construir filas de la matriz por tarjeta:
  // - Las tarjetas elegibles entran en la matriz ordinaria.
  // - Las tarjetas en reserva, inactivas o sin vehículo operativo quedan fuera de la matriz ordinaria
  //   y se exponen en `excludedRows` para inspección transparente aparte.
  const ordinaryRows: DailyDistributionMatrixRow[] = [];
  const excludedRows: DailyDistributionMatrixRow[] = [];

  for (const card of catalogs.tarjetas) {
    const rel = relationsMap.get(card.id)!;
    const cardTrace = operationTraceItems.filter((t) => t.tarjetaId === card.id);
    const { assignment } = findApplicablePlanAndAssignment({
      year,
      month,
      combustibleId: card.combustibleId,
      tarjetaId: card.id,
      plans,
      assignments,
    });

    const b90 = emptyFuelSlot();
    const b94 = emptyFuelSlot();
    const diesel = emptyFuelSlot();

    const assignPlanToSlot = (slot: FuelSlotKey | null, val: number) => {
      if (val <= 0) return;
      if (slot === 'B-90') b90.planLitros = round2(val);
      if (slot === 'B-94') b94.planLitros = round2(val);
      if (slot === 'DIESEL') diesel.planLitros = round2(val);
    };

    if (assignment) {
      assignPlanToSlot(rel.fuelSlot, assignment.cantidadAsignadaLitros);
    }

    for (const item of cardTrace) {
      const target =
        item.fuelSlot === 'B-90'
          ? b90
          : item.fuelSlot === 'B-94'
            ? b94
            : item.fuelSlot === 'DIESEL'
              ? diesel
              : null;
      if (target) {
        if (item.planLitros > 0 && target.planLitros === 0) {
          target.planLitros = round2(item.planLitros);
        }
        target.litros = round2(target.litros + item.litros);
        target.importeCup = round2(target.importeCup + item.importeCup);
      }
    }

    const rowWarnings = [...rel.warnings];
    cardTrace.forEach((t) => {
      if (t.warningMessage && !rowWarnings.includes(t.warningMessage)) {
        rowWarnings.push(t.warningMessage);
      }
    });

    const isExcluded = !rel.isOrdinaryEligible;
    let exclusionReason: string | null = null;
    if (isExcluded) {
      if (rel.isReserva && auxiliary.excluirTarjetasReservaEnDiaria) {
        exclusionReason = 'Tarjeta en estado Reserva';
      } else if (!rel.isOperativeVehicle && auxiliary.excluirSinVehiculoOperativoEnDiaria) {
        exclusionReason = rel.hasMissingVehicle
          ? 'Sin vehículo asociado'
          : `Vehículo no operativo (${rel.vehiculoEstado ?? 'Inactivo'})`;
      } else {
        exclusionReason = `Tarjeta en estado ${rel.tarjetaEstado}`;
      }
    }

    const matrixRow: DailyDistributionMatrixRow = {
      rowKey: card.id,
      numero: 0,
      tarjetaId: card.id,
      numeroTarjeta: rel.numeroTarjeta,
      responsable: rel.responsable,
      area: rel.area,
      equipo: rel.equipo,
      chapa: rel.matricula,
      combustibleId: rel.combustibleId,
      combustibleNombre: rel.combustibleNombre,
      b90,
      b94,
      diesel,
      hasRelationWarning:
        rel.hasMissingVehicle || rel.hasMissingDriver || rel.hasMissingFuel,
      hasPriceWarning: cardTrace.some((t) => t.hasPriceWarning),
      warnings: rowWarnings,
      isExcludedFromOrdinary: isExcluded,
      exclusionReason,
      sourceDetailsCount: cardTrace.length,
      hasUnsyncedMovements: cardTrace.some(
        (t) => t.sourceType === 'movimiento_sin_sincronizar'
      ),
    };

    if (isExcluded) {
      excludedRows.push(matrixRow);
    } else {
      ordinaryRows.push(matrixRow);
    }
  }

  ordinaryRows.sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es'));
  ordinaryRows.forEach((r, idx) => {
    r.numero = idx + 1;
  });

  excludedRows.sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es'));
  excludedRows.forEach((r, idx) => {
    r.numero = idx + 1;
  });

  const sumSlot = (
    rows: DailyDistributionMatrixRow[],
    picker: (r: DailyDistributionMatrixRow) => FuelSlotCellValues
  ): FuelSlotCellValues => ({
    planLitros: round2(rows.reduce((acc, r) => acc + picker(r).planLitros, 0)),
    litros: round2(rows.reduce((acc, r) => acc + picker(r).litros, 0)),
    importeCup: round2(rows.reduce((acc, r) => acc + picker(r).importeCup, 0)),
  });

  const totB90 = sumSlot(ordinaryRows, (r) => r.b90);
  const totB94 = sumSlot(ordinaryRows, (r) => r.b94);
  const totDiesel = sumSlot(ordinaryRows, (r) => r.diesel);

  return {
    fecha,
    year,
    month,
    codigoEntidad: savedDistribution?.codigoEntidad || auxiliary.codigoEntidad,
    nombreEntidad: savedDistribution?.nombreEntidad || auxiliary.nombreEntidad,
    aprobadoPor: savedDistribution?.aprobadoPor || auxiliary.aprobadoPorDefault,
    observaciones: savedDistribution?.observaciones || '',
    estadoDocumento: savedDistribution?.estado ?? 'Vista previa (sin guardar)',
    savedDistribution,
    ordinaryRows,
    excludedRows,
    operationTraceItems,
    unsyncedMovementsCount: unsyncedMovementsForDate.length,
    warnings: Array.from(docWarnings),
    totals: {
      b90: totB90,
      b94: totB94,
      diesel: totDiesel,
      totalPlanLitros: round2(totB90.planLitros + totB94.planLitros + totDiesel.planLitros),
      totalLitros: round2(totB90.litros + totB94.litros + totDiesel.litros),
      totalImporteCup: round2(totB90.importeCup + totB94.importeCup + totDiesel.importeCup),
    },
  };
}

/**
 * Calcula las métricas reales de cada Plan de Combustible (sin mezclar planificado vs asignado vs distribuido).
 */
export function computeAllPlanMetrics(params: {
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  details: DailyDistributionDetailRecord[];
  fuelMovements: FuelMovementRecord[];
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
}): ComputedPlanMetrics[] {
  const { plans, assignments, details, fuelMovements, catalogs, auxiliary } = params;

  return plans.map((plan) => {
    const fuel = catalogs.combustible.find((c) => c.id === plan.combustibleId);
    const planAssignments = assignments.filter((a) => a.planId === plan.id);

    // Detalles vinculados directamente al plan o al mismo período/combustible cuando no tienen planId asignado
    const planDetails = details.filter((d) => {
      if (d.planId) return d.planId === plan.id;
      const dYear = Number(d.fecha.slice(0, 4));
      const dMonth = Number(d.fecha.slice(5, 7));
      return dYear === plan.year && dMonth === plan.month && d.combustibleId === plan.combustibleId;
    });

    const asignadoLitros = round2(
      planAssignments.reduce((acc, a) => acc + a.cantidadAsignadaLitros, 0)
    );
    const asignadoCup = round2(
      planAssignments.reduce((acc, a) => acc + a.importeAsignadoCup, 0)
    );

    let distribuidoLitros = 0;
    let distribuidoCup = 0;
    const tarjetasSet = new Set<string>(planAssignments.map((a) => a.tarjetaId));
    const vehiculosSet = new Set<string>(
      planAssignments
        .map((a) => a.vehiculoId)
        .filter((id): id is string => Boolean(id))
    );

    for (const det of planDetails) {
      const eff = resolveEffectiveDetailMetrics(det, fuelMovements, catalogs);
      distribuidoLitros = round2(distribuidoLitros + eff.litros);
      distribuidoCup = round2(distribuidoCup + eff.importeCup);
      tarjetasSet.add(det.tarjetaId);
      if (det.vehiculoId) vehiculosSet.add(det.vehiculoId);
    }

    const planificadoLitros = round2(plan.cantidadPlanificadaLitros);
    const planificadoCup = round2(plan.importePlanificadoCup);

    const saldoPorAsignarLitros = round2(planificadoLitros - asignadoLitros);
    const saldoPendienteDistribuirLitros = round2(planificadoLitros - distribuidoLitros);
    const saldoPendienteDistribuirCup = round2(planificadoCup - distribuidoCup);

    const porcentajeAsignado =
      planificadoLitros > 0 ? round2((asignadoLitros / planificadoLitros) * 100) : 0;
    const porcentajeCumplimiento =
      planificadoLitros > 0 ? round2((distribuidoLitros / planificadoLitros) * 100) : 0;

    return {
      plan,
      combustibleNombre: fuel?.nombre ?? 'No definido',
      fuelSlot: resolveFuelSlot(fuel, auxiliary.fuelSlotMappings),
      asignacionesCount: planAssignments.length,
      tarjetasInvolucradas: tarjetasSet.size,
      vehiculosInvolucrados: vehiculosSet.size,
      planificadoLitros,
      planificadoCup,
      asignadoLitros,
      asignadoCup,
      distribuidoLitros,
      distribuidoCup,
      saldoPorAsignarLitros,
      saldoPendienteDistribuirLitros,
      saldoPendienteDistribuirCup,
      porcentajeAsignado,
      porcentajeCumplimiento,
      executionStatus: resolveExecutionStatus(planificadoLitros, distribuidoLitros),
    };
  });
}

export function computeAllAssignmentMetrics(params: {
  assignments: FuelAssignmentRecord[];
  plans: FuelPlanRecord[];
  details: DailyDistributionDetailRecord[];
  fuelMovements: FuelMovementRecord[];
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
}): ComputedAssignmentMetrics[] {
  const { assignments, plans, details, fuelMovements, catalogs, auxiliary } = params;
  const planMap = new Map(plans.map((p) => [p.id, p]));
  const cardMap = new Map(catalogs.tarjetas.map((t) => [t.id, t]));

  return assignments.map((assignment) => {
    const plan = planMap.get(assignment.planId);
    const card = cardMap.get(assignment.tarjetaId);
    const rel = card ? resolveCardRelation(card, catalogs, auxiliary) : null;
    const fuel = catalogs.combustible.find((c) => c.id === assignment.combustibleId);

    const matchingDetails = details.filter((d) => {
      if (d.assignmentId) return d.assignmentId === assignment.id;
      const dYear = Number(d.fecha.slice(0, 4));
      const dMonth = Number(d.fecha.slice(5, 7));
      return (
        d.tarjetaId === assignment.tarjetaId &&
        d.combustibleId === assignment.combustibleId &&
        dYear === assignment.year &&
        dMonth === assignment.month &&
        (!d.planId || d.planId === assignment.planId)
      );
    });

    let distribuidoLitros = 0;
    let distribuidoCup = 0;
    for (const det of matchingDetails) {
      const eff = resolveEffectiveDetailMetrics(det, fuelMovements, catalogs);
      distribuidoLitros = round2(distribuidoLitros + eff.litros);
      distribuidoCup = round2(distribuidoCup + eff.importeCup);
    }

    const asignadoLitros = round2(assignment.cantidadAsignadaLitros);
    const asignadoCup = round2(assignment.importeAsignadoCup);

    return {
      assignment,
      planCodigo: plan?.codigo ?? '—',
      planNombre: plan?.nombre ?? 'Plan no encontrado',
      relation: rel,
      numeroTarjeta: rel?.numeroTarjeta ?? String(assignment.numeroTarjetaSnapshot ?? ''),
      responsable: rel?.responsable ?? 'Sin responsable',
      area: rel?.area ?? (assignment.area || 'Sin área'),
      equipo: rel?.equipo ?? 'Sin vehículo',
      matricula: rel?.matricula ?? 'Sin chapa',
      combustibleNombre: rel?.combustibleNombre ?? fuel?.nombre ?? 'No definido',
      asignadoLitros,
      asignadoCup,
      distribuidoLitros,
      distribuidoCup,
      diferenciaLitros: round2(asignadoLitros - distribuidoLitros),
      diferenciaCup: round2(asignadoCup - distribuidoCup),
      porcentajeCumplimiento:
        asignadoLitros > 0 ? round2((distribuidoLitros / asignadoLitros) * 100) : 0,
      executionStatus: resolveExecutionStatus(asignadoLitros, distribuidoLitros),
    };
  });
}

export function computeControlDistributionRows(params: {
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  details: DailyDistributionDetailRecord[];
  fuelMovements: FuelMovementRecord[];
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
  fechaFilter?: string;
}): ControlDistributionRow[] {
  const {
    plans,
    assignments,
    details,
    fuelMovements,
    catalogs,
    auxiliary,
    fechaFilter,
  } = params;

  const filteredDetails = fechaFilter
    ? details.filter((d) => d.fecha === fechaFilter)
    : details;

  const assignmentMetrics = computeAllAssignmentMetrics({
    assignments,
    plans,
    details: filteredDetails,
    fuelMovements,
    catalogs,
    auxiliary,
  });

  const planMetrics = computeAllPlanMetrics({
    plans,
    assignments,
    details: filteredDetails,
    fuelMovements,
    catalogs,
    auxiliary,
  });

  const rows: ControlDistributionRow[] = [];

  for (const pm of planMetrics) {
    const planAssigns = assignmentMetrics.filter((am) => am.assignment.planId === pm.plan.id);
    if (planAssigns.length === 0) {
      rows.push({
        id: `ctrl-plan-${pm.plan.id}`,
        year: pm.plan.year,
        month: pm.plan.month,
        planId: pm.plan.id,
        planCodigo: pm.plan.codigo,
        planNombre: pm.plan.nombre,
        assignmentId: null,
        tarjetaId: null,
        numeroTarjeta: 'Sin asignar',
        matricula: '—',
        responsable: 'Nivel de plan',
        area: 'General',
        combustibleId: pm.plan.combustibleId,
        combustibleNombre: pm.combustibleNombre,
        cantidadPlanificadaLitros: pm.planificadoLitros,
        cantidadAsignadaLitros: pm.asignadoLitros,
        cantidadDistribuidaLitros: pm.distribuidoLitros,
        diferenciaPlanLitros: pm.saldoPendienteDistribuirLitros,
        diferenciaAsignacionLitros: round2(pm.asignadoLitros - pm.distribuidoLitros),
        importePlanificadoCup: pm.planificadoCup,
        importeDistribuidoCup: pm.distribuidoCup,
        porcentajeCumplimiento: pm.porcentajeCumplimiento,
        executionStatus: pm.executionStatus,
        scope: 'plan_global',
      });
    } else {
      for (const am of planAssigns) {
        rows.push({
          id: `ctrl-asg-${am.assignment.id}`,
          year: am.assignment.year,
          month: am.assignment.month,
          planId: pm.plan.id,
          planCodigo: pm.plan.codigo,
          planNombre: pm.plan.nombre,
          assignmentId: am.assignment.id,
          tarjetaId: am.assignment.tarjetaId,
          numeroTarjeta: am.numeroTarjeta,
          matricula: am.matricula,
          responsable: am.responsable,
          area: am.area,
          combustibleId: am.assignment.combustibleId,
          combustibleNombre: am.combustibleNombre,
          cantidadPlanificadaLitros: pm.planificadoLitros,
          cantidadAsignadaLitros: am.asignadoLitros,
          cantidadDistribuidaLitros: am.distribuidoLitros,
          diferenciaPlanLitros: pm.saldoPendienteDistribuirLitros,
          diferenciaAsignacionLitros: am.diferenciaLitros,
          importePlanificadoCup: pm.planificadoCup,
          importeDistribuidoCup: am.distribuidoCup,
          porcentajeCumplimiento: am.porcentajeCumplimiento,
          executionStatus: am.executionStatus,
          scope: 'asignacion_tarjeta',
        });
      }
    }
  }

  return rows;
}

/**
 * Consolida `RESUMEN DE CARGAS Y ABAST` leyendo directamente de los movimientos originales
 * (Control de Combustible + Otros abastecimientos + Abastecimientos GEE) sin duplicar operaciones.
 */
export function computeConsolidatedLoadsAndSupplies(params: {
  fuelMovements: FuelMovementRecord[];
  otherSupplies: OtherFuelSupplyRecord[];
  geeGenerators: GeneratorRecord[];
  geeOperations: GeneratorOperationRecord[];
  catalogs: GeneralesCatalogState;
}): ConsolidatedLoadSupplyItem[] {
  const { fuelMovements, otherSupplies, geeGenerators, geeOperations, catalogs } = params;

  const cardMap = new Map(catalogs.tarjetas.map((t) => [t.id, t]));
  const vehicleMap = new Map(catalogs.vehiculos.map((v) => [v.id, v]));
  const driverMap = new Map(catalogs.choferes.map((ch) => [ch.id, ch]));
  const fuelMap = new Map(catalogs.combustible.map((f) => [f.id, f]));

  const items: ConsolidatedLoadSupplyItem[] = [];

  // 1. Cargas realizadas mediante tarjetas (desde Control de Combustible)
  for (const mov of fuelMovements) {
    if (mov.tipoOperacion !== 'Carga') continue;
    const card = cardMap.get(mov.tarjetaId);
    const vehicle = mov.vehiculoId
      ? vehicleMap.get(mov.vehiculoId)
      : card?.vehiculoId
        ? vehicleMap.get(card.vehiculoId)
        : undefined;
    const resolvedChoferId = mov.choferId ?? vehicle?.choferId ?? null;
    const isCaja = isCajaChoferId(resolvedChoferId);
    const driver =
      resolvedChoferId && !isCaja ? driverMap.get(resolvedChoferId) : undefined;
    const fuel = fuelMap.get(mov.combustibleId);

    items.push({
      id: `src-mov-${mov.id}`,
      fecha: mov.fecha,
      origenCategoria: 'Carga mediante tarjeta',
      procedimiento: 'Tarjeta magnética',
      documento: mov.numeroComprobante,
      numeroTarjeta: card ? String(card.numeroTarjeta) : mov.tarjetaId,
      matricula: vehicle?.matricula ?? 'Sin vehículo',
      responsable: isCaja ? CHOFER_CAJA_LABEL : driver?.nombreApellidos ?? 'Sin responsable',
      combustibleId: mov.combustibleId,
      combustibleNombre: fuel?.nombre ?? 'No definido',
      litros: round2(mov.litros),
      precioAplicado: round2(mov.precioAplicado),
      importeCup: round2(mov.importeCup),
      observaciones: mov.observaciones,
      sourceModule: 'control_combustible',
    });
  }

  // 2. Abastecimientos por otros procedimientos registrados explícitamente
  for (const sup of otherSupplies) {
    const fuel = fuelMap.get(sup.combustibleId);
    items.push({
      id: `src-other-${sup.id}`,
      fecha: sup.fecha,
      origenCategoria: 'Abastecimiento por otro procedimiento',
      procedimiento: sup.procedimiento,
      documento: sup.documento || '—',
      numeroTarjeta: 'N/A',
      matricula: sup.destino || '—',
      responsable: sup.destino || '—',
      combustibleId: sup.combustibleId,
      combustibleNombre: fuel?.nombre ?? 'No definido',
      litros: round2(sup.litros),
      precioAplicado: round2(sup.precioAplicado),
      importeCup: round2(sup.importeCup),
      observaciones: sup.observaciones,
      sourceModule: 'distribuciones_otros',
    });
  }

  // 3. Abastecimientos registrados en Grupo Electrógeno (ANEXO 1)
  const dieselFuel = catalogs.combustible.find((c) => {
    const upper = c.nombre.toUpperCase();
    return upper.includes('DIÉSEL') || upper.includes('DIESEL');
  });

  for (const op of geeOperations) {
    if (op.combustibleAbastecido <= 0) continue;
    const gen = geeGenerators.find((g) => g.id === op.generatorId);
    const priceRes = dieselFuel ? getApplicableFuelPrice(dieselFuel, op.fecha) : null;
    const precio = priceRes?.precio ?? 0;

    items.push({
      id: `src-gee-${op.id}`,
      fecha: op.fecha,
      origenCategoria: 'Abastecimiento por otro procedimiento',
      procedimiento: 'Abastecimiento GEE (ANEXO 1)',
      documento: `GEE-${gen?.idgee ?? op.generatorId}`,
      numeroTarjeta: 'N/A',
      matricula: gen ? `IDGEE ${gen.idgee}` : 'Grupo Electrógeno',
      responsable: op.firmaSupervisor || gen?.entidadObjetivo || 'Grupo Electrógeno',
      combustibleId: dieselFuel?.id ?? 'gee-diesel',
      combustibleNombre: dieselFuel?.nombre ?? 'Diésel (GEE)',
      litros: round2(op.combustibleAbastecido),
      precioAplicado: round2(precio),
      importeCup: round2(op.combustibleAbastecido * precio),
      observaciones: op.observaciones,
      sourceModule: 'grupo_electrogeno',
    });
  }

  return items.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/**
 * Calcula todos los indicadores y series para el Panel de Control de Distribuciones.
 * Cero cifras ficticias: 100% derivado de datos almacenados.
 */
export function computeDistribucionesDashboardStats(params: {
  year: number;
  month: number | 'all';
  plans: FuelPlanRecord[];
  assignments: FuelAssignmentRecord[];
  distributions: DailyDistributionRecord[];
  details: DailyDistributionDetailRecord[];
  fuelMovements: FuelMovementRecord[];
  catalogs: GeneralesCatalogState;
  auxiliary: DistribucionesAuxiliaryCatalogs;
}): DistribucionesDashboardStats {
  const {
    year,
    month,
    plans,
    assignments,
    distributions,
    details,
    fuelMovements,
    catalogs,
    auxiliary,
  } = params;

  const matchesPeriod = (y: number, m: number) =>
    y === year && (month === 'all' || m === month);

  const periodPlans = plans.filter((p) => matchesPeriod(p.year, p.month) && p.estado !== 'Anulado');
  const periodAssignments = assignments.filter((a) => matchesPeriod(a.year, a.month));
  const periodDistributions = distributions.filter((d) => matchesPeriod(d.year, d.month));
  const periodDetails = details.filter((d) => {
    const dy = Number(d.fecha.slice(0, 4));
    const dm = Number(d.fecha.slice(5, 7));
    return matchesPeriod(dy, dm);
  });

  const planMetrics = computeAllPlanMetrics({
    plans: periodPlans,
    assignments: periodAssignments,
    details: periodDetails,
    fuelMovements,
    catalogs,
    auxiliary,
  });

  const totalPlanificadoLitros = round2(
    planMetrics.reduce((acc, p) => acc + p.planificadoLitros, 0)
  );
  const totalPlanificadoCup = round2(
    planMetrics.reduce((acc, p) => acc + p.planificadoCup, 0)
  );
  const totalAsignadoLitros = round2(
    periodAssignments.reduce((acc, a) => acc + a.cantidadAsignadaLitros, 0)
  );
  const totalAsignadoCup = round2(
    periodAssignments.reduce((acc, a) => acc + a.importeAsignadoCup, 0)
  );

  let totalDistribuidoLitros = 0;
  let totalDistribuidoCup = 0;
  const cardsInvolved = new Set<string>(periodAssignments.map((a) => a.tarjetaId));
  const vehiclesInvolved = new Set<string>(
    periodAssignments
      .map((a) => a.vehiculoId)
      .filter((id): id is string => Boolean(id))
  );

  const fuelAggMap = new Map<
    string,
    {
      combustibleId: string;
      nombre: string;
      slot: FuelSlotKey | null;
      planificadoLitros: number;
      asignadoLitros: number;
      distribuidoLitros: number;
      distribuidoCup: number;
    }
  >();

  const ensureFuelAgg = (combustibleId: string) => {
    const existing = fuelAggMap.get(combustibleId);
    if (existing) return existing;
    const fuel = catalogs.combustible.find((c) => c.id === combustibleId);
    const created = {
      combustibleId,
      nombre: fuel?.nombre ?? 'Combustible no definido',
      slot: resolveFuelSlot(fuel, auxiliary.fuelSlotMappings),
      planificadoLitros: 0,
      asignadoLitros: 0,
      distribuidoLitros: 0,
      distribuidoCup: 0,
    };
    fuelAggMap.set(combustibleId, created);
    return created;
  };

  for (const pm of planMetrics) {
    const agg = ensureFuelAgg(pm.plan.combustibleId);
    agg.planificadoLitros = round2(agg.planificadoLitros + pm.planificadoLitros);
  }
  for (const asg of periodAssignments) {
    const agg = ensureFuelAgg(asg.combustibleId);
    agg.asignadoLitros = round2(agg.asignadoLitros + asg.cantidadAsignadaLitros);
  }

  for (const det of periodDetails) {
    const eff = resolveEffectiveDetailMetrics(det, fuelMovements, catalogs);
    totalDistribuidoLitros = round2(totalDistribuidoLitros + eff.litros);
    totalDistribuidoCup = round2(totalDistribuidoCup + eff.importeCup);
    cardsInvolved.add(det.tarjetaId);
    if (det.vehiculoId) {
      vehiclesInvolved.add(det.vehiculoId);
    } else {
      const card = catalogs.tarjetas.find((t) => t.id === det.tarjetaId);
      if (card?.vehiculoId) vehiclesInvolved.add(card.vehiculoId);
    }
    const agg = ensureFuelAgg(det.combustibleId);
    agg.distribuidoLitros = round2(agg.distribuidoLitros + eff.litros);
    agg.distribuidoCup = round2(agg.distribuidoCup + eff.importeCup);
  }

  const totalPendienteLitros = round2(
    Math.max(0, totalPlanificadoLitros - totalDistribuidoLitros)
  );
  const totalPendienteCup = round2(
    Math.max(0, totalPlanificadoCup - totalDistribuidoCup)
  );
  const porcentajeCumplimiento =
    totalPlanificadoLitros > 0
      ? round2((totalDistribuidoLitros / totalPlanificadoLitros) * 100)
      : 0;

  // Evolución mensual (12 meses del año seleccionado)
  const monthlyEvolution = SPANISH_MONTHS_SHORT.map((label, idx) => {
    const m = idx + 1;
    const mPlans = plans.filter(
      (p) => p.year === year && p.month === m && p.estado !== 'Anulado'
    );
    const mAssigns = assignments.filter((a) => a.year === year && a.month === m);
    const mDetails = details.filter(
      (d) => Number(d.fecha.slice(0, 4)) === year && Number(d.fecha.slice(5, 7)) === m
    );

    let distL = 0;
    let distCup = 0;
    for (const det of mDetails) {
      const eff = resolveEffectiveDetailMetrics(det, fuelMovements, catalogs);
      distL = round2(distL + eff.litros);
      distCup = round2(distCup + eff.importeCup);
    }

    return {
      month: m,
      label,
      planificadoLitros: round2(
        mPlans.reduce((acc, p) => acc + p.cantidadPlanificadaLitros, 0)
      ),
      asignadoLitros: round2(
        mAssigns.reduce((acc, a) => acc + a.cantidadAsignadaLitros, 0)
      ),
      distribuidoLitros: distL,
      distribuidoCup: distCup,
    };
  });

  // Verificación de integridad de relaciones
  const integrityWarnings: string[] = [];
  for (const card of catalogs.tarjetas) {
    const rel = resolveCardRelation(card, catalogs, auxiliary);
    if (rel.hasMissingFuel || rel.hasMissingVehicle || rel.hasMissingDriver) {
      integrityWarnings.push(...rel.warnings);
    }
  }

  // Movimientos de carga del período aún sin guardar en distribución diaria
  const syncedIds = new Set(
    details.map((d) => d.sourceMovementId).filter((id): id is string => Boolean(id))
  );
  const unsyncedLoadsInPeriod = fuelMovements.filter((m) => {
    if (m.tipoOperacion !== 'Carga' || syncedIds.has(m.id)) return false;
    const my = Number(m.fecha.slice(0, 4));
    const mm = Number(m.fecha.slice(5, 7));
    return matchesPeriod(my, mm);
  });
  if (unsyncedLoadsInPeriod.length > 0) {
    integrityWarnings.push(
      `Existen ${unsyncedLoadsInPeriod.length} movimiento(s) de carga en Control de Combustible durante el período que aún no se han guardado en una distribución diaria.`
    );
  }

  return {
    totalPlanificadoLitros,
    totalPlanificadoCup,
    totalAsignadoLitros,
    totalAsignadoCup,
    totalDistribuidoLitros,
    totalDistribuidoCup,
    totalPendienteLitros,
    totalPendienteCup,
    porcentajeCumplimiento,
    tarjetasInvolucradas: cardsInvolved.size,
    vehiculosInvolucrados: vehiclesInvolved.size,
    distribucionesRealizadas: periodDistributions.length,
    litrosPorCombustible: Array.from(fuelAggMap.values()),
    monthlyEvolution,
    planComplianceList: planMetrics,
    integrityWarnings: Array.from(new Set(integrityWarnings)),
  };
}
