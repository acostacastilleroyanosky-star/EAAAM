import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createInitialAutolecturasDemoData } from '../data/electricidadDemoData';
import {
  createInitialFincimexMovementsDemoData,
  createInitialFuelMovementsDemoData,
} from '../data/combustibleDemoData';
import { createInitialGeneralesDemoData } from '../data/generalesDemoData';
import {
  loadDistribucionesState,
  saveDistribucionesState,
} from '../data/distribucionesDefaults';
import {
  loadGrupoElectrogenoState,
  saveGrupoElectrogenoState,
} from '../data/grupoElectrogenoDefaults';
import {
  ANEXO1_IMPORT_ASSET_PATH,
  mapAnexo1JsonToGeeRecords,
  type Anexo1ImportJsonPayload,
} from '../services/grupoElectrogenoImport';
import type { FincimexMovementRecord, FuelMovementRecord } from '../types/combustible';
import type {
  DistribucionesPeriodFilter,
  DistribucionesPersistedState,
} from '../types/distribuciones';
import type { AutolecturaRecord } from '../types/electricidad';
import type { GeneralesCatalogState } from '../types/generales';
import type {
  GeePeriodFilter,
  GrupoElectrogenoPersistedState,
} from '../types/grupoElectrogeno';

interface AppDataContextValue {
  catalogs: GeneralesCatalogState;
  setCatalogs: React.Dispatch<React.SetStateAction<GeneralesCatalogState>>;
  isDirtyGeneralesDemo: boolean;
  setIsDirtyGeneralesDemo: React.Dispatch<React.SetStateAction<boolean>>;
  restoreGeneralesDemo: () => void;

  fuelMovements: FuelMovementRecord[];
  setFuelMovements: React.Dispatch<React.SetStateAction<FuelMovementRecord[]>>;
  fincimexMovements: FincimexMovementRecord[];
  setFincimexMovements: React.Dispatch<React.SetStateAction<FincimexMovementRecord[]>>;
  isDirtyCombustibleDemo: boolean;
  setIsDirtyCombustibleDemo: React.Dispatch<React.SetStateAction<boolean>>;
  restoreCombustibleDemo: () => void;

  electricidadReadings: AutolecturaRecord[];
  setElectricidadReadings: React.Dispatch<React.SetStateAction<AutolecturaRecord[]>>;
  isDirtyElectricidadDemo: boolean;
  setIsDirtyElectricidadDemo: React.Dispatch<React.SetStateAction<boolean>>;
  restoreElectricidadDemo: () => void;

  grupoElectrogeno: GrupoElectrogenoPersistedState;
  setGrupoElectrogeno: React.Dispatch<React.SetStateAction<GrupoElectrogenoPersistedState>>;
  geeFilter: GeePeriodFilter;
  setGeeFilter: React.Dispatch<React.SetStateAction<GeePeriodFilter>>;

  distribuciones: DistribucionesPersistedState;
  setDistribuciones: React.Dispatch<React.SetStateAction<DistribucionesPersistedState>>;
  distribucionesFilter: DistribucionesPeriodFilter;
  setDistribucionesFilter: React.Dispatch<React.SetStateAction<DistribucionesPeriodFilter>>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [catalogs, setCatalogs] = useState<GeneralesCatalogState>(() =>
    createInitialGeneralesDemoData()
  );
  const [isDirtyGeneralesDemo, setIsDirtyGeneralesDemo] = useState(false);

  const [fuelMovements, setFuelMovements] = useState<FuelMovementRecord[]>(() =>
    createInitialFuelMovementsDemoData()
  );
  const [fincimexMovements, setFincimexMovements] = useState<FincimexMovementRecord[]>(() =>
    createInitialFincimexMovementsDemoData()
  );
  const [isDirtyCombustibleDemo, setIsDirtyCombustibleDemo] = useState(false);

  const [electricidadReadings, setElectricidadReadings] = useState<AutolecturaRecord[]>(() =>
    createInitialAutolecturasDemoData()
  );
  const [isDirtyElectricidadDemo, setIsDirtyElectricidadDemo] = useState(false);

  const [grupoElectrogeno, setGrupoElectrogeno] = useState<GrupoElectrogenoPersistedState>(() =>
    loadGrupoElectrogenoState()
  );
  const [geeFilter, setGeeFilter] = useState<GeePeriodFilter>(() => ({
    year: new Date().getFullYear(),
    month: 'all',
    dateFrom: '',
    dateTo: '',
  }));

  const [distribuciones, setDistribuciones] = useState<DistribucionesPersistedState>(() =>
    loadDistribucionesState()
  );
  const [distribucionesFilter, setDistribucionesFilter] = useState<DistribucionesPeriodFilter>(
    () => ({
      year: new Date().getFullYear(),
      month: 'all',
      fecha: new Date().toISOString().slice(0, 10),
    })
  );

  useEffect(() => {
    saveGrupoElectrogenoState(grupoElectrogeno);
  }, [grupoElectrogeno]);

  useEffect(() => {
    saveDistribucionesState(distribuciones);
  }, [distribuciones]);

  useEffect(() => {
    if (grupoElectrogeno.anexo1Seed2026Applied) return;
    let cancelled = false;

    fetch(ANEXO1_IMPORT_ASSET_PATH)
      .then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar el archivo de operaciones ANEXO 1.');
        return res.json() as Promise<Anexo1ImportJsonPayload>;
      })
      .then((payload) => {
        if (cancelled) return;
        setGrupoElectrogeno((prev) => {
          if (prev.anexo1Seed2026Applied) return prev;
          const targetGen =
            prev.generators.find((g) => g.idgee === payload.generator.idGee) ??
            prev.generators[0];
          if (!targetGen) return { ...prev, anexo1Seed2026Applied: true };

          const { operations: importedOps, operationTypes: importedTypes } =
            mapAnexo1JsonToGeeRecords(payload, targetGen);

          const existingOpIds = new Set(prev.operations.map((o) => o.id));
          const mergedOperations = [
            ...prev.operations,
            ...importedOps.filter((o) => !existingOpIds.has(o.id)),
          ];

          const existingCodes = new Set(prev.operationTypes.map((t) => t.codigo));
          const mergedOperationTypes = [
            ...prev.operationTypes,
            ...importedTypes.filter((t) => !existingCodes.has(t.codigo)),
          ];

          return {
            ...prev,
            anexo1Seed2026Applied: true,
            anexo1TimeSync2026Applied: true,
            operationTypes: mergedOperationTypes,
            operations: mergedOperations,
          };
        });
      })
      .catch(() => {
        // Si falla la carga del archivo local en entorno offline, no bloquear la aplicación
      });

    return () => {
      cancelled = true;
    };
  }, [grupoElectrogeno.anexo1Seed2026Applied]);

  const restoreGeneralesDemo = () => {
    setCatalogs(createInitialGeneralesDemoData());
    setIsDirtyGeneralesDemo(false);
  };

  const restoreCombustibleDemo = () => {
    setFuelMovements(createInitialFuelMovementsDemoData());
    setFincimexMovements(createInitialFincimexMovementsDemoData());
    setIsDirtyCombustibleDemo(false);
  };

  const restoreElectricidadDemo = () => {
    setElectricidadReadings(createInitialAutolecturasDemoData());
    setIsDirtyElectricidadDemo(false);
  };

  return (
    <AppDataContext.Provider
      value={{
        catalogs,
        setCatalogs,
        isDirtyGeneralesDemo,
        setIsDirtyGeneralesDemo,
        restoreGeneralesDemo,
        fuelMovements,
        setFuelMovements,
        fincimexMovements,
        setFincimexMovements,
        isDirtyCombustibleDemo,
        setIsDirtyCombustibleDemo,
        restoreCombustibleDemo,
        electricidadReadings,
        setElectricidadReadings,
        isDirtyElectricidadDemo,
        setIsDirtyElectricidadDemo,
        restoreElectricidadDemo,
        grupoElectrogeno,
        setGrupoElectrogeno,
        geeFilter,
        setGeeFilter,
        distribuciones,
        setDistribuciones,
        distribucionesFilter,
        setDistribucionesFilter,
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
