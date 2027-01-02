import { useMemo } from 'react';
import {
  ArrowRight,
  Car,
  CreditCard,
  Download,
  Droplets,
  FileSpreadsheet,
  Fuel,
  Printer,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { PrintHeader } from '../../components/ui/PrintHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppData } from '../../context/AppDataContext';
import { CHOFER_CAJA_ID, CHOFER_CAJA_LABEL } from '../../types/generales';
import type { ModuleId, SubmoduleId } from '../../types/navigation';
import { getOperacionActividadLabel } from '../../types/operaciones';
import { downloadSafeCsv } from '../../utils/exportSanitize';
import { AlertasView } from './AlertasView';

interface ReportesViewProps {
  activeSubmodule?: SubmoduleId | null;
  allowedModuleIds?: ModuleId[];
  onNavigateModule?: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

interface ReportCardDef {
  id: string;
  title: string;
  moduleLabel: string;
  requiredModules: ModuleId[];
  formats: string;
  description: string;
  icon: LucideIcon;
  countLabel?: string;
  statusTone: 'success' | 'info' | 'warning';
  statusLabel: string;
  targetModule?: ModuleId;
  targetSubmodule?: SubmoduleId;
  onExportCsv?: () => void;
}

export function ReportesView({
  activeSubmodule,
  allowedModuleIds,
  onNavigateModule,
  onNotify,
}: ReportesViewProps) {
  const {
    catalogs,
    fuelMovements,
    electricidadReadings,
    grupoElectrogeno,
    operacionesBombeo,
    distribuciones,
  } = useAppData();

  const canAccess = (required: ModuleId[]): boolean => {
    if (!allowedModuleIds) return true;
    return required.some((mod) => allowedModuleIds.includes(mod));
  };

  const reports = useMemo<ReportCardDef[]>(() => {
    const fuelById = new Map(catalogs.combustible.map((f) => [f.id, f.nombre]));
    const vehicleById = new Map(catalogs.vehiculos.map((v) => [v.id, v]));
    const driverById = new Map(catalogs.choferes.map((c) => [c.id, c.nombreApellidos]));
    const cardById = new Map(catalogs.tarjetas.map((t) => [t.id, t.numeroTarjeta]));
    const serviceById = new Map(catalogs.servicios_electricos.map((s) => [s.id, s]));

    const resolveDriverLabel = (choferId: string | null) => {
      if (!choferId) return 'Sin asignar';
      if (choferId === CHOFER_CAJA_ID) return CHOFER_CAJA_LABEL;
      return driverById.get(choferId) ?? 'No encontrado';
    };

    const allDefs: ReportCardDef[] = [
      {
        id: 'tarjetas_csv',
        title: 'Inventario de tarjetas de combustible',
        moduleLabel: 'Generales',
        requiredModules: ['generales'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Listado actualizado de tarjetas, combustible asignado, vehículo vinculado, estado y saldo inicial.',
        icon: CreditCard,
        countLabel: `${catalogs.tarjetas.length} tarjetas`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'generales',
        targetSubmodule: 'tarjetas',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_tarjetas.csv',
            [
              'Número de tarjeta',
              'Combustible',
              'Vehículo asociado',
              'Estado',
              'Vencimiento',
              'Saldo inicial (CUP)',
              'Observaciones',
            ],
            catalogs.tarjetas.map((t) => [
              t.numeroTarjeta,
              fuelById.get(t.combustibleId) ?? '—',
              t.vehiculoId
                ? vehicleById.get(t.vehiculoId)?.matricula ?? '—'
                : 'Sin vehículo asociado',
              t.estado,
              t.fechaVencimiento,
              t.saldoInicial,
              t.observaciones,
            ])
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${catalogs.tarjetas.length} tarjetas en formato CSV seguro.`,
            'success'
          );
        },
      },
      {
        id: 'vehiculos_csv',
        title: 'Parque automotor y responsables',
        moduleLabel: 'Generales',
        requiredModules: ['generales'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Detalle de vehículos, tipo, área, chofer o resguardo en Caja, capacidad e índices de consumo.',
        icon: Car,
        countLabel: `${catalogs.vehiculos.length} vehículos`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'generales',
        targetSubmodule: 'vehiculos',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_vehiculos.csv',
            [
              'Matrícula',
              'Marca',
              'Modelo',
              'Tipo',
              'Área',
              'Chofer / Responsable',
              'Estado',
              'Capacidad tanque (L)',
              'Índice km/L',
              'Índice L/h',
            ],
            catalogs.vehiculos.map((v) => [
              v.matricula,
              v.marca,
              v.modelo,
              v.tipoVehiculo,
              v.area,
              resolveDriverLabel(v.choferId),
              v.estado,
              v.capacidadTanque,
              v.indiceConsumoKm,
              v.indiceConsumoHoras,
            ])
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${catalogs.vehiculos.length} vehículos en formato CSV seguro.`,
            'success'
          );
        },
      },
      {
        id: 'movimientos_combustible_csv',
        title: 'Movimientos de combustible y submayores',
        moduleLabel: 'Combustible y Lubricantes',
        requiredModules: ['control_combustible'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Historial de cargas y consumos registrados con comprobante, litros, precio aplicado e importe CUP.',
        icon: Fuel,
        countLabel: `${fuelMovements.length} movimientos`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'control_combustible',
        targetSubmodule: 'submayor_tarjeta',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_movimientos_combustible.csv',
            [
              'Fecha',
              'Comprobante',
              'Operación',
              'Tarjeta',
              'Matrícula',
              'Chofer',
              'Combustible',
              'Litros',
              'Precio CUP/L',
              'Importe (CUP)',
              'Observaciones',
            ],
            fuelMovements.map((m) => [
              m.fecha,
              m.numeroComprobante,
              m.tipoOperacion,
              cardById.get(m.tarjetaId) ?? '—',
              m.vehiculoId ? vehicleById.get(m.vehiculoId)?.matricula ?? '—' : 'Sin vehículo',
              resolveDriverLabel(m.choferId),
              fuelById.get(m.combustibleId) ?? '—',
              m.litros,
              m.precioAplicado,
              m.importeCup,
              m.observaciones,
            ])
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${fuelMovements.length} movimientos de combustible en CSV seguro.`,
            'success'
          );
        },
      },
      {
        id: 'distribucion_diaria',
        title: 'Distribución diaria de combustible',
        moduleLabel: 'Distribuciones',
        requiredModules: ['distribuciones'],
        formats: 'PDF · Impresión · CSV',
        description:
          'Acceso directo al módulo Distribuciones para emitir la distribución diaria, planes y conciliaciones.',
        icon: FileSpreadsheet,
        countLabel: `${distribuciones.distributions.length} distribuciones`,
        statusTone: 'info',
        statusLabel: 'En módulo',
        targetModule: 'distribuciones',
        targetSubmodule: 'dist_reportes',
      },
      {
        id: 'autolecturas_csv',
        title: 'Histórico de autolecturas eléctricas',
        moduleLabel: 'Electricidad',
        requiredModules: ['electricidad', 'generales'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Autolecturas registradas por servicio eléctrico (pico, día, madrugada y reactivo) listas para análisis.',
        icon: Zap,
        countLabel: `${electricidadReadings.length} lecturas`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'electricidad',
        targetSubmodule: 'reportes_electricos',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_autolecturas.csv',
            [
              'Fecha',
              'Servicio',
              'Municipio',
              'Tipo consumidor',
              'Lectura Pico',
              'Lectura Día',
              'Lectura Madrugada',
              'Lectura Reactivo',
              'Observaciones',
            ],
            electricidadReadings.map((r) => {
              const svc = serviceById.get(r.servicioId);
              return [
                r.fecha,
                svc?.nombreServicio ?? '—',
                svc?.municipio ?? '—',
                svc?.tipoConsumidor ?? '—',
                r.lecturaPico,
                r.lecturaDia,
                r.lecturaMadrugada,
                r.lecturaReactivo,
                r.observaciones,
              ];
            })
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${electricidadReadings.length} autolecturas eléctricas en CSV seguro.`,
            'success'
          );
        },
      },
      {
        id: 'gee_operaciones_csv',
        title: 'Operaciones y ANEXO 1 · Grupo Electrógeno',
        moduleLabel: 'Grupo Electrógeno',
        requiredModules: ['grupo_electrogeno'],
        formats: 'CSV (Excel) · PDF · Impresión',
        description:
          'Registro cronológico de operaciones, horarios, horómetros, abastecimiento y consumo de combustible.',
        icon: FileSpreadsheet,
        countLabel: `${grupoElectrogeno.operations.length} operaciones`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'grupo_electrogeno',
        targetSubmodule: 'gee_reporte',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_operaciones_gee.csv',
            [
              'Fecha',
              'Tipo operación',
              'Hora inicial',
              'Hora final',
              'Horómetro inicial',
              'Horómetro final',
              'Abastecido (L)',
              'Consumido (L)',
              'Observaciones',
            ],
            grupoElectrogeno.operations.map((op) => [
              op.fecha,
              op.tipoOperacion,
              op.horaInicial,
              op.horaFinal,
              op.horometroInicial,
              op.horometroFinal,
              op.combustibleAbastecido,
              op.combustibleConsumido,
              op.observaciones,
            ])
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${grupoElectrogeno.operations.length} operaciones de Grupo Electrógeno.`,
            'success'
          );
        },
      },
      {
        id: 'operaciones_bombeo_csv',
        title: 'Horas diarias de bombeo · Operaciones',
        moduleLabel: 'Operaciones',
        requiredModules: ['operaciones'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Partes diarios de horas bombeadas en estaciones de bombeo y rebombeo de agua potable.',
        icon: Droplets,
        countLabel: `${operacionesBombeo.length} registros`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'operaciones',
        targetSubmodule: 'operaciones_registro',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_operaciones_bombeo.csv',
            [
              'Fecha',
              'Estación',
              'Actividad',
              'Municipio',
              'Folio',
              'Horas bombeadas',
              'Observaciones',
            ],
            operacionesBombeo.map((r) => {
              const svc = serviceById.get(r.servicioId);
              return [
                r.fecha,
                svc?.nombreServicio ?? r.servicioId,
                svc ? getOperacionActividadLabel(svc.actividad) : '—',
                svc?.municipio ?? '—',
                svc?.folio ?? '—',
                r.horasBombeo,
                r.observaciones,
              ];
            })
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${operacionesBombeo.length} registros diarios de bombeo.`,
            'success'
          );
        },
      },
      {
        id: 'servicios_electricos_csv',
        title: 'Padrón maestro de servicios eléctricos',
        moduleLabel: 'Generales',
        requiredModules: ['generales'],
        formats: 'CSV (Excel) · Impresión',
        description:
          'Catálogo institucional de servicios menores y mayores con código de cliente, tarifa y demanda contratada.',
        icon: Zap,
        countLabel: `${catalogs.servicios_electricos.length} servicios`,
        statusTone: 'success',
        statusLabel: 'Disponible',
        targetModule: 'generales',
        targetSubmodule: 'servicios_electricos',
        onExportCsv: () => {
          downloadSafeCsv(
            'eaaam_reporte_servicios_electricos.csv',
            [
              'Municipio',
              'Nombre del servicio',
              'Tipo consumidor',
              'Código cliente',
              'Tarifa',
              'Demanda contratada (kW)',
              'Metro activo',
              'Actividad',
              'Observaciones',
            ],
            catalogs.servicios_electricos.map((s) => [
              s.municipio,
              s.nombreServicio,
              s.tipoConsumidor,
              s.codigoCliente,
              s.tarifa,
              s.demandaContratada,
              s.numeroMetroActivo,
              s.actividad,
              s.observaciones,
            ])
          );
          onNotify(
            'Reporte descargado',
            `Se exportaron ${catalogs.servicios_electricos.length} servicios eléctricos en CSV seguro.`,
            'success'
          );
        },
      },
      {
        id: 'transporte_viajes',
        title: 'Bitácora de viajes y recorridos',
        moduleLabel: 'Transporte',
        requiredModules: ['transporte'],
        formats: 'Excel (.xlsx) · PDF',
        description:
          'Consolidado de viajes, distancias y destinos por chofer (pendiente de definición operativa en BD).',
        icon: Car,
        statusTone: 'warning',
        statusLabel: 'En definición',
        targetModule: 'transporte',
        targetSubmodule: 'recorridos_resumen',
      },
    ];

    return allDefs.filter((item) => canAccess(item.requiredModules));
  }, [
    allowedModuleIds,
    catalogs.choferes,
    catalogs.combustible,
    catalogs.servicios_electricos,
    catalogs.tarjetas,
    catalogs.vehiculos,
    distribuciones.distributions.length,
    electricidadReadings,
    fuelMovements,
    grupoElectrogeno.operations,
    operacionesBombeo,
    onNotify,
  ]);

  if (activeSubmodule === 'alertas') {
    return (
      <AlertasView
        allowedModuleIds={allowedModuleIds}
        onNavigateModule={onNavigateModule}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-5">
      <PrintHeader
        title="Centro de Reportes Generales"
        subtitle="Resumen institucional de exportaciones disponibles según los permisos de tu usuario"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between no-print">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Reportes generales
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Descarga reportes CSV protegidos contra inyección de fórmulas o accede a las vistas especializadas permitidas por tu rol.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Printer className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
          Imprimir vista
        </button>
      </div>

      {reports.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="Sin reportes habilitados para tu rol"
          description="Tu usuario no tiene permisos de lectura en los módulos con exportaciones disponibles. Solicita acceso al administrador si lo necesitas."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {reports.map((rep) => {
            const Icon = rep.icon;
            return (
              <div
                key={rep.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-[#0B5CAD]/35"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-[#EAF3FC] text-[#0B5CAD]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {rep.countLabel && (
                        <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums">
                          {rep.countLabel}
                        </span>
                      )}
                      <StatusBadge tone={rep.statusTone}>{rep.statusLabel}</StatusBadge>
                    </div>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900">{rep.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{rep.description}</p>
                  <p className="mt-2 text-[11px] font-medium text-slate-400">
                    {rep.moduleLabel} · {rep.formats}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 no-print">
                  {rep.onExportCsv && (
                    <button
                      type="button"
                      onClick={rep.onExportCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                      CSV seguro
                    </button>
                  )}
                  {rep.targetModule && onNavigateModule && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateModule(rep.targetModule!, rep.targetSubmodule ?? null)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#084685]"
                    >
                      Ir a {rep.moduleLabel}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
