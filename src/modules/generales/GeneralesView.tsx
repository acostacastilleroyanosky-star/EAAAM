import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Fuel,
  History,
  Landmark,
  RotateCcw,
  Truck,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { DataTable, type TableRowData } from '../../components/ui/DataTable';
import { KpiCard } from '../../components/ui/KpiCard';
import { useAppData } from '../../context/AppDataContext';
import {
  addTipoVehiculoDb,
  closeOpenHistoryForDriverDb,
  closeOpenHistoryForVehicleDb,
  compareHistorialChoferVehiculo,
  compareServiciosElectricos,
  compareVehiculosByMatricula,
  createCombustibleDb,
  deleteActividadDb,
  deleteAreaDb,
  deleteChoferDb,
  deleteCombustibleDb,
  deleteFincimexDb,
  deleteServicioElectricoDb,
  deleteTarjetaDb,
  deleteTipoVehiculoDb,
  deleteVehiculoDb,
  saveActividadDb,
  saveAreaDb,
  saveChoferDb,
  saveFincimexDb,
  saveHistorialChoferVehiculoDb,
  saveServicioElectricoDb,
  saveTarjetaDb,
  saveVehiculoDb,
  updateCombustibleDb,
} from '../../services/generalesRepository';
import { formatReadableFirebaseError } from '../../services/firebaseClient';
import type { UserPresenceRecord } from '../../services/presenceRepository';
import type { TableColumn } from '../../types/domain';
import {
  CHOFER_CAJA_ID,
  CHOFER_CAJA_LABEL,
  formatChoferLabel,
  isCajaChoferId,
  isChoferDeBaja,
  type ActividadEstado,
  type ActividadRecord,
  type AreaRecord,
  type AnyGeneralesRecord,
  type ChoferRecord,
  type CombustibleEstado,
  type CombustibleRecord,
  type CuentaFincimexEstado,
  type CuentaFincimexRecord,
  type GeneralesCatalogState,
  type GeneralesSectionId,
  type ServicioElectricoRecord,
  type TarifaElectrica,
  type TarjetaCombustibleRecord,
  type TarjetaEstado,
  type TipoConsumidorElectrico,
  type VehiculoEstado,
  type VehiculoRecord,
} from '../../types/generales';
import type { SubmoduleId } from '../../types/navigation';
import { CatalogDetailModal } from './components/CatalogDetailModal';
import { CatalogFormModal } from './components/CatalogFormModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { PadronImportModal } from './components/PadronImportModal';
import { formatMoney as formatCurrency, formatNumber } from '../../utils/numberFormat';
import { escapeCsvCell } from '../../utils/exportSanitize';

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
  {
    id: 'areas',
    label: 'Áreas',
    description: 'Catálogo de áreas organizativas y operativas para la asignación de vehículos y equipos.',
  },
];

interface GeneralesRow extends TableRowData {
  id: string;
  _rawIndex: number;
}

interface GeneralesViewProps {
  activeSubmodule: SubmoduleId | null;
  activeWriters?: UserPresenceRecord[];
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
  activeWriters = [],
  onSelectSubmodule,
  onNotify,
}: GeneralesViewProps) {
  const {
    catalogs,
    setCatalogs,
    generalesLoading,
    generalesError,
    reloadGenerales,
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
  const [padronModalOpen, setPadronModalOpen] = useState(false);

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

  const [assigningCajaId, setAssigningCajaId] = useState<string | null>(null);

  const vehiculosPendientesPorBaja = useMemo(() => {
    return catalogs.vehiculos
      .map((vehiculo) => {
        if (!vehiculo.choferId || isCajaChoferId(vehiculo.choferId)) return null;
        const chofer = driverById.get(vehiculo.choferId);
        if (!chofer || !isChoferDeBaja(chofer)) return null;
        return { vehiculo, chofer };
      })
      .filter((item): item is { vehiculo: VehiculoRecord; chofer: ChoferRecord } => item !== null);
  }, [catalogs.vehiculos, driverById]);

  const uniqueVehicleAreas = useMemo(() => {
    const fromAreas = catalogs.areas.map((a) => a.nombre);
    const fromVehicles = catalogs.vehiculos.map((v) => v.area);
    return Array.from(new Set([...fromAreas, ...fromVehicles].filter(Boolean))).sort();
  }, [catalogs.areas, catalogs.vehiculos]);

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
            vehiculoLabel: vehicle
              ? `${vehicle.matricula} · ${[vehicle.marca, vehicle.modelo].filter(Boolean).join(' ')}`
              : 'Sin asignar',
            fechaVencimiento: t.fechaVencimiento || '—',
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
          const driver = v.choferId && !isCajaChoferId(v.choferId) ? driverById.get(v.choferId) : undefined;
          const driverDeBaja = Boolean(driver && isChoferDeBaja(driver));
          return {
            id: v.id,
            _rawIndex: idx,
            matricula: v.matricula,
            marcaModelo: [v.marca, v.modelo].filter(Boolean).join(' ') || '—',
            tipoVehiculo: v.tipoVehiculo,
            area: v.area || '—',
            choferNombre: formatChoferLabel(v.choferId, driverById, 'Sin asignar'),
            choferIdRaw: v.choferId ?? '',
            choferDeBaja: driverDeBaja ? 'si' : 'no',
            choferFechaBaja: driver?.fechaBaja ?? '',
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
        { key: 'estadoLaboral', label: 'Estado', sortable: true },
        { key: 'fechaInicio', label: 'Fecha inicio', mono: true, sortable: true, sortType: 'date' },
        { key: 'fechaBaja', label: 'Fecha baja', mono: true, sortable: true, sortType: 'date' },
        { key: 'carneIdentidad', label: 'Carné identidad', mono: true, sortable: true },
        { key: 'numeroLicencia', label: 'Licencia', mono: true, sortable: true },
        { key: 'telefono', label: 'Teléfono', mono: true },
        { key: 'asignacionLabel', label: 'Vehículo asignado', sortable: true },
      ];

      const rows: GeneralesRow[] = catalogs.choferes.map((c, idx) => {
        const assigned = catalogs.vehiculos.filter((v) => v.choferId === c.id);
        const baja = isChoferDeBaja(c);
        return {
          id: c.id,
          _rawIndex: idx,
          nombreApellidos: c.nombreApellidos,
          estadoLaboral: baja ? 'Baja' : 'Activo',
          fechaInicio: c.fechaInicio || '—',
          fechaBaja: c.fechaBaja || '—',
          carneIdentidad: c.carneIdentidad || '—',
          numeroLicencia: c.numeroLicencia || '—',
          telefono: c.telefono || '—',
          asignacionEstado: baja ? 'Baja' : assigned.length > 0 ? 'Asignado' : 'Disponible',
          asignacionLabel:
            assigned.length > 0
              ? assigned.map((v) => v.matricula).join(', ')
              : baja
                ? 'Sin asignar'
                : 'Disponible',
          observaciones: c.observaciones || '—',
          choferDeBaja: baja ? 'si' : 'no',
        };
      });

      return {
        entityLabel: 'Chofer',
        primaryActionLabel: 'Nuevo Chofer',
        searchPlaceholder: 'Buscar por nombre, carné, licencia o teléfono...',
        filterLabel: 'Situación',
        filterKey: 'asignacionEstado',
        filterOptions: ['Asignado', 'Disponible', 'Baja'],
        columns,
        rows,
      };
    }

    if (currentTab === 'servicios_electricos') {
      const columns: TableColumn[] = [
        { key: 'municipio', label: 'Municipio', sortable: true },
        { key: 'ruta', label: 'Ruta', mono: true, sortable: true },
        { key: 'folio', label: 'Folio', mono: true, sortable: true },
        { key: 'codigoCliente', label: 'Código del Cliente', mono: true, sortable: true },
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
        { key: 'actividad', label: 'Actividad', sortable: true },
      ];

      const rows: GeneralesRow[] = catalogs.servicios_electricos
        .filter((s) => consumerFilter === 'todos' || s.tipoConsumidor === consumerFilter)
        .map((s, idx) => ({
          id: s.id,
          _rawIndex: idx,
          municipio: s.municipio,
          ruta: s.ruta,
          folio: s.folio,
          codigoCliente: s.codigoCliente,
          tipoConsumidor: s.tipoConsumidor,
          nombreServicio: s.nombreServicio,
          tarifa: s.tarifa,
          demandaContratada: s.demandaContratada,
          numeroMetroActivo: s.numeroMetroActivo,
          actividad: s.actividad ?? '',
        }));

      return {
        entityLabel: 'Servicio Eléctrico',
        primaryActionLabel: 'Nuevo Servicio',
        searchPlaceholder: 'Buscar por nombre, municipio, folio, código de cliente o metro...',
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

    if (currentTab === 'areas') {
      const columns: TableColumn[] = [
        { key: 'nombre', label: 'Nombre del área', sortable: true },
        {
          key: 'vehiculosCount',
          label: 'Vehículos asignados',
          align: 'right',
          mono: true,
          sortable: true,
          sortType: 'number',
        },
      ];

      const rows: GeneralesRow[] = catalogs.areas.map((a, idx) => ({
        id: a.id,
        _rawIndex: idx,
        nombre: a.nombre,
        vehiculosCount: catalogs.vehiculos.filter(
          (v) => v.area.trim().toLowerCase() === a.nombre.trim().toLowerCase()
        ).length,
      }));

      return {
        entityLabel: 'Área',
        primaryActionLabel: 'Nueva Área',
        searchPlaceholder: 'Buscar por nombre del área...',
        filterLabel: undefined,
        filterKey: undefined,
        filterOptions: undefined,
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

  const handleAddTipoVehiculo = async (nombre: string) => {
    try {
      const nextTipos = await addTipoVehiculoDb(nombre, catalogs.tipos_vehiculo);
      setCatalogs((prev) => ({ ...prev, tipos_vehiculo: nextTipos }));
      onNotify(
        'Tipo de vehículo agregado',
        `Se añadió "${nombre}" a la lista de tipos de vehículo.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al agregar tipo',
        formatReadableFirebaseError(err, 'No se pudo guardar el tipo de vehículo.'),
        'error'
      );
      throw err;
    }
  };

  const handleDeleteTipoVehiculo = async (idOrName: string, nombre: string) => {
    try {
      const nextTipos = await deleteTipoVehiculoDb(idOrName, catalogs.tipos_vehiculo);
      setCatalogs((prev) => ({ ...prev, tipos_vehiculo: nextTipos }));
      onNotify(
        'Tipo de vehículo eliminado',
        `Se eliminó "${nombre}" de la lista disponible.`,
        'info'
      );
    } catch (err) {
      onNotify(
        'Error al eliminar tipo',
        formatReadableFirebaseError(err, 'No se pudo eliminar el tipo de vehículo.'),
        'error'
      );
      throw err;
    }
  };

  const handleAssignVehicleToCaja = async (vehiculo: VehiculoRecord, choferBaja: ChoferRecord) => {
    setAssigningCajaId(vehiculo.id);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const updated = await saveVehiculoDb({ ...vehiculo, choferId: CHOFER_CAJA_ID }, false);
      const closedIds = await closeOpenHistoryForVehicleDb(vehiculo.id, choferBaja.fechaBaja || todayIso);
      const createdEntry = await saveHistorialChoferVehiculoDb({
        vehiculoId: vehiculo.id,
        vehiculoMatriculaSnapshot: vehiculo.matricula,
        choferId: CHOFER_CAJA_ID,
        choferNombreSnapshot: CHOFER_CAJA_LABEL,
        fechaInicio: todayIso,
        fechaBaja: null,
        motivo: `Pasado a Caja tras baja de ${choferBaja.nombreApellidos}`,
      });
      setCatalogs((prev) => ({
        ...prev,
        vehiculos: prev.vehiculos
          .map((v) => (v.id === updated.id ? updated : v))
          .sort(compareVehiculosByMatricula),
        historial_chofer_vehiculo: [
          createdEntry,
          ...prev.historial_chofer_vehiculo.map((h) =>
            closedIds.includes(h.id) ? { ...h, fechaBaja: choferBaja.fechaBaja || todayIso } : h
          ),
        ].sort(compareHistorialChoferVehiculo),
      }));
      onNotify(
        'Vehículo asignado a Caja',
        `${vehiculo.matricula} quedó bajo responsabilidad de Caja y se registró en el historial.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al actualizar vehículo',
        formatReadableFirebaseError(err, 'No se pudo pasar el vehículo a Caja.'),
        'error'
      );
    } finally {
      setAssigningCajaId(null);
    }
  };

  // Guardado de formularios (Crear / Editar) con persistencia en Firebase Firestore y preservación de historial
  const handleFormSubmit = async (payload: Record<string, unknown>) => {
    const isCreate = formState.mode === 'create';
    const editingId = formState.record?.id;

    try {
      if (currentTab === 'tarjetas') {
        const saved = await saveTarjetaDb(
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
        const saved = await saveFincimexDb(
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
        const prevVehiculo = !isCreate ? (formState.record as VehiculoRecord | null) : null;
        const prevChoferId = prevVehiculo?.choferId ?? null;
        const nextChoferId = (payload.choferId as string | null) ?? null;
        const saved = await saveVehiculoDb(
          {
            id: isCreate ? undefined : editingId,
            matricula: payload.matricula as string,
            marca: payload.marca as string,
            modelo: payload.modelo as string,
            tipoVehiculo: payload.tipoVehiculo as string,
            area: payload.area as string,
            choferId: nextChoferId,
            capacidadTanque: payload.capacidadTanque as number,
            indiceConsumoKm: payload.indiceConsumoKm as number,
            indiceConsumoHoras: payload.indiceConsumoHoras as number,
            estado: payload.estado as VehiculoEstado,
          },
          isCreate
        );

        const todayIso = new Date().toISOString().slice(0, 10);
        let closedIds: string[] = [];
        let createdHistoryEntry = null as GeneralesCatalogState['historial_chofer_vehiculo'][number] | null;

        if (prevChoferId !== nextChoferId) {
          if (!isCreate && prevChoferId) {
            closedIds = await closeOpenHistoryForVehicleDb(saved.id, todayIso);
          }
          if (nextChoferId) {
            const nextNombre = isCajaChoferId(nextChoferId)
              ? CHOFER_CAJA_LABEL
              : driverById.get(nextChoferId)?.nombreApellidos ?? 'Chofer';
            const motivo = isCajaChoferId(nextChoferId)
              ? 'Asignado a Caja'
              : isCreate
                ? 'Asignación inicial'
                : 'Reasignación de chofer';
            createdHistoryEntry = await saveHistorialChoferVehiculoDb({
              vehiculoId: saved.id,
              vehiculoMatriculaSnapshot: saved.matricula,
              choferId: nextChoferId,
              choferNombreSnapshot: nextNombre,
              fechaInicio: todayIso,
              fechaBaja: null,
              motivo,
            });
          }
        }

        setCatalogs((prev) => {
          const nextHistory = [
            ...(createdHistoryEntry ? [createdHistoryEntry] : []),
            ...prev.historial_chofer_vehiculo.map((h) =>
              closedIds.includes(h.id) ? { ...h, fechaBaja: todayIso } : h
            ),
          ].sort(compareHistorialChoferVehiculo);
          return {
            ...prev,
            vehiculos: (isCreate
              ? [...prev.vehiculos, saved]
              : prev.vehiculos.map((v) => (v.id === saved.id ? saved : v))
            ).sort(compareVehiculosByMatricula),
            historial_chofer_vehiculo: nextHistory,
          };
        });
      } else if (currentTab === 'choferes') {
        const prevChofer = !isCreate ? (formState.record as ChoferRecord | null) : null;
        const prevFechaBaja = (prevChofer?.fechaBaja ?? '').trim();
        const nextFechaBaja = ((payload.fechaBaja as string) ?? '').trim();
        const saved = await saveChoferDb(
          {
            id: isCreate ? undefined : editingId,
            nombreApellidos: payload.nombreApellidos as string,
            carneIdentidad: payload.carneIdentidad as string,
            numeroLicencia: payload.numeroLicencia as string,
            telefono: payload.telefono as string,
            observaciones: payload.observaciones as string,
            fechaInicio: (payload.fechaInicio as string) ?? '',
            fechaBaja: nextFechaBaja,
          },
          isCreate
        );

        let closedIds: string[] = [];
        if (!isCreate && nextFechaBaja && nextFechaBaja !== prevFechaBaja) {
          closedIds = await closeOpenHistoryForDriverDb(
            saved.id,
            nextFechaBaja,
            'Baja del chofer'
          );
        }

        setCatalogs((prev) => ({
          ...prev,
          choferes: (isCreate
            ? [...prev.choferes, saved]
            : prev.choferes.map((c) => (c.id === saved.id ? saved : c))
          ).sort((a, b) => a.nombreApellidos.localeCompare(b.nombreApellidos, 'es')),
          historial_chofer_vehiculo:
            closedIds.length > 0
              ? prev.historial_chofer_vehiculo.map((h) =>
                  closedIds.includes(h.id)
                    ? { ...h, fechaBaja: nextFechaBaja, motivo: 'Baja del chofer' }
                    : h
                )
              : prev.historial_chofer_vehiculo,
        }));

        if (!isCreate && nextFechaBaja && !prevFechaBaja) {
          const affected = catalogs.vehiculos.filter((v) => v.choferId === saved.id);
          if (affected.length > 0) {
            onNotify(
              'Vehículo pendiente de asignación',
              `${saved.nombreApellidos} fue dado de baja. Reasigna un nuevo chofer o pon en Caja: ${affected
                .map((v) => v.matricula)
                .join(', ')}.`,
              'warning'
            );
          }
        }
      } else if (currentTab === 'servicios_electricos') {
        const saved = await saveServicioElectricoDb(
          {
            id: isCreate ? undefined : editingId,
            municipio: payload.municipio as string,
            ruta: payload.ruta as string,
            folio: payload.folio as string,
            codigoCliente: payload.codigoCliente as string,
            tipoConsumidor: payload.tipoConsumidor as TipoConsumidorElectrico,
            nombreServicio: payload.nombreServicio as string,
            tarifa: payload.tarifa as TarifaElectrica,
            demandaContratada: payload.demandaContratada as number,
            numeroMetroActivo: payload.numeroMetroActivo as string,
            actividad: payload.actividad as string,
            observaciones: payload.observaciones as string,
          },
          isCreate
        );
        setCatalogs((prev) => ({
          ...prev,
          servicios_electricos: (isCreate
            ? [...prev.servicios_electricos, saved]
            : prev.servicios_electricos.map((s) => (s.id === saved.id ? saved : s))
          ).sort(compareServiciosElectricos),
        }));
      } else if (currentTab === 'combustible') {
        const newPrice = payload.precioPorLitro as number;
        const newDate = payload.fechaVigencia as string;
        const obs = payload.observaciones as string;

        if (isCreate) {
          const saved = await createCombustibleDb({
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
          const saved = await updateCombustibleDb(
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
      } else if (currentTab === 'areas') {
        const existingArea = !isCreate ? (formState.record as AreaRecord | null) : null;
        const saved = await saveAreaDb(
          {
            id: isCreate ? undefined : editingId,
            codigo: existingArea?.codigo ?? '',
            nombre: payload.nombre as string,
            descripcion: existingArea?.descripcion ?? '',
            estado: existingArea?.estado ?? 'Activa',
          },
          isCreate
        );
        setCatalogs((prev) => ({
          ...prev,
          areas: (isCreate
            ? [...prev.areas, saved]
            : prev.areas.map((a) => (a.id === saved.id ? saved : a))
          ).sort((a, b) =>
            a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true })
          ),
        }));
      } else {
        const saved = await saveActividadDb(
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
        'Los cambios se guardaron en Firebase Firestore y las relaciones están sincronizadas.',
        'success'
      );
    } catch (err) {
      onNotify(
        'Error al guardar en Firebase',
        formatReadableFirebaseError(err, 'No se pudo persistir el registro.'),
        'error'
      );
    }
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
        recordLabel: r.carneIdentidad ? `${r.nombreApellidos} (CI ${r.carneIdentidad})` : r.nombreApellidos,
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

    if (currentTab === 'areas') {
      const r = deleteTarget as AreaRecord;
      const linkedVehicles = catalogs.vehiculos.filter(
        (v) => v.area.trim().toLowerCase() === r.nombre.trim().toLowerCase()
      );
      return {
        recordLabel: r.nombre,
        blockingReason: null,
        cascadeWarning:
          linkedVehicles.length > 0
            ? `Hay ${linkedVehicles.length} vehículo(s) asignados a esta área (${linkedVehicles
                .map((v) => v.matricula)
                .join(', ')}). Conservarán el nombre del área actual hasta que los actualices.`
            : null,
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

    try {
      if (currentTab === 'tarjetas') await deleteTarjetaDb(idToDelete);
      else if (currentTab === 'fincimex') await deleteFincimexDb(idToDelete);
      else if (currentTab === 'vehiculos') await deleteVehiculoDb(idToDelete);
      else if (currentTab === 'choferes') await deleteChoferDb(idToDelete);
      else if (currentTab === 'servicios_electricos') await deleteServicioElectricoDb(idToDelete);
      else if (currentTab === 'combustible') await deleteCombustibleDb(idToDelete);
      else if (currentTab === 'areas') await deleteAreaDb(idToDelete);
      else await deleteActividadDb(idToDelete);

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
        if (currentTab === 'areas') {
          return {
            ...prev,
            areas: prev.areas.filter((a) => a.id !== idToDelete),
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
        `Se eliminó ${deleteAnalysis.recordLabel} de Firebase Firestore.`,
        'info'
      );
    } catch (err) {
      onNotify(
        'No se pudo eliminar',
        formatReadableFirebaseError(err, 'Error al eliminar el registro en Firebase Firestore.'),
        'error'
      );
    }
  };

  // Exportación real CSV de los registros visibles del catálogo actual
  const handleExportCsv = () => {
    if (sectionConfig.rows.length === 0) {
      onNotify('Sin datos para exportar', 'No hay registros en la vista actual.', 'warning');
      return;
    }

    const headers = sectionConfig.columns.map((c) => escapeCsvCell(c.label)).join(',');
    const lines = sectionConfig.rows.map((row) =>
      sectionConfig.columns
        .map((c) => escapeCsvCell(String(row[c.key] ?? '')))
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
      const saldoTotal = catalogs.tarjetas.reduce((acc, t) => acc + t.saldoInicial, 0);

      const normalizeFuel = (name: string) =>
        name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

      const buckets: {
        key: string;
        label: string;
        count: number;
        saldo: number;
      }[] = [
        { key: 'diesel', label: 'Diésel', count: 0, saldo: 0 },
        { key: 'regular', label: 'Gasolina Regular', count: 0, saldo: 0 },
        { key: 'especial', label: 'Gasolina Especial', count: 0, saldo: 0 },
      ];
      const extraBuckets = new Map<string, { key: string; label: string; count: number; saldo: number }>();

      for (const card of catalogs.tarjetas) {
        const fuelName = fuelById.get(card.combustibleId)?.nombre ?? 'Sin definir';
        const norm = normalizeFuel(fuelName);
        let target: { key: string; label: string; count: number; saldo: number };
        if (norm.includes('diesel')) {
          target = buckets[0];
        } else if (norm.includes('regular')) {
          target = buckets[1];
        } else if (norm.includes('especial')) {
          target = buckets[2];
        } else {
          const existing = extraBuckets.get(norm);
          if (existing) {
            target = existing;
          } else {
            target = { key: norm, label: fuelName, count: 0, saldo: 0 };
            extraBuckets.set(norm, target);
          }
        }
        target.count += 1;
        target.saldo += card.saldoInicial;
      }

      const fuelBreakdown = [...buckets, ...Array.from(extraBuckets.values())];

      return (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Total de tarjetas</p>
                <p className="mt-0.5 font-mono text-xl font-semibold leading-tight tracking-tight text-slate-900 tabular-nums">
                  {total}
                </p>
              </div>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 border-t border-slate-100 pt-2">
              {fuelBreakdown.map((item) => (
                <div key={item.key} className="min-w-0">
                  <dt className="truncate text-[10px] font-medium text-slate-500" title={item.label}>
                    {item.label}
                  </dt>
                  <dd className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {item.count}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Saldo inicial acumulado</p>
                <p className="mt-0.5 font-mono text-xl font-semibold leading-tight tracking-tight text-slate-900 tabular-nums">
                  {formatCurrency(saldoTotal)}
                </p>
              </div>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-1 gap-x-3 gap-y-1 border-t border-slate-100 pt-2 sm:grid-cols-3">
              {fuelBreakdown.map((item) => (
                <div key={item.key} className="min-w-0">
                  <dt className="truncate text-[10px] font-medium text-slate-500" title={item.label}>
                    {item.label}
                  </dt>
                  <dd className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {formatCurrency(item.saldo)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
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
      const paralizados = catalogs.vehiculos.filter((v) => v.estado === 'Paralizado').length;

      return (
        <div className="grid grid-cols-1 gap-3 sm:max-w-xs">
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Parque automotor</p>
                <p className="mt-0.5 font-mono text-xl font-semibold leading-tight tracking-tight text-slate-900 tabular-nums">
                  {total}
                </p>
              </div>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 border-t border-slate-100 pt-2">
              <div>
                <dt className="text-[10px] font-medium text-slate-500">Activos</dt>
                <dd className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                  {activos}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-slate-500">Paralizados</dt>
                <dd className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                  {paralizados}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      );
    }

    if (currentTab === 'choferes') {
      return null;
    }

    if (currentTab === 'servicios_electricos') {
      const total = catalogs.servicios_electricos.length;
      const mayores = catalogs.servicios_electricos.filter((s) => s.tipoConsumidor === 'MAYOR').length;
      const menores = catalogs.servicios_electricos.filter((s) => s.tipoConsumidor === 'MENOR').length;

      return (
        <div className="grid grid-cols-1 gap-3 sm:max-w-xs">
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500">Total de servicios eléctricos</p>
                <p className="mt-0.5 font-mono text-xl font-semibold leading-tight tracking-tight text-slate-900 tabular-nums">
                  {total}
                </p>
              </div>
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F]">
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 border-t border-slate-100 pt-2">
              <div>
                <dt className="text-[10px] font-medium text-slate-500">Menores</dt>
                <dd className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                  {menores}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-slate-500">Mayores</dt>
                <dd className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                  {mayores}
                </dd>
              </div>
            </dl>
          </div>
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

    if (currentTab === 'areas') {
      const total = catalogs.areas.length;
      const conVehiculos = catalogs.areas.filter((a) =>
        catalogs.vehiculos.some(
          (v) => v.area.trim().toLowerCase() === a.nombre.trim().toLowerCase()
        )
      ).length;
      const vehiculosConArea = catalogs.vehiculos.filter((v) => v.area.trim() !== '').length;

      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <KpiCard title="Total de áreas" value={String(total)} meta="Catálogo para vehículos" icon={Building2} />
          <KpiCard title="Áreas con vehículos" value={String(conVehiculos)} meta="Con al menos una unidad" icon={CheckCircle2} />
          <KpiCard title="Vehículos con área" value={String(vehiculosConArea)} meta="Unidades clasificadas" icon={Truck} />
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

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={generalesLoading}
            onClick={() => setPadronModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F]/25 bg-[#1E3A5F]/5 px-3 py-2 text-xs font-medium text-[#1E3A5F] transition-colors hover:bg-[#1E3A5F]/10 disabled:opacity-60 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Cargar padrón
          </button>
          <button
            type="button"
            disabled={generalesLoading}
            onClick={() => void reloadGenerales()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
          >
            <RotateCcw className={`h-3.5 w-3.5 text-slate-500 ${generalesLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {generalesLoading ? 'Sincronizando...' : 'Recargar desde Firebase'}
          </button>
        </div>
      </div>

      {/* Navegación entre las 7 secciones */}
      <div className="workspace-scroll flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {GENERALES_TABS.map((tab) => {
          const active = tab.id === currentTab;
          const count = catalogs[tab.id].length;
          const tabWriters = activeWriters.filter(
            (w) => w.moduleId === 'generales' && w.submoduleId === tab.id
          );
          const firstWriterName =
            tabWriters.length > 0
              ? tabWriters[0].displayName.trim().split(/\s+/)[0] || tabWriters[0].displayName
              : '';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              title={
                tabWriters.length > 0
                  ? `Editando aquí: ${tabWriters.map((w) => w.displayName).join(', ')}`
                  : undefined
              }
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
              {tabWriters.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    active
                      ? 'bg-emerald-400/20 text-emerald-200'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>
                    {tabWriters.length > 1 ? `${firstWriterName} +${tabWriters.length - 1}` : firstWriterName}
                  </span>
                </span>
              )}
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
            onClick={() => void reloadGenerales()}
            className="self-start rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100 sm:self-auto"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Indicadores de sección */}
      {renderSectionKpis()}

      {/* Alerta de vehículos pendientes por baja de chofer */}
      {(currentTab === 'vehiculos' || currentTab === 'choferes') &&
        vehiculosPendientesPorBaja.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="flex-1 space-y-2">
                <div>
                  <h2 className="text-xs font-semibold text-amber-900">
                    {vehiculosPendientesPorBaja.length === 1
                      ? '1 vehículo pendiente por asignación de chofer'
                      : `${vehiculosPendientesPorBaja.length} vehículos pendientes por asignación de chofer`}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    El chofer asignado tiene fecha de baja registrada. Asigna un nuevo chofer o pasa la unidad a Caja para cerrar el pendiente.
                  </p>
                </div>
                <ul className="divide-y divide-amber-200/80 rounded-lg border border-amber-200 bg-white/80">
                  {vehiculosPendientesPorBaja.map(({ vehiculo, chofer }) => (
                    <li
                      key={vehiculo.id}
                      className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          {vehiculo.matricula}
                        </span>{' '}
                        <span className="text-slate-600">
                          {[vehiculo.marca, vehiculo.modelo].filter(Boolean).join(' ') || vehiculo.tipoVehiculo}
                        </span>
                        <span className="block text-[11px] text-amber-800 sm:inline sm:ml-2">
                          · Chofer de baja: {chofer.nombreApellidos} ({chofer.fechaBaja})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (currentTab !== 'vehiculos') onSelectSubmodule('vehiculos');
                            setFormState({ open: true, mode: 'edit', record: vehiculo });
                          }}
                          className="rounded-lg bg-[#1E3A5F] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#162B49]"
                        >
                          Asignar chofer
                        </button>
                        <button
                          type="button"
                          disabled={assigningCajaId === vehiculo.id}
                          onClick={() => void handleAssignVehicleToCaja(vehiculo, chofer)}
                          className="rounded-lg border border-amber-300 bg-amber-100/70 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200/70 disabled:opacity-50"
                        >
                          {assigningCajaId === vehiculo.id ? 'Guardando...' : 'Poner en Caja'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

      {/* Tabla principal de la sección */}
      <DataTable<GeneralesRow>
        key={currentTab}
        columns={sectionConfig.columns}
        rows={sectionConfig.rows}
        rowKey={(r) => r.id}
        sortable
        defaultSort={
          currentTab === 'vehiculos'
            ? { key: 'matricula', direction: 'asc' }
            : currentTab === 'areas'
              ? { key: 'nombre', direction: 'asc' }
              : null
        }
        pageSize={30}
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
          if (colKey === 'estadoLaboral') {
            const isBaja = String(value ?? '') === 'Baja';
            return (
              <span
                className={
                  isBaja
                    ? 'font-semibold text-amber-700'
                    : 'font-semibold text-emerald-700'
                }
              >
                {String(value ?? 'Activo')}
              </span>
            );
          }
          if (colKey === 'choferNombre') {
            const str = String(value ?? 'Sin asignar');
            const isBaja = row.choferDeBaja === 'si';
            const isCaja = String(row.choferIdRaw ?? '') === CHOFER_CAJA_ID;
            if (isCaja) {
              return <span className="font-medium text-[#1E3A5F]">{str}</span>;
            }
            if (isBaja) {
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-700">{str}</span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Pendiente · Baja
                  </span>
                </div>
              );
            }
            return (
              <span className={str === 'Sin asignar' ? 'text-slate-400' : 'text-slate-800'}>
                {str}
              </span>
            );
          }
          if (colKey === 'asignacionLabel') {
            const str = String(value ?? 'Disponible');
            const isBaja = row.choferDeBaja === 'si';
            return (
              <span
                className={
                  str === 'Disponible' || str === 'Sin asignar'
                    ? 'text-slate-500'
                    : isBaja
                      ? 'font-mono font-semibold text-amber-800'
                      : 'font-mono font-medium text-slate-800'
                }
              >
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
          if (colKey === 'numeroMetroActivo' || colKey === 'actividad' || colKey === 'codigoCliente') {
            return value ? String(value) : '—';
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
        onAddTipoVehiculo={handleAddTipoVehiculo}
        onDeleteTipoVehiculo={handleDeleteTipoVehiculo}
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

      {/* Modal de carga del padrón de Choferes, Vehículos y Tarjetas */}
      <PadronImportModal
        open={padronModalOpen}
        catalogs={catalogs}
        onClose={() => setPadronModalOpen(false)}
        onImported={(nextCatalogs, summary) => {
          setCatalogs(nextCatalogs);
          const parts = [
            summary.choferesCreados > 0 ? `${summary.choferesCreados} chofer(es)` : null,
            summary.vehiculosCreados > 0 ? `${summary.vehiculosCreados} vehículo(s)` : null,
            summary.tarjetasCreadas > 0 ? `${summary.tarjetasCreadas} tarjeta(s)` : null,
          ].filter(Boolean);
          const links = summary.vehiculosVinculados + summary.tarjetasVinculadas;
          onNotify(
            'Padrón sincronizado en Firebase',
            `Creados: ${parts.length > 0 ? parts.join(', ') : 'ninguno'}${
              links > 0 ? ` · ${links} vínculo(s) actualizado(s)` : ''
            }.`,
            'success'
          );
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
