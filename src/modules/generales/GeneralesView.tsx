import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  Fuel,
  History,
  Landmark,
  RotateCcw,
  Truck,
  Users,
  Zap,
} from 'lucide-react';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { ModuleNotice } from '../../components/ui/ModuleNotice';
import { useAppData } from '../../context/AppDataContext';
import { GENERALES_DEMO_NOTICE } from '../../data/generalesDemoData';
import {
  createCombustibleSupabase,
  deleteActividadSupabase,
  deleteChoferSupabase,
  deleteCombustibleSupabase,
  deleteFincimexSupabase,
  deleteServicioElectricoSupabase,
  deleteTarjetaSupabase,
  deleteVehiculoSupabase,
  saveActividadSupabase,
  saveChoferSupabase,
  saveFincimexSupabase,
  saveServicioElectricoSupabase,
  saveTarjetaSupabase,
  saveVehiculoSupabase,
  updateCombustibleSupabase,
} from '../../services/generalesRepository';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import type { TableColumn } from '../../types/domain';
import type {
  ActividadEstado,
  ActividadRecord,
  AnyGeneralesRecord,
  ChoferRecord,
  CombustibleEstado,
  CombustibleRecord,
  CuentaFincimexEstado,
  CuentaFincimexRecord,
  GeneralesCatalogState,
  GeneralesSectionId,
  ServicioElectricoRecord,
  TarifaElectrica,
  TarjetaCombustibleRecord,
  TarjetaEstado,
  TipoConsumidorElectrico,
  VehiculoEstado,
  VehiculoRecord,
} from '../../types/generales';
import type { SubmoduleId } from '../../types/navigation';
import { CatalogDetailModal } from './components/CatalogDetailModal';
import { CatalogFormModal } from './components/CatalogFormModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { formatMoney as formatCurrency, formatNumber } from '../../utils/numberFormat';

const GENERALES_TABS: { id: GeneralesSectionId; label: string; description: string }[] = [
  {
    id: 'tarjetas',
    label: 'Tarjetas',
    description: 'Tarjetas magnéticas de combustible, vehículo vinculado, vencimiento y saldo inicial.',
  },
  {
    id: 'fincimex',
    label: 'FINCIMEX',
    description: 'Cuentas y subcuentas FINCIMEX por tipo de combustible, saldo y estado.',
  },
  {
    id: 'vehiculos',
    label: 'Vehículos',
    description: 'Parque automotor, área asignada, chofer habitual, tanque e índices de consumo.',
  },
  {
    id: 'choferes',
    label: 'Choferes',
    description: 'Personal conductor, carné de identidad, licencia de conducción y contacto.',
  },
  {
    id: 'servicios_electricos',
    label: 'Servicios eléctricos',
    description: 'Padrón de servicios eléctricos, municipio, ruta, folio, tarifa y metro activo.',
  },
  {
    id: 'combustible',
    label: 'Combustibles',
    description: 'Tipos de combustible, tarifas vigentes por litro e historial completo de precios.',
  },
  {
    id: 'actividades',
    label: 'Actividades',
    description: 'Catálogo maestro de actividades operativas reutilizables en Transporte.',
  },
];

interface GeneralesRow extends TableRowData {
  id: string;
  _rawIndex: number;
}

interface GeneralesViewProps {
  activeSubmodule: SubmoduleId | null;
  onSelectSubmodule: (subId: SubmoduleId) => void;
  onNotify: (title: string, message: string, variant: 'info' | 'warning' | 'error' | 'success') => void;
}

function previousDayIso(dateIso: string): string {
  const parsed = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  parsed.setDate(parsed.getDate() - 1);
  return parsed.toISOString().slice(0, 10);
}

function statusTextClass(status: string): string {
  switch (status) {
    case 'Activa':
    case 'Activo':
    case 'Vigente':
      return 'font-medium text-emerald-700';
    case 'Reserva':
    case 'En mantenimiento':
    case 'En proceso de traslado o baja':
      return 'font-medium text-amber-700';
    case 'Vencida':
    case 'Bloqueada':
    case 'Paralizado':
    case 'Suspendida':
      return 'font-medium text-red-700';
    default:
      return 'font-medium text-slate-600';
  }
}

export function GeneralesView({
  activeSubmodule,
  onSelectSubmodule,
  onNotify,
}: GeneralesViewProps) {
  const {
    catalogs,
    setCatalogs,
    generalesLoading,
    generalesError,
    reloadGeneralesFromSupabase,
    isDirtyGeneralesDemo: isDirtyDemo,
    setIsDirtyGeneralesDemo: setIsDirtyDemo,
    restoreGeneralesDemo,
  } = useAppData();

  // Filtros secundarios específicos por sección
  const [fuelFilterId, setFuelFilterId] = useState<string>('todos');
  const [areaFilter, setAreaFilter] = useState<string>('todos');
  const [consumerFilter, setConsumerFilter] = useState<string>('todos');

  // Modales CRUD y detalle
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    record: AnyGeneralesRecord | null;
  }>({ open: false, mode: 'create', record: null });

  const [detailRecord, setDetailRecord] = useState<AnyGeneralesRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnyGeneralesRecord | null>(null);

  const currentTab: GeneralesSectionId =
    activeSubmodule && GENERALES_TABS.some((t) => t.id === activeSubmodule)
      ? (activeSubmodule as GeneralesSectionId)
      : 'tarjetas';

  const currentMeta = GENERALES_TABS.find((t) => t.id === currentTab) ?? GENERALES_TABS[0];

  const resetSecondaryFilters = () => {
    setFuelFilterId('todos');
    setAreaFilter('todos');
    setConsumerFilter('todos');
  };

  const handleTabChange = (tabId: GeneralesSectionId) => {
    resetSecondaryFilters();
    onSelectSubmodule(tabId);
  };

  const handleRestoreDemo = () => {
    restoreGeneralesDemo();
    resetSecondaryFilters();
    onNotify(
      'Registros vaciados',
      'Se limpiaron los registros en memoria en los 7 catálogos.',
      'info'
    );
  };

  // Mapas rápidos para resolver relaciones por ID
  const fuelById = useMemo(
    () => new Map(catalogs.combustible.map((c) => [c.id, c])),
    [catalogs.combustible]
  );
  const vehicleById = useMemo(
    () => new Map(catalogs.vehiculos.map((v) => [v.id, v])),
    [catalogs.vehiculos]
  );
  const driverById = useMemo(
    () => new Map(catalogs.choferes.map((c) => [c.id, c])),
    [catalogs.choferes]
  );

  const uniqueVehicleAreas = useMemo(
    () => Array.from(new Set(catalogs.vehiculos.map((v) => v.area))).sort(),
    [catalogs.vehiculos]
  );

  // Configuración tabular + filas proyectadas de la sección activa
  const sectionConfig = useMemo(() => {
    if (currentTab === 'tarjetas') {
      const columns: TableColumn[] = [
        { key: 'numeroTarjeta', label: 'No. Tarjeta', mono: true, sortable: true },
        { key: 'combustibleNombre', label: 'Combustible', sortable: true },
        { key: 'vehiculoLabel', label: 'Vehículo asociado', sortable: true },
        { key: 'fechaVencimiento', label: 'Vencimiento', mono: true, sortable: true, sortType: 'date' },
        { key: 'estado', label: 'Estado', sortable: true },
        {
          key: 'saldoInicial',
          label: 'Saldo inicial ($)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        { key: 'observaciones', label: 'Observaciones' },
      ];

      const rows: GeneralesRow[] = catalogs.tarjetas
        .filter((t) => fuelFilterId === 'todos' || t.combustibleId === fuelFilterId)
        .map((t, idx) => {
          const fuel = fuelById.get(t.combustibleId);
          const vehicle = t.vehiculoId ? vehicleById.get(t.vehiculoId) : undefined;
          return {
            id: t.id,
            _rawIndex: idx,
            numeroTarjeta: t.numeroTarjeta,
            combustibleNombre: fuel?.nombre ?? 'Combustible no encontrado',
            vehiculoLabel: vehicle ? `${vehicle.matricula} · ${vehicle.marca}` : 'Sin asignar',
            fechaVencimiento: t.fechaVencimiento,
            estado: t.estado,
            saldoInicial: t.saldoInicial,
            observaciones: t.observaciones || '—',
          };
        });

      return {
        entityLabel: 'Tarjeta',
        primaryActionLabel: 'Nueva Tarjeta',
        searchPlaceholder: 'Buscar por número, vehículo, combustible u observación...',
        filterLabel: 'Estado',
        filterKey: 'estado',
        filterOptions: ['Activa', 'Reserva', 'Inactiva', 'Vencida', 'Bloqueada'],
        columns,
        rows,
      };
    }

    if (currentTab === 'fincimex') {
      const columns: TableColumn[] = [
        { key: 'identificacionCuenta', label: 'Cuenta FINCIMEX', mono: true, sortable: true },
        { key: 'combustibleNombre', label: 'Combustible', sortable: true },
        { key: 'informacionCuenta', label: 'Información de la cuenta', sortable: true },
        {
          key: 'saldoCorrespondiente',
          label: 'Saldo ($)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        { key: 'estado', label: 'Estado', sortable: true },
        { key: 'observaciones', label: 'Observaciones' },
      ];

      const rows: GeneralesRow[] = catalogs.fincimex
        .filter((f) => fuelFilterId === 'todos' || f.combustibleId === fuelFilterId)
        .map((f, idx) => ({
          id: f.id,
          _rawIndex: idx,
          identificacionCuenta: f.identificacionCuenta,
          combustibleNombre: fuelById.get(f.combustibleId)?.nombre ?? 'No definido',
          informacionCuenta: f.informacionCuenta,
          saldoCorrespondiente: f.saldoCorrespondiente,
          estado: f.estado,
          observaciones: f.observaciones || '—',
        }));

      return {
        entityLabel: 'Cuenta FINCIMEX',
        primaryActionLabel: 'Nueva Cuenta',
        searchPlaceholder: 'Buscar por identificación, información o combustible...',
        filterLabel: 'Estado',
        filterKey: 'estado',
        filterOptions: ['Activa', 'Inactiva', 'Suspendida'],
        columns,
        rows,
      };
    }

    if (currentTab === 'vehiculos') {
      const columns: TableColumn[] = [
        { key: 'matricula', label: 'Matrícula', mono: true, sortable: true },
        { key: 'marcaModelo', label: 'Marca / Modelo', sortable: true },
        { key: 'tipoVehiculo', label: 'Tipo', sortable: true },
        { key: 'area', label: 'Área', sortable: true },
        { key: 'choferNombre', label: 'Chofer asociado', sortable: true },
        {
          key: 'capacidadTanque',
          label: 'Tanque (L)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        {
          key: 'indiceConsumoKm',
          label: 'Índices (km/L · L/h)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        { key: 'estado', label: 'Estado', sortable: true },
      ];

      const rows: GeneralesRow[] = catalogs.vehiculos
        .filter((v) => areaFilter === 'todos' || v.area === areaFilter)
        .map((v, idx) => {
          const driver = v.choferId ? driverById.get(v.choferId) : undefined;
          return {
            id: v.id,
            _rawIndex: idx,
            matricula: v.matricula,
            marcaModelo: `${v.marca} ${v.modelo}`,
            tipoVehiculo: v.tipoVehiculo,
            area: v.area,
            choferNombre: driver?.nombreApellidos ?? 'Sin asignar',
            capacidadTanque: v.capacidadTanque,
            indiceConsumoKm: v.indiceConsumoKm,
            indiceConsumoHoras: v.indiceConsumoHoras,
            estado: v.estado,
          };
        });

      return {
        entityLabel: 'Vehículo',
        primaryActionLabel: 'Nuevo Vehículo',
        searchPlaceholder: 'Buscar por matrícula, marca, modelo, área o chofer...',
        filterLabel: 'Estado',
        filterKey: 'estado',
        filterOptions: [
          'Activo',
          'En mantenimiento',
          'Paralizado',
          'En proceso de traslado o baja',
        ],
        columns,
        rows,
      };
    }

    if (currentTab === 'choferes') {
      const columns: TableColumn[] = [
        { key: 'nombreApellidos', label: 'Nombre y apellidos', sortable: true },
        { key: 'carneIdentidad', label: 'Carné identidad', mono: true, sortable: true },
        { key: 'numeroLicencia', label: 'Licencia', mono: true, sortable: true },
        { key: 'telefono', label: 'Teléfono', mono: true },
        { key: 'asignacionLabel', label: 'Vehículo asignado', sortable: true },
        { key: 'observaciones', label: 'Observaciones' },
      ];

      const rows: GeneralesRow[] = catalogs.choferes.map((c, idx) => {
        const assigned = catalogs.vehiculos.filter((v) => v.choferId === c.id);
        return {
          id: c.id,
          _rawIndex: idx,
          nombreApellidos: c.nombreApellidos,
          carneIdentidad: c.carneIdentidad,
          numeroLicencia: c.numeroLicencia,
          telefono: c.telefono,
          asignacionEstado: assigned.length > 0 ? 'Asignado' : 'Disponible',
          asignacionLabel:
            assigned.length > 0
              ? assigned.map((v) => v.matricula).join(', ')
              : 'Disponible',
          observaciones: c.observaciones || '—',
        };
      });

      return {
        entityLabel: 'Chofer',
        primaryActionLabel: 'Nuevo Chofer',
        searchPlaceholder: 'Buscar por nombre, carné, licencia o teléfono...',
        filterLabel: 'Asignación',
        filterKey: 'asignacionEstado',
        filterOptions: ['Asignado', 'Disponible'],
        columns,
        rows,
      };
    }

    if (currentTab === 'servicios_electricos') {
      const columns: TableColumn[] = [
        { key: 'municipio', label: 'Municipio', sortable: true },
        { key: 'ruta', label: 'Ruta', mono: true, sortable: true },
        { key: 'folio', label: 'Folio', mono: true, sortable: true },
        { key: 'tipoConsumidor', label: 'Consumidor', sortable: true },
        { key: 'nombreServicio', label: 'Nombre del servicio', sortable: true },
        { key: 'tarifa', label: 'Tarifa', mono: true, sortable: true },
        {
          key: 'demandaContratada',
          label: 'Demanda (kW)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        { key: 'numeroMetroActivo', label: 'No. Metro Activo', mono: true, sortable: true },
      ];

      const rows: GeneralesRow[] = catalogs.servicios_electricos
        .filter((s) => consumerFilter === 'todos' || s.tipoConsumidor === consumerFilter)
        .map((s, idx) => ({
          id: s.id,
          _rawIndex: idx,
          municipio: s.municipio,
          ruta: s.ruta,
          folio: s.folio,
          tipoConsumidor: s.tipoConsumidor,
          nombreServicio: s.nombreServicio,
          tarifa: s.tarifa,
          demandaContratada: s.demandaContratada,
          numeroMetroActivo: s.numeroMetroActivo,
        }));

      return {
        entityLabel: 'Servicio Eléctrico',
        primaryActionLabel: 'Nuevo Servicio',
        searchPlaceholder: 'Buscar por nombre, municipio, folio o número de metro...',
        filterLabel: 'Tarifa',
        filterKey: 'tarifa',
        filterOptions: ['M1A', 'M1C', 'B1', 'B2'],
        columns,
        rows,
      };
    }

    if (currentTab === 'combustible') {
      const columns: TableColumn[] = [
        { key: 'nombre', label: 'Nombre del combustible', sortable: true },
        {
          key: 'precioPorLitro',
          label: 'Precio / L ($)',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        {
          key: 'fechaVigencia',
          label: 'Vigencia desde',
          mono: true,
          sortable: true,
          sortType: 'date',
        },
        { key: 'estado', label: 'Estado', sortable: true },
        {
          key: 'historialCount',
          label: 'Historial de precios',
          align: 'center',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
        { key: 'observaciones', label: 'Observaciones' },
      ];

      const rows: GeneralesRow[] = catalogs.combustible.map((c, idx) => ({
        id: c.id,
        _rawIndex: idx,
        nombre: c.nombre,
        precioPorLitro: c.precioPorLitro,
        fechaVigencia: c.fechaVigencia,
        estado: c.estado,
        historialCount: c.historialPrecios.length,
        observaciones: c.observaciones || '—',
      }));

      return {
        entityLabel: 'Combustible',
        primaryActionLabel: 'Nuevo Combustible',
        searchPlaceholder: 'Buscar por nombre u observaciones...',
        filterLabel: 'Estado',
        filterKey: 'estado',
        filterOptions: ['Vigente', 'Inactivo'],
        columns,
        rows,
      };
    }

    // Actividades
    const columns: TableColumn[] = [
      { key: 'codigo', label: 'Código', mono: true, sortable: true },
      { key: 'nombre', label: 'Nombre de la actividad', sortable: true },
      { key: 'descripcion', label: 'Descripción' },
      { key: 'estado', label: 'Estado', sortable: true },
    ];

    const rows: GeneralesRow[] = catalogs.actividades.map((a, idx) => ({
      id: a.id,
      _rawIndex: idx,
      codigo: a.codigo,
      nombre: a.nombre,
      descripcion: a.descripcion || '—',
      estado: a.estado,
    }));

    return {
      entityLabel: 'Actividad',
      primaryActionLabel: 'Nueva Actividad',
      searchPlaceholder: 'Buscar por código, nombre o descripción...',
      filterLabel: 'Estado',
      filterKey: 'estado',
      filterOptions: ['Activa', 'Inactiva'],
      columns,
      rows,
    };
  }, [
    currentTab,
    catalogs,
    fuelFilterId,
    areaFilter,
    consumerFilter,
    fuelById,
    vehicleById,
    driverById,
  ]);

  const findRecordByRow = (row: GeneralesRow): AnyGeneralesRecord | null => {
    const list = catalogs[currentTab] as AnyGeneralesRecord[];
    return list.find((item) => item.id === row.id) ?? null;
  };

  // Guardado de formularios (Crear / Editar) con persistencia en Supabase y preservación de historial
  const handleFormSubmit = async (payload: Record<string, unknown>) => {
    const isCreate = formState.mode === 'create';
    const editingId = formState.record?.id;

    if (isSupabaseConfigured) {
      try {
        if (currentTab === 'tarjetas') {
          const saved = await saveTarjetaSupabase(
            {
              id: isCreate ? undefined : editingId,
              numeroTarjeta: payload.numeroTarjeta as string,
              combustibleId: payload.combustibleId as string,
              vehiculoId: (payload.vehiculoId as string | null) ?? null,
              estado: payload.estado as TarjetaEstado,
              fechaVencimiento: payload.fechaVencimiento as string,
              saldoInicial: payload.saldoInicial as number,
              observaciones: payload.observaciones as string,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            tarjetas: isCreate
              ? [saved, ...prev.tarjetas]
              : prev.tarjetas.map((t) => (t.id === saved.id ? saved : t)),
          }));
        } else if (currentTab === 'fincimex') {
          const saved = await saveFincimexSupabase(
            {
              id: isCreate ? undefined : editingId,
              identificacionCuenta: payload.identificacionCuenta as string,
              combustibleId: payload.combustibleId as string,
              informacionCuenta: payload.informacionCuenta as string,
              saldoCorrespondiente: payload.saldoCorrespondiente as number,
              estado: payload.estado as CuentaFincimexEstado,
              observaciones: payload.observaciones as string,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            fincimex: isCreate
              ? [saved, ...prev.fincimex]
              : prev.fincimex.map((f) => (f.id === saved.id ? saved : f)),
          }));
        } else if (currentTab === 'vehiculos') {
          const saved = await saveVehiculoSupabase(
            {
              id: isCreate ? undefined : editingId,
              matricula: payload.matricula as string,
              marca: payload.marca as string,
              modelo: payload.modelo as string,
              tipoVehiculo: payload.tipoVehiculo as string,
              area: payload.area as string,
              choferId: (payload.choferId as string | null) ?? null,
              capacidadTanque: payload.capacidadTanque as number,
              indiceConsumoKm: payload.indiceConsumoKm as number,
              indiceConsumoHoras: payload.indiceConsumoHoras as number,
              estado: payload.estado as VehiculoEstado,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            vehiculos: isCreate
              ? [saved, ...prev.vehiculos]
              : prev.vehiculos.map((v) => (v.id === saved.id ? saved : v)),
          }));
        } else if (currentTab === 'choferes') {
          const saved = await saveChoferSupabase(
            {
              id: isCreate ? undefined : editingId,
              nombreApellidos: payload.nombreApellidos as string,
              carneIdentidad: payload.carneIdentidad as string,
              numeroLicencia: payload.numeroLicencia as string,
              telefono: payload.telefono as string,
              observaciones: payload.observaciones as string,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            choferes: isCreate
              ? [saved, ...prev.choferes]
              : prev.choferes.map((c) => (c.id === saved.id ? saved : c)),
          }));
        } else if (currentTab === 'servicios_electricos') {
          const saved = await saveServicioElectricoSupabase(
            {
              id: isCreate ? undefined : editingId,
              municipio: payload.municipio as string,
              ruta: payload.ruta as string,
              folio: payload.folio as string,
              tipoConsumidor: payload.tipoConsumidor as TipoConsumidorElectrico,
              nombreServicio: payload.nombreServicio as string,
              tarifa: payload.tarifa as TarifaElectrica,
              demandaContratada: payload.demandaContratada as number,
              numeroMetroActivo: payload.numeroMetroActivo as string,
              observaciones: payload.observaciones as string,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            servicios_electricos: isCreate
              ? [saved, ...prev.servicios_electricos]
              : prev.servicios_electricos.map((s) => (s.id === saved.id ? saved : s)),
          }));
        } else if (currentTab === 'combustible') {
          const newPrice = payload.precioPorLitro as number;
          const newDate = payload.fechaVigencia as string;
          const obs = payload.observaciones as string;

          if (isCreate) {
            const saved = await createCombustibleSupabase({
              nombre: payload.nombre as string,
              precioPorLitro: newPrice,
              fechaVigencia: newDate,
              estado: payload.estado as CombustibleEstado,
              observaciones: obs,
            });
            setCatalogs((prev) => ({ ...prev, combustible: [saved, ...prev.combustible] }));
          } else {
            const existing = catalogs.combustible.find((c) => c.id === editingId);
            if (!existing) throw new Error('No se encontró el combustible a actualizar.');
            const closedDate =
              newDate > existing.fechaVigencia ? previousDayIso(newDate) : newDate;
            const saved = await updateCombustibleSupabase(
              existing,
              {
                nombre: payload.nombre as string,
                precioPorLitro: newPrice,
                fechaVigencia: newDate,
                estado: payload.estado as CombustibleEstado,
                observaciones: obs,
              },
              closedDate
            );
            setCatalogs((prev) => ({
              ...prev,
              combustible: prev.combustible.map((c) => (c.id === saved.id ? saved : c)),
            }));
          }
        } else {
          const saved = await saveActividadSupabase(
            {
              id: isCreate ? undefined : editingId,
              codigo: payload.codigo as string,
              nombre: payload.nombre as string,
              descripcion: payload.descripcion as string,
              estado: payload.estado as ActividadEstado,
            },
            isCreate
          );
          setCatalogs((prev) => ({
            ...prev,
            actividades: isCreate
              ? [saved, ...prev.actividades]
              : prev.actividades.map((a) => (a.id === saved.id ? saved : a)),
          }));
        }

        setFormState({ open: false, mode: 'create', record: null });
        onNotify(
          isCreate ? `${sectionConfig.entityLabel} registrado` : `${sectionConfig.entityLabel} actualizado`,
          'Los cambios se guardaron en Supabase y las relaciones están sincronizadas.',
          'success'
        );
      } catch (err) {
        onNotify(
          'Error al guardar en Supabase',
          err instanceof Error ? err.message : 'No se pudo persistir el registro.',
          'error'
        );
      }
      return;
    }

    setCatalogs((prev) => {
      if (currentTab === 'tarjetas') {
        const record: TarjetaCombustibleRecord = {
          id: isCreate ? `tar-${Date.now()}` : (editingId as string),
          numeroTarjeta: payload.numeroTarjeta as string,
          combustibleId: payload.combustibleId as string,
          vehiculoId: (payload.vehiculoId as string | null) ?? null,
          estado: payload.estado as TarjetaEstado,
          fechaVencimiento: payload.fechaVencimiento as string,
          saldoInicial: payload.saldoInicial as number,
          observaciones: payload.observaciones as string,
        };
        return {
          ...prev,
          tarjetas: isCreate
            ? [record, ...prev.tarjetas]
            : prev.tarjetas.map((t) => (t.id === editingId ? record : t)),
        };
      }

      if (currentTab === 'fincimex') {
        const record: CuentaFincimexRecord = {
          id: isCreate ? `fin-${Date.now()}` : (editingId as string),
          identificacionCuenta: payload.identificacionCuenta as string,
          combustibleId: payload.combustibleId as string,
          informacionCuenta: payload.informacionCuenta as string,
          saldoCorrespondiente: payload.saldoCorrespondiente as number,
          estado: payload.estado as CuentaFincimexEstado,
          observaciones: payload.observaciones as string,
        };
        return {
          ...prev,
          fincimex: isCreate
            ? [record, ...prev.fincimex]
            : prev.fincimex.map((f) => (f.id === editingId ? record : f)),
        };
      }

      if (currentTab === 'vehiculos') {
        const record: VehiculoRecord = {
          id: isCreate ? `veh-${Date.now()}` : (editingId as string),
          matricula: payload.matricula as string,
          marca: payload.marca as string,
          modelo: payload.modelo as string,
          tipoVehiculo: payload.tipoVehiculo as string,
          area: payload.area as string,
          choferId: (payload.choferId as string | null) ?? null,
          capacidadTanque: payload.capacidadTanque as number,
          indiceConsumoKm: payload.indiceConsumoKm as number,
          indiceConsumoHoras: payload.indiceConsumoHoras as number,
          estado: payload.estado as VehiculoEstado,
        };
        return {
          ...prev,
          vehiculos: isCreate
            ? [record, ...prev.vehiculos]
            : prev.vehiculos.map((v) => (v.id === editingId ? record : v)),
        };
      }

      if (currentTab === 'choferes') {
        const record: ChoferRecord = {
          id: isCreate ? `chof-${Date.now()}` : (editingId as string),
          nombreApellidos: payload.nombreApellidos as string,
          carneIdentidad: payload.carneIdentidad as string,
          numeroLicencia: payload.numeroLicencia as string,
          telefono: payload.telefono as string,
          observaciones: payload.observaciones as string,
        };
        return {
          ...prev,
          choferes: isCreate
            ? [record, ...prev.choferes]
            : prev.choferes.map((c) => (c.id === editingId ? record : c)),
        };
      }

      if (currentTab === 'servicios_electricos') {
        const record: ServicioElectricoRecord = {
          id: isCreate ? `elec-${Date.now()}` : (editingId as string),
          municipio: payload.municipio as string,
          ruta: payload.ruta as string,
          folio: payload.folio as string,
          tipoConsumidor: payload.tipoConsumidor as TipoConsumidorElectrico,
          nombreServicio: payload.nombreServicio as string,
          tarifa: payload.tarifa as TarifaElectrica,
          demandaContratada: payload.demandaContratada as number,
          numeroMetroActivo: payload.numeroMetroActivo as string,
          observaciones: payload.observaciones as string,
        };
        return {
          ...prev,
          servicios_electricos: isCreate
            ? [record, ...prev.servicios_electricos]
            : prev.servicios_electricos.map((s) => (s.id === editingId ? record : s)),
        };
      }

      if (currentTab === 'combustible') {
        const newPrice = payload.precioPorLitro as number;
        const newDate = payload.fechaVigencia as string;
        const obs = payload.observaciones as string;
        const todayIso = new Date().toISOString().slice(0, 10);

        if (isCreate) {
          const record: CombustibleRecord = {
            id: `comb-${Date.now()}`,
            nombre: payload.nombre as string,
            precioPorLitro: newPrice,
            fechaVigencia: newDate,
            estado: payload.estado as CombustibleEstado,
            observaciones: obs,
            historialPrecios: [
              {
                id: `hist-${Date.now()}`,
                precio: newPrice,
                fechaDesde: newDate,
                fechaHasta: null,
                observaciones: obs || 'Precio inicial registrado',
                registradoEn: todayIso,
              },
            ],
          };
          return { ...prev, combustible: [record, ...prev.combustible] };
        }

        return {
          ...prev,
          combustible: prev.combustible.map((c) => {
            if (c.id !== editingId) return c;

            const priceChanged = Number(newPrice.toFixed(2)) !== Number(c.precioPorLitro.toFixed(2));
            let updatedHistory = c.historialPrecios;

            if (priceChanged) {
              const closedDate = newDate > c.fechaVigencia ? previousDayIso(newDate) : newDate;
              updatedHistory = [
                ...c.historialPrecios.map((h) =>
                  h.fechaHasta === null ? { ...h, fechaHasta: closedDate } : h
                ),
                {
                  id: `hist-${Date.now()}`,
                  precio: newPrice,
                  fechaDesde: newDate,
                  fechaHasta: null,
                  observaciones: obs || 'Actualización de tarifa',
                  registradoEn: todayIso,
                },
              ];
            }

            return {
              ...c,
              nombre: payload.nombre as string,
              precioPorLitro: newPrice,
              fechaVigencia: newDate,
              estado: payload.estado as CombustibleEstado,
              observaciones: obs,
              historialPrecios: updatedHistory,
            };
          }),
        };
      }

      // Actividades
      const record: ActividadRecord = {
        id: isCreate ? `act-${Date.now()}` : (editingId as string),
        codigo: payload.codigo as string,
        nombre: payload.nombre as string,
        descripcion: payload.descripcion as string,
        estado: payload.estado as ActividadEstado,
      };
      return {
        ...prev,
        actividades: isCreate
          ? [record, ...prev.actividades]
          : prev.actividades.map((a) => (a.id === editingId ? record : a)),
      };
    });

    setIsDirtyDemo(true);
    setFormState({ open: false, mode: 'create', record: null });
    onNotify(
      isCreate ? `${sectionConfig.entityLabel} registrado` : `${sectionConfig.entityLabel} actualizado`,
      'Los cambios se guardaron en memoria y las relaciones están sincronizadas.',
      'success'
    );
  };

  // Análisis de dependencias antes de eliminar
  const deleteAnalysis = useMemo(() => {
    if (!deleteTarget) {
      return { recordLabel: '', blockingReason: null as string | null, cascadeWarning: null as string | null };
    }

    if (currentTab === 'tarjetas') {
      const r = deleteTarget as TarjetaCombustibleRecord;
      return {
        recordLabel: `Tarjeta ${r.numeroTarjeta}`,
        blockingReason: null,
        cascadeWarning: null,
      };
    }

    if (currentTab === 'fincimex') {
      const r = deleteTarget as CuentaFincimexRecord;
      return {
        recordLabel: `${r.identificacionCuenta} · ${r.informacionCuenta}`,
        blockingReason: null,
        cascadeWarning: null,
      };
    }

    if (currentTab === 'vehiculos') {
      const r = deleteTarget as VehiculoRecord;
      const linkedCards = catalogs.tarjetas.filter((t) => t.vehiculoId === r.id);
      return {
        recordLabel: `${r.matricula} · ${r.marca} ${r.modelo}`,
        blockingReason: null,
        cascadeWarning:
          linkedCards.length > 0
            ? `Este vehículo está vinculado a ${linkedCards.length} tarjeta(s) de combustible (${linkedCards
                .map((t) => t.numeroTarjeta)
                .join(', ')}). Si confirmas, esas tarjetas quedarán sin vehículo asociado.`
            : null,
      };
    }

    if (currentTab === 'choferes') {
      const r = deleteTarget as ChoferRecord;
      const linkedVehicles = catalogs.vehiculos.filter((v) => v.choferId === r.id);
      return {
        recordLabel: `${r.nombreApellidos} (CI ${r.carneIdentidad})`,
        blockingReason: null,
        cascadeWarning:
          linkedVehicles.length > 0
            ? `Este chofer está asignado a ${linkedVehicles.length} vehículo(s) (${linkedVehicles
                .map((v) => v.matricula)
                .join(', ')}). Si confirmas, quedarán sin chofer asignado.`
            : null,
      };
    }

    if (currentTab === 'servicios_electricos') {
      const r = deleteTarget as ServicioElectricoRecord;
      return {
        recordLabel: `${r.nombreServicio} · Folio ${r.folio}`,
        blockingReason: null,
        cascadeWarning: null,
      };
    }

    if (currentTab === 'combustible') {
      const r = deleteTarget as CombustibleRecord;
      const cardsCount = catalogs.tarjetas.filter((t) => t.combustibleId === r.id).length;
      const accountsCount = catalogs.fincimex.filter((f) => f.combustibleId === r.id).length;
      const totalDeps = cardsCount + accountsCount;
      return {
        recordLabel: r.nombre,
        blockingReason:
          totalDeps > 0
            ? `Este combustible está referenciado por ${cardsCount} tarjeta(s) y ${accountsCount} cuenta(s) FINCIMEX. Reasigna o elimina esas dependencias antes de eliminarlo.`
            : null,
        cascadeWarning: null,
      };
    }

    const r = deleteTarget as ActividadRecord;
    return {
      recordLabel: `${r.codigo} · ${r.nombre}`,
      blockingReason: null,
      cascadeWarning: null,
    };
  }, [deleteTarget, currentTab, catalogs.tarjetas, catalogs.vehiculos, catalogs.fincimex]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteAnalysis.blockingReason) return;
    const idToDelete = deleteTarget.id;

    if (isSupabaseConfigured) {
      try {
        if (currentTab === 'tarjetas') await deleteTarjetaSupabase(idToDelete);
        else if (currentTab === 'fincimex') await deleteFincimexSupabase(idToDelete);
        else if (currentTab === 'vehiculos') await deleteVehiculoSupabase(idToDelete);
        else if (currentTab === 'choferes') await deleteChoferSupabase(idToDelete);
        else if (currentTab === 'servicios_electricos') await deleteServicioElectricoSupabase(idToDelete);
        else if (currentTab === 'combustible') await deleteCombustibleSupabase(idToDelete);
        else await deleteActividadSupabase(idToDelete);

        setCatalogs((prev) => {
          if (currentTab === 'tarjetas') {
            return { ...prev, tarjetas: prev.tarjetas.filter((t) => t.id !== idToDelete) };
          }
          if (currentTab === 'fincimex') {
            return { ...prev, fincimex: prev.fincimex.filter((f) => f.id !== idToDelete) };
          }
          if (currentTab === 'vehiculos') {
            return {
              ...prev,
              vehiculos: prev.vehiculos.filter((v) => v.id !== idToDelete),
              tarjetas: prev.tarjetas.map((t) =>
                t.vehiculoId === idToDelete ? { ...t, vehiculoId: null } : t
              ),
            };
          }
          if (currentTab === 'choferes') {
            return {
              ...prev,
              choferes: prev.choferes.filter((c) => c.id !== idToDelete),
              vehiculos: prev.vehiculos.map((v) =>
                v.choferId === idToDelete ? { ...v, choferId: null } : v
              ),
            };
          }
          if (currentTab === 'servicios_electricos') {
            return {
              ...prev,
              servicios_electricos: prev.servicios_electricos.filter((s) => s.id !== idToDelete),
            };
          }
          if (currentTab === 'combustible') {
            return {
              ...prev,
              combustible: prev.combustible.filter((c) => c.id !== idToDelete),
            };
          }
          return {
            ...prev,
            actividades: prev.actividades.filter((a) => a.id !== idToDelete),
          };
        });

        setDeleteTarget(null);
        onNotify(
          'Registro eliminado',
          `Se eliminó ${deleteAnalysis.recordLabel} de Supabase.`,
          'info'
        );
      } catch (err) {
        onNotify(
          'No se pudo eliminar',
          err instanceof Error ? err.message : 'Error al eliminar el registro en Supabase.',
          'error'
        );
      }
      return;
    }

    setCatalogs((prev) => {
      if (currentTab === 'tarjetas') {
        return { ...prev, tarjetas: prev.tarjetas.filter((t) => t.id !== idToDelete) };
      }
      if (currentTab === 'fincimex') {
        return { ...prev, fincimex: prev.fincimex.filter((f) => f.id !== idToDelete) };
      }
      if (currentTab === 'vehiculos') {
        return {
          ...prev,
          vehiculos: prev.vehiculos.filter((v) => v.id !== idToDelete),
          tarjetas: prev.tarjetas.map((t) =>
            t.vehiculoId === idToDelete ? { ...t, vehiculoId: null } : t
          ),
        };
      }
      if (currentTab === 'choferes') {
        return {
          ...prev,
          choferes: prev.choferes.filter((c) => c.id !== idToDelete),
          vehiculos: prev.vehiculos.map((v) =>
            v.choferId === idToDelete ? { ...v, choferId: null } : v
          ),
        };
      }
      if (currentTab === 'servicios_electricos') {
        return {
          ...prev,
          servicios_electricos: prev.servicios_electricos.filter((s) => s.id !== idToDelete),
        };
      }
      if (currentTab === 'combustible') {
        return {
          ...prev,
          combustible: prev.combustible.filter((c) => c.id !== idToDelete),
        };
      }
      return {
        ...prev,
        actividades: prev.actividades.filter((a) => a.id !== idToDelete),
      };
    });

    setIsDirtyDemo(true);
    setDeleteTarget(null);
    onNotify(
      'Registro eliminado',
      `Se eliminó ${deleteAnalysis.recordLabel} del catálogo en memoria.`,
      'info'
    );
  };

  // Exportación real CSV de los registros visibles del catálogo actual
  const handleExportCsv = () => {
    if (sectionConfig.rows.length === 0) {
      onNotify('Sin datos para exportar', 'No hay registros en la vista actual.', 'warning');
      return;
    }

    const headers = sectionConfig.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const lines = sectionConfig.rows.map((row) =>
      sectionConfig.columns
        .map((c) => `"${String(row[c.key] ?? '').replace(/"/g, '""')}"`)
        .join(',')
    );
    const csvContent = `\uFEFF${[headers, ...lines].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eaaam_generales_${currentTab}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onNotify(
      'Archivo CSV generado',
      `Se exportaron ${sectionConfig.rows.length} registros de ${currentMeta.label}.`,
      'success'
    );
  };

  // Tarjetas de resumen por sección
  const renderSectionKpis = () => {
    if (currentTab === 'tarjetas') {
      const total = catalogs.tarjetas.length;
      const activas = catalogs.tarjetas.filter((t) => t.estado === 'Activa').length;
      const reservaOVencidas = catalogs.tarjetas.filter((t) => t.estado !== 'Activa').length;
      const saldoTotal = catalogs.tarjetas.reduce((acc, t) => acc + t.saldoInicial, 0);

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Total de tarjetas" value={String(total)} meta="Catálogo maestro activo" icon={CreditCard} />
          <KpiCard title="Tarjetas activas" value={String(activas)} meta="Operativas en flota" icon={CheckCircle2} />
          <KpiCard title="Reserva / Otras" value={String(reservaOVencidas)} meta="Inactivas, vencidas o reserva" icon={History} />
          <KpiCard title="Saldo inicial acumulado" value={formatCurrency(saldoTotal)} meta="Suma de apertura registrada" icon={Landmark} />
        </div>
      );
    }

    if (currentTab === 'fincimex') {
      const total = catalogs.fincimex.length;
      const activas = catalogs.fincimex.filter((f) => f.estado === 'Activa').length;
      const saldoTotal = catalogs.fincimex.reduce((acc, f) => acc + f.saldoCorrespondiente, 0);
      const combustiblesCubiertos = new Set(catalogs.fincimex.map((f) => f.combustibleId)).size;

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Cuentas FINCIMEX" value={String(total)} meta="Cuentas maestras" icon={Landmark} />
          <KpiCard title="Cuentas activas" value={String(activas)} meta="Disponibles para conciliación" icon={CheckCircle2} />
          <KpiCard title="Saldo acumulado" value={formatCurrency(saldoTotal)} meta="Suma entre cuentas" icon={CreditCard} />
          <KpiCard title="Combustibles cubiertos" value={String(combustiblesCubiertos)} meta="Portadores con cuenta asociada" icon={Fuel} />
        </div>
      );
    }

    if (currentTab === 'vehiculos') {
      const total = catalogs.vehiculos.length;
      const activos = catalogs.vehiculos.filter((v) => v.estado === 'Activo').length;
      const inmovilizados = catalogs.vehiculos.filter((v) => v.estado !== 'Activo').length;
      const conChofer = catalogs.vehiculos.filter((v) => v.choferId !== null).length;

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Parque automotor" value={String(total)} meta="Vehículos registrados" icon={Truck} />
          <KpiCard title="Vehículos activos" value={String(activos)} meta="Aptos para servicio" icon={CheckCircle2} />
          <KpiCard title="Mantenimiento / Baja" value={String(inmovilizados)} meta="Paralizados o en revisión" icon={History} />
          <KpiCard title="Con chofer asignado" value={String(conChofer)} meta="Vínculo vehículo-chofer" icon={Users} />
        </div>
      );
    }

    if (currentTab === 'choferes') {
      const total = catalogs.choferes.length;
      const assignedIds = new Set(
        catalogs.vehiculos.map((v) => v.choferId).filter((id): id is string => Boolean(id))
      );
      const asignados = catalogs.choferes.filter((c) => assignedIds.has(c.id)).length;
      const disponibles = total - asignados;

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <KpiCard title="Total de choferes" value={String(total)} meta="Plantilla registrada" icon={Users} />
          <KpiCard title="Asignados a vehículo" value={String(asignados)} meta="Con unidad habitual" icon={Truck} />
          <KpiCard title="Disponibles" value={String(disponibles)} meta="Sin vehículo fijo asignado" icon={CheckCircle2} />
        </div>
      );
    }

    if (currentTab === 'servicios_electricos') {
      const total = catalogs.servicios_electricos.length;
      const mayores = catalogs.servicios_electricos.filter((s) => s.tipoConsumidor === 'MAYOR').length;
      const menores = catalogs.servicios_electricos.filter((s) => s.tipoConsumidor === 'MENOR').length;
      const demandaTotal = catalogs.servicios_electricos.reduce(
        (acc, s) => acc + s.demandaContratada,
        0
      );

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Servicios registrados" value={String(total)} meta="Puntos de suministro" icon={Zap} />
          <KpiCard title="Consumidores MAYOR" value={String(mayores)} meta="Alta demanda contratada" icon={Activity} />
          <KpiCard title="Consumidores MENOR" value={String(menores)} meta="Servicios menores" icon={CheckCircle2} />
          <KpiCard title="Demanda contratada total" value={`${formatNumber(demandaTotal)} kW`} meta="Capacidad acumulada" icon={Landmark} />
        </div>
      );
    }

    if (currentTab === 'combustible') {
      const total = catalogs.combustible.length;
      const vigentes = catalogs.combustible.filter((c) => c.estado === 'Vigente').length;
      const totalHistorial = catalogs.combustible.reduce(
        (acc, c) => acc + c.historialPrecios.length,
        0
      );

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <KpiCard title="Tipos de combustible" value={String(total)} meta="Portadores configurados" icon={Fuel} />
          <KpiCard title="Tarifas vigentes" value={String(vigentes)} meta="Activos para tarjetas y cuentas" icon={CheckCircle2} />
          <KpiCard title="Registros de historial" value={String(totalHistorial)} meta="Precios históricos conservados" icon={History} />
        </div>
      );
    }

    // Actividades
    const total = catalogs.actividades.length;
    const activas = catalogs.actividades.filter((a) => a.estado === 'Activa').length;
    const inactivas = total - activas;

    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Total de actividades" value={String(total)} meta="Catálogo operativo" icon={Activity} />
        <KpiCard title="Actividades activas" value={String(activas)} meta="Disponibles para Transporte" icon={CheckCircle2} />
        <KpiCard title="Actividades inactivas" value={String(inactivas)} meta="Deshabilitadas temporalmente" icon={History} />
      </div>
    );
  };

  // Filtro secundario contextual según la sección
  const renderSecondaryFilter = () => {
    if (currentTab === 'tarjetas' || currentTab === 'fincimex') {
      return (
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Combustible:
          </label>
          <select
            value={fuelFilterId}
            onChange={(e) => setFuelFilterId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="todos">Todos</option>
            {catalogs.combustible.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (currentTab === 'vehiculos') {
      return (
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600 whitespace-nowrap">Área:</label>
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="todos">Todas</option>
            {uniqueVehicleAreas.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (currentTab === 'servicios_electricos') {
      return (
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Consumidor:
          </label>
          <select
            value={consumerFilter}
            onChange={(e) => setConsumerFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
          >
            <option value="todos">Todos</option>
            <option value="MAYOR">MAYOR</option>
            <option value="MENOR">MENOR</option>
          </select>
        </div>
      );
    }

    return null;
  };

  const hasSecondaryFilterActive =
    ((currentTab === 'tarjetas' || currentTab === 'fincimex') && fuelFilterId !== 'todos') ||
    (currentTab === 'vehiculos' && areaFilter !== 'todos') ||
    (currentTab === 'servicios_electricos' && consumerFilter !== 'todos');

  return (
    <div className="space-y-5">
      {/* Encabezado de módulo */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Generales · {currentMeta.label}
          </h1>
          <p className="mt-1 text-xs text-slate-500">{currentMeta.description}</p>
        </div>

        {isSupabaseConfigured ? (
          <button
            type="button"
            disabled={generalesLoading}
            onClick={() => void reloadGeneralesFromSupabase()}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
          >
            <RotateCcw className={`h-3.5 w-3.5 text-slate-500 ${generalesLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {generalesLoading ? 'Sincronizando...' : 'Recargar desde Supabase'}
          </button>
        ) : (
          isDirtyDemo && (
            <button
              type="button"
              onClick={handleRestoreDemo}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Vaciar registros
            </button>
          )
        )}
      </div>

      {/* Navegación entre las 7 secciones */}
      <div className="workspace-scroll flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {GENERALES_TABS.map((tab) => {
          const active = tab.id === currentTab;
          const count = catalogs[tab.id].length;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-slate-200' : 'text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {generalesError && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{generalesError}</span>
          <button
            type="button"
            onClick={() => void reloadGeneralesFromSupabase()}
            className="self-start rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100 sm:self-auto"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Aviso explícito de estado de persistencia */}
      <ModuleNotice
        stage={isSupabaseConfigured ? 'estructura_visual' : 'pendiente_bd'}
        implementedText={
          isSupabaseConfigured
            ? 'CRUD conectado a Supabase (combustibles, historial, choferes, vehículos, tarjetas, FINCIMEX, servicios eléctricos y actividades).'
            : `CRUD interactivo completo en memoria · ${GENERALES_DEMO_NOTICE}`
        }
        pendingText={
          isSupabaseConfigured
            ? 'Autenticación por roles y conexión de los módulos operativos restantes.'
            : 'Persistencia en Supabase, autenticación y políticas RLS.'
        }
      />

      {/* Indicadores de sección */}
      {renderSectionKpis()}

      {/* Tabla principal de la sección */}
      <DataTable<GeneralesRow>
        key={currentTab}
        columns={sectionConfig.columns}
        rows={sectionConfig.rows}
        rowKey={(r) => r.id}
        sortable
        pageSize={8}
        searchPlaceholder={sectionConfig.searchPlaceholder}
        filterLabel={sectionConfig.filterLabel}
        filterKey={sectionConfig.filterKey}
        filterOptions={sectionConfig.filterOptions}
        secondaryFilterSlot={renderSecondaryFilter()}
        hasExternalFilterActive={hasSecondaryFilterActive}
        onResetExternalFilters={resetSecondaryFilters}
        primaryActionLabel={sectionConfig.primaryActionLabel}
        emptyTitle={`Sin registros en ${currentMeta.label}`}
        emptyDescription="No existen registros en este catálogo todavía. Agrega el primero para comenzar a poblar el modelo."
        emptyActionLabel={sectionConfig.primaryActionLabel}
        onPrimaryAction={() =>
          setFormState({ open: true, mode: 'create', record: null })
        }
        onExportAction={handleExportCsv}
        onViewRow={(row) => {
          const found = findRecordByRow(row);
          if (found) setDetailRecord(found);
        }}
        onEditRow={(row) => {
          const found = findRecordByRow(row);
          if (found) setFormState({ open: true, mode: 'edit', record: found });
        }}
        onDeleteRow={(row) => {
          const found = findRecordByRow(row);
          if (found) setDeleteTarget(found);
        }}
        renderCell={(colKey, value, row) => {
          if (colKey === 'saldoInicial' || colKey === 'saldoCorrespondiente' || colKey === 'precioPorLitro') {
            return formatCurrency(Number(value ?? 0));
          }
          if (colKey === 'capacidadTanque') {
            return `${formatNumber(Number(value ?? 0))} L`;
          }
          if (colKey === 'demandaContratada') {
            return `${formatNumber(Number(value ?? 0))} kW`;
          }
          if (colKey === 'indiceConsumoKm') {
            const hrs = Number(row.indiceConsumoHoras ?? 0);
            const km = Number(value ?? 0);
            return `${formatNumber(km)} km/L · ${formatNumber(hrs)} L/h`;
          }
          if (colKey === 'estado') {
            return <span className={statusTextClass(String(value ?? ''))}>{value}</span>;
          }
          if (colKey === 'asignacionLabel') {
            const str = String(value ?? 'Disponible');
            return (
              <span className={str === 'Disponible' ? 'text-slate-500' : 'font-mono font-medium text-slate-800'}>
                {str}
              </span>
            );
          }
          if (colKey === 'vehiculoLabel') {
            const str = String(value ?? 'Sin asignar');
            return (
              <span className={str === 'Sin asignar' ? 'text-slate-400' : 'text-slate-700'}>
                {str}
              </span>
            );
          }
          if (colKey === 'historialCount') {
            return (
              <button
                type="button"
                onClick={() => {
                  const found = findRecordByRow(row);
                  if (found) setDetailRecord(found);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-[#1E3A5F] transition-colors hover:bg-slate-100"
              >
                <History className="h-3 w-3" aria-hidden="true" />
                {Number(value ?? 0)} {Number(value ?? 0) === 1 ? 'registro' : 'registros'}
              </button>
            );
          }
          if (colKey === 'observaciones' || colKey === 'descripcion') {
            const str = String(value ?? '—');
            return (
              <span className="block max-w-[260px] truncate" title={str}>
                {str}
              </span>
            );
          }
          return value ?? '—';
        }}
      />

      {/* Modal de creación / edición */}
      <CatalogFormModal
        open={formState.open}
        section={currentTab}
        mode={formState.mode}
        initialRecord={formState.record}
        catalogs={catalogs}
        onClose={() => setFormState({ open: false, mode: 'create', record: null })}
        onSubmit={handleFormSubmit}
      />

      {/* Modal de visualización de detalles y relaciones */}
      <CatalogDetailModal
        open={detailRecord !== null}
        section={currentTab}
        record={detailRecord}
        catalogs={catalogs}
        onClose={() => setDetailRecord(null)}
        onEdit={(rec) => {
          setDetailRecord(null);
          setFormState({ open: true, mode: 'edit', record: rec });
        }}
      />

      {/* Modal de confirmación de eliminación */}
      <DeleteConfirmModal
        open={deleteTarget !== null}
        entityLabel={sectionConfig.entityLabel}
        recordLabel={deleteAnalysis.recordLabel}
        blockingReason={deleteAnalysis.blockingReason}
        cascadeWarning={deleteAnalysis.cascadeWarning}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
