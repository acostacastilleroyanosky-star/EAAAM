import type {
  DistribucionesAuxiliaryCatalogs,
  DistribucionesPersistedState,
} from '../types/distribuciones';

export const DISTRIBUCIONES_STORAGE_KEY = 'eaaam_distribuciones_v1';

export function createInitialDistribucionesAuxiliary(): DistribucionesAuxiliaryCatalogs {
  return {
    codigoEntidad: '113-0-14518',
    nombreEntidad: 'EAA Aguas Mariel',
    aprobadoPorDefault: 'Director General',
    excluirTarjetasReservaEnDiaria: true,
    excluirSinVehiculoOperativoEnDiaria: true,
    fuelSlotMappings: {},
    procedimientosAbastecimiento: [
      'Entrega directa',
      'Cupón / Bono',
      'Cisterna / Tanque estacionario',
      'Otro abastecimiento',
    ],
  };
}

export function createInitialDistribucionesState(): DistribucionesPersistedState {
  return {
    version: 1,
    plans: [],
    assignments: [],
    distributions: [],
    details: [],
    otherSupplies: [],
    auxiliary: createInitialDistribucionesAuxiliary(),
  };
}

export function loadDistribucionesState(): DistribucionesPersistedState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialDistribucionesState();
  }

  try {
    const raw = window.localStorage.getItem(DISTRIBUCIONES_STORAGE_KEY);
    if (!raw) {
      return createInitialDistribucionesState();
    }

    const parsed = JSON.parse(raw) as Partial<DistribucionesPersistedState>;
    const defaults = createInitialDistribucionesState();

    return {
      version: 1,
      plans: Array.isArray(parsed.plans) ? parsed.plans : [],
      assignments: Array.isArray(parsed.assignments)
        ? parsed.assignments.map((a) => ({
            ...a,
            numeroTarjetaSnapshot: String(a.numeroTarjetaSnapshot ?? ''),
          }))
        : [],
      distributions: Array.isArray(parsed.distributions) ? parsed.distributions : [],
      details: Array.isArray(parsed.details)
        ? parsed.details.map((d) => ({
            ...d,
            numeroTarjetaSnapshot: String(d.numeroTarjetaSnapshot ?? ''),
          }))
        : [],
      otherSupplies: Array.isArray(parsed.otherSupplies) ? parsed.otherSupplies : [],
      auxiliary: {
        ...defaults.auxiliary,
        ...(parsed.auxiliary ?? {}),
        fuelSlotMappings: {
          ...defaults.auxiliary.fuelSlotMappings,
          ...(parsed.auxiliary?.fuelSlotMappings ?? {}),
        },
        procedimientosAbastecimiento: Array.isArray(
          parsed.auxiliary?.procedimientosAbastecimiento
        )
          ? parsed.auxiliary.procedimientosAbastecimiento
          : defaults.auxiliary.procedimientosAbastecimiento,
      },
    };
  } catch {
    return createInitialDistribucionesState();
  }
}

export function saveDistribucionesState(state: DistribucionesPersistedState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(DISTRIBUCIONES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota de almacenamiento local sin bloquear la operación
  }
}
