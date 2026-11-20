import { round2 } from './grupoElectrogenoEngine';
import type {
  GeneratorOperationRecord,
  GeneratorRecord,
  OperationTypeConfig,
} from '../types/grupoElectrogeno';

export const ANEXO1_IMPORT_ASSET_PATH =
  '/assets/aistudio/EAAAM_Grupo_Electrogeno_Operaciones_2026__1__77e0b664.json';

export interface Anexo1ImportJsonPayload {
  schemaName: string;
  schemaVersion: string;
  generator: {
    idGee: string;
    province: string;
    municipality: string;
    organization: string;
    company: string;
    facilityOrObjective: string;
    brand: string;
    capacityKva: number;
  };
  parameters: {
    noLoadConsumptionIndexLitersPerHour: number;
    loadedConsumptionIndexLitersPerHour: number;
    energyGenerationCoefficient: number;
    coverageFormulaDeductionsLiters: number[];
    operationalReminder: string;
  };
  operationTypeCatalog?: Array<{
    code: string;
    description: string | null;
  }>;
  operations: Array<{
    operationId: string;
    date: string;
    operationType: string;
    startTime: { clockTime: string; dayOffset?: number } | null;
    endTime: { clockTime: string; dayOffset?: number } | null;
    hourMeterStart: number;
    hourMeterEnd: number;
    fuelSuppliedLiters: number | null;
    fuelConsumedLiters: number | null;
    fuelExistenceLiters: number;
    supervisorSignature: string | null;
    observations: string | null;
    unmappedOriginalValues?: Array<{
      sourceColumn: string;
      sourceHeader: string;
      value: string | number;
      note: string;
    }>;
  }>;
}

export function mapAnexo1JsonToGeeRecords(
  payload: Anexo1ImportJsonPayload,
  targetGenerator: GeneratorRecord,
  importedByLabel = 'Importación ANEXO 1 (2026)'
): {
  operations: GeneratorOperationRecord[];
  operationTypes: OperationTypeConfig[];
  startingBalanceLiters: number;
} {
  const coef =
    payload.parameters?.energyGenerationCoefficient ??
    targetGenerator.parameters.coeficienteEnergia;

  // El saldo inicial previo a la primera operación se deriva exactamente del primer registro:
  // existenciaInicial = fuelExistenceLiters + fuelConsumedLiters - fuelSuppliedLiters
  const firstOp = payload.operations[0];
  const startingBalanceLiters = firstOp
    ? round2(
        firstOp.fuelExistenceLiters +
          (firstOp.fuelConsumedLiters ?? 0) -
          (firstOp.fuelSuppliedLiters ?? 0)
      )
    : 0;

  const operations: GeneratorOperationRecord[] = payload.operations.map((raw, index) => {
    // Marca temporal estrictamente creciente para preservar el orden exacto de las filas del libro
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();

    const extraNote =
      raw.unmappedOriginalValues && raw.unmappedOriginalValues.length > 0
        ? raw.unmappedOriginalValues
            .map((u) => `${u.sourceHeader} (${u.sourceColumn}): ${u.value}`)
            .join(' | ')
        : '';

    const obs = [raw.observations ?? '', extraNote].filter(Boolean).join(' · ');

    return {
      id: raw.operationId,
      generatorId: targetGenerator.id,
      fecha: raw.date,
      tipoOperacion: raw.operationType,
      horaInicial: raw.startTime?.clockTime ?? '',
      horaFinal: raw.endTime?.clockTime ?? '',
      horometroInicial: Number(raw.hourMeterStart ?? 0),
      horometroFinal: Number(raw.hourMeterEnd ?? 0),
      combustibleAbastecido: Number(raw.fuelSuppliedLiters ?? 0),
      combustibleConsumido: Number(raw.fuelConsumedLiters ?? 0),
      existenciaInicialManual: index === 0 ? startingBalanceLiters : null,
      coeficienteEnergiaAplicado: coef,
      observaciones: obs,
      firmaSupervisor: raw.supervisorSignature ?? '',
      createdAt,
      createdBy: importedByLabel,
      updatedAt: createdAt,
      updatedBy: importedByLabel,
    };
  });

  const operationTypes: OperationTypeConfig[] = (payload.operationTypeCatalog ?? []).map(
    (item) => ({
      codigo: item.code,
      descripcion: item.description ?? '',
      protectedCode: item.code === 'IA' || item.code === 'SC' || item.code === 'Abast',
    })
  );

  return {
    operations,
    operationTypes,
    startingBalanceLiters,
  };
}
