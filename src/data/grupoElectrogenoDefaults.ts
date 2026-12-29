import {
  addHoursToClockTime,
  evaluateHorometerVsTimeWarning,
  round2,
} from '../services/grupoElectrogenoEngine';
import type {
  GeneratorParameters,
  GeneratorRecord,
  GrupoElectrogenoPersistedState,
  OperationTypeConfig,
} from '../types/grupoElectrogeno';

export const GEE_STORAGE_KEY = 'eaaam_grupo_electrogeno_v1';

export const DEFAULT_REFERENCE_PARAMETERS: GeneratorParameters = {
  indiceSinCargaLh: 20,
  indiceConCargaLh: 55,
  coeficienteEnergia: 4.257,
  parametroCoberturaReserva1: 230,
  parametroCoberturaReserva2: 100,
  recordatorioOperativo: 'Cada 7 a 10 días arrancar el grupo de 30 minutos (Prueba sin carga)',
};

export function createInitialReferenceGenerator(): GeneratorRecord {
  const nowIso = '2026-01-01T00:00:00.000Z';
  return {
    id: 'gen-564',
    provincia: 'Artemisa',
    municipio: 'Mariel',
    organismo: 'INRH',
    empresa: 'Aguas Mariel',
    entidadObjetivo: 'Pozos Matienzo',
    marca: 'GREYMO',
    capacidadKva: 625,
    idgee: '564',
    estado: 'Activo',
    parameters: { ...DEFAULT_REFERENCE_PARAMETERS },
    parameterHistory: [],
    createdAt: nowIso,
    createdBy: 'Configuración base del modelo',
    updatedAt: nowIso,
    updatedBy: 'Configuración base del modelo',
  };
}

export function createInitialOperationTypes(): OperationTypeConfig[] {
  return [
    { codigo: 'IA', descripcion: '', protectedCode: true },
    { codigo: 'SC', descripcion: '', protectedCode: true },
    { codigo: 'Abast', descripcion: '', protectedCode: true },
    { codigo: 'IA+Abast', descripcion: '', protectedCode: true },
  ];
}

export function mergeDefaultOperationTypes(
  existing?: OperationTypeConfig[]
): OperationTypeConfig[] {
  const defaults = createInitialOperationTypes();
  if (!Array.isArray(existing) || existing.length === 0) {
    return defaults;
  }

  const byCode = new Map<string, OperationTypeConfig>();
  for (const item of existing) {
    const code = item?.codigo?.trim();
    if (!code) continue;
    byCode.set(code, { ...item, codigo: code });
  }

  for (const def of defaults) {
    if (!byCode.has(def.codigo)) {
      byCode.set(def.codigo, def);
    }
  }

  const ordered: OperationTypeConfig[] = [];
  for (const def of defaults) {
    const found = byCode.get(def.codigo);
    if (found) {
      ordered.push(found);
      byCode.delete(def.codigo);
    }
  }

  const extras = Array.from(byCode.values()).sort((a, b) =>
    a.codigo.localeCompare(b.codigo, 'es')
  );
  return [...ordered, ...extras];
}

export function createInitialGrupoElectrogenoState(): GrupoElectrogenoPersistedState {
  return {
    version: 1,
    anexo1Seed2026Applied: false,
    anexo1TimeSync2026Applied: true,
    generators: [createInitialReferenceGenerator()],
    operationTypes: createInitialOperationTypes(),
    operations: [],
    uneMonthly: [],
  };
}

export function loadGrupoElectrogenoState(): GrupoElectrogenoPersistedState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialGrupoElectrogenoState();
  }

  try {
    const raw = window.localStorage.getItem(GEE_STORAGE_KEY);
    if (!raw) {
      return createInitialGrupoElectrogenoState();
    }

    const parsed = JSON.parse(raw) as Partial<GrupoElectrogenoPersistedState>;
    const defaults = createInitialGrupoElectrogenoState();

    const generators =
      Array.isArray(parsed.generators) && parsed.generators.length > 0
        ? parsed.generators
        : defaults.generators;

    const operationTypes = mergeDefaultOperationTypes(parsed.operationTypes);

    const rawOperations = Array.isArray(parsed.operations) ? parsed.operations : [];
    const uneMonthly = Array.isArray(parsed.uneMonthly) ? parsed.uneMonthly : [];

    const needsTimeSyncMigration = !parsed.anexo1TimeSync2026Applied;
    const operations = needsTimeSyncMigration
      ? rawOperations.map((op) => {
          if (!op.id.startsWith('GEE-2026-ANEXO1-') || !op.horaInicial) {
            return op;
          }
          const evalRes = evaluateHorometerVsTimeWarning(
            op.horometroInicial,
            op.horometroFinal,
            op.horaInicial,
            op.horaFinal
          );
          if (!evalRes.hasTimeMismatchWarning) return op;
          const adjustedEnd = addHoursToClockTime(
            op.horaInicial,
            round2(Math.max(0, op.horometroFinal - op.horometroInicial))
          );
          return adjustedEnd ? { ...op, horaFinal: adjustedEnd } : op;
        })
      : rawOperations;

    return {
      version: 1,
      anexo1Seed2026Applied: Boolean(parsed.anexo1Seed2026Applied),
      anexo1TimeSync2026Applied: true,
      generators,
      operationTypes,
      operations,
      uneMonthly,
    };
  } catch {
    return createInitialGrupoElectrogenoState();
  }
}

export function saveGrupoElectrogenoState(state: GrupoElectrogenoPersistedState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(GEE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota de almacenamiento sin bloquear el flujo
  }
}
