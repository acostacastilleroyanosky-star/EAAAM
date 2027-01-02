import type { ModuleDefinition, ModuleId, SubmoduleId } from '../types/navigation';

export const NAVIGATION_MODULES: ModuleDefinition[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortDescription: 'Panel ejecutivo, indicadores generales y accesos rápidos a la operación.',
    stage: 'estructura_visual',
    submodules: [],
  },
  {
    id: 'generales',
    label: 'Generales',
    shortDescription: 'Catálogos maestros de tarjetas, cuentas FINCIMEX, flota, choferes y servicios.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'tarjetas',
        label: 'Tarjetas de combustible',
        description: 'Registro maestro de tarjetas magnéticas, asignación, vigencia y estado.',
        stage: 'pendiente_bd',
      },
      {
        id: 'fincimex',
        label: 'Cuentas FINCIMEX',
        description: 'Control de cuentas, subcuentas y saldos iniciales por portador.',
        stage: 'pendiente_bd',
      },
      {
        id: 'vehiculos',
        label: 'Vehículos',
        description: 'Parque automotor, matrícula, área, índices de consumo y actividad.',
        stage: 'pendiente_bd',
      },
      {
        id: 'choferes',
        label: 'Choferes',
        description: 'Personal conductor, carné de identidad, licencia y teléfono.',
        stage: 'pendiente_bd',
      },
      {
        id: 'servicios_electricos',
        label: 'Servicios eléctricos',
        description: 'Padrón de servicios, municipio, ruta, folio, tarifa y metro contador.',
        stage: 'pendiente_bd',
      },
      {
        id: 'combustible',
        label: 'Combustibles',
        description: 'Tipos de combustible, precios vigentes e historial por fecha.',
        stage: 'pendiente_bd',
      },
      {
        id: 'actividades',
        label: 'Actividades',
        description: 'Catálogo de actividades operativas vinculadas a transporte y consumo.',
        stage: 'pendiente_bd',
      },
      {
        id: 'areas',
        label: 'Áreas',
        description: 'Catálogo de áreas organizativas y operativas para la asignación de vehículos.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'control_combustible',
    label: 'Combustible y Lubricantes',
    shortDescription: 'Movimientos diarios, submayores, Modelo 5073 y gestión mensual de lubricantes.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'movimientos',
        label: 'Movimientos',
        description: 'Registro cronológico de cargas, consumos, comprobantes y saldos.',
        stage: 'pendiente_bd',
      },
      {
        id: 'submayor_tarjeta',
        label: 'Submayor de tarjetas',
        description: 'Detalle cronológico por tarjeta en importes ($) y litros (L).',
        stage: 'pendiente_bd',
      },
      {
        id: 'resumen_tarjetas',
        label: 'Resumen',
        description: 'Movimiento mensual de combustible por tarjetas: Diésel, Gasolina Regular y Especial.',
        stage: 'pendiente_bd',
      },
      {
        id: 'submayor_cuenta',
        label: 'Submayor de cuentas',
        description: 'Conciliación FINCIMEX: débitos, créditos, enganches POS y balance.',
        stage: 'pendiente_bd',
      },
      {
        id: 'modelo_5073',
        label: '5073',
        description: 'Modelo oficial 5073-09 (ONEI): Balance de consumo de portadores energéticos mensual y acumulado.',
        stage: 'pendiente_definicion',
      },
      {
        id: 'lubricantes',
        label: 'Lubricantes',
        description: 'Gestión y conciliación mensual de lubricantes: saldo inicial, entradas, salidas por categoría y saldo final.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'distribuciones',
    label: 'Distribuciones',
    shortDescription: 'Planes de combustible, asignaciones a tarjetas/flota, distribución diaria, control y reportes.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'dist_panel',
        label: 'Panel de control',
        description: 'Indicadores de planificación, asignaciones, cumplimiento y comparativas por combustible.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_planes',
        label: 'Planes de combustible',
        description: 'Administración de planes mensuales, saldos pendientes y resumen consolidado.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_asignaciones',
        label: 'Asignaciones',
        description: 'Asignación de cuotas por tarjeta, vehículo, matrícula, chofer y área.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_diaria',
        label: 'Distribución diaria',
        description: 'Modelo diario de distribución B-90, B-94 y Diésel por tarjeta y vehículo.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_control',
        label: 'Control de distribuciones',
        description: 'Seguimiento de ejecución real frente a valores planificados y asignados.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_resumen',
        label: 'Resumen de cargas y abastecimientos',
        description: 'Consolidación sin duplicaciones de cargas por tarjeta y otros abastecimientos.',
        stage: 'pendiente_bd',
      },
      {
        id: 'dist_reportes',
        label: 'Reportes e impresión',
        description: 'Documentos oficiales imprimibles, exportación PDF y CSV.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'electricidad',
    label: 'Electricidad',
    shortDescription: 'Dashboard eléctrico, autolecturas horarias, historial comparativo y reportes.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'dashboard_electrico',
        label: 'Dashboard eléctrico',
        description: 'Indicadores de cobertura, servicios pendientes y evolución de lecturas.',
        stage: 'pendiente_bd',
      },
      {
        id: 'autolecturas',
        label: 'Autolecturas',
        description: 'Registro y control de lecturas pico, día, madrugada y reactivo.',
        stage: 'pendiente_bd',
      },
      {
        id: 'bitacora_electrica',
        label: 'Bitácora',
        description: 'Control diario y acumulado de consumo de energía eléctrica por servicio.',
        stage: 'pendiente_bd',
      },
      {
        id: 'planes_electricos',
        label: 'Planes de energía',
        description: 'Administración de planes mensuales (Plan Pico y Plan Total) por servicio eléctrico.',
        stage: 'pendiente_definicion',
      },
      {
        id: 'historial_lecturas',
        label: 'Historial de lecturas',
        description: 'Seguimiento cronológico por servicio y variaciones entre registros.',
        stage: 'pendiente_bd',
      },
      {
        id: 'reportes_electricos',
        label: 'Consultas y reportes',
        description: 'Reportes por municipio, ruta, servicios sin lectura, impresión y Excel.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'grupo_electrogeno',
    label: 'Grupo Electrógeno',
    shortDescription: 'Control técnico, operaciones ANEXO 1, combustible, cobertura y resumen acumulativo GEE.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'gee_panel',
        label: 'Panel de control',
        description: 'Indicadores de horas trabajadas, energía, combustible, IC y cobertura estimada.',
        stage: 'pendiente_bd',
      },
      {
        id: 'gee_datos',
        label: 'Datos del generador',
        description: 'Ficha técnica del equipo, parámetros configurables y tipos de operación.',
        stage: 'pendiente_bd',
      },
      {
        id: 'gee_operaciones',
        label: 'Registro de operaciones',
        description: 'Bitácora cronológica de arranques, horómetro, energía y existencias de combustible.',
        stage: 'pendiente_bd',
      },
      {
        id: 'gee_acumulativo',
        label: 'Resumen acumulativo',
        description: 'Consolidado anual de 12 meses, índice real de consumo y certificación UNE.',
        stage: 'pendiente_bd',
      },
      {
        id: 'gee_reporte',
        label: 'Reporte',
        description: 'Modelo oficial ANEXO 1 imprimible con filtro por período e intervalo de fechas.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'operaciones',
    label: 'Operaciones',
    shortDescription: 'Registro diario de horas de bombeo en Estaciones de Bombeo y Rebombeo.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'operaciones_registro',
        label: 'Registro diario',
        description: 'Captura diaria de horas bombeadas (0 a 24 h) por estación de bombeo y rebombeo.',
        stage: 'pendiente_bd',
      },
      {
        id: 'operaciones_resumen',
        label: 'Resumen por estación',
        description: 'Totales, promedios diarios, disponibilidad y estaciones pendientes por período.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'agua',
    label: 'Agua',
    shortDescription: 'Gestión operativa de servicios de acueducto, abasto y alcantarillado.',
    stage: 'pendiente_definicion',
    submodules: [
      {
        id: 'agua_control',
        label: 'Control de servicios de agua',
        description: 'Estructura base pendiente de definición de variables y reglas operativas.',
        stage: 'pendiente_definicion',
      },
    ],
  },
  {
    id: 'transporte',
    label: 'Transporte',
    shortDescription: 'Control de viajes, vehículos, choferes, recorridos, distancias y destinos.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'viajes',
        label: 'Registro de viajes',
        description: 'Bitácora operativa de salidas, destinos, horarios y kilometraje.',
        stage: 'pendiente_bd',
      },
      {
        id: 'recorridos_resumen',
        label: 'Indicadores de recorridos',
        description: 'Resumen de viajes por chofer y destinos frecuentes por período.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'reportes',
    label: 'Reportes',
    shortDescription: 'Consultas consolidadas y exportación de reportes generales.',
    stage: 'pendiente_bd',
    submodules: [
      {
        id: 'exportaciones',
        label: 'Consultas y exportación',
        description: 'Centro unificado de reportes imprimibles y exportación estructurada.',
        stage: 'pendiente_bd',
      },
      {
        id: 'alertas',
        label: 'Alertas',
        description: 'Alertas activas del sistema sobre vencimientos y eventos que requieren atención.',
        stage: 'pendiente_bd',
      },
    ],
  },
  {
    id: 'usuarios',
    label: 'Usuarios y Roles',
    shortDescription: 'Autorización de cuentas registradas y asignación de permisos por rol.',
    stage: 'estructura_visual',
    submodules: [
      {
        id: 'gestion_usuarios',
        label: 'Autorización y roles',
        description: 'Aprobación de cuentas pendientes y control de acceso por módulo.',
        stage: 'estructura_visual',
      },
    ],
  },
];

export function getModuleById(id: ModuleId): ModuleDefinition {
  return NAVIGATION_MODULES.find((m) => m.id === id) ?? NAVIGATION_MODULES[0];
}

export function getDefaultSubmodule(moduleId: ModuleId): SubmoduleId | null {
  const mod = getModuleById(moduleId);
  return mod.submodules.length > 0 ? mod.submodules[0].id : null;
}

export function getSubmoduleById(moduleId: ModuleId, submoduleId: SubmoduleId | null) {
  if (!submoduleId) return null;
  const mod = getModuleById(moduleId);
  return mod.submodules.find((s) => s.id === submoduleId) ?? null;
}
