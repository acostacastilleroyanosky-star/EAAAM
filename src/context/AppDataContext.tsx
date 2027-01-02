import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createInitialAutolecturasDemoData } from '../data/electricidadDemoData';
import {
  createInitialFincimexMovementsDemoData,
  createInitialFuelMovementsDemoData,
} from '../data/combustibleDemoData';
import { createInitialGeneralesDemoData } from '../data/generalesDemoData';
import { createInitialDistribucionesAuxiliary } from '../data/distribucionesDefaults';
import {
  createInitialOperationTypes,
  createInitialReferenceGenerator,
  mergeDefaultOperationTypes,
} from '../data/grupoElectrogenoDefaults';
import { formatReadableFirebaseError } from '../services/firebaseClient';
import {
  fetchAllGeneralesCatalogs,
  subscribeGeneralesCatalogs,
} from '../services/generalesRepository';
import {
  fetchPeriodosCerradosDb,
  subscribePeriodosCerradosDb,
} from '../services/periodosRepository';
import {
  fetchCombustibleDb,
  fetchDistribucionesDb,
  fetchElectricidadDb,
  fetchElectricidadPlanesDb,
  fetchGrupoElectrogenoDb,
  fetchOperacionesBombeoDb,
  fetchOperacionesEstacionesConfigDb,
  subscribeCombustibleDb,
  subscribeDistribucionesDb,
  subscribeElectricidadDb,
  subscribeGrupoElectrogenoDb,
  subscribeOperacionesBombeoDb,
  subscribeOperacionesEstacionesConfigDb,
} from '../services/operativosRepository';
import type { FincimexMovementRecord, FuelMovementRecord } from '../types/combustible';
import type {
  DistribucionesPeriodFilter,
  DistribucionesPersistedState,
} from '../types/distribuciones';
import type {
  AutolecturaRecord,
  ElectricidadPlanesPersistedState,
} from '../types/electricidad';
import type { GeneralesCatalogState } from '../types/generales';
import type {
  GeePeriodFilter,
  GrupoElectrogenoPersistedState,
} from '../types/grupoElectrogeno';
import type { ModuleId } from '../types/navigation';
import type {
  OperacionBombeoRecord,
  OperacionEstacionConfigRecord,
} from '../types/operaciones';
import type { PeriodoCerradoRecord } from '../types/periodos';

interface AppDataContextValue {
  catalogs: GeneralesCatalogState;
  setCatalogs: React.Dispatch<React.SetStateAction<GeneralesCatalogState>>;
  generalesLoading: boolean;
  generalesError: string | null;
  reloadGenerales: () => Promise<void>;
  reloadAll: () => Promise<void>;

  periodosCerrados: PeriodoCerradoRecord[];
  setPeriodosCerrados: React.Dispatch<React.SetStateAction<PeriodoCerradoRecord[]>>;

  fuelMovements: FuelMovementRecord[];
  setFuelMovements: React.Dispatch<React.SetStateAction<FuelMovementRecord[]>>;
  fincimexMovements: FincimexMovementRecord[];
  setFincimexMovements: React.Dispatch<React.SetStateAction<FincimexMovementRecord[]>>;

  electricidadReadings: AutolecturaRecord[];
  setElectricidadReadings: React.Dispatch<React.SetStateAction<AutolecturaRecord[]>>;

  electricidadPlanes: ElectricidadPlanesPersistedState;
  setElectricidadPlanes: React.Dispatch<React.SetStateAction<ElectricidadPlanesPersistedState>>;

  grupoElectrogeno: GrupoElectrogenoPersistedState;
  setGrupoElectrogeno: React.Dispatch<React.SetStateAction<GrupoElectrogenoPersistedState>>;
  geeFilter: GeePeriodFilter;
  setGeeFilter: React.Dispatch<React.SetStateAction<GeePeriodFilter>>;

  distribuciones: DistribucionesPersistedState;
  setDistribuciones: React.Dispatch<React.SetStateAction<DistribucionesPersistedState>>;
  distribucionesFilter: DistribucionesPeriodFilter;
  setDistribucionesFilter: React.Dispatch<React.SetStateAction<DistribucionesPeriodFilter>>;

  operacionesBombeo: OperacionBombeoRecord[];
  setOperacionesBombeo: React.Dispatch<React.SetStateAction<OperacionBombeoRecord[]>>;

  operacionesEstacionesConfig: OperacionEstacionConfigRecord[];
  setOperacionesEstacionesConfig: React.Dispatch<
    React.SetStateAction<OperacionEstacionConfigRecord[]>
  >;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function createEmptyDistribucionesState(): DistribucionesPersistedState {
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

function createDefaultGeeState(): GrupoElectrogenoPersistedState {
  return {
    version: 1,
    anexo1Seed2026Applied: true,
    anexo1TimeSync2026Applied: true,
    generators: [createInitialReferenceGenerator()],
    operationTypes: createInitialOperationTypes(),
    operations: [],
    uneMonthly: [],
  };
}

export function AppDataProvider({
  children,
  authUserId = null,
  allowedModuleIds = [],
}: {
  children: ReactNode;
  authUserId?: string | null;
  allowedModuleIds?: ModuleId[];
}) {
  const [catalogs, setCatalogs] = useState<GeneralesCatalogState>(() =>
    createInitialGeneralesDemoData()
  );
  const [generalesLoading, setGeneralesLoading] = useState<boolean>(Boolean(authUserId));
  const [generalesError, setGeneralesError] = useState<string | null>(null);

  const [periodosCerrados, setPeriodosCerrados] = useState<PeriodoCerradoRecord[]>([]);

  const [fuelMovements, setFuelMovements] = useState<FuelMovementRecord[]>(() =>
    createInitialFuelMovementsDemoData()
  );
  const [fincimexMovements, setFincimexMovements] = useState<FincimexMovementRecord[]>(() =>
    createInitialFincimexMovementsDemoData()
  );

  const [electricidadReadings, setElectricidadReadings] = useState<AutolecturaRecord[]>(() =>
    createInitialAutolecturasDemoData()
  );

  const [electricidadPlanes, setElectricidadPlanes] = useState<ElectricidadPlanesPersistedState>(
    () => ({
      monthlyPlans: [],
      servicePlans: [],
    })
  );

  const [grupoElectrogeno, setGrupoElectrogeno] = useState<GrupoElectrogenoPersistedState>(() =>
    createDefaultGeeState()
  );
  const [geeFilter, setGeeFilter] = useState<GeePeriodFilter>(() => ({
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    dateFrom: '',
    dateTo: '',
  }));

  const [distribuciones, setDistribuciones] = useState<DistribucionesPersistedState>(() =>
    createEmptyDistribucionesState()
  );
  const [distribucionesFilter, setDistribucionesFilter] = useState<DistribucionesPeriodFilter>(
    () => ({
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      fecha: new Date().toISOString().slice(0, 10),
    })
  );

  const [operacionesBombeo, setOperacionesBombeo] = useState<OperacionBombeoRecord[]>([]);
  const [operacionesEstacionesConfig, setOperacionesEstacionesConfig] = useState<
    OperacionEstacionConfigRecord[]
  >([]);

  const allowedKey = allowedModuleIds.join(',');

  const reloadGenerales = useCallback(async () => {
    if (!authUserId) return;
    setGeneralesLoading(true);
    setGeneralesError(null);
    try {
      const remoteCatalogs = await fetchAllGeneralesCatalogs();
      setCatalogs(remoteCatalogs);
    } catch (err) {
      setGeneralesError(
        formatReadableFirebaseError(err, 'No se pudieron cargar los catálogos desde Firestore.')
      );
    } finally {
      setGeneralesLoading(false);
    }
  }, [authUserId]);

  const reloadAll = useCallback(async () => {
    if (!authUserId) return;
    const allowedSet = new Set<ModuleId>(
      allowedKey ? (allowedKey.split(',') as ModuleId[]) : []
    );

    const canReadGenerales =
      allowedSet.has('generales') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('electricidad') ||
      allowedSet.has('grupo_electrogeno') ||
      allowedSet.has('operaciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadCombustible =
      allowedSet.has('control_combustible') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadElectricidad =
      allowedSet.has('electricidad') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadDistribuciones =
      allowedSet.has('distribuciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadGee =
      allowedSet.has('grupo_electrogeno') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadOperaciones =
      allowedSet.has('operaciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    if (canReadGenerales) {
      setGeneralesLoading(true);
      setGeneralesError(null);
      try {
        const remoteCatalogs = await fetchAllGeneralesCatalogs();
        setCatalogs(remoteCatalogs);
      } catch (err) {
        setGeneralesError(
          formatReadableFirebaseError(err, 'No se pudieron cargar los catálogos desde Firestore.')
        );
      } finally {
        setGeneralesLoading(false);
      }
    } else {
      setGeneralesLoading(false);
    }

    const [combRes, elecRes, elecPlanesRes, distRes, geeRes, opsRes, opsCfgRes, periodosRes] =
      await Promise.allSettled([
        canReadCombustible ? fetchCombustibleDb() : Promise.resolve(null),
        canReadElectricidad ? fetchElectricidadDb() : Promise.resolve(null),
        canReadElectricidad ? fetchElectricidadPlanesDb() : Promise.resolve(null),
        canReadDistribuciones ? fetchDistribucionesDb() : Promise.resolve(null),
        canReadGee ? fetchGrupoElectrogenoDb() : Promise.resolve(null),
        canReadOperaciones ? fetchOperacionesBombeoDb() : Promise.resolve(null),
        canReadOperaciones ? fetchOperacionesEstacionesConfigDb() : Promise.resolve(null),
        allowedSet.size > 0 ? fetchPeriodosCerradosDb() : Promise.resolve(null),
      ]);

    if (combRes.status === 'fulfilled' && combRes.value) {
      setFuelMovements(combRes.value.fuelMovements);
      setFincimexMovements(combRes.value.fincimexMovements);
    }

    if (elecRes.status === 'fulfilled' && elecRes.value) {
      setElectricidadReadings(elecRes.value);
    }

    if (elecPlanesRes.status === 'fulfilled' && elecPlanesRes.value) {
      setElectricidadPlanes(elecPlanesRes.value);
    }

    if (distRes.status === 'fulfilled' && distRes.value) {
      setDistribuciones(distRes.value);
    }

    if (geeRes.status === 'fulfilled' && geeRes.value) {
      const remoteGee = geeRes.value;
      setGrupoElectrogeno({
        ...remoteGee,
        generators:
          remoteGee.generators.length > 0
            ? remoteGee.generators
            : [createInitialReferenceGenerator()],
        operationTypes: mergeDefaultOperationTypes(remoteGee.operationTypes),
      });
    }

    if (opsRes.status === 'fulfilled' && opsRes.value) {
      setOperacionesBombeo(opsRes.value);
    }

    if (opsCfgRes.status === 'fulfilled' && opsCfgRes.value) {
      setOperacionesEstacionesConfig(opsCfgRes.value);
    }

    if (periodosRes.status === 'fulfilled' && periodosRes.value) {
      setPeriodosCerrados(periodosRes.value);
    }
  }, [allowedKey, authUserId]);

  useEffect(() => {
    if (!authUserId || !allowedKey) {
      setGeneralesLoading(false);
      setPeriodosCerrados([]);
      return;
    }

    const allowedSet = new Set<ModuleId>(
      allowedKey ? (allowedKey.split(',') as ModuleId[]) : []
    );

    const canReadGenerales =
      allowedSet.has('generales') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('electricidad') ||
      allowedSet.has('grupo_electrogeno') ||
      allowedSet.has('operaciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadCombustible =
      allowedSet.has('control_combustible') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadElectricidad =
      allowedSet.has('electricidad') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadDistribuciones =
      allowedSet.has('distribuciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadGee =
      allowedSet.has('grupo_electrogeno') ||
      allowedSet.has('distribuciones') ||
      allowedSet.has('control_combustible') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const canReadOperaciones =
      allowedSet.has('operaciones') ||
      allowedSet.has('dashboard') ||
      allowedSet.has('reportes');

    const unsubs: Array<() => void> = [];

    if (allowedSet.size > 0) {
      unsubs.push(
        subscribePeriodosCerradosDb((nextPeriodos) => setPeriodosCerrados(nextPeriodos))
      );
    }

    if (canReadGenerales) {
      setGeneralesLoading(true);
      setGeneralesError(null);
      unsubs.push(
        subscribeGeneralesCatalogs(
          (remoteCatalogs) => {
            setCatalogs(remoteCatalogs);
            setGeneralesLoading(false);
            setGeneralesError(null);
          },
          (err) => {
            setGeneralesError(
              formatReadableFirebaseError(
                err,
                'No se pudieron sincronizar los catálogos en tiempo real desde Firestore.'
              )
            );
            setGeneralesLoading(false);
          }
        )
      );
    } else {
      setGeneralesLoading(false);
    }

    if (canReadCombustible) {
      unsubs.push(
        subscribeCombustibleDb(
          (nextFuelMovements) => setFuelMovements(nextFuelMovements),
          (nextFincimexMovements) => setFincimexMovements(nextFincimexMovements)
        )
      );
    }

    if (canReadElectricidad) {
      unsubs.push(
        subscribeElectricidadDb(
          (nextReadings) => setElectricidadReadings(nextReadings),
          (patch) => setElectricidadPlanes((prev) => ({ ...prev, ...patch }))
        )
      );
    }

    if (canReadDistribuciones) {
      unsubs.push(
        subscribeDistribucionesDb((patch) =>
          setDistribuciones((prev) => ({ ...prev, ...patch }))
        )
      );
    }

    if (canReadGee) {
      unsubs.push(
        subscribeGrupoElectrogenoDb((patch) =>
          setGrupoElectrogeno((prev) => ({
            ...prev,
            ...patch,
            ...(patch.operationTypes
              ? { operationTypes: mergeDefaultOperationTypes(patch.operationTypes) }
              : {}),
          }))
        )
      );
    }

    if (canReadOperaciones) {
      unsubs.push(
        subscribeOperacionesBombeoDb((nextOps) => setOperacionesBombeo(nextOps))
      );
      unsubs.push(
        subscribeOperacionesEstacionesConfigDb((nextCfg) =>
          setOperacionesEstacionesConfig(nextCfg)
        )
      );
    }

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [authUserId, allowedKey]);

  return (
    <AppDataContext.Provider
      value={{
        catalogs,
        setCatalogs,
        generalesLoading,
        generalesError,
        reloadGenerales,
        reloadAll,
        periodosCerrados,
        setPeriodosCerrados,
        fuelMovements,
        setFuelMovements,
        fincimexMovements,
        setFincimexMovements,
        electricidadReadings,
        setElectricidadReadings,
        electricidadPlanes,
        setElectricidadPlanes,
        grupoElectrogeno,
        setGrupoElectrogeno,
        geeFilter,
        setGeeFilter,
        distribuciones,
        setDistribuciones,
        distribucionesFilter,
        setDistribucionesFilter,
        operacionesBombeo,
        setOperacionesBombeo,
        operacionesEstacionesConfig,
        setOperacionesEstacionesConfig,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData debe utilizarse dentro de AppDataProvider.');
  }
  return ctx;
}
